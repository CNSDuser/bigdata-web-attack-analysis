# API 文档

## 基础信息

- **Base URL**: `http://localhost:5000/api`
- **Content-Type**: `application/json`

## 通用响应格式

### 成功响应

```json
{
  "status": "success",
  "data": { ... },
  "message": "操作成功"
}
```

### 错误响应

```json
{
  "status": "error",
  "message": "错误信息"
}
```

## 接口列表

### 1. 系统接口

#### 1.1 健康检查

```
GET /api/health
```

**响应示例**:
```json
{
  "status": "healthy",
  "service": "Web Security Analysis System"
}
```

### 2. 仪表盘接口

#### 2.1 获取概览数据

```
GET /api/dashboard/overview
```

**响应示例**:
```json
{
  "status": "success",
  "data": {
    "total_requests": 1000,
    "attack_count": 150,
    "normal_count": 850,
    "attack_rate": 15.0,
    "security_score": 85.5,
    "attack_distribution": {
      "0": 850,
      "1": 50,
      "2": 60,
      "3": 40
    }
  }
}
```

#### 2.2 获取完整分析数据

```
GET /api/dashboard/complete-analysis
```

#### 2.3 初始化系统

```
POST /api/dashboard/init-system
```

### 3. 数据处理接口

#### 3.1 生成示例数据

```
POST /api/data/generate
```

**请求参数**:
```json
{
  "n_samples": 1000
}
```

#### 3.2 处理日志数据

```
POST /api/data/process
```

**请求参数**:
```json
{
  "logs": [
    {
      "ip": "192.168.1.1",
      "url": "/index.html",
      "timestamp": "2024-01-01 12:00:00",
      "method": "GET",
      "status_code": 200
    }
  ]
}
```

### 4. 攻击检测接口

#### 4.1 训练模型

```
POST /api/detection/train
```

**请求参数**:
```json
{
  "model_type": "xgboost"
}
```

**model_type 可选值**:
- `xgboost`: XGBoost 模型
- `random_forest`: Random Forest 模型

#### 4.2 预测攻击

```
POST /api/detection/predict
```

**请求参数**:
```json
{
  "logs": [...],
  "model_type": "xgboost"
}
```

**响应示例**:
```json
{
  "status": "success",
  "data": {
    "predictions": [
      {
        "index": 0,
        "url": "/login.php?id=1",
        "predicted_type": "SQL注入",
        "predicted_label": 1,
        "confidence": 0.95,
        "probabilities": {
          "正常请求": 0.02,
          "SQL注入": 0.95,
          "XSS攻击": 0.02,
          "扫描攻击": 0.01
        }
      }
    ]
  }
}
```

#### 4.3 异常检测

```
POST /api/detection/anomaly
```

#### 4.4 获取特征重要性

```
GET /api/detection/feature-importance?model_type=xgboost
```

### 5. 分析接口

#### 5.1 风险评估

```
POST /api/analysis/risk-assessment
```

**请求参数**:
```json
{
  "attack_data": {
    "attack_type": 1,
    "frequency": 5,
    "impact_factor": 1.2
  }
}
```

#### 5.2 IP风险评估

```
POST /api/analysis/ip-risk
```

**请求参数**:
```json
{
  "ip": "192.168.1.100",
  "attacks": [
    {"attack_type": 1},
    {"attack_type": 2}
  ]
}
```

#### 5.3 获取攻击排行

```
POST /api/analysis/top-attackers
```

**请求参数**:
```json
{
  "attacks": [...],
  "top_n": 10
}
```

#### 5.4 生成安全报告

```
POST /api/analysis/security-report
```

#### 5.5 攻击趋势分析

```
POST /api/analysis/attack-trend
```

**请求参数**:
```json
{
  "attacks": [...],
  "time_range": "24H"
}
```

**time_range 可选值**:
- `24H`: 24小时
- `7D`: 7天
- `30D`: 30天

#### 5.6 攻击类型分布

```
POST /api/analysis/attack-distribution
```

#### 5.7 攻击来源分析

```
POST /api/analysis/attack-source
```

#### 5.8 地理分布分析

```
POST /api/analysis/geographic-distribution
```

#### 5.9 时间模式分析

```
POST /api/analysis/time-pattern
```

#### 5.10 生成态势报告

```
POST /api/analysis/situation-report
```

**请求参数**:
```json
{
  "attacks": [...],
  "total_requests": 1000
}
```

## 数据模型

### 攻击类型

```python
ATTACK_TYPES = {
    0: '正常请求',
    1: 'SQL注入',
    2: 'XSS攻击',
    3: '扫描攻击'
}
```

### 风险等级

```python
RISK_LEVELS = {
    'low': '低危',
    'medium': '中危',
    'high': '高危',
    'critical': '严重'
}
```

## 错误码

- `400`: 请求参数错误
- `404`: 资源不存在
- `500`: 服务器内部错误

## 使用示例

### Python

```python
import requests

# 训练模型
response = requests.post(
    'http://localhost:5000/api/detection/train',
    json={'model_type': 'xgboost'}
)
print(response.json())

# 预测攻击
response = requests.post(
    'http://localhost:5000/api/detection/predict',
    json={
        'logs': [...],
        'model_type': 'xgboost'
    }
)
print(response.json())
```

### JavaScript

```javascript
// 获取概览数据
fetch('http://localhost:5000/api/dashboard/overview')
  .then(response => response.json())
  .then(data => console.log(data));

// 训练模型
fetch('http://localhost:5000/api/detection/train', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ model_type: 'xgboost' })
})
  .then(response => response.json())
  .then(data => console.log(data));
```
