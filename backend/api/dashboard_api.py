from flask import Blueprint, jsonify, request
import pandas as pd
from datetime import datetime
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from modules.data_processor import DataProcessor
from modules.attack_detector import AttackDetector
from modules.risk_assessor import RiskAssessor
from modules.situation_analyzer import SituationAnalyzer

dashboard_bp = Blueprint('dashboard', __name__)

processor = DataProcessor()
detector = AttackDetector()
risk_assessor = RiskAssessor()
situation_analyzer = SituationAnalyzer()

@dashboard_bp.route('/overview', methods=['GET'])
def get_overview():
    """获取仪表盘概览数据"""
    try:
        df = processor.generate_sample_logs(1000)
        
        total_requests = len(df)
        attack_count = len(df[df['label'] != 0])
        normal_count = len(df[df['label'] == 0])
        
        attack_distribution = df['label'].value_counts().to_dict()
        
        security_score = situation_analyzer.calculate_security_score(df, total_requests)
        
        return jsonify({
            'status': 'success',
            'data': {
                'total_requests': total_requests,
                'attack_count': attack_count,
                'normal_count': normal_count,
                'attack_rate': round(attack_count / total_requests * 100, 2),
                'security_score': security_score,
                'attack_distribution': attack_distribution,
                'timestamp': datetime.now().isoformat()
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@dashboard_bp.route('/realtime-stats', methods=['GET'])
def get_realtime_stats():
    """获取实时统计数据"""
    try:
        df = processor.generate_sample_logs(100)
        
        features = processor.extract_features(df)
        
        try:
            detector.load_model(model_type='xgboost')
            predictions, _ = detector.predict(features, 'xgboost')
        except:
            predictions = df['label'].values
        
        df['predicted_type'] = predictions
        
        recent_attacks = []
        for _, row in df[df['predicted_type'] != 0].head(10).iterrows():
            recent_attacks.append({
                'ip': row['ip'],
                'url': row['url'],
                'attack_type': int(row['predicted_type']),
                'timestamp': row['timestamp']
            })
        
        return jsonify({
            'status': 'success',
            'data': {
                'recent_attacks': recent_attacks,
                'timestamp': datetime.now().isoformat()
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@dashboard_bp.route('/complete-analysis', methods=['GET'])
def get_complete_analysis():
    """获取完整分析数据"""
    try:
        df = processor.generate_sample_logs(1000)
        
        features = processor.extract_features(df)
        
        try:
            detector.load_model(model_type='xgboost')
            predictions, probabilities = detector.predict(features, 'xgboost')
            df['predicted_type'] = predictions
        except:
            df['predicted_type'] = df['label']
        
        df['attack_type'] = df['predicted_type']
        
        attack_trend = situation_analyzer.analyze_attack_trend(df, '24H')
        attack_distribution = situation_analyzer.analyze_attack_distribution(df)
        attack_sources = situation_analyzer.analyze_attack_source(df)
        geo_distribution = situation_analyzer.analyze_geographic_distribution(df)
        time_pattern = situation_analyzer.analyze_time_pattern(df)
        
        top_attackers = risk_assessor.get_top_attackers(df, 10)
        
        security_report = risk_assessor.generate_security_report(df)
        
        return jsonify({
            'status': 'success',
            'data': {
                'overview': {
                    'total_requests': len(df),
                    'attack_count': len(df[df['attack_type'] != 0]),
                    'security_score': situation_analyzer.calculate_security_score(df, len(df))
                },
                'attack_trend': attack_trend,
                'attack_distribution': attack_distribution,
                'attack_sources': attack_sources[:10],
                'geographic_distribution': geo_distribution[:10],
                'time_pattern': time_pattern,
                'top_attackers': top_attackers,
                'security_report': security_report,
                'timestamp': datetime.now().isoformat()
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@dashboard_bp.route('/init-system', methods=['POST'])
def init_system():
    """初始化系统"""
    try:
        df = processor.generate_sample_logs(1000)
        
        features = processor.extract_features(df)
        labels = df['label']
        
        result = detector.train_classification_model(features, labels, 'xgboost')
        
        detector.save_model()
        
        return jsonify({
            'status': 'success',
            'message': '系统初始化完成',
            'data': {
                'model_accuracy': result['accuracy'],
                'training_samples': len(df)
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500
