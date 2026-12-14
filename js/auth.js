"use strict";

const form = document.querySelector("#login-form, #register-form");

const isRegister = form.id === "register-form";
const prefix = isRegister ? "register" : "login";

const message = document.getElementById(`${form.id}-message`);
const email = document.getElementById(`${prefix}-email`);
const password = document.getElementById(`${prefix}-password`);

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

function showMessage(text, isError) {
  message.textContent = text;

  message.className = isError
    ? "state-message state-error"
    : "state-message state-success";

  message.hidden = false;
}

form.addEventListener("input", () => {
  message.hidden = true;
});

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const name = isRegister
    ? document.getElementById("register-name").value.trim()
    : "";

  const emailValue = email.value.trim();

  if (isRegister && (!name || byteLength(name) > 150)) {
    showMessage(
      "Укажите имя и фамилию. Длина — не более 150 байт.",
      true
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
      true
    );
    return;
  }

  if (!password.value) {
    showMessage("Введите пароль.", true);
    return;
  }

  if (isRegister) {
    const length = byteLength(password.value);

    if (
      length < 8 ||
      length > 72 ||
      password.value.includes("\0")
    ) {
      showMessage(
        "Пароль должен содержать от 8 до 72 байт и не содержать нулевой символ.",
        true
      );
      return;
    }

    const confirmPassword =
      document.getElementById("register-confirm");

    if (password.value !== confirmPassword.value) {
      showMessage(
        "Пароли не совпадают. Проверьте повторный ввод.",
        true
      );
      return;
    }
  }

  if (isRegister) {
    showMessage(
      "Данные проверены. Учётная запись не создана: регистрация работает на тестовых данных.",
      false
    );
  } else {
    showMessage(
      "Данные проверены. Вход не выполнен: проверка учётной записи пока не подключена.",
      false
    );
  }

  password.value = "";

  if (isRegister) {
    document.getElementById("register-confirm").value = "";
  }
});