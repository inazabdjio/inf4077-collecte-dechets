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

function normalizeCameroonPhone(rawPhone) {
  let digits = String(rawPhone || "").replace(/\D/g, "");
  if (digits.startsWith("237") && digits.length >= 11) {
    digits = digits.slice(3);
  }
  return digits;
}

function validatePaymentPhone(method, rawPhone) {
  const digits = normalizeCameroonPhone(rawPhone);
  if (!digits || digits.length < 8) {
    return { valid: false, normalized: digits, message: "Veuillez saisir un numero de telephone valide." };
  }

  const mtnPrefix = /^(67\d{7}|65[0-4]\d{6}|68\d{7})$/;
  const orangePrefix = /^(69\d{7}|65[5-9]\d{6})$/;

  if (method === "MTN_MOMO" && !mtnPrefix.test(digits)) {
    return {
      valid: false,
      normalized: digits,
      message: "Ce numero ne correspond pas aux prefixes MTN Mobile Money (ex. 67..., 650-654..., 68...)."
    };
  }

  if (method === "ORANGE_MONEY" && !orangePrefix.test(digits)) {
    return {
      valid: false,
      normalized: digits,
      message: "Ce numero ne correspond pas aux prefixes Orange Money (ex. 69..., 655-659...)."
    };
  }

  return { valid: true, normalized: digits, message: "" };
}

function computeClientEstimate() {
  if (!currentUser) return;
  const serviceType = String(document.getElementById("serviceType")?.value || "STANDARD").toUpperCase();
  const qty = Math.max(0.5, Number(document.getElementById("quantityKg")?.value) || 0.5);
  const daysCount = Math.max(1, getSelectedDays().length);
  const quota = Number(currentUser.weekly_quota_kg || 25);

  let amount = 0;
  let detail = "";

  if (serviceType === "VIP") {
    amount = 1500;
    detail = " (Service VIP prioritaire et etendu)";
  } else if (serviceType === "A_LA_DEMANDE") {
    amount = Math.round(qty * 100 * 100) / 100;
    detail = " (100 FCFA/kg en service a la demande)";
  } else {
    const base = 500 * daysCount;
    const excess = Math.max(0, qty - quota);
    const extraFee = Math.round(excess * 80 * 100) / 100;
    amount = Math.round((base + extraFee) * 100) / 100;
    if (extraFee > 0) {
      detail = ` (Base ${formatFcfa(base)} + ${excess.toFixed(1)} kg d'excedent = +${formatFcfa(extraFee)})`;
    } else {
      detail = ` (Service Standard — Quota ${quota} kg/sem)`;
    }
  }

  const estEl = document.getElementById("priceEstimate");
  if (estEl) {
    estEl.textContent = `${formatFcfa(amount)}${detail}`;
  }
}

function renderStats(collections, payments) {
  const selectedService = String(document.getElementById("serviceType")?.value || "STANDARD").toUpperCase();
  const quota = Number(currentUser.weekly_quota_kg || 25);
  const totalQty = collections.reduce((acc, c) => acc + Number(c.quantity_kg || 0), 0);
  const totalPaid = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const doneCount = collections.filter((c) => c.status === "COLLECTEE").length;

  document.getElementById("clientPlanBadge").textContent = `CLIENT • ${selectedService}`;
  document.getElementById("clientMeta").textContent = `${currentUser.full_name} • Zone : ${currentUser.zone_name}`;
  document.getElementById("clientPlanDesc").textContent =
    "Choisissez directement votre type de service (Standard, VIP ou A la demande) dans le formulaire ci-dessous, indiquez votre quantite et reglez via MTN Mobile Money ou Orange Money.";

  const stats = [
    { label: "Service selectionne", value: selectedService },
    { label: "Quota reference", value: `${quota} kg/sem` },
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
        <div>Motif : <strong>${escapeHtml(p.payment_kind)}</strong> • Moyen : <strong>${escapeHtml(p.method)}</strong>${
          p.phone ? ` • Numero : <strong>${escapeHtml(p.phone)}</strong>` : ""
        }</div>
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

  const serviceTypeEl = document.getElementById("serviceType");
  serviceTypeEl.addEventListener("change", () => {
    computeClientEstimate();
    const badge = document.getElementById("clientPlanBadge");
    if (badge) badge.textContent = `CLIENT • ${String(serviceTypeEl.value || "STANDARD").toUpperCase()}`;
  });

  document.getElementById("quantityKg").addEventListener("input", computeClientEstimate);
  document.getElementById("quantityKg").addEventListener("change", computeClientEstimate);

  document.querySelectorAll('input[name="days"]').forEach((cb) => {
    cb.addEventListener("change", computeClientEstimate);
  });

  document.getElementById("paymentMethod").addEventListener("change", () => {
    const phoneInput = document.getElementById("paymentPhone");
    if (!phoneInput) return;
    const method = document.getElementById("paymentMethod").value;
    phoneInput.placeholder =
      method === "ORANGE_MONEY"
        ? "Ex. 69XXXXXXXX ou 655-659XXXXXXXX"
        : "Ex. 67XXXXXXXX, 650-654XXXXXXXX ou 68XXXXXXXX";
  });

  document.getElementById("collectionForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const method = document.getElementById("paymentMethod").value;
    const rawPhone = document.getElementById("paymentPhone")?.value || currentUser.phone || "";
    const phoneCheck = validatePaymentPhone(method, rawPhone);

    if (!phoneCheck.valid) {
      showAlert(phoneCheck.message, true);
      return;
    }

    const payload = {
      service_type: document.getElementById("serviceType").value,
      frequency: document.getElementById("frequency").value,
      period_label: document.getElementById("periodLabel").value,
      days: getSelectedDays(),
      quantity_kg: Number(document.getElementById("quantityKg").value),
      payment_method: method,
      payment_phone: phoneCheck.normalized
    };

    try {
      const res = await ApiService.createCollection(currentUser, payload);
      showAlert(
        `Paiement confirme (${res.payment.reference}) via ${method} (${phoneCheck.normalized}) pour ${formatFcfa(res.payment.amount)}. Collecte enregistree.`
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
  const phoneInput = document.getElementById("paymentPhone");
  if (phoneInput && currentUser.phone && !phoneInput.value) {
    phoneInput.value = currentUser.phone;
  }

  mountChatbotWidget();
  bindEvents();
  computeClientEstimate();
  await loadClientData();
});
