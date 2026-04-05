import math
import os
import pandas as pd
import numpy as np
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse, parse_qs

from config import (
    LABELED_APACHE_CSV,
    LABELED_APACHE_PARQUET,
    APACHE_LABELED_MAX_TRAIN_ROWS,
    APACHE_LABELED_CHUNK_ROWS,
    APACHE_CSV_CHUNK_BYTES_THRESHOLD,
    APACHE_PARSED_MATERIALIZED_PARQUET,
    APACHE_LABELED_SAMPLING_DEFAULT,
    APACHE_STRATIFIED_MIN_ROWS,
)

class DataProcessor:
    """数据处理模块 - 日志解析、清洗、特征工程"""
    
    def __init__(self):
        self.special_chars = r'[\'\"<>(){}[\]|&;$]'
        self.sql_keywords = ['select', 'union', 'insert', 'update', 'delete', 'drop', 'exec', 'script']
        self.xss_patterns = [
            '<script', 'javascript:', 'onerror', 'onload', 'alert(',
            '%3cscript', 'onerror=', '<img', 'document.cookie',
        ]
        self._last_apache_load_info: Dict[str, Any] = {}
    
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
        if match:
            return match.group(1)
        match = re.search(
            r'\b(GET|POST|PUT|DELETE|HEAD|OPTIONS)\s+\S+\s+HTTP/', log_entry, re.I
        )
        return match.group(1).upper() if match else 'GET'
    
    def _extract_url(self, log_entry):
        """提取URL"""
        match = re.search(r'"[A-Z]+\s+(.*?)\s+HTTP', log_entry)
        if match:
            return match.group(1)
        match = re.search(
            r'\b(GET|POST|PUT|DELETE|HEAD|OPTIONS)\s+(\S+?)\s+HTTP/', log_entry, re.I
        )
        return match.group(2) if match else ''
    
    def _extract_status(self, log_entry):
        """提取状态码"""
        match = re.search(r'HTTP/\d\.\d"\s+(\d+)', log_entry)
        if match:
            return int(match.group(1))
        match = re.search(r'HTTP/1\.\d\s+(\d{3})\b', log_entry)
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

    def _url_heuristic_attack_class(self, url):
        """将恶意 URL 粗分为 1=SQL 2=XSS 3=扫描/其它（用于 BAHAYA 子类）。"""
        u = (url or '').lower()
        if any(k in u for k in self.sql_keywords):
            return 1
        if any(p in u for p in self.xss_patterns):
            return 2
        scan_hints = (
            '/admin', '/.env', 'wp-admin', 'phpmyadmin', 'cgi-bin', 'shell',
            'cmd=', 'eval(', '../', '/.git'
        )
        if any(h in u for h in scan_hints):
            return 3
        return 3

    def map_apache_dataset_label(self, url, raw_label):
        """ApacheAccessLabeled: AMAN / DICURIGAI / BAHAYA → 模型 0–3。"""
        s = str(raw_label).strip().upper()
        if s == 'AMAN':
            return 0
        if s == 'DICURIGAI':
            return 3
        if s == 'BAHAYA':
            return self._url_heuristic_attack_class(url)
        return 0

    def row_from_access_log_line(self, line, label_int=0):
        """单行访问日志 → 与 generate_sample_logs 一致的字段（供 predict / 训练）。"""
        line = (line or '').strip()
        if not line:
            return None
        parsed = self.parse_log(line) or {}
        url = ''
        method = 'GET'
        status = 200
        ua = ''
        ip = ''
        ts = datetime.now().strftime('%d/%b/%Y:%H:%M:%S')
        if parsed:
            url = (parsed.get('url') or '').strip()
            method = parsed.get('method') or 'GET'
            status = parsed.get('status_code', 200)
            ua = parsed.get('user_agent') or ''
            ip = (parsed.get('ip') or '').strip()
            ts = parsed.get('timestamp') or ts
        if not url:
            m = re.search(
                r'\b(GET|POST|PUT|DELETE|HEAD|OPTIONS)\s+(\S+?)\s+HTTP/', line, re.I
            )
            if not m:
                return None
            method, url = m.group(1).upper(), m.group(2)
            parts = line.split()
            if parts:
                ip = ip or parts[0]
            status = self._extract_status(line)
            ua = ua or self._extract_user_agent(line)
        if not url:
            return None
        return {
            'log': line,
            'ip': ip or '0.0.0.0',
            'timestamp': str(ts),
            'method': method,
            'url': url,
            'status_code': int(status) if status is not None else 200,
            'user_agent': ua or '',
            'label': int(label_int),
        }

    def get_last_apache_pipeline_info(self) -> Dict[str, Any]:
        """最近一次 load_apache_labeled_dataframe 的管线元信息（供 API 返回）。"""
        return dict(self._last_apache_load_info)

    def _read_apache_labeled_source_df(self):
        if os.path.isfile(LABELED_APACHE_PARQUET):
            return pd.read_parquet(LABELED_APACHE_PARQUET)
        if os.path.isfile(LABELED_APACHE_CSV):
            return pd.read_csv(LABELED_APACHE_CSV, encoding='utf-8')
        raise FileNotFoundError(
            '未找到 ApacheAccessLabeled 数据，请运行 scripts/download_apache_access_labeled.py'
        )

    def _resolve_apache_source(self) -> Tuple[str, str]:
        if os.path.isfile(LABELED_APACHE_PARQUET):
            return 'parquet', LABELED_APACHE_PARQUET
        if os.path.isfile(LABELED_APACHE_CSV):
            return 'csv', LABELED_APACHE_CSV
        raise FileNotFoundError(
            '未找到 ApacheAccessLabeled 数据，请运行 scripts/download_apache_access_labeled.py'
        )

    def _materialized_fresh_vs(self, source_path: str) -> bool:
        mp = APACHE_PARSED_MATERIALIZED_PARQUET
        if not os.path.isfile(mp):
            return False
        try:
            return os.path.getmtime(mp) >= os.path.getmtime(source_path)
        except OSError:
            return False

    def _norm_max_rows(self, max_rows: Optional[int]) -> int:
        if max_rows is None or max_rows <= 0:
            return APACHE_LABELED_MAX_TRAIN_ROWS
        return max(1, min(int(max_rows), APACHE_LABELED_MAX_TRAIN_ROWS))

    def _norm_sampling(self, sampling: Optional[str]) -> str:
        s = (sampling or APACHE_LABELED_SAMPLING_DEFAULT or 'stratified').lower()
        if s not in ('stratified', 'random', 'reservoir'):
            s = 'stratified'
        return s

    def _should_use_chunked_csv(self, csv_path: str, use_chunked: Optional[bool]) -> bool:
        if use_chunked is True:
            return True
        if use_chunked is False:
            return False
        if os.environ.get('APACHE_FORCE_CHUNKED_CSV', '').strip() == '1':
            return True
        try:
            return os.path.getsize(csv_path) >= APACHE_CSV_CHUNK_BYTES_THRESHOLD
        except OSError:
            return False

    def _record_from_raw_row(self, r) -> Optional[dict]:
        if isinstance(r, pd.Series):
            line = r.get('log', '')
            raw_lab = r.get('label', '')
        else:
            line = getattr(r, 'log', '')
            raw_lab = getattr(r, 'label', '')
        if not isinstance(line, str):
            line = str(line) if pd.notna(line) else ''
        rec = self.row_from_access_log_line(line, label_int=0)
        if not rec:
            return None
        rec['label'] = self.map_apache_dataset_label(rec['url'], raw_lab)
        return rec

    def _dataframe_from_raw_source(self, raw_df: pd.DataFrame) -> pd.DataFrame:
        rows = []
        for _, r in raw_df.iterrows():
            rec = self._record_from_raw_row(r)
            if rec:
                rows.append(rec)
        if not rows:
            raise ValueError('ApacheAccessLabeled 解析后无有效记录')
        return pd.DataFrame(rows)

    @staticmethod
    def _largest_remainder_quota(counts: Dict[int, int], max_rows: int) -> Dict[int, int]:
        labels = sorted(k for k, v in counts.items() if v > 0)
        total = sum(counts[l] for l in labels)
        if total == 0 or max_rows <= 0:
            return {}
        max_rows = min(max_rows, total)
        exact = {l: max_rows * counts[l] / total for l in labels}
        floor = {l: int(math.floor(exact[l])) for l in labels}
        rem = max_rows - sum(floor.values())
        order = sorted(labels, key=lambda l: -(exact[l] - floor[l]))
        i = 0
        while rem > 0 and order:
            floor[order[i % len(order)]] += 1
            rem -= 1
            i += 1
        while sum(floor.values()) > max_rows and order:
            richest = max(order, key=lambda l: floor[l])
            if floor[richest] > 0:
                floor[richest] -= 1
            else:
                break
        return {l: floor[l] for l in labels if floor[l] > 0}

    @staticmethod
    def _stratified_quota_min_per_class(
        counts: Dict[int, int],
        max_rows: int,
        floor_each: int = 2,
    ) -> Optional[Dict[int, int]]:
        """
        分层配额：数据集中出现的类别至少 floor_each 条（不超过该类总数），
        其余按 (count - 已预留) 比例分配，避免小样本分层后出现「某类在训练集为 0」或缺类。
        无法满足时返回 None，调用方应改用 random。
        """
        labels = sorted(k for k, v in counts.items() if v > 0)
        if not labels:
            return None
        k = len(labels)
        if max_rows < k:
            return None

        def try_floor(floor_n: int) -> Optional[Dict[int, int]]:
            base = {l: min(floor_n, counts[l]) for l in labels}
            s = sum(base.values())
            if s > max_rows:
                return None
            rem = max_rows - s
            weight = {l: max(0, counts[l] - base[l]) for l in labels}
            tw = sum(weight.values())
            quota = dict(base)
            if rem == 0:
                return quota
            if tw == 0:
                i = 0
                while rem > 0:
                    l = labels[i % k]
                    if quota[l] < counts[l]:
                        quota[l] += 1
                        rem -= 1
                    i += 1
                    if i > k * max_rows:
                        break
                return quota
            exact = {l: rem * weight[l] / tw for l in labels}
            flo = {l: int(math.floor(exact[l])) for l in labels}
            rem2 = rem - sum(flo.values())
            for l in labels:
                quota[l] = base[l] + flo[l]
            order = sorted(labels, key=lambda x: -(exact[x] - flo[x]))
            t = 0
            guard = 0
            while rem2 > 0 and guard < max_rows * k * 2:
                l = order[t % len(order)]
                if quota[l] < counts[l]:
                    quota[l] += 1
                    rem2 -= 1
                t += 1
                guard += 1
            return quota

        q = try_floor(floor_each)
        if q is not None:
            return q
        if floor_each > 1:
            return DataProcessor._stratified_quota_min_per_class(counts, max_rows, floor_each=1)
        return None

    def _subsample_parsed(
        self,
        df: pd.DataFrame,
        max_rows: int,
        sampling: str,
        random_state: int,
    ) -> pd.DataFrame:
        n = len(df)
        target = min(max_rows, APACHE_LABELED_MAX_TRAIN_ROWS, n)
        rng = np.random.RandomState(random_state)
        if target >= n:
            return df.sample(frac=1.0, random_state=random_state).reset_index(drop=True)
        if sampling == 'stratified':
            counts = {i: int(df['label'].value_counts().get(i, 0)) for i in range(4)}
            quota = self._stratified_quota_min_per_class(counts, target, floor_each=2)
            if quota is None:
                return df.sample(n=target, random_state=random_state).reset_index(drop=True)
            parts = []
            for lab, q in quota.items():
                sub = df[df['label'] == lab]
                if sub.empty or q <= 0:
                    continue
                take = min(q, len(sub))
                parts.append(sub.sample(n=take, random_state=random_state + lab))
            if not parts:
                return df.sample(n=target, random_state=random_state).reset_index(drop=True)
            picked = pd.concat(parts, ignore_index=False)
            if len(picked) < target:
                need = target - len(picked)
                rest = df.loc[df.index.difference(picked.index)]
                if not rest.empty:
                    extra = rest.sample(
                        n=min(need, len(rest)), random_state=random_state + 99
                    )
                    picked = pd.concat([picked, extra], ignore_index=False)
            return picked.sample(frac=1.0, random_state=random_state).reset_index(drop=True)
        return df.sample(n=target, random_state=random_state).reset_index(drop=True)

    def _count_labels_chunked_csv(self, csv_path: str, chunk_rows: int) -> Tuple[Dict[int, int], int]:
        counts: Dict[int, int] = {0: 0, 1: 0, 2: 0, 3: 0}
        total = 0
        for chunk in pd.read_csv(csv_path, encoding='utf-8', chunksize=chunk_rows):
            for _, r in chunk.iterrows():
                rec = self._record_from_raw_row(r)
                if not rec:
                    continue
                lb = int(rec['label'])
                counts[lb] = counts.get(lb, 0) + 1
                total += 1
        return counts, total

    @staticmethod
    def _reservoir_push(
        buf: List[dict], item: dict, seen: int, cap: int, rng: np.random.RandomState
    ) -> None:
        if cap <= 0:
            return
        if len(buf) < cap:
            buf.append(item)
            return
        j = int(rng.randint(1, seen))
        if j <= cap:
            buf[j - 1] = item

    def _parse_full_csv_chunked(self, csv_path: str, chunk_rows: int) -> pd.DataFrame:
        batches = []
        for chunk in pd.read_csv(csv_path, encoding='utf-8', chunksize=chunk_rows):
            part = self._dataframe_from_raw_source(chunk)
            if not part.empty:
                batches.append(part)
        if not batches:
            raise ValueError('ApacheAccessLabeled 解析后无有效记录')
        return pd.concat(batches, ignore_index=True)

    def _stratified_two_pass_chunked(
        self,
        csv_path: str,
        max_rows: int,
        random_state: int,
        chunk_rows: int,
    ) -> pd.DataFrame:
        counts, total = self._count_labels_chunked_csv(csv_path, chunk_rows)
        if total == 0:
            raise ValueError('ApacheAccessLabeled 解析后无有效记录')
        target = min(max_rows, APACHE_LABELED_MAX_TRAIN_ROWS, total)
        if target >= total:
            return self._parse_full_csv_chunked(csv_path, chunk_rows)
        quota = self._stratified_quota_min_per_class(counts, target, floor_each=2)
        if quota is None:
            return self._reservoir_stream_csv_chunked(csv_path, target, random_state, chunk_rows)
        rng = np.random.RandomState(random_state)
        reservoirs: Dict[int, List[dict]] = {l: [] for l in quota}
        seen_c: Dict[int, int] = {l: 0 for l in quota}
        for chunk in pd.read_csv(csv_path, encoding='utf-8', chunksize=chunk_rows):
            for _, r in chunk.iterrows():
                rec = self._record_from_raw_row(r)
                if not rec:
                    continue
                lb = int(rec['label'])
                if lb not in quota or quota[lb] <= 0:
                    continue
                seen_c[lb] += 1
                self._reservoir_push(reservoirs[lb], rec, seen_c[lb], quota[lb], rng)
        rows: List[dict] = []
        for l in sorted(reservoirs.keys()):
            rows.extend(reservoirs[l])
        if not rows:
            raise ValueError('ApacheAccessLabeled 分层抽样无有效记录')
        return pd.DataFrame(rows)

    def _reservoir_stream_csv_chunked(
        self,
        csv_path: str,
        max_rows: int,
        random_state: int,
        chunk_rows: int,
    ) -> pd.DataFrame:
        cap = min(max_rows, APACHE_LABELED_MAX_TRAIN_ROWS)
        rng = np.random.RandomState(random_state)
        buf: List[dict] = []
        seen = 0
        for chunk in pd.read_csv(csv_path, encoding='utf-8', chunksize=chunk_rows):
            for _, r in chunk.iterrows():
                rec = self._record_from_raw_row(r)
                if not rec:
                    continue
                seen += 1
                self._reservoir_push(buf, rec, seen, cap, rng)
        if not buf:
            raise ValueError('ApacheAccessLabeled 解析后无有效记录')
        return pd.DataFrame(buf)

    def build_materialized_parsed_parquet(self, force: bool = False) -> Dict[str, Any]:
        """
        分块读取 CSV（或已下载的原始 parquet 转解析），写入 APACHE_PARSED_MATERIALIZED_PARQUET。
        之后训练可优先读该文件再内存分层抽样，避免重复解析大 CSV。
        """
        import time

        try:
            import pyarrow as pa
            import pyarrow.parquet as pq
        except ImportError as e:
            raise RuntimeError('物化需要安装 pyarrow：pip install pyarrow') from e

        kind, src_path = self._resolve_apache_source()
        out_path = APACHE_PARSED_MATERIALIZED_PARQUET
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        if not force and self._materialized_fresh_vs(src_path):
            df = pd.read_parquet(out_path)
            return {
                'status': 'skipped',
                'message': '物化文件已存在且新于数据源',
                'path': out_path,
                'rows': len(df),
            }

        t0 = time.time()
        if os.path.isfile(out_path):
            try:
                os.remove(out_path)
            except OSError:
                pass
        writer = None
        total_rows = 0
        chunk_rows = APACHE_LABELED_CHUNK_ROWS

        def flush_batch(rows: List[dict]):
            nonlocal writer, total_rows
            if not rows:
                return
            batch_df = pd.DataFrame(rows)
            table = pa.Table.from_pandas(batch_df, preserve_index=False)
            if writer is None:
                writer = pq.ParquetWriter(out_path, table.schema)
            writer.write_table(table)
            total_rows += len(rows)

        buf: List[dict] = []
        flush_n = 8000

        if kind == 'csv':
            for chunk in pd.read_csv(src_path, encoding='utf-8', chunksize=chunk_rows):
                for _, r in chunk.iterrows():
                    rec = self._record_from_raw_row(r)
                    if rec:
                        buf.append(rec)
                    if len(buf) >= flush_n:
                        flush_batch(buf)
                        buf = []
        else:
            raw = pd.read_parquet(src_path)
            for _, r in raw.iterrows():
                rec = self._record_from_raw_row(r)
                if rec:
                    buf.append(rec)
                if len(buf) >= flush_n:
                    flush_batch(buf)
                    buf = []
        flush_batch(buf)
        if writer is not None:
            writer.close()
        if total_rows == 0:
            raise ValueError('物化失败：解析后无有效记录')
        return {
            'status': 'written',
            'path': out_path,
            'rows': total_rows,
            'source_kind': kind,
            'duration_ms': int((time.time() - t0) * 1000),
        }

    def load_apache_labeled_dataframe(
        self,
        max_rows: int = 20000,
        random_state: int = 42,
        sampling: Optional[str] = None,
        use_chunked: Optional[bool] = None,
        prefer_materialized: bool = True,
    ) -> pd.DataFrame:
        """
        加载 ApacheAccessLabeled：优先物化 Parquet；否则 CSV 分块或整表解析。
        抽样在「解析后的 0–3 标签」上进行（分层更符合类别语义）。
        """
        sampling_requested = self._norm_sampling(sampling)
        sampling_eff = sampling_requested
        cap = self._norm_max_rows(max_rows)
        sampling_note = None
        if (
            sampling_eff == 'stratified'
            and APACHE_STRATIFIED_MIN_ROWS > 0
            and cap < APACHE_STRATIFIED_MIN_ROWS
        ):
            sampling_note = (
                f'stratified 在样本量 {cap} 低于阈值 {APACHE_STRATIFIED_MIN_ROWS} 时自动改为 random'
                '（演示建议 ≥1500；关闭阈值可设环境变量 APACHE_STRATIFIED_MIN_ROWS=0）'
            )
            sampling_eff = 'random'

        meta: Dict[str, Any] = {
            'sampling': sampling_eff,
            'sampling_requested': sampling_requested
            if sampling_requested != sampling_eff
            else None,
            'sampling_note': sampling_note,
            'max_rows_cap': cap,
            'prefer_materialized': prefer_materialized,
            'chunked_csv': False,
            'source_kind': None,
            'parsed_rows_before_subsample': None,
            'materialized_path': None,
        }

        kind, src_path = self._resolve_apache_source()
        meta['source_kind'] = kind

        if (
            prefer_materialized
            and os.path.isfile(APACHE_PARSED_MATERIALIZED_PARQUET)
            and self._materialized_fresh_vs(src_path)
        ):
            df = pd.read_parquet(APACHE_PARSED_MATERIALIZED_PARQUET)
            meta['materialized_path'] = APACHE_PARSED_MATERIALIZED_PARQUET
            meta['parsed_rows_before_subsample'] = len(df)
            out = self._subsample_parsed(df, cap, sampling_eff, random_state)
            meta['train_rows'] = len(out)
            self._last_apache_load_info = meta
            return out

        chunk_rows = APACHE_LABELED_CHUNK_ROWS

        if kind == 'parquet':
            raw = pd.read_parquet(src_path)
            df = self._dataframe_from_raw_source(raw)
            meta['parsed_rows_before_subsample'] = len(df)
            out = self._subsample_parsed(df, cap, sampling_eff, random_state)
            meta['train_rows'] = len(out)
            self._last_apache_load_info = meta
            return out

        csv_path = src_path
        chunked = self._should_use_chunked_csv(csv_path, use_chunked)
        meta['chunked_csv'] = chunked

        if not chunked:
            raw = pd.read_csv(csv_path, encoding='utf-8')
            df = self._dataframe_from_raw_source(raw)
            meta['parsed_rows_before_subsample'] = len(df)
            out = self._subsample_parsed(df, cap, sampling_eff, random_state)
            meta['train_rows'] = len(out)
            self._last_apache_load_info = meta
            return out

        if sampling_eff == 'stratified':
            df = self._stratified_two_pass_chunked(csv_path, cap, random_state, chunk_rows)
        else:
            df = self._reservoir_stream_csv_chunked(csv_path, cap, random_state, chunk_rows)
        meta['parsed_rows_before_subsample'] = None
        meta['train_rows'] = len(df)
        self._last_apache_load_info = meta
        return df

    def load_labeled_or_synthetic(
        self,
        n_rows: int,
        random_state: int = 42,
        sampling: Optional[str] = None,
        **kwargs: Any,
    ) -> pd.DataFrame:
        """优先 ApacheAccessLabeled，缺失时回退随机样本。"""
        n_rows = int(n_rows)
        n_rows = max(1, n_rows)
        try:
            return self.load_apache_labeled_dataframe(
                max_rows=min(n_rows, APACHE_LABELED_MAX_TRAIN_ROWS),
                random_state=random_state,
                sampling=sampling,
                **kwargs,
            )
        except FileNotFoundError:
            return self.generate_sample_logs(n_rows)
