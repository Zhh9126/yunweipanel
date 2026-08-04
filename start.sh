#!/usr/bin/env bash
# start.sh — 前台开发/临时启动（生产请用 deploy.sh + systemd）

set -euo pipefail
cd "$(dirname "$0")"

if [[ -x ".venv/bin/uvicorn" ]]; then
  UVICORN=".venv/bin/uvicorn"
elif command -v uvicorn >/dev/null 2>&1; then
  UVICORN="uvicorn"
else
  UVICORN="python3 -m uvicorn"
fi

PORT="${PORT:-8000}"
HOST="${HOST:-0.0.0.0}"
export PORT
export HOST
export OPS_ENCRYPTION_KEY="${OPS_ENCRYPTION_KEY:-1234567890123456}"
export AUTH_SECRET_KEY="${AUTH_SECRET_KEY:-supersecretkey12345}"

echo "Starting Service Panel (FastAPI + React) on ${HOST}:${PORT}..."
echo "Production deploy: sudo bash deploy.sh install"

# 防止重复启动：检查端口是否已被占用
if command -v python3 >/dev/null 2>&1; then
  PYTHON_CHECK=python3
elif command -v python >/dev/null 2>&1; then
  PYTHON_CHECK=python
else
  PYTHON_CHECK=""
fi

if [ -n "$PYTHON_CHECK" ]; then
  if $PYTHON_CHECK -c "import socket, sys; s=socket.socket(); s.settimeout(1); r=s.connect_ex(('127.0.0.1',$PORT)); s.close(); sys.exit(0 if r==0 else 1)" 2>/dev/null; then
    echo "[ERROR] ${PORT} 端口已被占用，请先停止已有的 uvicorn/python 进程，再重新启动。"
    echo "        或者访问 http://localhost:${PORT} 确认服务是否已在运行。"
    exit 1
  fi
fi

exec ${UVICORN} backend.main:app --host "${HOST}" --port "${PORT}"
