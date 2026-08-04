#!/usr/bin/env bash
# =============================================================================
# 运行管理中心 - Ubuntu 服务器部署脚本
# 适用: Ubuntu 20.04 / 22.04 / 24.04 (systemd + apt)
# 功能: 安装依赖、部署代码、配置 systemd 开机自启
#
# 用法:
#   sudo bash deploy.sh install          # 首次部署并设置开机自启
#   sudo bash deploy.sh update           # 用当前源码更新并重启
#   sudo bash deploy.sh start|stop|restart|status
#   sudo bash deploy.sh uninstall        # 停止服务并移除 systemd 单元
#   sudo bash deploy.sh logs             # 查看最近日志
#
# 可选环境变量:
#   INSTALL_DIR=/opt/service-panel
#   SERVICE_NAME=service-panel
#   PORT=8000
#   HOST=0.0.0.0
#   WORKSPACE_DIR=/opt/workspace
#   DEPLOY_ROOT=/opt/services
#   PACKAGES_DIR=./packages
#   RUN_USER=root
#   SKIP_FRONTEND_BUILD=0    # 1=不装 Node、不构建，使用已有 web-ui/dist
#   OPEN_UFW=1               # 1=自动 ufw allow PORT/tcp（默认开启）
# =============================================================================

set -euo pipefail

# ---------- 默认配置 ----------
INSTALL_DIR="${INSTALL_DIR:-/opt/service-panel}"
SERVICE_NAME="${SERVICE_NAME:-service-panel}"
PORT="${PORT:-8000}"
HOST="${HOST:-0.0.0.0}"
WORKSPACE_DIR="${WORKSPACE_DIR:-/opt/workspace}"
DEPLOY_ROOT="${DEPLOY_ROOT:-/opt/services}"
PACKAGES_DIR="${PACKAGES_DIR:-./packages}"
RUN_USER="${RUN_USER:-root}"
SKIP_FRONTEND_BUILD="${SKIP_FRONTEND_BUILD:-0}"
OPEN_UFW="${OPEN_UFW:-1}"

SYSTEMD_UNIT="/etc/systemd/system/${SERVICE_NAME}.service"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_DIR="${SCRIPT_DIR}"

# ---------- 颜色输出 ----------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
err()   { echo -e "${RED}[ERROR]${NC} $*" >&2; }
die()   { err "$*"; exit 1; }

require_root() {
  if [[ "$(id -u)" -ne 0 ]]; then
    die "请使用 root 或 sudo 运行: sudo bash deploy.sh $*"
  fi
}

# ---------- Ubuntu 检测 ----------
require_ubuntu() {
  if [[ ! -f /etc/os-release ]]; then
    die "无法识别系统，本脚本仅支持 Ubuntu"
  fi
  # shellcheck disable=SC1091
  source /etc/os-release
  if [[ "${ID:-}" != "ubuntu" && "${ID_LIKE:-}" != *ubuntu* && "${ID:-}" != "debian" ]]; then
    die "当前系统: ${PRETTY_NAME:-unknown}。本脚本面向 Ubuntu（也兼容 Debian）。"
  fi
  ok "系统: ${PRETTY_NAME:-Ubuntu} (内核 $(uname -r))"
}

# ---------- 系统依赖 (apt) ----------
install_system_deps() {
  info "使用 apt 安装 Ubuntu 系统依赖..."
  export DEBIAN_FRONTEND=noninteractive

  apt-get update -y
  apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    python3-dev \
    build-essential \
    rsync \
    curl \
    ca-certificates \
    software-properties-common

  # 前端构建：需要 Node.js / npm
  if [[ "$SKIP_FRONTEND_BUILD" != "1" ]]; then
    if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
      ok "已有 Node: $(node -v) / npm: $(npm -v)"
    else
      info "安装 nodejs / npm（用于构建 web-ui）..."
      if ! apt-get install -y --no-install-recommends nodejs npm; then
        warn "apt 安装 nodejs/npm 失败"
        if [[ -f "${SOURCE_DIR}/web-ui/dist/index.html" ]]; then
          warn "将使用项目自带的 web-ui/dist，跳过服务器端构建"
          SKIP_FRONTEND_BUILD=1
        else
          die "无 Node 且无 web-ui/dist。请先在本机构建: cd web-ui && npm run build，再上传后安装"
        fi
      else
        ok "Node: $(node -v 2>/dev/null || echo n/a) / npm: $(npm -v 2>/dev/null || echo n/a)"
      fi
    fi
  else
    info "SKIP_FRONTEND_BUILD=1，不安装 Node.js"
  fi

  command -v python3 >/dev/null 2>&1 || die "python3 安装失败"
  python3 -c "import venv" 2>/dev/null || die "python3-venv 不可用，请检查: apt install python3-venv"
  ok "系统依赖就绪: $(python3 --version 2>&1)"
}

