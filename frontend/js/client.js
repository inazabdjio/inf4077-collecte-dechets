import { ApiService, clearSession, getSession } from "./api.js";
import { mountChatbotWidget } from "./chatbot.js";

let currentUser = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">");
}

function formatFcfa(amount) {
  const num = Number(amount || 0);
  return `${num.toLocaleString("fr-FR")} FCFA`;
}

function showAlert(message, isError = false) {
  const el = document.getElementById("clientAlert");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
}

function getSelectedDays() {
  return Array.from(document.querySelectorAll('input[name="days"]:checked')).map((cb) => cb.value);
}

function computeClientEstimate() {
  if (!currentUser) return;
  const serviceType = document.getElementById("serviceType").value;
  const qty = Math.max(0.5, Number(document.getElementById("quantityKg").value) || 0.5);
  const daysCount = Math.max(1, getSelectedDays().length);
  const plan = (currentUser.plan_type || "STANDARD").toUpperCase();
  const quota = Number(currentUser.weekly_quota_kg || 25);

  let amount = 0;
  let detail = "";

  if (serviceType === "EXPRESS_VIP") {
    if (plan === "VIP") {
      amount = 0;
      detail = " (Inclus dans votre avantage VIP)";
    } else {
      amount = 2000;
      detail = " (Tarif service express VIP)";
    }
  } else if (serviceType === "A_LA_DEMANDE") {
    const rate = plan === "VIP" ? 50 : 100;
    amount = Math.round(qty * rate * 100) / 100;
    detail = ` (${rate} FCFA/kg en collecte a la demande)`;
  } else if (plan === "VIP") {
    amount = 1500;
    detail = " (Forfait mensuel VIP etendu)";
  } else {
    const base = 500 * daysCount;
    const excess = Math.max(0, qty - quota);
    const extraFee = Math.round(excess * 80 * 100) / 100;
    amount = Math.round((base + extraFee) * 100) / 100;
    if (extraFee > 0) {
      detail = ` (Base ${formatFcfa(base)} + ${excess.toFixed(1)} kg d'excedent = +${formatFcfa(extraFee)})`;
    } else {
      detail = ` (Dans le quota de ${quota} kg/sem)`;
    }
  }

  document.getElementById("priceEstimate").textContent = `${formatFcfa(amount)}${detail}`;
}

function renderStats(collections, payments) {
  const plan = (currentUser.plan_type || "STANDARD").toUpperCase();
  const quota = Number(currentUser.weekly_quota_kg || 25);
  const totalQty = collections.reduce((acc, c) => acc + Number(c.quantity_kg || 0), 0);
  const totalPaid = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const doneCount = collections.filter((c) => c.status === "COLLECTEE").length;

  document.getElementById("clientPlanBadge").textContent = `CLIENT ${plan}`;
  document.getElementById("clientMeta").textContent = `${currentUser.full_name} • Zone : ${currentUser.zone_name}`;
  document.getElementById("clientPlanDesc").textContent =
    plan === "VIP"
      ? "Formule VIP active : priorite de passage, conditions etendues et tarifs preferentiels sur les demandes ponctuelles."
      : `Formule Standard active : quota de reference de ${quota} kg/semaine. Tout depassement genere un supplement automatique ou peut faire l'objet d'une collecte a la demande.`;

  const stats = [
    { label: "Formule", value: plan },
    { label: "Quota reference", value: plan === "VIP" ? "Etendu VIP" : `${quota} kg/sem` },
    { label: "Collectes (total / faites)", value: `${collections.length} / ${doneCount}` },
    { label: "Volume / Total paye", value: `${totalQty.toFixed(1)} kg • ${formatFcfa(totalPaid)}` }
  ];

  document.getElementById("clientStats").innerHTML = stats
    .map(
      (s) => `<div class="stat-box">
        <span class="stat-label">${escapeHtml(s.label)}</span>
        <span class="stat-value">${escapeHtml(s.value)}</span>
      </div>`
    )
    .join("");
}

function renderCollections(collections) {
  const box = document.getElementById("myCollectionsList");
  if (!collections.length) {
    box.innerHTML = `<p class="muted">Aucune collecte enregistree pour le moment.</p>`;
    return;
  }

  box.innerHTML = collections
    .map(
      (c) => `<article class="list-item">
        <div class="item-top">
          <strong>${escapeHtml(c.service_type)} — ${escapeHtml(c.frequency)}</strong>
          <span class="tag">${escapeHtml(c.status)}</span>
        </div>
        <div>Periode : <strong>${escapeHtml(c.period_label)}</strong> • Jours : <strong>${escapeHtml(c.days_label)}</strong></div>
        <div>Quantite : <strong>${Number(c.quantity_kg)} kg</strong> • Excedent : <strong>${Number(c.excess_kg || 0)} kg</strong> • Supplement : <strong>${formatFcfa(c.extra_fee || 0)}</strong></div>
        <div>Montant total : <strong>${formatFcfa(c.total_amount)}</strong> • Employe affecte : <strong>${escapeHtml(c.employee_name || "En attente d'affectation")}</strong></div>
      </article>`
    )
    .join("");
}

function renderPayments(payments) {
  const box = document.getElementById("myPaymentsList");
  if (!payments.length) {
    box.innerHTML = `<p class="muted">Aucun paiement effectue pour le moment.</p>`;
    return;
  }

  box.innerHTML = payments
    .map(
      (p) => `<article class="list-item">
        <div class="item-top">
          <strong>Ref : ${escapeHtml(p.reference)}</strong>
          <span class="tag">${escapeHtml(p.status)}</span>
        </div>
        <div>Motif : <strong>${escapeHtml(p.payment_kind)}</strong> • Moyen : <strong>${escapeHtml(p.method)}</strong></div>
        <div>Montant : <strong>${formatFcfa(p.amount)}</strong></div>
      </article>`
    )
    .join("");
}

async function loadClientData() {
  const [{ collections }, { payments }] = await Promise.all([
    ApiService.listCollections(currentUser),
    ApiService.listPayments(currentUser)
  ]);
  renderStats(collections, payments);
  renderCollections(collections);
  renderPayments(payments);
}

function bindEvents() {
  document.getElementById("btnLogout").addEventListener("click", () => {
    clearSession();
    window.location.href = "./index.html";
  });

  ["serviceType", "quantityKg"].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", computeClientEstimate);
    el.addEventListener("change", computeClientEstimate);
  });

  document.querySelectorAll('input[name="days"]').forEach((cb) => {
    cb.addEventListener("change", computeClientEstimate);
  });

  document.getElementById("collectionForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      service_type: document.getElementById("serviceType").value,
      frequency: document.getElementById("frequency").value,
      period_label: document.getElementById("periodLabel").value,
      days: getSelectedDays(),
      quantity_kg: Number(document.getElementById("quantityKg").value),
      payment_method: document.getElementById("paymentMethod").value
    };

    try {
      const res = await ApiService.createCollection(currentUser, payload);
      showAlert(
        `Paiement confirme (${res.payment.reference}) pour un montant de ${formatFcfa(res.payment.amount)}. Collecte enregistree.`
      );
      await loadClientData();
      computeClientEstimate();
    } catch (err) {
      showAlert(err.message || "Impossible d'enregistrer la collecte.", true);
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const session = getSession();
  if (!session || session.role !== "CLIENT") {
    clearSession();
    window.location.href = "./index.html";
    return;
  }

  currentUser = session;
  mountChatbotWidget();
  bindEvents();
  computeClientEstimate();
  await loadClientData();
});