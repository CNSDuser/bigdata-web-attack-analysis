import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, IsolationForest
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, accuracy_score, confusion_matrix
from sklearn.preprocessing import StandardScaler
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
    
    def train_classification_model(self, X, y, model_type='xgboost'):
        """训练分类模型"""
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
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
            y_pred = self.rf_model.predict(X_test_scaled)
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
            y_pred = self.xgb_model.predict(X_test_scaled)
            model = self.xgb_model
        
        accuracy = accuracy_score(y_test, y_pred)
        report = classification_report(y_test, y_pred, 
                                       target_names=list(ATTACK_TYPES.values()),
                                       output_dict=True)
        cm = confusion_matrix(y_test, y_pred)
        
        return {
            'model': model,
            'accuracy': accuracy,
            'classification_report': report,
            'confusion_matrix': cm.tolist(),
            'y_test': y_test.tolist(),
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
        """预测攻击类型"""
        X_scaled = self.scaler.transform(X)
        
        if model_type == 'xgboost' and self.xgb_model:
            predictions = self.xgb_model.predict(X_scaled)
            probabilities = self.xgb_model.predict_proba(X_scaled)
        elif model_type == 'random_forest' and self.rf_model:
            predictions = self.rf_model.predict(X_scaled)
            probabilities = self.rf_model.predict_proba(X_scaled)
        else:
            raise ValueError("Model not trained or invalid model type")
        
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
            
            return True
        except Exception as e:
            print(f"Error loading model: {e}")
            return False
