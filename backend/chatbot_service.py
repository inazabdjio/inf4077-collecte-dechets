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
    "Reponds de facon naturelle, claire, utile et fidele au fonctionnement reel de l'application. "
    "Ne fais jamais de 'rappel' ou de remarque metalinguistique sur ce que l'application calcule ou ne calcule pas, "
    "et n'invente jamais de chiffres ou tarifs fictifs non presents dans le code ou les regles connues. "
    "Explique simplement les procedes et calculs reels de l'application : l'inscription sans formule imposée "
    "a l'avance, la connexion avec le nom complet et le code PIN, le choix direct des trois services sur le "
    "tableau de bord client (Service Standard, Service VIP, Service A la demande), le calcul de l'excedent / "
    "surplus en kg par rapport au quota de reference (par exemple quantite estimee moins le quota de 25 kg/sem), "
    "la frequence, la periode/creneau, les jours souhaites et la quantite estimee en kg, le paiement via MTN "
    "Mobile Money ou Orange Money avec saisie du numero et verification des prefixes operateurs (MTN : 67, "
    "650-654, 68 ; Orange : 69, 655-659) ainsi que l'historique des transactions, la validation et "
    "l'affectation des employes par l'administrateur et le suivi des statuts. "
    "Reponds en francais direct, sans asterisques (** ou *)."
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
    cleaned = re.sub(
        r"\s*Rappel important\s*:.*$",
        "",
        cleaned,
        flags=re.IGNORECASE | re.DOTALL,
    )
    return re.sub(r"\n{3,}", "\n\n", cleaned).strip()


def _local_fallback_reply(question: str, context: dict[str, Any] | None = None) -> tuple[str, str, float]:
    ctx = context or {}
    norm_q = _normalize(question or "")

    if not norm_q:
        return (
            "Posez une question sur le fonctionnement de l'application : connexion par nom complet et code PIN, "
            "choix des trois services (Standard, VIP, A la demande) sur le tableau de bord client, calcul du "
            "surplus/excedent par rapport au quota (25 kg/sem), paiements MTN Mobile Money ou Orange Money avec "
            "prefixes operateurs et historique, validation et affectation des employes et suivi des statuts.",
            "empty_prompt",
            0.9,
        )

    matches: list[tuple[str, float, str]] = []

    if _has_any(norm_q, [
        "connexion", "connecter", "inscription", "inscrire", "compte", "nom complet", "pin", "mot de passe"
    ]):
        matches.append((
            "authentification",
            0.95,
            "Lors de l'inscription, vous renseignez vos informations (nom complet, telephone, code PIN, role et "
            "zone/quartier) sans formule imposee a l'avance. Pour vous connecter ensuite, saisissez votre nom "
            "complet et votre code PIN."
        ))

    if _has_any(norm_q, [
        "surplus", "excedent", "standard", "quota", "limite", "hebdomadaire",
        "depassement", "supplement", "supplementaires", "25", "kg", "kilo", "kilos", "calcul"
    ]):
        matches.append((
            "surplus_et_quota",
            0.96,
            "Dans l'application, le surplus (ou excedent) correspond a la quantite estimee depassant le quota de "
            "reference (par exemple 25 kg/semaine en Service Standard : si vous saisissez 26 kg, l'excedent est de "
            "1.0 kg). Ce depassement genere un supplement de quota dans l'estimation, ou vous pouvez choisir le "
            "Service A la demande, valider le paiement et suivre la collecte."
        ))

    if _has_any(norm_q, [
        "demande", "ponctuelle", "vider", "ordures", "poubelle", "pleine", "planifiee",
        "planning", "creneau", "periode", "jour", "service", "services"
    ]):
        matches.append((
            "services_et_demande",
            0.95,
            "Sur le tableau de bord client, vous choisissez directement entre trois services : Service Standard, "
            "Service VIP ou Service A la demande. Renseignez la frequence, la periode/creneau horaire, la quantite "
            "estimee (kg) et les jours souhaites, saisissez votre numero de paiement MTN ou Orange, puis validez. "
            "L'administrateur affecte ensuite un employe et vous suivez le statut de la collecte."
        ))

    if _has_any(norm_q, [
        "vip", "avantage", "avantages", "prioritaire", "priorite", "etendu", "express", "rapide"
    ]):
        matches.append((
            "service_vip",
            0.94,
            "Le Service VIP se choisit directement sur le tableau de bord client et offre un traitement prioritaire "
            "et etendu, avec choix du creneau, de la quantite estimee et du paiement via MTN Mobile Money ou "
            "Orange Money."
        ))

    if _has_any(norm_q, [
        "paiement", "paiements", "payer", "momo", "mtn", "orange", "historique",
        "transactions", "reference", "numero", "prefixe", "prefixes"
    ]):
        matches.append((
            "paiements_et_historique",
            0.93,
            "Lors du paiement, choisissez MTN Mobile Money ou Orange Money et saisissez le numero correspondant aux "
            "prefixes de l'operateur (MTN : 67, 650-654, 68 ; Orange : 69, 655-659). L'historique des paiements "
            "(avec reference, motif et statut) est ensuite disponible dans l'application."
        ))

    if _has_any(norm_q, [
        "employe", "personnel", "affecter", "affecte", "agent", "statut", "etat",
        "validation", "admin", "suivi", "collectee", "en cours"
    ]):
        matches.append((
            "roles_et_suivi",
            0.92,
            "Les comptes employes sont soumis a la validation de l'administrateur avant l'execution active des collectes. "
            "L'administrateur affecte un employe aux collectes (statut AFFECTEE), puis l'employe valide met a jour le "
            "statut (EN_COURS puis COLLECTEE) avec suivi dans l'application."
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
        f"Je reponds sur le fonctionnement de l'application INF4077 a Yaounde 6{zone_note} : "
        "connexion par nom complet et code PIN, choix des trois services (Standard, VIP, A la demande) sur le "
        "tableau de bord client, calcul du surplus/excedent par rapport au quota (25 kg/sem), paiements MTN "
        "Mobile Money ou Orange Money avec prefixes operateurs et historique, validation et affectation des "
        "employes par l'administrateur et suivi des statuts.",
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
            "temperature": 0.1,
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