# ---------- 同步代码 ----------
sync_project_files() {
  info "同步项目文件到 ${INSTALL_DIR} ..."
  mkdir -p "${INSTALL_DIR}"

  rsync -a --delete \
    --exclude '.git/' \
    --exclude '.venv/' \
    --exclude 'venv/' \
    --exclude '__pycache__/' \
    --exclude '*.pyc' \
    --exclude 'node_modules/' \
    --exclude 'web-ui/node_modules/' \
    --exclude 'service_panel.db' \
    --exclude 'packages/*' \
    "${SOURCE_DIR}/" "${INSTALL_DIR}/"

  mkdir -p "${INSTALL_DIR}/packages"
  mkdir -p "${WORKSPACE_DIR}"
  mkdir -p "${DEPLOY_ROOT}"
  ok "项目已同步到 ${INSTALL_DIR}"
}

# ---------- 生产配置 ----------
write_production_config() {
  info "写入生产配置 config.yaml ..."
  cat > "${INSTALL_DIR}/config.yaml" <<EOF
app:
  name: "Service Panel"
  version: "2.0.0"
  port: ${PORT}
  host: "${HOST}"

database:
  url: "sqlite:///./service_panel.db"

storage:
  packages_dir: "${PACKAGES_DIR}"
  workspace_dir: "${WORKSPACE_DIR}"
  deploy_root: "${DEPLOY_ROOT}"

system:
  # Ubuntu 生产环境：用 systemd 管理被托管的业务服务
  process_manager: "systemd"
EOF
  ok "配置已写入: ${INSTALL_DIR}/config.yaml"
}

# ---------- Python venv ----------
setup_python_venv() {
  info "创建 Python 虚拟环境并安装依赖..."
  cd "${INSTALL_DIR}"

  if [[ ! -d "${INSTALL_DIR}/.venv" ]]; then
    python3 -m venv "${INSTALL_DIR}/.venv"
  fi

  # shellcheck disable=SC1091
  source "${INSTALL_DIR}/.venv/bin/activate"
  pip install --upgrade pip setuptools wheel

  # 优先安装精简生产依赖；若无该文件则用 requirements.txt
  if [[ -f "${INSTALL_DIR}/requirements-prod.txt" ]]; then
    pip install -r "${INSTALL_DIR}/requirements-prod.txt"
  else
    pip install -r "${INSTALL_DIR}/requirements.txt"
  fi
  # 兜底确保核心包可用
  pip install "uvicorn[standard]" fastapi sqlalchemy psutil pydantic python-multipart pyyaml
  ok "Python 依赖安装完成"
}

# ---------- 前端构建 ----------
build_frontend() {
  local dist_index="${INSTALL_DIR}/web-ui/dist/index.html"

  if [[ "$SKIP_FRONTEND_BUILD" == "1" ]]; then
    [[ -f "${dist_index}" ]] || die "SKIP_FRONTEND_BUILD=1 但未找到 ${dist_index}"
    ok "跳过前端构建，使用现有 web-ui/dist"
    return 0
  fi

  if [[ -f "${dist_index}" ]] && ! command -v npm >/dev/null 2>&1; then
    warn "无 npm，使用已有 web-ui/dist"
    return 0
  fi

  if ! command -v npm >/dev/null 2>&1; then
    die "未找到 npm。可设置 SKIP_FRONTEND_BUILD=1 并确保带有 web-ui/dist"
  fi

  info "构建前端 (web-ui)..."
  cd "${INSTALL_DIR}/web-ui"
  npm install
  npm run build
  [[ -f "${dist_index}" ]] || die "前端构建失败：未生成 dist/index.html"
  ok "前端构建完成"
}

