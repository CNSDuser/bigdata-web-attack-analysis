import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

DATA_DIR = os.path.join(BASE_DIR, 'data')
MODEL_DIR = os.path.join(BASE_DIR, 'models', 'saved')
LOG_DIR = os.path.join(BASE_DIR, 'logs')

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)
os.makedirs(LOG_DIR, exist_ok=True)

ATTACK_TYPES = {
    0: '正常请求',
    1: 'SQL注入',
    2: 'XSS攻击',
    3: '扫描攻击'
}

RISK_LEVELS = {
    'low': '低危',
    'medium': '中危',
    'high': '高危',
    'critical': '严重'
}

RISK_SCORES = {
    '正常请求': 0,
    'SQL注入': 90,
    'XSS攻击': 75,
    '扫描攻击': 50
}
