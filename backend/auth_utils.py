import hashlib
import hmac
import os

SALT = os.getenv("AUTH_SALT", "inf4077_yaounde6_default_salt")


def normalize_phone(phone: str) -> str:
    return "".join(ch for ch in str(phone or "") if ch.isdigit() or ch == "+").strip()


def hash_pin(pin: str) -> str:
    clean_pin = str(pin or "").strip()
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        clean_pin.encode("utf-8"),
        SALT.encode("utf-8"),
        100_000,
    )
    return digest.hex()


def verify_pin(pin: str, stored_hash: str) -> bool:
    if not stored_hash:
        return False
    candidate = hash_pin(pin)
    return hmac.compare_digest(candidate, stored_hash)