import sqlite3
import json
from datetime import datetime
from config import DB_PATH


def _get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_alert_db():
    conn = _get_conn()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            level TEXT NOT NULL,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            detail TEXT,
            source_ip TEXT,
            url TEXT,
            status TEXT DEFAULT 'unread',
            created_at TEXT NOT NULL
        )
    ''')
    conn.commit()
    for col, typ in (
        ('model_registry_id', 'INTEGER'),
        ('ab_variant', 'TEXT'),
        ('false_positive', 'INTEGER'),
    ):
        try:
            conn.execute(f'ALTER TABLE alerts ADD COLUMN {col} {typ}')
            conn.commit()
        except sqlite3.OperationalError:
            pass
    conn.close()


def create_alert(level, alert_type, title, detail='', source_ip='', url=''):
    conn = _get_conn()
    conn.execute(
        '''INSERT INTO alerts (level, type, title, detail, source_ip, url, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'unread', ?)''',
        (level, alert_type, title, detail, source_ip, url, datetime.now().isoformat())
    )
    conn.commit()
    conn.close()


def create_alerts_batch(alerts_list):
    """批量创建告警；可选 model_registry_id、ab_variant（多模型竞选分支）。"""
    conn = _get_conn()
    now = datetime.now().isoformat()
    for a in alerts_list:
        conn.execute(
            '''INSERT INTO alerts (level, type, title, detail, source_ip, url, status, created_at,
               model_registry_id, ab_variant, false_positive)
               VALUES (?, ?, ?, ?, ?, ?, 'unread', ?, ?, ?, NULL)''',
            (
                a.get('level', 'medium'),
                a.get('type', '未知'),
                a.get('title', ''),
                a.get('detail', ''),
                a.get('source_ip', ''),
                a.get('url', ''),
                now,
                a.get('model_registry_id'),
                a.get('ab_variant'),
            ),
        )
    conn.commit()
    conn.close()


def get_alerts(limit=100, offset=0, status_filter=None, level_filter=None):
    conn = _get_conn()
    query = 'SELECT * FROM alerts WHERE 1=1'
    params = []
    if status_filter:
        query += ' AND status = ?'
        params.append(status_filter)
    if level_filter:
        query += ' AND level = ?'
        params.append(level_filter)
    query += ' ORDER BY id DESC LIMIT ? OFFSET ?'
    params.extend([limit, offset])
    rows = conn.execute(query, params).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_alert_counts():
    conn = _get_conn()
    total = conn.execute('SELECT COUNT(*) FROM alerts').fetchone()[0]
    unread = conn.execute("SELECT COUNT(*) FROM alerts WHERE status = 'unread'").fetchone()[0]
    by_level = {}
    for row in conn.execute("SELECT level, COUNT(*) as cnt FROM alerts GROUP BY level").fetchall():
        by_level[row['level']] = row['cnt']
    conn.close()
    return {'total': total, 'unread': unread, 'by_level': by_level}


def update_alert_status(alert_id, new_status):
    conn = _get_conn()
    cursor = conn.execute(
        'UPDATE alerts SET status = ? WHERE id = ?', (new_status, alert_id)
    )
    conn.commit()
    updated = cursor.rowcount > 0
    conn.close()
    return updated


def batch_update_status(alert_ids, new_status):
    conn = _get_conn()
    placeholders = ','.join('?' * len(alert_ids))
    conn.execute(
        f'UPDATE alerts SET status = ? WHERE id IN ({placeholders})',
        [new_status] + list(alert_ids)
    )
    conn.commit()
    conn.close()


def mark_all_read():
    conn = _get_conn()
    conn.execute("UPDATE alerts SET status = 'read' WHERE status = 'unread'")
    conn.commit()
    conn.close()


def set_alert_false_positive(alert_id: int, is_false_positive: bool) -> bool:
    """标记告警是否为误报（用于多模型竞选按分支反馈统计）。"""
    conn = _get_conn()
    cur = conn.execute(
        'UPDATE alerts SET false_positive = ? WHERE id = ?',
        (1 if is_false_positive else 0, int(alert_id)),
    )
    conn.commit()
    ok = cur.rowcount > 0
    conn.close()
    return ok


def get_ab_feedback_stats():
    """按竞选分支汇总告警数与已标误报数。"""
    conn = _get_conn()
    rows = conn.execute(
        """
        SELECT ab_variant,
               COUNT(*) AS total,
               SUM(CASE WHEN false_positive = 1 THEN 1 ELSE 0 END) AS false_positives,
               SUM(CASE WHEN false_positive = 0 THEN 1 ELSE 0 END) AS confirmed_attack
        FROM alerts
        WHERE ab_variant IS NOT NULL AND ab_variant != ''
        GROUP BY ab_variant
        """
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]
