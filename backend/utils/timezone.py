from datetime import datetime, timezone, timedelta

BJ_TZ = timezone(timedelta(hours=8))


def bj_now() -> datetime:
    return datetime.now(BJ_TZ)


def to_bj_iso(dt) -> str:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(BJ_TZ).isoformat()


def to_bj_str(dt) -> str:
    if dt is None:
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M:%S")