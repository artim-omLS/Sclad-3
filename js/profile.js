"use strict";

const statusMessage = document.getElementById("profile-message");
const profileData = document.getElementById("profile-data");
const adminSection = document.getElementById("profile-admin");
const logoutButton = document.getElementById("logout-button");

function showStatus(text, type) {
  statusMessage.textContent = text;
  statusMessage.className = `state-message state-${type}`;
  statusMessage.hidden = false;
}

async function loadProfile() {
  showStatus("Загружаем профиль...", "loading");

  try {
    const response = await fetch("/api/me", {
      credentials: "same-origin",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    if (response.status === 401) {
      showStatus(
        "Вы не вошли в систему. Перейдите на страницу входа.",
        "error"
      );
      return;
    }

    const data = await response.json();

    if (!response.ok || !data.user) {
      showStatus(
        typeof data.error === "string"
          ? data.error
          : "Не удалось загрузить профиль.",
        "error"
      );
      return;
    }

    const user = data.user;

    const roles = {
      admin: "Администратор",
      storekeeper: "Кладовщик"
    };

    document.getElementById("profile-name").textContent =
      user.full_name;

    document.getElementById("profile-email").textContent =
      user.email;

    document.getElementById("profile-role").textContent =
      roles[user.role] || user.role;

    profileData.hidden = false;
    logoutButton.hidden = false;
    adminSection.hidden = user.role !== "admin";
    statusMessage.hidden = true;
  } catch (error) {
    showStatus(
      "Не удалось загрузить профиль. Проверьте запуск PHP и MySQL.",
      "error"
    );
  }
}

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  showStatus("Выполняем выход...", "loading");

  try {
    const response = await fetch("/api/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Accept": "application/json"
      }
    });

    const data = await response.json();

    if (!response.ok) {
      showStatus(
        typeof data.error === "string"
          ? data.error
          : "Не удалось выйти.",
        "error"
      );
      return;
    }

    profileData.hidden = true;
    adminSection.hidden = true;
    logoutButton.hidden = true;

    showStatus(
      "Вы вышли из системы. Чтобы войти снова, откройте страницу входа.",
      "success"
    );
  } catch (error) {
    showStatus(
      "Не удалось выполнить выход. Проверьте соединение с сервером.",
      "error"
    );
  } finally {
    logoutButton.disabled = false;
  }
});

loadProfile();