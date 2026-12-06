import { ApiService, clearSession, getSession } from "./api.js";
import { mountChatbotWidget } from "./chatbot.js";

let currentUser = null;
let employeesList = [];
const APPROVED_STORAGE_KEY = "inf4077_approved_employees";

function getLocalApprovedIds() {
  try {
    const raw = localStorage.getItem(APPROVED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

function setLocalApprovedId(userId) {
  const ids = getLocalApprovedIds();
  ids.add(String(userId));
  localStorage.setItem(APPROVED_STORAGE_KEY, JSON.stringify(Array.from(ids)));
}

function isUserApproved(user) {
  const approvedIds = getLocalApprovedIds();
  if (user && (approvedIds.has(String(user.id)) || approvedIds.has(String(user.phone)))) {
    return true;
  }
  if (typeof user?.is_approved === "boolean") return user.is_approved;
  if (typeof user?.approved === "boolean") return user.approved;
  const st = String(user?.status || user?.approval_status || "").toUpperCase();
  return !["EN_ATTENTE", "PENDING", "PENDING_ADMIN_APPROVAL", "NON_VALIDE"].includes(st);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">");
}

function formatFcfa(amount) {
  return `${Number(amount || 0).toLocaleString("fr-FR")} FCFA`;
}

function showAlert(message, isError = false) {
  const el = document.getElementById("adminAlert");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
}

function renderAdminStats(users, collections, payments) {
  const clientsCount = users.filter((u) => String(u.role || "").toUpperCase() === "CLIENT").length;
  const empCount = users.filter((u) => ["EMPLOYEE", "EMPLOYE"].includes(String(u.role || "").toUpperCase())).length;
  const revenue = payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);

  const stats = [
    { label: "Clients", value: String(clientsCount) },
    { label: "Personnel", value: String(empCount) },
    { label: "Collectes", value: String(collections.length) },
    { label: "Revenus cumules", value: formatFcfa(revenue) }
  ];

  document.getElementById("adminStats").innerHTML = stats
    .map(
      (s) => `<div class="stat-box">
        <span class="stat-label">${escapeHtml(s.label)}</span>
        <span class="stat-value">${escapeHtml(s.value)}</span>
      </div>`
    )
    .join("");
}

function renderAdminCollections(collections) {
  const box = document.getElementById("adminCollectionsList");
  if (!collections.length) {
    box.innerHTML = `<p class="muted">Aucune collecte enregistree pour l'instant.</p>`;
    return;
  }

  const optionsHtml = employeesList.length
    ? employeesList
        .map((e) => {
          const pendingTag = isUserApproved(e) ? "" : " (En attente validation)";
          return `<option value="${e.id}">${escapeHtml(e.full_name)} (${escapeHtml(e.zone_name || "Yaounde 6")})${escapeHtml(pendingTag)}</option>`;
        })
        .join("")
    : `<option value="">Aucun employe disponible</option>`;

  box.innerHTML = collections
    .map(
      (c) => `<article class="list-item">
        <div class="item-top">
          <strong>#${c.id} — ${escapeHtml(c.client_name)} • ${escapeHtml(c.service_type)}</strong>
          <span class="tag">${escapeHtml(c.status)}</span>
        </div>
        <div>Zone : <strong>${escapeHtml(c.zone_name || "-")}</strong> • Periode : <strong>${escapeHtml(c.period_label)}</strong> • Jours : <strong>${escapeHtml(c.days_label)}</strong></div>
        <div>Quantite : <strong>${Number(c.quantity_kg)} kg</strong> • Excedent : <strong>${Number(c.excess_kg || 0)} kg</strong> • Supplement : <strong>${formatFcfa(c.extra_fee || 0)}</strong> • Total : <strong>${formatFcfa(c.total_amount)}</strong></div>
        <div>Employe actuel : <strong>${escapeHtml(c.employee_name || "Non affecte")}</strong></div>
        <div class="item-actions">
          <select id="assignSelect-${c.id}" style="max-width: 260px;">
            <option value="">-- Choisir un employe --</option>
            ${optionsHtml}
          </select>
          <button type="button" class="btn btn-primary btn-sm" data-assign-id="${c.id}">Affecter</button>
        </div>
      </article>`
    )
    .join("");

  box.querySelectorAll("button[data-assign-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const colId = Number(btn.dataset.assignId);
      const selectEl = document.getElementById(`assignSelect-${colId}`);
      const empId = Number(selectEl?.value);
      if (!empId) {
        showAlert("Selectionnez un employe avant d'affecter la collecte.", true);
        return;
      }

      try {
        await ApiService.assignEmployee(colId, empId);
        showAlert(`Collecte #${colId} affectee avec succes.`);
        await loadAdminData();
      } catch (err) {
        showAlert(err.message || "Erreur lors de l'affectation.", true);
      }
    });
  });
}

