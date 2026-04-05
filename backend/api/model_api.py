"""模型管理 + IP/URL 画像 + 数据管线状态 API"""

from flask import Blueprint, request, jsonify
import pandas as pd
import numpy as np

from config import ATTACK_TYPES, APACHE_LABELED_MAX_TRAIN_ROWS
from modules.data_processor import DataProcessor
from modules.attack_detector import AttackDetector
from models.model_registry import (
    get_all_models, get_active_model, set_active_model, get_model_by_id,
)
from models.ab_experiment import get_ab_config, set_ab_config
from models.alert import get_ab_feedback_stats
from services.inference import registry_artifacts_exist
from services.training import (
    train_register_and_persist,
    run_scale_benchmark,
    train_merged_pseudo_incremental,
)
from services.inference import ensure_detector_loaded
from api.auth_api import login_required

model_bp = Blueprint('model', __name__)
processor = DataProcessor()
detector = AttackDetector()

FEATURE_NAMES = [
    'url_length', 'param_length', 'special_char_count',
    'sql_keyword_count', 'xss_pattern_count', 'has_encoded_chars',
    'path_depth', 'query_param_count', 'entropy', 'has_suspicious_extension'
]

FEATURE_DESCRIPTIONS = {
    'url_length': 'URL 总长度',
    'param_length': '查询参数长度',
    'special_char_count': '特殊字符数量',
    'sql_keyword_count': 'SQL 关键词数量',
    'xss_pattern_count': 'XSS 特征数量',
    'has_encoded_chars': '是否含编码字符',
    'path_depth': 'URL 路径深度',
    'query_param_count': '查询参数个数',
    'entropy': '字符串信息熵',
    'has_suspicious_extension': '是否含可疑扩展名',
}


@model_bp.route('/list', methods=['GET'])
@login_required
def list_models():
    model_type = request.args.get('model_type', None)
    models = get_all_models(model_type)
    return jsonify({'status': 'success', 'data': models})


@model_bp.route('/active', methods=['GET'])
@login_required
def active_model():
    model_type = request.args.get('model_type', 'xgboost')
    m = get_active_model(model_type)
    return jsonify({'status': 'success', 'data': m})


@model_bp.route('/activate/<int:model_id>', methods=['PUT'])
@login_required
def activate(model_id):
    ok = set_active_model(model_id)
    if not ok:
        return jsonify({'status': 'error', 'message': '模型不存在'}), 404
    return jsonify({'status': 'success', 'message': '已切换'})


@model_bp.route('/train', methods=['POST'])
@login_required
def train_and_register():
    """训练模型并注册到模型管理中心"""
    data = request.get_json() or {}
    model_type = data.get('model_type', 'xgboost')
    max_rows = int(data.get('max_rows', APACHE_LABELED_MAX_TRAIN_ROWS))
    max_rows = max(500, min(max_rows, APACHE_LABELED_MAX_TRAIN_ROWS))
    sampling = data.get('sampling')
    uc = data.get('use_chunked')
    use_chunked = bool(uc) if uc is not None else None
    pm = data.get('prefer_materialized')
    prefer_materialized = bool(pm) if pm is not None else True

    try:
        df = processor.load_labeled_or_synthetic(
            max_rows,
            random_state=int(data.get('random_state', 42)),
            sampling=sampling,
            use_chunked=use_chunked,
            prefer_materialized=prefer_materialized,
        )
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

    result, model_id, version, duration_ms = train_register_and_persist(
        detector,
        processor,
        df,
        model_type,
        feature_count=len(FEATURE_NAMES),
        dataset_name='ApacheAccessLabeled',
    )
    report = result.get('classification_report', {})
    wavg = report.get('weighted avg', {})
    pipeline = processor.get_last_apache_pipeline_info()

    return jsonify({
        'status': 'success',
        'message': f'{model_type} {version} 训练完成',
        'data': {
            'model_id': model_id,
            'version': version,
            'accuracy': result['accuracy'],
            'precision': wavg.get('precision', 0),
            'recall': wavg.get('recall', 0),
            'f1': wavg.get('f1-score', 0),
            'train_samples': len(df),
            'duration_ms': duration_ms,
            'pipeline': pipeline,
        }
    })


