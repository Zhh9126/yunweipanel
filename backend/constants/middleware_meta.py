"""8 类中间件的默认元数据（与前端 web-ui/src/constants/middlewareTypes.js 对齐）。

覆盖：nginx / redis / mongo / minio / tomcat（service 型，有 systemd 守护进程）
      jdk / nodejs / python（runtime 型，无守护进程，仅做版本探测）

约定：
- 安装前缀统一 `<install_prefix> = /opt/service-panel/middleware/<type>-<name>`
- 数据目录默认 `<install_prefix>/data`
- service 型单元名 `sp-mw-<type>-<name>.service`
- runtime 型无单元，状态走 `<prefix>/bin/<bin> --version` 探测
"""

from typing import Dict, List

import os

# 8 类元数据：category / default_version / default_port / console_port / resource_glob / install
MIDDLEWARE_META: Dict[str, Dict] = {
    "nginx": {
        "category": "service",
        "default_version": "1.22.0",
        "default_port": 80,
        "resource_glob": "nginx-*.tar.gz",
        "install": "compile",
        "label": "Nginx",
    },
    "redis": {
        "category": "service",
        "default_version": "6.2.6",
        "default_port": 6379,
        "resource_glob": "redis-*.tar.gz",
        "install": "compile",
        "label": "Redis",
    },
    "mongo": {
        "category": "service",
        "default_version": "5.0.8",
        "default_port": 27017,
        "resource_glob": "mongodb-linux-x86_64-*.tgz",
        "install": "extract",
        "label": "MongoDB",
    },
    "minio": {
        "category": "service",
        "default_version": "RELEASE.2022-02-05",
        "default_port": 9000,
        "console_port": 9001,
        "resource_glob": "minio",
        "install": "binary",
        "label": "MinIO",
    },
    "tomcat": {
        "category": "service",
        "default_version": "10.0.23",
        "default_port": 8080,
        "resource_glob": "apache-tomcat-*.tar.gz",
        "install": "extract",
        "label": "Tomcat",
        "tomcat_versions": ["8.5.81", "9.0.65", "10.0.23"],
    },
    "jdk": {
        "category": "runtime",
        "default_version": "11.0.13",
        "resource_glob": "jdk-*linux-x64*.tar.gz",
        "install": "extract",
        "label": "JDK",
    },
    "nodejs": {
        "category": "runtime",
        "default_version": "16.14.0",
        "resource_glob": "node-v*-linux-x64.tar.xz",
        "install": "extract",
        "label": "Node.js",
    },
    "python": {
        "category": "runtime",
        "default_version": "3.10.2",
        "resource_glob": "Python-*.tgz",
        "install": "compile",
        "label": "Python",
    },
}

# 受支持类型（有序元组，保持与 MIDDLEWARE_META 插入顺序一致）
SUPPORTED_TYPES: tuple = tuple(MIDDLEWARE_META.keys())

# service 型 / runtime 型分类
SERVICE_TYPES: List[str] = [k for k, v in MIDDLEWARE_META.items() if v["category"] == "service"]
RUNTIME_TYPES: List[str] = [k for k, v in MIDDLEWARE_META.items() if v["category"] == "runtime"]


def get_meta(mtype: str) -> Dict:
    """取得某类型的元数据；非法类型抛出 KeyError。"""
    return MIDDLEWARE_META[mtype]


def get_category(mtype: str) -> str:
    return MIDDLEWARE_META[mtype]["category"]


def is_service_type(mtype: str) -> bool:
    return MIDDLEWARE_META.get(mtype, {}).get("category") == "service"


def is_runtime_type(mtype: str) -> bool:
    return MIDDLEWARE_META.get(mtype, {}).get("category") == "runtime"


def get_default_version(mtype: str) -> str:
    return MIDDLEWARE_META[mtype]["default_version"]


def get_default_port(mtype: str):
    return MIDDLEWARE_META[mtype].get("default_port")


def get_default_console_port(mtype: str):
    return MIDDLEWARE_META[mtype].get("console_port")


# --------------------------------------------------------------------------- #
# 路径默认值（P1-4）：多实例隔离前缀
# --------------------------------------------------------------------------- #

def software_path_default(mtype: str, name: str) -> str:
    """软件安装路径默认前缀（多实例隔离）。

    沿用既有约定：``/opt/service-panel/middleware/<type>-<name>``。
    若需严格按 PRD 的 ``/opt/<type>``，改此处一处即可。
    """
    return f"/opt/service-panel/middleware/{mtype}-{name}"


def data_dir_default(mtype: str, name: str) -> str:
    """数据目录默认值：<software_path>/data（目标机为 Linux，强制正斜杠）。"""
    return f"{software_path_default(mtype, name)}/data"
