"""中间件安装包资源存储（上传落盘 / 查询 / 路径解析 / 缺省判定）。

资源根目录 RESOURCE_ROOT：默认 `<backend>/resources`，可由 env `MIDDLEWARE_RESOURCE_ROOT` 覆盖。
单资源路径：`<RESOURCE_ROOT>/<type>/<version>/<filename>`（同名覆盖）。

零新增依赖（仅标准库 + constants.middleware_meta）。
"""

import os
import glob
import time
from typing import List, Optional

from ..constants.middleware_meta import MIDDLEWARE_META

# 资源根目录：默认 backend/resources（本文件位于 backend/services，dirname x2 = backend）
RESOURCE_ROOT = os.environ.get(
    "MIDDLEWARE_RESOURCE_ROOT",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "resources"),
)


def _type_dir(type_: str, version: str) -> str:
    return os.path.join(RESOURCE_ROOT, type_, version)


def save_resource(type_: str, version: str, filename: str, file_bytes: bytes) -> str:
    """写入安装包到 `<RESOURCE_ROOT>/<type>/<version>/<filename>`，返回落盘绝对路径。

    目录自动 makedirs；同名覆盖。
    """
    d = _type_dir(type_, version)
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, os.path.basename(filename))
    with open(path, "wb") as f:
        f.write(file_bytes)
    return path


def resolve_resource_path(type_: str, version: str) -> Optional[str]:
    """按 `MIDDLEWARE_META[type]["resource_glob"]` 在 `<type>/<version>/` 下 glob 第一个匹配文件。

    未上传资源时返回 None（调用方应提示「请先上传安装包」）。
    """
    meta = MIDDLEWARE_META.get(type_)
    if not meta:
        return None
    d = _type_dir(type_, version)
    if not os.path.isdir(d):
        return None
    pattern = os.path.join(d, meta["resource_glob"])
    matches = sorted(glob.glob(pattern))
    return matches[0] if matches else None


def list_resources(type_: Optional[str] = None, version: Optional[str] = None) -> List[dict]:
    """列出已上传资源（filename / size / uploaded_at / type / version）。

    可按 type / version 过滤。
    """
    result: List[dict] = []
    if type_:
        types = [type_]
    else:
        types = [
            t for t in MIDDLEWARE_META.keys()
            if os.path.isdir(os.path.join(RESOURCE_ROOT, t))
        ]
    for t in types:
        base = os.path.join(RESOURCE_ROOT, t)
        if version:
            versions = [version]
        else:
            versions = [
                v for v in os.listdir(base)
                if os.path.isdir(os.path.join(base, v))
            ] if os.path.isdir(base) else []
        for v in versions:
            d = os.path.join(base, v)
            if not os.path.isdir(d):
                continue
            for fn in sorted(os.listdir(d)):
                fp = os.path.join(d, fn)
                if os.path.isfile(fp):
                    result.append({
                        "type": t,
                        "version": v,
                        "filename": fn,
                        "size": os.path.getsize(fp),
                        "uploaded_at": time.strftime(
                            "%Y-%m-%d %H:%M:%S",
                            time.localtime(os.path.getmtime(fp)),
                        ),
                    })
    return result
