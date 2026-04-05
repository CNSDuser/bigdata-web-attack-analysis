"""告警中心 API"""

from flask import Blueprint, request, jsonify
from models.alert import (
    get_alerts, get_alert_counts, update_alert_status,
    batch_update_status, mark_all_read, create_alert, set_alert_false_positive,
)
from api.auth_api import login_required

alert_bp = Blueprint('alert', __name__)


@alert_bp.route('/list', methods=['GET'])
@login_required
def list_alerts():
    """获取告警列表"""
    limit = request.args.get('limit', 50, type=int)
    offset = request.args.get('offset', 0, type=int)
    status_filter = request.args.get('status', None)
    level_filter = request.args.get('level', None)

    alerts = get_alerts(limit=limit, offset=offset,
                        status_filter=status_filter,
                        level_filter=level_filter)
    return jsonify({'status': 'success', 'data': alerts})


@alert_bp.route('/counts', methods=['GET'])
@login_required
def alert_counts():
    """获取告警统计"""
    counts = get_alert_counts()
    return jsonify({'status': 'success', 'data': counts})


@alert_bp.route('/<int:alert_id>/feedback', methods=['PUT'])
@login_required
def alert_feedback(alert_id):
    """标记告警是否为误报（多模型竞选闭环：按分支统计）。"""
    data = request.get_json() or {}
    if 'false_positive' not in data:
        return jsonify({'status': 'error', 'message': '需要 false_positive（布尔）'}), 400
    ok = set_alert_false_positive(alert_id, bool(data.get('false_positive')))
    if not ok:
        return jsonify({'status': 'error', 'message': '告警不存在'}), 404
    return jsonify({'status': 'success', 'message': '已记录'})


@alert_bp.route('/<int:alert_id>/status', methods=['PUT'])
@login_required
def change_status(alert_id):
    """更新单条告警状态"""
    data = request.get_json() or {}
    new_status = data.get('status', 'read')
    if new_status not in ('unread', 'read', 'confirmed', 'ignored'):
        return jsonify({'status': 'error', 'message': '无效状态'}), 400
    ok = update_alert_status(alert_id, new_status)
    if not ok:
        return jsonify({'status': 'error', 'message': '告警不存在'}), 404
    return jsonify({'status': 'success', 'message': '已更新'})


@alert_bp.route('/batch-status', methods=['PUT'])
@login_required
def batch_status():
    """批量更新告警状态"""
    data = request.get_json() or {}
    ids = data.get('ids', [])
    new_status = data.get('status', 'read')
    if not ids:
        return jsonify({'status': 'error', 'message': '未指定告警'}), 400
    batch_update_status(ids, new_status)
    return jsonify({'status': 'success', 'message': f'已更新 {len(ids)} 条'})


@alert_bp.route('/mark-all-read', methods=['PUT'])
@login_required
def mark_read():
    """全部标记已读"""
    mark_all_read()
    return jsonify({'status': 'success', 'message': '已全部标记为已读'})
