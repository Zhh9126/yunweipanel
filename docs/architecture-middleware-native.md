# 中间件原生部署（host-native）重构设计

> 文档版本：v1.0
> 作者：架构师 高见远（software-architect）
> 适用范围：service-panel 中间件部署模块——由「docker-compose」纠偏为「宿主机原生部署（host-native）」
> 关联文档：`docs/architecture-service-panel.md`（**被本设计覆盖的旧 docker 版**，仅作差异对照）
> 设计来源：用户对「脚本家园」`install.py` 实测（见 `D:\脚本家园`），均为 Linux 原生安装，无任何容器概念

---

## 0. 纠偏说明（为什么不是 docker）

旧设计（`architecture-service-panel.md`）把中间件部署做成了 docker-compose 真实部署，但**用户真实诉求是宿主机原生部署**：

- 脚本家园的 `install.py` 本就是「解压 / 编译 → 装到 `/usr/local` → 直接跑二进制」，无任何容器概念；
- 目标机不一定有 docker，且用户要「离线友好」「多实例隔离」「可控的前缀目录」；
- 因此本设计**整体删除 docker/compose 代码路径**，改为：前端手动上传安装包 → 后端存储资源 → 部署时派发到目标机 → 原生安装 → systemd 托管（service 型）/ 版本探测（runtime 型）。

本设计复用既有 `get_executor(server_id, db)` 执行通道（本机 `LocalExecutor` / 远程 `RemoteExecutor` via SSH / `AgentExecutor`），并仅增量新增 `put_file` 以支持资源派发。

---

## 1. 核心架构决策（摘要）

| # | 决策 | 内容 |
|---|------|------|
| ① | **原生部署** | 不再使用 docker。每实例独立安装前缀 `/opt/service-panel/middleware/<type>-<name>`，避免污染 `/usr/local`，支持多实例并存。 |
| ② | **类型双分类** | **service 型**（有守护进程，完整 systemd 生命周期）：`nginx / redis / mongo / minio / tomcat`；**runtime 型**（SDK/运行时，无守护进程）：`jdk / nodejs / python`。runtime 型 UI 不显示启停/重启，状态走版本探测。 |
| ③ | **Linux + systemd 生命周期** | service 型为每个实例生成 `sp-mw-<type>-<name>.service` 单元，`systemctl start/stop/restart/status` 管理；日志走 `journalctl -u <unit>`。 |
| ④ | **资源上传 + 派发** | 前端选「类型+版本」并上传 tarball/二进制 → 存 `<resource_root>/<type>/<version>/<filename>`；部署时本机直用本地路径，远程用 `executor.put_file` 派发到目标机临时目录再安装。离线友好。 |
| ⑤ | **executor 最小增量** | 在 `backend/utils/executor.py` **新增 `put_file(self, remote_path, local_path)`**（纯增量，不改既有方法）：远程用 paramiko `sftp.put`，本机用 `shutil.copy`。为资源派发服务。 |
| ⑥ | **统一响应信封** | 沿用 `{code, data, message}`（在 main.py 按 `/api/middleware` 前缀注册异常处理器），本轮保持。 |
| ⑦ | **范围 8 类** | 剔除 maven / openresty / scala，docker 作为容器运行时也排除。范围：`nginx、redis、mongo、minio、tomcat、nodejs、jdk、python`。 |

---

## 2. 实现方案 + 框架选型

### 2.1 技术难点与选型

| 难点 | 选型 / 方案 | 理由 |
|------|------------|------|
| 目标机执行 | 复用 `get_executor(server_id, db)`（Local / Remote / Agent 三态），所有 shell 经 `exec_sync` | 既有能力，远程经 paramiko SSH / Agent HTTP，无需新增通道 |
| 资源派发到远程 | 新增 `executor.put_file(remote_path, local_path)` | 既有无文件传输方法；最小增量、不动既有逻辑 |
| 编译型中间件（nginx/redis/python） | 目标机需 gcc/make/pcre-devel/zlib-devel/openssl-devel 等构建依赖，部署脚本 best-effort 预装 | 离线友好前提下，脚本先尝试 `yum install -y`（失败不阻断，假定依赖已就绪或随资源打包） |
| 生命周期 | service 型生成 systemd 单元 + `systemctl`；runtime 型版本探测 | 与目标机 init 体系一致，`journalctl` 天然提供日志 |
| 多实例隔离 | 安装前缀固定为 `/opt/service-panel/middleware/<type>-<name>` | 避免 `/usr/local` 全局路径冲突，可同机并存多版本 |
| 前端配色 | 沿用既有 Slate+Teal Design Tokens（见 `UI_DESIGN_SPEC(1).md`），**本次只改 Middlewares 页** | 旧 docker 设计已落地 tokens，本模块仅扩展类型/上传/隐藏启停 |

### 2.2 架构分层（与 docker 版对比）

```
前端 React18 + Vite（仅 Middlewares.jsx 改动 + 上传组件 + 类型元数据）
  ├─ pages/Middlewares.jsx         (扩 8 类 + 上传 UI + runtime 隐藏启停)
  ├─ components/middleware/ResourceUploader.jsx (新, 上传安装包)
  └─ constants/middlewareTypes.js  (新, 8 类元数据 + 分类 + 默认版本/端口)

后端 FastAPI + SQLAlchemy + Pydantic v2
  ├─ routes/middleware.py          (重写: /resources, /deploy, /, /{id}..., /types, /preflight)
  ├─ services/middleware_service.py(重写: 无 docker; 安装模板生成 + systemd 生命周期 + 资源派发)
  ├─ services/middleware_templates.py (新, 8 类安装 + systemd unit 模板常量)
  ├─ services/middleware_resources.py (新, 资源上传存储 + 查询 + 路径解析)
  ├─ models.py                     (MiddlewareInstance 字段扩 8 类 + systemd_unit + 兼容)
  ├─ schemas.py                    (MiddlewareType 8 类 + category + 资源 schema + ConfigDict 清理)
  ├─ utils/executor.py             (新增 put_file, 纯增量)
  ├─ main.py                       (配置 RESOURCE_ROOT + 注册 middleware 前缀异常处理器)
  └─ scripts/verify_middleware_deploy.py (重写: 本地生成安装脚本并打印校验，不再碰 docker)
```

