"""中间件原生部署服务（宿主机原生安装 + systemd 生命周期；无 docker）。

主路径：宿主机原生部署。
- 资源上传后存于 RESOURCE_ROOT；部署时本机直用本地路径，远程经 executor.put_file 派发。
- 安装脚本由 middleware_templates.build_install_script 生成（解压/编译 → 装到
  /opt/service-panel/middleware/<type>-<name>），service 型再生成 systemd 单元并 enable。
- 所有 shell 调用经 get_executor；显式校验 server_id 与 exit_code（沿用 BUG#4/#7 修复精神）。

零新增依赖（仅标准库 + 项目既有模块）。
"""

import logging
import os
import shlex
import time
from types import SimpleNamespace
from typing import List, Optional

from ..models import MiddlewareInstance
from ..schemas import MiddlewareCreate
from ..utils.executor import get_executor, LocalExecutor
from ..utils.middleware_version import parse_package_version
from ..utils.service_probe import get_service_info
from ..constants.middleware_meta import (
    MIDDLEWARE_META,
    SUPPORTED_TYPES,
    is_service_type,
    is_runtime_type,
    get_category,
    get_default_version,
    get_default_port,
    get_default_console_port,
    software_path_default,
    data_dir_default,
)
from .middleware_resources import (
    save_resource,
    resolve_resource_path,
    list_resources as list_resource_files,
)
from .middleware_templates import (
    build_install_script,
    build_systemd_unit,
    build_runtime_probe,
    unit_name,
    unit_file_path,
    install_prefix,
)

logger = logging.getLogger(__name__)


class MiddlewareError(Exception):
    """领域错误，携带 HTTP 状态码，由路由层转换为 HTTPException。"""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


