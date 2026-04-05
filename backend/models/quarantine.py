import sqlite3
import json
from datetime import datetime
from config import DB_PATH


def _get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_quarantine_db():
    conn = _get_conn()
    conn.execute('''CREATE TABLE IF NOT EXISTS quarantine (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        category TEXT NOT NULL,       -- file / process / connection / request / ransomware
        risk_level TEXT DEFAULT 'medium',
        title TEXT NOT NULL,
        detail TEXT DEFAULT '',
        path TEXT DEFAULT '',
        status TEXT DEFAULT 'quarantined',  -- quarantined / whitelisted / deleted / restored
        source TEXT DEFAULT 'scan',         -- scan / checkup / collector
        created_at TEXT DEFAULT (datetime('now','localtime')),
        updated_at TEXT DEFAULT (datetime('now','localtime'))
    )''')
    conn.commit()
    conn.close()


def add_quarantine_item(username, category, risk_level, title, detail='', path='', source='scan'):
    conn = _get_conn()
    cur = conn.execute(
        '''INSERT INTO quarantine (username, category, risk_level, title, detail, path, source)
           VALUES (?, ?, ?, ?, ?, ?, ?)''',
        (username, category, risk_level, title, detail, path, source)
    )
    conn.commit()
    item_id = cur.lastrowid
    conn.close()
    return item_id


def add_quarantine_batch(items):
    conn = _get_conn()
    for item in items:
        conn.execute(
            '''INSERT INTO quarantine (username, category, risk_level, title, detail, path, source)
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (item['username'], item['category'], item['risk_level'],
             item['title'], item.get('detail', ''), item.get('path', ''),
             item.get('source', 'scan'))
        )
    conn.commit()
    conn.close()


def get_quarantine_items(username, status_filter=None, category_filter=None, limit=100, offset=0):
    conn = _get_conn()
    sql = 'SELECT * FROM quarantine WHERE username = ?'
    params = [username]
    if status_filter:
        sql += ' AND status = ?'
        params.append(status_filter)
    if category_filter:
        sql += ' AND category = ?'
        params.append(category_filter)
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?'
    params.extend([limit, offset])
    rows = conn.execute(sql, params).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_quarantine_counts(username):
    conn = _get_conn()
    total = conn.execute('SELECT COUNT(*) FROM quarantine WHERE username = ?', (username,)).fetchone()[0]
    quarantined = conn.execute("SELECT COUNT(*) FROM quarantine WHERE username = ? AND status = 'quarantined'", (username,)).fetchone()[0]
    whitelisted = conn.execute("SELECT COUNT(*) FROM quarantine WHERE username = ? AND status = 'whitelisted'", (username,)).fetchone()[0]
    deleted = conn.execute("SELECT COUNT(*) FROM quarantine WHERE username = ? AND status = 'deleted'", (username,)).fetchone()[0]

    categories = {}
    for row in conn.execute("SELECT category, COUNT(*) as cnt FROM quarantine WHERE username = ? AND status = 'quarantined' GROUP BY category", (username,)).fetchall():
        categories[row['category']] = row['cnt']

    conn.close()
    return {
        'total': total, 'quarantined': quarantined,
        'whitelisted': whitelisted, 'deleted': deleted,
        'categories': categories,
    }


def update_quarantine_status(item_id, username, new_status):
    conn = _get_conn()
    conn.execute(
        "UPDATE quarantine SET status = ?, updated_at = datetime('now','localtime') WHERE id = ? AND username = ?",
        (new_status, item_id, username)
    )
    conn.commit()
    conn.close()


def batch_update_quarantine(item_ids, username, new_status):
    conn = _get_conn()
    placeholders = ','.join(['?'] * len(item_ids))
    conn.execute(
        f"UPDATE quarantine SET status = ?, updated_at = datetime('now','localtime') WHERE id IN ({placeholders}) AND username = ?",
        [new_status] + item_ids + [username]
    )
    conn.commit()
    conn.close()
