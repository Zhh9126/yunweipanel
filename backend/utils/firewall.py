import logging
from .executor import Executor, LocalExecutor

logger = logging.getLogger(__name__)


def detect_firewall(executor: Executor = None):
    ex = executor or LocalExecutor()
    r = ex.exec_sync("which ufw 2>/dev/null && echo UFW || (which firewall-cmd 2>/dev/null && echo FIREWALLD) || (which iptables 2>/dev/null && echo IPTABLES) || echo NONE", 10)
    out = r.get("stdout", "").strip()
    if "UFW" in out:
        return "ufw"
    if "FIREWALLD" in out:
        return "firewalld"
    if "IPTABLES" in out:
        return "iptables"
    return None


def allow_port(port: int, protocol="tcp", executor: Executor = None):
    ex = executor or LocalExecutor()
    fw = detect_firewall(ex)
    if not fw:
        logger.warning("未检测到受支持的防火墙 (ufw/firewalld/iptables)，跳过放行")
        return False, "未检测到受支持的防火墙"

    try:
        if fw == "ufw":
            r = ex.exec_sync(f"sudo ufw allow {port}/{protocol}")
            if r["exit_code"] == 0:
                logger.info(f"使用 ufw 放行端口 {port}/{protocol} 成功")
                return True, f"已通过 ufw 放行端口 {port}"
            return False, f"ufw 放行失败: {r['stderr']}"

        elif fw == "firewalld":
            r1 = ex.exec_sync(f"sudo firewall-cmd --zone=public --add-port={port}/{protocol} --permanent")
            r2 = ex.exec_sync("sudo firewall-cmd --reload")
            if r1["exit_code"] == 0 and r2["exit_code"] == 0:
                logger.info(f"使用 firewalld 放行端口 {port}/{protocol} 成功")
                return True, f"已通过 firewalld 放行端口 {port}"
            return False, f"firewalld 放行失败"

        elif fw == "iptables":
            r = ex.exec_sync(f"sudo iptables -I INPUT -p {protocol} --dport {port} -j ACCEPT")
            if r["exit_code"] == 0:
                r2 = ex.exec_sync("which netfilter-persistent && sudo netfilter-persistent save || true")
                logger.info(f"使用 iptables 放行端口 {port}/{protocol} 成功")
                return True, f"已通过 iptables 放行端口 {port}"
            return False, f"iptables 放行失败: {r['stderr']}"

    except Exception as e:
        logger.error(f"放行端口失败: {e}")
        return False, f"防火墙配置失败: {e}"

    return False, "未知的防火墙类型"