---

## 3. 文件清单（新建 / 修改 / 删除）

### 3.1 后端

**新建**
- `backend/services/middleware_templates.py` —— 8 类安装脚本模板 + systemd unit 模板（纯函数，便于单测）。
- `backend/services/middleware_resources.py` —— 资源上传落盘、查询、`<type>/<version>/<filename>` 路径解析、缺省判定。
- `backend/constants/middleware_meta.py`（或并入 `schemas.py`）—— `MIDDLEWARE_DEFAULTS`（8 类默认版本/端口/分类）、`MIDDLEWARE_CATEGORY` 映射。
- `web-ui/src/components/middleware/ResourceUploader.jsx` —— 上传安装包（类型+版本+文件）。
- `web-ui/src/constants/middlewareTypes.js` —— 前端 8 类元数据（分类、默认版本、端口、是否 service）。

**修改**
- `backend/services/middleware_service.py` —— **整体重写**：删除全部 docker/compose 代码；新增 `build_install_script` / `generate_systemd_unit` / `deploy`（派发资源 + 原生安装 + enable）/ `start`/`stop`/`restart`/`refresh_status`/`get_logs`/`remove`；runtime 型走版本探测；tomcat 解析 JDK 依赖。
- `backend/routes/middleware.py` —— **整体重写**：11 个端点（见 §9）；统一信封；`/preflight` 改查 systemd + 资源。
- `backend/schemas.py` —— `MiddlewareType` 扩 8 类；新增 `category` 概念；新增 `MiddlewareResourceUpload` / `MiddlewareResourceInfo` / `MiddlewareTypeMeta`；全部 Response 模型 `class Config` → `model_config = ConfigDict(...)`（消除 Pydantic v2 弃用告警）。
- `backend/models.py` —— `MiddlewareInstance`：`container_id` → `systemd_unit`；新增 `category` / `install_prefix` / `unit_file_path` / `resource_path` / `console_port`；`to_dict()` 同步。
- `backend/utils/executor.py` —— 新增 `put_file(self, remote_path, local_path)`（基类声明 + `LocalExecutor` + `RemoteExecutor` 实现）。
- `backend/main.py` —— 增加 `RESOURCE_ROOT` 配置（默认 `backend/resources`，可经 env 覆盖）；注册 `/api/middleware` 前缀异常处理器（信封化）。
- `backend/scripts/verify_middleware_deploy.py` —— 重写为「本地生成安装脚本并打印校验」（无 docker）。
- `.gitignore` —— 追加 `backend/resources/`（避免上传包入库）。
- `web-ui/src/pages/Middlewares.jsx` —— 扩 8 类、接入上传、runtime 隐藏启停、preflight 查 systemd。

**删除 / 废弃**
- `backend/services/middleware_service.py` 内所有 `docker` / `compose` / `_detect_compose` / `pull_image` 残留（随重写删除）。
- 旧 `build_compose_yaml` 函数（被 `build_install_script` 替代）。
- `verify_middleware_deploy.py` 中 `--live`（docker up/down）分支删除。

---

## 4. 数据结构与接口

### 4.1 `MiddlewareInstance` 模型字段（扩 8 类 + systemd）

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | Integer (PK) | 主键 |
| `server_id` | Integer (nullable) | 目标主机；`null`=本机，否则复用 `RemoteServer` |
| `type` | String | `nginx`/`redis`/`mongo`/`minio`/`tomcat`/`jdk`/`nodejs`/`python`（8 类之一） |
| `name` | String (unique) | 实例名（单元名组成，全局唯一 `<type>-<name>`） |
| `version` | String | 部署版本（与上传资源对应） |
| `category` | String | `service` / `runtime`（冗余存储，便于列表过滤，启动时由 `type` 推导写入） |
| `port` | Integer | 主端口（runtime 型可空/0） |
| `console_port` | Integer (nullable) | 控制台端口（minio 默认 9001；其余空） |
| `data_dir` | String | 数据目录（默认 `<install_prefix>/data`） |
| `install_prefix` | String | 安装前缀 `/opt/service-panel/middleware/<type>-<name>` |
| `systemd_unit` | String (nullable) | **替代原 `container_id`**：systemd 单元名 `sp-mw-<type>-<name>.service`（runtime 型为空） |
| `unit_file_path` | String (nullable) | 单元文件绝对路径 `/etc/systemd/system/<unit>`（runtime 型为空） |
| `resource_path` | String (nullable) | 本机资源路径 `<resource_root>/<type>/<version>/<filename>`（部署时记录，便于重装/审计） |
| `status` | String | `deploying` / `running` / `stopped` / `error` / `deleted` |
| `extra_config` | JSON | 扩展参数（redis_password / mongo auth / minio 账号 / tomcat 的 `jdk_home` / runtime 的 `link_global` 等） |
| `created_at` / `updated_at` | DateTime | 时间戳 |

> **兼容说明**：原 `container_id` 字段被 `systemd_unit` 取代。`to_dict()` 同时输出 `systemd_unit` 与 `container_id`（=systemd_unit 值）以兼容旧前端引用，下一轮清理可移除 `container_id`。
> **迁移说明**：`middleware_instances` 表结构变更（新增列 + 改名）。鉴于模块尚处 docker 预发布态、无生产数据，建议在 `database.py` 的 `migrate_db` 中对 `middleware_instances` 执行 **drop + create**（或 `ALTER TABLE` 补列）；详见 §16 待明确 #1。

