# 项目开发状态与功能分析报告

> 基于大数据的 Web 攻击行为分析与安全态势感知系统（V2）
> 更新时间：2026-03-31

---

## 一、系统架构概览

```
┌─────────────────────────────────────────────────────────┐
│                    Frontend (React)                      │
│  Landing → Home → Dashboard / Detection / Analysis / Reports │
│  Ant Design + ECharts + Grainient 背景 + JWT 路由守卫    │
└──────────────────────┬──────────────────────────────────┘
                       │ HTTP (axios)
┌──────────────────────▼──────────────────────────────────┐
│                    Backend (Flask)                        │
│  auth_bp / data_bp / detection_bp / analysis_bp / dashboard_bp │
│  SQLite (用户) + pandas + scikit-learn + XGBoost          │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│                    Data Layer                             │
│  ApacheAccessLabeled (Hugging Face 真实数据集)            │
│  backend/data/users.db (用户认证)                        │
│  backend/models/saved/*.pkl (训练后模型持久化)            │
└─────────────────────────────────────────────────────────┘
```

---

## 二、已完成功能清单

### 2.1 后端（Flask）

| 模块 | 功能 | 状态 | 说明 |
|------|------|:----:|------|
| **用户认证** | 注册 | ✅ 真实 | SQLite + bcrypt 密码哈希 |
| | 登录 | ✅ 真实 | 返回 JWT（24h 有效期） |
| | 登出 | ✅ 真实 | 前端清除 token，后端返回成功 |
| | 获取当前用户 | ✅ 真实 | JWT 鉴权 + `/api/auth/me` |
| | 修改密码 | ✅ 真实 | JWT 鉴权 + 验证旧密码 |
| **数据处理** | Apache 日志解析 | ✅ 真实 | 正则解析 IP、URL、UA、状态码等 |
| | 数据清洗 | ✅ 真实 | pandas 去重、缺失值处理 |
| | 特征提取 | ✅ 真实 | 10 维特征（URL 长度、SQL 关键词计数、XSS 模式计数、特殊字符数、熵值等） |
| | 真实数据集加载 | ✅ 真实 | ApacheAccessLabeled（Hugging Face），标签映射 AMAN/DICURIGAI/BAHAYA → 4 类 |
| | 合成数据生成 | ✅ 真实 | 固定种子随机生成，作为无真实数据时的回退 |
| **攻击检测** | XGBoost 训练 | ✅ 真实 | StandardScaler + train_test_split + XGBClassifier |
| | Random Forest 训练 | ✅ 真实 | StandardScaler + RandomForestClassifier |
| | 模型预测 | ✅ 真实 | 4 类分类（正常/SQL 注入/XSS/扫描），返回置信度 |
| | 异常检测 | ✅ 真实 | IsolationForest，对当前 batch 训练+预测 |
| | 特征重要性 | ✅ 真实 | 从已训练模型提取 |
| | 模型持久化 | ✅ 真实 | save/load 到 `models/saved/*.pkl` |
| **风险评估** | IP 风险评分 | ⚠️ 规则 | 基于固定权重表的启发式评分，非 ML |
| | 安全报告生成 | ⚠️ 规则 | 统计聚合 + 固定建议文案 |
| | 风险等级划分 | ⚠️ 规则 | 阈值划分（低/中/高/严重） |
| **态势分析** | 攻击趋势分析 | ✅ 真实 | pandas 时间序列聚合 |
| | 攻击类型分布 | ✅ 真实 | pandas 分组统计 |
| | 攻击来源分析 | ✅ 真实 | IP 聚合排序 |
| | 时间模式分析 | ✅ 真实 | 小时/星期维度聚合 |
| | 地理分布分析 | ⚠️ 模拟 | `_simulate_ip_location` 按 IP 哈希映射到固定国家列表，非真实 GeoIP |

### 2.2 前端（React）