@model_bp.route('/benchmark-scale', methods=['POST'])
@login_required
def benchmark_scale():
    """
    第二阶段：多档训练样本量基准（仅内存，不写盘、不注册）。
    用于「数据规模—准确率—耗时」实验曲线。
    """
    data = request.get_json() or {}
    model_type = data.get('model_type', 'xgboost')
    raw = data.get('max_rows_list')
    if not raw:
        cap = min(20000, APACHE_LABELED_MAX_TRAIN_ROWS)
        raw = [3000, 10000, cap]
    if not isinstance(raw, list) or len(raw) > 8:
        return jsonify({'status': 'error', 'message': 'max_rows_list 须为长度≤8 的数组'}), 400
    sampling = data.get('sampling')
    try:
        runs = run_scale_benchmark(
            detector, processor, raw, model_type, sampling=sampling
        )
        return jsonify({
            'status': 'success',
            'data': {
                'runs': runs,
                'sampling': sampling or 'config_default',
                'note': '仅内存训练，未修改磁盘上的模型文件',
            },
        })
    except FileNotFoundError as e:
        return jsonify({'status': 'error', 'message': str(e)}), 503
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@model_bp.route('/train-merged-samples', methods=['POST'])
@login_required
def train_merged_samples():
    """
    第二阶段：两批独立抽样合并去重后全量重训并注册（伪增量叙事，非在线梯度增量）。
    """
    data = request.get_json() or {}
    model_type = data.get('model_type', 'xgboost')
    pool_a = int(data.get('pool_a', 4000))
    pool_b = int(data.get('pool_b', 4000))
    seed_a = int(data.get('seed_a', 42))
    seed_b = int(data.get('seed_b', 43))
    sampling = data.get('sampling')
    pm = data.get('prefer_materialized')
    prefer_materialized = bool(pm) if pm is not None else None
    uc = data.get('use_chunked')
    use_chunked = bool(uc) if uc is not None else None
    try:
        result, model_id, version, duration_ms, merged_n, merge_pipeline = (
            train_merged_pseudo_incremental(
                detector,
                processor,
                model_type,
                pool_a=pool_a,
                pool_b=pool_b,
                seed_a=seed_a,
                seed_b=seed_b,
                feature_count=len(FEATURE_NAMES),
                sampling=sampling,
                prefer_materialized=prefer_materialized,
                use_chunked=use_chunked,
            )
        )
        wavg = result.get('classification_report', {}).get('weighted avg', {})
        return jsonify({
            'status': 'success',
            'message': f'合并重训完成 {version}',
            'data': {
                'model_id': model_id,
                'version': version,
                'pipeline': merge_pipeline,
                'accuracy': result['accuracy'],
                'precision': wavg.get('precision', 0),
                'recall': wavg.get('recall', 0),
                'f1': wavg.get('f1-score', 0),
                'merged_samples': merged_n,
                'pool_a': pool_a,
                'pool_b': pool_b,
                'duration_ms': duration_ms,
            },
        })
    except FileNotFoundError as e:
        return jsonify({'status': 'error', 'message': str(e)}), 503
    except ValueError as e:
        return jsonify({'status': 'error', 'message': str(e)}), 400
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@model_bp.route('/features', methods=['GET'])
@login_required
def feature_info():
    """特征工程信息"""
    try:
        df = processor.load_labeled_or_synthetic(2000)
        features = processor.extract_features(df)
        labels = df['label']

        stats = []
        for fname in FEATURE_NAMES:
            col = features[fname]
            per_label = {}
            for lbl in sorted(labels.unique()):
                mask = labels == lbl
                per_label[ATTACK_TYPES.get(int(lbl), str(lbl))] = {
                    'mean': round(float(col[mask].mean()), 4),
                    'std': round(float(col[mask].std()), 4),
                }
            stats.append({
                'name': fname,
                'description': FEATURE_DESCRIPTIONS.get(fname, fname),
                'mean': round(float(col.mean()), 4),
                'std': round(float(col.std()), 4),
                'min': round(float(col.min()), 4),
                'max': round(float(col.max()), 4),
                'per_label': per_label,
            })

        importance = []
        try:
            if not detector.xgb_model and not detector.rf_model:
                ensure_detector_loaded(detector, 'xgboost')
            importance = detector.get_feature_importance(FEATURE_NAMES, 'xgboost')
        except Exception:
            pass

        return jsonify({
            'status': 'success',
            'data': {
                'features': stats,
                'importance': importance,
                'total_features': len(FEATURE_NAMES),
            }
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@model_bp.route('/ip-profile', methods=['POST'])
@login_required
def ip_profile():
    """IP 画像分析"""
    data = request.get_json() or {}
    target_ip = data.get('ip', '')
    if not target_ip:
        return jsonify({'status': 'error', 'message': '请指定 IP'}), 400

    try:
        df = processor.load_labeled_or_synthetic(5000)
        ip_df = df[df['ip'] == target_ip]
        if ip_df.empty:
            ip_df = df[df['ip'].str.startswith(target_ip.rsplit('.', 1)[0])]
        if ip_df.empty:
            top_ips = df['ip'].value_counts().head(1).index.tolist()
            target_ip = top_ips[0] if top_ips else target_ip
            ip_df = df[df['ip'] == target_ip]

        total = len(ip_df)
        attack_count = int((ip_df['label'] != 0).sum())
        type_dist = {}
        for lbl in sorted(ip_df['label'].unique()):
            type_dist[ATTACK_TYPES.get(int(lbl), str(lbl))] = int((ip_df['label'] == lbl).sum())

        top_urls = ip_df['url'].value_counts().head(10).to_dict()

        hour_dist = [0] * 24
        for ts in ip_df['timestamp']:
            try:
                h = pd.to_datetime(str(ts), format='mixed', dayfirst=False).hour
                hour_dist[h] += 1
            except Exception:
                pass

        risk_score = min(100, int(attack_count / max(total, 1) * 100 + attack_count * 2))
        risk_level = 'low'
        if risk_score >= 80:
            risk_level = 'critical'
        elif risk_score >= 60:
            risk_level = 'high'
        elif risk_score >= 30:
            risk_level = 'medium'

        return jsonify({
            'status': 'success',
            'data': {
                'ip': target_ip,
                'total_requests': total,
                'attack_count': attack_count,
                'attack_rate': round(attack_count / max(total, 1) * 100, 1),
                'type_distribution': type_dist,
                'top_urls': top_urls,
                'hour_distribution': hour_dist,
                'risk_score': risk_score,
                'risk_level': risk_level,
                'is_scanner': attack_count > 5 and type_dist.get('扫描攻击', 0) > 2,
            }
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@model_bp.route('/ab-config', methods=['GET', 'POST'])
@login_required
def ab_config_route():
    """
    第三阶段：多模型竞选。model_ids 为 2～8 个注册版本；split 分流、ensemble 多数票融合。
    仍兼容仅传 model_id_a / model_id_b 的旧客户端。
    """
    if request.method == 'GET':
        return jsonify({'status': 'success', 'data': get_ab_config()})

    data = request.get_json() or {}
    enabled = bool(data.get('enabled'))
    raw_ids = data.get('model_ids')
    if not raw_ids:
        raw_ids = [data.get('model_id_a'), data.get('model_id_b')]
    model_ids = []
    for x in raw_ids or []:
        try:
            if x is not None:
                model_ids.append(int(x))
        except (TypeError, ValueError):
            continue
    model_ids = list(dict.fromkeys(model_ids))

    model_type = data.get('model_type', 'xgboost')
    traffic_to_b = float(data.get('traffic_to_b', 0.5))
    traffic_to_b = max(0.0, min(1.0, traffic_to_b))
    mode = data.get('mode', 'split')
    if mode not in ('split', 'ensemble'):
        mode = 'split'

    if len(model_ids) < 2:
        return jsonify({'status': 'error', 'message': '至少选择 2 个不同的模型版本'}), 400

    for rid in model_ids:
        if rid < 1:
            return jsonify({'status': 'error', 'message': 'model_id 无效'}), 400
        m = get_model_by_id(rid)
        if not m:
            return jsonify({'status': 'error', 'message': f'模型 ID {rid} 不存在'}), 404
        if m.get('model_type') != model_type:
            return jsonify({'status': 'error', 'message': '所有候选的 model_type 须与所选类型一致'}), 400
        if not registry_artifacts_exist(rid, model_type):
            return jsonify({'status': 'error', 'message': f'缺少 id={rid} 对应的 m{{id}}_*.pkl'}), 400

    try:
        cfg = set_ab_config(enabled, model_ids, model_type, traffic_to_b, mode)
    except ValueError as e:
        return jsonify({'status': 'error', 'message': str(e)}), 400
    return jsonify({'status': 'success', 'message': '已保存', 'data': cfg})


@model_bp.route('/ab-stats', methods=['GET'])
@login_required
def ab_stats_route():
    """按竞选分支（ab_variant）汇总告警与误报标记数。"""
    return jsonify({'status': 'success', 'data': get_ab_feedback_stats()})


@model_bp.route('/pipeline-status', methods=['GET'])
@login_required
def pipeline_status():
    """数据处理管线状态"""
    try:
        import os
        from config import LABELED_APACHE_CSV, LABELED_APACHE_PARQUET, DATA_DIR

        has_parquet = os.path.isfile(LABELED_APACHE_PARQUET)
        has_csv = os.path.isfile(LABELED_APACHE_CSV)
        dataset_size = 0
        if has_parquet:
            dataset_size = os.path.getsize(LABELED_APACHE_PARQUET)
        elif has_csv:
            dataset_size = os.path.getsize(LABELED_APACHE_CSV)

        upload_dir = os.path.join(DATA_DIR, 'uploads')
        upload_count = len(os.listdir(upload_dir)) if os.path.isdir(upload_dir) else 0

        model_loaded = detector.xgb_model is not None or detector.rf_model is not None

        from models.task import get_tasks
        from models.alert import get_alert_counts
        alert_counts = get_alert_counts()

        steps = [
            {
                'name': '数据采集',
                'status': 'active' if (has_parquet or has_csv) else 'waiting',
                'detail': f'ApacheAccessLabeled ({dataset_size // 1024}KB)' if dataset_size else '未加载数据集',
                'count': dataset_size // 1024,
            },
            {
                'name': '日志解析',
                'status': 'active',
                'detail': '支持 Apache / Nginx Combined Log Format',
                'count': 0,
            },
            {
                'name': '数据清洗',
                'status': 'active',
                'detail': '去重、空值过滤、时间标准化',
                'count': 0,
            },
            {
                'name': '特征提取',
                'status': 'active',
                'detail': f'{len(FEATURE_NAMES)} 维特征向量',
                'count': len(FEATURE_NAMES),
            },
            {
                'name': '攻击检测',
                'status': 'active' if model_loaded else 'waiting',
                'detail': 'XGBoost / RandomForest / IsolationForest',
                'count': 3,
            },
            {
                'name': '聚合分析',
                'status': 'active',
                'detail': '多维聚合、趋势分析、来源分析',
                'count': 0,
            },
            {
                'name': '风险评分',
                'status': 'active',
                'detail': '基于攻击类型加权评分',
                'count': 0,
            },
            {
                'name': '报告生成',
                'status': 'active',
                'detail': '安全报告、告警、处置建议',
                'count': alert_counts.get('total', 0),
            },
        ]

        return jsonify({
            'status': 'success',
            'data': {
                'steps': steps,
                'dataset_available': has_parquet or has_csv,
                'dataset_size_kb': dataset_size // 1024,
                'model_loaded': model_loaded,
                'upload_count': upload_count,
                'alert_total': alert_counts.get('total', 0),
            }
        })
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500
