"""日志文件上传 + 任务历史 + 导出 API"""

import os
import io
import csv
import json
import hashlib
from datetime import datetime
from flask import Blueprint, request, jsonify, Response

from config import DATA_DIR, ATTACK_TYPES
from modules.data_processor import DataProcessor
from modules.attack_detector import AttackDetector
from models.task import create_task, get_tasks, get_task, delete_task
from models.alert import create_alerts_batch
from api.auth_api import login_required
from services.inference import predict_with_ab_policy, pack_inference_response

upload_bp = Blueprint('upload', __name__)
processor = DataProcessor()
detector = AttackDetector()

UPLOAD_DIR = os.path.join(DATA_DIR, 'uploads')
os.makedirs(UPLOAD_DIR, exist_ok=True)


def _generate_alerts_from_predictions(predictions, logs, model_registry_id=None, ab_variant=None):
    """根据检测结果自动生成告警；可选写入 model_registry_id、ab_variant（竞选分支）。"""
    alerts = []
    for pred in predictions:
        label = pred.get('predicted_label', 0)
        if label == 0:
            continue
        attack_type = pred.get('predicted_type', '未知')
        confidence = pred.get('confidence', 0)
        url = pred.get('url', '')
        ip = ''
        idx = pred.get('index', 0)
        if idx < len(logs):
            ip = logs[idx].get('ip', '')

        if label == 1:
            level = 'critical' if confidence > 0.9 else 'high'
        elif label == 2:
            level = 'high' if confidence > 0.85 else 'medium'
        else:
            level = 'medium' if confidence > 0.8 else 'low'

        alerts.append({
            'level': level,
            'type': attack_type,
            'title': f'检测到{attack_type}',
            'detail': f'URL: {url}  置信度: {confidence:.1%}',
            'source_ip': ip,
            'url': url,
            'model_registry_id': model_registry_id,
            'ab_variant': ab_variant,
        })
    return alerts


@upload_bp.route('/upload-log', methods=['POST'])
@login_required
def upload_log():
    """上传日志文件并进行检测分析"""
    if 'file' not in request.files:
        return jsonify({'status': 'error', 'message': '未上传文件'}), 400

    file = request.files['file']
    if not file.filename:
        return jsonify({'status': 'error', 'message': '文件名为空'}), 400

    model_type = request.form.get('model_type', 'xgboost')
    username = request.current_user

    content = file.read().decode('utf-8', errors='ignore')
    lines = [l.strip() for l in content.splitlines() if l.strip()]

    if not lines:
        return jsonify({'status': 'error', 'message': '日志文件为空'}), 400

    parsed_rows = []
    for line in lines:
        row = processor.row_from_access_log_line(line, label_int=0)
        if row:
            parsed_rows.append(row)

    if not parsed_rows:
        return jsonify({'status': 'error', 'message': '无法解析日志文件，请确认格式为 Apache/Nginx 访问日志'}), 400

    import pandas as pd
    df = pd.DataFrame(parsed_rows)
    features = processor.extract_features(df)

    ab_seed = (
        f"{username}|{file.filename}|"
        f"{hashlib.md5(content.encode('utf-8', errors='ignore')).hexdigest()}"
    )
    predictions_arr, probabilities, inf_meta = predict_with_ab_policy(
        detector, features, model_type, ab_seed
    )
    if predictions_arr is None:
        try:
            train_df = processor.load_labeled_or_synthetic(5000)
            train_features = processor.extract_features(train_df)
            detector.train_classification_model(train_features, train_df['label'], model_type)
            detector.save_model()
            inf_meta = {'model_registry_id': None, 'version': None, 'source': 'legacy', 'ab_variant': None}
            predictions_arr, probabilities, inf_meta = predict_with_ab_policy(
                detector, features, model_type, ab_seed
            )
        except Exception as e:
            return jsonify({'status': 'error', 'message': f'模型预测失败: {str(e)}'}), 500

    if predictions_arr is None:
        return jsonify({'status': 'error', 'message': '模型预测失败，请先训练模型'}), 503

    results = []
    for i, (pred, prob) in enumerate(zip(predictions_arr, probabilities)):
        results.append({
            'index': i,
            'ip': parsed_rows[i].get('ip', ''),
            'url': parsed_rows[i].get('url', ''),
            'method': parsed_rows[i].get('method', ''),
            'status_code': parsed_rows[i].get('status_code', 200),
            'timestamp': parsed_rows[i].get('timestamp', ''),
            'predicted_type': ATTACK_TYPES.get(int(pred), '未知'),
            'predicted_label': int(pred),
            'confidence': float(max(prob)),
            'probabilities': {
                ATTACK_TYPES.get(j, '未知'): float(prob[j]) for j in range(len(prob))
            }
        })

    attack_count = sum(1 for r in results if r['predicted_label'] != 0)
    total = len(results)

    if attack_count > total * 0.3:
        risk_level = 'critical'
    elif attack_count > total * 0.15:
        risk_level = 'high'
    elif attack_count > total * 0.05:
        risk_level = 'medium'
    else:
        risk_level = 'low'

    task_id = create_task(
        username=username,
        name=f'日志分析 - {file.filename}',
        source=f'上传文件: {file.filename}',
        model_type=model_type,
        total_samples=total,
        attack_count=attack_count,
        risk_level=risk_level,
        accuracy=0,
        status='completed',
        result_json={
            'predictions': results[:200],
            'inference': pack_inference_response(inf_meta),
        },
        model_registry_id=inf_meta.get('model_registry_id'),
        model_version=inf_meta.get('version'),
        ab_variant=inf_meta.get('ab_variant'),
    )

    alert_items = _generate_alerts_from_predictions(
        results,
        parsed_rows,
        inf_meta.get('model_registry_id'),
        inf_meta.get('ab_variant'),
    )
    if alert_items:
        create_alerts_batch(alert_items[:50])

    return jsonify({
        'status': 'success',
        'message': f'分析完成，共 {total} 条日志，检测到 {attack_count} 条攻击',
        'data': {
            'task_id': task_id,
            'total': total,
            'attack_count': attack_count,
            'risk_level': risk_level,
            'predictions': results[:200],
            'summary': {
                'total': total,
                'attack_count': attack_count,
                'normal_count': total - attack_count,
            },
            'inference': pack_inference_response(inf_meta),
        }
    })


