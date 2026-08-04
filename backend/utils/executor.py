import asyncio
import locale
import os
import shlex
import subprocess
import logging
import sys
import threading
import time
import paramiko

from .encoding import decode_bytes

logging.getLogger("paramiko").setLevel(logging.WARNING)

_local_encoding = "utf-8"
if sys.platform == "win32":
    try:
        _local_encoding = locale.getpreferredencoding() or "gbk"
    except Exception:
        _local_encoding = "gbk"

logger = logging.getLogger(__name__)

_executor_cache = {}
_executor_cache_lock = threading.Lock()


class Executor:
    def exec_sync(self, cmd: str, timeout: int = 30, cwd: str = None, use_sudo: bool = True) -> dict:
        raise NotImplementedError

    async def exec_async(self, cmd: str, timeout: int = 30, cwd: str = None, use_sudo: bool = True) -> dict:
        raise NotImplementedError

    def read_file(self, path: str) -> str:
        raise NotImplementedError

    def write_file(self, path: str, content: str) -> bool:
        raise NotImplementedError

    def list_dir(self, path: str) -> list:
        raise NotImplementedError

    def path_exists(self, path: str) -> bool:
        raise NotImplementedError

    def is_dir(self, path: str) -> bool:
        raise NotImplementedError

    def makedirs(self, path: str) -> bool:
        raise NotImplementedError

    def remove(self, path: str) -> bool:
        raise NotImplementedError

    def rmtree(self, path: str) -> bool:
        raise NotImplementedError

    def chmod(self, path: str, mode: int) -> bool:
        raise NotImplementedError

    def get_network_connections(self) -> list:
        raise NotImplementedError

    def kill_process(self, pid: int) -> bool:
        raise NotImplementedError

    def get_process_info(self, pid: int) -> dict:
        raise NotImplementedError

    def upload_file(self, local_path: str, remote_path: str) -> bool:
        raise NotImplementedError

    def download_file(self, remote_path: str, local_path: str) -> bool:
        raise NotImplementedError

    def put_file(self, remote_path: str, local_path: str) -> bool:
        """将本机 local_path 资源推送到目标机 remote_path（为资源派发做的最小扩展）。

        参数顺序与既有 upload_file(local, remote) 相反，按团队约定使用 put_file(remote, local)。
        """
        raise NotImplementedError

    def is_remote(self) -> bool:
        return False

    def has_systemd(self) -> bool:
        """探测目标机是否可用 systemd（统一供部署/启停前判断）。

        判定：`/run/systemd/system` 目录存在且 `systemctl` 命令可用。
        Windows 本机或容器内通常不可用，应降级 nohup/直接拉起。
        """
        raise NotImplementedError


