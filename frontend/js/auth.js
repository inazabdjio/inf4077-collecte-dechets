import { ApiService, saveSession, clearSession, getSession } from "./api.js";

const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const roleSelect = document.getElementById("regRole");
const planGroup = document.getElementById("planGroup");
const zoneGroup = document.getElementById("zoneGroup");
const messageBox = document.getElementById("authMessage");

function showAuthMessage(targetOrText, maybeText, isError = false) {
  let el = null;
  let text = "";
  let errorFlag = isError;

  if (targetOrText && typeof targetOrText === "object" && "textContent" in targetOrText) {
    el = targetOrText;
    text = String(maybeText ?? "");
  } else {
    el = messageBox;
    text = String(targetOrText ?? "");
    if (typeof maybeText === "boolean") {
      errorFlag = maybeText;
    }
  }

  if (!el) {
    return;
  }

  el.textContent = text;
  el.style.display = text ? "block" : "none";
  el.className = text
    ? `alert ${errorFlag ? "alert-error error" : "alert-success"}`
    : "alert";
}

function normalizeRole(rawRole) {
  const r = String(rawRole || "CLIENT").trim().toUpperCase();
  if (r === "ADMIN" || r === "ADMINISTRATEUR") return "ADMIN";
  if (r === "EMPLOYE" || r === "EMPLOYEE" || r === "STAFF") return "EMPLOYEE";
  return "CLIENT";
}

function redirectByRole(user) {
  const role = normalizeRole(user?.role);
  if (role === "ADMIN") {
    window.location.href = "./admin.html";
  } else if (role === "EMPLOYEE") {
    window.location.href = "./employe.html";
  } else {
    window.location.href = "./client.html";
  }
}

function switchMode(mode) {
  const isLogin = mode === "login";
  if (loginTab) loginTab.classList.toggle("active", isLogin);
  if (registerTab) registerTab.classList.toggle("active", !isLogin);
  if (loginForm) loginForm.style.display = isLogin ? "block" : "none";
  if (registerForm) registerForm.style.display = isLogin ? "none" : "block";
  showAuthMessage(messageBox, "", false);
}

function syncRegisterFields() {
  if (!roleSelect) return;
  const role = normalizeRole(roleSelect.value);
  if (planGroup) {
    planGroup.style.display = role === "CLIENT" ? "block" : "none";
  }
  if (zoneGroup) {
    zoneGroup.style.display = "block";
  }

  if (role === "EMPLOYEE") {
    showAuthMessage(
      messageBox,
      "Note : l'inscription d'un employe necessite une verification et validation par l'administrateur.",
      false
    );
  } else {
    showAuthMessage(messageBox, "", false);
  }
}

// Redirection automatique si une session est deja active
const existingSession = getSession();
if (existingSession && existingSession.role) {
  redirectByRole(existingSession);
}

if (loginTab) {
  loginTab.addEventListener("click", () => switchMode("login"));
}

if (registerTab) {
  registerTab.addEventListener("click", () => switchMode("register"));
}

if (roleSelect) {
  roleSelect.addEventListener("change", syncRegisterFields);
}
syncRegisterFields();

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthMessage(messageBox, "", false);

    const phone = document.getElementById("loginPhone")?.value.trim() || "";
    const pin = document.getElementById("loginPin")?.value.trim() || "";

    if (!phone || !pin) {
      showAuthMessage(messageBox, "Veuillez renseigner votre numero de telephone et votre code PIN.", true);
      return;
    }

    try {
      const data = await ApiService.login(phone, pin);
      const rawUser = data?.user || data;
      const sessionUser = {
        ...rawUser,
        role: normalizeRole(rawUser?.role)
      };
      saveSession(sessionUser);
      redirectByRole(sessionUser);
    } catch (err) {
      showAuthMessage(messageBox, err?.message || "Erreur lors de la connexion.", true);
    }
  });
}

if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthMessage(messageBox, "", false);

    const fullName = document.getElementById("regName")?.value.trim() || "";
    const phone = document.getElementById("regPhone")?.value.trim() || "";
    const pin = document.getElementById("regPin")?.value.trim() || "";
    const role = normalizeRole(document.getElementById("regRole")?.value || "CLIENT");
    const isEmployee = role === "EMPLOYEE";
    const planRaw = (document.getElementById("regPlan")?.value || "STANDARD").toUpperCase();
    const planType = role === "ADMIN" || planRaw === "VIP" ? "VIP" : "STANDARD";
    const zone = document.getElementById("regZone")?.value.trim() || "Yaounde 6";

    if (!fullName || !phone || pin.length < 4) {
      showAuthMessage(
        messageBox,
        "Veuillez renseigner le nom complet, le numero de telephone et un code PIN d'au moins 4 caracteres.",
        true
      );
      return;
    }

    try {
      const payload = {
        full_name: fullName,
        phone,
        pin,
        role,
        plan_type: planType,
        zone_name: zone,
        status: isEmployee ? "EN_ATTENTE" : "ACTIF",
        approval_status: isEmployee ? "PENDING_ADMIN_APPROVAL" : "APPROVED",
        is_approved: !isEmployee
      };

      const regResponse = await ApiService.register(payload);
      let rawUser = regResponse?.user || regResponse;

      if (!rawUser || !rawUser.role) {
        try {
          const loginData = await ApiService.login(phone, pin);
          rawUser = loginData?.user || loginData;
        } catch (_) {
          rawUser = payload;
        }
      }

      const sessionUser = {
        ...rawUser,
        id: rawUser?.id ?? Date.now(),
        full_name: rawUser?.full_name || fullName,
        phone: rawUser?.phone || phone,
        role,
        plan_type: rawUser?.plan_type || planType,
        weekly_quota_kg: rawUser?.weekly_quota_kg ?? (role === "ADMIN" ? 999 : planType === "VIP" ? 100 : 25),
        zone_name: rawUser?.zone_name || rawUser?.zone || zone,
        status: rawUser?.status || (isEmployee ? "EN_ATTENTE" : "ACTIF"),
        approval_status: rawUser?.approval_status || (isEmployee ? "PENDING_ADMIN_APPROVAL" : "APPROVED"),
        is_approved: typeof rawUser?.is_approved === "boolean" ? rawUser.is_approved : !isEmployee
      };

      saveSession(sessionUser);
      redirectByRole(sessionUser);
    } catch (err) {
      showAuthMessage(messageBox, err?.message || "Impossible de creer le compte.", true);
    }
  });
}

export function logoutUser() {
  clearSession();
  window.location.href = "./index.html";
}