import logging
import requests
from sqlalchemy.orm import Session
from ..models import SystemSetting

logger = logging.getLogger(__name__)

DEFAULT_PROXIES = [
    "https://gh-proxy.org",
    "https://hk.gh-proxy.org",
    "https://cdn.gh-proxy.org",
    "https://edgeone.gh-proxy.org",
    "https://gh-proxy.com"
]

def get_proxy_list(db: Session) -> list:
    setting = db.query(SystemSetting).filter(SystemSetting.key == "github_proxies").first()
    if setting and setting.value is not None:
        # Split by comma and strip whitespace
        proxies = [p.strip() for p in setting.value.split(",") if p.strip()]
        if proxies:
            return proxies
    return DEFAULT_PROXIES

def save_proxy_list(db: Session, proxies: list):
    value = ",".join(proxies)
    setting = db.query(SystemSetting).filter(SystemSetting.key == "github_proxies").first()
    if setting:
        setting.value = value
    else:
        setting = SystemSetting(key="github_proxies", value=value)
        db.add(setting)
    db.commit()

def check_proxy_health(proxy_url: str) -> bool:
    """Check if the proxy is healthy by making a fast request."""
    try:
        # Many gh-proxies return 200 on the root index page.
        res = requests.get(proxy_url, timeout=3)
        return res.status_code < 500
    except Exception:
        return False

def get_active_github_proxy(db: Session, force_check: bool = False) -> str:
    """
    Get the currently active and healthy proxy.
    If the active one is dead or force_check is True, rotate to the next healthy one.
    """
    proxies = get_proxy_list(db)
    if not proxies:
        return ""

    setting_active = db.query(SystemSetting).filter(SystemSetting.key == "github_proxy_active").first()
    active = setting_active.value if setting_active and setting_active.value else None

    if not active or active not in proxies:
        active = proxies[0]

    # Check health
    if force_check or not check_proxy_health(active):
        logger.info(f"Proxy {active} is dead or force checked. Rotating...")
        # Rotate to the next healthy one
        start_index = proxies.index(active) if active in proxies else 0
        for i in range(1, len(proxies) + 1):
            next_index = (start_index + i) % len(proxies)
            candidate = proxies[next_index]
            if check_proxy_health(candidate):
                active = candidate
                logger.info(f"Switched to healthy proxy: {active}")
                break
        
        # Save active
        if setting_active:
            setting_active.value = active
        else:
            new_active = SystemSetting(key="github_proxy_active", value=active)
            db.add(new_active)
        db.commit()

    return active
