from pydantic import BaseModel, Field, ConfigDict
from enum import Enum
from typing import List, Optional, Dict, Any, Union
from datetime import datetime

# ===========================================================================
# 部署目标主机（直接填写连接信息，无需预登记服务器）
# ===========================================================================


class DeployTarget(BaseModel):
    """单台目标主机连接信息（直接填写，无需预登记服务器）。

    - host：目标主机 IP / 域名；填 本机 / 127.0.0.1 / localhost 视作服务端本机
    - ssh_port：SSH 端口（默认 22）
    - username / password：SSH 账号密码（auth_type=password）
    - auth_type：password | key
    - private_key：auth_type=key 时的私钥文本
    - deploy_path：部署根目录（可选，默认 /opt/service-panel/middleware）
    - data_dir：数据目录（可选，默认 <install_prefix>/data）
    """

    host: str = Field(..., description="目标主机 IP / 域名；本机/127.0.0.1/localhost 视作服务端本机")
    ssh_port: int = Field(22, description="SSH 端口")
    username: str = Field(..., description="SSH 账号")
    auth_type: str = Field("password", description="password | key")
    password: Optional[str] = Field(None, description="SSH 密码（auth_type=password 时必填）")
    private_key: Optional[str] = Field(None, description="SSH 私钥（auth_type=key 时）")
    deploy_path: Optional[str] = Field(None, description="部署根目录，默认 /opt/service-panel/middleware")
    data_dir: Optional[str] = Field(None, description="数据目录，默认 <install_prefix>/data")
    # ---- 本轮新增（P1-2 / P1-4 / P1-1）----
    package_path: Optional[str] = Field(
        None, description="目标机已存在的安装包绝对路径（优先于平台已上传资源；不填则用已上传资源）"
    )
    dependency_package_path: Optional[str] = Field(
        None, description="依赖包路径（条件字段，如 python 的 rpm 依赖目录）；仅部分中间件使用"
    )
    software_path: Optional[str] = Field(
        None, description="软件安装路径别名（同 deploy_path 语义；默认 /opt/service-panel/middleware/<type>-<name>，多实例隔离）"
    )
    systemd_enabled: bool = Field(True, description="部署后是否 systemctl enable（开机自启），默认 true")
    auto_start: bool = Field(True, description="部署后是否立即启动（systemctl start / nohup），默认 true")


# ===========================================================================
# 服务 / 部署 / 系统设置（Pydantic v2：统一 ConfigDict，消除弃用告警）
# ===========================================================================


class ServiceBase(BaseModel):
    name: str
    language: str
    deploy_path: str
    start_command: str
    env_vars: Optional[Dict[str, str]] = {}
    ports: Optional[List[int]] = []
    upgrade_command: Optional[str] = None
    db_config: Optional[Dict[str, Any]] = None


class ServiceCreate(ServiceBase):
    # 远程部署目标（直接填写连接信息，取代预登记 server_id）
    target: Optional[DeployTarget] = Field(None, description="远程部署目标主机；为空则本机")


class ServiceResponse(ServiceBase):
    id: int
    current_version: str
    pid: Optional[int]
    status: str
    source: Optional[str] = "panel"
    systemd_unit: Optional[str] = None
    manage_unit_file: Optional[int] = 1
    install_mode: Optional[str] = "source"
    server_id: Optional[int] = None
    host: Optional[str] = None
    ssh_port: Optional[int] = None
    username: Optional[str] = None
    auth_type: Optional[str] = None
    created_at: datetime
    updated_at: Optional[datetime]

    model_config = ConfigDict(from_attributes=True)


class ServiceImportPath(BaseModel):
    """从已部署目录接管服务"""
    name: str = Field(..., description="面板内服务名，建议与 systemd 单元名一致")
    deploy_path: str = Field(..., description="Linux 上已部署项目的绝对路径")
    start_command: Optional[str] = Field(None, description="启动命令，不填则自动推断")
    language: Optional[str] = Field(None, description="语言类型，不填则自动检测")
    systemd_unit: Optional[str] = Field(None, description="已有 systemd 单元名（不含 .service），不填则用 name")
    ports: Optional[List[int]] = []
    env_vars: Optional[Dict[str, str]] = {}
    version: Optional[str] = "imported"
    create_unit_if_missing: bool = True
    start_now: bool = False
    server_id: Optional[int] = Field(None, description="（兼容）远程服务器 ID，为空则本机")
    target: Optional[DeployTarget] = Field(None, description="远程部署目标主机；为空则本机")


