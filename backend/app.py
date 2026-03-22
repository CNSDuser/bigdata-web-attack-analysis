from flask import Flask, jsonify, request
from flask_cors import CORS
import os
import sys

sys.path.append(os.path.dirname(__file__))

from api.data_api import data_bp
from api.detection_api import detection_bp
from api.analysis_api import analysis_bp
from api.dashboard_api import dashboard_bp

app = Flask(__name__)
CORS(app)

app.register_blueprint(data_bp, url_prefix='/api/data')
app.register_blueprint(detection_bp, url_prefix='/api/detection')
app.register_blueprint(analysis_bp, url_prefix='/api/analysis')
app.register_blueprint(dashboard_bp, url_prefix='/api/dashboard')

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
