# 基于大数据的 Web 攻击行为分析与安全态势感知系统

## 项目简介

本系统利用大数据分析与机器学习技术，对 Web 日志数据进行处理和分析，实现 Web 攻击行为检测与安全态势感知。

## 主要功能

- 🔍 Web 日志实时采集与解析
- 🤖 基于机器学习的攻击行为检测
- 📊 安全态势可视化分析
- ⚠️ 攻击风险评估与预警
- 📈 攻击趋势与来源分析

## 技术栈

### 后端
- Python 3.8+
- Flask (Web 框架)
- pandas (数据处理)
- scikit-learn (机器学习)
- XGBoost (攻击检测模型)

### 前端
- React 18
- TypeScript
- Ant Design (UI 组件库)
- ECharts (数据可视化)
- TailwindCSS (样式)

### 数据存储
- SQLite (开发环境)
- Redis (缓存)

## 项目结构

```
.
├── backend/                # 后端服务
│   ├── data/              # 数据文件
│   ├── models/            # 机器学习模型
│   ├── modules/           # 功能模块
│   ├── api/               # API 接口
│   └── app.py             # 主应用
├── frontend/              # 前端应用
│   ├── src/
│   │   ├── components/    # 组件
│   │   ├── pages/         # 页面
│   │   ├── services/      # API 服务
│   │   └── utils/         # 工具函数
│   └── public/
├── data/                  # 数据集
└── docs/                  # 文档
```

## 快速开始

### 后端启动

```bash
cd backend
pip install -r requirements.txt
python app.py
```

### 前端启动

```bash
cd frontend
npm install
npm start
```

## 团队分工

| 成员  | 任务               |
| ----- | ------------------ |
| 成员1 | 数据收集与日志处理 |
| 成员2 | 特征工程           |
| 成员3 | 攻击检测模型       |
| 成员4 | 安全态势分析       |
| 成员5 | 可视化系统         |

## 系统架构
,................................,,,,,,,,,,,,,,,,,,,,,,,,,, []
```
数据采集 → 数据处理 → 攻击检测 → 风险评估 → 态势分析 → 可视化展示
```

## 许可证

MIT License
