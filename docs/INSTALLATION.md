# 安装指南

## 环境要求

### 后端
- Python 3.8 或更高版本
- pip (Python 包管理器)

### 前端
- Node.js 14 或更高版本
- npm 或 yarn

## 安装步骤

### 1. 克隆项目

```bash
git clone <repository-url>
cd 基于大数据的 Web 攻击行为分析与安全态势感知系统
```

### 2. 后端安装

#### Windows

双击运行 `start_backend.bat` 或手动执行：

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

#### Linux/Mac

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python app.py
```

后端服务将在 `http://localhost:5000` 启动

### 3. 前端安装

#### Windows

双击运行 `start_frontend.bat` 或手动执行：

```bash
cd frontend
npm install
npm start
```

#### Linux/Mac

```bash
cd frontend
npm install
npm start
```

前端应用将在 `http://localhost:3000` 启动

## 验证安装

1. 打开浏览器访问 `http://localhost:3000`
2. 系统会自动加载数据并显示安全态势总览
3. 点击"训练模型"初始化机器学习模型

## 常见问题

### Python 依赖安装失败

如果遇到依赖安装问题，尝试使用国内镜像：

```bash
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

### Node.js 依赖安装慢

使用淘宝镜像：

```bash
npm install --registry=https://registry.npmmirror.com
```

### 端口被占用

修改端口配置：

- 后端: 修改 `backend/app.py` 中的 `port=5000`
- 前端: 修改 `frontend/package.json` 中的启动脚本

## 下一步

查看 [使用指南](./USAGE.md) 了解如何使用系统
