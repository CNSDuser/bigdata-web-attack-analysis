from flask import Blueprint, jsonify, request
import pandas as pd
import numpy as np
import random

from config import APACHE_LABELED_DETECT_SAMPLE_CAP
from modules.data_processor import DataProcessor

data_bp = Blueprint('data', __name__)
processor = DataProcessor()


def _records_json_safe(df):
    recs = df.to_dict('records')
    for row in recs:
        for k, v in list(row.items()):
            if isinstance(v, (np.integer, np.floating)):
                row[k] = v.item()
            elif v is not None and pd.isna(v):
                row[k] = None
    return recs


@data_bp.route('/generate', methods=['POST'])
def generate_sample_data():
    """检测/分析用样本：优先 ApacheAccessLabeled，否则随机生成。"""
    try:
        data = request.get_json() or {}
        n_samples = int(data.get('n_samples', 500))
        n_samples = max(1, min(n_samples, APACHE_LABELED_DETECT_SAMPLE_CAP))
        return_limit = int(data.get('return_limit', n_samples))
        return_limit = max(1, min(return_limit, n_samples, APACHE_LABELED_DETECT_SAMPLE_CAP))

        seed = data.get('random_seed', random.randint(1, 10_000_000))
        seed = int(seed) if seed is not None else 42

        pool = min(max(n_samples * 4, 2000), 35000)
        try:
            df = processor.load_apache_labeled_dataframe(
                max_rows=pool,
                random_state=seed,
                sampling=data.get('sampling'),
            )
            df = df.iloc[:n_samples]
            dataset = 'ApacheAccessLabeled'
            msg = f'ApacheAccessLabeled 真实数据 {len(df)} 条'
        except FileNotFoundError:
            df = processor.generate_sample_logs(n_samples)
            dataset = 'synthetic'
            msg = f'随机示例数据 {len(df)} 条（未找到 ApacheAccessLabeled）'

        sample_df = df.iloc[:return_limit]

        return jsonify({
            'status': 'success',
            'message': msg,
            'data': {
                'total_records': len(df),
                'sample': _records_json_safe(sample_df),
                'dataset': dataset,
            }
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@data_bp.route('/materialize-apache', methods=['POST'])
def materialize_apache_parsed():
    """
    Level A：分块解析 ApacheAccessLabeled 写入 parsed_materialized.parquet，
    后续训练优先读该文件再内存抽样，减少重复解析。
    """
    try:
        body = request.get_json() or {}
        force = bool(body.get('force', False))
        meta = processor.build_materialized_parsed_parquet(force=force)
        return jsonify({'status': 'success', 'data': meta})
    except FileNotFoundError as e:
        return jsonify({'status': 'error', 'message': str(e)}), 503
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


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
