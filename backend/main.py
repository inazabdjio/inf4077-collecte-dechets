import re
from typing import Optional
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.orm import Session

from auth_utils import hash_pin, normalize_phone, verify_pin
from chatbot_service import answer_question, evaluate_benchmark
from collection_service import create_collection_with_payment
from database import Base, engine, get_db
from models import CollectionOrder, PaymentRecord, User
from schemas import (
    AssignEmployeeSchema,
    ChatRequestSchema,
    CollectionCreateSchema,
    EmployeeCreateSchema,
    LoginSchema,
    RegisterSchema,
    UpdateStatusSchema,
)

app = FastAPI(title="INF4077 - Collecte des Dechets API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _normalize_full_name(name: str) -> str:
    return re.sub(r"\s+", " ", (name or "").strip()).lower()


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)


@app.api_route("/health", methods=["GET", "HEAD"])
def health_check():
    return {"status": "ok", "service": "inf4077-collecte-dechets"}


@app.post("/api/auth/login")
def login(payload: LoginSchema, db: Session = Depends(get_db)):
    clean_name = re.sub(r"\s+", " ", payload.full_name.strip())
    norm_name = _normalize_full_name(clean_name)

    user = (
        db.query(User)
        .filter(func.lower(func.trim(User.full_name)) == norm_name)
        .first()
    )
    if not user:
        for candidate in db.query(User).all():
            if _normalize_full_name(candidate.full_name) == norm_name:
                user = candidate
                break

    if not user or not verify_pin(payload.pin, user.password_hash):
        raise HTTPException(status_code=401, detail="Nom complet ou code PIN incorrect.")
    return {"user": user}


@app.post("/api/auth/register")
def register(payload: RegisterSchema, db: Session = Depends(get_db)):
    clean_name = re.sub(r"\s+", " ", payload.full_name.strip())
    clean_phone = normalize_phone(payload.phone)
    if len(clean_phone) < 6:
        raise HTTPException(status_code=400, detail="Numero de telephone invalide.")
    if db.query(User).filter(User.phone == clean_phone).first():
        raise HTTPException(status_code=400, detail="Ce numero de telephone existe deja.")

    role = payload.role if payload.role in ("CLIENT", "EMPLOYEE", "ADMIN") else "CLIENT"
    plan = "STANDARD"
    quota = 999.0 if role == "ADMIN" else 25.0
    resp = payload.responsibilities.strip() or (
        "Gestion globale, plannings, personnel et paiements"
        if role == "ADMIN"
        else ("Collecte et suivi des operations affectees" if role == "EMPLOYEE" else "")
    )

    user = User(
        full_name=clean_name,
        phone=clean_phone,
        password_hash=hash_pin(payload.pin),
        role=role,
        plan_type=plan,
        weekly_quota_kg=quota,
        zone_name=payload.zone_name.strip() or "Biyem-Assi",
        responsibilities=resp,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"user": user}


@app.get("/api/users")
def list_users(db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.desc()).all()
    return {"users": users}


@app.post("/api/employees")
def add_employee(payload: EmployeeCreateSchema, db: Session = Depends(get_db)):
    clean_phone = normalize_phone(payload.phone)
    if len(clean_phone) < 6:
        raise HTTPException(status_code=400, detail="Numero de telephone invalide.")
    if db.query(User).filter(User.phone == clean_phone).first():
        raise HTTPException(status_code=400, detail="Un utilisateur avec ce numero existe deja.")

    emp = User(
        full_name=payload.full_name.strip(),
        phone=clean_phone,
        password_hash=hash_pin(payload.pin),
        role="EMPLOYEE",
        plan_type="STANDARD",
        weekly_quota_kg=0.0,
        zone_name=payload.zone_name.strip() or "Biyem-Assi",
        responsibilities=payload.responsibilities.strip(),
    )
    db.add(emp)
    db.commit()
    db.refresh(emp)
    return {"employee": emp}


@app.get("/api/collections")
def get_collections(
    user_id: Optional[int] = None,
    role: Optional[str] = None,
    db: Session = Depends(get_db),
):
    query = db.query(CollectionOrder)
    role_upper = (role or "").upper()
    if role_upper == "EMPLOYEE" and user_id is not None:
        query = query.filter(CollectionOrder.assigned_employee_id == user_id)
    elif role_upper == "CLIENT" and user_id is not None:
        query = query.filter(CollectionOrder.user_id == user_id)

    orders = query.order_by(CollectionOrder.id.desc()).all()
    users_by_id = {u.id: u for u in db.query(User).all()}

    items = []
    for o in orders:
        client = users_by_id.get(o.user_id)
        emp = users_by_id.get(o.assigned_employee_id) if o.assigned_employee_id else None
        items.append(
            {
                "id": o.id,
                "user_id": o.user_id,
                "client_name": client.full_name if client else "Client",
                "zone_name": client.zone_name if client else "",
                "service_type": o.service_type,
                "frequency": o.frequency,
                "period_label": o.period_label,
                "days_label": o.days_label,
                "quantity_kg": o.quantity_kg,
                "excess_kg": o.excess_kg,
                "extra_fee": o.extra_fee,
                "total_amount": o.total_amount,
                "status": o.status,
                "assigned_employee_id": o.assigned_employee_id,
                "employee_name": emp.full_name if emp else None,
                "created_at": o.created_at,
            }
        )
    return {"collections": items}


@app.post("/api/collections")
def create_collection(payload: CollectionCreateSchema, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == payload.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Client introuvable.")

    try:
        order, payment = create_collection_with_payment(
            db=db,
            user=user,
            service_type=payload.service_type,
            frequency=payload.frequency,
            period_label=payload.period_label,
            days=payload.days,
            quantity_kg=payload.quantity_kg,
            payment_method=payload.payment_method,
            payment_phone=payload.payment_phone,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {"collection": order, "payment": payment}


@app.post("/api/collections/assign")
def assign_employee(payload: AssignEmployeeSchema, db: Session = Depends(get_db)):
    order = db.query(CollectionOrder).filter(CollectionOrder.id == payload.collection_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Collecte introuvable.")

    emp = db.query(User).filter(User.id == payload.employee_id, User.role == "EMPLOYEE").first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employe introuvable.")

    order.assigned_employee_id = emp.id
    order.status = "AFFECTEE"
    db.commit()
    db.refresh(order)
    return {"collection": order}


@app.patch("/api/collections/{collection_id}/status")
def update_collection_status(
    collection_id: int,
    payload: UpdateStatusSchema,
    db: Session = Depends(get_db),
):
    order = db.query(CollectionOrder).filter(CollectionOrder.id == collection_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Collecte introuvable.")

    order.status = payload.status
    db.commit()
    db.refresh(order)
    return {"collection": order}


@app.get("/api/payments")
def get_payments(
    user_id: Optional[int] = None,
    role: Optional[str] = None,
    db: Session = Depends(get_db),
):
    query = db.query(PaymentRecord)
    if (role or "").upper() != "ADMIN" and user_id is not None:
        query = query.filter(PaymentRecord.user_id == user_id)
    payments = query.order_by(PaymentRecord.id.desc()).all()
    return {"payments": payments}


@app.post("/api/chatbot/ask")
def chat_ask(payload: ChatRequestSchema):
    return {"reply": answer_question(payload.question)}


@app.get("/api/chatbot/benchmark")
def chat_benchmark():
    return evaluate_benchmark()
