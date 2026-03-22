from flask import Blueprint, jsonify, request
import pandas as pd
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from modules.risk_assessor import RiskAssessor
from modules.situation_analyzer import SituationAnalyzer
from config import ATTACK_TYPES

analysis_bp = Blueprint('analysis', __name__)
risk_assessor = RiskAssessor()
situation_analyzer = SituationAnalyzer()

@analysis_bp.route('/risk-assessment', methods=['POST'])
def assess_risk():
    """风险评估"""
    try:
        data = request.get_json()
        attack_data = data.get('attack_data', {})
        
        assessment = risk_assessor.assess_attack(attack_data)
        
        return jsonify({
            'status': 'success',
            'data': assessment
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/ip-risk', methods=['POST'])
def assess_ip_risk():
    """IP风险评估"""
    try:
        data = request.get_json()
        ip_address = data.get('ip', '')
        attacks = data.get('attacks', [])
        
        if not ip_address or not attacks:
            return jsonify({
                'status': 'error',
                'message': '缺少IP地址或攻击数据'
            }), 400
        
        risk_info = risk_assessor.assess_ip_risk(ip_address, attacks)
        
        return jsonify({
            'status': 'success',
            'data': risk_info
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/top-attackers', methods=['POST'])
def get_top_attackers():
    """获取攻击排行"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        top_n = data.get('top_n', 10)
        
        df = pd.DataFrame(attacks)
        
        top_attackers = risk_assessor.get_top_attackers(df, top_n)
        
        return jsonify({
            'status': 'success',
            'data': top_attackers
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/security-report', methods=['POST'])
def generate_security_report():
    """生成安全报告"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        
        df = pd.DataFrame(attacks)
        
        report = risk_assessor.generate_security_report(df)
        
        return jsonify({
            'status': 'success',
            'data': report
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/attack-trend', methods=['POST'])
def analyze_attack_trend():
    """攻击趋势分析"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        time_range = data.get('time_range', '24H')
        
        df = pd.DataFrame(attacks)
        
        trend = situation_analyzer.analyze_attack_trend(df, time_range)
        
        return jsonify({
            'status': 'success',
            'data': trend
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/attack-distribution', methods=['POST'])
def analyze_attack_distribution():
    """攻击类型分布"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        
        df = pd.DataFrame(attacks)
        
        distribution = situation_analyzer.analyze_attack_distribution(df)
        
        return jsonify({
            'status': 'success',
            'data': distribution
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/attack-source', methods=['POST'])
def analyze_attack_source():
    """攻击来源分析"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        
        df = pd.DataFrame(attacks)
        
        sources = situation_analyzer.analyze_attack_source(df)
        
        return jsonify({
            'status': 'success',
            'data': sources
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/geographic-distribution', methods=['POST'])
def analyze_geographic_distribution():
    """地理分布分析"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        
        df = pd.DataFrame(attacks)
        
        geo_dist = situation_analyzer.analyze_geographic_distribution(df)
        
        return jsonify({
            'status': 'success',
            'data': geo_dist
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/time-pattern', methods=['POST'])
def analyze_time_pattern():
    """时间模式分析"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        
        df = pd.DataFrame(attacks)
        
        pattern = situation_analyzer.analyze_time_pattern(df)
        
        return jsonify({
            'status': 'success',
            'data': pattern
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

@analysis_bp.route('/situation-report', methods=['POST'])
def generate_situation_report():
    """生成态势报告"""
    try:
        data = request.get_json()
        attacks = data.get('attacks', [])
        total_requests = data.get('total_requests', 1000)
        
        df = pd.DataFrame(attacks)
        
        report = situation_analyzer.generate_situation_report(df, total_requests)
        
        return jsonify({
            'status': 'success',
            'data': report
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500