class LocalExecutor(Executor):
    def exec_sync(self, cmd: str, timeout: int = 30, cwd: str = None, use_sudo: bool = True) -> dict:
        try:
            res = subprocess.run(
                cmd, shell=True, capture_output=True,
                timeout=timeout, cwd=cwd or None,
            )
            return {
                "stdout": decode_bytes(res.stdout, _local_encoding),
                "stderr": decode_bytes(res.stderr, _local_encoding),
                "exit_code": res.returncode,
            }
        except subprocess.TimeoutExpired:
            return {"stdout": "", "stderr": f"命令超时 ({timeout}s)", "exit_code": -1}
        except Exception as e:
            return {"stdout": "", "stderr": str(e), "exit_code": -1}

    async def exec_async(self, cmd: str, timeout: int = 30, cwd: str = None, use_sudo: bool = True) -> dict:
        try:
            proc = await asyncio.create_subprocess_shell(
                cmd, stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE, cwd=cwd or None,
            )
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
            return {
                "stdout": decode_bytes(stdout, _local_encoding),
                "stderr": decode_bytes(stderr, _local_encoding),
                "exit_code": proc.returncode,
            }
        except asyncio.TimeoutError:
            try:
                proc.kill()
            except Exception:
                pass
            return {"stdout": "", "stderr": f"命令超时 ({timeout}s)", "exit_code": -1}
        except Exception as e:
            return {"stdout": "", "stderr": str(e), "exit_code": -1}

    def read_file(self, path: str) -> str:
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as f:
                return f.read()
        except Exception:
            return ""

    def write_file(self, path: str, content: str) -> bool:
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                f.write(content)
            return True
        except Exception:
            return False

    def list_dir(self, path: str) -> list:
        try:
            return os.listdir(path)
        except Exception:
            return []

    def path_exists(self, path: str) -> bool:
        return os.path.exists(path)

    def is_dir(self, path: str) -> bool:
        return os.path.isdir(path)

    def makedirs(self, path: str) -> bool:
        try:
            os.makedirs(path, exist_ok=True)
            return True
        except Exception:
            return False

    def remove(self, path: str) -> bool:
        try:
            os.remove(path)
            return True
        except Exception:
            return False

    def rmtree(self, path: str) -> bool:
        try:
            import shutil
            shutil.rmtree(path, ignore_errors=True)
            return True
        except Exception:
            return False

    def chmod(self, path: str, mode: int) -> bool:
        try:
            os.chmod(path, mode)
            return True
        except Exception:
            return False

    def get_network_connections(self) -> list:
        try:
            import psutil
            conns = psutil.net_connections(kind="inet")
            result = []
            for c in conns:
                result.append({
                    "fd": c.fd, "family": c.family, "type": c.type,
                    "laddr": {"ip": c.laddr.ip, "port": c.laddr.port} if c.laddr else None,
                    "raddr": {"ip": c.raddr.ip, "port": c.raddr.port} if c.raddr else None,
                    "status": c.status, "pid": c.pid,
                })
            return result
        except Exception:
            return []

    def kill_process(self, pid: int) -> bool:
        try:
            import psutil
            p = psutil.Process(pid)
            p.kill()
            return True
        except Exception:
            return False

    def get_process_info(self, pid: int) -> dict:
        try:
            import psutil
            p = psutil.Process(pid)
            return {
                "pid": p.pid, "name": p.name(), "status": p.status(),
                "cpu_percent": p.cpu_percent(), "memory_info": p.memory_info()._asdict(),
            }
        except Exception:
            return {}

    def upload_file(self, local_path: str, remote_path: str) -> bool:
        try:
            import shutil
            os.makedirs(os.path.dirname(remote_path), exist_ok=True)
            shutil.copy2(local_path, remote_path)
            return True
        except Exception:
            return False

    def download_file(self, remote_path: str, local_path: str) -> bool:
        try:
            import shutil
            os.makedirs(os.path.dirname(local_path), exist_ok=True)
            shutil.copy2(remote_path, local_path)
            return True
        except Exception:
            return False

    def put_file(self, remote_path: str, local_path: str) -> bool:
        """本机模式下，资源派发即本地拷贝（remote_path 即为目标机本地路径）。"""
        try:
            import shutil
            os.makedirs(os.path.dirname(remote_path), exist_ok=True)
            shutil.copy2(local_path, remote_path)
            return True
        except Exception as e:
            logger.error(f"本地资源派发失败: {e}")
            return False

    def is_remote(self) -> bool:
        return False

    def has_systemd(self) -> bool:
        # Windows 本机无 systemd；类 Unix 检查 /run/systemd/system 与 systemctl
        if sys.platform == "win32":
            return False
        try:
            check = (
                "[ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1 "
                "&& echo SYSTEMD_OK || echo NO_SYSTEMD"
            )
            r = subprocess.run(check, shell=True, capture_output=True, timeout=10)
            out = decode_bytes(r.stdout).strip()
            return "SYSTEMD_OK" in out
        except Exception:
            return False


