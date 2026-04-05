"""
推理时模型加载：优先使用 model_registry 中「当前激活」版本对应的 m{id}_*.pkl，
失败则回退到 legacy 文件名 attack_detector_*.pkl。

多模型竞选（ab_config.model_ids）：split 按 seed 选其一；ensemble 为多数票融合（见 _ensemble_predict_n）。
"""

import os
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from config import MODEL_DIR
from modules.attack_detector import AttackDetector
from models.model_registry import get_active_model, get_model_by_id


def registry_prefix(model_id: int) -> str:
    return AttackDetector.registry_model_name(model_id)


def registry_artifacts_exist(model_id: int, model_type: str) -> bool:
    """检查磁盘上是否存在该注册版本所需的分类器与 scaler 文件。"""
    p = registry_prefix(model_id)
    scaler = os.path.join(MODEL_DIR, f'{p}_scaler.pkl')
    if model_type == 'xgboost':
        clf = os.path.join(MODEL_DIR, f'{p}_xgb.pkl')
    else:
        clf = os.path.join(MODEL_DIR, f'{p}_rf.pkl')
    return os.path.isfile(scaler) and os.path.isfile(clf)


def ensure_detector_loaded(
    detector: AttackDetector, model_type: str = 'xgboost'
) -> Tuple[bool, Dict[str, Any]]:
    """
    确保 detector 已加载可用于 predict 的模型。

    Returns:
        (success, meta)  meta 含 model_registry_id, version, source in ('registry','legacy','none')
    """
    meta: Dict[str, Any] = {
        'model_registry_id': None,
        'version': None,
        'source': 'none',
    }
    active = get_active_model(model_type)
    if active and registry_artifacts_exist(active['id'], model_type):
        if detector.load_model_by_registry_id(active['id'], model_type):
            meta.update(
                {
                    'model_registry_id': active['id'],
                    'version': active.get('version'),
                    'source': 'registry',
                }
            )
            return True, meta

    if detector.load_model(model_type=model_type):
        meta['source'] = 'legacy'
        return True, meta

    return False, meta


def _ab_candidates_valid(ids: List[int], model_type: str) -> bool:
    if len(ids) < 2:
        return False
    for rid in ids:
        row = get_model_by_id(rid)
        if not row or row.get("model_type") != model_type:
            return False
        if not registry_artifacts_exist(rid, model_type):
            return False
    return True


def _split_pick_index(seed: str, n: int, traffic_to_b: float) -> int:
    """n==2 时与旧版一致：r < traffic_to_b → 索引 1(B)，否则 0(A)；n>2 时在 [0,n) 上均分。"""
    from models.ab_experiment import ab_ratio_from_seed

    r = ab_ratio_from_seed(seed)
    if n == 2:
        return 1 if r < float(traffic_to_b) else 0
    return min(int(r * n), n - 1)


def _split_variant_label(n: int, idx: int) -> str:
    """与旧告警统计兼容：两路仍为 a/b；多路为 s0、s1…"""
    if n == 2:
        return "b" if idx == 1 else "a"
    return f"s{idx}"


def ensure_detector_for_inference(
    detector: AttackDetector,
    model_type: str = "xgboost",
    ab_seed: Optional[str] = None,
) -> Tuple[bool, Dict[str, Any]]:
    """
    若开启多模型竞选且 split：按 seed 选一条候选加载；否则同 ensure_detector_loaded。
    """
    from models.ab_experiment import get_ab_config

    cfg = get_ab_config()
    ids = list(cfg.get("model_ids") or []) if cfg else []
    if (
        cfg
        and cfg.get("enabled")
        and ab_seed
        and cfg.get("model_type") == model_type
        and (cfg.get("mode") or "split") == "split"
        and len(ids) >= 2
        and _ab_candidates_valid(ids, model_type)
    ):
        idx = _split_pick_index(ab_seed, len(ids), float(cfg.get("traffic_to_b") or 0.5))
        rid = ids[idx]
        row = get_model_by_id(rid)
        variant = _split_variant_label(len(ids), idx)
        if row and detector.load_model_by_registry_id(rid, model_type):
            return True, {
                "model_registry_id": rid,
                "version": row.get("version"),
                "source": "registry_ab",
                "ab_variant": variant,
                "ab_candidate_index": idx,
                "ab_model_ids": ids,
            }

    return ensure_detector_loaded(detector, model_type)


