import { ApiService, saveSession } from "./api.js";

function showAuthAlert(message, isError = false) {
  const el = document.getElementById("authAlert");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
}

function clearAuthAlert() {
  const el = document.getElementById("authAlert");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
  el.classList.remove("error");
}

function setActiveTab(mode) {
  const tabLogin = document.getElementById("tabLogin");
  const tabRegister = document.getElementById("tabRegister");
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");

  const isRegister = mode === "register";

  if (tabLogin) tabLogin.classList.toggle("active", !isRegister);
  if (tabRegister) tabRegister.classList.toggle("active", isRegister);

  if (loginForm) loginForm.classList.toggle("hidden", isRegister);
  if (registerForm) registerForm.classList.toggle("hidden", !isRegister);

  clearAuthAlert();
}

function redirectByRole(user) {
  const role = String(user?.role || "CLIENT").toUpperCase();
  if (role === "ADMIN") {
    window.location.href = "./admin.html";
  } else if (role === "EMPLOYEE") {
    window.location.href = "./employe.html";
  } else {
    window.location.href = "./client.html";
  }
}

function bindPresetButtons() {
  document.querySelectorAll("button[data-preset-name]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nameInput = document.getElementById("loginName");
      const pinInput = document.getElementById("loginPin");
      if (nameInput) nameInput.value = btn.dataset.presetName || "";
      if (pinInput) pinInput.value = btn.dataset.presetPin || "";
      clearAuthAlert();
    });
  });
}

function initAuthPage() {
  const tabLogin = document.getElementById("tabLogin");
  const tabRegister = document.getElementById("tabRegister");
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");

  bindPresetButtons();

  if (tabLogin) {
    tabLogin.addEventListener("click", (e) => {
      e.preventDefault();
      setActiveTab("login");
    });
  }

  if (tabRegister) {
    tabRegister.addEventListener("click", (e) => {
      e.preventDefault();
      setActiveTab("register");
      document.getElementById("regName")?.focus();
    });
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAuthAlert();

      const fullName =
        document.getElementById("loginName")?.value ||
        document.getElementById("loginPhone")?.value ||
        "";
      const pin = document.getElementById("loginPin")?.value || "";
      const submitBtn = loginForm.querySelector('button[type="submit"]');

      if (!fullName.trim()) {
        showAuthAlert("Veuillez saisir votre nom complet.", true);
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await ApiService.login(fullName, pin);
        if (!res?.user) {
          throw new Error("Reponse de connexion invalide.");
        }
        saveSession(res.user);
        redirectByRole(res.user);
      } catch (err) {
        showAuthAlert(err?.message || "Erreur lors de la connexion.", true);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearAuthAlert();

      const payload = {
        full_name: document.getElementById("regName")?.value || "",
        phone: document.getElementById("regPhone")?.value || "",
        pin: document.getElementById("regPin")?.value || "",
        role: document.getElementById("regRole")?.value || "CLIENT",
        zone_name: document.getElementById("regZone")?.value || ""
      };
      const submitBtn = registerForm.querySelector('button[type="submit"]');

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await ApiService.register(payload);
        if (!res?.user) {
          throw new Error("Impossible de creer le compte.");
        }
        saveSession(res.user);
        redirectByRole(res.user);
      } catch (err) {
        showAuthAlert(err?.message || "Erreur lors de la creation du compte.", true);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAuthPage);
} else {
  initAuthPage();
}