class ServiceImportSystemd(BaseModel):
    """从已有 systemd 单元接管"""
    unit_name: str = Field(..., description="systemd 单元名，可带或不带 .service")
    name: Optional[str] = Field(None, description="面板显示名，默认取单元名")
    deploy_path: Optional[str] = None
    start_command: Optional[str] = None
    language: Optional[str] = None
    ports: Optional[List[int]] = []
    version: Optional[str] = "imported"
    server_id: Optional[int] = Field(None, description="（兼容）远程服务器 ID，为空则本机")
    target: Optional[DeployTarget] = Field(None, description="远程部署目标主机；为空则本机")


class ServiceImportManual(BaseModel):
    """手动接管：用户直接填写进程名 / 命令 / 端口，强制纳管，不依赖自动识别。

    适用于扫描未命中、或目标机无 systemd / 无脚本的场景，用户凭经验把进程纳入面板管理。
    """
    name: str = Field(..., description="面板内服务名，必填")
    command: Optional[str] = Field(None, description="启动命令（可选）；不填则仅登记、不自动拉起")
    deploy_path: Optional[str] = Field(None, description="部署目录（可选），默认 /opt/services/<name>")
    port: Optional[int] = Field(None, description="监听端口（可选），用于状态探测与展示")
    language: Optional[str] = Field("未知", description="语言类型，默认 未知")
    server_id: Optional[int] = Field(None, description="（兼容）远程服务器 ID，为空则本机")
    target: Optional[DeployTarget] = Field(None, description="远程部署目标主机；为空则本机")


class DeploymentBase(BaseModel):
    service_id: int
    version: str
    package_path: str
    status: str
    rollback_from: Optional[str] = None


class DeploymentResponse(DeploymentBase):
    id: int
    deployed_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ServiceLogResponse(BaseModel):
    id: int
    service_id: int
    action: str
    reason: Optional[str]
    timestamp: datetime

    model_config = ConfigDict(from_attributes=True)


class SystemSettingUpdate(BaseModel):
    key: str
    value: Any


class SystemSettingResponse(BaseModel):
    key: str
    value: Any
    updated_at: Optional[datetime]

    model_config = ConfigDict(from_attributes=True)


# ===========================================================================
# AI / LLM 设置（T01 / T05）
# ===========================================================================


class LLMSettingsReq(BaseModel):
    """保存 AI / LLM 配置。

    远程 API Key 建议加密落库；前端传空字符串表示不覆盖已有 key。
    """

    ai_enabled: bool = False
    ai_mode: str = Field("remote", description="remote | local")
    local_endpoint: str = "http://localhost:11434/v1"
    local_model: str = "qwen2.5:7b"
    local_key: str = "ollama"
    local_timeout: int = 120
    remote_endpoint: str = "https://api.openai.com/v1"
    remote_key: str = ""
    remote_model: str = "gpt-4o-mini"
    fallback: str = "none"


class LLMSettingsResponse(BaseModel):
    """读取 AI / LLM 配置（远程 key 已脱敏，仅回报是否已设置）。"""

    ai_enabled: bool = False
    ai_mode: str = "remote"
    local_endpoint: str = "http://localhost:11434/v1"
    local_model: str = "qwen2.5:7b"
    local_timeout: int = 120
    remote_endpoint: str = "https://api.openai.com/v1"
    remote_model: str = "gpt-4o-mini"
    fallback: str = "none"
    remote_key_set: bool = False


# ===========================================================================
# 备份设置（T04：新增 backup_entries 文件/目录清单）
# ===========================================================================


class BackupEntry(BaseModel):
    """单条待备份路径（可文件或目录）。"""

    path: str = Field(..., description="待备份的本地文件或目录绝对路径")


