from __future__ import annotations

import os
import base64
from sqlalchemy import TypeDecorator, String, Text
from cryptography.fernet import Fernet
import hashlib

_KEY_SOURCE = os.environ.get("OPS_ENCRYPTION_KEY")
if not _KEY_SOURCE:
    raise RuntimeError("环境变量 OPS_ENCRYPTION_KEY 未设置！请设置一个强随机字符串作为加密密钥。")
_key_bytes = hashlib.sha256(_KEY_SOURCE.encode()).digest()
_fernet = Fernet(base64.urlsafe_b64encode(_key_bytes))


class EncryptedString(TypeDecorator):
    impl = String
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if not value:
            return value
        return _fernet.encrypt(value.encode()).decode()

    def process_result_value(self, value, dialect):
        if not value:
            return value
        try:
            return _fernet.decrypt(value.encode()).decode()
        except Exception:
            return value


class EncryptedText(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if not value:
            return value
        return _fernet.encrypt(value.encode()).decode()

    def process_result_value(self, value, dialect):
        if not value:
            return value
        try:
            return _fernet.decrypt(value.encode()).decode()
        except Exception:
            return value