# ---------- systemd ----------
write_systemd_unit() {
  info "写入 systemd 单元: ${SYSTEMD_UNIT}"

  local uvicorn_bin="${INSTALL_DIR}/.venv/bin/uvicorn"
  [[ -x "${uvicorn_bin}" ]] || die "未找到 uvicorn: ${uvicorn_bin}"

  # Ubuntu 上 network-online 偶发较慢，同时依赖 multi-user 即可开机自启
  cat > "${SYSTEMD_UNIT}" <<EOF
[Unit]
Description=运行管理中心 Service Panel
Documentation=file://${INSTALL_DIR}/README.md
After=network.target network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${RUN_USER}
Group=${RUN_USER}
WorkingDirectory=${INSTALL_DIR}
Environment=PYTHONUNBUFFERED=1
Environment=PATH=${INSTALL_DIR}/.venv/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
Environment=OPS_ENCRYPTION_KEY=${OPS_ENCRYPTION_KEY:-1234567890123456}
Environment=AUTH_SECRET_KEY=${AUTH_SECRET_KEY:-supersecretkey12345}
ExecStart=${uvicorn_bin} backend.main:app --host ${HOST} --port ${PORT}
Restart=always
RestartSec=5
# 面板需管理其它 systemd 服务、扫描端口时建议 root
LimitNOFILE=65535
PrivateTmp=true

# 日志进 journald（Ubuntu 默认）
StandardOutput=journal
StandardError=journal
SyslogIdentifier=${SERVICE_NAME}

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  ok "systemd 单元已就绪"
}

# ---------- UFW 防火墙 ----------
configure_ufw() {
  if [[ "$OPEN_UFW" != "1" ]]; then
    info "OPEN_UFW!=1，跳过防火墙配置"
    return 0
  fi

  if ! command -v ufw >/dev/null 2>&1; then
    warn "未安装 ufw，跳过端口放行（需要时: apt install ufw）"
    return 0
  fi

  # 仅在 ufw 已启用时添加规则，避免误开启防火墙锁死 SSH
  if ufw status 2>/dev/null | grep -qi "Status: active"; then
    info "UFW 已启用，放行 TCP ${PORT}..."
    ufw allow "${PORT}/tcp" comment "service-panel" >/dev/null || true
    ufw status | head -n 20 || true
    ok "已放行 ${PORT}/tcp"
  else
    warn "UFW 未启用，未自动改规则。若需公网访问请手动:"
    echo "    sudo ufw allow OpenSSH"
    echo "    sudo ufw allow ${PORT}/tcp"
    echo "    sudo ufw enable"
  fi
}

enable_and_start() {
  info "启用开机自启并启动服务..."
  systemctl enable "${SERVICE_NAME}.service"
  systemctl restart "${SERVICE_NAME}.service"
  sleep 2
  if systemctl is-active --quiet "${SERVICE_NAME}.service"; then
    ok "服务已启动且已设置开机自启 (systemctl enable)"
  else
    err "服务启动异常，最近日志："
    journalctl -u "${SERVICE_NAME}.service" -n 50 --no-pager || true
    die "请检查: sudo systemctl status ${SERVICE_NAME}"
  fi
}

print_summary() {
  local ip
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  ip="${ip:-<服务器IP>}"

  echo ""
  echo "=============================================="
  echo -e "  ${GREEN}运行管理中心 部署完成 (Ubuntu)${NC}"
  echo "=============================================="
  echo "  安装目录:   ${INSTALL_DIR}"
  echo "  服务名称:   ${SERVICE_NAME}.service"
  echo "  监听地址:   ${HOST}:${PORT}"
  echo "  工作区:     ${WORKSPACE_DIR}"
  echo "  部署根目录: ${DEPLOY_ROOT}"
  echo "  访问地址:   http://${ip}:${PORT}"
  echo "  本机访问:   http://127.0.0.1:${PORT}"
  echo ""
  echo "  开机自启:   systemctl is-enabled ${SERVICE_NAME}"
  echo "  常用命令:"
  echo "    sudo systemctl status ${SERVICE_NAME}"
  echo "    sudo systemctl restart ${SERVICE_NAME}"
  echo "    sudo journalctl -u ${SERVICE_NAME} -f"
  echo "    sudo bash ${INSTALL_DIR}/deploy.sh status"
  echo "=============================================="
  echo ""
}

# ---------- 子命令 ----------
cmd_install() {
  require_root install
  require_ubuntu
  info "开始安装运行管理中心 → ${INSTALL_DIR}"

  install_system_deps
  sync_project_files
  write_production_config
  setup_python_venv
  build_frontend
  write_systemd_unit
  configure_ufw
  enable_and_start
  print_summary
}

