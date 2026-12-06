import re
from datetime import datetime, timezone
from typing import List, Optional, Tuple
from sqlalchemy.orm import Session
from models import CollectionOrder, PaymentRecord, User


def normalize_service_type(service_type: str) -> str:
    raw = (service_type or "STANDARD").strip().upper()
    if raw in ("VIP", "EXPRESS_VIP"):
        return "VIP"
    if raw == "A_LA_DEMANDE":
        return "A_LA_DEMANDE"
    return "STANDARD"


def validate_payment_phone_for_method(payment_method: str, phone: Optional[str]) -> str:
    digits = re.sub(r"\D", "", str(phone or ""))
    if digits.startswith("237") and len(digits) >= 11:
        digits = digits[3:]

    if len(digits) < 8:
        raise ValueError("Numero de paiement invalide.")

    method = (payment_method or "MTN_MOMO").strip().upper()
    mtn_pattern = re.compile(r"^(67\d{7}|65[0-4]\d{6}|68\d{7})$")
    orange_pattern = re.compile(r"^(69\d{7}|65[5-9]\d{6})$")

    if method == "MTN_MOMO" and not mtn_pattern.match(digits):
        raise ValueError(
            "Ce numero ne correspond pas aux prefixes MTN Mobile Money (ex. 67..., 650-654..., 68...)."
        )
    if method == "ORANGE_MONEY" and not orange_pattern.match(digits):
        raise ValueError(
            "Ce numero ne correspond pas aux prefixes Orange Money (ex. 69..., 655-659...)."
        )

    return digits


def compute_collection_pricing(
    user: User,
    service_type: str,
    days: List[str],
    quantity_kg: float,
) -> Tuple[float, float, float, str]:
    """
    Calcule (excess_kg, extra_fee, total_amount, payment_kind) selon le type de service
    choisi sur le dashboard client :
    - STANDARD : quota hebdomadaire de reference ; depassement -> excedent + frais supplementaires.
    - VIP : service VIP prioritaire et etendu.
    - A_LA_DEMANDE : collecte ponctuelle / hors planning calculee selon la quantite.
    """
    qty = max(0.5, float(quantity_kg))
    stype = normalize_service_type(service_type)

    if stype == "VIP":
        return 0.0, 0.0, 1500.0, "SERVICE_VIP"

    if stype == "A_LA_DEMANDE":
        rate_per_kg = 100.0
        amount = round(qty * rate_per_kg, 2)
        return 0.0, 0.0, amount, "SERVICE_A_LA_DEMANDE"

    clean_days = [d.strip() for d in (days or []) if d and d.strip()]
    nb_days = max(1, len(clean_days))
    quota = float(user.weekly_quota_kg if user.weekly_quota_kg is not None else 25.0)
    base_amount = 500.0 * nb_days
    excess_kg = round(max(0.0, qty - quota), 2)
    extra_fee = round(excess_kg * 80.0, 2)
    total = round(base_amount + extra_fee, 2)
    kind = "SUPPLEMENT_QUOTA_STANDARD" if extra_fee > 0 else "SERVICE_STANDARD"
    return excess_kg, extra_fee, total, kind


def create_collection_with_payment(
    db: Session,
    user: User,
    service_type: str,
    frequency: str,
    period_label: str,
    days: List[str],
    quantity_kg: float,
    payment_method: str,
    payment_phone: Optional[str] = None,
) -> Tuple[CollectionOrder, PaymentRecord]:
    stype = normalize_service_type(service_type)
    clean_method = (payment_method or "MTN_MOMO").strip().upper()
    validate_payment_phone_for_method(clean_method, payment_phone or user.phone)

    excess_kg, extra_fee, total_amount, payment_kind = compute_collection_pricing(
        user=user,
        service_type=stype,
        days=days,
        quantity_kg=quantity_kg,
    )

    clean_days = [d.strip() for d in (days or []) if d and d.strip()]
    clean_period = (period_label or "").strip() or "Semaine courante"
    days_str = ", ".join(clean_days) if clean_days else clean_period

    order = CollectionOrder(
        user_id=user.id,
        service_type=stype,
        frequency=(frequency or "HEBDOMADAIRE").upper(),
        period_label=clean_period,
        days_label=days_str,
        quantity_kg=round(float(quantity_kg), 2),
        excess_kg=excess_kg,
        extra_fee=extra_fee,
        total_amount=total_amount,
        status="PAYEE_EN_ATTENTE",
    )
    db.add(order)
    db.flush()

    ts = int(datetime.now(timezone.utc).timestamp())
    reference = f"TX-{ts}-{order.id}"

    payment = PaymentRecord(
        user_id=user.id,
        collection_id=order.id,
        payment_kind=payment_kind,
        method=clean_method,
        reference=reference,
        amount=total_amount,
        status="CONFIRME",
    )
    db.add(payment)
    db.commit()
    db.refresh(order)
    db.refresh(payment)
    return order, payment