class MiddlewareService:
    """中间件生命周期管理（部署 / 启停 / 重启 / 状态 / 日志 / 删除 / 资源）。"""

    # ------------------------------------------------------------------ #
    # 内部工具
    # ------------------------------------------------------------------ #
    _LOCAL_HOSTS = {"", "localhost", "127.0.0.1", "::1"}

    @staticmethod
    def _is_local(host: Optional[str]) -> bool:
        return host is None or (host or "").strip().lower() in MiddlewareService._LOCAL_HOSTS

    def _build_executor_from_target(self, target):
        """根据部署请求里的目标主机连接信息构建执行器（直接 SSH，无需预登记）。"""
        from ..utils.executor import RemoteExecutor
        host = (getattr(target, "host", None) or "").strip()
        if self._is_local(host):
            return LocalExecutor()
        port = getattr(target, "ssh_port", None) or 22
        username = getattr(target, "username", None) or "root"
        auth_type = getattr(target, "auth_type", "password") or "password"
        if auth_type == "key" and getattr(target, "private_key", None):
            return RemoteExecutor(host=host, port=port, username=username, private_key=target.private_key)
        return RemoteExecutor(host=host, port=port, username=username, password=getattr(target, "password", None))

    def _executor_for_instance(self, inst: "MiddlewareInstance", db=None):
        """根据已落库实例重建执行器（与 deploy 统一走 get_executor，便于测试注入伪执行器）。

        - server_id 非 None → get_executor(server_id, db) 查 RemoteServer 构建
        - server_id 为 None 且本机（host 为空/localhost）→ get_executor(None) 返回 LocalExecutor
        - server_id 为 None 但记录了远程主机(host) → 按实例保存的连接信息直接重建 RemoteExecutor
          （仅真实远程 targets 部署实例走此分支；本机与预登记 servers 均经 get_executor，单点可 monkeypatch）
        """
        if inst.server_id is None and not self._is_local(inst.host):
            from ..utils.executor import RemoteExecutor
            port = inst.ssh_port or 22
            username = inst.username or "root"
            if inst.auth_type == "key" and inst.password:
                return RemoteExecutor(host=inst.host, port=port, username=username, private_key=inst.password)
            return RemoteExecutor(host=inst.host, port=port, username=username, password=inst.password)
        return get_executor(inst.server_id, db)

    def _resolve_executor(self, server_id: Optional[int], db):
        """（兼容）按预登记 server_id 解析执行器。新流程请使用目标主机模型。"""
        try:
            return get_executor(server_id, db)
        except ValueError as e:
            raise MiddlewareError(str(e), 400)

    @staticmethod
    def _run(executor, cmd: str, timeout: int = 120):
        """执行 shell 并显式校验 exit_code（BUG #7 修复核心）。"""
        res = executor.exec_sync(cmd, timeout=timeout)
        if res.get("exit_code") != 0:
            err = (res.get("stderr") or "").strip() or (res.get("stdout") or "").strip()
            raise MiddlewareError(
                f"命令执行失败 (exit={res.get('exit_code')}):\n{err}", 400
            )
        return res

    @staticmethod
    def _executor_has_systemd(executor) -> bool:
        """探测执行器是否可用 systemd。

        优先调用执行器自带的 has_systemd()；若执行器未实现该方法（如极简测试桩
        FakeExecutor），视为具备 systemd，统一走 systemctl 命令并由其 exit_code 驱动结果，
        确保测试经 get_executor 注入的伪执行器（含非零 exit_code）能正确反映成败。
        """
        fn = getattr(executor, "has_systemd", None)
        if callable(fn):
            try:
                return bool(fn())
            except Exception:
                return False
        # 执行器未实现 has_systemd（测试桩）：当作具备 systemd
        return True

    def _build_target_from_server(self, server_id: Optional[int], db):
        """兼容旧版 server_id 单机模型：构造一个与 DeployTarget 等价的 target 对象。

        - server_id 为 None → 本机（host=None，走 get_executor(None) 返回 LocalExecutor）
        - server_id 非 None → 查 RemoteServer；不存在抛 404；存在则填充连接信息
        - 返回对象携带 server_id 属性，供 _deploy_one 经统一 get_executor 解析执行器
          （便于测试通过 monkeypatch middleware_service.get_executor 注入伪执行器）
        """
        from ..models import RemoteServer

        if server_id is not None:
            server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
            if not server:
                raise MiddlewareError("服务器不存在", 404)
            host = (getattr(server, "host", None) or "").strip() or None
            return SimpleNamespace(
                server_id=server.id,
                host=host,
                ssh_port=getattr(server, "port", None) or 22,
                username=getattr(server, "username", None),
                auth_type=getattr(server, "auth_type", None) or "password",
                password=getattr(server, "password", None),
                private_key=getattr(server, "private_key", None),
                software_path=None,
                deploy_path=None,
                data_dir=None,
                systemd_enabled=True,
                auto_start=True,
                package_path=None,
                dependency_package_path=None,
            )
        # 本机：server_id=None
        return SimpleNamespace(
            server_id=None,
            host=None,
            ssh_port=22,
            username="root",
            auth_type="password",
            password=None,
            private_key=None,
            software_path=None,
            deploy_path=None,
            data_dir=None,
            systemd_enabled=True,
            auto_start=True,
            package_path=None,
            dependency_package_path=None,
        )

    def _resolve_jdk(self, db, target_host: Optional[str], extra: dict) -> str:
        """解析 tomcat 所需的 JAVA_HOME。

        优先取同目标主机下已部署的 jdk 实例 install_prefix/home；
        否则用 extra_config.jdk_home；都没有则报错提示先部署 jdk。
        """
        host = (target_host or "").strip() or None
        inst = (
            db.query(MiddlewareInstance)
            .filter(
                MiddlewareInstance.type == "jdk",
                MiddlewareInstance.host == host,
                MiddlewareInstance.status == "running",
            )
            .first()
        )
        if inst and inst.install_prefix:
            return os.path.join(inst.install_prefix, "home")
        inst2 = (
            db.query(MiddlewareInstance)
            .filter(
                MiddlewareInstance.type == "jdk",
                MiddlewareInstance.host == host,
            )
            .first()
        )
        if inst2 and inst2.install_prefix:
            return os.path.join(inst2.install_prefix, "home")
        jdk_home = (extra or {}).get("jdk_home")
        if jdk_home:
            return jdk_home
        raise MiddlewareError(
            "tomcat 需要 JDK，请先在同一目标主机部署 jdk 实例，或在 extra_config.jdk_home 指定 JAVA_HOME",
            400,
        )

    # ------------------------------------------------------------------ #
    # 部署前预检（best-effort，不阻断部署）
    # ------------------------------------------------------------------ #

    def _check_port_free(self, executor, port: Optional[int]) -> Optional[bool]:
        """检查目标机端口是否被占用；无 ss/netstat 时返回 None（未知）。"""
        if not port:
            return None
        script = (
            f"if command -v ss >/dev/null 2>&1; then\n"
            f"  ss -tln | grep -qE '[:.]{port}([^0-9]|$)' && echo USED || echo FREE\n"
            f"elif command -v netstat >/dev/null 2>&1; then\n"
            f"  netstat -tln | grep -qE '[:.]{port}([^0-9]|$)' && echo USED || echo FREE\n"
            f"else\n"
            f"  echo NO_TOOL\n"
            f"fi"
        )
        try:
            res = executor.exec_sync(script, timeout=15)
            out = (res.get("stdout") or "").strip()
            if out == "USED":
                return False
            if out == "FREE":
                return True
            return None
        except Exception as e:
            logger.debug("port check failed: %s", e)
            return None

    def _check_dependency(
        self, db, type_: str, server_id: Optional[int], host: Optional[str]
    ) -> tuple:
        """检查中间件依赖是否满足；当前仅 tomcat 依赖 jdk。"""
        if type_ != "tomcat":
            return True, "无需额外依赖"
        query = db.query(MiddlewareInstance).filter(MiddlewareInstance.type == "jdk")
        h = (host or "").strip() or None
        if h:
            query = query.filter(MiddlewareInstance.host == h)
        elif server_id is not None:
            query = query.filter(MiddlewareInstance.server_id == server_id)
        else:
            query = query.filter(
                MiddlewareInstance.server_id.is_(None),
                MiddlewareInstance.host.is_(None),
            )
        inst = query.first()
        if inst:
            return True, f"已找到 JDK 实例: {inst.name}"
        return False, "tomcat 依赖 JDK，请先在同一目标主机部署 jdk"

    def _check_resource_integrity(self, type_: str, version: Optional[str]) -> tuple:
        """本地检查已上传资源包是否完整可读。"""
        import tarfile
        import zipfile

        path = resolve_resource_path(type_, version)
        if not path:
            return False, f"未找到 {type_} {version} 的已上传资源"
        if not os.path.exists(path):
            return False, f"资源路径不存在: {path}"
        size = os.path.getsize(path)
        if size == 0:
            return False, f"资源文件大小为 0: {path}"
        try:
            if path.endswith((".tar.gz", ".tgz")):
                with tarfile.open(path, "r:gz") as tar:
                    if not tar.getnames():
                        return False, "tar 包为空"
            elif path.endswith(".zip"):
                with zipfile.ZipFile(path, "r") as zf:
                    if zf.testzip() is not None:
                        return False, "zip 包损坏"
                    if not zf.namelist():
                        return False, "zip 包为空"
        except Exception as e:
            return False, f"资源包不可读: {e}"
        return True, f"资源完整: {os.path.basename(path)} ({size} bytes)"

    # ------------------------------------------------------------------ #
    # 查询
    # ------------------------------------------------------------------ #
    def list(self, db, server_id: Optional[int] = None) -> List[MiddlewareInstance]:
        q = db.query(MiddlewareInstance)
        if server_id is not None:
            q = q.filter(MiddlewareInstance.server_id == server_id)
        return q.order_by(MiddlewareInstance.id.desc()).all()

    def get(self, db, instance_id: int) -> MiddlewareInstance:
        inst = db.query(MiddlewareInstance).filter(MiddlewareInstance.id == instance_id).first()
        if not inst:
            raise MiddlewareError("中间件实例不存在", 404)
        return inst

    # ------------------------------------------------------------------ #
    # 资源（委托 ResourceStore）
    # ------------------------------------------------------------------ #
    def upload_resource(self, type_: str, version: Optional[str], filename: str, file_bytes: bytes) -> dict:
        if type_ not in MIDDLEWARE_META:
            raise MiddlewareError(f"不支持的中间件类型: {type_}", 400)
        # 版本兜底（R2）：未传版本时按安装包文件名自动识别
        if not version:
            version = parse_package_version(type_, filename)
        if not version:
            raise MiddlewareError(
                "无法从安装包文件名识别版本，请在「版本」输入框手动填写后再上传",
                400,
            )
        path = save_resource(type_, version, filename, file_bytes)
        return {
            "type": type_,
            "version": version,
            "filename": os.path.basename(filename),
            "size": len(file_bytes),
            "path": path,
        }

    def list_resources(self, type_: Optional[str] = None, version: Optional[str] = None) -> list:
        return list_resource_files(type_, version)

    # ------------------------------------------------------------------ #
    # 部署（原生）
    # ------------------------------------------------------------------ #
    def deploy(self, db, payload: MiddlewareCreate) -> List[MiddlewareInstance]:
        """部署：兼容两种入口模型。

        - 多机批量：payload.targets 非空 → 逐台部署（targets 优先）
        - 单机兼容：payload.targets 为空 → 按 payload.server_id 构造等价 target
          （None=本机；非 None=预登记服务器，不存在抛 404）

        两种模式最终都收敛到 _deploy_one，并统一经 get_executor 解析执行器。
        """
        # 统一入口：targets 优先；为空则回落到 server_id 单机模型
        if payload.targets:
            effective_targets = list(payload.targets)
        else:
            effective_targets = [self._build_target_from_server(payload.server_id, db)]

        results: List[MiddlewareInstance] = []
        base_name = (payload.name or "").strip()
        if not base_name:
            raise MiddlewareError("实例名称不能为空", 400)

        for idx, target in enumerate(effective_targets):
            name = base_name
            if len(effective_targets) > 1:
                host_label = (target.host or "local").strip().replace(".", "-").replace(":", "-")
                name = f"{base_name}-{host_label}"
            inst = self._deploy_one(db, payload, target, name)
            results.append(inst)
        return results

    def _deploy_one(self, db, payload: MiddlewareCreate, target, name: str) -> MiddlewareInstance:
        mtype = getattr(payload.type, "value", payload.type)
        if mtype not in SUPPORTED_TYPES:
            raise MiddlewareError(f"不支持的中间件类型: {mtype}", 400)
        if db.query(MiddlewareInstance).filter(MiddlewareInstance.name == name).first():
            raise MiddlewareError(f"实例名称已存在: {name}", 409)

        meta = MIDDLEWARE_META[mtype]
        category = get_category(mtype)
        extra = payload.extra_config or {}

        # 版本：显式优先；未传则按已上传安装包自动识别（取最新）
        version = payload.version
        if not version:
            res_list = self.list_resources(mtype)
            if res_list:
                version = sorted(
                    (r.get("version") for r in res_list if r.get("version")),
                    reverse=True,
                )[0] if res_list else None
        version = version or get_default_version(mtype)

        # port：service 型按默认端口，runtime 型可为空
        if is_service_type(mtype):
            port = payload.port if payload.port is not None else get_default_port(mtype)
        else:
            port = payload.port
        console_port = extra.get("console_port") or get_default_console_port(mtype)

        # 安装前缀（software_path / deploy_path 覆盖；默认多实例隔离前缀）
        prefix = (target.software_path or target.deploy_path or "").strip() or software_path_default(mtype, name)
        data_dir = (target.data_dir or payload.data_dir or "").strip() or data_dir_default(mtype, name)

        # 自启 / 开机自启开关（P1-1 / P1-3）
        systemd_enabled = bool(getattr(target, "systemd_enabled", True))
        auto_start = bool(getattr(target, "auto_start", True))

        # 依赖包路径（条件字段，如 python 的 rpm 依赖目录）：存入 extra_config 供模板消费
        dep_pkg = (getattr(target, "dependency_package_path", None) or "").strip()
        if dep_pkg:
            extra = dict(extra or {})
            extra["dependency_package_path"] = dep_pkg

        # 资源解析：优先用「目标机已存在安装包路径」(package_path)，否则用平台已上传资源
        pkg_path = (getattr(target, "package_path", None) or "").strip()

        # tomcat 需先解析 JDK（同目标主机）
        jdk_home = None
        if mtype == "tomcat":
            jdk_home = self._resolve_jdk(db, target.host, extra)

        inst = MiddlewareInstance(
            server_id=getattr(target, "server_id", None),
            host=(target.host or "").strip() or None,
            ssh_port=target.ssh_port or 22,
            username=target.username,
            auth_type=target.auth_type or "password",
            # key 认证时把私钥存入加密列
            password=target.private_key if (target.auth_type or "password") == "key" else target.password,
            type=mtype,
            name=name,
            version=version,
            category=category,
            port=port,
            console_port=console_port,
            data_dir=data_dir,
            status="deploying",
            install_prefix=prefix,
            resource_path=None,
            package_path=pkg_path or None,
            dependency_package_path=dep_pkg or None,
            software_path=prefix,
            systemd_enabled=systemd_enabled,
            auto_start=auto_start,
            extra_config=extra,
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)

        # 执行器解析：本机 / 预登记 server_id 走统一 get_executor（可被测试 monkeypatch 注入伪执行器）；
        # 显式远程主机（targets 模式、无 server_id 属性）则按连接信息直接构造 RemoteExecutor
        target_server_id = getattr(target, "server_id", None)
        if target_server_id is not None or self._is_local(getattr(target, "host", None)):
            executor = get_executor(target_server_id, db)
        else:
            executor = self._build_executor_from_target(target)

        # 解析实际安装源（res_on_target）
        workdir = os.path.join(prefix, "_build")
        if pkg_path:
            # 用户指定目标机已存在的安装包路径：远程直接引用，本机需存在
            if executor.is_remote():
                res_on_target = pkg_path
            else:
                if not os.path.exists(pkg_path):
                    inst.status = "error"
                    db.commit()
                    raise MiddlewareError(f"安装包路径不存在: {pkg_path}", 400)
                res_on_target = pkg_path
            inst.resource_path = pkg_path
            db.commit()
        else:
            resource_path = resolve_resource_path(mtype, version)
            if not resource_path:
                inst.status = "error"
                db.commit()
                raise MiddlewareError(
                    f"请先在部署页上传 {mtype} {version} 的安装包，或在表单填写「安装包路径」", 400
                )
            if executor.is_remote():
                remote_tmp_dir = f"/tmp/sp-mw-{mtype}-{name}"
                remote_res = os.path.join(remote_tmp_dir, os.path.basename(resource_path))
                if not executor.put_file(remote_res, resource_path):
                    inst.status = "error"
                    db.commit()
                    raise MiddlewareError(f"资源派发到目标机失败: {resource_path}", 400)
                res_on_target = remote_res
            else:
                res_on_target = resource_path
            inst.resource_path = resource_path
            db.commit()

        # 生成安装脚本并写到目标机执行
        script = build_install_script(mtype, inst, res_on_target, prefix, workdir, data_dir)
        target_script = os.path.join(f"/tmp/sp-mw-{mtype}-{name}", "install.sh")
        if not executor.write_file(target_script, script):
            inst.status = "error"
            db.commit()
            raise MiddlewareError(f"写入安装脚本失败: {target_script}", 400)

        try:
            self._run(executor, f"bash {shlex.quote(target_script)}", timeout=600)
        except MiddlewareError:
            inst.status = "error"
            db.commit()
            raise

        # service 型：生成 systemd 单元并 enable --now（无 systemd 则 nohup 回退）
        if is_service_type(mtype):
            unit = build_systemd_unit(mtype, inst, prefix, data_dir, jdk_home=jdk_home)
            u_path = unit_file_path(mtype, name)
            try:
                if not executor.write_file(u_path, unit):
                    raise MiddlewareError(f"写入单元文件失败: {u_path}", 400)
                notice = self._enable_and_start(
                    executor, unit_name(mtype, name), prefix, inst,
                    systemd_enabled=systemd_enabled, auto_start=auto_start,
                )
                inst.unit_file_path = u_path
                if notice:
                    merged = dict(inst.extra_config or {})
                    merged["_deploy_notice"] = notice
                    inst.extra_config = merged
                    db.commit()
            except MiddlewareError:
                inst.status = "error"
                db.commit()
                raise

        # 刷新状态后落库（复用本次部署已解析的执行器，便于测试注入伪执行器）
        return self.refresh_status(db, inst.id, executor=executor)

    # ------------------------------------------------------------------ #
    # systemd 自启 / 非 systemd 回退（P1-1 / P1-3）
    # ------------------------------------------------------------------ #

    def _enable_and_start(
        self,
        executor,
        unit: str,
        prefix: str,
        inst,
        systemd_enabled: bool = True,
        auto_start: bool = True,
    ) -> Optional[str]:
        """部署后启用 + 启动（P1-1 开机自启 + P1-3 非 systemd 友好回退）。

        - systemd 可用：daemon-reload + [enable --now]（按开关）
        - systemd 不可用（Windows / 容器）：降级 nohup 后台拉起，返回可读提示
        - 返回可读提示（无 systemd 时），否则 None
        """
        unit_full = unit if unit.endswith(".service") else f"{unit}.service"
        if self._executor_has_systemd(executor):
            cmds = []
            if systemd_enabled:
                cmds.append("systemctl daemon-reload")
                cmds.append(f"systemctl enable {shlex.quote(unit_full)}")
            if auto_start:
                cmds.append(f"systemctl start {shlex.quote(unit_full)}")
            if cmds:
                self._run(executor, " && ".join(cmds), timeout=120)
            return None

        # 无 systemd：nohup 回退
        if not auto_start:
            return "目标机无 systemd，已按配置不自动启动（请按需手动拉起）"
        return self._nohup_start(executor, prefix, inst)

    def _nohup_start(self, executor, prefix: str, inst) -> str:
        """从单元文件解析 ExecStart 并以 nohup 后台拉起（无 systemd 回退）。"""
        u_path = unit_file_path(inst.type, inst.name)
        content = executor.read_file(u_path)
        exec_start = ""
        for line in (content or "").splitlines():
            s = line.strip()
            if s.startswith("ExecStart="):
                exec_start = s[len("ExecStart="):].strip()
                break
        if not exec_start:
            return "目标机无 systemd，且无法从单元解析启动命令，请手动拉起"
        log_name = f"sp-mw-{inst.type}-{inst.name}.log"
        log_file = f"{prefix}/{log_name}"
        cmd = f"nohup {exec_start} >{log_file} 2>&1 & echo started"
        r = executor.exec_sync(cmd, timeout=15)
        if r.get("exit_code") == 0:
            return f"目标机无 systemd，已用 nohup 后台启动（日志: {log_file}）"
        return f"目标机无 systemd，nohup 启动失败: {(r.get('stderr') or r.get('stdout') or '未知错误')}"

    # ------------------------------------------------------------------ #
    # 生命周期（service 型）
    # ------------------------------------------------------------------ #
    def start(self, db, instance_id: int) -> MiddlewareInstance:
        inst = self.get(db, instance_id)
        if is_runtime_type(inst.type):
            raise MiddlewareError("runtime 型无守护进程，无需启停", 400)
        executor = self._executor_for_instance(inst, db)
        if not self._executor_has_systemd(executor):
            # 无 systemd（Windows / 容器）：nohup 后台拉起，按单元文件中的 ExecStart
            notice = self._nohup_start(executor, inst.install_prefix, inst)
            if "失败" in notice:
                raise MiddlewareError(notice, 400)
            inst.status = "running"
            db.commit()
            db.refresh(inst)
            return inst
        self._run(executor, f"systemctl start {shlex.quote(unit_name(inst.type, inst.name))}", timeout=120)
        return self.refresh_status(db, inst.id)

    def stop(self, db, instance_id: int) -> MiddlewareInstance:
        inst = self.get(db, instance_id)
        if is_runtime_type(inst.type):
            raise MiddlewareError("runtime 型无守护进程，无需启停", 400)
        executor = self._executor_for_instance(inst, db)
        if not self._executor_has_systemd(executor):
            # 无 systemd：按单元名 pkill 后台进程
            uname = unit_name(inst.type, inst.name)
            executor.exec_sync(f"pkill -f {shlex.quote(uname)}", timeout=30)
            inst.status = "stopped"
            db.commit()
            db.refresh(inst)
            return inst
        self._run(executor, f"systemctl stop {shlex.quote(unit_name(inst.type, inst.name))}", timeout=120)
        inst.status = "stopped"
        db.commit()
        db.refresh(inst)
        return inst

    def restart(self, db, instance_id: int) -> MiddlewareInstance:
        inst = self.get(db, instance_id)
        if is_runtime_type(inst.type):
            raise MiddlewareError("runtime 型无守护进程，无需启停", 400)
        executor = self._executor_for_instance(inst, db)
        if not self._executor_has_systemd(executor):
            # 无 systemd：先 pkill 再 nohup 拉起
            uname = unit_name(inst.type, inst.name)
            executor.exec_sync(f"pkill -f {shlex.quote(uname)}", timeout=30)
            self._nohup_start(executor, inst.install_prefix, inst)
            return self.refresh_status(db, inst.id)
        self._run(executor, f"systemctl restart {shlex.quote(unit_name(inst.type, inst.name))}", timeout=120)
        return self.refresh_status(db, inst.id)

    # ------------------------------------------------------------------ #
    # 状态 / 日志
    # ------------------------------------------------------------------ #
    def refresh_status(self, db, instance_id: int, executor=None) -> MiddlewareInstance:
        inst = self.get(db, instance_id)
        # 未传入执行器时回退到按实例记录重建（生命周期 start/stop/restart 走此路径）
        if executor is None:
            executor = self._executor_for_instance(inst, db)
        prefix = inst.install_prefix or install_prefix(inst.type, inst.name)

        # 统一重置探测字段，再按分支赋值
        inst.pid = None
        inst.uptime = None
        inst.memory_bytes = None
        inst.cpu_percent = None
        inst.enabled = None

        if is_runtime_type(inst.type):
            probe = build_runtime_probe(inst.type, prefix)
            res = executor.exec_sync(probe, timeout=30)
            inst.status = "running" if res.get("exit_code") == 0 else "error"
        else:
            uname = unit_name(inst.type, inst.name)
            if not self._executor_has_systemd(executor):
                # 无 systemd：按单元名探测进程存活
                r = executor.exec_sync(f"pgrep -f {shlex.quote(uname)} || true", timeout=15)
                if r.get("exit_code") == 0 and (r.get("stdout") or "").strip():
                    inst.status = "running"
                else:
                    inst.status = "stopped"
            else:
                # 有 systemd：使用 Go 版 GetServiceInfo 等价物精确探测
                probe = get_service_info(executor, uname, timeout=30)
                inst.status = probe.get("status", "error")
                inst.pid = probe.get("pid")
                inst.uptime = probe.get("uptime")
                inst.memory_bytes = probe.get("memory_bytes")
                inst.cpu_percent = probe.get("cpu_percent")
                inst.enabled = probe.get("enabled")
        db.commit()
        db.refresh(inst)
        return inst

    def get_logs(self, db, instance_id: int, tail: int = 200) -> str:
        inst = self.get(db, instance_id)
        if is_runtime_type(inst.type):
            return "runtime 型无 systemd 单元，无 journalctl 日志"
        executor = self._executor_for_instance(inst, db)
        if not self._executor_has_systemd(executor):
            return "目标主机无 systemd，无法使用 journalctl 查看日志，请通过 nohup 启动的服务自行查看其日志文件。"
        uname = unit_name(inst.type, inst.name)
        res = executor.exec_sync(
            f"journalctl -u {shlex.quote(uname)} -n {int(tail)} --no-pager", timeout=30
        )
        return (res.get("stdout") or "") + (res.get("stderr") or "")

    # ------------------------------------------------------------------ #
    # 删除（卸载）
    # ------------------------------------------------------------------ #
    def remove(self, db, instance_id: int) -> bool:
        inst = self.get(db, instance_id)
        executor = self._executor_for_instance(inst, db)
        prefix = inst.install_prefix or install_prefix(inst.type, inst.name)

        # service 型：disable + 删单元 + daemon-reload（忽略失败）
        if is_service_type(inst.type) and inst.unit_file_path:
            uname = unit_name(inst.type, inst.name)
            executor.exec_sync(f"systemctl disable --now {shlex.quote(uname)}", timeout=60)
            try:
                executor.remove(inst.unit_file_path)
            except Exception:
                pass
            executor.exec_sync("systemctl daemon-reload", timeout=30)

        # 删除安装前缀（用 exec_sync rm -rf 以兼容本地/远程与测试桩）
        try:
            executor.exec_sync(f"rm -rf {shlex.quote(prefix)}", timeout=60)
        except Exception:
            pass

        # 删除 DB 行
        db.delete(inst)
        db.commit()
        return True


# 单例（路由层直接使用）
middleware_service = MiddlewareService()
