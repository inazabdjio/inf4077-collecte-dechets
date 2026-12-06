import { ApiService, getSession, saveSession } from "./api.js";

function redirectByRole(user) {
  if (!user || !user.role) return;
  const role = String(user.role).toUpperCase();
  if (role === "ADMIN") {
    window.location.href = "./admin.html";
  } else if (role === "EMPLOYEE") {
    window.location.href = "./employe.html";
  } else {
    window.location.href = "./client.html";
  }
}

function showAlert(el, message, isError = false) {
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
}

document.addEventListener("DOMContentLoaded", () => {
  const existing = getSession();
  if (existing && existing.role) {
    redirectByRole(existing);
    return;
  }

  const tabLogin = document.getElementById("tabLogin");
  const tabRegister = document.getElementById("tabRegister");
  const loginForm = document.getElementById("loginForm");
  const registerForm = document.getElementById("registerForm");
  const alertEl = document.getElementById("authAlert");

  tabLogin.addEventListener("click", () => {
    tabLogin.classList.add("active");
    tabRegister.classList.remove("active");
    loginForm.classList.remove("hidden");
    registerForm.classList.add("hidden");
    alertEl.classList.add("hidden");
  });

  tabRegister.addEventListener("click", () => {
    tabRegister.classList.add("active");
    tabLogin.classList.remove("active");
    registerForm.classList.remove("hidden");
    loginForm.classList.add("hidden");
    alertEl.classList.add("hidden");
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertEl.classList.add("hidden");

    const phone = document.getElementById("loginPhone").value;
    const pin = document.getElementById("loginPin").value;

    try {
      const res = await ApiService.login(phone, pin);
      saveSession(res.user);
      redirectByRole(res.user);
    } catch (err) {
      showAlert(alertEl, err.message || "Erreur de connexion.", true);
    }
  });

  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertEl.classList.add("hidden");

    const payload = {
      full_name: document.getElementById("regName").value,
      phone: document.getElementById("regPhone").value,
      pin: document.getElementById("regPin").value,
      role: document.getElementById("regRole").value,
      plan_type: document.getElementById("regPlan").value,
      zone_name: document.getElementById("regZone").value
    };

    try {
      await ApiService.register(payload);
      tabLogin.click();
      document.getElementById("loginPhone").value = payload.phone;
      document.getElementById("loginPin").value = "";
      showAlert("Compte cree. Vous pouvez maintenant vous connecter.");
    } catch (err) {
      showAlert(alertEl, err.message || "Erreur lors de l'inscription.", true);
    }
  });
});