def _ensemble_predict_n(
    detector: AttackDetector,
    X,
    model_type: str,
    ids: List[int],
) -> Tuple[Optional[np.ndarray], Optional[np.ndarray], Dict[str, Any]]:
    """
    群体决策：多模型各自给出预测类别，按 **多数票（硬投票）** 定最终标签；
    平票时用各类别上的 **平均概率** 在平局类中择优。
    返回的 probabilities 为「票数占比」（每行对 4 类之和为 1），便于前端展示共识强度。
    """
    fail_meta: Dict[str, Any] = {
        "model_registry_id": None,
        "version": None,
        "source": "none",
        "ab_variant": None,
    }
    rows = [get_model_by_id(rid) for rid in ids]
    if not all(rows):
        return None, None, fail_meta

    probas: List[np.ndarray] = []
    preds_list: List[np.ndarray] = []
    for rid in ids:
        if not detector.load_model_by_registry_id(rid, model_type):
            return None, None, fail_meta
        pred, proba = detector.predict(X, model_type)
        preds_list.append(np.asarray(pred).astype(int))
        probas.append(np.asarray(proba))

    m_models = len(preds_list)
    stacked = np.stack(preds_list, axis=0)
    n_samples = stacked.shape[1]
    pred_final = np.zeros(n_samples, dtype=int)
    prob_out = np.zeros((n_samples, 4), dtype=float)

    for j in range(n_samples):
        votes = stacked[:, j]
        cnt = np.bincount(votes, minlength=4)[:4].astype(float)
        prob_out[j] = cnt / float(m_models)
        max_c = int(cnt.max())
        candidates = np.where(cnt == max_c)[0]
        if len(candidates) == 1:
            pred_final[j] = int(candidates[0])
        else:
            mp = np.mean([probas[i][j] for i in range(m_models)], axis=0)
            pred_final[j] = int(max(candidates, key=lambda c: float(mp[int(c)])))

    agreement = float(np.mean(np.all(stacked == stacked[0:1], axis=0)))

    ver = "+".join(str(r.get("version") or "") for r in rows)
    meta = {
        "model_registry_id": ids[0],
        "version": ver,
        "source": "registry_ensemble",
        "ab_variant": "ensemble",
        "ensemble_agreement": agreement,
        "ab_model_ids": ids,
        "ensemble_fusion": "majority_vote",
    }
    return pred_final, prob_out, meta


def pack_inference_response(meta: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """API 中 inference 字段的单一结构；省略值为 None 的键，减少冗余。"""
    if not meta:
        return {}
    keys = (
        "model_registry_id",
        "version",
        "source",
        "ab_variant",
        "ensemble_agreement",
        "ab_model_ids",
        "ensemble_fusion",
    )
    out: Dict[str, Any] = {}
    for k in keys:
        v = meta.get(k)
        if v is not None:
            out[k] = v
    return out


def predict_with_ab_policy(
    detector: AttackDetector,
    X,
    model_type: str = "xgboost",
    ab_seed: Optional[str] = None,
):
    """
    统一预测入口：启用竞选且 ensemble → 多模型多数票；split 且带 seed → 单模型分流；
    否则走 ensure_detector_for_inference（内部再退回当前激活 / legacy）。
    """
    from models.ab_experiment import get_ab_config

    cfg = get_ab_config()
    ids = list(cfg.get("model_ids") or []) if cfg else []

    use_ab = (
        cfg
        and cfg.get("enabled")
        and cfg.get("model_type") == model_type
        and len(ids) >= 2
        and _ab_candidates_valid(ids, model_type)
    )
    if use_ab:
        mode = cfg.get("mode") or "split"
        if mode == "ensemble":
            p, pr, m = _ensemble_predict_n(detector, X, model_type, ids)
            if p is not None:
                return p, pr, m
        elif ab_seed:
            ok, m = ensure_detector_for_inference(detector, model_type, ab_seed)
            if ok:
                p, pr = detector.predict(X, model_type)
                return p, pr, m

    ok, m = ensure_detector_for_inference(detector, model_type, ab_seed)
    if not ok:
        return None, None, m
    p, pr = detector.predict(X, model_type)
    return p, pr, m
