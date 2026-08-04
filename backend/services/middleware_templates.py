"""8 类中间件的原生安装脚本 + systemd unit 模板（纯函数，便于单测与验证脚本复用）。

设计来源：用户对「脚本家园」install.py 实测（解压/编译 → 装到独立前缀 → 直接跑二进制），
       无任何容器概念。本模块按 service / runtime 分类生成 bash 安装脚本与 systemd unit。

约定：
- <prefix> = /opt/service-panel/middleware/<type>-<name>（安装前缀，多实例隔离）
- <res>    = 目标机上资源（tarball/二进制）的绝对路径
- <port>   = 主端口；<console_port> = minio 控制台端口
- service 型：生成 systemd 单元并 enable --now；runtime 型：仅软链 + 版本探测

build_install_script(type, inst, resource_path, prefix, workdir, data_dir) -> str
build_systemd_unit(type, inst, prefix, data_dir, jdk_home=None) -> Optional[str]
build_runtime_probe(type, prefix) -> str
"""

import os
from types import SimpleNamespace
from typing import Optional

from ..constants.middleware_meta import (
    MIDDLEWARE_META,
    is_service_type,
    is_runtime_type,
    SERVICE_TYPES,
)

# 探测脚本头部：best-effort 预装编译依赖（CentOS yum / Debian apt），失败仅告警不阻断。
# 用 __DEPS__ 占位，避免 .format 误解析 shell 中的 ${...} 大括号。
_DEPS_HEADER = """# ---- best-effort 预装构建依赖（仅编译型需要；失败不阻断，假定依赖已就绪或随资源打包）----
install_build_deps() {
  if [ -f /etc/os-release ]; then . /etc/os-release; fi
  if echo "${ID:-} ${ID_LIKE:-}" | grep -qi 'debian\\|ubuntu'; then
    (apt-get update -y && apt-get install -y __DEPS__) >/dev/null 2>&1 || true
  else
    (yum install -y __DEPS__) >/dev/null 2>&1 || true
  fi
}
command -v gcc >/dev/null 2>&1 || install_build_deps
"""

# --------------------------------------------------------------------------- #
# 安装脚本生成
# --------------------------------------------------------------------------- #


def _extra(inst, key, default=None):
    ec = getattr(inst, "extra_config", None) or {}
    return ec.get(key, default)