| 页面 | 功能 | 状态 | 说明 |
|------|------|:----:|------|
| **Landing** | 产品介绍（4 屏滚动） | ✅ 完成 | 全屏滚动 + Grainient 背景 + 冷银蓝扫光标题 |
| | 用户注册 | ✅ 真实 | 对接 `/api/auth/register` |
| | 用户登录 | ✅ 真实 | 对接 `/api/auth/login`，JWT 存入 localStorage |
| | 路由守卫 | ✅ 完成 | PrivateRoute 检查 token，无 token 跳转登录页 |
| **Home** | 系统首页导航 | ✅ 完成 | 4 个功能模块卡片导航 |
| **Dashboard** | 安全态势总览 | ✅ 真实+回退 | 请求 `/dashboard/complete-analysis`，失败用 MOCK |
| | 指标卡片（6 项） | ✅ 真实+回退 | 总请求/攻击数/安全评分/SQL/XSS/扫描 |
| | 攻击趋势折线图 | ✅ 真实+回退 | ECharts 24 小时趋势 |
| | 攻击类型饼图 | ✅ 真实+回退 | ECharts 环形图 + 标签 |
| | 攻击来源柱状图 | ✅ 真实+回退 | ECharts 水平柱状图 |
| | 高危 IP 表格 | ✅ 真实+回退 | Ant Design Table |
| **Detection** | 模型训练 | ✅ 真实 | 调用 `/detection/train`，支持选择 XGBoost/RF |
| | 真实数据检测 | ✅ 真实 | 生成数据 → 模型预测 → 展示结果 |
| | 特征重要性图 | ✅ 真实+回退 | ECharts 水平柱状图 |
| | 检测结果表格 | ✅ 真实+回退 | URL + 攻击类型 + 置信度进度条 |
| **Analysis** | 小时攻击分布 | ✅ 真实+回退 | ECharts 柱状图 |
| | 每周攻击趋势 | ✅ 真实+回退 | ECharts 折线图 |
| | 攻击来源 TOP7 | ✅ 真实+回退 | ECharts + 详情列表 |
| **Reports** | 安全评分 | ⚠️ 部分 | 后端 `security-report` 不返回 `security_score`，可能回退 MOCK |
| | 攻击/风险分布饼图 | ✅ 真实+回退 | 两个 ECharts 环形图 |
| | 高危 IP 列表 | ✅ 真实+回退 | 带风险评分进度条 |
| | 安全建议 | ⚠️ 规则 | 后端返回固定建议文案 |
| **全局** | Grainient 流动背景 | ✅ 完成 | OGL WebGL 着色器，登录前后统一 |
| | 导航栏 | ✅ 完成 | 白色毛玻璃顶栏 + 路由高亮 |
| | 响应式适配 | ✅ 基础 | 移动端断点适配 |

---

## 三、数据来源说明

| 数据 | 来源 | 类型 |
|------|------|------|
| 训练/检测样本 | `EgilKarlsen/ApacheAccessLabeled` (Hugging Face) | 真实标注 Apache 访问日志 |
| 回退样本 | `generate_sample_logs()` | 固定种子随机合成 |
| 用户数据 | `backend/data/users.db` | SQLite 本地数据库 |
| 地理分布 | `_simulate_ip_location()` | 模拟（IP 哈希 → 固定国家） |
| Landing 页统计数字 | 代码写死 | 营销展示（96%/94%/4 种/10+） |

---

## 四、机器学习模型详情

### 4.1 分类模型

- **任务**：4 类分类（正常请求 / SQL 注入 / XSS 攻击 / 扫描攻击）
- **算法**：XGBoost、Random Forest（用户可选）
- **特征**（10 维）：URL 长度、参数长度、路径深度、查询参数数量、SQL 关键词计数、XSS 模式计数、特殊字符数量、熵值、大写字母比例、数字比例
- **流程**：数据加载 → 特征提取 → StandardScaler 标准化 → train_test_split → 训练 → 评估
- **准确率**：取决于数据集划分，非固定值（Landing 页的 96%/94% 为展示文案）

### 4.2 异常检测

- **算法**：Isolation Forest
- **方式**：对每次请求的 batch 数据即时训练+预测
- **局限**：无持久化基线模型，不适合生产环境长期异常检测

---

## 五、待开发 / 不完整功能

### 5.1 高优先级

| 功能 | 当前状态 | 需要做的 |
|------|----------|----------|
| **业务接口鉴权** | 数据/检测/分析/仪表盘 API 无需 token | 给所有业务 API 加 `@login_required` |
| **前端 API 统一** | 各页面直接用 `axios` 而非封装的 `api.js` | 统一使用带 token 拦截器的 `api.js` |
| **用户菜单/登出** | 导航栏无用户信息和登出按钮 | 在 AppLayout 右上角添加用户名 + 登出 |
| **Dashboard 字段对齐** | `complete-analysis` 缺少部分字段 | 后端补全 `attack_distribution`、`attack_rate` 等 |
| **Reports 安全评分** | 后端不返回 `security_score` | 后端 `security-report` 接口补充该字段 |
| **Analysis 时间范围** | 24H/7D/30D 按钮未传给后端 | 将 `time_range` 参数传入 API 调用 |

### 5.2 中优先级

