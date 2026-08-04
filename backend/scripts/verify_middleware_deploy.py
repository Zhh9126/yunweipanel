"""中间件原生部署链路一键验证脚本（dry 模式生成安装脚本 + systemd unit 校验）。

用途：
- 默认（--dry，或不传 --live）不碰目标机：对指定类型（默认 nginx）调用
  build_install_script 生成 bash 安装脚本 + build_systemd_unit 生成 systemd 单元，
  打印并断言非空、含关键标记；service 型校验含 ExecStart，runtime 型校验探测命令。
  脚本非空即 EXIT=0。
- --type 指定类型（8 类之一）；--version 覆盖默认版本。

零新增依赖（仅标准库 + 项目既有 backend 模块）。

用法：
    python verify_middleware_deploy.py [--type TYPE] [--version V] [--dry]
"""

import argparse
import logging
import os
import sys
from types import SimpleNamespace

# 将项目根与 backend 目录加入 sys.path，以便 import backend...
_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(_HERE)
_ROOT = os.path.dirname(_BACKEND)
for _p in (_ROOT, _BACKEND):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from backend.constants.middleware_meta import (  # noqa: E402
    MIDDLEWARE_META,
    SUPPORTED_TYPES,
    is_service_type,
)
from backend.services.middleware_templates import (  # noqa: E402
    build_install_script,
    build_systemd_unit,
    build_runtime_probe,
    unit_name,
    install_prefix,
)

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s"
)
logger = logging.getLogger("verify_middleware_deploy")


def _fake_inst(type_: str, version: str):
    meta = MIDDLEWARE_META[type_]
    return SimpleNamespace(
        name=f"verify-{type_}",
        version=version,
        port=meta.get("default_port"),
        console_port=meta.get("console_port"),
        extra_config={},
    )


def _run_dry(type_: str, version: str) -> int:
    """dry 模式：生成并校验安装脚本 +（service 型）systemd 单元，打印摘要。不接触目标机。"""
    if type_ not in MIDDLEWARE_META:
        logger.error("[FAIL] 不支持的类型: %s", type_)
        return 1

    inst = _fake_inst(type_, version)
    prefix = install_prefix(type_, inst.name)
    data_dir = os.path.join(prefix, "data")
    workdir = os.path.join(prefix, "_build")
    res = os.path.join("/tmp", f"{type_}-resource")

    ok = True
    logger.info("===== %s =====", type_)
    try:
        script = build_install_script(type_, inst, res, prefix, workdir, data_dir)
    except Exception as e:
        logger.error("[FAIL] %s 安装脚本生成失败: %s", type_, e)
        return 1

    logger.info("--- install script ---")
    logger.info("%s", script)
    if not script.strip():
        logger.error("[FAIL] %s 安装脚本为空", type_)
        ok = False

    if is_service_type(type_):
        unit = build_systemd_unit(type_, inst, prefix, data_dir)
        logger.info("--- systemd unit (%s) ---", unit_name(type_, inst.name))
        logger.info("%s", unit)
        if not unit or "ExecStart=" not in unit:
            logger.error("[FAIL] %s 未生成合法 ExecStart", type_)
            ok = False
        else:
            logger.info("[OK] %s 安装脚本 + systemd 单元生成校验通过", type_)
    else:
        probe = build_runtime_probe(type_, prefix)
        logger.info("--- runtime probe ---")
        logger.info("%s", probe)
        if not probe:
            logger.error("[FAIL] %s 未生成版本探测命令", type_)
            ok = False
        else:
            logger.info("[OK] %s 安装脚本 + 版本探测生成校验通过", type_)

    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="中间件原生部署链路验证（dry）")
    parser.add_argument(
        "--type",
        type=str,
        default="nginx",
        choices=list(SUPPORTED_TYPES),
        help="要校验的中间件类型（默认 nginx）",
    )
    parser.add_argument(
        "--version",
        type=str,
        default=None,
        help="版本（默认取 MIDDLEWARE_META 默认版本）",
    )
    parser.add_argument(
        "--dry", action="store_true", help="仅生成/校验安装脚本（默认即 dry）"
    )
    args = parser.parse_args()

    version = args.version or MIDDLEWARE_META[args.type]["default_version"]
    return _run_dry(args.type, version)


if __name__ == "__main__":
    sys.exit(main())
