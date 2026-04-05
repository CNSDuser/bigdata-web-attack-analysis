from .data_api import data_bp
from .detection_api import detection_bp
from .analysis_api import analysis_bp
from .dashboard_api import dashboard_bp
from .auth_api import auth_bp
from .upload_api import upload_bp
from .alert_api import alert_bp
from .model_api import model_bp
from .scan_api import scan_bp

__all__ = [
    'data_bp',
    'detection_bp',
    'analysis_bp',
    'dashboard_bp',
    'auth_bp',
    'upload_bp',
    'alert_bp',
    'model_bp',
    'scan_bp',
]
