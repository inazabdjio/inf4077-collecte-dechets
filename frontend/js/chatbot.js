import { ApiService } from "./api.js";

const LOCAL_FAQ = [
  {
    keywords: [
      "standard", "quota", "limite", "hebdomadaire", "depassement",
      "supplement", "supplementaires", "25", "kg", "kilo", "kilos"
    ],
    answer:
      "Les clients standards beneficient d'une quantite hebdomadaire autorisee (25 kg par defaut). En cas de depassement, des frais supplementaires s'appliquent ou vous pouvez demander une collecte a la demande."
  },
  {
    keywords: [
      "vip", "avantage", "avantages", "mensuel", "prioritaire",
      "priorite", "etendu", "express", "rapide"
    ],
    answer:
      "L'abonnement VIP offre une collecte prioritaire, des conditions etendues et une prise en charge rapide hors planning regulier."
  },
  {
    keywords: [
      "demande", "ponctuelle", "supplementaire", "planning", "jour",
      "jours", "periode", "periodes", "vider", "ordures", "poubelle", "zone", "quartier"
    ],
    answer:
      "Vous choisissez vos jours et periodes de collecte selon votre zone ou demandez une collecte a la demande pour vider vos ordures ; l'administration affecte ensuite un employe."
  },
  {
    keywords: [
      "paiement", "paiements", "payer", "momo", "mtn", "orange",
      "recu", "historique", "transactions", "cout", "coute", "prix", "tarif", "combien", "fcfa"
    ],
    answer:
      "Les abonnements, frais supplementaires et collectes a la demande se paient via MTN Mobile Money ou Orange Money avec confirmation et historique des paiements. Le montant depend de votre formule (Standard ou VIP), d'un eventuel depassement de quota ou du type de collecte demande."
  },
  {
    keywords: [
      "employe", "personnel", "itineraire", "affecter", "affecte",
      "agent", "statut", "etat", "termine", "en cours", "validation", "admin", "administrateur"
    ],
    answer:
      "Le personnel de collecte est enregistre avec ses coordonnees et responsabilites, verifie et valide par l'administrateur, puis affecte aux clients ou itineraires pour realiser les collectes."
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

export function localChatbotAnswer(question) {
  const raw = String(question || "").trim();
  const q = raw.toLowerCase();
  if (!q) {
    return "Veuillez poser une question sur les formules Standard/VIP, quotas, collectes ou paiements.";
  }

  if (["bonjour", "salut", "bonsoir", "hello", "coucou"].some((s) => q.includes(s))) {
    return (
      "Bonjour ! Je peux repondre a vos questions sur les formules Standard (25 kg/semaine) et VIP, " +
      "les frais de depassement, les collectes planifiees ou a la demande, la validation et l'affectation des employes " +
      "et les paiements par MTN Mobile Money ou Orange Money."
    );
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
    if (matches.length > 1 && matches[1].score >= 1 && matches[1].answer !== matches[0].answer) {
      return `${matches[0].answer} ${matches[1].answer}`;
    }
    return matches[0].answer;
  }

  return (
    `Concernant votre question (« ${raw} ») : dans l'application de collecte des dechets a Yaounde 6, ` +
    "les clients Standard disposent d'un quota hebdomadaire (25 kg par defaut, avec frais supplementaires en cas de depassement), " +
    "les clients VIP beneficient d'un service prioritaire, vous pouvez demander une collecte a la demande ou planifiee, " +
    "payer via MTN Mobile Money ou Orange Money avec historique complet, et suivre la validation et l'affectation de l'employe."
  );
}

export async function getChatbotReply(question) {
  try {
    const remote = await ApiService.askChatbot(question);
    if (remote && typeof remote.reply === "string" && remote.reply.trim()) {
      return remote.reply.trim();
    }
  } catch (_) {
    // Repli automatique sur la reponse locale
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
    // Repli automatique sur le benchmark local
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
    bubble.textContent = text;
    logEl.appendChild(bubble);
    logEl.scrollTop = logEl.scrollHeight;
  };

  appendMessage(
    "bot",
    "Bonjour ! Posez-moi une question sur les formules Standard/VIP, quotas, collectes ou paiements."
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
    } catch (_) {
      appendMessage("bot", localChatbotAnswer(question));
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
      } catch (err) {
        benchBox.textContent = `Erreur lors du benchmark : ${err?.message || "inconnue"}`;
      } finally {
        benchBtn.disabled = false;
      }
    });
  }
}