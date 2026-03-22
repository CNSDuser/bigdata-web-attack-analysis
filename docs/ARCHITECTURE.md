# 系统架构文档

## 总体架构

```
┌─────────────────────────────────────────────────────────────┐
│                        前端层 (Frontend)                      │
│                                                               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │ 安全态势 │  │ 攻击检测 │  │ 数据分析 │  │ 安全报告 │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
│                                                               │
│                    React + Ant Design + ECharts              │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTP/REST API
┌───────────────────────────┴─────────────────────────────────┐
│                        API层 (Flask)                          │
│                                                               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │ 数据API  │  │ 检测API  │  │ 分析API  │  │仪表盘API │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────┴─────────────────────────────────┐
│                        业务逻辑层                             │
│                                                               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │数据处理器│  │攻击检测器│  │风险评估器│  │态势分析器│   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
│                                                               │
│           pandas + scikit-learn + XGBoost                    │
└───────────────────────────┬─────────────────────────────────┘
                            │
┌───────────────────────────┴─────────────────────────────────┐
│                        数据层                                 │
│                                                               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                  │
│  │ Web日志  │  │ 模型文件 │  │ 分析结果 │                  │
│  └──────────┘  └──────────┘  └──────────┘                  │
└─────────────────────────────────────────────────────────────┘
```

## 技术栈

### 前端技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| React | 18.2.0 | 前端框架 |
| React Router | 6.20.0 | 路由管理 |
| Ant Design | 5.12.0 | UI组件库 |
| ECharts | 5.4.3 | 数据可视化 |
| Axios | 1.6.2 | HTTP客户端 |

### 后端技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| Python | 3.8+ | 编程语言 |
| Flask | 3.0.0 | Web框架 |
| pandas | 2.1.4 | 数据处理 |
| scikit-learn | 1.3.2 | 机器学习 |
| XGBoost | 2.0.3 | 梯度提升 |
| NumPy | 1.26.2 | 数值计算 |

## 目录结构

```
基于大数据的 Web 攻击行为分析与安全态势感知系统/
│
├── backend/                    # 后端服务
│   ├── api/                   # API接口层
│   │   ├── __init__.py
│   │   ├── data_api.py        # 数据处理API
│   │   ├── detection_api.py   # 攻击检测API
│   │   ├── analysis_api.py    # 分析API
│   │   └── dashboard_api.py   # 仪表盘API
│   │
│   ├── modules/               # 业务逻辑模块
│   │   ├── __init__.py
│   │   ├── data_processor.py      # 数据处理器
│   │   ├── attack_detector.py     # 攻击检测器
│   │   ├── risk_assessor.py       # 风险评估器
│   │   └── situation_analyzer.py  # 态势分析器
│   │
│   ├── models/                # 模型文件
│   │   └── saved/             # 保存的模型
│   │
│   ├── data/                  # 数据文件
│   │
│   ├── logs/                  # 日志文件
│   │
│   ├── app.py                 # 主应用入口
│   ├── config.py              # 配置文件
│   └── requirements.txt       # Python依赖
│
├── frontend/                  # 前端应用
│   ├── public/               # 静态资源
│   │   └── index.html
│   │
│   ├── src/
│   │   ├── components/       # 组件
│   │   │   ├── Layout.js
│   │   │   └── Layout.css
│   │   │
│   │   ├── pages/           # 页面
│   │   │   ├── Dashboard.js     # 安全态势
│   │   │   ├── Detection.js     # 攻击检测
│   │   │   ├── Analysis.js      # 数据分析
│   │   │   └── Reports.js       # 安全报告
│   │   │
│   │   ├── services/        # API服务
│   │   │   └── api.js
│   │   │
│   │   ├── App.js           # 应用入口
│   │   ├── App.css
│   │   ├── index.js
│   │   └── index.css
│   │
│   └── package.json         # Node依赖
│
├── docs/                    # 文档
│   ├── INSTALLATION.md      # 安装指南
│   ├── USAGE.md            # 使用指南
│   ├── API.md              # API文档
│   ├── TEAM.md             # 团队分工
│   └── ARCHITECTURE.md     # 架构文档
│
├── start_backend.bat       # 后端启动脚本
├── start_frontend.bat      # 前端启动脚本
└── README.md              # 项目说明
```

