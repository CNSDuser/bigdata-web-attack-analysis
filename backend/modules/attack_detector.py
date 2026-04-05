import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, accuracy_score, confusion_matrix
from sklearn.preprocessing import StandardScaler, LabelEncoder
import xgboost as xgb
import joblib
import os
from config import MODEL_DIR, ATTACK_TYPES

class AttackDetector:
    """攻击检测模块 - 机器学习模型"""
    
    def __init__(self):
        self.rf_model = None
        self.xgb_model = None
        self.isolation_forest = None
        self.scaler = StandardScaler()
        self.model_dir = MODEL_DIR
        self.y_label_encoder_ = None

    def _encode_labels(self, y):
        y = np.asarray(y).astype(int)
        self.y_label_encoder_ = LabelEncoder()
        return self.y_label_encoder_.fit_transform(y)

    def _proba_to_full(self, proba_raw, model_classes):
        """将 sklearn 输出的 proba 列映射回 0–3 四列（缺失类概率为 0）。"""
        proba_full = np.zeros((proba_raw.shape[0], 4))
        if self.y_label_encoder_ is None:
            for j, c in enumerate(model_classes):
                ci = int(c)
                if 0 <= ci < 4:
                    proba_full[:, ci] = proba_raw[:, j]
            return proba_full
        for j in range(proba_raw.shape[1]):
            orig = int(self.y_label_encoder_.inverse_transform([int(model_classes[j])])[0])
            if 0 <= orig < 4:
                proba_full[:, orig] = proba_raw[:, j]
        return proba_full

    def train_classification_model(self, X, y, model_type='xgboost'):
        """训练分类模型"""
        y = np.asarray(y).astype(int)
        y_enc = self._encode_labels(y)

        try:
            X_train, X_test, y_train, y_test = train_test_split(
                X, y_enc, test_size=0.2, random_state=42, stratify=y_enc
            )
        except ValueError:
            X_train, X_test, y_train, y_test = train_test_split(
                X, y_enc, test_size=0.2, random_state=42
            )

        X_train_scaled = self.scaler.fit_transform(X_train)
        X_test_scaled = self.scaler.transform(X_test)

        if model_type == 'random_forest':
            self.rf_model = RandomForestClassifier(
                n_estimators=100,
                max_depth=10,
                random_state=42,
                n_jobs=-1
            )
            self.rf_model.fit(X_train_scaled, y_train)
            y_pred_enc = self.rf_model.predict(X_test_scaled)
            model = self.rf_model

        elif model_type == 'xgboost':
            self.xgb_model = xgb.XGBClassifier(
                n_estimators=100,
                max_depth=6,
                learning_rate=0.1,
                random_state=42,
                use_label_encoder=False,
                eval_metric='mlogloss'
            )
            self.xgb_model.fit(X_train_scaled, y_train)
            y_pred_enc = self.xgb_model.predict(X_test_scaled)
            model = self.xgb_model
        else:
            raise ValueError(f'未知 model_type: {model_type}')

        y_test_orig = self.y_label_encoder_.inverse_transform(y_test.astype(int))
        y_pred = self.y_label_encoder_.inverse_transform(y_pred_enc.astype(int))

        classes_sorted = sorted(self.y_label_encoder_.classes_)
        target_names = [ATTACK_TYPES.get(int(c), str(c)) for c in classes_sorted]

        accuracy = accuracy_score(y_test_orig, y_pred)
        report = classification_report(
            y_test_orig, y_pred,
            labels=classes_sorted,
            target_names=target_names,
            output_dict=True,
            zero_division=0
        )
        cm = confusion_matrix(y_test_orig, y_pred, labels=classes_sorted)
        
        return {
            'model': model,
            'accuracy': accuracy,
            'classification_report': report,
            'confusion_matrix': cm.tolist(),
            'y_test': y_test_orig.tolist(),
            'y_pred': y_pred.tolist()
        }
    
    def train_anomaly_detector(self, X):
        """训练异常检测模型"""
        X_scaled = self.scaler.fit_transform(X)
        
        self.isolation_forest = IsolationForest(
            contamination=0.1,
            random_state=42,
            n_jobs=-1
        )
        
        predictions = self.isolation_forest.fit_predict(X_scaled)
        
        anomaly_count = np.sum(predictions == -1)
        normal_count = np.sum(predictions == 1)
        
        return {
            'model': self.isolation_forest,
            'anomaly_count': int(anomaly_count),
            'normal_count': int(normal_count),
            'anomaly_ratio': float(anomaly_count / len(predictions))
        }
    
    def predict(self, X, model_type='xgboost'):
        """预测攻击类型（标签与概率均对齐 config.ATTACK_TYPES 的 0–3）。"""
        X_scaled = self.scaler.transform(X)

        if model_type == 'xgboost' and self.xgb_model:
            pred_enc = self.xgb_model.predict(X_scaled)
            proba_raw = self.xgb_model.predict_proba(X_scaled)
            clf_classes = self.xgb_model.classes_
        elif model_type == 'random_forest' and self.rf_model:
            pred_enc = self.rf_model.predict(X_scaled)
            proba_raw = self.rf_model.predict_proba(X_scaled)
            clf_classes = self.rf_model.classes_
        else:
            raise ValueError("Model not trained or invalid model type")

        if self.y_label_encoder_ is not None:
            predictions = self.y_label_encoder_.inverse_transform(pred_enc.astype(int))
            probabilities = self._proba_to_full(proba_raw, clf_classes)
        else:
            predictions = pred_enc.astype(int)
            probabilities = self._proba_to_full(proba_raw, clf_classes)

        return predictions, probabilities
    
    def detect_anomaly(self, X):
        """检测异常"""
        if not self.isolation_forest:
            raise ValueError("Anomaly detection model not trained")
        
        X_scaled = self.scaler.transform(X)
        predictions = self.isolation_forest.predict(X_scaled)
        scores = self.isolation_forest.score_samples(X_scaled)
        
        return predictions, scores
    
    def get_feature_importance(self, feature_names, model_type='xgboost'):
        """获取特征重要性"""
        if model_type == 'xgboost' and self.xgb_model:
            importances = self.xgb_model.feature_importances_
        elif model_type == 'random_forest' and self.rf_model:
            importances = self.rf_model.feature_importances_
        else:
            return []
        
        feature_importance = sorted(
            zip(feature_names, importances),
            key=lambda x: x[1],
            reverse=True
        )
        
        return [
            {'feature': name, 'importance': float(imp)}
            for name, imp in feature_importance
        ]
    
    def save_model(self, model_name='attack_detector'):
        """保存模型"""
        if self.xgb_model:
            joblib.dump(self.xgb_model, 
                       os.path.join(self.model_dir, f'{model_name}_xgb.pkl'))
        
        if self.rf_model:
            joblib.dump(self.rf_model,
                       os.path.join(self.model_dir, f'{model_name}_rf.pkl'))
        
        if self.isolation_forest:
            joblib.dump(self.isolation_forest,
                       os.path.join(self.model_dir, f'{model_name}_if.pkl'))
        
        joblib.dump(self.scaler,
                   os.path.join(self.model_dir, f'{model_name}_scaler.pkl'))

        joblib.dump(
            self.y_label_encoder_,
            os.path.join(self.model_dir, f'{model_name}_yle.pkl')
        )

    @staticmethod
    def registry_model_name(model_id: int) -> str:
        """与 model_registry.id 对应的磁盘文件名前缀（不含路径）。"""
        return f'm{int(model_id)}'

    def save_model_for_registry(self, model_id: int):
        """将当前内存中的分类器写入带版本号的文件，供按 id 加载与切换激活。"""
        return self.save_model(model_name=self.registry_model_name(model_id))

    def load_model_by_registry_id(self, model_id: int, model_type: str = 'xgboost') -> bool:
        """从 m{id}_*.pkl 加载分类模型与 scaler、标签编码器。"""
        model_name = self.registry_model_name(model_id)
        try:
            if model_type == 'xgboost':
                path = os.path.join(self.model_dir, f'{model_name}_xgb.pkl')
                if not os.path.isfile(path):
                    return False
                self.xgb_model = joblib.load(path)
            elif model_type == 'random_forest':
                path = os.path.join(self.model_dir, f'{model_name}_rf.pkl')
                if not os.path.isfile(path):
                    return False
                self.rf_model = joblib.load(path)
            else:
                return False

            scaler_path = os.path.join(self.model_dir, f'{model_name}_scaler.pkl')
            if not os.path.isfile(scaler_path):
                return False
            self.scaler = joblib.load(scaler_path)

            yle_path = os.path.join(self.model_dir, f'{model_name}_yle.pkl')
            if os.path.isfile(yle_path):
                self.y_label_encoder_ = joblib.load(yle_path)
            else:
                self.y_label_encoder_ = None
            return True
        except Exception as e:
            print(f"Error loading registry model {model_id}: {e}")
            return False
    
    def load_model(self, model_name='attack_detector', model_type='xgboost'):
        """加载模型"""
        try:
            if model_type == 'xgboost':
                self.xgb_model = joblib.load(
                    os.path.join(self.model_dir, f'{model_name}_xgb.pkl')
                )
            elif model_type == 'random_forest':
                self.rf_model = joblib.load(
                    os.path.join(self.model_dir, f'{model_name}_rf.pkl')
                )
            
            self.scaler = joblib.load(
                os.path.join(self.model_dir, f'{model_name}_scaler.pkl')
            )

            yle_path = os.path.join(self.model_dir, f'{model_name}_yle.pkl')
            if os.path.isfile(yle_path):
                self.y_label_encoder_ = joblib.load(yle_path)
            else:
                self.y_label_encoder_ = None

            return True
        except Exception as e:
            print(f"Error loading model: {e}")
            return False
