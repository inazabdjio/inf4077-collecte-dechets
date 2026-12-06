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

function syncRegisterFields() {
  if (!roleSelect) return;
  const role = (roleSelect.value || "client").toLowerCase();
  const isClient = role === "client";
  const isEmployee = role === "employe" || role === "employee";

  if (planGroup) {
    planGroup.style.display = isClient ? "block" : "none";
  }
  if (zoneGroup) {
    zoneGroup.style.display = "block";
  }

  if (isEmployee) {
    showAuthMessage(
      messageBox,
      "Note : l'inscription d'un employe necessite une verification et validation par l'administrateur.",
      false
    );
  } else {
    showAuthMessage(messageBox, "", false);
  }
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
    const role = (document.getElementById("regRole")?.value || "client").toLowerCase();
    const isEmployee = role === "employe" || role === "employee";
    const plan = role === "client" ? (document.getElementById("regPlan")?.value || "standard") : null;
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
      const approvalStatus = isEmployee ? "PENDING_ADMIN_APPROVAL" : "ACTIVE";
      const payload = {
        full_name: fullName,
        name: fullName,
        phone,
        pin,
        role,
        status: isEmployee ? "EN_ATTENTE" : "ACTIF",
        approval_status: approvalStatus,
        is_approved: !isEmployee,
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
          user: {
            ...regResponse.user,
            role: regResponse.user.role || role,
            status: regResponse.user.status || (isEmployee ? "EN_ATTENTE" : "ACTIF"),
            approval_status: regResponse.user.approval_status || approvalStatus,
            is_approved: typeof regResponse.user.is_approved === "boolean" ? regResponse.user.is_approved : !isEmployee,
          },
        };
      } else {
        try {
          const loginData = await apiFetch("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ phone, pin }),
          });
          const loggedUser = loginData.user || loginData;
          sessionData = {
            token: loginData.token || loginData.access_token || "",
            user: {
              ...loggedUser,
              role: loggedUser.role || role,
              status: loggedUser.status || (isEmployee ? "EN_ATTENTE" : "ACTIF"),
              approval_status: loggedUser.approval_status || approvalStatus,
              is_approved: typeof loggedUser.is_approved === "boolean" ? loggedUser.is_approved : !isEmployee,
            },
          };
        } catch (_) {
          sessionData = {
            token: "",
            user: {
              full_name: fullName,
              phone,
              role,
              status: isEmployee ? "EN_ATTENTE" : "ACTIF",
              approval_status: approvalStatus,
              is_approved: !isEmployee,
              plan,
              zone,
            },
          };
        }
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