## 核心模块详解

### 1. 数据处理模块 (DataProcessor)

**功能**:
- 日志解析
- 数据清洗
- 特征提取

**关键方法**:
```python
parse_log()           # 解析日志
clean_data()          # 清洗数据
extract_features()    # 提取特征
generate_sample_logs() # 生成示例数据
```

### 2. 攻击检测模块 (AttackDetector)

**功能**:
- 模型训练
- 攻击预测
- 异常检测

**支持的模型**:
- XGBoost Classifier
- Random Forest Classifier
- Isolation Forest

**关键方法**:
```python
train_classification_model()  # 训练分类模型
train_anomaly_detector()      # 训练异常检测
predict()                     # 预测攻击
detect_anomaly()              # 检测异常
```

### 3. 风险评估模块 (RiskAssessor)

**功能**:
- 风险评分
- IP风险评估
- 安全报告生成

**风险评分算法**:
```
final_score = base_score × frequency_multiplier × impact_factor
```

**关键方法**:
```python
calculate_risk_score()    # 计算风险评分
assess_ip_risk()          # 评估IP风险
get_top_attackers()       # 获取高危IP
generate_security_report() # 生成安全报告
```

### 4. 态势分析模块 (SituationAnalyzer)

**功能**:
- 攻击趋势分析
- 攻击来源分析
- 时间模式分析
- 安全评分计算

**关键方法**:
```python
analyze_attack_trend()        # 攻击趋势
analyze_attack_source()       # 攻击来源
analyze_time_pattern()        # 时间模式
calculate_security_score()    # 安全评分
```

## 数据流程

### 1. 数据采集流程

```
Web日志 → 日志解析 → 数据清洗 → 特征提取 → 存储
```

### 2. 攻击检测流程

```
原始日志 → 特征提取 → 模型预测 → 攻击分类 → 结果展示
```

### 3. 风险评估流程

```
攻击数据 → 风险评分 → 等级判定 → 建议生成 → 报告输出
```

### 4. 态势分析流程

```
历史数据 → 趋势分析 → 模式识别 → 可视化展示
```

## API设计

### RESTful API 规范

- 使用标准HTTP方法 (GET, POST)
- 统一响应格式
- 错误处理机制
- CORS跨域支持

### API分组

1. **数据API** (`/api/data`)
   - 数据生成
   - 数据处理
   - 特征提取

2. **检测API** (`/api/detection`)
   - 模型训练
   - 攻击预测
   - 异常检测

3. **分析API** (`/api/analysis`)
   - 风险评估
   - 趋势分析
   - 报告生成

4. **仪表盘API** (`/api/dashboard`)
   - 概览数据
   - 实时统计
   - 完整分析

## 前端架构

### 组件层次

```
App
├── Layout
│   ├── Header
│   ├── Sider (Menu)
│   └── Content
│       ├── Dashboard (安全态势)
│       ├── Detection (攻击检测)
│       ├── Analysis (数据分析)
│       └── Reports (安全报告)
```

### 状态管理

使用 React Hooks 进行状态管理:
- `useState`: 组件状态
- `useEffect`: 副作用处理
- `useNavigate`: 路由导航

### 数据可视化

使用 ECharts 实现:
- 折线图 (攻击趋势)
- 饼图 (攻击分布)
- 柱状图 (来源分析)
- 热力图 (时间模式)

## 安全机制

### 1. 输入验证
- 参数类型检查
- 数据范围验证
- SQL注入防护

### 2. 错误处理
- 统一异常捕获
- 友好错误提示
- 日志记录

### 3. 性能优化
- 数据分页
- 缓存机制
- 异步加载

## 扩展性设计

### 1. 模块化设计
- 各模块独立
- 接口标准化
- 易于扩展

### 2. 配置化
- 参数可配置
- 规则可定制
- 阈值可调整

### 3. 插件化
- 支持新模型
- 支持新特征
- 支持新分析

## 部署架构

### 开发环境
```
Frontend (localhost:3000) → Backend (localhost:5000)
```

### 生产环境
```
Nginx → Frontend (静态文件)
      → Backend (Gunicorn + Flask)
```

## 性能指标

- 响应时间: < 1s
- 并发支持: 100+
- 模型准确率: > 90%
- 系统可用性: 99%+
