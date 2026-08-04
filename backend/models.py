from sqlalchemy import Column, Integer, String, JSON, DateTime, Float, Text, Boolean
from sqlalchemy.sql import func
from .database import Base
from .utils.encrypted_columns import EncryptedString, EncryptedText

class Service(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True)
    language = Column(String)
    deploy_path = Column(String)
    start_command = Column(String)
    env_vars = Column(JSON, default=dict)
    ports = Column(JSON, default=list)
    current_version = Column(String, default="none")
    pid = Column(Integer, nullable=True)
    status = Column(String, default="stopped") # running, stopped, error
    # panel: 面板部署; import_path: 目录接管; import_systemd: 现有 systemd 单元接管
    source = Column(String, default="panel")
    install_mode = Column(String, default="source") # source or docker
    # systemd 单元名（不含 .service 后缀）；空则使用 name
    systemd_unit = Column(String, nullable=True)
    # 是否允许面板改写/创建 unit 文件；接管已有 unit 时应为 False
    manage_unit_file = Column(Integer, default=1)  # SQLite 用 0/1 布尔
    upgrade_command = Column(String, nullable=True)
    db_config = Column(JSON, nullable=True)
    server_id = Column(Integer, nullable=True)
    # 目标主机连接信息（直接填写；密码加密存储）
    host = Column(String, nullable=True)
    ssh_port = Column(Integer, nullable=True, default=22)
    username = Column(String, nullable=True)
    auth_type = Column(String, nullable=True, default="password")
    password = Column(EncryptedString, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

class ServiceLog(Base):
    __tablename__ = "service_logs"

    id = Column(Integer, primary_key=True, index=True)
    service_id = Column(Integer, index=True)
    action = Column(String) # start, stop, restart, error, upgrade
    reason = Column(String, nullable=True)
    timestamp = Column(DateTime(timezone=True), server_default=func.now())

class Deployment(Base):
    __tablename__ = "deployments"

    id = Column(Integer, primary_key=True, index=True)
    service_id = Column(Integer, index=True)
    version = Column(String)
    package_path = Column(String)
    status = Column(String) # success, failed
    rollback_from = Column(String, nullable=True)
    deployed_at = Column(DateTime(timezone=True), server_default=func.now())

class PortHistory(Base):
    __tablename__ = "port_history"

    id = Column(Integer, primary_key=True, index=True)
    port = Column(Integer, index=True)
    action = Column(String)
    process_name = Column(String)
    timestamp = Column(DateTime(timezone=True), server_default=func.now())

class SystemSetting(Base):
    __tablename__ = "system_settings"

    key = Column(String, primary_key=True, index=True)
    value = Column(JSON)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # AI / LLM 设置 key 约定（自由键值，无独立表）：
    #   ai_enabled      总开关 (bool)
    #   ai_mode         "remote" | "local"
    #   local_endpoint  本地模型 base_url（默认 http://localhost:11434/v1）
    #   local_model     本地模型名（默认 qwen2.5:7b）
    #   local_key       本地模型 api_key（默认 ollama 或空）
    #   local_timeout   本地模型超时秒（默认 120）
    #   remote_endpoint 远程模型 base_url
    #   remote_key      远程模型 api_key（加密存储）
    #   remote_model    远程模型名
    #   fallback        主模式失败回退: none | local | remote
    # 详见 backend/utils/llm_client.py:LLMConfig

class CustomScript(Base):
    __tablename__ = "custom_scripts"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True)
    content = Column(String)
    parsed_params = Column(JSON, default=list)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

class AITroubleshootingSession(Base):
    __tablename__ = "ai_troubleshooting_sessions"

    id = Column(Integer, primary_key=True, index=True)
    service_id = Column(Integer, index=True)
    status = Column(String, default="active") # active, resolved, unresolved
    messages = Column(JSON, default=list) # stores chat context
    summary = Column(String, nullable=True) # generated when resolved
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

