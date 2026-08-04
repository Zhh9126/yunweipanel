"""离线系统采集器（System Collector）。

提供两项核心能力，均**不依赖大模型 / 不执行写操作**，仅用 psutil 读取本机指标：
- ``collect_system_metrics``：采集 CPU / 内存 / 磁盘 / 监听端口。
- ``run_basic_patrol``：基于共享阈值（见架构约定 G）对指标评分，生成基础健康巡检报告。

跨平台（Windows / Linux）。Windows 在无管理员权限时 ``net_connections`` 会抛异常，
此时回退到 ``netstat -ano`` 兜底采集监听端口。
"""

from __future__ import annotations

import os
import socket
import subprocess

import psutil

from .timezone import bj_now, to_bj_iso

# 阈值（见 docs/system_design.md 共享约定 G）
DISK_WARN = 85.0
DISK_CRIT = 92.0
MEM_WARN = 85.0
CPU_WARN = 90.0


def _disk_path() -> str:
    """返回用于磁盘使用率探测的根路径（Windows 取系统盘，其余取 /）。"""
    if os.name == "nt":
        return (os.environ.get("SystemDrive", "C:\\") + "\\")
    return "/"


def _collect_ports() -> list:
    """采集本机监听端口；异常时回退到 netstat。"""
    ports: list = []
    try:
        for conn in psutil.net_connections(kind="inet"):
            if conn.status == "LISTEN" and conn.laddr is not None:
                try:
                    proc_name = psutil.Process(conn.pid).name() if conn.pid else ""
                except Exception:
                    proc_name = ""
                ports.append({
                    "port": int(conn.laddr.port),
                    "proto": "tcp" if conn.type == socket.SOCK_STREAM else "udp",
                    "pid": int(conn.pid) if conn.pid else None,
                    "process": proc_name,
                })
        return ports
    except Exception:
        return _collect_ports_netstat()


def _collect_ports_netstat() -> list:
    ports: list = []
    try:
        out = subprocess.run(
            ["netstat", "-ano"], capture_output=True, text=True, timeout=15
        ).stdout
    except Exception:
        return ports
    for line in out.splitlines():
        parts = line.split()
        # 形如: TCP    0.0.0.0:8080    0.0.0.0:0    LISTENING    1234
        if len(parts) >= 5 and parts[3].upper() == "LISTENING":
            addr = parts[1]
            if ":" in addr:
                try:
                    port = int(addr.rsplit(":", 1)[1])
                except ValueError:
                    continue
                pid = parts[4] if parts[4].isdigit() else None
                ports.append({
                    "port": port,
                    "proto": "tcp",
                    "pid": int(pid) if isinstance(pid, str) and pid.isdigit() else None,
                    "process": "",
                })
    return ports


def collect_system_metrics() -> dict:
    """采集本机系统指标。

    Returns:
        dict: ``{cpu, memory, disk, ports, collected_at}``
        - cpu/memory/disk 为百分比浮点（0~100）。
        - ports 为监听端口列表（每项含 port/proto/pid/process）。
    """
    try:
        cpu = float(psutil.cpu_percent(interval=0.5))
    except Exception:
        cpu = 0.0
    try:
        memory = float(psutil.virtual_memory().percent)
    except Exception:
        memory = 0.0
    try:
        disk = float(psutil.disk_usage(_disk_path()).percent)
    except Exception:
        disk = 0.0
    ports = _collect_ports()
    return {
        "cpu": round(cpu, 1),
        "memory": round(memory, 1),
        "disk": round(disk, 1),
        "ports": ports,
        "collected_at": to_bj_iso(bj_now()),
    }