### 4.2 关键 Schema（Pydantic v2，全部改用 `ConfigDict`）

```python
# schemas.py（节选）
from pydantic import BaseModel, ConfigDict, Field
from enum import Enum
from typing import Optional, Dict, Any, List

class MiddlewareType(str, Enum):
    NGINX = "nginx"; REDIS = "redis"; MONGO = "mongo"; MINIO = "minio"
    TOMCAT = "tomcat"; JDK = "jdk"; NODEJS = "nodejs"; PYTHON = "python"

class MiddlewareCreate(BaseModel):
    type: MiddlewareType
    name: str
    version: Optional[str] = None
    server_id: Optional[int] = None
    port: Optional[int] = None
    data_dir: Optional[str] = None
    extra_config: Optional[Dict[str, Any]] = None

class MiddlewareResponse(BaseModel):
    id: int
    server_id: Optional[int] = None
    type: str; name: str; version: str; category: str
    port: int; console_port: Optional[int] = None
    data_dir: str; install_prefix: str
    systemd_unit: Optional[str] = None
    unit_file_path: Optional[str] = None
    resource_path: Optional[str] = None
    status: str
    extra_config: Optional[Dict[str, Any]] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    model_config = ConfigDict(from_attributes=True)   # Pydantic v2 写法

class MiddlewareResourceUpload(BaseModel):
    type: MiddlewareType
    version: str
    filename: str          # 仅用于回显；实际文件由 multipart 的 file 字段提供
    size: int = 0

class MiddlewareResourceInfo(BaseModel):
    type: str; version: str; filename: str; size: int
    uploaded_at: Optional[datetime] = None
    model_config = ConfigDict(from_attributes=True)

class MiddlewareTypeMeta(BaseModel):
    type: str; category: str; version: str; port: Optional[int] = None
    console_port: Optional[int] = None

class MiddlewarePreflightResponse(BaseModel):
    systemd_available: bool = False
    resource_available: bool = False
    message: str = ""
```

### 4.3 类图（Mermaid，另见 `docs/class-diagram.mermaid`）

```mermaid
classDiagram
    class MiddlewareInstance {
        +Integer id
        +Integer server_id
        +String type
        +String name
        +String version
        +String category
        +Integer port
        +Integer console_port
        +String data_dir
        +String install_prefix
        +String systemd_unit
        +String unit_file_path
        +String resource_path
        +String status
        +JSON extra_config
        +DateTime created_at
        +DateTime updated_at
        +to_dict() dict
    }
    class MiddlewareType {
        <<enum>>
        +NGINX REDIS MONGO MINIO TOMCAT JDK NODEJS PYTHON
    }
    class MiddlewareCreate {
        +MiddlewareType type
        +String name
        +String version
        +Integer server_id
        +Integer port
        +String data_dir
        +JSON extra_config
    }
    class MiddlewareResponse {
        +Integer id
        +String type
        +String category
        +Integer port
        +String systemd_unit
        +String install_prefix
        +String status
        +JSON extra_config
        +model_config ConfigDict
    }
    class MiddlewareResourceUpload {
        +MiddlewareType type
        +String version
        +String filename
        +Integer size
    }
    class MiddlewareService {
        +deploy(db, payload) MiddlewareInstance
        +list(db, server_id) list
        +get(db, id) MiddlewareInstance
        +start(db, id) MiddlewareInstance
        +stop(db, id) MiddlewareInstance
        +restart(db, id) MiddlewareInstance
        +refresh_status(db, id) MiddlewareInstance
        +get_logs(db, id, tail) str
        +remove(db, id) bool
        +upload_resource(db, type, version, file) MiddlewareResourceInfo
        +list_resources(type, version) list
        -build_install_script(type, params, resource_path) str
        -generate_systemd_unit(type, params, prefix) str
        -resolve_jdk(db, server_id, extra) str
        -_resolve_executor(server_id, db) Executor
        -_dispatch_resource(executor, resource_path, server_id) str
    }
    class ResourceStore {
        +save(type, version, file) MiddlewareResourceInfo
        +list(type, version) list
        +resolve_path(type, version) Optional[str]
        +root Path
    }
    class Executor {
        <<interface>>
        +exec_sync(cmd, timeout, cwd, use_sudo) dict
        +write_file(path, content) bool
        +read_file(path) str
        +put_file(remote_path, local_path) bool
        +is_remote() bool
    }
    class MiddlewareRouter {
        <<FastAPI APIRouter>>
        +POST /resources
        +GET /resources
        +POST /deploy
        +GET /
        +GET /{id}
        +POST /{id}/start|stop|restart
        +GET /{id}/status
        +GET /{id}/logs
        +DELETE /{id}
        +GET /types
        +GET /preflight
    }
    MiddlewareRouter ..> MiddlewareService : 调用
    MiddlewareService ..> MiddlewareInstance : ORM 读写
    MiddlewareService ..> ResourceStore : 资源存取
    MiddlewareService ..> Executor : get_executor()
    MiddlewareResponse ..> MiddlewareInstance : from_attributes
    MiddlewareCreate ..> MiddlewareInstance : 创建
```

---

## 5. 8 类安装摘要表

