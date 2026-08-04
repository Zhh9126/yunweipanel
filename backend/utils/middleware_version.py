"""中间件安装包版本解析工具（R2）。

根据安装包文件名（含类型前缀）解析版本号，供前后端回填 / 兜底使用。
正则表与 PRD §5.1 及 constants/middleware_meta.py 的 8 类顺序一致。

设计要点：
- 解析失败返回 ``None``（前端降级为手动输入），绝不抛异常。
- ``minio`` 保留 ``RELEASE.xxx`` 原串（其版本即发布标签）。
- ``jdk`` 文件名可能用下划线分隔（如 ``jdk-11_0_13_linux``），统一规整为点分。
"""

import re
from typing import Dict, Optional, Pattern

# 每类主正则：提取组 1 即版本号（与前端 parseMiddlewareVersion.js 等价）
_VERSION_PATTERNS: Dict[str, Pattern] = {
    "nginx": re.compile(r"nginx-(\d+\.\d+\.\d+)"),
    "redis": re.compile(r"redis-(\d+\.\d+\.\d+)"),
    "mongo": re.compile(r"mongodb-linux-x86_64-(\d+\.\d+\.\d+)"),
    "tomcat": re.compile(r"apache-tomcat-(\d+\.\d+\.\d+)"),
    "nodejs": re.compile(r"node-v(\d+\.\d+\.\d+)"),
    "python": re.compile(r"Python-(\d+\.\d+\.\d+)"),
    # minio：保留 RELEASE.xxx 原串（发布标签即版本）
    "minio": re.compile(r"(RELEASE\.[\d.\-]+|RELEASE\.[\w\-]+)"),
    # jdk：支持 . 与 _ 两种分隔，统一规整为点分
    "jdk": re.compile(r"jdk-(\d[\d._]*\d)"),
}


def parse_package_version(mtype: str, filename: str) -> Optional[str]:
    """按中间件类型从安装包文件名解析版本号。

    Args:
        mtype: 中间件类型（nginx/redis/mongo/minio/tomcat/jdk/nodejs/python）。
        filename: 安装包文件名。

    Returns:
        解析出的版本字符串；无法识别时返回 ``None``（前端降级为手动输入）。
    """
    if not filename:
        return None
    pattern = _VERSION_PATTERNS.get(mtype)
    if not pattern:
        return None
    match = pattern.search(filename)
    if not match:
        return None
    version = match.group(1)
    if mtype == "jdk":
        # 下划线当成点分，并仅保留首个合法版本段（去除 _linux / _x64 之类后缀）
        version = version.replace("_", ".")
        seg = re.match(r"(\d+(?:\.\d+)*)", version)
        if seg:
            version = seg.group(1)
    return version
