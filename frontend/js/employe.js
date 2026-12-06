import { ApiService, clearSession, getSession } from "./api.js";
import { mountChatbotWidget } from "./chatbot.js";

let currentUser = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">");
}

function showAlert(message, isError = false) {
  const el = document.getElementById("empAlert");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
}

function renderEmpStats(collections) {
  const assigned = collections.length;
  const inProgress = collections.filter((c) => c.status === "EN_COURS").length;
  const done = collections.filter((c) => c.status === "COLLECTEE").length;
  const totalKg = collections.reduce((acc, c) => acc + Number(c.quantity_kg || 0), 0);

  document.getElementById("empMeta").textContent = `${currentUser.full_name} • Zone : ${currentUser.zone_name} • Tel : ${currentUser.phone}`;
  document.getElementById("empResponsibilities").textContent =
    currentUser.responsibilities || "Collecte des dechets menagers et suivi des demandes affectees.";

  const stats = [
    { label: "Affectees", value: String(assigned) },
    { label: "En cours", value: String(inProgress) },
    { label: "Collectees", value: String(done) },
    { label: "Volume total", value: `${totalKg.toFixed(1)} kg` }
  ];

  document.getElementById("empStats").innerHTML = stats
    .map(
      (s) => `<div class="stat-box">
        <span class="stat-label">${escapeHtml(s.label)}</span>
        <span class="stat-value">${escapeHtml(s.value)}</span>
      </div>`
    )
    .join("");
}

function renderEmpCollections(collections) {
  const box = document.getElementById("empCollectionsList");
  if (!collections.length) {
    box.innerHTML = `<p class="muted">Aucune collecte ne vous est affectee pour le moment.</p>`;
    return;
  }

  box.innerHTML = collections
    .map((c) => {
      const canStart = c.status === "AFFECTEE" || c.status === "PAYEE_EN_ATTENTE";
      const canFinish = c.status !== "COLLECTEE";

      return `<article class="list-item">
        <div class="item-top">
          <strong>#${c.id} — ${escapeHtml(c.client_name)} (${escapeHtml(c.service_type)})</strong>
          <span class="tag">${escapeHtml(c.status)}</span>
        </div>
        <div>Zone : <strong>${escapeHtml(c.zone_name || currentUser.zone_name)}</strong> • Periode : <strong>${escapeHtml(c.period_label)}</strong> • Jours : <strong>${escapeHtml(c.days_label)}</strong></div>
        <div>Quantite : <strong>${Number(c.quantity_kg)} kg</strong> • Excedent : <strong>${Number(c.excess_kg || 0)} kg</strong></div>
        <div class="item-actions">
          ${
            canStart
              ? `<button type="button" class="btn btn-secondary btn-sm" data-action="EN_COURS" data-id="${c.id}">Demarrer collecte</button>`
              : ""
          }
          ${
            canFinish
              ? `<button type="button" class="btn btn-primary btn-sm" data-action="COLLECTEE" data-id="${c.id}">Marquer collectee</button>`
              : `<span class="tag">Terminee</span>`
          }
        </div>
      </article>`;
    })
    .join("");

  box.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const nextStatus = btn.dataset.action;
      try {
        await ApiService.updateStatus(id, nextStatus);
        showAlert(`Statut de la collecte #${id} mis a jour : ${nextStatus}.`);
        await loadEmpData();
      } catch (err) {
        showAlert(err.message || "Erreur lors de la mise a jour.", true);
      }
    });
  });
}

async function loadEmpData() {
  const { collections } = await ApiService.listCollections(currentUser);
  renderEmpStats(collections);
  renderEmpCollections(collections);
}

document.addEventListener("DOMContentLoaded", async () => {
  const session = getSession();
  if (!session || session.role !== "EMPLOYEE") {
    clearSession();
    window.location.href = "./index.html";
    return;
  }

  currentUser = session;
  document.getElementById("btnLogout").addEventListener("click", () => {
    clearSession();
    window.location.href = "./index.html";
  });

  mountChatbotWidget();
  await loadEmpData();
});