| 类型 | 分类 | 默认版本 | 默认端口 | 安装方式 | systemd? | ExecStart 要点 | 资源文件（用户上传） | 版本探测 |
|------|------|----------|----------|----------|----------|----------------|----------------------|----------|
| nginx | service | 1.22.0 | 80 | 编译（gcc/make，`--with-http_ssl_module`） | 是 | `<prefix>/sbin/nginx -g 'daemon off;'` | `nginx-1.22.0.tar.gz` | — |
| redis | service | 6.2.6 | 6379 | 编译（`make MALLOC=libc && make install PREFIX=`） | 是 | `<prefix>/bin/redis-server <prefix>/redis.conf` | `redis-6.2.6.tar.gz` | — |
| mongo | service | 5.0.8 | 27017 | 解压官方 tgz + `mongod --config` | 是 | `<prefix>/mongo/bin/mongod --config <prefix>/conf/mongodb.conf` | `mongodb-linux-x86_64-rhel70-5.0.8.tgz` | — |
| minio | service | RELEASE.2022-02-05 | 9000(+9001) | 二进制 `install` + systemd 运行 | 是 | `<prefix>/bin/minio server <prefix>/data --address ":<port>" --console-address ":<console_port>"` | `minio`（二进制） | — |
| tomcat | service | 10.0.23 | 8080 | 解压 `apache-tomcat-*.tar.gz` + `catalina.sh run` | 是 | `JAVA_HOME=<jdk> <prefix>/tomcat/bin/catalina.sh run` | `apache-tomcat-10.0.23.tar.gz` | — |
| jdk | runtime | 11.0.13 | — | 解压 `jdk-*-linux-x64.tar.gz` 到 prefix | 否 | 无（无守护进程） | `jdk-11.0.13_linux-x64.tar.gz` 等 | `java -version` |
| nodejs | runtime | 16.14.0 | — | 解压 `node-v*-linux-x64.tar.xz` 到 prefix | 否 | 无 | `node-v16.14.0-linux-x64.tar.xz` | `node -v` |
| python | runtime | 3.10.2 | — | 编译（rpm 依赖 + `./configure && make && make install`） | 否 | 无 | `Python-3.10.2.tgz`（可选 `packages/*.rpm`） | `python3 --version` |

> 安装前缀统一为 `<install_prefix> = /opt/service-panel/middleware/<type>-<name>`；`data_dir` 默认 `<install_prefix>/data`。
> service 型单元名 `sp-mw-<type>-<name>.service`，单元文件 `/etc/systemd/system/sp-mw-<type>-<name>.service`。
> runtime 型不生成 systemd 单元；`<prefix>/bin` 下软链运行时二进制，`status` 用 `<prefix>/bin/<bin> --version` 探测。

---

## 6. 各类型安装步骤模板（可参数化 shell 片段）

> 以下由 `backend/services/middleware_templates.py` 的纯函数生成，供 `middleware_service.build_install_script` 拼装。占位符：`<prefix>`=install_prefix，`<res>`=目标机上资源路径，`<port>`=端口，`<console_port>`=控制台端口。

### 6.1 nginx（编译 + systemd）
```bash
set -e
PREFIX="<prefix>"; BUILD="$PREFIX/_build"; RES="<res>"
command -v gcc >/dev/null 2>&1 || (yum install -y gcc make pcre-devel zlib-devel openssl-devel || true)
mkdir -p "$BUILD" && cd "$BUILD"
tar -zxf "$RES"
cd nginx-1.22.0
./configure --prefix="$PREFIX" --with-http_ssl_module --with-http_stub_status_module
make -j"$(nproc)" && make install
# 生成 $PREFIX/conf/nginx.conf：listen <port>; root $PREFIX/html; 默认 server 块
```
systemd：`ExecStart=$PREFIX/sbin/nginx -g 'daemon off;'`；`ExecStop=$PREFIX/sbin/nginx -s stop`。

### 6.2 redis（编译 + systemd）
```bash
set -e
PREFIX="<prefix>"; BUILD="$PREFIX/_build"; RES="<res>"
command -v gcc >/dev/null 2>&1 || (yum install -y gcc make || true)
mkdir -p "$BUILD" && cd "$BUILD"
tar -zxf "$RES"; cd redis-6.2.6
make MALLOC=libc -j"$(nproc)" && make install PREFIX="$PREFIX"
# 生成 $PREFIX/redis.conf：bind 0.0.0.0 / port <port> / requirepass <redis_password>
#   appendonly yes / daemonize no / pidfile $PREFIX/redis.pid / logfile $PREFIX/redis.log / dir $PREFIX/data
```
systemd：`ExecStart=$PREFIX/bin/redis-server $PREFIX/redis.conf`；`ExecStop=$PREFIX/bin/redis-cli -p <port> shutdown`。

### 6.3 mongo（解压官方 tgz + systemd）
```bash
set -e
PREFIX="<prefix>"; RES="<res>"
mkdir -p "$PREFIX" "$PREFIX/data/db" "$PREFIX/logs" "$PREFIX/conf"
tar -zxf "$RES" -C "$PREFIX"
mv "$PREFIX"/mongodb-linux-x86_64-rhel70-5.0.8 "$PREFIX/mongo"
# 生成 $PREFIX/conf/mongodb.conf：dbpath $PREFIX/data/db / logpath $PREFIX/logs/mongodb.log
#   bind_ip 0.0.0.0 / port <port> / fork false / journal true
#   可选 security.authorization=enabled + 初始用户（由 extra_config 决定）
```
systemd：`ExecStart=$PREFIX/mongo/bin/mongod --config $PREFIX/conf/mongodb.conf`；`ExecStop=$PREFIX/mongo/bin/mongod --config $PREFIX/conf/mongodb.conf --shutdown`。

### 6.4 minio（二进制 + systemd）
```bash
set -e
PREFIX="<prefix>"; RES="<res>"
mkdir -p "$PREFIX/bin" "$PREFIX/data" "$PREFIX/logs"
install -m 0755 "$RES" "$PREFIX/bin/minio"
```
systemd：`Environment="MINIO_ROOT_USER=minioadmin" "MINIO_ROOT_PASSWORD=minioadmin"`（可由 extra 覆盖）；`ExecStart=$PREFIX/bin/minio server $PREFIX/data --address ":<port>" --console-address ":<console_port>"`。

