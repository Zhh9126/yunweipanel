"""主机服务扫描（只读、无副作用）。

供 POST /api/services/scan-host 使用：对目标主机执行只读命令，
发现其上的 systemd 单元 / docker 容器 / 运行进程 / 监听端口 / 常见服务目录，
返回结构化清单供面板接管。所有输出均经 decode_bytes 解码，不会出现乱码。

每条发现都带有 ``source``（发现来源）与 ``confidence``（置信度）标签，
即便是不确定的候选也会列出，交由用户在勾选时自行判断。

扫描思路参考：
- 端口+进程关联（ss/netstat -tunlp）识别正在提供网络服务的服务
- systemctl list-unit-files 列出所有已注册单元（含未运行）
- systemctl list-units 列出当前运行/失败单元，叠加运行状态
- ps 过滤常见服务进程
- 扫描 /etc/init.d、/opt、/usr/lib/systemd/system 等常见服务目录，
  发现未被 systemctl 注册的遗留服务（SysV 脚本 / 独立部署目录）
- 内置常见端口映射库，辅助识别服务名与类型
"""

from __future__ import annotations

import json
import logging
import re
import shlex
from typing import Dict, List, Optional, Set

from .encoding import decode_bytes

logger = logging.getLogger(__name__)


# 常见服务端口映射（用于端口扫描时识别服务）
KNOWN_PORT_SERVICES: Dict[int, str] = {
    22: "ssh", 23: "telnet", 25: "smtp", 53: "dns", 80: "nginx",
    110: "pop3", 143: "imap", 443: "nginx", 3306: "mysql", 3389: "rdp",
    5432: "postgresql", 6379: "redis", 27017: "mongodb", 9200: "elasticsearch",
    9300: "elasticsearch", 11211: "memcached", 5672: "rabbitmq", 15672: "rabbitmq",
    9092: "kafka", 2181: "zookeeper", 8080: "tomcat", 8443: "tomcat",
    5000: "flask", 3000: "node", 8000: "django", 8081: "generic-http",
    10050: "zabbix-agent", 10051: "zabbix-server", 9000: "php-fpm",
}

# 常见服务进程关键字（用于进程扫描过滤）
KNOWN_SERVICE_PATTERNS = {
    "nginx": "nginx",
    "apache": "httpd",
    "httpd": "httpd",
    "mysql": "mysqld",
    "mariadb": "mysqld",
    "postgres": "postgres",
    "redis": "redis-server",
    "mongodb": "mongod",
    "elasticsearch": "elasticsearch",
    "java": "java",
    "node": "node",
    "python": "python",
    "php": "php",
    "tomcat": "java",
    "rabbitmq": "beam",
    "kafka": "kafka",
    "zookeeper": "java",
}

# 置信度排序，用于在去重时优先保留高置信度来源
_CONF_RANK = {"high": 3, "medium": 2, "low": 1}


def _conf_rank(confidence: str) -> int:
    """置信度 → 数值，便于去重比较。"""
    return _CONF_RANK.get(confidence, 0)


def _safe_exec(executor, cmd: str, timeout: int = 10) -> Dict[str, object]:
    try:
        r = executor.exec_sync(cmd, timeout=timeout)
        return {
            "stdout": decode_bytes(r.get("stdout", "")),
            "stderr": decode_bytes(r.get("stderr", "")),
            "exit_code": r.get("exit_code", -1),
        }
    except Exception as e:  # noqa: BLE001
        return {"stdout": "", "stderr": str(e), "exit_code": -1}


def _dir_exists(executor, path: str, timeout: int = 5) -> bool:
    """判断目标主机上某路径是否为目录（只读 test -d，无副作用）。"""
    if not path:
        return False
    r = _safe_exec(executor, f"test -d {shlex.quote(path)}", timeout=timeout)
    return r.get("exit_code") == 0


