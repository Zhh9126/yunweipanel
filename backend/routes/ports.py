from fastapi import APIRouter, Depends, HTTPException, Query
from typing import List, Dict, Any, Optional
import re
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Service
from ..utils.executor import LocalExecutor, get_executor

router = APIRouter(prefix="/api/ports", tags=["ports"])

_port_cache = {"time": 0, "data": [], "server_id": None}
CACHE_DURATION = 30

COMMON_PORTS = {
    80: "HTTP", 443: "HTTPS", 3306: "MySQL", 6379: "Redis",
    5432: "PostgreSQL", 22: "SSH", 27017: "MongoDB", 8080: "HTTP/Web",
    1521: "Oracle", 9000: "PHP-FPM", 11211: "Memcached"
}

import time


def get_port_info(server_id: int = None, db: Session = None):
    current_time = time.time()
    if (_port_cache["server_id"] == server_id
        and current_time - _port_cache["time"] < CACHE_DURATION
        and _port_cache["data"]):
        return _port_cache["data"]

    executor = get_executor(server_id, db) if server_id else LocalExecutor()
    ports_data = []

    if server_id:
        r = executor.exec_sync("ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null", 10)
        if r["exit_code"] == 0:
            for line in r["stdout"].strip().split("\n"):
                parts = line.split()
                if len(parts) < 4:
                    continue
                try:
                    addr = parts[3]
                    ip, port_str = addr.rsplit(":", 1)
                    port = int(port_str)
                    pid = None
                    process_name = "unknown"
                    if len(parts) > 5 and "pid=" in parts[-1]:
                        tail = parts[-1]
                        # P1-1：从 users:(("nginx",pid=1234,fd=3)) 中解析进程名，
                        # 旧逻辑始终硬编码 "unknown"，导致远程端口进程名无法识别。
                        m = re.search(r'users:\(\("([^"]+)"', tail)
                        if m:
                            process_name = m.group(1)
                        try:
                            pid_str = tail.split("pid=")[-1].split(",")[0].split(")")[0]
                            pid = int(pid_str) if pid_str.isdigit() else None
                        except Exception:
                            pass
                    ports_data.append({
                        "port": port, "protocol": "TCP",
                        "process_name": process_name, "pid": pid,
                    })
                except Exception:
                    continue
    else:
        try:
            import psutil
            connections = psutil.net_connections(kind='inet')
            for conn in connections:
                if conn.status == 'LISTEN':
                    port = conn.laddr.port
                    pid = conn.pid
                    process_name = "unknown"
                    if pid:
                        try:
                            p = psutil.Process(pid)
                            process_name = p.name()
                        except Exception:
                            pass
                    ports_data.append({
                        "port": port,
                        "protocol": "TCP" if conn.type == 1 else "UDP",
                        "process_name": process_name,
                        "pid": pid,
                    })
        except Exception:
            pass

    _port_cache["time"] = current_time
    _port_cache["data"] = ports_data
    _port_cache["server_id"] = server_id
    return ports_data


@router.get("")
def list_ports(server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    ports_info = get_port_info(server_id, db)

    services = db.query(Service).all()
    pid_to_service = {s.pid: s.name for s in services if s.pid}
    port_to_service = {}
    for s in services:
        if s.ports:
            for port in s.ports:
                port_to_service[port] = s.name

    results = []
    for p in ports_info:
        port = p["port"]
        service_name = pid_to_service.get(p["pid"]) or port_to_service.get(port) or "外部进程"
        actual_function = COMMON_PORTS.get(port, "未知")
        results.append({**p, "service_name": service_name, "actual_function": actual_function})

    return results


@router.get("/free")
def find_free_ports(start: int = 10000, end: int = 20000, count: int = 1, server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    used_ports = {p["port"] for p in get_port_info(server_id, db)}
    free_ports = []
    for port in range(start, end + 1):
        if port not in used_ports:
            free_ports.append(port)
            if len(free_ports) >= count:
                break
    return {"free_ports": free_ports}


@router.delete("/{port}")
def release_port(port: int, server_id: Optional[int] = Query(None), db: Session = Depends(get_db)):
    ports_info = get_port_info(server_id, db)
    for p in ports_info:
        if p["port"] == port and p["pid"]:
            executor = get_executor(server_id, db) if server_id else LocalExecutor()
            ok = executor.kill_process(p["pid"])
            _port_cache["time"] = 0
            if ok:
                return {"message": f"Killed process {p['pid']} on port {port}"}
            raise HTTPException(status_code=500, detail="杀进程失败")
    raise HTTPException(status_code=404, detail="Port not found or no associated PID")
