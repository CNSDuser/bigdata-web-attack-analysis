from flask import Blueprint, jsonify, request
import pandas as pd
from datetime import datetime

from config import APACHE_LABELED_MAX_TRAIN_ROWS
from modules.data_processor import DataProcessor
from modules.attack_detector import AttackDetector
from modules.risk_assessor import RiskAssessor
from modules.situation_analyzer import SituationAnalyzer
from services.training import train_register_and_persist
from services.inference import ensure_detector_loaded

dashboard_bp = Blueprint('dashboard', __name__)
DASHBOARD_FEATURE_COUNT = 10

processor = DataProcessor()
detector = AttackDetector()
risk_assessor = RiskAssessor()
situation_analyzer = SituationAnalyzer()

@dashboard_bp.route('/overview', methods=['GET'])
def get_overview():
    """获取仪表盘概览数据"""
    try:
        df = processor.load_labeled_or_synthetic(1000, random_state=42)
        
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
        df = processor.load_labeled_or_synthetic(100, random_state=43)
        
        features = processor.extract_features(df)
        
        try:
            ensure_detector_loaded(detector, 'xgboost')
            predictions, _ = detector.predict(features, 'xgboost')
        except Exception:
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
        df = processor.load_labeled_or_synthetic(1000, random_state=44)
        
        features = processor.extract_features(df)
        
        try:
            ensure_detector_loaded(detector, 'xgboost')
            predictions, probabilities = detector.predict(features, 'xgboost')
            df['predicted_type'] = predictions
        except Exception:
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
    """初始化系统（与检测/模型训练一致的数据管线：分层抽样、物化 Parquet 等）"""
    try:
        body = request.get_json() or {}
        sampling = body.get('sampling')
        uc = body.get('use_chunked')
        use_chunked = bool(uc) if uc is not None else None
        pm = body.get('prefer_materialized')
        prefer_materialized = bool(pm) if pm is not None else True
        rs = int(body.get('random_state', 42))
        try:
            df = processor.load_apache_labeled_dataframe(
                max_rows=APACHE_LABELED_MAX_TRAIN_ROWS,
                random_state=rs,
                sampling=sampling,
                use_chunked=use_chunked,
                prefer_materialized=prefer_materialized,
            )
            ds_name = 'ApacheAccessLabeled'
            pipeline = processor.get_last_apache_pipeline_info()
        except FileNotFoundError:
            df = processor.generate_sample_logs(5000)
            ds_name = 'synthetic'
            pipeline = {'source': 'synthetic', 'train_rows': len(df)}

        result, model_id, version, duration_ms = train_register_and_persist(
            detector,
            processor,
            df,
            'xgboost',
            feature_count=DASHBOARD_FEATURE_COUNT,
            dataset_name=ds_name,
        )

        return jsonify({
            'status': 'success',
            'message': '系统初始化完成',
            'data': {
                'model_accuracy': result['accuracy'],
                'training_samples': len(df),
                'model_id': model_id,
                'version': version,
                'duration_ms': duration_ms,
                'pipeline': pipeline,
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500
