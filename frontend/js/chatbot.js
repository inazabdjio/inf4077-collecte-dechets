import { ApiService, getSession } from "./api.js";

const LOCAL_FAQ = [
  {
    keywords: [
      "connexion", "connecter", "inscription", "inscrire", "compte", "nom complet", "pin"
    ],
    answer:
      "L'inscription se fait sans formule imposee a l'avance ; la connexion utilise votre nom complet et votre code PIN."
  },
  {
    keywords: [
      "standard", "quota", "limite", "hebdomadaire", "depassement",
      "supplement", "supplementaires", "25", "kg", "kilo", "kilos", "80"
    ],
    answer:
      "Service Standard : quota de reference de 25 kg/semaine, 500 FCFA par jour choisi, et 80 FCFA/kg en cas de depassement (ou choix du Service A la demande)."
  },
  {
    keywords: [
      "vip", "avantage", "avantages", "mensuel", "prioritaire",
      "priorite", "etendu", "express", "rapide", "1500"
    ],
    answer:
      "Service VIP : selectionnable directement sur le tableau de bord client, avec collecte prioritaire, conditions etendues et forfait de 1 500 FCFA."
  },
  {
    keywords: [
      "demande", "ponctuelle", "supplementaire", "planning", "jour",
      "jours", "periode", "periodes", "vider", "ordures", "poubelle", "zone", "quartier", "service", "services"
    ],
    answer:
      "Sur le tableau de bord client, choisissez entre Service Standard, Service VIP ou Service A la demande (100 FCFA/kg), renseignez la periode, les jours et la quantite (kg), saisissez votre numero de paiement MTN ou Orange et validez."
  },
  {
    keywords: [
      "paiement", "paiements", "payer", "momo", "mtn", "orange",
      "historique", "transactions", "cout", "coute", "prix", "tarif", "combien", "fcfa", "numero", "prefixe"
    ],
    answer:
      "Paiements via MTN Mobile Money ou Orange Money avec saisie du numero (prefixes MTN : 67, 650-654, 68 ; Orange : 69, 655-659) et historique des transactions dans l'application."
  },
  {
    keywords: [
      "employe", "personnel", "itineraire", "affecter", "affecte",
      "agent", "statut", "etat", "termine", "en cours", "validation", "admin"
    ],
    answer:
      "Les comptes employes sont soumis a la validation de l'administrateur, puis affectes aux collectes avec suivi du statut."
  }
];

const LOCAL_BENCHMARK = [
  {
    id: "BM-01",
    question: "Que se passe-t-il si un client standard depasse sa quantite hebdomadaire ?",
    expectedTerms: ["supplementaires", "quota", "demande", "depassement"]
  },
  {
    id: "BM-02",
    question: "Quels sont les avantages d'un client VIP ?",
    expectedTerms: ["prioritaire", "vip"]
  },
  {
    id: "BM-03",
    question: "Comment fonctionnent les paiements et l'historique des transactions ?",
    expectedTerms: ["paiements", "historique", "mtn", "orange"]
  },
  {
    id: "BM-04",
    question: "Comment le personnel est-il affecte aux collectes ?",
    expectedTerms: ["personnel", "employe", "affecte"]
  }
];

