from __future__ import annotations

import os
import base64
from cryptography.fernet import Fernet
import hashlib

_ENCRYPTION_KEY_ENV = "OPS_ENCRYPTION_KEY"

_fernet_instance: Fernet | None = None


def _get_fernet() -> Fernet:
    global _fernet_instance
    if _fernet_instance is not None:
        return _fernet_instance
    key_source = os.environ.get(_ENCRYPTION_KEY_ENV)
    if not key_source:
        raise RuntimeError("环境变量 OPS_ENCRYPTION_KEY 未设置！请设置一个强随机字符串作为加密密钥。")
    key_bytes = hashlib.sha256(key_source.encode()).digest()
    _fernet_instance = Fernet(base64.urlsafe_b64encode(key_bytes))
    return _fernet_instance


def encrypt_value(plaintext: str) -> str:
    if not plaintext:
        return ""
    f = _get_fernet()
    return f.encrypt(plaintext.encode()).decode()


def decrypt_value(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    if not ciphertext.startswith("gAAAA") and not ciphertext.startswith("AAAA"):
        return ciphertext
    try:
        f = _get_fernet()
        return f.decrypt(ciphertext.encode()).decode()
    except Exception:
        return ciphertext


def is_encrypted(value: str) -> bool:
    if not value:
        return False
    return value.startswith("gAAAA") or value.startswith("AAAA")