def _is_interesting_unit(unit_name: str) -> bool:
    """过滤掉系统内置单元，只保留用户可能关心的服务。"""
    if not unit_name.endswith(".service"):
        return False
    name = unit_name.replace(".service", "")
    skip_prefixes = (
        "systemd-", "sys-", "dev-", "proc-", "dbus-", "polkit-",
        "NetworkManager-", "wpa_supplicant", "ModemManager", "bluetooth",
        "rsyslog", "cron", "atd", "acpid", "accounts-daemon",
        "avahi-", "cups-", "colord", "fwupd", "geoclue",
        "gdm", "lightdm", "sddm", "plymouth", "snapd",
        "udisks2", "upower", "packagekit", "whoopsie",
        "systemd-", "tmpfiles",
    )
    return not name.startswith(skip_prefixes)


def scan_systemd(executor, timeout: int = 10) -> List[Dict[str, str]]:
    """扫描 systemd 单元（优先 list-unit-files 列出所有单元，再叠加运行状态）。"""
    services: List[Dict[str, str]] = []

    # 1. 列出所有已注册单元（含未运行）
    r = _safe_exec(
        executor,
        "systemctl list-unit-files --type=service --no-pager --no-legend 2>/dev/null",
        timeout=timeout,
    )
    unit_files: Set[str] = set()
    for line in (r.get("stdout") or "").splitlines():
        parts = line.split()
        if not parts:
            continue
        unit = parts[0]
        if _is_interesting_unit(unit):
            unit_files.add(unit)

    # 2. 列出当前运行/失败的单元，获取状态
    r = _safe_exec(
        executor,
        "systemctl list-units --type=service --no-pager --no-legend --output=json 2>/dev/null "
        "|| systemctl list-units --type=service --no-pager --no-legend",
        timeout=timeout,
    )
    running_states: Dict[str, str] = {}
    for line in (r.get("stdout") or "").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("{"):
            try:
                obj = json.loads(line)
                unit = obj.get("unit", "")
                if _is_interesting_unit(unit):
                    running_states[unit] = obj.get("active", "") or obj.get("sub", "")
            except Exception:
                pass
            continue
        parts = line.split()
        if len(parts) >= 4:
            unit = parts[0]
            if _is_interesting_unit(unit):
                running_states[unit] = parts[2] if len(parts) > 2 else ""

    # 合并：以 unit-files 为全集，叠加运行状态
    for unit in sorted(unit_files):
        name = unit.replace(".service", "")
        status = running_states.get(unit, "unknown")
        services.append({
            "name": name,
            "type": "systemd",
            "status": status,
            "pid": None,
            "command": "",
            "source": "systemctl",
            "confidence": "high",
        })

    # 去重
    seen = set()
    uniq: List[Dict[str, str]] = []
    for s in services:
        if s["name"] in seen:
            continue
        seen.add(s["name"])
        uniq.append(s)
    return uniq


def scan_docker(executor, timeout: int = 10) -> List[Dict[str, str]]:
    r = _safe_exec(executor, "docker ps -a --format '{{json .}}' 2>/dev/null", timeout=timeout)
    out = (r.get("stdout") or "").strip()
    containers: List[Dict[str, str]] = []
    if r.get("exit_code") != 0 or not out:
        return containers
    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except Exception:
            continue
        containers.append({
            "id": obj.get("ID"),
            "name": (obj.get("Names") or "").replace("/", ""),
            "type": "docker",
            "status": obj.get("State", ""),
            "pid": None,
            "command": obj.get("Image", ""),
            "source": "docker",
            "confidence": "high",
        })
    return containers