def build_install_script(
    type_: str,
    inst,
    resource_path: str,
    prefix: str,
    workdir: str,
    data_dir: str,
) -> str:
    """按类型生成 bash 安装脚本字符串（解压/编译/安装到 prefix + 生成配置）。

    inst 仅需提供：name / port / console_port / version / extra_config
    （可用 types.SimpleNamespace 构造，便于单测）。
    """
    if type_ not in MIDDLEWARE_META:
        raise ValueError(f"不支持的中间件类型: {type_}")

    name = getattr(inst, "name", "")
    port = getattr(inst, "port", None) or MIDDLEWARE_META[type_].get("default_port") or 0
    console_port = getattr(inst, "console_port", None) or MIDDLEWARE_META[type_].get("console_port") or 0
    res = resource_path

    if type_ == "nginx":
        nginx_port = port or 80
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
BUILD="$PREFIX/_build"
RES="{res}"
mkdir -p "$BUILD"
{_DEPS_HEADER.replace("__DEPS__", "gcc make gcc-c++ pcre-devel zlib-devel openssl-devel")}
cd "$BUILD"
tar -zxf "$RES"
cd nginx-*
./configure --prefix="$PREFIX" --with-http_ssl_module --with-http_stub_status_module
make -j"$(nproc)" && make install
# 默认 $PREFIX/conf/nginx.conf 已可用；访问端口 {nginx_port}
set +e
"""

    if type_ == "redis":
        redis_port = port or 6379
        password = _extra(inst, "redis_password", "123456")
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
BUILD="$PREFIX/_build"
RES="{res}"
mkdir -p "$BUILD"
{_DEPS_HEADER.replace("__DEPS__", "gcc make")}
cd "$BUILD"
tar -zxf "$RES"
cd redis-*
make MALLOC=libc -j"$(nproc)" && make install PREFIX="$PREFIX"
cat > "{prefix}/redis.conf" <<'EOF'
bind 0.0.0.0
port {redis_port}
appendonly yes
daemonize no
pidfile {prefix}/redis.pid
logfile {prefix}/redis.log
dir {data_dir}
requirepass {password}
EOF
set +e
"""

    if type_ == "mongo":
        mongo_port = port or 27017
        user = _extra(inst, "mongo_username")
        pwd = _extra(inst, "mongo_password")
        auth_lines = ""
        if user and pwd:
            auth_lines = "auth=true\n"
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
RES="{res}"
mkdir -p "$PREFIX/conf" "$PREFIX/data/db" "$PREFIX/logs"
cd "$PREFIX"
tar -zxf "$RES" -C "$PREFIX"
D=$(find "$PREFIX" -maxdepth 1 -mindepth 1 -type d -name 'mongodb-linux-x86_64-*' | head -1)
mv "$D" "$PREFIX/mongo"
cat > "{prefix}/conf/mongodb.conf" <<'EOF'
dbpath={data_dir}/db
logpath={prefix}/logs/mongodb.log
logappend=true
bind_ip=0.0.0.0
port {mongo_port}
fork=false
journal=true
{auth_lines}EOF
set +e
"""

    if type_ == "minio":
        minio_port = port or 9000
        minio_console = console_port or 9001
        user_ = _extra(inst, "minio_user", "minioadmin")
        pwd_ = _extra(inst, "minio_password", "minioadmin")
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
RES="{res}"
mkdir -p "$PREFIX/bin" "$PREFIX/data" "$PREFIX/logs"
install -m 0755 "$RES" "$PREFIX/bin/minio"
set +e
# 启动（由 systemd unit 执行）：
#   MINIO_ROOT_USER={user_} MINIO_ROOT_PASSWORD={pwd_} \\
#   $PREFIX/bin/minio server $PREFIX/data --address ":{minio_port}" --console-address ":{minio_console}"
"""

    if type_ == "tomcat":
        tomcat_port = port or 8080
        jdk_home = _extra(inst, "jdk_home", "")
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
RES="{res}"
JAVA_HOME="{jdk_home}"
mkdir -p "$PREFIX"
tar -zxf "$RES" -C "$PREFIX"
D=$(find "$PREFIX" -maxdepth 1 -mindepth 1 -type d -name 'apache-tomcat-*' | head -1)
mv "$D" "$PREFIX/tomcat"
chmod +x "$PREFIX/tomcat/bin"/*.sh
# 修改默认 HTTP 端口 8080 -> {tomcat_port}
if [ -n "{tomcat_port}" ]; then
  sed -i 's/Connector port="8080"/Connector port="{tomcat_port}"/' "$PREFIX/tomcat/conf/server.xml" 2>/dev/null || true
fi
set +e
"""

    if type_ == "jdk":
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
RES="{res}"
mkdir -p "$PREFIX"
tar -zxf "$RES" -C "$PREFIX"
D=$(find "$PREFIX" -maxdepth 1 -mindepth 1 -type d | head -1)
[ -n "$D" ] && mv "$D" "$PREFIX/home"
ln -sfn "$PREFIX/home/bin/java" "$PREFIX/bin/java"
ln -sfn "$PREFIX/home/bin/javac" "$PREFIX/bin/javac"
set +e
"""

    if type_ == "nodejs":
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
RES="{res}"
mkdir -p "$PREFIX"
tar -xvf "$RES" -C "$PREFIX"
D=$(find "$PREFIX" -maxdepth 1 -mindepth 1 -type d -name 'node-*' | head -1)
[ -n "$D" ] && mv "$D" "$PREFIX/home"
ln -sfn "$PREFIX/home/bin/node" "$PREFIX/bin/node"
ln -sfn "$PREFIX/home/bin/npm" "$PREFIX/bin/npm"
ln -sfn "$PREFIX/home/bin/npx" "$PREFIX/bin/npx"
set +e
"""

    if type_ == "python":
        dep_dir = _extra(inst, "dependency_package_path", "")
        return f"""#!/usr/bin/env bash
set -e
PREFIX="{prefix}"
BUILD="$PREFIX/_build"
RES="{res}"
DEP_DIR="{dep_dir}"
mkdir -p "$BUILD"
{_DEPS_HEADER.replace("__DEPS__", "gcc make zlib-devel bzip2-devel openssl-devel readline-devel sqlite-devel")}
# 依赖包：优先使用表单指定的「依赖包路径」，否则回退到资源内含 deps/ 目录（python 的 rpm 包）
if [ -n "$DEP_DIR" ] && [ -d "$DEP_DIR" ]; then
  rpm -Uvh --force --nodeps "$DEP_DIR"/*.rpm >/dev/null 2>&1 || true
elif [ -d "$(dirname "$RES")/deps" ]; then
  rpm -Uvh --force --nodeps "$(dirname "$RES")/deps"/*.rpm >/dev/null 2>&1 || true
fi
cd "$BUILD"
tar -zxf "$RES"
cd Python-*
./configure --prefix="$PREFIX" --enable-optimizations
make -j"$(nproc)" && make install
ln -sfn "$PREFIX/bin/python3" "$PREFIX/bin/python"
set +e
"""

    raise ValueError(f"不支持的中间件类型: {type_}")


# --------------------------------------------------------------------------- #
# systemd unit 生成（仅 service 型；runtime 型返回 None）
# --------------------------------------------------------------------------- #


def _env_lines(env_pairs) -> str:
    if not env_pairs:
        return ""
    return "\n".join(f'Environment="{p}"' for p in env_pairs) + "\n"


def build_systemd_unit(
    type_: str,
    inst,
    prefix: str,
    data_dir: str,
    jdk_home: Optional[str] = None,
) -> Optional[str]:
    """生成 systemd unit 文件内容。runtime 型返回 None。

    inst 提供：name / port / console_port / extra_config
    """
    if not is_service_type(type_):
        return None

    name = getattr(inst, "name", "")
    unit = f"sp-mw-{type_}-{name}.service"

    if type_ == "nginx":
        exec_start = f'{prefix}/sbin/nginx -g \'daemon off;\''
        exec_stop = f"{prefix}/sbin/nginx -s stop"
        env = ""
    elif type_ == "redis":
        port = getattr(inst, "port", None) or 6379
        exec_start = f"{prefix}/bin/redis-server {prefix}/redis.conf"
        exec_stop = f"{prefix}/bin/redis-cli -p {port} shutdown"
        env = ""
    elif type_ == "mongo":
        exec_start = f"{prefix}/mongo/bin/mongod --config {prefix}/conf/mongodb.conf"
        exec_stop = f"{prefix}/mongo/bin/mongod --config {prefix}/conf/mongodb.conf --shutdown"
        env = ""
    elif type_ == "minio":
        port = getattr(inst, "port", None) or 9000
        console_port = getattr(inst, "console_port", None) or 9001
        user_ = _extra(inst, "minio_user", "minioadmin")
        pwd_ = _extra(inst, "minio_password", "minioadmin")
        exec_start = (
            f"{prefix}/bin/minio server {prefix}/data "
            f'--address ":{port}" --console-address ":{console_port}"'
        )
        exec_stop = ""
        env = _env_lines([
            f"MINIO_ROOT_USER={user_}",
            f"MINIO_ROOT_PASSWORD={pwd_}",
        ])
    elif type_ == "tomcat":
        jh = jdk_home or _extra(inst, "jdk_home", "")
        exec_start = f"{prefix}/tomcat/bin/catalina.sh run"
        exec_stop = f"{prefix}/tomcat/bin/catalina.sh stop"
        env = _env_lines([
            f"JAVA_HOME={jh}",
            f"CATALINA_PID={prefix}/tomcat.pid",
        ])
    else:
        return None

    return f"""[Unit]
Description=智能运维管理系统 Middleware {type_} ({name})
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=root
WorkingDirectory={prefix}
{env}ExecStart={exec_start}
{('ExecStop=' + exec_stop + '\n') if exec_stop else ''}Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
"""


# --------------------------------------------------------------------------- #
# runtime 型版本探针
# --------------------------------------------------------------------------- #


def build_runtime_probe(type_: str, prefix: str) -> str:
    """返回 runtime 型版本探测命令（成功->running，失败->error）。"""
    if type_ == "jdk":
        return f"{prefix}/bin/java -version"
    if type_ == "nodejs":
        return f"{prefix}/bin/node -v"
    if type_ == "python":
        return f"{prefix}/bin/python3 --version"
    return f"true"


# --------------------------------------------------------------------------- #
# 便捷辅助
# --------------------------------------------------------------------------- #


def unit_name(type_: str, name: str) -> str:
    """service 型 systemd 单元名（含 .service 后缀）。"""
    return f"sp-mw-{type_}-{name}.service"


def unit_file_path(type_: str, name: str) -> str:
    """service 型单元文件绝对路径。"""
    return f"/etc/systemd/system/{unit_name(type_, name)}"


def install_prefix(type_: str, name: str) -> str:
    """安装前缀。"""
    return f"/opt/service-panel/middleware/{type_}-{name}"


# --------------------------------------------------------------------------- #
# 冒烟自测：生成 8 类安装脚本与服务型 unit 并打印校验（不依赖数据库 / 目标机）
# --------------------------------------------------------------------------- #


def _smoke_inst(type_: str):
    meta = MIDDLEWARE_META[type_]
    return SimpleNamespace(
        name=f"smoke-{type_}",
        version=meta["default_version"],
        port=meta.get("default_port"),
        console_port=meta.get("console_port"),
        extra_config={},
    )


if __name__ == "__main__":
    ok = True
    for t in MIDDLEWARE_META.keys():
        inst = _smoke_inst(t)
        prefix = install_prefix(t, inst.name)
        data_dir = f"{prefix}/data"
        workdir = f"{prefix}/_build"
        res = f"/tmp/{t}-resource"

        script = build_install_script(t, inst, res, prefix, workdir, data_dir)
        print(f"===== {t} (install script) =====")
        print(script)
        # 基本校验：脚本非空且含关键标记
        assert script.strip(), f"{t} 安装脚本为空"
        assert "set -e" in script, f"{t} 安装脚本缺少 set -e"
        assert res in script, f"{t} 安装脚本未引用资源路径 {res}"

        if is_service_type(t):
            unit = build_systemd_unit(t, inst, prefix, data_dir)
            assert unit and "ExecStart=" in unit, f"{t} 未生成 ExecStart"
            assert "[Unit]" in unit and "[Install]" in unit
            print(f"----- {t} (systemd unit) -----")
            print(unit)
        else:
            probe = build_runtime_probe(t, prefix)
            assert probe, f"{t} 未生成探测命令"
            print(f"----- {t} (runtime probe) -----")
            print(probe)
        print(f"[OK] {t} 生成校验通过\n")

    print("ALL TYPES OK" if ok else "FAILED")