### 6.5 tomcat（解压 + systemd，依赖 JDK）
```bash
set -e
PREFIX="<prefix>"; RES="<res>"; JAVA_HOME="<jdk_prefix>/home"   # 取自 jdk 实例或 extra.jdk_home
mkdir -p "$PREFIX"
tar -zxf "$RES" -C "$PREFIX"
mv "$PREFIX"/apache-tomcat-* "$PREFIX/tomcat"
chmod +x "$PREFIX/tomcat/bin/*.sh"
```
systemd：`Environment="JAVA_HOME=$JAVA_HOME" "CATALINA_PID=$PREFIX/tomcat.pid"`；`ExecStart=$PREFIX/tomcat/bin/catalina.sh run`；`ExecStop=$PREFIX/tomcat/bin/catalina.sh stop`。端口 8080（`server.xml` 默认，前端可改 `extra_config.http_port` 后用 sed 替换）。

### 6.6 jdk（runtime，解压 + 软链）
```bash
set -e
PREFIX="<prefix>"; RES="<res>"
mkdir -p "$PREFIX"
tar -zxf "$RES" -C "$PREFIX"
D=$(find "$PREFIX" -maxdepth 1 -mindepth 1 -type d | head -1)
ln -sfn "$D" "$PREFIX/home"
ln -sfn "$PREFIX/home/bin/java" "$PREFIX/bin/java"
ln -sfn "$PREFIX/home/bin/javac" "$PREFIX/bin/javac"
# extra.link_global=true 时：ln -sfn $PREFIX/bin/java /usr/local/bin/java ...
```
探测：`<prefix>/bin/java -version`。

### 6.7 nodejs（runtime，解压 + 软链）
```bash
set -e
PREFIX="<prefix>"; RES="<res>"
mkdir -p "$PREFIX"
tar -xf "$RES" -C "$PREFIX"
D=$(find "$PREFIX" -maxdepth 1 -mindepth 1 -type d | head -1)
ln -sfn "$D" "$PREFIX/home"
ln -sfn "$PREFIX/home/bin/node" "$PREFIX/bin/node"
ln -sfn "$PREFIX/home/bin/npm"  "$PREFIX/bin/npm"
ln -sfn "$PREFIX/home/bin/npx"  "$PREFIX/bin/npx"
```
探测：`<prefix>/bin/node -v`。

### 6.8 python（runtime，编译 + 软链）
```bash
set -e
PREFIX="<prefix>"; BUILD="$PREFIX/_build"; RES="<res>"
command -v gcc >/dev/null 2>&1 || (yum install -y gcc make zlib-devel bzip2-devel openssl-devel readline-devel sqlite-devel || true)
# 若资源内含 packages/*.rpm，则：rpm -Uvh --force --nodeps "$PREFIX/_deps"/packages/*.rpm
mkdir -p "$BUILD" && cd "$BUILD"
tar -zxf "$RES"; cd Python-3.10.2
./configure --prefix="$PREFIX" --enable-optimizations
make -j"$(nproc)" && make install
ln -sfn "$PREFIX/bin/python3" "$PREFIX/bin/python"
```
探测：`<prefix>/bin/python3 --version`。

### 6.9 通用 systemd 单元模板（service 型）
```
[Unit]
Description=Service Panel Middleware <type> (<name>)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=root
WorkingDirectory=<prefix>
Environment=<ENV 行，按类型>
ExecStart=<按 §5/§6 的 ExecStart>
ExecStop=<按类型，可选>
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```
> 生成后 `write_file(unit_file_path, unit)` → `systemctl daemon-reload` → `systemctl enable --now <unit>`。

---

## 7. 资源上传与派发

### 7.1 上传 / 查询端点
- `POST /api/middleware/resources`（multipart：`type`、`version`、`file`）→ 落盘 `<resource_root>/<type>/<version>/<filename>`，返回 `MiddlewareResourceInfo`。
- `GET /api/middleware/resources?type=&version=` → 列出已上传资源（filename / size / uploaded_at）。

### 7.2 存储路径
- `resource_root` 默认 `backend/resources`（由 `main.py` 经 env `SP_RESOURCE_ROOT` 可配）。
- 单资源路径：`<resource_root>/<type>/<version>/<filename>`（同名覆盖）。
- 建议 `.gitignore` 追加 `backend/resources/`。

### 7.3 部署时派发
- **本机（server_id=None）**：安装脚本直接引用本地 `resource_path`（与目标机同源）。
- **远程（server_id 有值）**：`executor.put_file(remote_tmp, local_resource_path)` 把资源传到目标机临时目录（如 `/tmp/sp-mw-<type>-<name>/<filename>`），安装脚本引用该临时路径；安装后清理临时目录。
- **缺省处理**：部署前用 `ResourceStore.resolve_path(type, version)` 检查；缺失则返回清晰错误：「请先在部署页上传 <type> <version> 的安装包」（HTTP 400）。`/preflight?type=&version=` 亦会返回 `resource_available`。

---

## 8. 生命周期（service 型 / runtime 型）

### 8.1 service 型（nginx/redis/mongo/minio/tomcat）
| 操作 | 命令 |
|------|------|
| start | `systemctl start sp-mw-<type>-<name>` |
| stop | `systemctl stop sp-mw-<type>-<name>` |
| restart | `systemctl restart sp-mw-<type>-<name>` |
| status | `systemctl is-active sp-mw-<type>-<name>` → `active`→running / `inactive`→stopped / 其他→error |
| logs | `journalctl -u sp-mw-<type>-<name> -n <tail> --no-pager` |
| remove | `systemctl disable --now <unit> 2>/dev/null; rm -f <unit_file_path>; systemctl daemon-reload; rm -rf <install_prefix>` → 删 DB 行 |

