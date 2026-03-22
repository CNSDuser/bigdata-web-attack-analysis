import pandas as pd
import numpy as np
import re
from datetime import datetime
from urllib.parse import urlparse, parse_qs

class DataProcessor:
    """数据处理模块 - 日志解析、清洗、特征工程"""
    
    def __init__(self):
        self.special_chars = r'[\'\"<>(){}[\]|&;$]'
        self.sql_keywords = ['select', 'union', 'insert', 'update', 'delete', 'drop', 'exec', 'script']
        self.xss_patterns = ['<script', 'javascript:', 'onerror', 'onload', 'alert(']
    
    def parse_log(self, log_entry):
        """解析单条Web日志"""
        try:
            parts = log_entry.split()
            parsed = {
                'ip': parts[0] if len(parts) > 0 else '',
                'timestamp': self._parse_timestamp(log_entry),
                'method': self._extract_method(log_entry),
                'url': self._extract_url(log_entry),
                'status_code': self._extract_status(log_entry),
                'user_agent': self._extract_user_agent(log_entry)
            }
            return parsed
        except Exception as e:
            return None
    
    def clean_data(self, df):
        """数据清洗"""
        df = df.dropna(subset=['ip', 'url'])
        
        df = df.drop_duplicates()
        
        df['timestamp'] = pd.to_datetime(df['timestamp'], errors='coerce')
        
        df = df[df['timestamp'].notna()]
        
        return df
    
    def extract_features(self, df):
        """特征工程"""
        features = pd.DataFrame()
        
        features['url_length'] = df['url'].apply(len)
        
        features['param_length'] = df['url'].apply(self._get_param_length)
        
        features['special_char_count'] = df['url'].apply(
            lambda x: len(re.findall(self.special_chars, x))
        )
        
        features['sql_keyword_count'] = df['url'].apply(self._count_sql_keywords)
        
        features['xss_pattern_count'] = df['url'].apply(self._count_xss_patterns)
        
        features['has_encoded_chars'] = df['url'].apply(
            lambda x: 1 if '%' in x else 0
        )
        
        features['path_depth'] = df['url'].apply(
            lambda x: len(urlparse(x).path.split('/')) - 1
        )
        
        features['query_param_count'] = df['url'].apply(self._count_query_params)
        
        features['entropy'] = df['url'].apply(self._calculate_entropy)
        
        features['has_suspicious_extension'] = df['url'].apply(
            lambda x: 1 if any(ext in x.lower() for ext in ['.php', '.asp', '.jsp']) else 0
        )
        
        return features
    
    def _parse_timestamp(self, log_entry):
        """提取时间戳"""
        match = re.search(r'\[(.*?)\]', log_entry)
        if match:
            return match.group(1)
        return datetime.now().strftime('%d/%b/%Y:%H:%M:%S')
    
    def _extract_method(self, log_entry):
        """提取HTTP方法"""
        match = re.search(r'"(GET|POST|PUT|DELETE|HEAD|OPTIONS)', log_entry)
        return match.group(1) if match else 'GET'
    
    def _extract_url(self, log_entry):
        """提取URL"""
        match = re.search(r'"[A-Z]+\s+(.*?)\s+HTTP', log_entry)
        return match.group(1) if match else ''
    
    def _extract_status(self, log_entry):
        """提取状态码"""
        match = re.search(r'HTTP/\d\.\d"\s+(\d+)', log_entry)
        return int(match.group(1)) if match else 200
    
    def _extract_user_agent(self, log_entry):
        """提取User-Agent"""
        match = re.search(r'"([^"]*)"$', log_entry)
        return match.group(1) if match else ''
    
    def _get_param_length(self, url):
        """获取参数长度"""
        parsed = urlparse(url)
        return len(parsed.query) if parsed.query else 0
    
    def _count_sql_keywords(self, url):
        """统计SQL关键字数量"""
        url_lower = url.lower()
        return sum(1 for keyword in self.sql_keywords if keyword in url_lower)
    
    def _count_xss_patterns(self, url):
        """统计XSS特征数量"""
        url_lower = url.lower()
        return sum(1 for pattern in self.xss_patterns if pattern in url_lower)
    
    def _count_query_params(self, url):
        """统计查询参数数量"""
        parsed = urlparse(url)
        params = parse_qs(parsed.query)
        return len(params)
    
    def _calculate_entropy(self, text):
        """计算字符串熵值"""
        if not text:
            return 0
        
        prob = [float(text.count(c)) / len(text) for c in set(text)]
        entropy = -sum([p * np.log2(p) for p in prob])
        return entropy
    
    def generate_sample_logs(self, n_samples=1000):
        """生成示例日志数据"""
        np.random.seed(42)
        
        ips = [f"192.168.{np.random.randint(1, 255)}.{np.random.randint(1, 255)}" 
               for _ in range(n_samples)]
        
        normal_urls = [
            '/index.html',
            '/about.html',
            '/contact.php',
            '/products/list',
            '/user/profile',
            '/api/data'
        ]
        
        sql_injection_urls = [
            "/login.php?id=1' OR '1'='1",
            "/search.php?q=admin' UNION SELECT * FROM users--",
            "/product.php?id=1; DROP TABLE users--",
            "/user.php?name=admin' AND 1=1--"
        ]
        
        xss_urls = [
            "/search?q=<script>alert('XSS')</script>",
            "/comment?text=<img src=x onerror=alert(1)>",
            "/profile?name=<script>document.cookie</script>",
            "/page?input=javascript:alert('XSS')"
        ]
        
        scan_urls = [
            "/admin/",
            "/.git/config",
            "/phpMyAdmin/",
            "/wp-admin/",
            "/.env",
            "/config.php"
        ]
        
        logs = []
        for i in range(n_samples):
            attack_type = np.random.choice([0, 1, 2, 3], p=[0.7, 0.1, 0.1, 0.1])
            
            if attack_type == 0:
                url = np.random.choice(normal_urls)
            elif attack_type == 1:
                url = np.random.choice(sql_injection_urls)
            elif attack_type == 2:
                url = np.random.choice(xss_urls)
            else:
                url = np.random.choice(scan_urls)
            
            timestamp = datetime.now().strftime('%d/%b/%Y:%H:%M:%S')
            method = 'GET' if attack_type != 1 else np.random.choice(['GET', 'POST'])
            status = 200 if attack_type == 0 else np.random.choice([200, 403, 404, 500])
            
            log = f'{ips[i]} - - [{timestamp}] "{method} {url} HTTP/1.1" {status} 1234 "-" "Mozilla/5.0"'
            
            logs.append({
                'log': log,
                'ip': ips[i],
                'timestamp': timestamp,
                'method': method,
                'url': url,
                'status_code': status,
                'user_agent': 'Mozilla/5.0',
                'label': attack_type
            })
        
        return pd.DataFrame(logs)
