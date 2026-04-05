"""
第三阶段：多模型竞选 —— 分流（每次请求选一个）或集成（概率平均）；配置为 model_ids 列表，便于扩展。
"""

import hashlib
import json
import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

from config import DB_PATH

AB_MAX_CANDIDATES = 8


def _get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_ab_db():
    conn = _get_conn()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS ab_config (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            enabled INTEGER NOT NULL DEFAULT 0,
            model_type TEXT NOT NULL DEFAULT 'xgboost',
            model_id_a INTEGER NOT NULL,
            model_id_b INTEGER NOT NULL,
            traffic_to_b REAL NOT NULL DEFAULT 0.5,
            mode TEXT NOT NULL DEFAULT 'split',
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    try:
        conn.execute("ALTER TABLE ab_config ADD COLUMN mode TEXT DEFAULT 'split'")
        conn.commit()
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE ab_config ADD COLUMN model_ids_json TEXT")
        conn.commit()
    except sqlite3.OperationalError:
        pass
    conn.close()


def _normalize_model_ids(row: Dict[str, Any]) -> List[int]:
    raw = row.get("model_ids_json")
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list) and len(parsed) >= 2:
                out = []
                for x in parsed:
                    try:
                        out.append(int(x))
                    except (TypeError, ValueError):
                        pass
                out = list(dict.fromkeys(out))
                if len(out) >= 2:
                    return out[:AB_MAX_CANDIDATES]
        except (json.JSONDecodeError, TypeError):
            pass
    a, b = row.get("model_id_a"), row.get("model_id_b")
    if a is not None and b is not None:
        return [int(a), int(b)]
    return []


def get_ab_config() -> Optional[Dict[str, Any]]:
    conn = _get_conn()
    row = conn.execute("SELECT * FROM ab_config WHERE id = 1").fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    d["model_ids"] = _normalize_model_ids(d)
    return d


def set_ab_config(
    enabled: bool,
    model_ids: List[int],
    model_type: str = "xgboost",
    traffic_to_b: float = 0.5,
    mode: str = "split",
) -> Dict[str, Any]:
    ids: List[int] = []
    for x in model_ids or []:
        try:
            ids.append(int(x))
        except (TypeError, ValueError):
            continue
    ids = list(dict.fromkeys(ids))
    if len(ids) < 2:
        raise ValueError("至少需要 2 个不同的模型 registry id")
    if len(ids) > AB_MAX_CANDIDATES:
        ids = ids[:AB_MAX_CANDIDATES]
    traffic_to_b = max(0.0, min(1.0, float(traffic_to_b)))
    mode = mode if mode in ("split", "ensemble") else "split"
    now = datetime.now().isoformat()
    id_a, id_b = ids[0], ids[1]
    payload = json.dumps(ids, ensure_ascii=False)
    conn = _get_conn()
    conn.execute("DELETE FROM ab_config WHERE id = 1")
    conn.execute(
        """
        INSERT INTO ab_config (id, enabled, model_type, model_id_a, model_id_b, traffic_to_b, mode, model_ids_json, updated_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (1 if enabled else 0, model_type, id_a, id_b, traffic_to_b, mode, payload, now),
    )
    conn.commit()
    conn.close()
    return get_ab_config() or {}


def ab_ratio_from_seed(seed: str) -> float:
    """稳定哈希 seed → [0,1)，用于与 traffic_to_b 比较决定走 A 或 B。"""
    h = hashlib.sha256(seed.encode("utf-8")).hexdigest()
    return int(h[:8], 16) / float(0xFFFFFFFF)
