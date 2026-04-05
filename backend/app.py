from flask import Flask, jsonify, request
from flask_cors import CORS
import os
import sys

sys.path.append(os.path.dirname(__file__))

from api.data_api import data_bp
from api.detection_api import detection_bp
from api.analysis_api import analysis_bp
from api.dashboard_api import dashboard_bp
from api.auth_api import auth_bp
from api.upload_api import upload_bp
from api.alert_api import alert_bp
from api.model_api import model_bp
from api.scan_api import scan_bp
from models.user import init_db
from models.task import init_task_db
from models.alert import init_alert_db
from models.model_registry import init_model_db
from models.quarantine import init_quarantine_db
from models.ab_experiment import init_ab_db
from config import SECRET_KEY

app = Flask(__name__)
app.config['SECRET_KEY'] = SECRET_KEY
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB upload limit
CORS(app)

init_db()
init_task_db()
init_alert_db()
init_model_db()
init_quarantine_db()
init_ab_db()

app.register_blueprint(data_bp, url_prefix='/api/data')
app.register_blueprint(detection_bp, url_prefix='/api/detection')
app.register_blueprint(analysis_bp, url_prefix='/api/analysis')
app.register_blueprint(dashboard_bp, url_prefix='/api/dashboard')
app.register_blueprint(auth_bp, url_prefix='/api/auth')
app.register_blueprint(upload_bp, url_prefix='/api/upload')
app.register_blueprint(alert_bp, url_prefix='/api/alert')
app.register_blueprint(model_bp, url_prefix='/api/model')
app.register_blueprint(scan_bp, url_prefix='/api/scan')

@app.route('/')
def index():
    return jsonify({
        'status': 'success',
        'message': 'Web 攻击行为分析与安全态势感知系统 API',
        'version': '1.0.0'
    })

@app.route('/api/health')
def health():
    return jsonify({
        'status': 'healthy',
        'service': 'Web Security Analysis System'
    })

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
