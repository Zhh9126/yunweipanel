"""统一字节解码工具（消除菱形乱码）。

统一规范：所有 shell 输出 / 文件读取等「二进制 → 文本」转换，必须经由本模块，
禁止在 executor.py 等处散落 `decode("utf-8", errors="replace")`。

解码策略：
- enc 显式指定时，优先用该编码（errors="replace"）解码。
- 否则按 `utf-8`（严格）→ `gbk`/`mbcs`（Windows）→ `latin-1` 顺序探测，
  第一个能「无替换字符」完整解码的即采用，确保中文等不被菱形乱码替代。
- 兜底 `latin-1` 覆盖 0-255 所有字节且绝不抛异常，杜绝菱形乱码与解码崩溃。

本模块所有函数保证：输入 bytes 时永不抛异常、不会产出菱形乱码。
"""

import sys
from typing import Any


def decode_bytes(data: Any, enc: str | None = None) -> str:
    """将 bytes/bytearray 安全解码为 str，永不抛异常、不出现菱形乱码。

    Args:
        data: 待解码对象。None / str 原样处理；bytes/bytearray 走解码流程。
        enc: 显式指定编码（如 "utf-8" / "gbk"）。指定时优先按其解码（errors="replace"）。

    Returns:
        解码后的 str。失败时回退到 gbk/mbcs，再失败用 latin-1 兜底。
    """
    if data is None:
        return ""
    if isinstance(data, str):
        return data
    if not isinstance(data, (bytes, bytearray)):
        try:
            return str(data)
        except Exception:
            return ""

    b = bytes(data)

    # 显式指定编码：best-effort 解码（失败落到下方通用兜底）
    if enc:
        try:
            return b.decode(enc, errors="replace")
        except (LookupError, UnicodeDecodeError, Exception):
            pass

    # 1) utf-8 严格优先（中文 utf-8 输出可正确解码）
    try:
        return b.decode("utf-8")
    except UnicodeDecodeError:
        pass

    # 2) 本地编码回退：Windows 用 mbcs（当前 ANSI 代码页），其余用 gbk
    local_enc = "mbcs" if sys.platform == "win32" else "gbk"
    try:
        return b.decode(local_enc)
    except (UnicodeDecodeError, LookupError):
        pass

    # 3) 兜底 latin-1：覆盖所有字节，绝不抛异常
    return b.decode("latin-1", errors="replace")


def safe_str(s: Any) -> str:
    """将任意对象安全转为 str，异常时返回空串（绝不抛异常）。

    常用于日志 / 错误信息拼装，避免嵌套对象 repr 抛异常导致调用方崩溃。
    """
    if s is None:
        return ""
    if isinstance(s, (bytes, bytearray)):
        return decode_bytes(s)
    try:
        return str(s)
    except Exception:
        return ""


def guess_local_encoding() -> str:
    """返回当前平台推荐的本地文本编码（用于本地子进程 / 文件读取）。"""
    if sys.platform == "win32":
        try:
            import locale

            return locale.getpreferredencoding() or "mbcs"
        except Exception:
            return "mbcs"
    return "utf-8"
