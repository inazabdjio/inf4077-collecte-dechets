from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from database import Base


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    phone = Column(String(30), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="CLIENT")        # CLIENT | EMPLOYEE | ADMIN
    plan_type = Column(String(20), nullable=False, default="STANDARD")   # STANDARD | VIP
    weekly_quota_kg = Column(Float, nullable=False, default=25.0)
    zone_name = Column(String(100), nullable=False, default="Biyem-Assi")
    responsibilities = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    collections = relationship(
        "CollectionOrder",
        back_populates="client",
        foreign_keys="CollectionOrder.user_id",
        cascade="all, delete-orphan",
    )
    payments = relationship(
        "PaymentRecord",
        back_populates="user",
        cascade="all, delete-orphan",
    )


class CollectionOrder(Base):
    __tablename__ = "collections"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    service_type = Column(String(30), nullable=False)        # PLANIFIEE | EXPRESS_VIP | A_LA_DEMANDE
    frequency = Column(String(30), nullable=False, default="HEBDOMADAIRE")
    period_label = Column(String(120), nullable=False, default="Semaine courante")
    days_label = Column(String(180), nullable=False, default="")
    quantity_kg = Column(Float, nullable=False, default=10.0)
    excess_kg = Column(Float, nullable=False, default=0.0)
    extra_fee = Column(Float, nullable=False, default=0.0)
    total_amount = Column(Float, nullable=False, default=0.0)
    status = Column(String(30), nullable=False, default="PAYEE_EN_ATTENTE")
    assigned_employee_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    client = relationship("User", back_populates="collections", foreign_keys=[user_id])
    employee = relationship("User", foreign_keys=[assigned_employee_id])
    payments = relationship("PaymentRecord", back_populates="collection")


class PaymentRecord(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    collection_id = Column(Integer, ForeignKey("collections.id", ondelete="SET NULL"), nullable=True, index=True)
    payment_kind = Column(String(40), nullable=False)
    method = Column(String(30), nullable=False)
    reference = Column(String(64), unique=True, index=True, nullable=False)
    amount = Column(Float, nullable=False)
    status = Column(String(20), nullable=False, default="CONFIRME")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    user = relationship("User", back_populates="payments")
    collection = relationship("CollectionOrder", back_populates="payments")