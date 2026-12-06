/* Couche d'acces API Python (Render) avec repli local si hors ligne */

export const API_BASE_URL = window.API_BASE_URL || "https://inf4077-collecte-dechets.onrender.com";

const SESSION_KEY = "inf4077_session_user";
const FALLBACK_DB_KEY = "inf4077_local_store_v1";
const APPROVED_EMPLOYEES_KEY = "inf4077_approved_employees_v1";

export function saveSession(user) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function getSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function getApprovedEmployeeSet() {
  try {
    const raw = localStorage.getItem(APPROVED_EMPLOYEES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function markEmployeeApprovedLocal(employee) {
  const set = getApprovedEmployeeSet();
  if (employee?.id !== undefined && employee?.id !== null) set.add(String(employee.id));
  if (employee?.phone) set.add(String(employee.phone).trim());
  localStorage.setItem(APPROVED_EMPLOYEES_KEY, JSON.stringify(Array.from(set)));
}

export function isEmployeeApprovedStatus(user) {
  if (!user) return false;
  const approvedSet = getApprovedEmployeeSet();
  if (
    (user.id !== undefined && user.id !== null && approvedSet.has(String(user.id))) ||
    (user.phone && approvedSet.has(String(user.phone).trim()))
  ) {
    return true;
  }
  if (typeof user.is_approved === "boolean") return user.is_approved;
  if (typeof user.approved === "boolean") return user.approved;
  const st = String(user.status || user.approval_status || "").toUpperCase();
  return !["EN_ATTENTE", "PENDING", "PENDING_ADMIN_APPROVAL", "NON_VALIDE"].includes(st);
}

function getLocalStore() {
  const raw = localStorage.getItem(FALLBACK_DB_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {}
  }
  const initial = {
    users: [],
    collections: [],
    payments: []
  };
  localStorage.setItem(FALLBACK_DB_KEY, JSON.stringify(initial));
  return initial;
}

function setLocalStore(db) {
  localStorage.setItem(FALLBACK_DB_KEY, JSON.stringify(db));
}

function normalizeName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

async function requestApi(path, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      ...options
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Erreur serveur (${res.status})`);
    }
    return res.json();
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Failed to fetch: delai d'attente serveur depasse");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const ApiService = {
  async login(fullName, pin) {
    const cleanName = String(fullName || "").trim().replace(/\s+/g, " ");
    const cleanPin = String(pin || "").trim();
    try {
      return await requestApi("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ full_name: cleanName, pin: cleanPin })
      });
    } catch (err) {
      if (err.message && !err.message.includes("Failed to fetch") && !err.message.includes("NetworkError")) {
        throw err;
      }
      const db = getLocalStore();
      const targetNorm = normalizeName(cleanName);
      const user = db.users.find(
        (u) => normalizeName(u.full_name) === targetNorm && String(u.pin || "") === cleanPin
      );
      if (!user) throw new Error("Nom complet ou code PIN incorrect.");
      return { user };
    }
  },

  async register(payload) {
    const cleanName = String(payload.full_name || "").trim().replace(/\s+/g, " ");
    const cleanPhone = String(payload.phone || "").trim();
    const cleanPin = String(payload.pin || "").trim();
    const cleanZone = String(payload.zone_name || "").trim() || "Biyem-Assi";
    const role = ["CLIENT", "EMPLOYEE", "ADMIN"].includes(payload.role) ? payload.role : "CLIENT";

    try {
      return await requestApi("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          full_name: cleanName,
          phone: cleanPhone,
          pin: cleanPin,
          role,
          zone_name: cleanZone
        })
      });
    } catch (err) {
      if (err.message && !err.message.includes("Failed to fetch") && !err.message.includes("NetworkError")) {
        throw err;
      }
      const db = getLocalStore();
      if (db.users.some((u) => u.phone === cleanPhone)) {
        throw new Error("Ce numero de telephone est deja enregistre.");
      }
      const isEmployee = role === "EMPLOYEE";
      const user = {
        id: Date.now(),
        full_name: cleanName,
        phone: cleanPhone,
        pin: cleanPin,
        role,
        plan_type: "STANDARD",
        weekly_quota_kg: role === "ADMIN" ? 999 : 25,
        zone_name: cleanZone,
        responsibilities:
          role === "ADMIN"
            ? "Gestion globale, plannings, personnel et paiements"
            : isEmployee
            ? "Collecte et suivi des operations affectees"
            : "",
        status: isEmployee ? "EN_ATTENTE" : "ACTIF",
        approval_status: isEmployee ? "PENDING_ADMIN_APPROVAL" : "APPROVED",
        is_approved: !isEmployee
      };
      db.users.unshift(user);
      setLocalStore(db);
      return { user };
    }
  },

  async listUsers() {
    try {
      return await requestApi("/api/users");
    } catch {
      return { users: getLocalStore().users };
    }
  },

  async createEmployee(payload) {
    try {
      return await requestApi("/api/employees", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    } catch {
      const db = getLocalStore();
      const emp = {
        id: Date.now(),
        full_name: payload.full_name.trim(),
        phone: payload.phone.trim(),
        pin: payload.pin || "1234",
        role: "EMPLOYEE",
        plan_type: "STANDARD",
        weekly_quota_kg: 0,
        zone_name: payload.zone_name.trim() || "Biyem-Assi",
        responsibilities: payload.responsibilities.trim(),
        status: "ACTIF",
        approval_status: "APPROVED",
        is_approved: true
      };
      db.users.unshift(emp);
      setLocalStore(db);
      return { employee: emp };
    }
  },

  async approveEmployee(employee) {
    markEmployeeApprovedLocal(employee);
    const db = getLocalStore();
    const target = db.users.find(
      (u) =>
        (employee?.id !== undefined && String(u.id) === String(employee.id)) ||
        (employee?.phone && u.phone === employee.phone)
    );
    if (target) {
      target.status = "ACTIF";
      target.approval_status = "APPROVED";
      target.is_approved = true;
      setLocalStore(db);
    }
    return { approved: true };
  },

  async listCollections(user) {
    try {
      const params = new URLSearchParams({ user_id: String(user.id), role: user.role });
      return await requestApi(`/api/collections?${params.toString()}`);
    } catch {
      const db = getLocalStore();
      const enriched = db.collections.map((c) => {
        const client = db.users.find((u) => u.id === c.user_id) || {};
        const emp = db.users.find((u) => u.id === c.assigned_employee_id) || {};
        return {
          ...c,
          client_name: client.full_name || "Client",
          zone_name: client.zone_name || "",
          employee_name: emp.full_name || null
        };
      });
      if (user.role === "ADMIN") return { collections: enriched };
      if (user.role === "EMPLOYEE") {
        return { collections: enriched.filter((c) => c.assigned_employee_id === user.id) };
      }
      return { collections: enriched.filter((c) => c.user_id === user.id) };
    }
  },

  async createCollection(user, payload) {
    try {
      return await requestApi("/api/collections", {
        method: "POST",
        body: JSON.stringify({ user_id: user.id, ...payload })
      });
    } catch {
      const db = getLocalStore();
      const qty = Math.max(0.5, Number(payload.quantity_kg) || 10);
      const stype = String(payload.service_type || "STANDARD").toUpperCase();
      const days = Array.isArray(payload.days) ? payload.days : [];
      const quota = Number(user.weekly_quota_kg || 25);

      let excessKg = 0;
      let extraFee = 0;
      let totalAmount = 0;
      let paymentKind = "SERVICE_STANDARD";

      if (stype === "VIP") {
        totalAmount = 1500;
        paymentKind = "SERVICE_VIP";
      } else if (stype === "A_LA_DEMANDE") {
        totalAmount = Math.round(qty * 100 * 100) / 100;
        paymentKind = "SERVICE_A_LA_DEMANDE";
      } else {
        const base = 500 * Math.max(1, days.length);
        excessKg = Math.round(Math.max(0, qty - quota) * 100) / 100;
        extraFee = Math.round(excessKg * 80 * 100) / 100;
        totalAmount = Math.round((base + extraFee) * 100) / 100;
        paymentKind = extraFee > 0 ? "SUPPLEMENT_QUOTA_STANDARD" : "SERVICE_STANDARD";
      }

      const order = {
        id: Date.now(),
        user_id: user.id,
        service_type: stype,
        frequency: payload.frequency || "HEBDOMADAIRE",
        period_label: payload.period_label || "Semaine courante",
        days_label: days.length ? days.join(", ") : payload.period_label || "Semaine courante",
        quantity_kg: qty,
        excess_kg: excessKg,
        extra_fee: extraFee,
        total_amount: totalAmount,
        status: "PAYEE_EN_ATTENTE",
        assigned_employee_id: null,
        created_at: new Date().toISOString()
      };

      const payment = {
        id: Date.now() + 1,
        user_id: user.id,
        collection_id: order.id,
        payment_kind: paymentKind,
        method: payload.payment_method || "MTN_MOMO",
        phone: payload.payment_phone || user.phone || "",
        reference: `TX-${Date.now()}-${order.id}`,
        amount: totalAmount,
        status: "CONFIRME",
        created_at: new Date().toISOString()
      };

      db.collections.unshift(order);
      db.payments.unshift(payment);
      setLocalStore(db);
      return { collection: order, payment };
    }
  },

  async assignEmployee(collectionId, employeeId) {
    try {
      return await requestApi("/api/collections/assign", {
        method: "POST",
        body: JSON.stringify({ collection_id: collectionId, employee_id: employeeId })
      });
    } catch {
      const db = getLocalStore();
      const col = db.collections.find((c) => c.id === collectionId);
      if (col) {
        col.assigned_employee_id = Number(employeeId);
        col.status = "AFFECTEE";
        setLocalStore(db);
      }
      return { collection: col };
    }
  },

  async updateStatus(collectionId, status) {
    try {
      return await requestApi(`/api/collections/${collectionId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
    } catch {
      const db = getLocalStore();
      const col = db.collections.find((c) => c.id === collectionId);
      if (col) {
        col.status = status;
        setLocalStore(db);
      }
      return { collection: col };
    }
  },

  async listPayments(user) {
    try {
      const params = new URLSearchParams({ user_id: String(user.id), role: user.role });
      return await requestApi(`/api/payments?${params.toString()}`);
    } catch {
      const db = getLocalStore();
      const rows = user.role === "ADMIN" ? db.payments : db.payments.filter((p) => p.user_id === user.id);
      return { payments: rows };
    }
  },

  async askChatbot(question) {
    try {
      return await requestApi("/api/chatbot/ask", {
        method: "POST",
        body: JSON.stringify({ question })
      });
    } catch {
      return null;
    }
  },

  async fetchBenchmark() {
    try {
      return await requestApi("/api/chatbot/benchmark");
    } catch {
      return null;
    }
  }
};