class PatrolSchedule(Base):
    __tablename__ = "patrol_schedules"

    id = Column(Integer, primary_key=True, index=True)
    service_id = Column(Integer, index=True)
    enabled = Column(Integer, default=1)
    auto_fix = Column(Integer, default=0)
    interval_hours = Column(Integer, default=168)
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    next_run_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

class ServicePatrol(Base):
    __tablename__ = "service_patrols"

    id = Column(Integer, primary_key=True, index=True)
    service_id = Column(Integer, index=True)
    status = Column(String, default="healthy")
    health_score = Column(Float, default=100.0)
    findings = Column(Text, nullable=True)
    ai_analysis = Column(Text, nullable=True)
    recommendations = Column(Text, nullable=True)
    auto_fix_result = Column(Text, nullable=True)
    auto_fix_status = Column(String, default="none")
    log_snapshot = Column(Text, nullable=True)
    triggered_by = Column(String, default="schedule")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class RemoteServer(Base):
    __tablename__ = "remote_servers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True)
    host = Column(String)
    port = Column(Integer, default=22)
    username = Column(String)
    auth_type = Column(String, default="password")
    password = Column(EncryptedString, nullable=True)
    private_key = Column(EncryptedText, nullable=True)
    status = Column(String, default="offline")
    os_info = Column(String, nullable=True)
    tags = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class ServerPatrol(Base):
    __tablename__ = "server_patrols"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, default=0)
    server_name = Column(String, default="本机")
    status = Column(String, default="healthy")
    health_score = Column(Float, default=100.0)
    findings = Column(Text, nullable=True)
    ai_analysis = Column(Text, nullable=True)
    auto_fixed = Column(Text, nullable=True)
    pending_approval = Column(Text, nullable=True)
    dangerous_items = Column(Text, nullable=True)
    triggered_by = Column(String, default="manual")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ServerPatrolSchedule(Base):
    __tablename__ = "server_patrol_schedules"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, default=0)
    enabled = Column(Integer, default=1)
    auto_fix = Column(Integer, default=0)
    interval_hours = Column(Integer, default=168)
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    next_run_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    last_login = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class IPBan(Base):
    __tablename__ = "ip_bans"

    id = Column(Integer, primary_key=True, index=True)
    ip = Column(String, index=True, nullable=False)
    reason = Column(String, nullable=True)
    banned_by = Column(String, default="system")
    auto_banned = Column(Integer, default=0)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=True, index=True)
    username = Column(String, nullable=True)
    action = Column(String, nullable=False, index=True)
    resource = Column(String, nullable=True)
    detail = Column(Text, nullable=True)
    ip = Column(String, nullable=True, index=True)
    user_agent = Column(String, nullable=True)
    status = Column(String, default="success")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class MobileClientVersion(Base):
    __tablename__ = "mobile_client_versions"

    id = Column(Integer, primary_key=True, index=True)
    project_name = Column(String, index=True)
    version = Column(String)
    file_path = Column(String)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class MiddlewareInstance(Base):
    """中间件原生部署实例（宿主机原生安装 + systemd 生命周期）

    - server_id 为 null 时表示本机，否则复用 RemoteServer 经 get_executor 部署。
    - 安装前缀固定 `<install_prefix> = /opt/service-panel/middleware/<type>-<name>`，
      支持同机多实例并存。
    - category：service（有守护进程，systemd 管理）/ runtime（SDK/运行时，版本探测）。
    - status: deploying / running / stopped / error / deleted
    """

    __tablename__ = "middleware_instances"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, nullable=True)
    # 目标主机连接信息（直接填写，取代预登记 server_id；密码加密存储）
    host = Column(String, nullable=True)
    ssh_port = Column(Integer, nullable=True, default=22)
    username = Column(String, nullable=True)
    auth_type = Column(String, nullable=True, default="password")
    password = Column(EncryptedString, nullable=True)
    type = Column(String, nullable=False)  # nginx / redis / mongo / minio / tomcat / jdk / nodejs / python
    name = Column(String, nullable=False, unique=True, index=True)
    version = Column(String, nullable=False)
    category = Column(String, nullable=False, default="service")  # service / runtime
    port = Column(Integer, nullable=True)  # runtime 型可为空
    console_port = Column(Integer, nullable=True)  # minio 控制台端口
    data_dir = Column(String, nullable=False)
    status = Column(String, default="deploying")
    install_prefix = Column(String, nullable=True)
    unit_file_path = Column(String, nullable=True)  # service 型：/etc/systemd/system/sp-mw-<type>-<name>.service
    resource_path = Column(String, nullable=True)  # 本机资源路径（部署时记录，便于重装/审计）
    # ---- 本轮新增（P1-2 / P1-4）----
    package_path = Column(String, nullable=True)  # 目标机已存在安装包绝对路径（优先于已上传资源）
    dependency_package_path = Column(String, nullable=True)  # 依赖包路径（条件字段）
    software_path = Column(String, nullable=True)  # 软件安装路径别名（同 install_prefix 语义）
    systemd_enabled = Column(Boolean, default=True)  # 部署后是否 systemctl enable（开机自启），默认 true
    auto_start = Column(Boolean, default=True)  # 部署后是否自动启动（systemctl start / nohup），默认 true
    extra_config = Column(JSON, default=dict)
    # 服务状态探测字段（参考 AcePanel Go 版 GetServiceInfo）
    pid = Column(Integer, nullable=True)
    uptime = Column(String(64), nullable=True)
    memory_bytes = Column(Integer, nullable=True)  # SQLite 无 BigInteger 差异，统一用 Integer
    cpu_percent = Column(Float, nullable=True)
    enabled = Column(Boolean, nullable=True)  # 开机自启状态（systemctl is-enabled）
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def to_dict(self) -> dict:
        """转为可 JSON 序列化的字典（供 service 层构建响应）。"""
        return {
            "id": self.id,
            "server_id": self.server_id,
            "host": self.host,
            "ssh_port": self.ssh_port,
            "username": self.username,
            "type": self.type,
            "name": self.name,
            "version": self.version,
            "category": self.category,
            "port": self.port,
            "console_port": self.console_port,
            "data_dir": self.data_dir,
            "status": self.status,
            "install_prefix": self.install_prefix,
            "unit_file_path": self.unit_file_path,
            "resource_path": self.resource_path,
            "package_path": self.package_path,
            "dependency_package_path": self.dependency_package_path,
            "software_path": self.software_path,
            "systemd_enabled": self.systemd_enabled if self.systemd_enabled is not None else True,
            "auto_start": self.auto_start if self.auto_start is not None else True,
            "extra_config": self.extra_config or {},
            "pid": self.pid,
            "uptime": self.uptime,
            "memory_bytes": self.memory_bytes,
            "cpu_percent": self.cpu_percent,
            "enabled": self.enabled,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class Rule(Base):
    """AI 离线规则库条目（可定制，替代内置静态规则）。

    命中逻辑：enabled=1 的规则按 id 升序，取首条关键词命中者（详见
    backend/utils/ai_rulebook.py:match_rule_with_action）。
    """

    __tablename__ = "rules"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    # keywords 以 JSON 数组存储（SQLite 下 SQLAlchemy JSON 类型落为 TEXT）
    keywords = Column(JSON, default=list)
    # 启用开关：沿用项目约定用 Integer 0/1 表示布尔
    enabled = Column(Integer, default=1)
    reply = Column(Text, default="")
    # 动作类型：none / system_metrics / basic_patrol / execute_command
    action_type = Column(String, default="none")
    # 当 action_type='execute_command' 时执行的 shell 命令（本地或远程，视 session 的 server_id）。
    # 危险命令（rm -rf /、mkfs、dd 写设备等）在执行前由后端安全校验拒绝。
    command = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