| 功能 | 说明 |
|------|------|
| **真实地理定位** | 接入 MaxMind GeoIP 或在线 API 替代模拟 |
| **日志文件上传** | 支持用户上传 `.log` 文件进行分析 |
| **模型自动初始化** | 首次访问时自动训练或加载已保存模型 |
| **异常检测基线** | 持久化 IsolationForest 基线模型 |
| **实时数据流** | 接入 Syslog/Kafka 实现真实日志流分析 |
| **修改密码页面** | 前端缺少修改密码的 UI（后端已实现） |

### 5.3 低优先级 / 增强功能

| 功能 | 说明 |
|------|------|
| **深度学习模型** | LSTM/Transformer 序列模型提升检测精度 |
| **请求体分析** | 当前仅分析 URL，未解析 POST body |
| **告警通知** | 邮件/钉钉/企微告警 |
| **用户权限管理** | 多角色（管理员/分析师/只读） |
| **数据导出** | 报告导出为 PDF/Excel |
| **暗色主题** | 支持深色模式切换 |
| **国际化** | 中英文切换 |
| **自动刷新** | 仪表盘定时轮询更新 |

---

## 六、已知局限

1. **非大数据架构**：实际使用 pandas 单机处理，非 Spark/Flink 分布式框架
2. **标签映射启发式**：Apache 数据集粗粒度标签（BAHAYA）的子类划分基于 URL 关键词匹配
3. **特征维度有限**：仅 10 维 URL 统计特征，无请求体/Header 深度特征
4. **SECRET_KEY 弱**：默认密钥写在 `config.py`，生产环境需用环境变量覆盖
5. **CORS 全开放**：`Flask-CORS` 未限制来源域
6. **前端 API 地址写死**：`http://localhost:5000` 硬编码在多个页面
7. **无数据库迁移**：SQLite 表结构变更无版本管理

---

## 七、技术栈总结

| 层 | 技术 |
|----|------|
| 前端框架 | React 18 + React Router DOM |
| UI 组件 | Ant Design 5 |
| 图表 | ECharts (echarts-for-react) |
| 视觉效果 | OGL (Grainient WebGL 着色器) |
| HTTP 客户端 | Axios |
| 后端框架 | Flask 3.0 + Flask-CORS |
| 数据库 | SQLite (内置 sqlite3) |
| 认证 | JWT (PyJWT) + bcrypt |
| 数据处理 | pandas + numpy |
| 机器学习 | scikit-learn + XGBoost |
| 异常检测 | IsolationForest (sklearn) |
| 数据集 | ApacheAccessLabeled (Hugging Face) |

---

## 八、文件结构

```
├── backend/
│   ├── app.py                    # Flask 入口，注册 5 个 Blueprint
│   ├── config.py                 # 配置（路径、SECRET_KEY、JWT 过期时间）
│   ├── api/
│   │   ├── auth_api.py           # 认证（注册/登录/登出/改密/me）
│   │   ├── data_api.py           # 数据生成/处理/特征/统计
│   │   ├── detection_api.py      # 模型训练/预测/异常检测/特征重要性
│   │   ├── analysis_api.py       # 风险评估/攻击分析/时间模式/地理分布
│   │   └── dashboard_api.py      # 态势总览/实时统计/完整分析
│   ├── modules/
│   │   ├── data_processor.py     # 日志解析/清洗/特征提取/数据集加载
│   │   ├── attack_detector.py    # XGBoost/RF/IsolationForest
│   │   ├── risk_assessor.py      # 风险评分（规则）
│   │   └── situation_analyzer.py # 态势分析（聚合+模拟地理）
│   ├── models/
│   │   ├── user.py               # 用户模型（SQLite + bcrypt）
│   │   └── saved/                # 训练后模型 .pkl 文件
│   ├── data/
│   │   ├── ApacheAccessLabeled/  # 真实数据集
│   │   └── users.db              # 用户数据库
│   └── scripts/
│       └── download_apache_access_labeled.py
├── frontend/
│   ├── src/
│   │   ├── App.js                # 路由 + PrivateRoute
│   │   ├── services/api.js       # API 封装 + JWT 拦截器
│   │   ├── pages/                # Landing/Home/Dashboard/Detection/Analysis/Reports
│   │   └── components/           # AppLayout/Grainient/GridScan
│   └── public/
└── docs/
```

---

## 九、总结

本系统已完成**核心功能闭环**：用户认证 → 数据加载 → 特征提取 → 模型训练 → 攻击检测 → 态势分析 → 安全报告。前端具备完整的 5 个业务页面和产品级 UI。后端 ML 管线可用真实数据集训练并预测。

**已完成约 75% 的功能开发**，主要差距在于：业务接口鉴权未统一、部分前后端字段未对齐、地理定位为模拟、缺少日志上传和实时数据流等生产级功能。作为课程项目或演示系统已具备完整性，距离生产部署还需补充安全加固、配置管理和运维支撑。
