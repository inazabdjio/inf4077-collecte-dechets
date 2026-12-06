from __future__ import annotations

import re
import time
import unicodedata
from typing import Any


def _normalize(text: str) -> str:
    text = text.lower().strip()
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _has_any(norm_q: str, keywords: list[str]) -> bool:
    return any(re.search(r"\b" + re.escape(kw) + r"\b", norm_q) or kw in norm_q for kw in keywords)


def generate_chatbot_reply(question: str, context: dict[str, Any] | None = None) -> dict[str, Any]:
    start = time.perf_counter()
    ctx = context or {}
    norm_q = _normalize(question or "")

    if not norm_q:
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            "reply": (
                "Posez-moi n'importe quelle question sur l'application de collecte des dechets a Yaounde 6 : "
                "abonnements Standard et VIP, quotas hebdomadaires, frais de depassement, collectes planifiees, "
                "express VIP ou a la demande, paiements MTN / Orange Money, personnel ou suivi des statuts."
            ),
            "intent": "empty_prompt",
            "confidence": 0.9,
            "latency_ms": elapsed_ms,
        }

    answers: list[tuple[str, float, str]] = []

    # 1. Cout / tarifs / prix / paiements
    if _has_any(norm_q, [
        "cout", "coute", "prix", "tarif", "combien", "payer", "paiement",
        "mtn", "orange", "mobile money", "om", "momo", "frais", "fcfa", "montant"
    ]):
        answers.append((
            "paiement_tarifs",
            0.95,
            "Les paiements s'effectuent via MTN Mobile Money ou Orange Money. "
            "Le cout depend de votre formule (Standard avec quota hebdomadaire et calcul automatique des frais en cas de depassement, "
            "ou VIP avec prise en charge prioritaire/etendue) et du type de collecte choisi (planifiee, express VIP ou a la demande). "
            "Chaque demande ou depassement calcule automatiquement le montant a regler et enregistre l'historique dans vos paiements."
        ))

    # 2. Collecte a la demande (3e cas pour vider les ordures)
    if _has_any(norm_q, [
        "a la demande", "demande", "vider", "ordures", "poubelle", "pleine", "urgence", "ponctuel"
    ]):
        answers.append((
            "collecte_a_la_demande",
            0.96,
            "La collecte a la demande permet de demander un passage ponctuel pour vider vos ordures lorsque votre bac est plein en dehors des jours habituels. "
            "Vous soumettez la demande depuis votre espace client, le montant/frais associe est calcule et regle via MTN ou Orange Money, "
            "puis l'administration affecte un employe et vous suivez l'etat de prise en charge en temps reel."
        ))

    # 3. Collecte express VIP et formule VIP vs Standard
    if _has_any(norm_q, [
        "vip", "express", "standard", "formule", "abonnement", "quota", "depassement", "semaine", "hebdomadaire"
    ]):
        answers.append((
            "formules_et_quotas",
            0.95,
            "Deux formules sont proposees : "
            "(1) Standard : dispose d'un quota hebdomadaire de collecte ; en cas de depassement du quota ou de volume supplementaire, "
            "des frais additionnels sont calcules automatiquement. "
            "(2) VIP : offre un traitement prioritaire / express et des conditions etendues pour les collectes."
        ))

    # 4. Jours, planification, horaires et zones (Yaounde 6)
    if _has_any(norm_q, [
        "jour", "jours", "periode", "periodes", "horaire", "heure", "quand", "planif",
        "itineraire", "zone", "quartier", "yaounde", "bastos", "biyem", "mendong", "etoug"
    ]):
        answers.append((
            "planning_et_zones",
            0.92,
            "Pour les collectes planifiees a Yaounde 6, vous indiquez votre zone/quartier et vos preferences de passage. "
            "L'administration organise les tournees et affecte un employe de collecte ; vous pouvez consulter l'avancement "
            "depuis votre tableau de bord."
        ))

    # 5. Personnel / employe / affectation / statuts
    if _has_any(norm_q, [
        "employe", "personnel", "agent", "equipe", "affect", "statut", "etat", "termine", "en cours", "admin"
    ]):
        answers.append((
            "personnel_et_statuts",
            0.92,
            "Chaque collecte passe par des etats suivis dans l'application (en attente, affectee, en cours, terminee). "
            "L'administrateur affecte le personnel disponible aux collectes, et l'employe met a jour l'execution sur le terrain."
        ))

    # 6. Compte / inscription / connexion / roles / apk
    if _has_any(norm_q, [
        "compte", "inscription", "inscrire", "connexion", "connecter", "pin", "role",
        "mot de passe", "deconnexion", "apk", "application", "telephone"
    ]):
        answers.append((
            "comptes_et_acces",
            0.93,
            "Vous pouvez creer librement un compte (Client Standard, Client VIP, Employe ou Administrateur) avec votre nom, "
            "numero de telephone, code PIN (min. 4 caracteres) et quartier. Apres inscription, vous accedez directement a votre espace, "
            "et vous pouvez vous deconnecter ou vous reconnecter a tout moment."
        ))

    # 7. Salutations / aide generale
    if _has_any(norm_q, ["bonjour", "salut", "bonsoir", "hello", "coucou", "aide", "aider", "quoi", "comment"]):
        answers.append((
            "aide_generale",
            0.85,
            "Je peux vous aider sur tout le fonctionnement de la plateforme : formules Standard et VIP, quotas et depassements, "
            "collectes planifiees, express VIP ou a la demande, paiements MTN / Orange Money, affectation des employes et suivi des statuts."
        ))

    if answers:
        # Trie par score puis combine si la question touche a 2 themes clairs
        answers.sort(key=lambda item: item[1], reverse=True)
        top_intent, top_conf, top_reply = answers[0]
        if len(answers) > 1 and answers[1][1] >= 0.90 and answers[1][2] != top_reply:
            combined_reply = f"{top_reply}\n\n{answers[1][2]}"
            intent_name = f"{top_intent}+{answers[1][0]}"
        else:
            combined_reply = top_reply
            intent_name = top_intent
    else:
        # Reponse adaptative meme pour une question hors mot-cle exact
        zone_hint = f" pour votre zone ({ctx.get('zone')})" if ctx.get("zone") else ""
        intent_name = "general_contextual_answer"
        top_conf = 0.82
        combined_reply = (
            f"Voici comment cela fonctionne{zone_hint} dans l'application de collecte des dechets : "
            f"votre question porte sur « {question.strip()} ». "
            "Vous pouvez gerer vos collectes (planifiees, express VIP ou a la demande), verifier les quotas et eventuels "
            "frais supplementaires de votre abonnement Standard ou VIP, regler vos montants par MTN Mobile Money ou Orange Money, "
            "et suivre l'affectation de l'employe jusqu'a la finalisation. Precisez si vous voulez le detail d'un point en particulier."
        )

    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    return {
        "reply": combined_reply,
        "intent": intent_name,
        "confidence": top_conf,
        "latency_ms": elapsed_ms,
    }


def run_chatbot_benchmark() -> dict[str, Any]:
    test_prompts = [
        "Quelles sont les differences entre abonnement Standard et VIP ?",
        "Comment fonctionne la collecte a la demande pour vider mes ordures ?",
        "Comment se passent les frais de depassement de quota et les paiements MTN ou Orange Money ?",
        "Comment l'employe est-il affecte et comment suivre le statut de ma collecte ?",
        "Puis-je creer un compte administrateur ou employe directement ?",
    ]
    results = []
    total_ms = 0.0
    for prompt in test_prompts:
        out = generate_chatbot_reply(prompt)
        total_ms += float(out.get("latency_ms", 0.0))
        results.append({
            "question": prompt,
            "intent": out.get("intent"),
            "confidence": out.get("confidence"),
            "latency_ms": out.get("latency_ms"),
            "reply_preview": str(out.get("reply", ""))[:140],
        })

    avg_ms = round(total_ms / len(test_prompts), 2) if test_prompts else 0.0
    return {
        "total_cases": len(test_prompts),
        "average_latency_ms": avg_ms,
        "results": results,
    }