# 智能运维管理系统

一个轻量级的网页端服务运维管理面板，适用于开发和生产环境。

---

## 核心功能

### 服务管理
- 支持多种语言项目的注册、启停和状态监控（基于 systemd / 子进程回退）
- 实时查看服务运行状态，含进程资源占用（中央处理器、内存）
- 支持从部署目录、systemd 单元、Docker 容器中自动发现并接管现有服务
- 支持手动接管、路径接管等灵活注册方式
- 远程主机服务扫描与纳管
- 服务操作日志记录（启动、停止、重启、错误、升级）
- 一键配置开机自启

### 部署中心
- 支持上传压缩包（`.zip`、`.tar.gz`）进行快速部署
- 智能上传：自动识别项目语言和启动命令
- AI 智能分析部署包，自动生成部署方案
- AI 全权托管部署（SSE 流式推送）
- 版本回滚与部署历史记录
- AI 辅助卸载分析及自动卸载

### 中间件原生部署
- 支持一键部署常用中间件：Nginx、Redis、MongoDB、MinIO、Tomcat、JDK、Node.js、Python
- 自动下载、安装、配置中间件运行环境

### 端口监控
- 实时监控系统监听端口，展示端口与服务的映射关系
- 端口占用历史记录

### 远程服务器管理
- 通过 SSH 或 Agent 代理管理远程服务器
- 网页终端（基于 WebSocket 的实时命令行）
- 远程文件读取与命令执行

### 移动端源码管理
- 自动扫描工作区中的移动端项目
- 支持源码上传和 APK 下载
- 移动客户端版本管理

### AI 智能排障
- 集成 OpenAI 兼容接口，支持 OpenAI、Azure、本地大模型
- 自动诊断服务异常并给出修复建议
- 离线规则库，支持无需大模型即可进行的常见问题匹配
- 排障会话历史记录，支持多轮对话

### 反向代理
- SmartProxy 模块，支持负载均衡和熔断保护
- Nacos 服务发现集成
- 请求日志与性能监控（prometheus 指标输出）

### 安全防护
- IP 黑名单与自动封禁
- 图形验证码防护
- 审计日志（完整操作记录）
- SSO 单点登录（Casdoor OAuth2）
- JWT 身份认证，密码加密存储

### 健康巡检
- 服务级定时巡检：按计划检查服务健康状态，支持 AI 驱动自动修复
- 服务器级定时巡检：检查远程服务器资源状态，支持 AI 驱动自动修复
- 巡检结果留存，便于追溯分析

### 自定义脚本
- 支持创建、编辑和管理自定义运维脚本
- 灵活的脚本执行与调度

### 系统设置
- 关键配置可视化管理（AI 配置、SSO 配置、备份策略、代理设置等）
- 键值对方式灵活存储

### 打包工具
- Windows 桌面客户端，用于打包和热更新本面板

---

## 技术栈

| 层级 | 技术 |
|------|------|
| **后端** | Python 3.12+、FastAPI、SQLAlchemy（ORM）、Pydantic（数据校验） |
| **数据库** | SQLite（通过 SQLAlchemy 管理） |
| **前端** | React 18、Vite 5、TypeScript、axios、ECharts、xterm.js、Lucide 图标 |
| **进程管理** | systemd（Linux）/ subprocess（Windows 回退） |
| **SSH** | paramiko（远程连接与终端） |
| **AI / 大模型** | OpenAI SDK（兼容 OpenAI、Azure、本地大模型） |
| **代理** | httpx（异步 HTTP）、structlog（结构化日志）、prometheus-client（指标） |

---

## 快速开始

### 环境要求

- Python 3.12 及以上
- Node.js 18 及以上（用于前端构建）

### 安装步骤

```bash
# 克隆仓库
git clone https://github.com/your-username/service-panel.git
cd service-panel

# 安装 Python 依赖
pip install -r requirements.txt

# 构建前端
cd web-ui
npm install
npm run build
cd ..
```

### 配置

1. 复制 `config.yaml` 并根据实际需要调整配置项
2. 设置以下必需的环境变量：

```bash
# JWT 签名密钥（必填，不少于 32 个字符）
export AUTH_SECRET_KEY="your-strong-random-secret-key"

# 敏感数据加密密钥（必填）
export OPS_ENCRYPTION_KEY="your-strong-random-encryption-key"
```

### 运行

```bash
# 开发环境
python backend/main.py

# 或使用启动脚本
chmod +x start.sh
./start.sh
```

### 生产环境部署（Ubuntu）

```bash
chmod +x deploy.sh
sudo bash deploy.sh install
```

部署脚本依次执行：安装依赖 → 同步文件至 `/opt/service-panel` → 构建前端 → 注册 systemd 服务 → 启用开机自启。

---

## 项目结构

```
service-panel/
├── backend/                  # Python FastAPI 后端
│   ├── main.py              # 应用入口
│   ├── database.py          # 数据库初始化与迁移
│   ├── models.py            # ORM 数据模型（17 张表）
│   ├── schemas.py           # Pydantic 请求/响应模型
│   ├── auth.py              # JWT 认证与会话管理
│   ├── routes/              # API 路由模块
│   │   ├── auth.py          # 登录、验证码、SSO
│   │   ├── services.py      # 服务管理、发现、接管
│   │   ├── deployments.py   # 部署中心、AI 部署
│   │   ├── ports.py         # 端口监控
│   │   ├── servers.py       # 远程服务器管理
│   │   ├── proxy.py         # 反向代理
│   │   ├── ai.py            # AI 排障与会话
│   │   ├── patrol.py        # 服务巡检
│   │   ├── server_patrol.py # 服务器巡检
│   │   ├── scripts.py       # 自定义脚本
│   │   ├── settings.py      # 系统设置
│   │   ├── users.py         # 用户管理
│   │   ├── middleware.py    # 中间件部署
│   │   ├── audit.py         # 审计日志
│   │   ├── ip_bans.py       # IP 黑名单
│   │   ├── mobile.py        # 移动端管理
│   │   └── stats.py         # 统计面板
│   ├── agent/               # 远程代理模块（SmartProxy）
│   │   ├── proxy.py         # 代理核心
│   │   ├── client.py        # 客户端通信
│   │   └── deployer.py      # 远程部署器
│   └── utils/               # 工具模块
│       ├── crypto.py        # 加解密
│       ├── executor.py      # 命令执行器
│       └── security.py      # 安全工具
├── web-ui/                   # React 前端
│   └── src/
│       ├── pages/            # 页面组件
│       ├── components/       # 共享组件
│       └── utils/            # 前端工具函数
├── packager-tool/            # Windows 桌面打包工具
├── tests/                    # 测试用例
├── config.yaml               # 应用配置文件
├── deploy.sh                 # 部署脚本
└── start.sh                  # 启动脚本
```

---

## 环境变量

| 变量名 | 必填 | 默认值 | 说明 |
|--------|------|--------|------|
| `AUTH_SECRET_KEY` | **是** | - | JWT 签名密钥（不少于 32 个字符） |
| `OPS_ENCRYPTION_KEY` | **是** | - | 敏感数据加密密钥 |
| `PORT` | 否 | `8000` | HTTP 监听端口 |
| `CENTER_HOST` | 否 | - | Agent 代理中心主机地址 |
| `CENTER_PORT` | 否 | `8000` | Agent 代理中心端口 |

---

## 开源协议

[开源协议 - MIT](LICENSE)

Copyright © 2024 wangyingjian