def scan_ports(executor, timeout: int = 10) -> List[Dict[str, str]]:
    """扫描监听端口（含 UDP），结合进程名和知名端口映射识别服务。

    使用 ``ss -tunlp`` / ``netstat -tunlp`` 以同时覆盖 TCP 与 UDP 监听；
    仅 ``-tl`` 会漏掉 UDP（如 DNS）服务，故加上 ``u``。
    """
    cmd = (
        "ss -tunlp 2>/dev/null || netstat -tunlp 2>/dev/null || "
        "ss -tunl 2>/dev/null || netstat -tunl 2>/dev/null"
    )
    r = _safe_exec(executor, cmd, timeout=timeout)
    out = (r.get("stdout") or "").strip()
    services: List[Dict[str, str]] = []
    seen_keys: Set[str] = set()

    for line in out.splitlines():
        line = line.strip()
        if not line or line.startswith(("State", "Proto", "Active")):
            continue
        # ss 输出：LISTEN 0  128  0.0.0.0:22  0.0.0.0:*  users:(("sshd",pid=1234,fd=3))
        # netstat 输出：tcp  0  0 0.0.0.0:22  0.0.0.0:*  LISTEN  1234/sshd
        port = None
        proc_name = ""
        pid = None

        # 优先从本地地址中取端口（ss/netstat 均为 地址:端口 形式）
        m = re.search(r"[:.](\d+)\s", line)
        if m:
            port = int(m.group(1))

        # 尝试匹配进程名 / pid
        # ss users:(("name",pid=1234,...))
        ss_m = re.search(r'users:\(\("([^"]+)",pid=(\d+)', line)
        if ss_m:
            proc_name = ss_m.group(1)
            pid = ss_m.group(2)
        else:
            # netstat: 1234/sshd
            ns_m = re.search(r"\s+(\d+)/(\S+)\s*$", line)
            if ns_m:
                pid = ns_m.group(1)
                proc_name = ns_m.group(2)

        if port is None:
            continue

        # 忽略常见系统端口（仅跳过公认底层服务，避免误伤业务端口）
        if port in {53, 123, 111, 2049, 631}:
            continue

        service_name = KNOWN_PORT_SERVICES.get(port, proc_name or f"port-{port}")
        key = f"{service_name}:{port}"
        if key in seen_keys:
            continue
        seen_keys.add(key)

        services.append({
            "name": service_name,
            "type": "process",
            "status": "running",
            "pid": pid,
            "command": f"{proc_name} (:{port})" if proc_name else f"listen :{port}",
            "port": port,
            "source": "端口监听",
            "confidence": "medium",
        })

    return services


def scan_process(executor, timeout: int = 10, limit: int = 50) -> List[Dict[str, str]]:
    r = _safe_exec(executor, "ps -eo pid,comm,args --no-headers 2>/dev/null || ps -A -o pid,comm,args", timeout=timeout)
    out = (r.get("stdout") or "").strip()
    procs: List[Dict[str, str]] = []
    skip_comm = {"", "ps", "bash", "sh", "systemd", "kthreadd", "ssh", "sshd", "init", "bash"}
    seen_pids: Set[str] = set()

    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split(None, 2)
        if len(parts) < 2:
            continue
        pid = parts[0]
        comm = parts[1]
        args = parts[2] if len(parts) > 2 else comm
        if pid in seen_pids or comm in skip_comm:
            continue
        seen_pids.add(pid)

        # 识别是否为常见服务进程
        matched_name = None
        for svc, pattern in KNOWN_SERVICE_PATTERNS.items():
            if pattern.lower() in comm.lower() or pattern.lower() in args.lower():
                matched_name = svc
                break

        name = matched_name or comm
        procs.append({
            "name": name,
            "type": "process",
            "status": "running",
            "pid": pid,
            "command": args,
            "source": "进程",
            "confidence": "low",
        })
        if len(procs) >= limit:
            break
    return procs


