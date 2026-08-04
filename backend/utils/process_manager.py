import os
import sys
import subprocess
import json
import logging
from .executor import Executor, LocalExecutor

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

def is_windows():
    return sys.platform == "win32"


def guess_start_command(language, deploy_path, executor: Executor = None):
    ex = executor or LocalExecutor()
    files = ex.list_dir(deploy_path) if ex.is_dir(deploy_path) else []

    if language == "Python":
        if "main.py" in files:
            return "python main.py", "检测到 main.py，使用 python main.py 启动"
        if "app.py" in files:
            return "python app.py", "检测到 app.py，使用 python app.py 启动"
        if "manage.py" in files:
            return "python manage.py runserver 0.0.0.0:8000", "检测到 Django 项目"
        if "requirements.txt" in files:
            content = ex.read_file(os.path.join(deploy_path, "requirements.txt"))
            if content:
                cl = content.lower()
                if "uvicorn" in cl or "fastapi" in cl:
                    return "python -m uvicorn main:app --host 0.0.0.0 --port 8000", "检测到 FastAPI 项目"
                if "flask" in cl:
                    return "python -m flask run --host 0.0.0.0", "检测到 Flask 项目"
        return "python main.py", "默认 Python 启动命令"

    elif language == "Rust":
        cargo_toml = os.path.join(deploy_path, "Cargo.toml")
        binary_name = os.path.basename(deploy_path)
        if ex.path_exists(cargo_toml):
            content = ex.read_file(cargo_toml)
            if content:
                for line in content.splitlines():
                    if line.strip().startswith("name"):
                        binary_name = line.split("=")[1].strip().strip('"').strip("'")
                        break
        binary_path = f"./target/release/{binary_name}"
        return binary_path, f"Rust 编译产物: {binary_path}"

    elif language == "Node.js":
        if "package.json" in files:
            content = ex.read_file(os.path.join(deploy_path, "package.json"))
            if content:
                try:
                    pkg = json.loads(content)
                    scripts = pkg.get("scripts", {})
                    if "start" in scripts:
                        return "npm start", "检测到 npm start 脚本"
                    if "serve" in scripts:
                        return "npm run serve", "检测到 npm run serve 脚本"
                except Exception:
                    pass
        if "index.js" in files:
            return "node index.js", "检测到 index.js"
        if "server.js" in files:
            return "node server.js", "检测到 server.js"
        return "npm start", "默认 Node.js 启动命令"

    elif language == "Go":
        binary_name = os.path.basename(deploy_path)
        if "go.mod" in files:
            content = ex.read_file(os.path.join(deploy_path, "go.mod"))
            if content:
                first_line = content.splitlines()[0] if content else ""
                if first_line.startswith("module"):
                    module_path = first_line.split()[1]
                    binary_name = module_path.split("/")[-1]
        return f"./{binary_name}", f"Go 编译产物: ./{binary_name}"

    elif language == "Java":
        if "pom.xml" in files:
            return "java -jar target/*.jar", "检测到 Maven 项目"
        if "build.gradle" in files:
            return "java -jar build/libs/*.jar", "检测到 Gradle 项目"
        return "java -jar app.jar", "默认 Java 启动命令"

    elif language == "PHP":
        return "php -S 0.0.0.0:8080", "PHP 内置服务器"

    elif language == "C/C++":
        if "CMakeLists.txt" in files:
            return "./build/main", "CMake 编译产物"
        if "Makefile" in files:
            return "./main", "Make 编译产物"
        return "./main", "默认 C/C++ 启动命令"

    return "echo '请手动配置启动命令'", "未能自动推断，请手动配置"


def detect_project_language(path, executor: Executor = None):
    ex = executor or LocalExecutor()
    if not ex.is_dir(path):
        return "未知", []

    files = ex.list_dir(path)
    indicators = []

    if "Cargo.toml" in files:
        indicators.append("Cargo.toml")
        return "Rust", indicators
    if "go.mod" in files or "main.go" in files:
        indicators.append("go.mod" if "go.mod" in files else "main.go")
        return "Go", indicators
    if "pom.xml" in files:
        indicators.append("pom.xml (Maven)")
        return "Java", indicators
    if "build.gradle" in files:
        indicators.append("build.gradle (Gradle)")
        return "Java", indicators
    if "package.json" in files:
        indicators.append("package.json")
        return "Node.js", indicators
    if "requirements.txt" in files or "setup.py" in files or "pyproject.toml" in files:
        indicators.append("requirements.txt" if "requirements.txt" in files else "setup.py/pyproject.toml")
        return "Python", indicators
    if "main.py" in files or "app.py" in files or "manage.py" in files:
        indicators.append("*.py 入口文件")
        return "Python", indicators
    if "composer.json" in files or "index.php" in files:
        indicators.append("composer.json" if "composer.json" in files else "index.php")
        return "PHP", indicators
    if "CMakeLists.txt" in files or "Makefile" in files:
        indicators.append("CMakeLists.txt" if "CMakeLists.txt" in files else "Makefile")
        return "C/C++", indicators

    return "未知", []


