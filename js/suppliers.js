"use strict";

const status = document.getElementById("suppliers-status");
const table = document.getElementById("suppliers-table");
const body = table.querySelector("tbody");

const addButton = document.getElementById("add-supplier");
const form = document.getElementById("supplier-form");
const formTitle = document.getElementById("supplier-form-title");
const formMessage = document.getElementById("supplier-form-message");
const resultMessage = document.getElementById("supplier-result");
const saveButton = document.getElementById("save-supplier");
const cancelButton = document.getElementById("cancel-supplier");

let admin = false;
let editingId = null;
let busy = false;

class ApiError extends Error {}

function show(element, text, type) {
  element.textContent = text;
  element.className = `state-message state-${type}`;
  element.hidden = false;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      "Accept": "application/json",
      ...options.headers
    }
  });

  if (response.status === 401) {
    throw new ApiError(
      "Войдите в систему, чтобы открыть поставщиков."
    );
  }

  let data;

  try {
    data = await response.json();
  } catch (error) {
    throw new ApiError(
      "Сервер вернул некорректный ответ."
    );
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data.error === "string"
        ? data.error
        : "Ошибка сервера."
    );
  }

  return data;
}

function cell(row, label, text) {
  const td = document.createElement("td");
  td.dataset.label = label;

  td.textContent =
    text == null || text === ""
      ? "—"
      : String(text);

  row.append(td);
}

function edit(supplier) {
  if (busy || !admin) {
    return;
  }

  editingId = Number(supplier.id);

  document.getElementById("supplier-name").value =
    supplier.name || "";

  document.getElementById("supplier-contact").value =
    supplier.contact_name || "";

  document.getElementById("supplier-phone").value =
    supplier.phone || "";

  document.getElementById("supplier-email").value =
    supplier.email || "";

  formTitle.textContent = "Редактирование поставщика";
  form.hidden = false;
  formMessage.hidden = true;
  resultMessage.hidden = true;

  document.getElementById("supplier-name").focus();
}

async function remove(supplier) {
  if (busy || !admin) {
    return;
  }

  const confirmed = window.confirm(
    `Удалить поставщика «${supplier.name}»?`
  );

  if (!confirmed) {
    return;
  }

  busy = true;
  resultMessage.hidden = true;

  try {
    await api(
      `/api/suppliers/${Number(supplier.id)}`,
      { method: "DELETE" }
    );

    if (editingId === Number(supplier.id)) {
      form.reset();
      form.hidden = true;
      editingId = null;
    }

    const reloaded = await loadSuppliers();

    show(
      resultMessage,
      reloaded
        ? "Поставщик удалён."
        : "Поставщик удалён, но список не обновился. Обновите страницу.",
      reloaded ? "success" : "error"
    );
  } catch (error) {
    show(
      resultMessage,
      error instanceof ApiError
        ? error.message
        : "Ответ не получен. Обновите список перед повторной попыткой.",
      "error"
    );
  } finally {
    busy = false;
  }
}

function addRow(supplier) {
  const row = document.createElement("tr");

  cell(row, "Поставщик", supplier.name);
  cell(row, "Контактное лицо", supplier.contact_name);
  cell(row, "Телефон", supplier.phone);
  cell(row, "Email", supplier.email);

  const actions = document.createElement("td");
  actions.dataset.label = "Действия";

  if (admin) {
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "btn btn-secondary";
    editButton.textContent = "Изменить";

    editButton.addEventListener("click", () => {
      edit(supplier);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "btn btn-secondary";
    deleteButton.textContent = "Удалить";

    deleteButton.addEventListener("click", () => {
      remove(supplier);
    });

    actions.append(editButton, " ", deleteButton);
  } else {
    actions.textContent = "Только просмотр";
  }

  row.append(actions);
  body.append(row);
}

async function loadSuppliers() {
  table.hidden = true;
  addButton.hidden = true;
  body.replaceChildren();

  show(status, "Загружаем поставщиков...", "loading");

  try {
    const [me, data] = await Promise.all([
      api("/api/me"),
      api("/api/suppliers")
    ]);

    if (!me.user || !Array.isArray(data.suppliers)) {
      throw new ApiError(
        "Сервер вернул некорректные данные."
      );
    }

    admin = me.user.role === "admin";
    addButton.hidden = !admin;

    if (data.suppliers.length === 0) {
      show(status, "Поставщиков пока нет.", "empty");
    } else {
      data.suppliers.forEach(addRow);
      status.hidden = true;
      table.hidden = false;
    }

    return true;
  } catch (error) {
    show(
      status,
      error instanceof ApiError
        ? error.message
        : "Не удалось загрузить поставщиков. Проверьте PHP и соединение.",
      "error"
    );

    return false;
  }
}

addButton.addEventListener("click", () => {
  if (busy || !admin) {
    return;
  }

  editingId = null;
  form.reset();

  formTitle.textContent = "Новый поставщик";
  formMessage.hidden = true;
  resultMessage.hidden = true;
  form.hidden = false;

  document.getElementById("supplier-name").focus();
});

cancelButton.addEventListener("click", () => {
  if (!busy) {
    form.reset();
    form.hidden = true;
    editingId = null;
  }
});

form.addEventListener("input", () => {
  formMessage.hidden = true;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (busy || !admin) {
    return;
  }

  function value(id) {
    return document.getElementById(id).value.trim();
  }

  function size(text) {
    return new TextEncoder().encode(text).length;
  }

  const data = {
    name: value("supplier-name"),
    contact_name: value("supplier-contact"),
    phone: value("supplier-phone"),
    email: value("supplier-email")
  };

  let error = "";

  if (!data.name) {
    error = "Укажите название поставщика.";
  } else if (
    size(data.name) > 150 ||
    size(data.contact_name) > 150 ||
    size(data.phone) > 40 ||
    size(data.email) > 190
  ) {
    error =
      "Одно из полей слишком длинное. Ограничение API считается в байтах.";
  } else if (
    data.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
  ) {
    error = "Проверьте email поставщика.";
  }

  if (error) {
    show(formMessage, error, "error");
    return;
  }

  busy = true;
  saveButton.disabled = true;
  cancelButton.disabled = true;

  show(formMessage, "Сохраняем...", "loading");

  try {
    const isEdit = editingId !== null;

    await api(
      isEdit
        ? `/api/suppliers/${editingId}`
        : "/api/suppliers",
      {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(data)
      }
    );

    form.reset();
    form.hidden = true;
    editingId = null;

    const reloaded = await loadSuppliers();

    show(
      resultMessage,
      reloaded
        ? "Поставщик сохранён."
        : "Изменения сохранены, но список не обновился. Обновите страницу.",
      reloaded ? "success" : "error"
    );
  } catch (error) {
    show(
      formMessage,
      error instanceof ApiError
        ? error.message
        : "Ответ не получен. Изменения могли сохраниться: обновите страницу перед повторной отправкой.",
      "error"
    );
  } finally {
    busy = false;
    saveButton.disabled = false;
    cancelButton.disabled = false;
  }
});

loadSuppliers();