### 8.2 runtime 型（jdk/nodejs/python）
| 操作 | 行为 |
|------|------|
| start/stop/restart | 返回「不适用」（HTTP 200 + message「runtime 型无守护进程，无需启停」） |
| status | `exec_sync("<prefix>/bin/<bin> --version")` 成功→running / 失败→error（探测出实际版本写入 extra 或返回） |
| logs | 返回「不适用」（runtime 无 journalctl 单元） |
| remove | `rm -rf <install_prefix>`（+ 若 `link_global` 创建的全局软链一并删除）→ 删 DB 行 |

### 8.3 preflight 改写（`GET /api/middleware/preflight`）
- 不再检测 docker。改检测目标机 `systemctl --version` 是否可用（`exit_code==0` → `systemd_available`）。
- 可选 `type`/`version`：同时检查资源是否已上传（`resource_available`）。
- HTTP 始终 200，信封 `{code:0, data:{systemd_available, resource_available, message}}`。

---

## 9. API 清单（修订，前缀 `/api/middleware`）

| 方法 | 路径 | 说明 | 请求 | 响应 data |
|------|------|------|------|-----------|
| POST | `/resources` | 上传安装包（multipart: type/version/file） | FormData | `MiddlewareResourceInfo` |
| GET | `/resources?type=&version=` | 查询已上传资源 | — | `MiddlewareResourceInfo[]` |
| POST | `/deploy` | 原生部署（派发资源 + 安装 + enable） | `MiddlewareCreate` | `MiddlewareResponse` |
| GET | `/` | 列表（`?server_id=` 可选） | — | `MiddlewareResponse[]` |
| GET | `/{id}` | 详情 | — | `MiddlewareResponse` |
| POST | `/{id}/start` | 启动（service 型） | — | `MiddlewareResponse` |
| POST | `/{id}/stop` | 停止（service 型） | — | `MiddlewareResponse` |
| POST | `/{id}/restart` | 重启（service 型） | — | `MiddlewareResponse` |
| GET | `/{id}/status` | 刷新状态（runtime 型走版本探测） | — | `MiddlewareResponse` |
| GET | `/{id}/logs?tail=200` | 日志（service 型 journalctl） | — | `{logs: string}` |
| DELETE | `/{id}` | 卸载（disable + 删单元 + 删前缀 + 删库行） | — | `{code:0}` |
| GET | `/types` | 8 类 + 默认版本/端口/分类 | — | `MiddlewareTypeMeta[]` |
| GET | `/preflight` | 查 systemd 可用性 + 资源可用性 | `?server_id=&type=&version=` | `MiddlewarePreflightResponse` |

> 全部端点经 `/api/middleware` 前缀异常处理器包裹为 `{code, data, message}`；领域错误 `MiddlewareError` → HTTPException → 信封。

---

## 10. 程序调用流程（时序图，Mermaid，另见 `docs/sequence-diagram.mermaid`）

### 10.1 资源上传 + 部署派发（本机 / 远程）

```mermaid
sequenceDiagram
    actor U as 用户
    participant P as Middlewares.jsx
    participant R as middleware_router
    participant S as MiddlewareService
    participant RS as ResourceStore
    participant DB as Database
    participant E as Executor
    participant H as 目标主机

    U->>P: 选类型+版本，上传安装包
    P->>R: POST /resources (multipart)
    R->>S: upload_resource(type, version, file)
    S->>RS: save(type, version, file)
    RS->>RS: 落盘 <root>/<type>/<version>/<filename>
    RS-->>S: MiddlewareResourceInfo
    S-->>R: 信封返回

    U->>P: 填写部署参数，点击「部署」
    P->>R: POST /deploy (MiddlewareCreate)
    R->>S: deploy(db, payload)
    S->>DB: 写 MiddlewareInstance(status=deploying)
    S->>RS: resolve_path(type, version)
    RS-->>S: 本机 resource_path
    S->>S: build_install_script(type, params, resource_path)
    S->>S: generate_systemd_unit(type, params, prefix)
    S->>E: get_executor(server_id, db)
    alt 远程(server_id 有值)
        S->>E: put_file(remote_tmp, local_resource_path)
        E->>H: SFTP 传 tarball
    end
    S->>E: write_file(install_script_path, script)
    S->>E: exec_sync("bash <script>", timeout=600)
    E->>H: 原生安装（解压/编译）
    S->>E: write_file(unit_file_path, unit) + systemctl daemon-reload + enable --now
    S->>E: systemctl is-active <unit>
    E-->>S: active/inactive
    S->>DB: 更新 status / systemd_unit
    S-->>R: MiddlewareResponse(running/error)
    R-->>P: 信封返回
```

### 10.2 生命周期（启停 / 状态 / 日志 / 删除）

```mermaid
sequenceDiagram
    participant P as Middlewares.jsx
    participant R as middleware_router
    participant S as MiddlewareService
    participant DB as Database
    participant E as Executor
    participant H as 目标主机

    P->>R: POST /{id}/start|stop|restart
    R->>S: start/stop/restart(db, id)
    S->>DB: 取 instance(systemd_unit, server_id)
    S->>E: get_executor(server_id, db)
    S->>E: exec_sync("systemctl <verb> <unit>")
    E->>H: systemctl
    S->>DB: 更新 status
    S-->>R: MiddlewareResponse

    P->>R: GET /{id}/status
    R->>S: refresh_status(db, id)
    S->>E: exec_sync("systemctl is-active <unit>")  %% runtime 型: <prefix>/bin/<bin> --version
    E->>H: 探测
    S->>DB: 更新 status
    S-->>R: MiddlewareResponse

    P->>R: GET /{id}/logs?tail=200
    R->>S: get_logs(db, id, 200)
    S->>E: exec_sync("journalctl -u <unit> -n 200 --no-pager")
    S-->>R: {logs: ...}

    P->>R: DELETE /{id}
    R->>S: remove(db, id)
    S->>E: systemctl disable --now <unit>; rm unit; daemon-reload; rm -rf prefix
    S->>DB: 删 instance 行
    S-->>R: {code:0}
```

