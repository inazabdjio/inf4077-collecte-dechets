from __future__ import annotations

import json
import os
import re
import time
import unicodedata
import urllib.error
import urllib.request
from typing import Any

SYSTEM_PROMPT = (
    "Tu es l'assistant officiel de l'application INF4077 de gestion de collecte des dechets a Yaounde 6. "
    "REGLE ABSOLUE : Explique uniquement le fonctionnement, les ecrans, les roles et les procedes reels de "
    "l'application sans jamais inventer, deviner ou calculer de montants d'argent, de prix ou de tarifs. "
    "Ne donne jamais de chiffres d'argent ni de calculs de prix.\n\n"
    "FONCTIONNEMENT REEL DE L'APPLICATION :\n"
    "- Roles : CLIENT (plan STANDARD avec quota de reference de 25 kg/sem ou plan VIP), "
    "EMPLOYEE (compte soumis a validation par l'administrateur avant execution active des collectes) et "
    "ADMIN (validation des employes, affectation des employes aux collectes, suivi des utilisateurs, collectes et paiements).\n"
    "- Espace Client : permet de consulter sa formule et son quota de reference, de planifier une collecte ou faire une "
    "demande en choisissant le Type de service (Collecte Planifiee (Abonnement), Collecte a la demande (Hors planning), "
    "ou Service Express / Prioritaire VIP), la Frequence (Hebdomadaire, Mensuelle, Ponctuelle), la Periode / Creneau horaire, "
    "la Quantite estimee (kg), les Jours de collecte souhaites (Lun a Sam) et le Moyen de paiement (MTN Mobile Money ou Orange Money).\n"
    "- Depassement en formule Standard : lorsque la quantite estimee depasse le quota hebdomadaire de reference (25 kg/sem), "
    "l'excedent correspond a la quantite au-dela du quota et entraine un supplement de quota dans l'estimation, "
    "ou une collecte a la demande selon le besoin.\n"
    "- Collecte a la demande : permet de demander une collecte hors planning regulier en renseignant le type de service "
    "« Collecte a la demande (Hors planning) », la periode/creneau, la quantite estimee (kg), les jours souhaites et le "
    "moyen de paiement (MTN Mobile Money ou Orange Money), puis de suivre l'affectation d'un employe et le statut.\n"
    "- Service Express / Prioritaire VIP et formule VIP : offre un traitement prioritaire et des conditions etendues "
    "dans l'application.\n"
    "- Paiements et suivi : les paiements passent par MTN Mobile Money ou Orange Money avec historique des paiements "
    "et references de transaction ; l'administrateur affecte un employe (statut AFFECTEE) et l'employe valide met a jour "
    "le statut (EN_COURS puis COLLECTEE), visible dans le suivi des collectes."
)


def _normalize(text: str) -> str:
    text = text.lower().strip()
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _has_any(norm_q: str, keywords: list[str]) -> bool:
    return any(re.search(r"\b" + re.escape(kw) + r"\b", norm_q) or kw in norm_q for kw in keywords)


def _clean_plain_text(text: str) -> str:
    cleaned = re.sub(r"\*\*(.*?)\*\*", r"\1", text)
    cleaned = re.sub(r"\*(.*?)\*", r"\1", cleaned)
    cleaned = cleaned.replace("**", "").replace("*", "")
    return re.sub(r"\n{3,}", "\n\n", cleaned).strip()


def _local_fallback_reply(question: str, context: dict[str, Any] | None = None) -> tuple[str, str, float]:
    ctx = context or {}
    norm_q = _normalize(question or "")

    if not norm_q:
        return (
            "Posez une question sur le fonctionnement de l'application : depassement du quota hebdomadaire "
            "en formule Standard (25 kg/sem), collecte a la demande ou planifiee, service express / formule VIP, "
            "paiements MTN Mobile Money ou Orange Money avec historique, validation et affectation des employes et suivi des statuts.",
            "empty_prompt",
            0.9,
        )

    matches: list[tuple[str, float, str]] = []

    if _has_any(norm_q, [
        "standard", "quota", "limite", "hebdomadaire", "depassement",
        "supplement", "supplementaires", "25", "kg", "kilo", "kilos", "excedent"
    ]):
        matches.append((
            "depassement_standard",
            0.96,
            "En formule Standard, le quota hebdomadaire de reference est de 25 kg/sem. Si la quantite estimee "
            "depasse ce quota (par exemple en saisissant une quantite superieure a 25 kg), l'excedent correspond a la "
            "quantite au-dela du quota et ajoute un supplement de quota dans l'estimation, ou vous pouvez choisir une "
            "collecte a la demande, valider le paiement (MTN Mobile Money ou Orange Money) et suivre la collecte."
        ))

    if _has_any(norm_q, [
        "demande", "ponctuelle", "vider", "ordures", "poubelle", "pleine", "planifiee", "planning", "creneau", "periode", "jour"
    ]):
        matches.append((
            "collecte_a_la_demande",
            0.95,
            "Pour obtenir une collecte a la demande dans l'espace client : selectionnez « Collecte a la demande (Hors planning) » "
            "dans Type de service, indiquez la Frequence, la Periode / Creneau horaire, la Quantite estimee (kg) et les "
            "Jours de collecte souhaites, choisissez MTN Mobile Money ou Orange Money, puis validez. L'administrateur affecte "
            "ensuite un employe et vous suivez le statut de la collecte."
        ))

    if _has_any(norm_q, [
        "vip", "avantage", "avantages", "prioritaire", "priorite", "etendu", "express", "rapide"
    ]):
        matches.append((
            "service_vip",
            0.94,
            "La formule VIP et le service Express / Prioritaire VIP permettent de beneficier d'une priorite de passage "
            "et de conditions etendues dans l'application, avec choix du creneau, de la quantite estimee et du moyen de "
            "paiement (MTN Mobile Money ou Orange Money)."
        ))

    if _has_any(norm_q, [
        "paiement", "paiements", "payer", "momo", "mtn", "orange", "historique", "transactions", "reference"
    ]):
        matches.append((
            "paiements_et_historique",
            0.93,
            "Les paiements s'effectuent via MTN Mobile Money ou Orange Money lors de la creation de la collecte, "
            "et l'historique des paiements (avec reference, motif et statut) est visible dans l'application."
        ))

    if _has_any(norm_q, [
        "employe", "personnel", "affecter", "affecte", "agent", "statut", "etat", "validation", "admin", "suivi", "collectee", "en cours"
    ]):
        matches.append((
            "roles_et_suivi",
            0.92,
            "Les comptes employes sont soumis a la validation de l'administrateur avant l'execution active des collectes. "
            "L'administrateur affecte un employe aux collectes (statut AFFECTEE), puis l'employe valide peut passer la "
            "collecte en EN_COURS puis COLLECTEE, avec suivi dans l'application."
        ))

    if matches:
        matches.sort(key=lambda x: x[1], reverse=True)
        intent, conf, reply = matches[0]
        if len(matches) > 1 and matches[1][2] != reply:
            reply = f"{reply}\n\n{matches[1][2]}"
            intent = f"{intent}+{matches[1][0]}"
        return _clean_plain_text(reply), intent, conf

    zone_note = f" (zone : {ctx.get('zone')})" if ctx.get("zone") else ""
    return (
        f"Je reponds sur les procedes de l'application INF4077 a Yaounde 6{zone_note} : "
        "quota hebdomadaire Standard (25 kg/sem) et depassement, collecte planifiee ou a la demande, "
        "service Express / Prioritaire VIP et formule VIP, paiements MTN Mobile Money ou Orange Money avec historique, "
        "validation et affectation des employes par l'administrateur et suivi des statuts.",
        "grounded_process",
        0.85,
    )


