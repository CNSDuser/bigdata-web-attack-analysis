# services（业务服务层）

与 `api/*.py` 蓝图解耦，便于复用与单测。

| 模块 | 职责 |
|------|------|
| `inference.py` | 推理前加载模型：优先 `model_registry` 当前激活版本对应的 `m{id}_*.pkl`，否则回退 `attack_detector_*.pkl`。 |
| `training.py` | 训练后注册版本、`save_model_for_registry(id)`，并同步写入 legacy 文件名。 |
| `training.run_scale_benchmark` | **第二阶段**：多档 `max_rows` 仅内存训练，不写盘，用于规模—准确率—耗时曲线。 |
| `training.train_merged_pseudo_incremental` | **第二阶段**：两批抽样合并去重后全量重训并注册（伪增量叙事）。 |

模型文件命名（`MODEL_DIR` 下）：

- 版本化：`m<registry_id>_xgb.pkl`、`m<id>_scaler.pkl`、`m<id>_yle.pkl` 等。
- Legacy：`attack_detector_xgb.pkl` 等（与最新一次训练同步，供无注册表环境回退）。
