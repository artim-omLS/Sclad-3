"use strict";

const form = document.querySelector("#login-form, #register-form");

const isRegister = form.id === "register-form";
const prefix = isRegister ? "register" : "login";

const message = document.getElementById(`${form.id}-message`);
const email = document.getElementById(`${prefix}-email`);
const password = document.getElementById(`${prefix}-password`);

const submitButton = form.querySelector(
  'button[type="submit"]'
);

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

function showMessage(text, type) {
  message.textContent = text;
  message.className = `state-message state-${type}`;
  message.hidden = false;
}

form.addEventListener("input", () => {
  message.hidden = true;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (submitButton.disabled) {
    return;
  }

  const name = isRegister
    ? document.getElementById("register-name").value.trim()
    : "";

  const emailValue = email.value.trim();
  const passwordValue = password.value;

  if (isRegister && (!name || byteLength(name) > 150)) {
    showMessage(
      "Укажите имя и фамилию (не более 150 байт).",
      "error"
    );
    return;
  }

  if (
    !emailValue ||
    byteLength(emailValue) > 190 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)
  ) {
    showMessage(
      "Укажите корректный email, например name@example.com.",
      "error"
    );
    return;
  }

  if (!passwordValue) {
    showMessage("Введите пароль.", "error");
    return;
  }

  if (isRegister) {
    const length = byteLength(passwordValue);

    if (
      length < 8 ||
      length > 72 ||
      passwordValue.includes("\0")
    ) {
      showMessage(
        "Пароль должен содержать от 8 до 72 байт без нулевого символа.",
        "error"
      );
      return;
    }

    const confirmPassword =
      document.getElementById("register-confirm").value;

    if (passwordValue !== confirmPassword) {
      showMessage(
        "Пароли не совпадают. Проверьте повторный ввод.",
        "error"
      );
      return;
    }
  }

  const body = isRegister
    ? {
        full_name: name,
        email: emailValue,
        password: passwordValue
      }
    : {
        email: emailValue,
        password: passwordValue
      };

  submitButton.disabled = true;
  showMessage("Отправляем данные...", "loading");

  try {
    const response = await fetch(
      isRegister ? "/api/register" : "/api/login",
      {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(body)
      }
    );

    let data;

    try {
      data = await response.json();
    } catch (error) {
      throw new Error("Сервер вернул некорректный ответ.");
    }

    if (!response.ok) {
      showMessage(
        typeof data.error === "string"
          ? data.error
          : "Не удалось выполнить запрос.",
        "error"
      );
      return;
    }

    password.value = "";

    if (isRegister) {
      document.getElementById("register-confirm").value = "";

      showMessage(
        "Регистрация выполнена. Теперь перейдите на страницу входа и войдите.",
        "success"
      );
    } else {
      showMessage(
        "Вход выполнен. Открываем профиль...",
        "success"
      );

      window.location.assign("profile.html");
    }
  } catch (error) {
    showMessage(
      "Не удалось связаться с сервером или прочитать ответ. Проверьте запуск PHP и MySQL.",
      "error"
    );
  } finally {
    submitButton.disabled = false;
  }
});