def _call_gemini_api(question: str, context: dict[str, Any] | None = None) -> tuple[str | None, str | None]:
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None, "GEMINI_API_KEY_MISSING"

    model = (os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite").strip()
    ctx_str = json.dumps(context or {}, ensure_ascii=False)
    prompt = f"{SYSTEM_PROMPT}\n\nContexte utilisateur : {ctx_str}\n\nQuestion : {question.strip()}"

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [{"text": prompt}],
            }
        ],
        "generationConfig": {
            "temperature": 0.0,
            "maxOutputTokens": 450,
        },
    }

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        candidates = data.get("candidates") or []
        if not candidates:
            return None, "GEMINI_EMPTY_CANDIDATES"
        parts = ((candidates[0].get("content") or {}).get("parts")) or []
        texts = [str(p.get("text", "")).strip() for p in parts if p.get("text")]
        combined = _clean_plain_text("\n".join(t for t in texts if t))
        if not combined:
            return None, "GEMINI_EMPTY_TEXT"
        return combined, None
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")[:200]
        except Exception:
            body = ""
        err_msg = f"HTTP_{exc.code}: {body}"
        print(f"[chatbot_service] Gemini HTTPError: {err_msg}")
        return None, err_msg
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as exc:
        err_msg = f"{type(exc).__name__}: {exc}"
        print(f"[chatbot_service] Gemini error: {err_msg}")
        return None, err_msg


def generate_chatbot_reply(question: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    start = time.perf_counter()
    clean_q = str(question or "").strip()

    gemini_reply, gemini_err = _call_gemini_api(clean_q, context) if clean_q else (None, None)
    if gemini_reply:
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            "reply": gemini_reply,
            "intent": "gemini_llm",
            "confidence": 0.98,
            "provider": "gemini",
            "latency_ms": elapsed_ms,
        }

    reply, intent, conf = _local_fallback_reply(clean_q, context)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    return {
        "reply": reply,
        "intent": intent,
        "confidence": conf,
        "provider": "local_fallback",
        "gemini_error": gemini_err,
        "latency_ms": elapsed_ms,
    }


def answer_question(question: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    return generate_chatbot_reply(question, context)


def run_chatbot_benchmark() -> dict[str, Any]:
    test_prompts = [
        (
            "BM-01",
            "Que se passe-t-il si un client standard depasse sa quantite hebdomadaire ?",
            ["quota", "excedent", "demande", "supplement"],
        ),
        (
            "BM-02",
            "Quels sont les avantages d'un client VIP ?",
            ["vip", "prioritaire", "express"],
        ),
        (
            "BM-03",
            "Comment fonctionnent les paiements et l'historique des transactions ?",
            ["paiements", "historique", "mtn", "orange"],
        ),
        (
            "BM-04",
            "Comment le personnel est-il affecte aux collectes ?",
            ["employe", "employes", "affecte", "affectes", "administrateur"],
        ),
    ]

    results = []
    passed_count = 0
    for bm_id, prompt, expected_terms in test_prompts:
        out = generate_chatbot_reply(prompt)
        response_text = str(out.get("reply", ""))
        lower = _normalize(response_text)
        passed = any(_normalize(term) in lower for term in expected_terms)
        if passed:
            passed_count += 1
        results.append({
            "id": bm_id,
            "question": prompt,
            "passed": passed,
            "provider": out.get("provider", "local_fallback"),
            "latency_ms": out.get("latency_ms", 0),
            "response": response_text,
        })

    total = len(test_prompts)
    score_pct = round((passed_count / total) * 1000) / 10 if total else 0.0
    return {
        "passed": passed_count,
        "total": total,
        "score_pct": score_pct,
        "results": results,
    }


def evaluate_benchmark() -> dict[str, Any]:
    return run_chatbot_benchmark()