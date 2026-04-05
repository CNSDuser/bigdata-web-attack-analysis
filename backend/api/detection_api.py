from flask import Blueprint, jsonify, request
import pandas as pd
import numpy as np
import json
import hashlib

from modules.attack_detector import AttackDetector
from modules.data_processor import DataProcessor
from config import ATTACK_TYPES, APACHE_LABELED_MAX_TRAIN_ROWS
from services.training import train_register_and_persist
from services.inference import ensure_detector_loaded, predict_with_ab_policy, pack_inference_response

detection_bp = Blueprint('detection', __name__)
detector = AttackDetector()
processor = DataProcessor()

DETECTION_FEATURE_COUNT = 10

@detection_bp.route('/train', methods=['POST'])
def train_model():
    """训练检测模型"""
    try:
        data = request.get_json() or {}
        model_type = data.get('model_type', 'xgboost')
        max_rows = int(data.get('max_rows', APACHE_LABELED_MAX_TRAIN_ROWS))
        max_rows = max(500, min(max_rows, APACHE_LABELED_MAX_TRAIN_ROWS))
        sampling = data.get('sampling')
        use_chunked = data.get('use_chunked')
        if use_chunked is not None:
            use_chunked = bool(use_chunked)
        prefer_materialized = data.get('prefer_materialized', True)
        if prefer_materialized is not None:
            prefer_materialized = bool(prefer_materialized)

        df = processor.load_apache_labeled_dataframe(
            max_rows=max_rows,
            random_state=int(data.get('random_state', 42)),
            sampling=sampling,
            use_chunked=use_chunked,
            prefer_materialized=prefer_materialized,
        )
        pipeline = processor.get_last_apache_pipeline_info()

        result, model_id, version, duration_ms = train_register_and_persist(
            detector,
            processor,
            df,
            model_type,
            feature_count=DETECTION_FEATURE_COUNT,
            dataset_name='ApacheAccessLabeled',
        )

        return jsonify({
            'status': 'success',
            'message': f'{model_type} {version} 已在 ApacheAccessLabeled 上训练并注册（{len(df)} 条）',
            'data': {
                'accuracy': result['accuracy'],
                'classification_report': result['classification_report'],
                'train_rows': len(df),
                'dataset': 'ApacheAccessLabeled',
                'model_id': model_id,
                'version': version,
                'duration_ms': duration_ms,
                'pipeline': pipeline,
            }
        })
    except FileNotFoundError as e:
        return jsonify({
            'status': 'error',
            'message': str(e),
        }), 503
    except ValueError as e:
        return jsonify({
            'status': 'error',
            'message': str(e),
        }), 400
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
        ab_seed = data.get('ab_seed')
        if ab_seed is None and logs is not None:
            ab_seed = hashlib.sha256(
                json.dumps(logs, sort_keys=True, default=str).encode('utf-8')
            ).hexdigest()

        if not logs:
            return jsonify({
                'status': 'error',
                'message': '没有提供日志数据'
            }), 400

        df = pd.DataFrame(logs)
        features = processor.extract_features(df)

        predictions, probabilities, inf_meta = predict_with_ab_policy(
            detector, features, model_type, ab_seed
        )
        if predictions is None:
            return jsonify({
                'status': 'error',
                'message': '未找到已训练模型，请先训练或从模型管理完成训练',
            }), 503
        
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
                },
                'inference': pack_inference_response(inf_meta),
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
        
        ensure_detector_loaded(detector, model_type)
        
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
        from models.model_registry import get_active_model
        active_xgb = get_active_model('xgboost')
        active_rf = get_active_model('random_forest')
        return jsonify({
            'status': 'success',
            'data': {
                'available_models': ['xgboost', 'random_forest'],
                'attack_types': ATTACK_TYPES,
                'xgb_loaded': detector.xgb_model is not None,
                'rf_loaded': detector.rf_model is not None,
                'if_loaded': detector.isolation_forest is not None,
                'active_xgboost': active_xgb,
                'active_random_forest': active_rf,
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500
