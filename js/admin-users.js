"use strict";

const statusMessage = document.getElementById("admin-status");
const content = document.getElementById("admin-content");

const userBody = document.querySelector(
  "#admin-users-table tbody"
);

const warehouseBody = document.querySelector(
  "#admin-warehouses-table tbody"
);

const userForm = document.getElementById("admin-user-form");
const warehouseForm = document.getElementById(
  "admin-warehouse-form"
);

const roleSelect = document.getElementById("admin-user-role");
const userActive = document.getElementById("admin-user-active");
const userWarehouses = document.getElementById(
  "admin-user-warehouses"
);

const warehouseName = document.getElementById(
  "admin-warehouse-name"
);

const warehouseAddress = document.getElementById(
  "admin-warehouse-address"
);

const warehouseActive = document.getElementById(
  "admin-warehouse-active"
);

let state = null;
let userId = null;
let warehouseId = null;
let busy = false;
let blocked = false;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function show(text, type) {
  statusMessage.textContent = text;
  statusMessage.className = `state-message state-${type}`;
  statusMessage.hidden = false;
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
    throw new ApiError("Войдите в систему.", 401);
  }

  let data;

  try {
    data = await response.json();
  } catch (error) {
    throw new ApiError(
      "Сервер вернул некорректный ответ.",
      response.status
    );
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data.error === "string"
        ? data.error
        : "Ошибка сервера.",
      response.status
    );
  }

  return data;
}

function td(row, label, value) {
  const cell = document.createElement("td");
  cell.dataset.label = label;

  cell.textContent =
    value == null || value === ""
      ? "—"
      : String(value);

  row.append(cell);
}

function action(row, callback) {
  const cell = document.createElement("td");
  const button = document.createElement("button");

  cell.dataset.label = "Действие";

  button.type = "button";
  button.className = "btn btn-secondary";
  button.textContent = "Изменить";

  button.addEventListener("click", callback);

  cell.append(button);
  row.append(cell);
}

function editUser(user) {
  if (busy || blocked) {
    return;
  }

  userId = Number(user.id);
  warehouseForm.hidden = true;

  document.getElementById("admin-user-title").textContent =
    `Пользователь: ${user.full_name}`;

  roleSelect.value = user.role;
  userActive.value = String(Number(user.is_active));

  const self = userId === Number(state.current_user_id);

  roleSelect.disabled = self;
  userActive.disabled = self;

  const assigned = new Set(
    state.assignments
      .filter((item) => Number(item.user_id) === userId)
      .map((item) => Number(item.warehouse_id))
  );

  userWarehouses.replaceChildren();

  if (!state.warehouses.length) {
    userWarehouses.textContent = "Складов нет.";
  }

  state.warehouses.forEach((warehouse) => {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.className = "warehouse-assignment";
    checkbox.value = String(warehouse.id);
    checkbox.checked = assigned.has(Number(warehouse.id));
    checkbox.style.width = "auto";

    const suffix = Number(warehouse.is_active) === 1
      ? ""
      : " (неактивен)";

    label.append(
      checkbox,
      document.createTextNode(` ${warehouse.name}${suffix}`)
    );

    userWarehouses.append(label);
  });

  userForm.hidden = false;
}

function editWarehouse(warehouse) {
  if (busy || blocked) {
    return;
  }

  warehouseId = warehouse
    ? Number(warehouse.id)
    : null;

  userForm.hidden = true;
  warehouseForm.reset();

  document.getElementById(
    "admin-warehouse-title"
  ).textContent = warehouse
    ? "Изменить склад"
    : "Новый склад";

  if (warehouse) {
    warehouseName.value = warehouse.name;
    warehouseAddress.value = warehouse.address;
    warehouseActive.value =
      String(Number(warehouse.is_active));
  }

  warehouseForm.hidden = false;
  warehouseName.focus();
}

