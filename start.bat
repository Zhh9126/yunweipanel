@echo off
echo ==============================================
echo    Starting Service Panel (Production Mode)
echo ==============================================

if "%OPS_ENCRYPTION_KEY%"=="" set OPS_ENCRYPTION_KEY=1234567890123456
if "%AUTH_SECRET_KEY%"=="" set AUTH_SECRET_KEY=supersecretkey12345
if "%PORT%"=="" set PORT=8000

echo Starting FastAPI + React Server on Port %PORT%...

:: 防止重复启动：先检查 8000 端口是否已被占用
python -c "import socket, sys; s=socket.socket(); s.settimeout(1); r=s.connect_ex(('127.0.0.1',8000)); s.close(); sys.exit(0 if r==0 else 1)"
if %errorlevel%==0 (
    echo.
    echo [ERROR] 8000 端口已被占用，请先在任务管理器中结束已有的 uvicorn/python 进程，再重新启动。
    echo         或者访问 http://localhost:8000 确认服务是否已在运行。
    pause
    exit /b 1
)

start "Service Panel" cmd /k "python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000"

echo.
echo ==============================================
echo Service is starting!
echo Panel Address: http://localhost:8000
echo ==============================================
pause