function renderAdminUsers(users) {
  const box = document.getElementById("adminUsersList");
  if (!users.length) {
    box.innerHTML = `<p class="muted">Aucun utilisateur enregistre.</p>`;
    return;
  }

  box.innerHTML = users
    .map((u) => {
      const roleUpper = String(u.role || "").toUpperCase();
      const isEmp = roleUpper === "EMPLOYEE" || roleUpper === "EMPLOYE";
      const approved = isUserApproved(u);

      return `<article class="list-item">
        <div class="item-top">
          <strong>${escapeHtml(u.full_name)} (${escapeHtml(u.phone)})</strong>
          <span class="tag">${escapeHtml(u.role)} ${roleUpper === "CLIENT" && u.plan_type ? "• " + escapeHtml(u.plan_type) : ""} ${
            isEmp ? "• " + (approved ? "VALIDE" : "EN ATTENTE") : ""
          }</span>
        </div>
        <div>Zone : <strong>${escapeHtml(u.zone_name || u.zone || "Yaounde 6")}</strong>${
          roleUpper === "CLIENT" && u.weekly_quota_kg ? ` • Quota : <strong>${Number(u.weekly_quota_kg)} kg/sem</strong>` : ""
        }</div>
        ${
          u.responsibilities
            ? `<div>Responsabilites : <strong>${escapeHtml(u.responsibilities)}</strong></div>`
            : ""
        }
        ${
          isEmp && !approved
            ? `<div class="item-actions">
                <button type="button" class="btn btn-primary btn-sm" data-approve-id="${escapeHtml(u.id ?? "")}" data-approve-phone="${escapeHtml(u.phone || "")}">Valider l'employe</button>
              </div>`
            : ""
        }
      </article>`;
    })
    .join("");

  box.querySelectorAll("button[data-approve-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.approveId;
      const phone = btn.dataset.approvePhone;
      if (id) setLocalApprovedId(id);
      if (phone) setLocalApprovedId(phone);

      if (typeof ApiService.approveEmployee === "function" && id) {
        try {
          await ApiService.approveEmployee(Number(id) || id);
        } catch (_) {
          // Conserve la validation locale si l'endpoint optionnel n'est pas expose
        }
      }

      showAlert(`Inscription de l'employe (${phone || id}) acceptee et validee.`);
      await loadAdminData();
    });
  });
}

function renderAdminPayments(payments) {
  const box = document.getElementById("adminPaymentsList");
  if (!payments.length) {
    box.innerHTML = `<p class="muted">Aucun paiement enregistre pour le moment.</p>`;
    return;
  }

  box.innerHTML = payments
    .map(
      (p) => `<article class="list-item">
        <div class="item-top">
          <strong>Ref : ${escapeHtml(p.reference)}</strong>
          <span class="tag">${escapeHtml(p.status)}</span>
        </div>
        <div>Motif : <strong>${escapeHtml(p.payment_kind)}</strong> • Moyen : <strong>${escapeHtml(p.method)}</strong> • Montant : <strong>${formatFcfa(p.amount)}</strong></div>
      </article>`
    )
    .join("");
}

async function loadAdminData() {
  const [{ users }, { collections }, { payments }] = await Promise.all([
    ApiService.listUsers(),
    ApiService.listCollections(currentUser),
    ApiService.listPayments(currentUser)
  ]);

  const allUsers = Array.isArray(users) ? users : [];
  employeesList = allUsers.filter((u) => ["EMPLOYEE", "EMPLOYE"].includes(String(u.role || "").toUpperCase()));
  renderAdminStats(allUsers, collections || [], payments || []);
  renderAdminCollections(collections || []);
  renderAdminUsers(allUsers);
  renderAdminPayments(payments || []);
}

function bindEvents() {
  document.getElementById("btnLogout").addEventListener("click", () => {
    clearSession();
    window.location.href = "./index.html";
  });

  document.getElementById("employeeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      full_name: document.getElementById("empName").value,
      phone: document.getElementById("empPhone").value,
      zone_name: document.getElementById("empZone").value,
      pin: document.getElementById("empPin").value,
      responsibilities: document.getElementById("empResp").value
    };

    try {
      await ApiService.createEmployee(payload);
      e.target.reset();
      document.getElementById("empZone").value = "Biyem-Assi";
      document.getElementById("empPin").value = "1234";
      showAlert("Membre du personnel ajoute avec succes.");
      await loadAdminData();
    } catch (err) {
      showAlert(err.message || "Erreur lors de l'ajout de l'employe.", true);
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const session = getSession();
  const roleUpper = String(session?.role || session?.user?.role || "").toUpperCase();
  if (!session || (roleUpper !== "ADMIN" && roleUpper !== "ADMINISTRATEUR")) {
    clearSession();
    window.location.href = "./index.html";
    return;
  }

  currentUser = session.user ? { ...session, ...session.user } : session;
  document.getElementById("adminMeta").textContent = `${currentUser.full_name} • Zone : ${currentUser.zone_name || "Yaounde 6"}`;
  mountChatbotWidget();
  bindEvents();
  await loadAdminData();
});