function render() {
  userBody.replaceChildren();
  warehouseBody.replaceChildren();

  const names = new Map(
    state.warehouses.map((warehouse) => [
      Number(warehouse.id),
      warehouse.name
    ])
  );

  state.users.forEach((user) => {
    const row = document.createElement("tr");

    const assigned = state.assignments
      .filter((item) => {
        return Number(item.user_id) === Number(user.id);
      })
      .map((item) => {
        return (
          names.get(Number(item.warehouse_id)) ||
          `ID ${item.warehouse_id}`
        );
      });

    const role = user.role === "admin"
      ? "Администратор"
      : user.role === "storekeeper"
        ? "Кладовщик"
        : user.role;

    td(row, "Имя", user.full_name);
    td(row, "Email", user.email);
    td(row, "Роль", role);

    td(
      row,
      "Статус",
      Number(user.is_active) === 1
        ? "Активен"
        : "Неактивен"
    );

    td(
      row,
      "Склады",
      user.role === "admin"
        ? "Все склады"
        : assigned.join(", ")
    );

    action(row, () => editUser(user));
    userBody.append(row);
  });

  state.warehouses.forEach((warehouse) => {
    const row = document.createElement("tr");

    td(row, "Склад", warehouse.name);
    td(row, "Адрес", warehouse.address);

    td(
      row,
      "Статус",
      Number(warehouse.is_active) === 1
        ? "Активен"
        : "Неактивен"
    );

    action(row, () => editWarehouse(warehouse));
    warehouseBody.append(row);
  });
}

async function load() {
  content.hidden = true;
  show("Загружаем данные...", "loading");

  try {
    const data = await api("/api/admin/settings");

    if (
      !data.current_user_id ||
      !Array.isArray(data.users) ||
      !Array.isArray(data.warehouses) ||
      !Array.isArray(data.assignments)
    ) {
      throw new Error("Некорректные данные.");
    }

    state = data;
    render();

    content.hidden = false;
    statusMessage.hidden = true;

    return true;
  } catch (error) {
    show(
      error instanceof ApiError
        ? error.message
        : "Не удалось загрузить данные. Проверьте сервер и соединение.",
      "error"
    );

    return false;
  }
}

async function save(url, method, data) {
  if (busy || blocked) {
    return;
  }

  busy = true;
  show("Сохраняем...", "loading");

  try {
    await api(url, {
      method,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    });

    userForm.hidden = true;
    warehouseForm.hidden = true;

    const loaded = await load();

    show(
      loaded
        ? "Данные сохранены."
        : "Изменения сохранены, но обновить список не удалось. Обновите страницу.",
      loaded ? "success" : "error"
    );
  } catch (error) {
    const known =
      error instanceof ApiError &&
      error.status >= 400 &&
      error.status < 500;

    if (!known) {
      blocked = true;
    }

    show(
      known
        ? error.message
        : "Результат не подтверждён. Изменение могло сохраниться: обновите страницу и проверьте данные перед повтором.",
      "error"
    );
  } finally {
    busy = false;
  }
}

document.getElementById("admin-user-cancel").addEventListener(
  "click",
  () => {
    if (!busy) {
      userForm.hidden = true;
    }
  }
);

document.getElementById("admin-warehouse-cancel").addEventListener(
  "click",
  () => {
    if (!busy) {
      warehouseForm.hidden = true;
    }
  }
);

document.getElementById("admin-warehouse-add").addEventListener(
  "click",
  () => editWarehouse(null)
);

userForm.addEventListener("submit", (event) => {
  event.preventDefault();

  if (userId === null || busy || blocked) {
    return;
  }

  const warehouseIds = [
    ...userWarehouses.querySelectorAll("input:checked")
  ].map((checkbox) => Number(checkbox.value));

  if (warehouseIds.length > 100) {
    show("Выберите не более 100 складов.", "error");
    return;
  }

  save(`/api/admin/users/${userId}`, "PUT", {
    role: roleSelect.value,
    is_active: Number(userActive.value),
    warehouse_ids: warehouseIds
  });
});

warehouseForm.addEventListener("submit", (event) => {
  event.preventDefault();

  if (busy || blocked) {
    return;
  }

  const name = warehouseName.value.trim();
  const address = warehouseAddress.value.trim();

  function bytes(text) {
    return new TextEncoder().encode(text).length;
  }

  if (
    !name ||
    !address ||
    bytes(name) > 100 ||
    bytes(address) > 255
  ) {
    show(
      "Укажите название и адрес допустимой длины.",
      "error"
    );
    return;
  }

  save(
    warehouseId === null
      ? "/api/admin/warehouses"
      : `/api/admin/warehouses/${warehouseId}`,
    warehouseId === null ? "POST" : "PUT",
    {
      name,
      address,
      is_active: Number(warehouseActive.value)
    }
  );
});

load();