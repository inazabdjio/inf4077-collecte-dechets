import { ApiService } from "./api.js";

const LOCAL_FAQ = [
  {
    keywords: ["standard", "quota", "limite", "hebdomadaire", "depassement", "supplement"],
    answer:
      "Les clients standards beneficient d'une quantite hebdomadaire autorisee (25 kg par defaut). En cas de depassement, des frais supplementaires s'appliquent ou vous pouvez demander une collecte a la demande."
  },
  {
    keywords: ["vip", "avantage", "mensuel", "prioritaire", "priorite", "etendu"],
    answer:
      "L'abonnement VIP offre une collecte prioritaire, des conditions etendues et une prise en charge rapide hors planning regulier."
  },
  {
    keywords: ["demande", "ponctuelle", "supplementaire", "planning", "jour", "periode"],
    answer:
      "Vous choisissez vos jours et periodes de collecte selon votre zone ou demandez une collecte a la demande ; l'administration affecte ensuite un employe."
  },
  {
    keywords: ["paiement", "payer", "momo", "mtn", "orange", "recu", "historique"],
    answer:
      "Les abonnements, frais supplementaires et collectes a la demande se paient via MTN Mobile Money ou Orange Money avec confirmation et historique des paiements."
  },
  {
    keywords: ["employe", "personnel", "itineraire", "affecter", "agent"],
    answer:
      "Le personnel de collecte est enregistre avec ses coordonnees et responsabilites, puis affecte aux clients ou itineraires pour realiser les collectes."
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
  const q = String(question || "").toLowerCase().trim();
  if (!q) {
    return "Veuillez poser une question sur les formules Standard/VIP, quotas, collectes ou paiements.";
  }

  let best = null;
  let bestScore = 0;

  for (const item of LOCAL_FAQ) {
    let score = 0;
    for (const kw of item.keywords) {
      if (q.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (best && bestScore > 0) {
    return best.answer;
  }

  return "Je peux vous renseigner sur les abonnements Standard et VIP, les quotas et frais supplementaires, les collectes a la demande, l'affectation du personnel et les paiements.";
}

export async function getChatbotReply(question) {
  const remote = await ApiService.askChatbot(question);
  if (remote && remote.reply) {
    return remote.reply;
  }
  return localChatbotAnswer(question);
}

export async function runChatbotBenchmark() {
  const remote = await ApiService.fetchBenchmark();
  if (remote && Array.isArray(remote.results)) {
    return remote;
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
    } finally {
      inputEl.disabled = false;
      inputEl.focus();
    }
  });

  if (benchBtn && benchBox) {
    benchBtn.addEventListener("click", async () => {
      benchBtn.disabled = true;
      benchBox.classList.remove("hidden");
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