---

## 11. 任务列表（有序，≤5 个，含依赖与验收）

> 按层次分组，避免单文件拆任务；T1 为基础设施，T2/T3 并行依赖 T1，T4 依赖 T1/T3，T5 依赖 T4。

### T1 — 基础设施与数据层（executor 增量 + 资源配置 + 模型/枚举扩展）
- **文件**：`backend/utils/executor.py`（新增 `put_file`）、`backend/schemas.py`（8 类枚举 + category + 资源 schema + 全部 `ConfigDict` 清理）、`backend/models.py`（`MiddlewareInstance` 扩 8 类 + `systemd_unit` + 兼容 `container_id`）、`backend/main.py`（`RESOURCE_ROOT` 配置 + middleware 前缀异常处理器骨架）、`backend/constants/middleware_meta.py`（新建，8 类默认版本/端口/分类）
- **依赖**：无
- **验收**：`put_file` 在 Local/Remote 均实现；`MiddlewareType` 含 8 值；`MiddlewareInstance` 可建表且 `to_dict` 含 `systemd_unit`；Pydantic v2 弃用告警消除；`RESOURCE_ROOT` 可由 env 覆盖。

### T2 — 资源上传与查询（resources 端点 + 资源存储）
- **文件**：`backend/services/middleware_resources.py`（新建：落盘 / 查询 / 路径解析 / 缺省判定）、`backend/routes/middleware.py`（新增 `POST /resources`、`GET /resources`）、`backend/main.py`（挂载 `RESOURCE_ROOT` 到 ResourceStore；`.gitignore` 追加 `backend/resources/`）
- **依赖**：T1
- **验收**：上传后资源落 `<root>/<type>/<version>/<filename>`；`resolve_path` 缺失返回 None；`GET /resources` 正确列出；同名覆盖。

### T3 — 原生部署服务（安装模板 + systemd 生命周期 + 资源派发）
- **文件**：`backend/services/middleware_templates.py`（新建，8 类安装 + systemd unit 模板）、`backend/services/middleware_service.py`（整体重写：删除 docker；`build_install_script`/`generate_systemd_unit`/`deploy` 派发资源 + 原生安装 + enable；`start/stop/restart/refresh_status/get_logs/remove`；runtime 版本探测；tomcat 解析 JDK 依赖；`upload_resource`/`list_resources` 委托 ResourceStore）
- **依赖**：T1、T2
- **验收**：`build_install_script` 对 8 类均产出可执行 bash；`deploy` 本机直装 + 远程 `put_file` 派发；service 型生成并 enable 单元；runtime 型 `status` 走版本探测；tomcat 正确取 `JAVA_HOME`。

### T4 — 路由与 API 清单（修订端点 + 统一信封 + preflight + 验证脚本）
- **文件**：`backend/routes/middleware.py`（整体重写 11 端点 + 统一信封 + `/preflight` 查 systemd+资源）、`backend/main.py`（注册 router + `/api/middleware` 前缀异常处理器）、`backend/scripts/verify_middleware_deploy.py`（重写为本地生成安装脚本并打印校验，去 docker）
- **依赖**：T1、T3
- **验收**：§9 全部 11 端点可用；preflight 不再依赖 docker；`verify_middleware_deploy.py` 本地生成 8 类安装脚本并校验（断言含 ExecStart/前缀），返回 0。

### T5 — 前端 Middlewares 页（8 类 + 上传 UI + runtime 隐藏启停）
- **文件**：`web-ui/src/pages/Middlewares.jsx`（扩 8 类、接入上传、runtime 隐藏启停/重启、preflight 查 systemd）、`web-ui/src/components/middleware/ResourceUploader.jsx`（新建上传组件）、`web-ui/src/constants/middlewareTypes.js`（新建 8 类元数据 + 分类 + 默认版本/端口）
- **依赖**：T4
- **验收**：页面可上传安装包、部署 8 类；service 型显示启停/重启/日志，runtime 型仅显示状态（版本探测）；preflight 提示 systemd 可用性；套用既有 Slate+Teal tokens。

### 任务依赖图（Mermaid）

```mermaid
graph TD
    T1[T1 基础设施与数据层] --> T2[T2 资源上传与查询]
    T1 --> T3[T3 原生部署服务]
    T2 --> T3
    T1 --> T4[T4 路由与 API 清单]
    T3 --> T4
    T4 --> T5[T5 前端 Middlewares 页]
```

---

## 12. executor `put_file` 增量说明

在 `backend/utils/executor.py` 仅**新增**一个方法，不动既有逻辑（`upload_file` 保留）：

```python
# Executor 基类声明
def put_file(self, remote_path: str, local_path: str) -> bool:
    """将本机(local_path)资源推送到目标机(remote_path)。为资源派发做的最小扩展。"""
    raise NotImplementedError

# LocalExecutor：shutil.copy
def put_file(self, remote_path, local_path):
    try:
        import shutil
        os.makedirs(os.path.dirname(remote_path), exist_ok=True)
        shutil.copy2(local_path, remote_path)
        return True
    except Exception:
        return False

# RemoteExecutor：paramiko SFTP
def put_file(self, remote_path, local_path):
    try:
        sftp = self._get_sftp()
        dirname = os.path.dirname(remote_path).replace("\\", "/")
        if dirname:
            self.exec_sync(f"mkdir -p {shlex.quote(dirname)}", 10, use_sudo=False)
        sftp.put(local_path, remote_path)
        return True
    except Exception as e:
        logger.error(f"SFTP 上传失败: {e}")
        return False
```
> 参数顺序与既有 `upload_file(local, remote)` 相反，按团队约定使用 `put_file(remote_path, local_path)`。