class RemoteExecutor(Executor):
    _conn_semaphore = threading.Semaphore(5)

    def __init__(self, host: str, port: int = 22, username: str = "root",
                 password: str = None, private_key: str = None, auto_sudo: bool = True):
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.private_key = private_key
        self.auto_sudo = auto_sudo
        self._sudo_info = None
        self._client = None
        self._client_lock = threading.Lock()
        self._client_last_used = 0
        self._sftp = None

    def _create_client(self) -> paramiko.SSHClient:
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        if self.private_key:
            key = paramiko.RSAKey.from_private_key_file(self.private_key)
            client.connect(hostname=self.host, port=self.port, username=self.username, pkey=key, timeout=10, banner_timeout=10)
        else:
            client.connect(hostname=self.host, port=self.port, username=self.username, password=self.password, timeout=10, banner_timeout=10)
        return client

    def _get_client(self) -> paramiko.SSHClient:
        with self._client_lock:
            if self._client is not None:
                try:
                    transport = self._client.get_transport()
                    if transport and transport.is_active():
                        self._client_last_used = time.time()
                        return self._client
                except Exception:
                    pass
                try:
                    self._client.close()
                except Exception:
                    pass
                self._client = None
                self._sftp = None
            try:
                self._client = self._create_client()
                self._client_last_used = time.time()
            except Exception as e:
                logger.error(f"SSH 连接失败 {self.host}: {e}")
                raise
            return self._client

    def _get_sftp(self):
        if self._sftp is not None:
            try:
                self._sftp.stat(".")
                return self._sftp
            except Exception:
                self._sftp = None
        client = self._get_client()
        self._sftp = client.open_sftp()
        return self._sftp

    def _invalidate_client(self):
        with self._client_lock:
            if self._client is not None:
                try:
                    self._client.close()
                except Exception:
                    pass
                self._client = None
                self._sftp = None

    def _detect_sudo(self) -> dict:
        if self._sudo_info is not None:
            return self._sudo_info
        try:
            whoami = self.exec_sync("whoami", 10, use_sudo=False).get("stdout", "").strip()
            if whoami == "root":
                self._sudo_info = {"can_sudo": True, "current_user": "root", "sudo_method": "root"}
                return self._sudo_info
            r = self.exec_sync("sudo -n true 2>/dev/null && echo 'SUDO_''NOPASSWD' || echo 'SUDO_''NEED_PASS'", 10, use_sudo=False)
            if "SUDO_NOPASSWD" in r.get("stdout", ""):
                self._sudo_info = {"can_sudo": True, "current_user": whoami, "sudo_method": "nopasswd"}
            elif self.password:
                r2 = self.exec_sync(f"echo '{self.password}' | sudo -S true 2>/dev/null && echo 'SUDO_''WITH_PASS' || echo 'SUDO_''FAIL'", 10, use_sudo=False)
                if "SUDO_WITH_PASS" in r2.get("stdout", ""):
                    self._sudo_info = {"can_sudo": True, "current_user": whoami, "sudo_method": "password"}
                else:
                    self._sudo_info = {"can_sudo": False, "current_user": whoami, "sudo_method": "none"}
            else:
                self._sudo_info = {"can_sudo": False, "current_user": whoami, "sudo_method": "none"}
        except Exception:
            self._sudo_info = {"can_sudo": False, "current_user": "unknown", "sudo_method": "none"}
        return self._sudo_info

    def _maybe_sudo(self, cmd: str) -> str:
        if not self.auto_sudo:
            return cmd
        info = self._detect_sudo()
        if info.get("current_user") == "root":
            return cmd
        if not info.get("can_sudo"):
            return cmd
        method = info.get("sudo_method", "none")
        if method == "nopasswd":
            if " && " in cmd or " || " in cmd or " ; " in cmd:
                import shlex
                return f"sudo bash -c {shlex.quote(cmd)}"
            return f"sudo {cmd}"
        if method == "password" and self.password:
            if " && " in cmd or " || " in cmd or " ; " in cmd:
                import shlex
                return f"echo '{self.password}' | sudo -S bash -c {shlex.quote(cmd)}"
            return f"echo '{self.password}' | sudo -S {cmd}"
        return cmd

    def exec_sync(self, cmd: str, timeout: int = 30, cwd: str = None, use_sudo: bool = True, retries: int = 1) -> dict:
        if cwd:
            cmd = f"cd {cwd} && {cmd}"
        if use_sudo:
            cmd = self._maybe_sudo(cmd)
        last_err = None
        for attempt in range(retries + 1):
            RemoteExecutor._conn_semaphore.acquire()
            try:
                client = self._get_client()
                stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
                exit_code = stdout.channel.recv_exit_status()
                out = decode_bytes(stdout.read())
                err = decode_bytes(stderr.read())
                if err: err = f"[DEBUG CMD: {cmd}]\n" + err
                return {"stdout": out, "stderr": err, "exit_code": exit_code}
            except Exception as e:
                last_err = e
                self._invalidate_client()
                if attempt < retries:
                    time.sleep(1)
            finally:
                RemoteExecutor._conn_semaphore.release()
        return {"stdout": "", "stderr": f"命令执行失败(已重试{retries}次): {last_err}", "exit_code": -1}

    async def exec_async(self, cmd: str, timeout: int = 30, cwd: str = None, use_sudo: bool = True) -> dict:
        return await asyncio.to_thread(self.exec_sync, cmd, timeout, cwd, use_sudo)

    def read_file(self, path: str) -> str:
        r = self.exec_sync(f"cat {shlex.quote(path)}", 15)
        return r["stdout"] if r["exit_code"] == 0 else ""

    def write_file(self, path: str, content: str) -> bool:
        try:
            sftp = self._get_sftp()
            dirname = os.path.dirname(path).replace("\\", "/")
            if dirname:
                self.exec_sync(f"mkdir -p {shlex.quote(dirname)}", 10, use_sudo=False)
            with sftp.file(path, "w") as f:
                f.write(content)
            return True
        except Exception:
            try:
                escaped = content.replace("'", "'\\''")
                r = self.exec_sync(f"echo '{escaped}' > {shlex.quote(path)}", 15)
                return r["exit_code"] == 0
            except Exception:
                return False

    def list_dir(self, path: str) -> list:
        r = self.exec_sync(f"ls -1 {shlex.quote(path)}", 10)
        if r["exit_code"] == 0:
            return [x for x in r["stdout"].strip().split("\n") if x.strip()]
        return []

    def path_exists(self, path: str) -> bool:
        r = self.exec_sync(f"test -e {shlex.quote(path)} && echo YES || echo NO", 10)
        return "YES" in r.get("stdout", "")

    def is_dir(self, path: str) -> bool:
        r = self.exec_sync(f"test -d {shlex.quote(path)} && echo YES || echo NO", 10)
        return "YES" in r.get("stdout", "")

    def makedirs(self, path: str) -> bool:
        r = self.exec_sync(f"mkdir -p {shlex.quote(path)}", 10)
        return r["exit_code"] == 0

    def remove(self, path: str) -> bool:
        r = self.exec_sync(f"rm -f {shlex.quote(path)}", 10)
        return r["exit_code"] == 0

    def rmtree(self, path: str) -> bool:
        r = self.exec_sync(f"rm -rf {shlex.quote(path)}", 30, use_sudo=True)
        return r["exit_code"] == 0

    def chmod(self, path: str, mode: int) -> bool:
        r = self.exec_sync(f"chmod {oct(mode)[2:]} {shlex.quote(path)}", 10)
        return r["exit_code"] == 0

    def get_network_connections(self) -> list:
        r = self.exec_sync("ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null", 10)
        if r["exit_code"] != 0:
            return []
        result = []
        lines = r["stdout"].strip().split("\n")
        for line in lines[1:]:
            parts = line.split()
            if len(parts) < 4:
                continue
            addr = parts[3]
            try:
                ip, port_str = addr.rsplit(":", 1)
                port = int(port_str)
                pid = None
                if len(parts) > 5 and "pid=" in parts[-1]:
                    pid_str = parts[-1].split("pid=")[-1].split(",")[0].split(")")[0]
                    pid = int(pid_str) if pid_str.isdigit() else None
                result.append({
                    "laddr": {"ip": ip, "port": port},
                    "status": "LISTEN",
                    "pid": pid,
                })
            except Exception:
                continue
        return result

    def kill_process(self, pid: int) -> bool:
        r = self.exec_sync(f"kill -9 {pid}", 10, use_sudo=True)
        return r["exit_code"] == 0

    def get_process_info(self, pid: int) -> dict:
        r = self.exec_sync(f"ps -p {pid} -o pid,comm,state,%mem,rss --no-headers", 10)
        if r["exit_code"] != 0:
            return {}
        parts = r["stdout"].strip().split()
        if len(parts) < 5:
            return {}
        return {
            "pid": int(parts[0]) if parts[0].isdigit() else pid,
            "name": parts[1],
            "status": parts[2],
            "memory_percent": float(parts[3]) if parts[3] != "?" else 0,
            "memory_rss": int(parts[4]) if parts[4].isdigit() else 0,
        }

    def upload_file(self, local_path: str, remote_path: str) -> bool:
        try:
            sftp = self._get_sftp()
            dirname = os.path.dirname(remote_path).replace("\\", "/")
            if dirname:
                self.exec_sync(f"mkdir -p {dirname}", 10, use_sudo=False)
            sftp.put(local_path, remote_path)
            return True
        except Exception as e:
            logger.error(f"SFTP 上传失败: {e}")
            return False

    def download_file(self, remote_path: str, local_path: str) -> bool:
        try:
            sftp = self._get_sftp()
            os.makedirs(os.path.dirname(local_path), exist_ok=True)
            sftp.get(remote_path, local_path)
            return True
        except Exception as e:
            logger.error(f"SFTP 下载失败: {e}")
            return False

    def put_file(self, remote_path: str, local_path: str) -> bool:
        """经 SFTP 把本机 local_path 推送到目标机 remote_path（资源派发）。"""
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

    def close(self):
        with self._client_lock:
            if self._client is not None:
                try:
                    self._client.close()
                except Exception:
                    pass
                self._client = None
                self._sftp = None

    def is_remote(self) -> bool:
        return True

    def has_systemd(self) -> bool:
        try:
            r = self.exec_sync(
                "[ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1 "
                "&& echo SYSTEMD_OK || echo NO_SYSTEMD",
                timeout=10,
            )
            return "SYSTEMD_OK" in (r.get("stdout") or "")
        except Exception:
            return False


def get_executor(server_id: int = None, db=None) -> Executor:
    if server_id is None:
        return LocalExecutor()
    with _executor_cache_lock:
        if server_id in _executor_cache:
            cached = _executor_cache[server_id]
            try:
                if cached._client is not None:
                    transport = cached._client.get_transport()
                    if transport and transport.is_active():
                        return cached
            except Exception:
                pass
            try:
                cached.close()
            except Exception:
                pass
        from ..models import RemoteServer
        server = db.query(RemoteServer).filter(RemoteServer.id == server_id).first()
        if not server:
            raise ValueError(f"远程服务器 ID {server_id} 不存在")
        ex = RemoteExecutor(
            host=server.host, port=server.port, username=server.username,
            password=server.password, private_key=server.private_key,
        )
        _executor_cache[server_id] = ex
        return ex


def cleanup_executors(max_idle_seconds: int = 300):
    now = time.time()
    with _executor_cache_lock:
        to_remove = []
        for sid, ex in _executor_cache.items():
            if now - ex._client_last_used > max_idle_seconds:
                ex.close()
                to_remove.append(sid)
        for sid in to_remove:
            del _executor_cache[sid]