def evaluate_health(metrics: dict) -> dict:
    """根据系统指标评估健康状态，返回健康等级与结论文本（供离线指标回复使用）。

    阈值与架构约定 G 保持一致：磁盘严重 92% / 告警 85%，内存告警 85%，CPU 告警 90%。

    Args:
        metrics: ``collect_system_metrics`` 返回的指标字典（含 cpu/memory/disk）。

    Returns:
        dict: ``{health_status, health_label, conclusion}``
        - health_status: ``healthy`` / ``warning`` / ``critical``
        - health_label: ``健康`` / ``亚健康`` / ``不健康``
        - conclusion: 人类可读的原因说明文本
    """
    cpu = float(metrics.get("cpu", 0.0))
    memory = float(metrics.get("memory", 0.0))
    disk = float(metrics.get("disk", 0.0))

    issues: list = []
    if disk > DISK_CRIT:
        issues.append(f"磁盘使用率 {disk:.1f}% 过高（超过严重阈值 {DISK_CRIT:.0f}%）")
    elif disk > DISK_WARN:
        issues.append(f"磁盘使用率 {disk:.1f}% 偏高（超过告警阈值 {DISK_WARN:.0f}%）")
    if memory > MEM_WARN:
        issues.append(f"内存使用率 {memory:.1f}% 偏高（超过告警阈值 {MEM_WARN:.0f}%）")
    if cpu > CPU_WARN:
        issues.append(f"CPU 使用率 {cpu:.1f}% 偏高（超过告警阈值 {CPU_WARN:.0f}%）")

    if not issues:
        return {
            "health_status": "healthy",
            "health_label": "健康",
            "conclusion": "各项指标均在安全范围内，系统健康。",
        }
    # 仅磁盘超严重阈值（92%）判定为不健康（critical），其余有告警项的为亚健康（warning）。
    if disk > DISK_CRIT:
        return {
            "health_status": "critical",
            "health_label": "不健康",
            "conclusion": "系统不健康，主要问题：" + "；".join(issues) + "。",
        }
    return {
        "health_status": "warning",
        "health_label": "亚健康",
        "conclusion": "系统亚健康，需关注：" + "；".join(issues) + "。",
    }


def _score_disk(disk: float, findings: list) -> int:
    if disk > DISK_CRIT:
        findings.append(
            f"磁盘使用率 {disk:.1f}% 已超过严重阈值（{DISK_CRIT:.0f}%），请尽快清理释放空间。"
        )
        return 40
    if disk > DISK_WARN:
        findings.append(
            f"磁盘使用率 {disk:.1f}% 已超过告警阈值（{DISK_WARN:.0f}%），建议持续关注。"
        )
        return 20
    return 0


def _score_memory(mem: float, findings: list) -> int:
    if mem > MEM_WARN:
        findings.append(
            f"内存使用率 {mem:.1f}% 已超过告警阈值（{MEM_WARN:.0f}%），可能存在内存压力。"
        )
        return 20
    return 0


def _score_cpu(cpu: float, findings: list) -> int:
    if cpu > CPU_WARN:
        findings.append(
            f"CPU 使用率 {cpu:.1f}% 已超过告警阈值（{CPU_WARN:.0f}%），可能存在计算密集任务。"
        )
        return 20
    return 0


def run_basic_patrol() -> dict:
    """执行基础巡检并生成真实健康报告（不依赖大模型）。

    Returns:
        dict: ``{health_score, status, findings[], metrics, patrol_at}``
        - health_score: 0~100 整数，≥80 健康 / 50~79 警告 / <50 严重。
        - status: ``healthy`` / ``warning`` / ``critical``。
        - findings: 文字发现项列表。
        - metrics: 采集到的原始指标（供前端渲染卡片）。
    """
    metrics = collect_system_metrics()
    findings: list = []

    score = 100
    score -= _score_disk(metrics["disk"], findings)
    score -= _score_memory(metrics["memory"], findings)
    score -= _score_cpu(metrics["cpu"], findings)

    score = max(0, min(100, score))
    if score >= 80:
        status = "healthy"
    elif score >= 50:
        status = "warning"
    else:
        status = "critical"

    if not findings:
        findings.append("基础巡检未发现明显异常，系统指标均在安全范围内。")

    return {
        "health_score": score,
        "status": status,
        "findings": findings,
        "metrics": metrics,
        "patrol_at": to_bj_iso(bj_now()),
    }