---

## 13. Pydantic v2 清理说明

`schemas.py` 中所有 Response 模型将 `class Config: from_attributes = True` 改为 `model_config = ConfigDict(from_attributes=True)`，消除 pytest 的 Pydantic v2 弃用告警。涉及：`ServiceResponse`、`DeploymentResponse`、`ServiceLogResponse`、`SystemSettingResponse`、`MiddlewareResponse`（及新增的 `MiddlewareResourceInfo`）。`MiddlewareTypeMeta` / `MiddlewarePreflightResponse` 等无需 `from_attributes` 的保持简单声明。

---

## 14. 删除 docker 残留

- `middleware_service.py`：删除 `_detect_compose`、`_check_docker`、`build_compose_yaml`、`pull_image`、所有 `docker`/`compose` 引用与轮询逻辑。
- `routes/middleware.py`：删除 docker 相关 preflight 字段（`docker_available`/`compose_bin`）。
- `verify_middleware_deploy.py`：删除 `--live`（docker up/down）分支，改为本地生成安装脚本校验。
- 前端 `Middlewares.jsx`：删除 `dockerStatus` 预检的 docker 语义，改为 systemd 可用性提示。

---

## 15. 共享知识（跨文件约定）

1. **安装前缀**：所有类型统一 `<install_prefix> = /opt/service-panel/middleware/<type>-<name>`；`data_dir` 默认 `<install_prefix>/data`。本机与远程同约定。
2. **systemd 单元**：service 型单元名 `sp-mw-<type>-<name>.service`，文件 `/etc/systemd/system/sp-mw-<type>-<name>.service`；runtime 型无单元。
3. **资源根目录**：`RESOURCE_ROOT`（默认 `backend/resources`，env `SP_RESOURCE_ROOT` 可配）；单资源 `<root>/<type>/<version>/<filename>`；`.gitignore` 追加 `backend/resources/`。
4. **统一信封**：`{code,data,message}`，`/api/middleware` 前缀异常处理器包裹；领域错误 `MiddlewareError(status_code)` → HTTPException → 信封。
5. **类型分类**：`service` = nginx/redis/mongo/minio/tomcat；`runtime` = jdk/nodejs/python。`category` 由 `type` 推导，冗余存库便于过滤；runtime 型 UI 不显示启停/重启，status 走版本探测。
6. **executor 资源派发**：远程部署先 `put_file(remote_tmp, local_resource)`；本机直用本地 `resource_path`。
7. **runtime 全局软链**：默认仅 `<prefix>/bin` 下软链；`extra_config.link_global=true` 才创建 `/usr/local/bin` 软链。
8. **tomcat JDK 依赖**：部署 tomcat 时优先取已存在 jdk 实例的 `install_prefix/home` 作 `JAVA_HOME`；否则用 `extra_config.jdk_home`；两者皆无则报错提示先部署 jdk。
9. **端口约定**：nginx 80 / redis 6379 / mongo 27017 / minio 9000(+console 9001) / tomcat 8080；runtime 型无端口。minio console 端口存 `console_port`。
10. **默认鉴权**：redis `requirepass 123456`；minio `minioadmin/minioadmin`；mongo 默认不开启 auth（可选 `extra_config.mongo_username/password` 开启）；与脚本家园行为一致。

---

## 16. 待明确事项（仅架构层）

1. **`middleware_instances` 表迁移策略**：模块由 docker 预发布态转向原生，字段改名（`container_id`→`systemd_unit`）+ 新增列。建议 `database.py` 的 `migrate_db` 中对该表 drop+create（无生产数据）；若已有数据需保留，则改为 `ALTER TABLE` 补列。需主理人确认是否直接重建。
2. **编译型构建依赖来源（离线语义）**：nginx/redis/python 的 gcc/make/devel 依赖在纯离线目标机如何保证？当前设计为「脚本 best-effort `yum install`，失败不阻断，假定依赖已就绪或随资源打包」。是否要求 python 的资源必须附带 `packages/*.rpm` 一并上传？建议约定：编译型资源包可附带 `deps/` 目录，安装脚本自动 `rpm -Uvh`。待确认打包规范。
3. **mongo 资源文件名约定**：脚本家园硬编码 `mongodb-linux-x86_64-rhel70-5.0.8.tgz`，但实际 rhel70/ubuntu/debian 包不同。设计按「用户上传官方 tgz，安装脚本按 `mongodb-linux-x86_64-*` 通配提取目录」处理，避免硬编码发行版。是否需要在前端上传时标注发行版/架构？建议本轮先通配，后续增强。
4. **runtime 型「状态」语义**：runtime 无 running/stopped 概念，本轮将探测成功映射为 `running`、失败为 `error`，UI 展示为「已安装/未检测到」。是否引入独立状态 `installed`？建议保持 `running/error` 以复用现有 StatusBadge，待前端确认。
5. **tomcat 多版本默认**：脚本家园有 8.5.81 / 9.0.65 / 10.0.23，本轮默认 `10.0.23`；前端上传时版本即 tarball 名中的版本，安装脚本按 `apache-tomcat-*` 通配，无需硬编码。是否需要在 `/types` 列出可选项？建议前端下拉列出三版本。
6. **minio 二进制上传**：minio 单文件二进制无版本目录结构，`version` 由用户填写（默认 `RELEASE.2022-02-05`），资源文件名即 `minio`。安装脚本按文件名 `install` 到 `<prefix>/bin/minio`，不依赖版本目录。
```

---

> 本设计覆盖并替代 `docs/architecture-service-panel.md` 中「中间件 docker 部署」相关全部内容；前端 UI 规范（Slate+Teal）仍遵循 `D:\01【working】\000-【自动化运维工具】\UI_DESIGN_SPEC(1).md`，本次仅扩展 Middlewares 页能力。
