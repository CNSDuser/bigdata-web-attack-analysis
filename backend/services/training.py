"""
训练完成后写入 model_registry，并保存 m{id}_*.pkl，同时保留 attack_detector_*.pkl 作为 legacy 回退。

第二阶段「数据规模叙事 / 伪增量」：
- run_scale_benchmark：多档样本量仅内存训练，不写盘、不注册。
- train_merged_pseudo_incremental：两批独立抽样合并去重后全量重训并注册（伪增量叙事）。
"""

import time
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

from models.model_registry import register_model
from modules.attack_detector import AttackDetector
from modules.data_processor import DataProcessor
from config import APACHE_LABELED_MAX_TRAIN_ROWS


FEATURE_COUNT_DEFAULT = 10


def run_scale_benchmark(
    detector: AttackDetector,
    processor: DataProcessor,
    max_rows_list: List[int],
    model_type: str,
    sampling: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    按多档 max_rows 依次训练（仅内存），不注册、不保存模型文件。
    用于实验：样本量 — 准确率 — 耗时。
    """
    runs: List[Dict[str, Any]] = []
    for n_raw in max_rows_list:
        n = max(500, min(int(n_raw), APACHE_LABELED_MAX_TRAIN_ROWS))
        t0 = time.time()
        df = processor.load_apache_labeled_dataframe(
            max_rows=n, random_state=42, sampling=sampling
        )
        features = processor.extract_features(df)
        result = detector.train_classification_model(features, df['label'], model_type)
        duration_ms = int((time.time() - t0) * 1000)
        wavg = result.get('classification_report', {}).get('weighted avg', {})
        runs.append(
            {
                'max_rows_requested': n,
                'train_samples': len(df),
                'accuracy': float(result['accuracy']),
                'duration_ms': duration_ms,
                'f1_weighted': float(wavg.get('f1-score', 0) or 0),
            }
        )
    return runs


def train_merged_pseudo_incremental(
    detector: AttackDetector,
    processor: DataProcessor,
    model_type: str,
    pool_a: int = 4000,
    pool_b: int = 4000,
    seed_a: int = 42,
    seed_b: int = 43,
    feature_count: int = FEATURE_COUNT_DEFAULT,
    sampling: Optional[str] = None,
    prefer_materialized: Optional[bool] = None,
    use_chunked: Optional[bool] = None,
) -> Tuple[Dict[str, Any], int, str, int, int, Dict[str, Any]]:
    """
    两批独立抽样合并、按 url+ip+timestamp 去重后，全量重训并注册新版本。
    非 XGBoost 在线增量，仅叙事上的「新数据与历史合并再训练」。
    抽样策略与 load_apache_labeled_dataframe 一致（默认分层）。
    """
    pool_a = max(200, min(int(pool_a), APACHE_LABELED_MAX_TRAIN_ROWS))
    pool_b = max(200, min(int(pool_b), APACHE_LABELED_MAX_TRAIN_ROWS))

    load_kw: Dict[str, Any] = {'sampling': sampling}
    if prefer_materialized is not None:
        load_kw['prefer_materialized'] = prefer_materialized
    if use_chunked is not None:
        load_kw['use_chunked'] = use_chunked

    df1 = processor.load_apache_labeled_dataframe(
        max_rows=pool_a, random_state=seed_a, **load_kw
    )
    pipe_a = dict(processor.get_last_apache_pipeline_info())
    df2 = processor.load_apache_labeled_dataframe(
        max_rows=pool_b, random_state=seed_b, **load_kw
    )
    pipe_b = dict(processor.get_last_apache_pipeline_info())
    merge_pipeline = {'batch_a': pipe_a, 'batch_b': pipe_b}
    merged = pd.concat([df1, df2], ignore_index=True)
    merged = merged.drop_duplicates(subset=['url', 'ip', 'timestamp'], keep='first')
    if len(merged) < 200:
        raise ValueError('合并去重后样本过少，请增大数据集或调大 pool')

    result, model_id, version, duration_ms = train_register_and_persist(
        detector,
        processor,
        merged,
        model_type,
        feature_count=feature_count,
        dataset_name='ApacheAccessLabeled_merged_pseudo_incremental',
    )
    return result, model_id, version, duration_ms, len(merged), merge_pipeline


def train_register_and_persist(
    detector: AttackDetector,
    processor: DataProcessor,
    df,
    model_type: str,
    feature_count: int = FEATURE_COUNT_DEFAULT,
    dataset_name: str = 'ApacheAccessLabeled',
) -> Tuple[Dict[str, Any], int, str, int]:
    """
    训练 → 注册版本 → 按 id 落盘 → 同步写入 legacy 文件名。

    Returns:
        (train_result, model_id, version, duration_ms)
    """
    t0 = time.time()
    features = processor.extract_features(df)
    result = detector.train_classification_model(features, df['label'], model_type)
    duration_ms = int((time.time() - t0) * 1000)

    report = result.get('classification_report', {})
    wavg = report.get('weighted avg', {})

    model_id, version = register_model(
        model_type=model_type,
        accuracy=result['accuracy'],
        precision_val=wavg.get('precision', 0),
        recall_val=wavg.get('recall', 0),
        f1_val=wavg.get('f1-score', 0),
        train_samples=len(df),
        feature_count=feature_count,
        dataset=dataset_name,
        train_duration_ms=duration_ms,
        metrics_json={
            'classification_report': report,
            'confusion_matrix': result.get('confusion_matrix'),
        },
    )

    detector.save_model_for_registry(model_id)
    detector.save_model()

    return result, model_id, version, duration_ms
