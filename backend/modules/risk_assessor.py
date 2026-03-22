import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from collections import Counter
from config import ATTACK_TYPES, RISK_SCORES

class RiskAssessor:
    """风险评估模块"""
    
    def __init__(self):
        self.risk_scores = RISK_SCORES
        self.attack_history = []
    
    def calculate_risk_score(self, attack_type, frequency=1, impact_factor=1.0):
        """计算风险评分"""
        base_score = self.risk_scores.get(attack_type, 0)
        
        frequency_multiplier = min(1 + (frequency - 1) * 0.1, 2.0)
        
        final_score = base_score * frequency_multiplier * impact_factor
        
        return min(final_score, 100)
    
    def get_risk_level(self, score):
        """获取风险等级"""
        if score >= 80:
            return 'critical'
        elif score >= 60:
            return 'high'
        elif score >= 30:
            return 'medium'
        else:
            return 'low'
    
    def assess_attack(self, attack_data):
        """评估单次攻击"""
        attack_type = ATTACK_TYPES.get(attack_data.get('attack_type', 0), '正常请求')
        
        frequency = attack_data.get('frequency', 1)
        impact_factor = attack_data.get('impact_factor', 1.0)
        
        risk_score = self.calculate_risk_score(attack_type, frequency, impact_factor)
        risk_level = self.get_risk_level(risk_score)
        
        assessment = {
            'attack_type': attack_type,
            'risk_score': round(risk_score, 2),
            'risk_level': risk_level,
            'frequency': frequency,
            'timestamp': datetime.now().isoformat(),
            'recommendation': self._get_recommendation(attack_type, risk_level)
        }
        
        self.attack_history.append(assessment)
        
        return assessment
    
    def assess_ip_risk(self, ip_address, attacks):
        """评估IP风险"""
        attack_count = len(attacks)
        attack_types = [a.get('attack_type', 0) for a in attacks]
        
        unique_attack_types = len(set(attack_types))
        
        total_risk = sum([
            self.calculate_risk_score(ATTACK_TYPES.get(a, '正常请求'))
            for a in attack_types
        ])
        
        avg_risk = total_risk / attack_count if attack_count > 0 else 0
        
        threat_level_multiplier = 1.0
        if attack_count > 10:
            threat_level_multiplier = 1.5
        if unique_attack_types > 2:
            threat_level_multiplier *= 1.3
        
        final_score = min(avg_risk * threat_level_multiplier, 100)
        
        return {
            'ip': ip_address,
            'attack_count': attack_count,
            'unique_attack_types': unique_attack_types,
            'risk_score': round(final_score, 2),
            'risk_level': self.get_risk_level(final_score),
            'should_block': final_score >= 70
        }
    
    def analyze_attack_trend(self, attacks_df, time_window='1H'):
        """分析攻击趋势"""
        if attacks_df.empty:
            return []
        
        attacks_df['timestamp'] = pd.to_datetime(attacks_df['timestamp'])
        
        trend = attacks_df.groupby([
            pd.Grouper(key='timestamp', freq=time_window),
            'attack_type'
        ]).size().reset_index(name='count')
        
        return trend.to_dict('records')
    
    def get_top_attackers(self, attacks_df, top_n=10):
        """获取攻击最频繁的IP"""
        if attacks_df.empty:
            return []
        
        ip_attacks = attacks_df.groupby('ip').agg({
            'attack_type': lambda x: list(x),
            'timestamp': 'count'
        }).reset_index()
        
        ip_attacks.columns = ['ip', 'attack_types', 'attack_count']
        
        ip_risks = []
        for _, row in ip_attacks.iterrows():
            attacks = [{'attack_type': at} for at in row['attack_types']]
            risk_info = self.assess_ip_risk(row['ip'], attacks)
            risk_info['attack_count'] = int(row['attack_count'])
            ip_risks.append(risk_info)
        
        ip_risks.sort(key=lambda x: x['risk_score'], reverse=True)
        
        return ip_risks[:top_n]
    
    def generate_security_report(self, attacks_df):
        """生成安全报告"""
        if attacks_df.empty:
            return {
                'total_attacks': 0,
                'attack_distribution': {},
                'risk_summary': {},
                'top_attackers': [],
                'recommendations': []
            }
        
        total_attacks = len(attacks_df)
        
        attack_distribution = attacks_df['attack_type'].value_counts().to_dict()
        attack_distribution = {
            ATTACK_TYPES.get(k, '未知'): int(v) 
            for k, v in attack_distribution.items()
        }
        
        risk_levels = attacks_df.apply(
            lambda row: self.get_risk_level(
                self.calculate_risk_score(ATTACK_TYPES.get(row['attack_type'], '正常请求'))
            ),
            axis=1
        ).value_counts().to_dict()
        
        top_attackers = self.get_top_attackers(attacks_df, top_n=5)
        
        recommendations = self._generate_recommendations(attack_distribution, risk_levels)
        
        return {
            'total_attacks': total_attacks,
            'attack_distribution': attack_distribution,
            'risk_summary': risk_levels,
            'top_attackers': top_attackers,
            'recommendations': recommendations,
            'report_time': datetime.now().isoformat()
        }
    
    def _get_recommendation(self, attack_type, risk_level):
        """获取安全建议"""
        recommendations = {
            'SQL注入': {
                'critical': '立即启用WAF规则，检查所有数据库查询，使用参数化查询',
                'high': '加强输入验证，使用预编译语句，限制数据库权限',
                'medium': '检查SQL注入防护措施，更新安全规则',
                'low': '监控数据库访问日志'
            },
            'XSS攻击': {
                'critical': '立即启用内容安全策略(CSP)，过滤所有用户输入',
                'high': '实施严格的输出编码，启用XSS防护头',
                'medium': '检查用户输入过滤机制',
                'low': '定期审查前端安全配置'
            },
            '扫描攻击': {
                'critical': '启用IP黑名单，限制访问频率',
                'high': '配置防扫描规则，隐藏敏感路径',
                'medium': '监控异常访问模式',
                'low': '记录扫描行为用于分析'
            }
        }
        
        return recommendations.get(attack_type, {}).get(
            risk_level, 
            '持续监控系统安全状态'
        )
    
    def _generate_recommendations(self, attack_distribution, risk_levels):
        """生成综合建议"""
        recommendations = []
        
        if attack_distribution.get('SQL注入', 0) > 0:
            recommendations.append('强化数据库安全防护，使用参数化查询')
        
        if attack_distribution.get('XSS攻击', 0) > 0:
            recommendations.append('实施内容安全策略(CSP)和输出编码')
        
        if attack_distribution.get('扫描攻击', 0) > 0:
            recommendations.append('配置访问频率限制和IP黑名单')
        
        if risk_levels.get('critical', 0) > 0 or risk_levels.get('high', 0) > 5:
            recommendations.append('建议立即启用Web应用防火墙(WAF)')
        
        recommendations.append('定期更新安全规则和监控日志')
        
        return recommendations