@upload_bp.route('/tasks', methods=['GET'])
@login_required
def list_tasks():
    """获取当前用户的任务历史"""
    username = request.current_user
    tasks = get_tasks(username, limit=50)
    for t in tasks:
        t.pop('result_json', None)
    return jsonify({'status': 'success', 'data': tasks})


@upload_bp.route('/tasks/<int:task_id>', methods=['GET'])
@login_required
def get_task_detail(task_id):
    """获取任务详情"""
    task = get_task(task_id)
    if not task:
        return jsonify({'status': 'error', 'message': '任务不存在'}), 404
    return jsonify({'status': 'success', 'data': task})


@upload_bp.route('/tasks/<int:task_id>', methods=['DELETE'])
@login_required
def remove_task(task_id):
    """删除任务"""
    username = request.current_user
    ok = delete_task(task_id, username)
    if not ok:
        return jsonify({'status': 'error', 'message': '删除失败'}), 404
    return jsonify({'status': 'success', 'message': '已删除'})


@upload_bp.route('/export/csv', methods=['POST'])
@login_required
def export_csv():
    """导出攻击数据为 CSV"""
    data = request.get_json() or {}
    predictions = data.get('predictions', [])
    if not predictions:
        return jsonify({'status': 'error', 'message': '无数据可导出'}), 400

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['序号', 'IP', 'URL', '方法', '状态码', '攻击类型', '置信度', '时间'])
    for p in predictions:
        writer.writerow([
            p.get('index', ''),
            p.get('ip', ''),
            p.get('url', ''),
            p.get('method', ''),
            p.get('status_code', ''),
            p.get('predicted_type', ''),
            f"{p.get('confidence', 0):.1%}",
            p.get('timestamp', ''),
        ])

    resp = Response(
        output.getvalue(),
        mimetype='text/csv',
        headers={'Content-Disposition': f'attachment; filename=attack_report_{datetime.now().strftime("%Y%m%d_%H%M%S")}.csv'}
    )
    return resp


@upload_bp.route('/export/json', methods=['POST'])
@login_required
def export_json():
    """导出攻击数据为 JSON"""
    data = request.get_json() or {}
    predictions = data.get('predictions', [])
    report = data.get('report', {})

    export_data = {
        'export_time': datetime.now().isoformat(),
        'report': report,
        'predictions': predictions,
    }

    resp = Response(
        json.dumps(export_data, ensure_ascii=False, indent=2),
        mimetype='application/json',
        headers={'Content-Disposition': f'attachment; filename=security_report_{datetime.now().strftime("%Y%m%d_%H%M%S")}.json'}
    )
    return resp


@upload_bp.route('/export/ip-list', methods=['POST'])
@login_required
def export_ip_list():
    """导出高危 IP 列表为 CSV"""
    data = request.get_json() or {}
    ip_list = data.get('ip_list', [])
    if not ip_list:
        return jsonify({'status': 'error', 'message': '无数据可导出'}), 400

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['排名', 'IP地址', '攻击次数', '风险评分', '风险等级'])
    for i, ip in enumerate(ip_list):
        writer.writerow([
            i + 1,
            ip.get('ip', ''),
            ip.get('attack_count', ''),
            ip.get('risk_score', ''),
            ip.get('risk_level', ''),
        ])

    resp = Response(
        output.getvalue(),
        mimetype='text/csv',
        headers={'Content-Disposition': f'attachment; filename=high_risk_ips_{datetime.now().strftime("%Y%m%d_%H%M%S")}.csv'}
    )
    return resp
