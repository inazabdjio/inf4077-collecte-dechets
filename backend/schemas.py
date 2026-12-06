from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class LoginSchema(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    pin: str = Field(min_length=4, max_length=20)


class RegisterSchema(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=6, max_length=30)
    pin: str = Field(min_length=4, max_length=20)
    role: Literal["CLIENT", "EMPLOYEE", "ADMIN"] = "CLIENT"
    zone_name: str = Field(default="Biyem-Assi", min_length=2, max_length=100)
    responsibilities: str = Field(default="", max_length=300)


class EmployeeCreateSchema(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=6, max_length=30)
    pin: str = Field(default="1234", min_length=4, max_length=20)
    zone_name: str = Field(default="Biyem-Assi", min_length=2, max_length=100)
    responsibilities: str = Field(default="Collecte menagere et suivi d'itineraire", max_length=300)


class UserOutSchema(BaseModel):
    id: int
    full_name: str
    phone: str
    role: str
    plan_type: str
    weekly_quota_kg: float
    zone_name: str
    responsibilities: str

    class Config:
        from_attributes = True


class CollectionCreateSchema(BaseModel):
    user_id: int = Field(gt=0)
    service_type: Literal[
        "STANDARD",
        "VIP",
        "A_LA_DEMANDE",
        "PLANIFIEE",
        "EXPRESS_VIP",
    ] = "STANDARD"
    frequency: str = Field(default="HEBDOMADAIRE", max_length=30)
    period_label: str = Field(default="Semaine 1 (07h-10h)", max_length=120)
    days: List[str] = Field(default_factory=list)
    quantity_kg: float = Field(gt=0, le=5000, default=10.0)
    payment_method: str = Field(default="MTN_MOMO", max_length=30)
    payment_phone: Optional[str] = Field(default=None, max_length=30)


class AssignEmployeeSchema(BaseModel):
    collection_id: int = Field(gt=0)
    employee_id: int = Field(gt=0)


class UpdateStatusSchema(BaseModel):
    status: Literal["PAYEE_EN_ATTENTE", "AFFECTEE", "EN_COURS", "COLLECTEE"]


class CollectionOutSchema(BaseModel):
    id: int
    user_id: int
    client_name: Optional[str] = None
    zone_name: Optional[str] = None
    service_type: str
    frequency: str
    period_label: str
    days_label: str
    quantity_kg: float
    excess_kg: float
    extra_fee: float
    total_amount: float
    status: str
    assigned_employee_id: Optional[int] = None
    employee_name: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class PaymentOutSchema(BaseModel):
    id: int
    user_id: int
    collection_id: Optional[int] = None
    payment_kind: str
    method: str
    reference: str
    amount: float
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class ChatRequestSchema(BaseModel):
    question: str = Field(min_length=1, max_length=500)
