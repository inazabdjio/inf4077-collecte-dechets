import { ApiService, getSession } from "./api.js";

const LOCAL_FAQ = [
  {
    keywords: [
      "standard", "quota", "limite", "hebdomadaire", "depassement",
      "supplement", "supplementaires", "25", "kg", "kilo", "kilos", "80"
    ],
    answer:
      "Formule Standard : quota de reference de 25 kg/semaine, 500 FCFA par jour choisi, et 80 FCFA/kg en cas de depassement (ou option de collecte a la demande)."
  },
  {
    keywords: [
      "vip", "avantage", "avantages", "mensuel", "prioritaire",
      "priorite", "etendu", "express", "rapide", "1500", "2000"
    ],
    answer:
      "Formule VIP : collecte prioritaire / express VIP, conditions etendues et forfait mensuel de 1 500 FCFA (service express VIP inclus en VIP ou 2 000 FCFA hors VIP)."
  },
  {
    keywords: [
      "demande", "ponctuelle", "supplementaire", "planning", "jour",
      "jours", "periode", "periodes", "vider", "ordures", "poubelle", "zone", "quartier"
    ],
    answer:
      "Vous pouvez choisir une collecte a la demande (hors planning regulier) ou une collecte planifiee, indiquer la quantite estimee (kg), payer via MTN Mobile Money ou Orange Money et suivre l'affectation d'un employe."
  },
  {
    keywords: [
      "paiement", "paiements", "payer", "momo", "mtn", "orange",
      "historique", "transactions", "cout", "coute", "prix", "tarif", "combien", "fcfa", "100", "50"
    ],
    answer:
      "Paiements via MTN Mobile Money ou Orange Money avec historique des transactions dans l'application. Collecte a la demande : 100 FCFA/kg (Standard) ou 50 FCFA/kg (VIP)."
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
    expectedTerms: ["supplementaires", "quota", "demande"]
  },
  {
    id: "BM-02",
    question: "Quels sont les avantages d'un client VIP ?",
    expectedTerms: ["prioritaire", "vip"]
  },
  {
    id: "BM-03",
    question: "Comment fonctionnent les paiements et l'historique des transactions ?",
    expectedTerms: ["paiements", "historique"]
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
    return "Posez une question sur les regles reelles de l'application (formules Standard/VIP, collectes, paiements, roles).";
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
    "Je ne peux repondre qu'a partir des informations reelles de l'application INF 4077 : " +
    "formules Standard (25 kg/sem) et VIP, collectes planifiees ou a la demande, " +
    "paiements MTN Mobile Money / Orange Money et historique des transactions, validation des employes et affectation aux collectes."
  );
}

export async function getChatbotReply(question) {
  try {
    const session = getSession();
    const context = session
      ? { role: session.role, zone: session.zone_name || "", plan: session.plan_type || "" }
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
    "Bonjour ! Posez une question sur ce qui existe reellement dans l'application (formules Standard/VIP, collectes, paiements, roles)."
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