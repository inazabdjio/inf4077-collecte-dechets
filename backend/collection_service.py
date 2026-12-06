from datetime import datetime, timezone
from typing import List, Tuple
from sqlalchemy.orm import Session
from models import CollectionOrder, PaymentRecord, User


def compute_collection_pricing(
    user: User,
    service_type: str,
    days: List[str],
    quantity_kg: float,
) -> Tuple[float, float, float, str]:
    """
    Calcule (excess_kg, extra_fee, total_amount, payment_kind) selon :
    - Client STANDARD : quota hebdomadaire prédéfini ; dépassement -> frais supplémentaires.
    - Client VIP : abonnement mensuel étendu, priorité et avantages.
    - Collecte A_LA_DEMANDE ou EXPRESS_VIP : demande ponctuelle / hors planning.
    """
    qty = max(0.5, float(quantity_kg))
    plan = (user.plan_type or "STANDARD").upper()
    stype = (service_type or "PLANIFIEE").upper()

    if stype == "EXPRESS_VIP":
        if plan == "VIP":
            return 0.0, 0.0, 0.0, "AVANTAGE_VIP_INCLUS"
        return 0.0, 0.0, 2000.0, "SERVICE_EXPRESS_VIP"

    if stype == "A_LA_DEMANDE":
        rate_per_kg = 50.0 if plan == "VIP" else 100.0
        amount = round(qty * rate_per_kg, 2)
        return 0.0, 0.0, amount, "COLLECTE_A_LA_DEMANDE"

    # Service planifié régulier
    clean_days = [d.strip() for d in (days or []) if d and d.strip()]
    nb_days = max(1, len(clean_days))

    if plan == "VIP":
        return 0.0, 0.0, 1500.0, "ABONNEMENT_MENSUEL_VIP"

    quota = float(user.weekly_quota_kg if user.weekly_quota_kg is not None else 25.0)
    base_amount = 500.0 * nb_days
    excess_kg = round(max(0.0, qty - quota), 2)
    extra_fee = round(excess_kg * 80.0, 2)
    total = round(base_amount + extra_fee, 2)
    kind = "SUPPLEMENT_QUOTA_STANDARD" if extra_fee > 0 else "ABONNEMENT_STANDARD"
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
) -> Tuple[CollectionOrder, PaymentRecord]:
    excess_kg, extra_fee, total_amount, payment_kind = compute_collection_pricing(
        user=user,
        service_type=service_type,
        days=days,
        quantity_kg=quantity_kg,
    )

    clean_days = [d.strip() for d in (days or []) if d and d.strip()]
    clean_period = (period_label or "").strip() or "Semaine courante"
    days_str = ", ".join(clean_days) if clean_days else clean_period

    order = CollectionOrder(
        user_id=user.id,
        service_type=service_type.upper(),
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
        method=(payment_method or "MTN_MOMO").upper(),
        reference=reference,
        amount=total_amount,
        status="CONFIRME",
    )
    db.add(payment)
    db.commit()
    db.refresh(order)
    db.refresh(payment)
    return order, payment