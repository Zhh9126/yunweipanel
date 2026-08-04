#!/usr/bin/env bash
# =============================================================================
# 运行管理中心 - 服务端一键热升级脚本 (upgrade.sh)
# 作用: 仅执行最核心的代码更新与编译，并安全重启服务，绕过数据库等初始化流程。
# =============================================================================
set -euo pipefail

# 默认安装目录和服务名
INSTALL_DIR="${INSTALL_DIR:-/opt/service-panel}"
SERVICE_NAME="${SERVICE_NAME:-service-panel}"
RUN_USER="${RUN_USER:-root}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="${SCRIPT_DIR}"

RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
die()   { echo -e "${RED}[ERROR]${NC} $*" >&2; exit 1; }

# 防呆检查：确保在合法的源码目录下执行
if [ ! -f "${PROJECT_DIR}/backend/main.py" ]; then
    die "防呆校验失败: 未找到 backend/main.py，请确保解压和脚本路径正确！(当前路径: ${PROJECT_DIR})"
fi

if [[ "$(id -u)" -ne 0 ]]; then
    die "请使用 root 或 sudo 运行: sudo bash upgrade.sh"
fi

info "========================================"
info " 运行管理中心 - 一键热升级程序启动"
info "========================================"

# 1. 编译前端 (使用 npm install 规避跨平台依赖锁死问题)
info "[1/2] 检查前端 (web-ui) 构建状态 ..."
if [ -d "${PROJECT_DIR}/web-ui/dist" ]; then
    ok "检测到预编译的 dist 目录，跳过 npm 构建。"
elif [ -d "${PROJECT_DIR}/web-ui" ]; then
    cd "${PROJECT_DIR}/web-ui"
    # 删除锁文件，确保 linux 环境原生编译
    rm -rf node_modules package-lock.json
    if command -v npm >/dev/null 2>&1; then
        info "正在构建前端..."
        npm install
        npm run build
        ok "前端构建成功！"
    else
        die "环境中未找到 npm 命令，且升级包未提供预编译 dist，前端构建失败！"
    fi
else
    die "未找到前端源码目录 (web-ui)！"
fi

# 2. 安装 Python 依赖并重启
info "[2/2] 正在更新 Python 依赖并重启服务 ..."
cd "${INSTALL_DIR}"
if [[ ! -d "${INSTALL_DIR}/.venv" ]]; then
    die "未找到 Python 虚拟环境 (.venv)，请先确保已执行过完整 deploy.sh install！"
fi

# 激活现有的虚拟环境
source "${INSTALL_DIR}/.venv/bin/activate"

# 优先安装生产依赖
if [[ -f "${PROJECT_DIR}/requirements-prod.txt" ]]; then
    pip install -r "${PROJECT_DIR}/requirements-prod.txt"
else
    pip install -r "${PROJECT_DIR}/requirements.txt"
fi

# 将最新源码同步覆盖到安装目录 (除数据和配置外)
info "正在替换旧版代码..."
rsync -a --delete \
    --exclude '.git/' \
    --exclude '.venv/' \
    --exclude 'venv/' \
    --exclude '__pycache__/' \
    --exclude '*.pyc' \
    --exclude 'node_modules/' \
    --exclude 'web-ui/node_modules/' \
    --exclude '*.db' \
    --exclude 'service_panel.db' \
    --exclude 'config.yaml' \
    --exclude 'packages/*' \
    "${PROJECT_DIR}/" "${INSTALL_DIR}/"

# 修正权限并重启
chown -R ${RUN_USER}:${RUN_USER} "${INSTALL_DIR}"
systemctl daemon-reload
systemctl restart "${SERVICE_NAME}.service"

if systemctl is-active --quiet "${SERVICE_NAME}.service"; then
    ok "热更新完成！服务已成功重启并激活。"
    info "========================================"
    info " 如果界面没有变化，请【强制刷新(Ctrl+F5)】浏览器缓存！"
    info "========================================"
else
    die "服务启动异常！请使用 sudo journalctl -u ${SERVICE_NAME} -f 查看具体报错。"
fi
