from typing import Dict, List

FAQ_ITEMS: List[Dict] = [
    {
        "keywords": ["standard", "quota", "limite", "hebdomadaire", "depassement", "supplement"],
        "answer": (
            "Les clients standards beneficient d'une quantite hebdomadaire autorisee (25 kg par defaut). "
            "En cas de depassement, des frais supplementaires s'appliquent ou vous pouvez demander une "
            "collecte a la demande."
        ),
    },
    {
        "keywords": ["vip", "avantage", "mensuel", "prioritaire", "priorite", "etendu"],
        "answer": (
            "L'abonnement VIP offre une collecte prioritaire, des conditions etendues et une prise "
            "en charge rapide hors planning regulier."
        ),
    },
    {
        "keywords": ["demande", "ponctuelle", "supplementaire", "planning", "jour", "periode"],
        "answer": (
            "Vous choisissez vos jours et periodes de collecte selon votre zone ou demandez une "
            "collecte a la demande ; l'administration affecte ensuite un employe."
        ),
    },
    {
        "keywords": ["paiement", "payer", "momo", "mtn", "orange", "recu", "historique"],
        "answer": (
            "Les abonnements, frais supplementaires et collectes a la demande se paient via MTN "
            "Mobile Money ou Orange Money avec confirmation et historique des paiements."
        ),
    },
    {
        "keywords": ["employe", "personnel", "itineraire", "affecter", "agent"],
        "answer": (
            "Le personnel de collecte est enregistre avec ses coordonnees et responsabilites, puis "
            "affecte aux clients ou itineraires pour realiser les collectes."
        ),
    },
]

BENCHMARK_DATASET: List[Dict] = [
    {
        "id": "BM-01",
        "question": "Que se passe-t-il si un client standard depasse sa quantite hebdomadaire ?",
        "expected_terms": ["supplementaires", "quota", "demande"],
    },
    {
        "id": "BM-02",
        "question": "Quels sont les avantages d'un client VIP ?",
        "expected_terms": ["prioritaire", "vip"],
    },
    {
        "id": "BM-03",
        "question": "Comment fonctionnent les paiements et l'historique des transactions ?",
        "expected_terms": ["paiements", "historique"],
    },
    {
        "id": "BM-04",
        "question": "Comment le personnel est-il affecte aux collectes ?",
        "expected_terms": ["personnel", "employe", "affecte"],
    },
]


def answer_question(question: str) -> str:
    q = (question or "").lower().strip()
    if not q:
        return "Veuillez poser une question sur les formules Standard/VIP, quotas, collectes ou paiements."

    best_item = None
    best_score = 0
    for item in FAQ_ITEMS:
        score = sum(1 for kw in item["keywords"] if kw in q)
        if score > best_score:
            best_score = score
            best_item = item

    if best_item and best_score > 0:
        return best_item["answer"]

    return (
        "Je peux vous renseigner sur les abonnements Standard et VIP, les quotas et frais "
        "supplementaires, les collectes a la demande, l'affectation du personnel et les paiements."
    )


def evaluate_benchmark() -> Dict:
    results = []
    passed_count = 0

    for entry in BENCHMARK_DATASET:
        reply = answer_question(entry["question"])
        reply_lower = reply.lower()
        passed = any(term in reply_lower for term in entry["expected_terms"])
        if passed:
            passed_count += 1
        results.append(
            {
                "id": entry["id"],
                "question": entry["question"],
                "passed": passed,
                "response": reply,
            }
        )

    total = len(BENCHMARK_DATASET)
    score_pct = round((passed_count / total) * 100, 1) if total else 0.0
    return {
        "passed": passed_count,
        "total": total,
        "score_pct": score_pct,
        "results": results,
    }