"""模型注册表 - 记录模型训练历史和版本"""

import sqlite3
import json
from datetime import datetime
from config import DB_PATH


def _get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_model_db():
    conn = _get_conn()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS model_registry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            model_type TEXT NOT NULL,
            version TEXT NOT NULL,
            accuracy REAL DEFAULT 0,
            precision_score REAL DEFAULT 0,
            recall_score REAL DEFAULT 0,
            f1_score REAL DEFAULT 0,
            train_samples INTEGER DEFAULT 0,
            feature_count INTEGER DEFAULT 0,
            dataset TEXT DEFAULT '',
            train_duration_ms INTEGER DEFAULT 0,
            is_active INTEGER DEFAULT 0,
            metrics_json TEXT,
            created_at TEXT NOT NULL
        )
    ''')
    conn.commit()
    conn.close()


def register_model(model_type, accuracy, precision_val, recall_val, f1_val,
                    train_samples, feature_count, dataset, train_duration_ms,
                    metrics_json=None):
    conn = _get_conn()
    existing = conn.execute(
        'SELECT COUNT(*) FROM model_registry WHERE model_type = ?', (model_type,)
    ).fetchone()[0]
    version = f'v{existing + 1}.0'

    conn.execute(
        'UPDATE model_registry SET is_active = 0 WHERE model_type = ?', (model_type,)
    )

    conn.execute(
        '''INSERT INTO model_registry
           (model_type, version, accuracy, precision_score, recall_score, f1_score,
            train_samples, feature_count, dataset, train_duration_ms, is_active,
            metrics_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)''',
        (model_type, version, accuracy, precision_val, recall_val, f1_val,
         train_samples, feature_count, dataset, train_duration_ms,
         json.dumps(metrics_json, ensure_ascii=False) if metrics_json else None,
         datetime.now().isoformat())
    )
    conn.commit()
    model_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
    conn.close()
    return model_id, version


def get_all_models(model_type=None):
    conn = _get_conn()
    if model_type:
        rows = conn.execute(
            'SELECT * FROM model_registry WHERE model_type = ? ORDER BY id DESC',
            (model_type,)
        ).fetchall()
    else:
        rows = conn.execute(
            'SELECT * FROM model_registry ORDER BY id DESC'
        ).fetchall()
    conn.close()
    result = []
    for r in rows:
        d = dict(r)
        if d.get('metrics_json'):
            try:
                d['metrics_json'] = json.loads(d['metrics_json'])
            except Exception:
                pass
        result.append(d)
    return result


def get_model_by_id(model_id):
    conn = _get_conn()
    row = conn.execute("SELECT * FROM model_registry WHERE id = ?", (int(model_id),)).fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    if d.get("metrics_json"):
        try:
            d["metrics_json"] = json.loads(d["metrics_json"])
        except Exception:
            pass
    return d


def get_active_model(model_type):
    conn = _get_conn()
    row = conn.execute(
        'SELECT * FROM model_registry WHERE model_type = ? AND is_active = 1',
        (model_type,)
    ).fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    if d.get('metrics_json'):
        try:
            d['metrics_json'] = json.loads(d['metrics_json'])
        except Exception:
            pass
    return d


def set_active_model(model_id):
    conn = _get_conn()
    row = conn.execute('SELECT model_type FROM model_registry WHERE id = ?', (model_id,)).fetchone()
    if not row:
        conn.close()
        return False
    conn.execute(
        'UPDATE model_registry SET is_active = 0 WHERE model_type = ?', (row['model_type'],)
    )
    conn.execute(
        'UPDATE model_registry SET is_active = 1 WHERE id = ?', (model_id,)
    )
    conn.commit()
    conn.close()
    return True
