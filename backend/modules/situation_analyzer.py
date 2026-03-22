import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from collections import Counter
from config import ATTACK_TYPES

class SituationAnalyzer:
    """安全态势分析模块"""
    
    def __init__(self):
        self.attack_types = ATTACK_TYPES
    
    def analyze_attack_trend(self, attacks_df, time_range='24H'):
        """分析攻击趋势"""
        if attacks_df.empty:
            return []
        
        attacks_df['timestamp'] = pd.to_datetime(attacks_df['timestamp'])
        
        now = datetime.now()
        if time_range == '24H':
            start_time = now - timedelta(hours=24)
            freq = 'H'
        elif time_range == '7D':
            start_time = now - timedelta(days=7)
            freq = 'D'
        elif time_range == '30D':
            start_time = now - timedelta(days=30)
            freq = 'D'
        else:
            start_time = now - timedelta(hours=24)
            freq = 'H'
        
        filtered_df = attacks_df[attacks_df['timestamp'] >= start_time]
        
        if filtered_df.empty:
            return []
        
        trend = filtered_df.groupby([
            pd.Grouper(key='timestamp', freq=freq)
        ]).size().reset_index(name='count')
        
        trend['timestamp'] = trend['timestamp'].dt.strftime('%Y-%m-%d %H:%M:%S')
        
        return trend.to_dict('records')
    
    def analyze_attack_distribution(self, attacks_df):
        """分析攻击类型分布"""
        if attacks_df.empty:
            return []
        
        distribution = attacks_df['attack_type'].value_counts()
        
        result = []
        for attack_type, count in distribution.items():
            result.append({
                'type': self.attack_types.get(attack_type, '未知'),
                'count': int(count),
                'percentage': round(count / len(attacks_df) * 100, 2)
            })
        
        return result
    
    def analyze_attack_source(self, attacks_df):
        """分析攻击来源"""
        if attacks_df.empty:
            return []
        
        ip_stats = attacks_df.groupby('ip').agg({
            'attack_type': lambda x: list(x),
            'timestamp': 'count'
        }).reset_index()
        
        ip_stats.columns = ['ip', 'attack_types', 'count']
        
        result = []
        for _, row in ip_stats.iterrows():
            attack_type_dist = Counter(row['attack_types'])
            main_attack = max(attack_type_dist, key=attack_type_dist.get)
            
            result.append({
                'ip': row['ip'],
                'count': int(row['count']),
                'main_attack_type': self.attack_types.get(main_attack, '未知'),
                'attack_types': [
                    self.attack_types.get(at, '未知') 
                    for at in set(row['attack_types'])
                ]
            })
        
        result.sort(key=lambda x: x['count'], reverse=True)
        
        return result[:20]
    
    def analyze_geographic_distribution(self, attacks_df):
        """分析地理分布（模拟）"""
        if attacks_df.empty:
            return []
        
        ip_countries = self._simulate_ip_location(attacks_df['ip'].unique())
        
        attacks_with_location = attacks_df.copy()
        attacks_with_location['country'] = attacks_with_location['ip'].map(ip_countries)
        
        geo_dist = attacks_with_location.groupby('country').size().reset_index(name='count')
        
        result = []
        for _, row in geo_dist.iterrows():
            result.append({
                'country': row['country'],
                'count': int(row['count']),
                'percentage': round(row['count'] / len(attacks_df) * 100, 2)
            })
        
        result.sort(key=lambda x: x['count'], reverse=True)
        
        return result
    
    def analyze_time_pattern(self, attacks_df):
        """分析时间模式"""
        if attacks_df.empty:
            return {'hourly': [], 'daily': []}
        
        attacks_df['timestamp'] = pd.to_datetime(attacks_df['timestamp'])
        
        attacks_df['hour'] = attacks_df['timestamp'].dt.hour
        hourly_pattern = attacks_df.groupby('hour').size().reset_index(name='count')
        
        attacks_df['day_of_week'] = attacks_df['timestamp'].dt.dayofweek
        daily_pattern = attacks_df.groupby('day_of_week').size().reset_index(name='count')
        
        day_names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
        daily_pattern['day_name'] = daily_pattern['day_of_week'].map(
            lambda x: day_names[x]
        )
        
        return {
            'hourly': [
                {'hour': int(row['hour']), 'count': int(row['count'])}
                for _, row in hourly_pattern.iterrows()
            ],
            'daily': [
                {'day': row['day_name'], 'count': int(row['count'])}
                for _, row in daily_pattern.iterrows()
            ]
        }
    
    def calculate_security_score(self, attacks_df, total_requests=1000):
        """计算安全评分"""
        if total_requests == 0:
            return 100
        
        attack_count = len(attacks_df[attacks_df['attack_type'] != 0])
        
        attack_rate = attack_count / total_requests
        
        base_score = 100
        
        score = base_score - (attack_rate * 100)
        
        if attack_count > 100:
            score -= 10
        if attack_count > 500:
            score -= 20
        
        sql_injection_count = len(attacks_df[attacks_df['attack_type'] == 1])
        if sql_injection_count > 0:
            score -= sql_injection_count * 0.5
        
        return max(0, min(100, round(score, 2)))
    
    def generate_situation_report(self, attacks_df, total_requests=1000):
        """生成态势报告"""
        report = {
            'timestamp': datetime.now().isoformat(),
            'summary': {
                'total_requests': total_requests,
                'total_attacks': len(attacks_df[attacks_df['attack_type'] != 0]),
                'attack_rate': round(
                    len(attacks_df[attacks_df['attack_type'] != 0]) / total_requests * 100, 2
                ) if total_requests > 0 else 0,
                'security_score': self.calculate_security_score(attacks_df, total_requests)
            },
            'attack_trend': self.analyze_attack_trend(attacks_df),
            'attack_distribution': self.analyze_attack_distribution(attacks_df),
            'attack_sources': self.analyze_attack_source(attacks_df)[:10],
            'geographic_distribution': self.analyze_geographic_distribution(attacks_df)[:10],
            'time_pattern': self.analyze_time_pattern(attacks_df)
        }
        
        return report
    
    def _simulate_ip_location(self, ip_list):
        """模拟IP地理位置"""
        countries = ['中国', '美国', '俄罗斯', '日本', '韩国', '德国', '英国', '法国']
        
        np.random.seed(42)
        
        ip_countries = {}
        for ip in ip_list:
            ip_hash = sum(ord(c) for c in ip)
            country_idx = ip_hash % len(countries)
            ip_countries[ip] = countries[country_idx]
        
        return ip_countries