class BackupEntriesReq(BaseModel):
    backup_entries: List[str] = Field(
        default_factory=list,
        description="待备份的文件/目录绝对路径清单；为空表示备份全部默认项",
    )


# ===========================================================================
# 中间件原生部署模块（host-native，无 docker）
# ===========================================================================


class MiddlewareType(str, Enum):
    """受支持的中间件类型（宿主机原生部署）。

    设为 str 枚举，使非法 type 在边界层即被 Pydantic 拒绝为 422，
    而非下沉到 service 层再以 400 返回。
    """

    NGINX = "nginx"
    REDIS = "redis"
    MONGO = "mongo"
    MINIO = "minio"
    TOMCAT = "tomcat"
    JDK = "jdk"
    NODEJS = "nodejs"
    PYTHON = "python"


class MiddlewareCreate(BaseModel):
    """部署请求体（兼容两种入口模型，统一 /api/middleware/deploy）。

    1) 批量多主机：targets 非空 → 逐台部署，各生成一条实例（取代原 server_id 预登记模型）
    2) 单机兼容：targets 为空 → 回落到 server_id 旧模型
       - server_id=None 表示本机（LocalExecutor）
       - server_id=<id> 表示预登记服务器（不存在则 404）

    - type：8 类之一（枚举边界校验，非法值仍 422）—— 测试强依赖
    - name：实例基础名（必填）—— 测试强依赖
    - version / port / data_dir / extra_config：可选
    - targets / server_id 二选一，targets 优先
    """

    type: MiddlewareType
    name: str
    version: Optional[str] = None
    port: Optional[int] = None
    data_dir: Optional[str] = None
    extra_config: Optional[Dict[str, Any]] = None
    targets: Optional[List[DeployTarget]] = Field(
        None, description="目标主机列表（多机批量部署）；为空时回落到 server_id 单机模型"
    )
    server_id: Optional[int] = Field(
        None, description="（兼容旧模型）单机部署服务器 ID；为空表示本机，与 targets 二选一"
    )


class MiddlewareUpdate(BaseModel):
    version: Optional[str] = None
    port: Optional[int] = None
    data_dir: Optional[str] = None
    extra_config: Optional[Dict[str, Any]] = None


class MiddlewareResponse(BaseModel):
    """原生部署实例响应。"""

    id: int
    server_id: Optional[int] = None
    type: str
    name: str
    version: str
    category: str
    port: Optional[int] = None
    console_port: Optional[int] = None
    data_dir: str
    install_prefix: Optional[str] = None
    unit_file_path: Optional[str] = None
    resource_path: Optional[str] = None
    status: str
    extra_config: Optional[Dict[str, Any]] = None
    pid: Optional[int] = None
    uptime: Optional[str] = None
    memory_bytes: Optional[int] = None
    cpu_percent: Optional[float] = None
    enabled: Optional[bool] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class MiddlewareResourceUpload(BaseModel):
    """安装包上传回执（仅回显元信息；实际文件由 multipart 的 file 字段提供）。"""

    type: str
    version: str
    filename: str
    size: int = 0


class MiddlewareResourceInfo(BaseModel):
    """已上传资源信息。"""

    type: str
    version: str
    filename: str
    size: int
    uploaded_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class MiddlewareTypeMeta(BaseModel):
    """GET /types 返回的单类型元数据。"""

    type: str
    label: str
    category: str
    version: str
    port: Optional[int] = None
    console_port: Optional[int] = None
    tomcat_versions: Optional[List[str]] = None


class PreflightCheck(BaseModel):
    """单项预检结果。"""

    name: str
    ok: Optional[bool] = None  # True 通过 / False 未通过 / None 无法检测
    message: str = ""


class MiddlewarePreflightResponse(BaseModel):
    """GET /api/middleware/preflight 响应 data 字段（best-effort 预检，不阻断部署）。"""

    systemd_available: bool = False
    resource_available: bool = False
    resource_path: Optional[str] = None
    software_path_default: Optional[str] = None
    data_dir_default: Optional[str] = None
    checks: List[PreflightCheck] = []
    message: str = ""
