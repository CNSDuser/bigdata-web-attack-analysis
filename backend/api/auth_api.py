from flask import Blueprint, request, jsonify
from functools import wraps
import jwt
from datetime import datetime, timedelta, timezone

from config import SECRET_KEY, JWT_EXPIRATION_HOURS
from models.user import create_user, get_user_by_username, verify_password, update_password

auth_bp = Blueprint('auth', __name__)


def _create_token(username: str) -> str:
    payload = {
        'sub': username,
        'iat': datetime.now(timezone.utc),
        'exp': datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRATION_HOURS)
    }
    return jwt.encode(payload, SECRET_KEY, algorithm='HS256')


def _decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return jsonify({'status': 'error', 'message': '未提供认证令牌'}), 401
        token = auth_header[7:]
        payload = _decode_token(token)
        if not payload:
            return jsonify({'status': 'error', 'message': '令牌无效或已过期'}), 401
        request.current_user = payload['sub']
        return f(*args, **kwargs)
    return decorated


@auth_bp.route('/register', methods=['POST'])
def register():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')

    if not username or not password:
        return jsonify({'status': 'error', 'message': '用户名和密码不能为空'}), 400
    if len(username) < 2:
        return jsonify({'status': 'error', 'message': '用户名至少 2 个字符'}), 400
    if len(password) < 6:
        return jsonify({'status': 'error', 'message': '密码长度至少 6 位'}), 400

    user = create_user(username, password)
    if not user:
        return jsonify({'status': 'error', 'message': '用户名已存在'}), 409

    return jsonify({'status': 'success', 'message': '注册成功', 'user': user})


@auth_bp.route('/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')

    if not username or not password:
        return jsonify({'status': 'error', 'message': '用户名和密码不能为空'}), 400

    user = get_user_by_username(username)
    if not user or not verify_password(password, user['password_hash']):
        return jsonify({'status': 'error', 'message': '账号或密码错误'}), 401

    token = _create_token(username)
    return jsonify({
        'status': 'success',
        'message': '登录成功',
        'token': token,
        'user': {'id': user['id'], 'username': user['username'], 'created_at': user['created_at']}
    })


@auth_bp.route('/logout', methods=['POST'])
def logout():
    return jsonify({'status': 'success', 'message': '已登出'})


@auth_bp.route('/me', methods=['GET'])
@login_required
def me():
    user = get_user_by_username(request.current_user)
    if not user:
        return jsonify({'status': 'error', 'message': '用户不存在'}), 404
    return jsonify({
        'status': 'success',
        'user': {'id': user['id'], 'username': user['username'], 'created_at': user['created_at']}
    })


@auth_bp.route('/change-password', methods=['POST'])
@login_required
def change_password():
    data = request.get_json() or {}
    old_password = data.get('old_password', '')
    new_password = data.get('new_password', '')

    if not old_password or not new_password:
        return jsonify({'status': 'error', 'message': '请填写完整信息'}), 400
    if len(new_password) < 6:
        return jsonify({'status': 'error', 'message': '新密码长度至少 6 位'}), 400

    user = get_user_by_username(request.current_user)
    if not user or not verify_password(old_password, user['password_hash']):
        return jsonify({'status': 'error', 'message': '原密码错误'}), 401

    update_password(request.current_user, new_password)
    return jsonify({'status': 'success', 'message': '密码修改成功'})
