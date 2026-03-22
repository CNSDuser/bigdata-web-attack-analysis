from flask import Blueprint, jsonify, request
import pandas as pd
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from modules.data_processor import DataProcessor

data_bp = Blueprint('data', __name__)
processor = DataProcessor()

@data_bp.route('/generate', methods=['POST'])
def generate_sample_data():
    """生成示例数据"""
    try:
        data = request.get_json()
        n_samples = data.get('n_samples', 1000)
        
        df = processor.generate_sample_logs(n_samples)
        
        return jsonify({
            'status': 'success',
            'message': f'成功生成 {n_samples} 条日志数据',
            'data': {
                'total_records': len(df),
                'sample': df.head(10).to_dict('records')
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@data_bp.route('/process', methods=['POST'])
def process_data():
    """处理日志数据"""
    try:
        data = request.get_json()
        logs = data.get('logs', [])
        
        if not logs:
            return jsonify({
                'status': 'error',
                'message': '没有提供日志数据'
            }), 400
        
        df = pd.DataFrame(logs)
        
        cleaned_df = processor.clean_data(df)
        
        features = processor.extract_features(cleaned_df)
        
        return jsonify({
            'status': 'success',
            'message': '数据处理完成',
            'data': {
                'original_count': len(df),
                'cleaned_count': len(cleaned_df),
                'features': features.head(10).to_dict('records')
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@data_bp.route('/features', methods=['POST'])
def extract_features():
    """提取特征"""
    try:
        data = request.get_json()
        logs = data.get('logs', [])
        
        df = pd.DataFrame(logs)
        features = processor.extract_features(df)
        
        return jsonify({
            'status': 'success',
            'data': {
                'features': features.to_dict('records'),
                'feature_names': list(features.columns)
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@data_bp.route('/stats', methods=['POST'])
def get_data_stats():
    """获取数据统计"""
    try:
        data = request.get_json()
        logs = data.get('logs', [])
        
        df = pd.DataFrame(logs)
        
        stats = {
            'total_records': len(df),
            'unique_ips': df['ip'].nunique() if 'ip' in df.columns else 0,
            'attack_distribution': df['label'].value_counts().to_dict() if 'label' in df.columns else {},
            'time_range': {
                'start': df['timestamp'].min() if 'timestamp' in df.columns else None,
                'end': df['timestamp'].max() if 'timestamp' in df.columns else None
            }
        }
        
        return jsonify({
            'status': 'success',
            'data': stats
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500
