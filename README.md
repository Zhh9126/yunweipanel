# Service Panel / 运行管理中心

A lightweight web-based service management panel designed for development and production environments.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Features

- **Service Management**: Register, start/stop, and monitor services (systemd-based) supporting multiple languages (Python, Node.js, PHP, etc.)
- **Deployment Center**: Upload `.zip` or `.tar.gz` packages for fast deployment and rollback
- **Port Monitoring**: Real-time monitoring of system listening ports with service mapping
- **Remote Server Management**: Manage remote servers via SSH or Agent proxy (WebSocket terminal, file read, command execution)
- **Mobile Source Management**: Auto-scan workspace for mobile projects, support source upload and APK download
- **AI Troubleshooting**: Integrated OpenAI-compatible API for automatic diagnosis and repair of service issues
- **Reverse Proxy**: SmartProxy module with load balancing, circuit breaker, and Nacos service discovery
- **Security**: IP blacklist, CAPTCHA, audit logs, SSO single sign-on (Casdoor)
- **Health Patrol**: Scheduled health checks with AI-driven auto-fix capability
- **Packaging Tool**: Windows desktop client for packaging and hot-updating this panel

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Python 3.12+, FastAPI, SQLAlchemy, Pydantic |
| **Database** | SQLite (via SQLAlchemy) |
| **Frontend** | React 18, Vite 5, axios, ECharts, xterm |
| **Process Management** | systemd (Linux) / subprocess (Windows fallback) |
| **SSH** | paramiko |
| **AI/LLM** | OpenAI SDK (compatible with OpenAI, Azure, local LLM) |
| **Proxy** | httpx, structlog, prometheus-client |

## Quick Start

### Prerequisites

- Python 3.12+
- Node.js 18+ (for frontend build)

### Installation

```bash
# Clone the repository
git clone https://github.com/your-username/service-panel.git
cd service-panel

# Install Python dependencies
pip install -r requirements.txt

# Build frontend
cd web-ui
npm install
npm run build
cd ..
```

### Configuration

1. Copy `config.yaml` and adjust settings as needed
2. Set required environment variables:

```bash
# JWT signing key (REQUIRED)
export AUTH_SECRET_KEY="your-strong-random-secret-key"

# Encryption key for sensitive data (REQUIRED)
export OPS_ENCRYPTION_KEY="your-strong-random-encryption-key"
```

### Run

```bash
# Development
python backend/main.py

# Or use start script
chmod +x start.sh
./start.sh
```

### Production Deployment (Ubuntu)

```bash
chmod +x deploy.sh
sudo bash deploy.sh install
```

The script will: install dependencies → sync to `/opt/service-panel` → build frontend → register systemd service → enable auto-start.

## Project Structure

```
service-panel/
├── backend/              # Python FastAPI backend
│   ├── main.py          # Application entry point
│   ├── database.py      # Database setup & migrations
│   ├── models.py        # SQLAlchemy ORM models
│   ├── schemas.py       # Pydantic schemas
│   ├── auth.py          # JWT authentication
│   ├── routes/          # API route handlers
│   │   ├── services.py
│   │   ├── deployments.py
│   │   ├── servers.py
│   │   ├── proxy.py
│   │   ├── ai.py
│   │   └── ...
│   ├── agent/           # Remote agent (SmartProxy)
│   │   ├── proxy.py
│   │   ├── client.py
│   │   ├── deployer.py
│   │   └── ...
│   └── utils/           # Utilities
│       ├── crypto.py
│       ├── executor.py
│       ├── security.py
│       └── ...
├── web-ui/              # React frontend
│   ├── src/
│   │   ├── pages/       # Page components
│   │   ├── components/  # Shared components
│   │   └── utils/       # Frontend utilities
│   └── ...
├── packager-tool/       # Windows desktop packaging tool
├── config.yaml          # Application configuration
├── deploy.sh            # Deployment script
└── start.sh             # Start script
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `AUTH_SECRET_KEY` | **Yes** | - | JWT signing key (must be at least 32 chars) |
| `OPS_ENCRYPTION_KEY` | **Yes** | - | Encryption key for sensitive data |
| `PORT` | No | `8000` | HTTP listen port |
| `CENTER_HOST` | No | - | Center host for agent communication |
| `CENTER_PORT` | No | `8000` | Center port for agent communication |

## License

[MIT](LICENSE)

Copyright (c) 2024 wangyingjian

---

## 运行管理中心

一个轻量级的 Web 服务管理面板，专为开发和生产环境设计。

### 核心功能

1. **服务管理**: 支持多语言服务的注册、启停、状态监控 (基于 systemd)
2. **部署中心**: 支持上传 zip/tar.gz 包进行快速部署和回滚
3. **端口管理**: 实时监控系统监听端口，展示与服务映射关系
4. **远程服务器管理**: 通过 SSH 或 Agent 代理管理远程主机
5. **移动端源码管理**: 自动扫描工作区移动端项目，支持源码上传与 APK 下载
6. **AI 排障**: 集成 OpenAI 兼容 API，自动诊断并修复服务问题
7. **反向代理**: SmartProxy 模块，支持负载均衡、熔断、Nacos 服务发现
8. **安全功能**: IP 黑名单、验证码、审计日志、SSO 单点登录
9. **巡检**: 定时健康检查，支持 AI 驱动的自动修复

### 快速开始

```bash
# 安装依赖
pip install -r requirements.txt

# 构建前端
cd web-ui && npm install && npm run build && cd ..

# 设置环境变量（必须）
export AUTH_SECRET_KEY="your-strong-random-secret-key"
export OPS_ENCRYPTION_KEY="your-strong-random-encryption-key"

# 启动
python backend/main.py
```

### 部署到 Ubuntu

```bash
sudo bash deploy.sh install
```

### 技术栈

- **后端**: FastAPI + SQLite + SQLAlchemy
- **前端**: React (Vite) + ECharts
- **进程管理**: systemd (Linux) / subprocess (Windows)