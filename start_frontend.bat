@echo off
echo ========================================
echo Web 安全态势感知系统 - 前端启动脚本
echo ========================================
echo.

cd frontend

echo 检查Node.js环境...
node --version
if %errorlevel% neq 0 (
    echo 错误: 未找到Node.js，请先安装Node.js 14+
    pause
    exit /b 1
)

echo.
echo 检查npm...
npm --version

echo.
echo 安装依赖包...
if not exist "node_modules" (
    npm install
)

echo.
echo 启动前端服务...
echo 访问地址: http://localhost:3000
echo.
npm start

pause
