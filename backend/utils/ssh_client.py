"""SSH 连接工厂 + 统一错误类型。

集中 SSH 认证（密码 / 私钥）、超时、`AutoAddPolicy`、`keepalive`；
连接 / 认证失败统一抛 `SSHConnectionError(msg)`，msg 含 root 原因
（如 "Authentication failed" / "Connection refused" / "Timeout"），
便于前端精准提示，也供 `routes/servers.py`（ws/terminal）与 `executor.py` 复用，
避免各处在业务代码里散落 paramiko 连接逻辑。

设计约定（见架构文档 §8「SSH 连接统一入口」）：
- 禁止在 routes/servers.py 与 executor.py 各自 `paramiko.SSHClient()`；
  一律经 `create_ssh_client(...)`，失败抛 `SSHConnectionError`（含 root 原因）。
"""

import logging
import socket
from io import StringIO
from typing import Optional

import paramiko

logger = logging.getLogger(__name__)

# 抑制 paramiko 噪声日志（连接/认证细节由本模块统一记录）
logging.getLogger("paramiko").setLevel(logging.WARNING)


class SSHConnectionError(Exception):
    """SSH 连接 / 认证失败统一错误。

    Attributes:
        message: 已包含 root 原因的可读中文/英文混合信息，可直接展示给用户。
        cause: 原始底层异常（可选），便于排查。
    """

    def __init__(self, message: str, cause: Optional[Exception] = None):
        super().__init__(message)
        self.message = message
        self.cause = cause

    def __str__(self) -> str:
        return self.message


def _root_reason(e: Exception) -> str:
    """从 paramiko / socket 异常中提取可读的 root 原因。"""
    if isinstance(e, paramiko.AuthenticationException):
        return "Authentication failed（认证失败：用户名/密码或私钥不正确）"
    if isinstance(e, paramiko.SSHException):
        msg = str(e).lower()
        if "timeout" in msg or "timed out" in msg:
            return "Timeout（连接超时）"
        if "not reachable" in msg or "unreachable" in msg:
            return "Host unreachable（主机不可达）"
        return f"SSH 协议错误: {e}"
    if isinstance(e, socket.timeout):
        return "Timeout（连接超时）"
    if isinstance(e, ConnectionRefusedError):
        return "Connection refused（目标端口被拒绝，请确认 sshd 已启动）"
    if isinstance(e, (socket.error, OSError)):
        msg = str(e).lower()
        if "refused" in msg:
            return "Connection refused（目标端口被拒绝，请确认 sshd 已启动）"
        if "timeout" in msg or "timed out" in msg:
            return "Timeout（连接超时）"
        if "no route" in msg or "unreachable" in msg or "network is unreachable" in msg:
            return "Host unreachable（主机不可达）"
        if "getaddrinfo" in msg or "name or service not known" in msg or "nodename nor servname" in msg:
            return "DNS resolve failed（无法解析主机名）"
        return f"连接错误: {e}"
    # 其他（EOFError / 子类异常等）
    return f"{type(e).__name__}: {e}"


def _load_private_key_text(key_text: str) -> paramiko.PKey:
    """从私钥文本加载 paramiko PKey（依次尝试常见类型）。"""
    errors: list[str] = []
    for loader in (
        paramiko.RSAKey.from_private_key,
        paramiko.Ed25519Key.from_private_key,
        paramiko.ECDSAKey.from_private_key,
        paramiko.DSSKey.from_private_key,
    ):
        try:
            return loader(StringIO(key_text))
        except Exception as ex:  # noqa: BLE001
            errors.append(str(ex))
    raise SSHConnectionError(f"无法解析私钥: {'; '.join(errors)}")


def create_ssh_client(
    host: str,
    port: int = 22,
    username: str = "root",
    password: Optional[str] = None,
    private_key: Optional[str] = None,
    timeout: int = 10,
    banner_timeout: int = 30,
    keepalive: int = 30,
) -> paramiko.SSHClient:
    """构建并连接一个配置好的 paramiko SSHClient。

    Args:
        host: 目标主机 IP / 域名。
        port: SSH 端口（默认 22）。
        username: 登录用户名（默认 root）。
        password: 密码（auth_type=password 时）。
        private_key: 私钥。可为私钥文本（含换行）或私钥文件路径；auth_type=key 时使用。
        timeout: 连接超时（秒）。
        banner_timeout: SSH banner 超时（秒）。
        keepalive: 保活间隔（秒），默认 30。

    Returns:
        已成功建立的 paramiko.SSHClient（已设置 keepalive）。调用方负责 `client.close()`。

    Raises:
        SSHConnectionError: 任何连接/认证失败，msg 含 root 原因。
    """
    if not host or not isinstance(host, str) or not host.strip():
        raise SSHConnectionError("缺少目标主机 host")
    host = host.strip()
    username = username or "root"
    port = int(port or 22)

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    connect_kwargs: dict = {
        "hostname": host,
        "port": port,
        "username": username,
        "timeout": timeout,
        "banner_timeout": banner_timeout,
        "allow_agent": False,
        "look_for_keys": False,
    }

    if private_key:
        try:
            # 私钥文本（含换行）或文件路径皆可
            if "\n" in private_key or private_key.lstrip().startswith("-----BEGIN"):
                connect_kwargs["pkey"] = _load_private_key_text(private_key)
            else:
                connect_kwargs["key_filename"] = private_key
        except SSHConnectionError:
            raise
        except Exception as ke:  # noqa: BLE001
            raise SSHConnectionError(f"私钥加载失败: {_root_reason(ke)}", cause=ke)
    else:
        connect_kwargs["password"] = password

    try:
        client.connect(**connect_kwargs)
    except SSHConnectionError:
        raise
    except Exception as e:  # noqa: BLE001
        try:
            client.close()
        except Exception:
            pass
        raise SSHConnectionError(f"SSH 连接失败: {_root_reason(e)}", cause=e)

    # 设置保活，避免长连接被中间网络中断
    try:
        transport = client.get_transport()
        if transport is not None:
            transport.set_keepalive(keepalive)
    except Exception:  # noqa: BLE001
        pass

    return client
