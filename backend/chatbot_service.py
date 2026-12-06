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
    "Tu es l'assistant officiel de l'application INF 4077 de gestion de collecte des dechets a Yaounde 6. "
    "REGLE ABSOLUE : Tu dois dire UNIQUEMENT ce qui existe reellement dans l'application et dans les regles ci-dessous, "
    "sans jamais inventer, extrapoler ou promettre des fonctions inexistantes (par exemple, n'invente pas de 'recu' "
    "s'il n'est pas mentionne, ni de delais non specifies). Si une information ne figure pas dans les regles ou le contexte "
    "fourni, dis-le clairement et honnetement au lieu de deviner. Reponds en francais clair, direct et concis, "
    "en texte brut sans asterisques (** ou *).\n\n"
    "FAITS REELS DE L'APPLICATION :\n"
    "- Localisation / contexte : application de gestion de collecte des dechets a Yaounde 6.\n"
    "- Roles : Client (Standard ou VIP), Employe (compte soumis a validation par l'administrateur et affecte aux collectes), Administrateur.\n"
    "- Formule Standard : quota de reference de 25 kg/semaine ; 500 FCFA par jour choisi de base ; "
    "en cas de depassement, frais supplementaires de 80 FCFA/kg d'excedent ou possibilite de demander une collecte a la demande.\n"
    "- Formule VIP : collecte prioritaire / express VIP, conditions etendues, forfait mensuel de 1 500 FCFA "
    "(service express VIP inclus en VIP ou 2 000 FCFA pour non-VIP ; collecte a la demande a 50 FCFA/kg en VIP contre 100 FCFA/kg en Standard).\n"
    "- Collecte planifiee et collecte a la demande : choix du type de service (collecte planifiee ou collecte a la demande), "
    "periode/creneau, jours souhaites (pour les collectes planifiees) et quantite estimee (kg) ; "
    "l'administrateur affecte un employe aux collectes et l'etat/statut de la collecte est suivi.\n"
    "- Paiements : paiement via MTN Mobile Money ou Orange Money avec historique des transactions dans l'application."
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
            "Posez une question sur les regles reelles de l'application : formules Standard (25 kg/sem) et VIP, "
            "collecte planifiee ou a la demande, tarifs et paiements MTN Mobile Money / Orange Money, ou roles.",
            "empty_prompt",
            0.9,
        )

    matches: list[tuple[str, float, str]] = []

    if _has_any(norm_q, [
        "cout", "coute", "prix", "tarif", "combien", "payer", "paiement",
        "mtn", "orange", "mobile money", "om", "momo", "frais", "fcfa", "montant", "historique"
    ]):
        matches.append((
            "paiement_tarifs",
            0.96,
            "Paiements via MTN Mobile Money ou Orange Money avec historique des transactions dans l'application. "
            "Collecte a la demande : 100 FCFA/kg en Standard ou 50 FCFA/kg en VIP. "
            "Collecte planifiee Standard (quota 25 kg/sem) : 500 FCFA par jour choisi + 80 FCFA/kg d'excedent. "
            "VIP : forfait mensuel de 1 500 FCFA (service express VIP inclus en VIP, ou 2 000 FCFA hors VIP)."
        ))

    if _has_any(norm_q, [
        "a la demande", "demande", "vider", "ordures", "poubelle", "pleine", "ponctuel"
    ]):
        matches.append((
            "collecte_a_la_demande",
            0.95,
            "Dans l'application, vous pouvez choisir une collecte a la demande (hors planning regulier), "
            "indiquer la quantite estimee (kg), payer via MTN Mobile Money ou Orange Money (avec historique des transactions) "
            "et suivre l'affectation d'un employe par l'administration ainsi que le statut de la collecte."
        ))

    if _has_any(norm_q, [
        "vip", "express", "standard", "formule", "abonnement", "quota", "depassement", "semaine", "25", "kg"
    ]):
        matches.append((
            "formules_et_quotas",
            0.94,
            "Formule Standard : quota de reference de 25 kg/semaine, 500 FCFA par jour choisi, "
            "et 80 FCFA/kg en cas de depassement (ou option de collecte a la demande). "
            "Formule VIP : collecte prioritaire / express VIP, conditions etendues et forfait mensuel de 1 500 FCFA."
        ))

    if _has_any(norm_q, [
        "employe", "personnel", "itineraire", "affecter", "affecte", "agent", "statut", "validation", "admin"
    ]):
        matches.append((
            "personnel_et_statuts",
            0.92,
            "Les comptes employes sont soumis a la validation de l'administrateur. "
            "L'administrateur affecte ensuite les employes aux collectes et l'etat de la collecte est suivi dans l'application."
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
        f"Je ne peux repondre qu'a partir des informations reelles de l'application INF 4077{zone_note} : "
        "formules Standard (25 kg/sem) et VIP, collectes planifiees ou a la demande, "
        "paiements MTN Mobile Money / Orange Money et historique des transactions, validation des employes et affectation aux collectes.",
        "out_of_scope_honest",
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
            ["supplementaires", "quota", "demande", "excedent", "80"],
        ),
        (
            "BM-02",
            "Quels sont les avantages d'un client VIP ?",
            ["prioritaire", "vip", "priorite", "etendues"],
        ),
        (
            "BM-03",
            "Comment fonctionnent les paiements et l'historique des transactions ?",
            ["paiements", "historique", "mtn", "orange", "transactions"],
        ),
        (
            "BM-04",
            "Comment le personnel est-il affecte aux collectes ?",
            ["personnel", "employe", "affecte", "affectes", "administrateur"],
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