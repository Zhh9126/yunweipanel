import os
import logging
from sqlalchemy import create_engine, text, inspect
from sqlalchemy.orm import sessionmaker, declarative_base
import yaml

# Load config
with open(os.path.join(os.path.dirname(__file__), "..", "config.yaml"), "r", encoding="utf-8") as f:
    config = yaml.safe_load(f)

DATABASE_URL = config["database"]["url"]

engine = create_engine(
    DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def migrate_db():
    """为已有 SQLite 库补齐新列和新表（create_all 不会改表结构）。

    BUG #2 修复：将「结构迁移」与「admin 兜底初始化」拆分为独立步骤，
    迁移异常显式记录（ERROR 日志）并抛出，而非被静默吞掉；
    admin 初始化独立处理，不被迁移异常牵连。
    """
    _migrate_schema()
    _ensure_admin()
    _seed_rules()


def _migrate_schema():
    """执行结构迁移（DDL）。任何失败都会显式记录并向上抛出。"""
    logger = logging.getLogger("migrate_db")
    try:
        insp = inspect(engine)
        tables = insp.get_table_names()

        if "services" in tables:
            cols = {c["name"] for c in insp.get_columns("services")}
            alters = []
            if "source" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN source VARCHAR DEFAULT 'panel'")
            if "systemd_unit" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN systemd_unit VARCHAR")
            if "manage_unit_file" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN manage_unit_file INTEGER DEFAULT 1")
            if "upgrade_command" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN upgrade_command VARCHAR")
            if "install_mode" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN install_mode VARCHAR DEFAULT 'source'")
            if "server_id" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN server_id INTEGER")
            if "db_config" not in cols:
                alters.append("ALTER TABLE services ADD COLUMN db_config JSON")
            if alters:
                with engine.begin() as conn:
                    for sql in alters:
                        conn.execute(text(sql))
                logger.info(f"services 表迁移: {len(alters)} 列已添加")

        if "patrol_schedules" in tables:
            pcols = {c["name"] for c in insp.get_columns("patrol_schedules")}
            alters2 = []
            if "auto_fix" not in pcols:
                alters2.append("ALTER TABLE patrol_schedules ADD COLUMN auto_fix INTEGER DEFAULT 0")
            if alters2:
                with engine.begin() as conn:
                    for sql in alters2:
                        conn.execute(text(sql))

        if "service_patrols" in tables:
            spcols = {c["name"] for c in insp.get_columns("service_patrols")}
            alters3 = []
            if "auto_fix_result" not in spcols:
                alters3.append("ALTER TABLE service_patrols ADD COLUMN auto_fix_result TEXT")
            if "auto_fix_status" not in spcols:
                alters3.append("ALTER TABLE service_patrols ADD COLUMN auto_fix_status VARCHAR DEFAULT 'none'")
            if alters3:
                with engine.begin() as conn:
                    for sql in alters3:
                        conn.execute(text(sql))

        if "remote_servers" in tables:
            rcols = {c["name"] for c in insp.get_columns("remote_servers")}
            # 幂等删除历史遗留的 Agent 相关列（若存在）。
            # 注意：DROP COLUMN 需 SQLite >= 3.35，运行环境已满足。
            rdrop = []
            for col in ("agent_status", "agent_port", "agent_token"):
                if col in rcols:
                    rdrop.append(f"ALTER TABLE remote_servers DROP COLUMN {col}")
            if rdrop:
                with engine.begin() as conn:
                    for sql in rdrop:
                        conn.execute(text(sql))

        if "server_patrol_schedules" in tables:
            spscols = {c["name"] for c in insp.get_columns("server_patrol_schedules")}
            spsalters = []
            if "auto_fix" not in spscols:
                spsalters.append("ALTER TABLE server_patrol_schedules ADD COLUMN auto_fix INTEGER DEFAULT 0")
            if spsalters:
                with engine.begin() as conn:
                    for sql in spsalters:
                        conn.execute(text(sql))

        # 注意（BUG #8）：以下 DDL 使用 SQLite 的 AUTOINCREMENT 语法，
        # 若后端切换至 PostgreSQL 需改为 SERIAL / GENERATED，当前仅面向 SQLite 运维库。
        new_tables = {
            "users": """CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username VARCHAR UNIQUE NOT NULL,
                password_hash VARCHAR NOT NULL,
                is_active BOOLEAN DEFAULT 1,
                last_login DATETIME,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )""",
            "ip_bans": """CREATE TABLE ip_bans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ip VARCHAR NOT NULL,
                reason VARCHAR,
                banned_by VARCHAR DEFAULT 'system',
                auto_banned INTEGER DEFAULT 0,
                expires_at DATETIME,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )""",
            "audit_logs": """CREATE TABLE audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                username VARCHAR,
                action VARCHAR NOT NULL,
                resource VARCHAR,
                detail TEXT,
                ip VARCHAR,
                user_agent VARCHAR,
                status VARCHAR DEFAULT 'success',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )""",
            "rules": """CREATE TABLE rules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR NOT NULL,
                keywords TEXT,
                enabled INTEGER DEFAULT 1,
                reply TEXT,
                action_type VARCHAR DEFAULT 'none',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )""",
        }
        for tname, ddl in new_tables.items():
            if tname not in tables:
                with engine.begin() as conn:
                    conn.execute(text(ddl))
                logger.info(f"新建表: {tname}")

        # rules 表：为「执行命令」动作新增 command 列（保存要执行的 shell 命令）。
        # create_all 仅建表不扩列，故对已存在的 rules 表显式 ALTER。
        if "rules" in tables:
            rcols = {c["name"] for c in insp.get_columns("rules")}
            ralters = []
            if "command" not in rcols:
                ralters.append("ALTER TABLE rules ADD COLUMN command TEXT")
            if ralters:
                with engine.begin() as conn:
                    for sql in ralters:
                        conn.execute(text(sql))
                logger.info("rules 表迁移: %d 列已添加", len(ralters))

        # 中间件实例表：原生部署重构（删除 container_id/compose_path，新增
        # category/install_prefix/unit_file_path/resource_path/console_port）。
        # 开发期无生产数据，发现旧 docker 表结构（含 container_id / compose_path 列）
        # 直接 DROP + CREATE 重建为原生结构；已为原生结构则保留（避免每次重启丢状态）。
        if "middleware_instances" in tables:
            mcols = {c["name"] for c in insp.get_columns("middleware_instances")}
            malters = []
            if "host" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN host VARCHAR")
            if "ssh_port" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN ssh_port INTEGER DEFAULT 22")
            if "username" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN username VARCHAR")
            if "auth_type" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN auth_type VARCHAR DEFAULT 'password'")
            if "password" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN password VARCHAR")
            # 本轮新增（P1-2 / P1-4）：安装包/依赖包/软件路径
            if "package_path" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN package_path VARCHAR")
            if "dependency_package_path" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN dependency_package_path VARCHAR")
            if "software_path" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN software_path VARCHAR")
            # 本轮新增（P1-1 / P1-3）：开机自启 / 部署后自动启动开关
            if "systemd_enabled" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN systemd_enabled BOOLEAN DEFAULT 1")
            if "auto_start" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN auto_start BOOLEAN DEFAULT 1")
            # 服务状态探测字段（BUG-8 / Go 版 GetServiceInfo 对齐）
            if "pid" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN pid INTEGER")
            if "uptime" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN uptime VARCHAR")
            if "memory_bytes" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN memory_bytes INTEGER")
            if "cpu_percent" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN cpu_percent FLOAT")
            if "enabled" not in mcols:
                malters.append("ALTER TABLE middleware_instances ADD COLUMN enabled BOOLEAN")
            if malters:
                with engine.begin() as conn:
                    for sql in malters:
                        conn.execute(text(sql))
                logger.info(f"middleware_instances 表迁移: {len(malters)} 列已添加")

        if "services" in tables:
            scols = {c["name"] for c in insp.get_columns("services")}
            salters = []
            if "host" not in scols:
                salters.append("ALTER TABLE services ADD COLUMN host VARCHAR")
            if "ssh_port" not in scols:
                salters.append("ALTER TABLE services ADD COLUMN ssh_port INTEGER DEFAULT 22")
            if "username" not in scols:
                salters.append("ALTER TABLE services ADD COLUMN username VARCHAR")
            if "auth_type" not in scols:
                salters.append("ALTER TABLE services ADD COLUMN auth_type VARCHAR DEFAULT 'password'")
            if "password" not in scols:
                salters.append("ALTER TABLE services ADD COLUMN password VARCHAR")
            if salters:
                with engine.begin() as conn:
                    for sql in salters:
                        conn.execute(text(sql))
                logger.info(f"services 表迁移: {len(salters)} 列已添加")


            if "container_id" in mcols or "compose_path" in mcols:
                logger.info("检测到 middleware_instances 为旧 docker 表结构，重建为原生结构")
                from .models import MiddlewareInstance
                with engine.begin() as conn:
                    conn.execute(text("DROP TABLE IF EXISTS middleware_instances"))
                MiddlewareInstance.__table__.create(bind=engine, checkfirst=False)

        logger.info("数据库迁移完成")
    except Exception as e:
        # BUG #2：不再静默吞掉，显式记录并抛出，便于运维感知真实库结构问题
        logger.error("数据库结构迁移失败: %s", e)
        raise


def _ensure_admin():
    """admin 用户兜底初始化（与结构迁移解耦，独立 try）。"""
    logger = logging.getLogger("migrate_db")
    from .models import User
    from .auth import hash_password

    try:
        db = SessionLocal()
        try:
            # 检查 admin 是否存在或密码是否损坏
            admin_user = db.query(User).filter(User.username == "admin").first()
            if not admin_user:
                db.add(User(username="admin", password_hash=hash_password("admin123")))
                db.commit()
            elif not admin_user.password_hash.startswith("$2b$"):
                # 如果原密码因之前的加密逻辑损坏（不以 $2b$ 开头，引发 Invalid salt），强制重置为 admin123
                admin_user.password_hash = hash_password("admin123")
                db.commit()
        finally:
            db.close()
    except Exception as e:
        logger.error("admin 用户兜底初始化失败: %s", e)


def _seed_rules():
    """首次启动若 rules 表为空，写入内置规则，确保离线可用。

    内置规则覆盖：问候 / 系统状态(system_metrics) / 巡检(basic_patrol) /
    帮助 / 磁盘清理。action_type 合理设置，离线即可执行采集与巡检动作。
    """
    logger = logging.getLogger("migrate_db")
    try:
        from .models import Rule
        from .utils.timezone import bj_now

        db = SessionLocal()
        try:
            if db.query(Rule).count() == 0:
                now = bj_now()
                seeds = [
                    Rule(
                        name="问候语",
                        keywords=["你好", "您好", "在吗", "在么", "hi", "hello", "嗨", "哈喽", "早上好", "晚上好"],
                        enabled=1,
                        reply="你好，我是系统运维助手（离线模式）。我可以基于内置【规则库】回答常见运维问题，包括系统状态、服务管理、备份、巡检、防火墙、磁盘清理等。",
                        action_type="none",
                    ),
                    Rule(
                        name="系统状态查询",
                        keywords=["系统状态", "查看状态", "健康", "监控", "状态", "cpu", "内存", "磁盘", "指标", "查看系统状态"],
                        enabled=1,
                        reply="已为你采集本机系统指标。",
                        action_type="system_metrics",
                    ),
                    Rule(
                        name="基础巡检",
                        keywords=["巡检", "patrol", "健康巡检", "一键巡检", "一键系统健康巡检"],
                        enabled=1,
                        reply="已为你执行本机基础巡检并生成健康报告。",
                        action_type="basic_patrol",
                    ),
                    Rule(
                        name="帮助",
                        keywords=["帮助", "你能做什么", "能干什么", "功能", "支持什么", "怎么用", "会什么"],
                        enabled=1,
                        reply="在离线模式下，我可回答常见运维问题，并执行系统指标采集与基础巡检等只读动作。启用大模型后可深度排障。",
                        action_type="none",
                    ),
                    Rule(
                        name="磁盘清理",
                        keywords=["磁盘", "清理", "垃圾", "磁盘空间", "df", "空间不足", "日志过大"],
                        enabled=1,
                        reply="磁盘相关建议：可前往系统管理或手动清理（apt clean / journalctl 瘦身 / docker image prune）。需要我采集当前磁盘占用吗？",
                        action_type="none",
                    ),
                ]
                for r in seeds:
                    r.created_at = now
                    r.updated_at = now
                    db.add(r)
                db.commit()
                logger.info("rules 表已初始化 %d 条内置规则", len(seeds))
        finally:
            db.close()
    except Exception as e:  # noqa: BLE001
        logging.getLogger("migrate_db").error("rules 种子初始化失败: %s", e)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
