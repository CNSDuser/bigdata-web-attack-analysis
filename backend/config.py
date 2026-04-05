import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

DATA_DIR = os.path.join(BASE_DIR, 'data')
MODEL_DIR = os.path.join(BASE_DIR, 'models', 'saved')
LOG_DIR = os.path.join(BASE_DIR, 'logs')

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)
os.makedirs(LOG_DIR, exist_ok=True)

DB_PATH = os.path.join(DATA_DIR, 'users.db')
SECRET_KEY = os.environ.get('SECRET_KEY', 'web-security-analysis-jwt-secret-2024')
JWT_EXPIRATION_HOURS = 24

# Hugging Face: EgilKarlsen/ApacheAccessLabeled（下载脚本 scripts/download_apache_access_labeled.py）
LABELED_APACHE_CSV = os.path.join(DATA_DIR, 'ApacheAccessLabeled', 'train.csv')
LABELED_APACHE_PARQUET = os.path.join(DATA_DIR, 'ApacheAccessLabeled', 'train.parquet')

# 训练/检测抽样上限（ApacheAccessLabeled）
APACHE_LABELED_MAX_TRAIN_ROWS = 35000
APACHE_LABELED_DETECT_SAMPLE_CAP = 2000

# Level A：分块读 CSV、物化解析结果（列存，便于重复训练只抽子集）
APACHE_LABELED_CHUNK_ROWS = 10000
# 超过该大小的 CSV 默认走分块两阶段/蓄水池，降低峰值内存
APACHE_CSV_CHUNK_BYTES_THRESHOLD = 4 * 1024 * 1024
# 解析后的结构化表（url/log/label…）；存在且新于源文件时可跳过重复解析
APACHE_PARSED_MATERIALIZED_PARQUET = os.path.join(
    DATA_DIR, 'ApacheAccessLabeled', 'parsed_materialized.parquet'
)
# 默认抽样策略：stratified（按 0–3 类比例）| random | reservoir（流式单遍）
APACHE_LABELED_SAMPLING_DEFAULT = 'stratified'
# 分层抽样：低于该条数时自动改为 random（演示/测试更稳，避免缺类或 stratify 失败）
APACHE_STRATIFIED_MIN_ROWS = int(os.environ.get('APACHE_STRATIFIED_MIN_ROWS', '1500'))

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