cmd_update() {
  require_root update
  require_ubuntu
  info "更新运行管理中心..."
  [[ -d "${INSTALL_DIR}" ]] || die "未找到安装目录 ${INSTALL_DIR}，请先执行 install"

  local db_backup=""
  if [[ -f "${INSTALL_DIR}/service_panel.db" ]]; then
    db_backup="$(mktemp /tmp/service_panel.db.XXXXXX)"
    cp -a "${INSTALL_DIR}/service_panel.db" "${db_backup}"
  fi

  # 更新时也确保基础包在
  export DEBIAN_FRONTEND=noninteractive
  apt-get install -y --no-install-recommends python3 python3-venv python3-pip rsync >/dev/null 2>&1 || true

  sync_project_files

  if [[ -n "${db_backup}" && -f "${db_backup}" ]]; then
    cp -a "${db_backup}" "${INSTALL_DIR}/service_panel.db"
    rm -f "${db_backup}"
    ok "已保留原有 service_panel.db"
  fi

  if [[ ! -f "${INSTALL_DIR}/config.yaml" ]]; then
    write_production_config
  else
    warn "保留现有 config.yaml（如需重写请删除后 update）"
  fi

  setup_python_venv
  build_frontend
  write_systemd_unit
  configure_ufw
  enable_and_start
  print_summary
}

cmd_uninstall() {
  require_root uninstall
  info "卸载 systemd 服务 ${SERVICE_NAME} ..."

  systemctl stop "${SERVICE_NAME}.service" 2>/dev/null || true
  systemctl disable "${SERVICE_NAME}.service" 2>/dev/null || true

  if [[ -f "${SYSTEMD_UNIT}" ]]; then
    rm -f "${SYSTEMD_UNIT}"
    systemctl daemon-reload
    systemctl reset-failed "${SERVICE_NAME}.service" 2>/dev/null || true
    ok "已移除 ${SYSTEMD_UNIT}"
  else
    warn "未找到单元文件 ${SYSTEMD_UNIT}"
  fi

  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi "Status: active"; then
    warn "如需删除 UFW 规则，请手动: sudo ufw delete allow ${PORT}/tcp"
  fi

  echo ""
  warn "安装目录 ${INSTALL_DIR} 未删除（含数据库与 packages）。"
  echo "  彻底删除:  sudo rm -rf ${INSTALL_DIR}"
  echo "  工作区 ${WORKSPACE_DIR} 与部署根 ${DEPLOY_ROOT} 不会自动删除。"
}

cmd_start() {
  require_root start
  systemctl start "${SERVICE_NAME}.service"
  systemctl status "${SERVICE_NAME}.service" --no-pager || true
}

cmd_stop() {
  require_root stop
  systemctl stop "${SERVICE_NAME}.service"
  ok "已停止 ${SERVICE_NAME}"
}

cmd_restart() {
  require_root restart
  systemctl restart "${SERVICE_NAME}.service"
  systemctl status "${SERVICE_NAME}.service" --no-pager || true
}

cmd_status() {
  systemctl status "${SERVICE_NAME}.service" --no-pager || true
  echo ""
  if systemctl is-enabled --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
    ok "开机自启: 已启用 (enabled)"
  else
    warn "开机自启: 未启用"
  fi
  if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
    ok "运行状态: active (running)"
  else
    warn "运行状态: 未在运行"
  fi
}

cmd_logs() {
  journalctl -u "${SERVICE_NAME}.service" -n 100 --no-pager -e
}

usage() {
  cat <<EOF
运行管理中心 - Ubuntu 部署脚本 (systemd 开机自启)

用法:
  sudo bash deploy.sh <命令>

命令:
  install     apt 装依赖 → 部署 → systemd enable → 启动
  update      更新代码与依赖并重启（保留数据库与 config.yaml）
  uninstall   停止并移除 systemd 服务（不删安装目录）
  start       启动服务
  stop        停止服务
  restart     重启服务
  status      查看状态与开机自启
  logs        查看 journald 最近 100 行日志

环境变量示例:
  sudo PORT=9000 WORKSPACE_DIR=/data/projects bash deploy.sh install
  sudo SKIP_FRONTEND_BUILD=1 bash deploy.sh install   # 使用已有 dist，不装 Node
  sudo OPEN_UFW=0 bash deploy.sh install              # 不碰防火墙

Ubuntu 快速步骤:
  1. 把项目上传到服务器，例如 /tmp/service-panel
  2. cd /tmp/service-panel
  3. chmod +x deploy.sh && sudo bash deploy.sh install
  4. 浏览器访问 http://服务器IP:8000

EOF
}

main() {
  local cmd="${1:-}"
  case "${cmd}" in
    install)   cmd_install ;;
    update)    cmd_update ;;
    uninstall) cmd_uninstall ;;
    start)     cmd_start ;;
    stop)      cmd_stop ;;
    restart)   cmd_restart ;;
    status)    cmd_status ;;
    logs)      cmd_logs ;;
    -h|--help|help|"") usage ;;
    *)
      err "未知命令: ${cmd}"
      usage
      exit 1
      ;;
  esac
}

main "$@"
