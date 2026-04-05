import sqlite3
import json
from datetime import datetime
from config import DB_PATH


def _get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_task_db():
    conn = _get_conn()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            name TEXT NOT NULL,
            source TEXT NOT NULL,
            model_type TEXT NOT NULL,
            total_samples INTEGER DEFAULT 0,
            attack_count INTEGER DEFAULT 0,
            risk_level TEXT DEFAULT 'low',
            accuracy REAL DEFAULT 0,
            status TEXT DEFAULT 'running',
            result_json TEXT,
            model_registry_id INTEGER,
            model_version TEXT,
            created_at TEXT NOT NULL
        )
    ''')
    conn.commit()
    for col, typ in (
        ('model_registry_id', 'INTEGER'),
        ('model_version', 'TEXT'),
        ('ab_variant', 'TEXT'),
    ):
        try:
            conn.execute(f'ALTER TABLE tasks ADD COLUMN {col} {typ}')
            conn.commit()
        except sqlite3.OperationalError:
            pass
    conn.close()


def create_task(username, name, source, model_type, total_samples=0,
                attack_count=0, risk_level='low', accuracy=0.0,
                status='completed', result_json=None,
                model_registry_id=None, model_version=None, ab_variant=None):
    conn = _get_conn()
    conn.execute(
        '''INSERT INTO tasks
           (username, name, source, model_type, total_samples, attack_count,
            risk_level, accuracy, status, result_json, model_registry_id, model_version, ab_variant, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
        (username, name, source, model_type, total_samples, attack_count,
         risk_level, accuracy, status,
         json.dumps(result_json, ensure_ascii=False) if result_json else None,
         model_registry_id, model_version, ab_variant,
         datetime.now().isoformat())
    )
    conn.commit()
    task_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
    conn.close()
    return task_id


def get_tasks(username, limit=50):
    conn = _get_conn()
    rows = conn.execute(
        'SELECT * FROM tasks WHERE username = ? ORDER BY id DESC LIMIT ?',
        (username, limit)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_task(task_id):
    conn = _get_conn()
    row = conn.execute('SELECT * FROM tasks WHERE id = ?', (task_id,)).fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    if d.get('result_json'):
        try:
            d['result_json'] = json.loads(d['result_json'])
        except Exception:
            pass
    return d


def delete_task(task_id, username):
    conn = _get_conn()
    cursor = conn.execute(
        'DELETE FROM tasks WHERE id = ? AND username = ?', (task_id, username)
    )
    conn.commit()
    deleted = cursor.rowcount > 0
    conn.close()
    return deleted
