from flask import Blueprint, jsonify, request
import pandas as pd
import numpy as np
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from modules.attack_detector import AttackDetector
from modules.data_processor import DataProcessor
from config import ATTACK_TYPES

detection_bp = Blueprint('detection', __name__)
detector = AttackDetector()
processor = DataProcessor()

@detection_bp.route('/train', methods=['POST'])
def train_model():
    """训练检测模型"""
    try:
        data = request.get_json()
        model_type = data.get('model_type', 'xgboost')
        
        df = processor.generate_sample_logs(1000)
        
        features = processor.extract_features(df)
        labels = df['label']
        
        result = detector.train_classification_model(features, labels, model_type)
        
        detector.save_model()
        
        return jsonify({
            'status': 'success',
            'message': f'{model_type} 模型训练完成',
            'data': {
                'accuracy': result['accuracy'],
                'classification_report': result['classification_report']
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@detection_bp.route('/predict', methods=['POST'])
def predict_attack():
    """预测攻击类型"""
    try:
        data = request.get_json()
        logs = data.get('logs', [])
        model_type = data.get('model_type', 'xgboost')
        
        if not logs:
            return jsonify({
                'status': 'error',
                'message': '没有提供日志数据'
            }), 400
        
        if not detector.xgb_model and not detector.rf_model:
            detector.load_model(model_type=model_type)
        
        df = pd.DataFrame(logs)
        features = processor.extract_features(df)
        
        predictions, probabilities = detector.predict(features, model_type)
        
        results = []
        for i, (pred, prob) in enumerate(zip(predictions, probabilities)):
            results.append({
                'index': i,
                'url': logs[i].get('url', ''),
                'predicted_type': ATTACK_TYPES.get(pred, '未知'),
                'predicted_label': int(pred),
                'confidence': float(max(prob)),
                'probabilities': {
                    ATTACK_TYPES.get(j, '未知'): float(prob[j])
                    for j in range(len(prob))
                }
            })
        
        return jsonify({
            'status': 'success',
            'data': {
                'predictions': results,
                'summary': {
                    'total': len(results),
                    'attack_count': sum(1 for r in results if r['predicted_label'] != 0)
                }
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@detection_bp.route('/anomaly', methods=['POST'])
def detect_anomaly():
    """异常检测"""
    try:
        data = request.get_json()
        logs = data.get('logs', [])
        
        if not logs:
            return jsonify({
                'status': 'error',
                'message': '没有提供日志数据'
            }), 400
        
        df = pd.DataFrame(logs)
        features = processor.extract_features(df)
        
        result = detector.train_anomaly_detector(features)
        
        predictions, scores = detector.detect_anomaly(features)
        
        anomalies = []
        for i, (pred, score) in enumerate(zip(predictions, scores)):
            if pred == -1:
                anomalies.append({
                    'index': i,
                    'url': logs[i].get('url', ''),
                    'anomaly_score': float(score),
                    'is_anomaly': True
                })
        
        return jsonify({
            'status': 'success',
            'data': {
                'anomaly_count': result['anomaly_count'],
                'normal_count': result['normal_count'],
                'anomaly_ratio': result['anomaly_ratio'],
                'anomalies': anomalies[:20]
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@detection_bp.route('/feature-importance', methods=['GET'])
def get_feature_importance():
    """获取特征重要性"""
    try:
        model_type = request.args.get('model_type', 'xgboost')
        
        if not detector.xgb_model and not detector.rf_model:
            detector.load_model(model_type=model_type)
        
        feature_names = [
            'url_length', 'param_length', 'special_char_count',
            'sql_keyword_count', 'xss_pattern_count', 'has_encoded_chars',
            'path_depth', 'query_param_count', 'entropy', 'has_suspicious_extension'
        ]
        
        importance = detector.get_feature_importance(feature_names, model_type)
        
        return jsonify({
            'status': 'success',
            'data': importance
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@detection_bp.route('/model-info', methods=['GET'])
def get_model_info():
    """获取模型信息"""
    try:
        return jsonify({
            'status': 'success',
            'data': {
                'available_models': ['xgboost', 'random_forest'],
                'attack_types': ATTACK_TYPES,
                'xgb_loaded': detector.xgb_model is not None,
                'rf_loaded': detector.rf_model is not None,
                'if_loaded': detector.isolation_forest is not None
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500
