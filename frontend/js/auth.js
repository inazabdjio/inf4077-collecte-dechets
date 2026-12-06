import { apiFetch, setSession, clearSession, getSession } from "./api.js";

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
    ? `alert ${errorFlag ? "alert-error" : "alert-success"}`
    : "alert";
}

function redirectByRole(user) {
  const role = (user?.role || "").toLowerCase();
  if (role === "admin" || role === "administrateur") {
    window.location.href = "./admin.html";
  } else if (role === "employe" || role === "employee" || role === "staff") {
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

function restrictPublicRegistrationRoles() {
  if (!roleSelect) return;
  // Masque ou retire employe / admin de l'inscription publique : seuls les clients s'inscrivent ici
  Array.from(roleSelect.options).forEach((opt) => {
    const val = (opt.value || "").toLowerCase();
    if (val === "employe" || val === "employee" || val === "admin" || val === "administrateur") {
      opt.hidden = true;
      opt.disabled = true;
    }
  });
  roleSelect.value = "client";
  const roleWrapper = roleSelect.closest(".form-group");
  if (roleWrapper) {
    roleWrapper.style.display = "none";
  }
}

function syncRegisterFields() {
  restrictPublicRegistrationRoles();
  if (planGroup) planGroup.style.display = "block";
  if (zoneGroup) zoneGroup.style.display = "block";
}

// Redirection automatique vers le dashboard si une session active existe
const existingSession = getSession();
if (existingSession && existingSession.user) {
  redirectByRole(existingSession.user);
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
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ phone, pin }),
      });

      const user = data.user || data;
      setSession({
        token: data.token || data.access_token || "",
        user,
      });

      redirectByRole(user);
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
    const role = "client";
    const plan = document.getElementById("regPlan")?.value || "standard";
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
        name: fullName,
        phone,
        pin,
        role,
        subscription_type: plan,
        plan,
        zone,
        quartier: zone,
      };

      const regResponse = await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      let sessionData = null;
      if (regResponse && regResponse.user) {
        sessionData = {
          token: regResponse.token || regResponse.access_token || "",
          user: regResponse.user,
        };
      } else {
        const loginData = await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ phone, pin }),
        });
        sessionData = {
          token: loginData.token || loginData.access_token || "",
          user: loginData.user || loginData,
        };
      }

      setSession(sessionData);
      redirectByRole(sessionData.user);
    } catch (err) {
      showAuthMessage(messageBox, err?.message || "Impossible de creer le compte.", true);
    }
  });
}

export function logoutUser() {
  clearSession();
  window.location.href = "./index.html";
}