function sanitizeDisplayText(text) {
  return String(text || "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/[*]/g, "")
    .trim();
}

function extractReplyText(remote) {
  if (!remote) return "";
  if (typeof remote === "string") return sanitizeDisplayText(remote);

  if (typeof remote.reply === "string") {
    return sanitizeDisplayText(remote.reply);
  }
  if (remote.reply && typeof remote.reply === "object" && typeof remote.reply.reply === "string") {
    return sanitizeDisplayText(remote.reply.reply);
  }
  if (typeof remote.answer === "string") {
    return sanitizeDisplayText(remote.answer);
  }
  if (typeof remote.message === "string") {
    return sanitizeDisplayText(remote.message);
  }
  return "";
}

export function localChatbotAnswer(question) {
  const raw = String(question || "").trim();
  const q = raw.toLowerCase();
  if (!q) {
    return "Posez une question sur les regles reelles de l'application (services Standard/VIP/A la demande, collectes, paiements MTN/Orange, roles).";
  }

  const matches = [];
  for (const item of LOCAL_FAQ) {
    let score = 0;
    for (const kw of item.keywords) {
      if (q.includes(kw)) score += 1;
    }
    if (score > 0) {
      matches.push({ score, answer: item.answer });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  if (matches.length > 0) {
    return sanitizeDisplayText(matches[0].answer);
  }

  return (
    "Je reponds a partir des regles reelles de l'application INF 4077 : " +
    "connexion par nom complet et code PIN, choix des trois services (Standard, VIP, A la demande) sur le tableau de bord client, " +
    "paiements MTN Mobile Money / Orange Money avec numero et historique des transactions, validation des employes et affectation aux collectes."
  );
}

export async function getChatbotReply(question) {
  try {
    const session = getSession();
    const context = session
      ? { role: session.role, zone: session.zone_name || "" }
      : {};
    const remote = await ApiService.askChatbot(question, context);
    const extracted = extractReplyText(remote);
    if (extracted) {
      return extracted;
    }
  } catch (_) {
    // Repli local si le serveur ne repond pas
  }
  return localChatbotAnswer(question);
}

export async function runChatbotBenchmark() {
  try {
    const remote = await ApiService.fetchBenchmark();
    if (remote && Array.isArray(remote.results) && remote.results.length > 0) {
      return remote;
    }
  } catch (_) {
    // Repli local
  }

  const results = LOCAL_BENCHMARK.map((item) => {
    const response = localChatbotAnswer(item.question);
    const lower = response.toLowerCase();
    const passed = item.expectedTerms.some((term) => lower.includes(term.toLowerCase()));
    return {
      id: item.id,
      question: item.question,
      passed,
      response
    };
  });

  const passedCount = results.filter((r) => r.passed).length;
  const total = results.length;
  const scorePct = total ? Math.round((passedCount / total) * 1000) / 10 : 0;

  return {
    passed: passedCount,
    total,
    score_pct: scorePct,
    results
  };
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">");
}

export function mountChatbotWidget({
  logId = "chatLog",
  formId = "chatForm",
  inputId = "chatInput",
  benchBtnId = "btnBenchmark",
  benchBoxId = "benchmarkBox"
} = {}) {
  const logEl = document.getElementById(logId);
  const formEl = document.getElementById(formId);
  const inputEl = document.getElementById(inputId);
  const benchBtn = document.getElementById(benchBtnId);
  const benchBox = document.getElementById(benchBoxId);

  if (!logEl || !formEl || !inputEl) return;

  const appendMessage = (sender, text) => {
    const bubble = document.createElement("div");
    bubble.className = `msg-bubble ${sender}`;
    const rawText = typeof text === "string" ? text : extractReplyText(text) || String(text ?? "");
    bubble.textContent = sanitizeDisplayText(rawText);
    logEl.appendChild(bubble);
    logEl.scrollTop = logEl.scrollHeight;
  };

  appendMessage(
    "bot",
    "Bonjour ! Posez une question sur le fonctionnement de l'application (services Standard, VIP, A la demande, paiements MTN/Orange, collectes, roles)."
  );

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const question = inputEl.value.trim();
    if (!question) return;

    appendMessage("user", question);
    inputEl.value = "";
    inputEl.disabled = true;

    try {
      const reply = await getChatbotReply(question);
      appendMessage("bot", reply);
    } finally {
      inputEl.disabled = false;
      inputEl.focus();
    }
  });

  if (benchBtn && benchBox) {
    benchBtn.addEventListener("click", async () => {
      benchBtn.disabled = true;
      benchBox.classList.remove("hidden");
      benchBox.style.display = "block";
      benchBox.textContent = "Evaluation du benchmark en cours...";

      try {
        const report = await runChatbotBenchmark();
        const lines = report.results
          .map(
            (r) =>
              `• <strong>${escapeHtml(r.id)}</strong> [${r.passed ? "OK" : "ECHEC"}] : ${escapeHtml(r.question)}`
          )
          .join("<br/>");
        benchBox.innerHTML = `<strong>Score Benchmark : ${report.passed}/${report.total} (${report.score_pct}%)</strong><br/>${lines}`;
      } finally {
        benchBtn.disabled = false;
      }
    });
  }
}