def scan_dirs(executor, timeout: int = 10) -> List[Dict[str, str]]:
    """扫描常见服务目录，发现可能未被 systemctl 注册的遗留服务。

    覆盖三类来源，每条结果附带 ``source`` 与 ``confidence`` 标签，
    即便是不确定的候选也全部列出，交由用户在勾选时判断：

    - ``/etc/init.d`` 下脚本 → source=init.d，confidence=medium
      （存在 SysV 脚本，多半是服务，但未必在运行）
    - ``/usr/lib/systemd/system`` 等目录下的 ``*.service`` 文件 → source=systemd-dir，
      confidence=high（等同 systemctl 单元，可补偿 systemctl 不可用时的漏列）
    - ``/opt`` 下一级子目录 → source=opt-dir，confidence=low
      （仅目录名疑似手工部署服务，需用户确认）

    Windows / 容器等无这些目录的主机返回空列表，不影响整体扫描。
    """
    results: List[Dict[str, str]] = []

    # 1. /etc/init.d 下的 SysV 启动脚本
    initd = "/etc/init.d"
    if _dir_exists(executor, initd, timeout=timeout):
        r = _safe_exec(executor, f"ls -1 {shlex.quote(initd)} 2>/dev/null", timeout=timeout)
        for name in (r.get("stdout") or "").splitlines():
            name = name.strip()
            if not name or name.startswith(".") or name in ("README", "rc", "rcS"):
                continue
            results.append({
                "name": name,
                "type": "initd",
                "status": "unknown",
                "pid": None,
                "command": f"{initd}/{name} start",
                "source": "init.d",
                "confidence": "medium",
            })

    # 2. systemd 单元目录（补偿 systemctl 可能漏列 / 不可用时）
    for d in ("/usr/lib/systemd/system", "/lib/systemd/system", "/etc/systemd/system"):
        if not _dir_exists(executor, d, timeout=timeout):
            continue
        r = _safe_exec(executor, f"ls -1 {shlex.quote(d)}/*.service 2>/dev/null", timeout=timeout)
        for line in (r.get("stdout") or "").splitlines():
            fn = line.strip().split("/")[-1]
            if not fn.endswith(".service"):
                continue
            if not _is_interesting_unit(fn):
                continue
            results.append({
                "name": fn[:-8],
                "type": "dir-unit",
                "status": "unknown",
                "pid": None,
                "command": "",
                "source": "systemd-dir",
                "confidence": "high",
            })

    # 3. /opt 下的一级子目录（疑似手工部署的独立服务）
    opt = "/opt"
    if _dir_exists(executor, opt, timeout=timeout):
        r = _safe_exec(executor, f"ls -1 {shlex.quote(opt)} 2>/dev/null", timeout=timeout)
        for name in (r.get("stdout") or "").splitlines():
            name = name.strip()
            if not name or name.startswith("."):
                continue
            if name in ("services", "workspace"):
                # 面板自身目录，默认跳过
                continue
            results.append({
                "name": name,
                "type": "opt",
                "status": "unknown",
                "pid": None,
                "command": "",
                "source": "opt-dir",
                "confidence": "low",
            })

    # 去重：同名保留置信度更高者（高 > 中 > 低）
    seen: Dict[str, Dict[str, str]] = {}
    for r in results:
        key = r["name"]
        if key not in seen or _conf_rank(r["confidence"]) > _conf_rank(seen[key]["confidence"]):
            seen[key] = r
    return list(seen.values())


def scan_host(
    executor,
    scan_types: Optional[List[str]] = None,
    timeout: int = 10,
) -> Dict[str, List[Dict[str, str]]]:
    """对目标主机执行只读扫描，返回各类发现。

    scan_types 可包含: "systemd" | "docker" | "process" | "ports" | "dirs"，缺省全部扫描。
    所有条目均带 ``source``（发现来源）与 ``confidence``（置信度）字段。
    """
    if not scan_types:
        scan_types = ["systemd", "docker", "process", "ports", "dirs"]
    result: Dict[str, List[Dict[str, str]]] = {
        "systemd": [],
        "docker": [],
        "process": [],
        "dirs": [],
    }

    ports_discovered: List[Dict[str, str]] = []
    dirs_discovered: List[Dict[str, str]] = []
    systemd_names: Set[str] = set()
    for t in scan_types:
        if t == "systemd":
            result["systemd"] = scan_systemd(executor, timeout=timeout)
            systemd_names = {s["name"] for s in result["systemd"]}
        elif t == "docker":
            result["docker"] = scan_docker(executor, timeout=timeout)
        elif t == "ports":
            ports_discovered = scan_ports(executor, timeout=timeout)
        elif t == "dirs":
            dirs_discovered = scan_dirs(executor, timeout=timeout)
        elif t == "process":
            result["process"] = scan_process(executor, timeout=timeout)

    # 合并 ports 到 process，去重（优先保留带端口信息的条目）
    if ports_discovered:
        existing_pids = {p.get("pid") for p in result["process"] if p.get("pid")}
        existing_names = {p.get("name") for p in result["process"]}
        for p in ports_discovered:
            if p.get("pid") and p["pid"] in existing_pids:
                continue
            if p["name"] in existing_names:
                continue
            result["process"].append(p)

    # 合并 dirs：与 systemd 同名者视为已覆盖（不重复列出），
    # 其余并入 dirs 列表供前端展示并支持手动接管。
    if dirs_discovered:
        for d in dirs_discovered:
            if d["name"] in systemd_names:
                continue
            result["dirs"].append(d)

    return result