def normalize_unit_name(unit_name: str) -> str:
    """归一化 systemd 单元名，兼容多种用户手填写法。

    支持以下等价输入，统一返回不带路径、不带 .service 后缀的单元名：
    - ``nginx``
    - ``nginx.service``
    - ``/lib/systemd/system/nginx.service``
    - ``/usr/lib/systemd/system/my-app.service``
    """
    if not unit_name:
        return unit_name
    name = unit_name.strip()
    # 去掉路径前缀（如 /lib/systemd/system/... 或 /etc/systemd/system/...）
    if "/" in name:
        name = name.rsplit("/", 1)[-1]
    # 去掉 .service 后缀（service / socket / timer 等保持原名）
    if name.endswith(".service"):
        name = name[: -len(".service")]
    return name


class ProcessManager:
    def __init__(self, mode="systemd", executor: Executor = None):
        self.executor = executor or LocalExecutor()
        if is_windows():
            # Windows 面板管理远程 Linux 主机时，调用方显式要求 systemd 则保留 systemd 能力，
            # 不再因后端跑在 Windows 上就把远程 systemd 单元误判为进程类服务。
            # 本地 Windows 未显式要求或目标非远程时，仍降级为 subprocess。
            if mode == "systemd" and self.executor.is_remote():
                self.mode = "systemd"
            else:
                self.mode = "subprocess"
        else:
            self.mode = mode

    def resolve_unit(self, service_name, systemd_unit=None):
        return normalize_unit_name(systemd_unit or service_name)

    def start_service(self, service_name, start_command, deploy_path, env_vars=None,
                      systemd_unit=None, manage_unit_file=True, install_mode="source", source="panel"):
        if install_mode == "docker":
            return self._start_docker(deploy_path, start_command, source, systemd_unit)
        unit = self.resolve_unit(service_name, systemd_unit)
        if self.mode == "systemd" and not self.executor.is_remote() and self.executor.has_systemd():
            return self._start_systemd(
                unit, start_command, deploy_path, env_vars,
                manage_unit_file=bool(manage_unit_file),
            )
        else:
            return self._start_subprocess(service_name, start_command, deploy_path, env_vars)

    def stop_service(self, service_name, pid=None, systemd_unit=None, deploy_path=None, install_mode="source", source="panel"):
        if install_mode == "docker":
            return self._stop_docker(deploy_path, source, systemd_unit)
        unit = self.resolve_unit(service_name, systemd_unit)
        if self.mode == "systemd" and not self.executor.is_remote() and self.executor.has_systemd():
            return self._stop_systemd(unit)
        else:
            return self._stop_subprocess(pid, unit, deploy_path)

    def get_status(self, service_name, pid=None, systemd_unit=None, deploy_path=None, install_mode="source", source="panel"):
        if install_mode == "docker":
            return self._status_docker(deploy_path, source, systemd_unit)
        unit = self.resolve_unit(service_name, systemd_unit)
        if self.mode == "systemd" and not self.executor.is_remote() and self.executor.has_systemd():
            return self._status_systemd(unit)
        else:
            return self._status_subprocess(pid, unit, deploy_path)

    def get_logs(self, service_name, deploy_path, systemd_unit, install_mode="source", source="panel"):
        if install_mode == "docker":
            if source == "docker_import":
                r = self.executor.exec_sync(f"docker logs --tail=100 {systemd_unit}", cwd=deploy_path or None)
            else:
                r = self.executor.exec_sync("docker compose logs --tail=100", cwd=deploy_path or None)
            return r["stdout"] if r["exit_code"] == 0 else "获取 Docker 日志失败:\n" + r["stderr"]
        elif self.mode == "systemd" and self.executor.has_systemd():
            unit = self.resolve_unit(service_name, systemd_unit)
            r = self.executor.exec_sync(f"journalctl -u {unit}.service -n 100 --no-pager")
            if r["exit_code"] == 0 and r["stdout"].strip():
                return r["stdout"]
            log_dir = os.path.join(deploy_path, "logs") if deploy_path else "logs"
            log_file = os.path.join(log_dir, f"{service_name}.log")
            content = self.executor.read_file(log_file)
            if content:
                return "\n".join(content.splitlines()[-100:])
            return r["stdout"] if r["exit_code"] == 0 else "获取 systemd 日志失败:\n" + r["stderr"]
        else:
            log_dir = os.path.join(deploy_path, "logs") if deploy_path else "logs"
            log_file = os.path.join(log_dir, f"{service_name}.log")
            content = self.executor.read_file(log_file)
            if content:
                lines = content.splitlines()
                return "\n".join(lines[-100:])
            if self.executor.is_remote() and self.executor.has_systemd():
                r = self.executor.exec_sync(f"journalctl -u {service_name}.service -n 100 --no-pager 2>/dev/null || tail -100 /var/log/{service_name}.log 2>/dev/null || echo '暂无日志'")
                return r["stdout"] if r["exit_code"] == 0 else "暂不支持获取进程日志"
            return "目标主机无 systemd，无法使用 journalctl 查看日志，请自行查看进程日志文件。"

    def _start_docker(self, deploy_path, start_command, source="panel", systemd_unit=None):
        if source == "docker_import" and systemd_unit:
            cmd = start_command if start_command else f"docker start {systemd_unit}"
        else:
            cmd = start_command if start_command else "docker compose up -d"
        r = self.executor.exec_sync(cmd, cwd=deploy_path or None)
        if r["exit_code"] == 0:
            return None, "running"
        return None, "error"

    def _stop_docker(self, deploy_path, source="panel", systemd_unit=None):
        if source == "docker_import" and systemd_unit:
            r = self.executor.exec_sync(f"docker stop {systemd_unit}", cwd=deploy_path or None)
        else:
            r = self.executor.exec_sync("docker compose down", cwd=deploy_path or None)
        return r["exit_code"] == 0

    def _status_docker(self, deploy_path, source="panel", systemd_unit=None):
        if source == "docker_import" and systemd_unit:
            r = self.executor.exec_sync(f"docker inspect --format '{{{{.State.Status}}}}' {systemd_unit}")
            if r["exit_code"] == 0 and r["stdout"].strip() == "running":
                return None, "running"
            return None, "stopped"
        r = self.executor.exec_sync("docker compose ps --format json", cwd=deploy_path or None)
        if r["exit_code"] == 0 and r["stdout"].strip() and r["stdout"].strip() != "[]":
            return None, "running"
        return None, "stopped"

    def unit_exists(self, unit_name, user: bool = False):
        # P0-1/P0-5: 允许远程 SSH 执行器直接 `systemctl cat <unit>.service` 判断单元是否存在，
        #            不再因 is_remote() 而禁用；P0-5 额外支持 --user 用户级单元回退探测。
        if is_windows() or self.mode != "systemd":
            return False
        unit = normalize_unit_name(unit_name)
        scope = "--user " if user else ""
        r = self.executor.exec_sync(f"systemctl {scope}cat {unit}.service", 10)
        if r["exit_code"] == 0:
            return True
        # 系统级未命中时，若尚未尝试过用户级单元，则再探一次
        if not user:
            r2 = self.executor.exec_sync(f"systemctl --user cat {unit}.service", 10)
            if r2["exit_code"] == 0:
                return True
        return False

    def parse_systemd_unit(self, unit_name, user: bool = False):
        # P0-1/P0-5: 允许远程 SSH 执行器直接 `systemctl show` 解析单元，不再因 is_remote 而禁用；
        #            P0-5 额外探测 LoadState=not-found（systemctl show 对幽灵单元仍返回 exit 0），
        #            并支持 --user 用户级单元回退。
        if is_windows() or self.mode != "systemd":
            return None
        unit = normalize_unit_name(unit_name)
        scope = "--user " if user else ""
        r = self.executor.exec_sync(
            f"systemctl {scope}show {unit}.service -p Id -p LoadState -p FragmentPath -p WorkingDirectory -p ExecStart -p MainPID -p ActiveState -p Description -p UnitFileState",
            15,
        )
        if r["exit_code"] != 0:
            # 系统级失败且尚未尝试用户级 → 再探一次
            if not user:
                return self.parse_systemd_unit(unit, user=True)
            return None
        props = {}
        for line in r["stdout"].splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                props[k] = v
        # P0-5：systemctl show 对不存在的单元仍返回 exit 0，但 LoadState=not-found。
        #        必须在此识别，否则会误把幽灵单元当作可接管服务。
        if (props.get("LoadState") or "").strip() == "not-found":
            if not user:
                return self.parse_systemd_unit(unit, user=True)
            return None

        exec_start = props.get("ExecStart", "") or ""
        start_command = ""
        if "argv[]=" in exec_start:
            part = exec_start.split("argv[]=", 1)[1]
            start_command = part.split(";", 1)[0].strip()
        elif exec_start.startswith("{ path="):
            try:
                path_part = exec_start.split("path=", 1)[1].split(";", 1)[0].strip()
                start_command = path_part
            except Exception:
                start_command = exec_start

        workdir = (props.get("WorkingDirectory") or "").strip()
        if workdir in ("", "/"):
            workdir = ""

        active = (props.get("ActiveState") or "").strip()
        main_pid = 0
        try:
            main_pid = int((props.get("MainPID") or "0").strip() or "0")
        except ValueError:
            main_pid = 0

        status = "running" if active == "active" and main_pid > 0 else (
            "running" if active == "active" else "stopped"
        )
        if active == "failed":
            status = "error"

        return {
            "unit_name": unit,
            "fragment_path": props.get("FragmentPath") or "",
            "description": props.get("Description") or "",
            "deploy_path": workdir,
            "start_command": start_command,
            "pid": main_pid if main_pid > 0 else None,
            "status": status,
            "active_state": active,
            "unit_file_state": props.get("UnitFileState") or "",
        }

    def list_systemd_units(self, user_only=False):
        # P0-1: 允许远程 SSH 执行器直接 `systemctl list-unit-files` 列举单元，不再因 is_remote 而禁用。
        if is_windows() or self.mode != "systemd":
            return []
        r = self.executor.exec_sync(
            "systemctl list-unit-files --type=service --no-pager --no-legend", 30
        )
        if r["exit_code"] != 0:
            return []

        system_blocklist_prefix = (
            "systemd-", "dbus", "getty@", "user@", "snap-", "apt-",
            "cron", "rsyslog", "ssh", "ufw", "apparmor", "console-",
            "emergency", "rescue", "kmod-", "modprobe", "udev",
            "networkd", "NetworkManager", "polkit", "accounts-",
            "bluetooth", "ModemManager", "packagekit", "unattended",
            "cloud-", "multipath", "lvm2", "mdmonitor", "irqbalance",
            "fwupd", "gdm", "lightdm", "plymouth", "open-vm",
        )

        units = []
        for line in r["stdout"].splitlines():
            parts = line.split()
            if not parts:
                continue
            unit_file = parts[0]
            state = parts[1] if len(parts) > 1 else ""
            if not unit_file.endswith(".service"):
                continue
            name = unit_file[: -len(".service")]
            if "@" in name and name.endswith("@"):
                continue
            low = name.lower()
            if any(low.startswith(p.lower()) for p in system_blocklist_prefix):
                continue
            if low in ("systemd", "sysstat", "man-db", "logrotate", "motd-news"):
                continue
            units.append({"unit_name": name, "unit_file": unit_file, "unit_file_state": state})

        enriched = []
        for u in units[:200]:
            parsed = self.parse_systemd_unit(u["unit_name"])
            if parsed:
                u.update({
                    "deploy_path": parsed.get("deploy_path") or "",
                    "start_command": parsed.get("start_command") or "",
                    "status": parsed.get("status") or "stopped",
                    "description": parsed.get("description") or "",
                    "pid": parsed.get("pid"),
                })
            else:
                u.update({
                    "deploy_path": "", "start_command": "",
                    "status": "unknown", "description": "", "pid": None,
                })
            enriched.append(u)
        return enriched

    def _create_systemd_service_file(self, service_name, start_command, deploy_path, env_vars):
        env_str = ""
        if env_vars:
            for k, v in env_vars.items():
                env_str += f"Environment=\"{k}={v}\"\n"

        service_content = f"""[Unit]
Description={service_name} Service
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory={deploy_path}
ExecStart={start_command}
{env_str}
Restart=on-failure

[Install]
WantedBy=multi-user.target
"""
        service_file_path = f"/etc/systemd/system/{service_name}.service"
        ok = self.executor.write_file(service_file_path, service_content)
        if ok:
            self.executor.exec_sync("systemctl daemon-reload")
            return True
        return False

    def _start_systemd(self, service_name, start_command, deploy_path, env_vars, manage_unit_file=True):
        unit_path = f"/etc/systemd/system/{service_name}.service"
        has_unit = self.unit_exists(service_name)

        if manage_unit_file:
            if not has_unit:
                if not start_command or not deploy_path:
                    return None, "error"
                self._create_systemd_service_file(service_name, start_command, deploy_path, env_vars)
            elif not self.executor.path_exists(unit_path):
                pass
        else:
            if not has_unit:
                return None, "error"

        r = self.executor.exec_sync(f"systemctl start {service_name}")
        if r["exit_code"] != 0:
            return None, "error"
        self.executor.exec_sync(f"systemctl enable {service_name}")
        r2 = self.executor.exec_sync(f"systemctl show -p MainPID {service_name}")
        try:
            pid = int(r2["stdout"].split("=")[1].strip())
        except Exception:
            pid = None
        if pid == 0:
            pid = None
        return pid, "running"

    def _stop_systemd(self, service_name):
        r = self.executor.exec_sync(f"systemctl stop {service_name}")
        return r["exit_code"] == 0

    def _status_systemd(self, service_name):
        r = self.executor.exec_sync(f"systemctl is-active {service_name}")
        if r["stdout"].strip() == "active":
            r2 = self.executor.exec_sync(f"systemctl show -p MainPID {service_name}")
            try:
                pid_str = r2["stdout"].split("=")[1].strip()
                pid = int(pid_str) if pid_str.isdigit() else None
            except Exception:
                pid = None
            if pid == 0:
                pid = None
            return pid, "running"
        return None, "stopped"

    def _start_subprocess(self, service_name, start_command, deploy_path, env_vars):
        if self.executor.is_remote():
            env_str = ""
            if env_vars:
                for k, v in env_vars.items():
                    env_str += f"export {k}='{v}'; "
            log_dir = os.path.join(deploy_path, "logs") if deploy_path else "logs"
            self.executor.makedirs(log_dir)
            log_file = os.path.join(log_dir, f"{service_name}.log")
            full_cmd = f"{env_str}cd {deploy_path} && nohup {start_command} >> {log_file} 2>&1 & echo $!"
            r = self.executor.exec_sync(full_cmd, timeout=15)
            if r["exit_code"] == 0 and r["stdout"].strip().isdigit():
                return int(r["stdout"].strip()), "running"
            return None, "error"
        else:
            try:
                import psutil as _psutil
                env = os.environ.copy()
                if env_vars:
                    env.update(env_vars)
                log_dir = os.path.join(deploy_path, "logs") if deploy_path else "logs"
                if not os.path.isabs(log_dir):
                    log_dir = os.path.abspath(log_dir)
                os.makedirs(log_dir, exist_ok=True)
                log_file = os.path.join(log_dir, f"{service_name}.log")
                out_f = open(log_file, "a", encoding="utf-8")
                out_f.write(f"\n--- Starting Service: {service_name} ---\n")
                process = subprocess.Popen(
                    start_command, cwd=deploy_path, env=env, shell=True,
                    stdout=out_f, stderr=subprocess.STDOUT,
                )
                return process.pid, "running"
            except Exception as e:
                logger.error(f"启动子进程失败: {e}")
                return None, "error"

    def _stop_subprocess(self, pid, unit=None, deploy_path=None):
        if self.executor.is_remote():
            if unit:
                r = self.executor.exec_sync(f"pkill -f '{unit}'")
                return r["exit_code"] == 0
            if pid:
                return self.executor.kill_process(pid)
            return False
        else:
            if not pid:
                return False
            try:
                import psutil as _psutil
                parent = _psutil.Process(pid)
                for child in parent.children(recursive=True):
                    child.kill()
                parent.kill()
                return True
            except Exception:
                return True

    def _status_subprocess(self, pid, unit=None, deploy_path=None):
        if self.executor.is_remote():
            if pid:
                info = self.executor.get_process_info(pid)
                if info:
                    return pid, "running"
            if unit:
                r = self.executor.exec_sync(f"pgrep -f '{unit}'")
                if r["exit_code"] == 0 and r["stdout"].strip():
                    new_pid = int(r["stdout"].strip().split("\n")[0])
                    return new_pid, "running"
            return None, "stopped"
        else:
            if not pid:
                return None, "stopped"
            try:
                import psutil as _psutil
                p = _psutil.Process(pid)
                if p.status() in [_psutil.STATUS_ZOMBIE, _psutil.STATUS_DEAD]:
                    return None, "stopped"
                return pid, "running"
            except Exception:
                return None, "stopped"


process_manager = ProcessManager()
