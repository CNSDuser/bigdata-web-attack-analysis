@echo off
echo ========================================
echo Web 安全态势感知系统 - 后端启动脚本
echo ========================================
echo.

cd backend

echo 检查Python环境...
python --version
if %errorlevel% neq 0 (
    echo 错误: 未找到Python，请先安装Python 3.8+
    pause
    exit /b 1
)

echo.
echo 检查依赖包...
if not exist "venv" (
    echo 创建虚拟环境...
    python -m venv venv
)

echo.
echo 激活虚拟环境...
call venv\Scripts\activate.bat

echo.
echo 安装依赖包...
pip install -r requirements.txt

echo.
echo 启动后端服务...
echo 访问地址: http://localhost:5000
echo.
python app.py

pause
