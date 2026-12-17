"use strict";

const form = document.getElementById("inventory-form");
const warehouse = document.getElementById("inventory-warehouse");
const status = document.getElementById("inventory-status");
const message = document.getElementById("inventory-message");

const table = document.getElementById("inventory-table");
const tbody = table.querySelector("tbody");
const submit = document.getElementById("inventory-submit");

const result = document.getElementById("inventory-result");
const resultBody = document.getElementById("inventory-result-body");

const conflictsSection = document.createElement("section");
conflictsSection.hidden = true;

const conflictsTitle = document.createElement("h2");
conflictsTitle.textContent = "Остатки изменились";

const conflictsDescription = document.createElement("p");
conflictsDescription.textContent =
  "Инвентаризация не сохранена. Значения показаны на момент отправки. " +
  "Запишите введённые данные, обновите страницу и проверьте остатки заново.";

const conflictsTable = document.createElement("table");
conflictsTable.className = "data-table";

const conflictsHead = document.createElement("thead");
const conflictsHeadRow = document.createElement("tr");

[
  "Товар",
  "Первоначальный учёт",
  "Актуальный учёт",
  "Введено"
].forEach((label) => {
  const th = document.createElement("th");
  th.textContent = label;
  conflictsHeadRow.append(th);
});

conflictsHead.append(conflictsHeadRow);

const conflictsBody = document.createElement("tbody");
conflictsTable.append(conflictsHead, conflictsBody);

conflictsSection.append(
  conflictsTitle,
  conflictsDescription,
  conflictsTable
);

form.after(conflictsSection);

let products = [];
let loadNumber = 0;
let locked = false;

class ApiError extends Error {}

function show(element, text, type) {
  element.textContent = text;
  element.className = `state-message state-${type}`;
  element.hidden = false;
}

async function api(url) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Accept": "application/json"
    },
    cache: "no-store"
  });

  if (response.status === 401) {
    throw new ApiError(
      "Войдите в систему и обновите страницу."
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

function td(row, label, value) {
  const cell = document.createElement("td");

  cell.dataset.label = label;
  cell.textContent = value == null ? "—" : String(value);

  row.append(cell);

  return cell;
}

function showConflicts(conflicts) {
  conflictsBody.replaceChildren();

  conflicts.forEach((conflict) => {
    const product = products.find((entry) => {
      return Number(entry.id) === Number(conflict.product_id);
    });

    const row = document.createElement("tr");

    td(
      row,
      "Товар",
      product
        ? `${product.sku} — ${product.name}`
        : `ID ${conflict.product_id}`
    );

    td(
      row,
      "Первоначальный учёт",
      conflict.initial_quantity
    );

    td(
      row,
      "Актуальный учёт",
      conflict.current_quantity
    );

    td(
      row,
      "Введено",
      conflict.actual_quantity
    );

    conflictsBody.append(row);
  });

  conflictsSection.hidden = false;
}

function validVersion(value) {
  return (
    typeof value === "string" &&
    /^(0|[1-9][0-9]{0,19})$/.test(value) &&
    (
      value.length < 20 ||
      value <= "18446744073709551615"
    )
  );
}

function validQuantity(value) {
  return (
    /^\d+$/.test(value) &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) <= 2147483647
  );
}

function updateRow(row) {
  const checkbox = row.querySelector(".item-selected");
  const input = row.querySelector(".item-actual");
  const difference = row.querySelector(".item-difference");

  input.disabled = !checkbox.checked;

  if (!checkbox.checked) {
    difference.textContent = "—";
    difference.className = "item-difference";
    return;
  }

  if (!validQuantity(input.value)) {
    difference.textContent = "Укажите целое число от 0";
    difference.className = "item-difference preview-error";
    return;
  }

  const delta = Number(input.value) - Number(row.dataset.book);

  difference.textContent =
    delta > 0 ? `+${delta}` : String(delta);

  difference.className = delta === 0
    ? "item-difference"
    : "item-difference preview-warning";
}

function addRow(product, quantity, version) {
  const row = document.createElement("tr");

  row.dataset.productId = String(product.id);
  row.dataset.book = String(quantity);
  row.dataset.version = version;

  const selectCell = document.createElement("td");
  selectCell.dataset.label = "Выбор";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "item-selected";

  checkbox.setAttribute(
    "aria-label",
    `Выбрать ${product.sku} ${product.name}`
  );

  selectCell.append(checkbox);
  row.append(selectCell);

  td(row, "Артикул", product.sku);
  td(row, "Товар", product.name);
  td(row, "Учёт", quantity);

  const actualCell = document.createElement("td");
  actualCell.dataset.label = "Факт";

  const input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.max = "2147483647";
  input.step = "1";
  input.disabled = true;
  input.className = "item-actual";

  input.setAttribute(
    "aria-label",
    `Фактический остаток ${product.sku}`
  );

  actualCell.append(input);
  row.append(actualCell);

  const difference = td(row, "Разница", "—");
  difference.className = "item-difference";

  checkbox.addEventListener("change", () => {
    updateRow(row);
  });

  input.addEventListener("input", () => {
    updateRow(row);
  });

  tbody.append(row);
}

async function loadStock() {
  const current = ++loadNumber;
  const id = Number(warehouse.value);

  submit.disabled = true;
  table.hidden = true;
  tbody.replaceChildren();

  message.hidden = true;
  result.hidden = true;
conflictsSection.hidden = true;

  show(status, "Загружаем остатки...", "loading");

  try {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new ApiError("Выберите склад.");
    }

    const data = await api(`/api/warehouses/${id}/stock`);

    if (current !== loadNumber) {
      return;
    }

    if (!Array.isArray(data.stock)) {
      throw new ApiError(
        "Сервер вернул некорректные остатки."
      );
    }

        const balances = new Map();

    data.stock.forEach((entry) => {
      const id = Number(entry.product_id);
      const quantity = Number(entry.quantity);
      const version = entry.version;

      if (
        !Number.isSafeInteger(id) ||
        id < 1 ||
        balances.has(id) ||
        !Number.isSafeInteger(quantity) ||
        quantity < 0 ||
        quantity > 2147483647 ||
        !validVersion(version)
      ) {
        throw new ApiError(
          "Получены некорректные остатки или версии."
        );
      }

      balances.set(id, { quantity, version });
    });

    for (const product of products) {
      const productId = Number(product.id);

      const balance = balances.get(productId) || {
        quantity: 0,
        version: "0"
      };

      addRow(product, balance.quantity, balance.version);
    }

    if (!products.length) {
      show(status, "Нет активных товаров.", "empty");
      return;
    }

    table.hidden = false;
    status.hidden = true;
    submit.disabled = false;
  } catch (error) {
    if (current !== loadNumber) {
      return;
    }

    tbody.replaceChildren();

    show(
      status,
      error instanceof ApiError
        ? error.message
        : "Не удалось загрузить данные. Проверьте PHP и соединение.",
      "error"
    );
  }
}

async function init() {
  try {
    const [productData, warehouseData] = await Promise.all([
      api("/api/products"),
      api("/api/warehouses")
    ]);

    if (
      !Array.isArray(productData.products) ||
      !Array.isArray(warehouseData.warehouses)
    ) {
      throw new ApiError(
        "Сервер вернул некорректные данные."
      );
    }

    products = productData.products.filter((item) => {
      return Number(item.is_active) === 1;
    });

    const warehouses = warehouseData.warehouses.filter((item) => {
      return Number(item.is_active) === 1;
    });

    if (!warehouses.length) {
      show(status, "Нет доступных активных складов.", "empty");
      return;
    }

    warehouse.replaceChildren();

    warehouses.forEach((item) => {
      const option = document.createElement("option");

      option.value = String(item.id);
      option.textContent = item.name;

      warehouse.append(option);
    });

    warehouse.disabled = false;

    await loadStock();
  } catch (error) {
    show(
      status,
      error instanceof ApiError
        ? error.message
        : "Не удалось загрузить данные. Проверьте PHP и соединение.",
      "error"
    );
  }
}

warehouse.addEventListener("change", loadStock);

form.addEventListener("input", () => {
  message.hidden = true;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (locked) {
    return;
  }

  const rows = [...tbody.querySelectorAll("tr")].filter((row) => {
    return row.querySelector(".item-selected").checked;
  });

  if (!rows.length || rows.length > 50) {
    show(message, "Выберите от 1 до 50 товаров.", "error");
    return;
  }

  const hasInvalidQuantity = rows.some((row) => {
    const input = row.querySelector(".item-actual");
    return !validQuantity(input.value);
  });

  if (hasInvalidQuantity) {
    show(
      message,
      "Укажите целый неотрицательный фактический остаток для каждого выбранного товара.",
      "error"
    );
    return;
  }

    const items = rows.map((row) => ({
    product_id: Number(row.dataset.productId),
    initial_quantity: Number(row.dataset.book),
    expected_version: row.dataset.version,
    actual_quantity: Number(
      row.querySelector(".item-actual").value
    )
  }));

  const confirmed = window.confirm(
    "Подтвердить инвентаризацию? Расхождения будут сохранены, остатки не изменятся."
  );

  if (!confirmed) {
    return;
  }

  locked = true;

  const controls = [
    ...form.querySelectorAll("input, select, button")
  ];

  const previous = controls.map((element) => {
    return element.disabled;
  });

  controls.forEach((element) => {
    element.disabled = true;
  });

    conflictsSection.hidden = true;
  show(message, "Сохраняем инвентаризацию...", "loading");

  let retry = false;

  try {
    const response = await fetch("/api/inventories", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        warehouse_id: Number(warehouse.value),
        items
      })
    });

    let data;

    try {
      data = await response.json();
    } catch (error) {
      throw new Error("unknown");
    }

    if (!response.ok) {
          if (response.status >= 400 && response.status < 500) {
        retry = true;

        if (
          response.status === 409 &&
          Array.isArray(data.conflicts) &&
          data.conflicts.length
        ) {
          showConflicts(data.conflicts);
        }

        show(
          message,
          typeof data.error === "string"
            ? data.error
            : "Инвентаризация отклонена.",
          "error"
        );

        return;
      }

      throw new Error("unknown");
    }

    const id = Number(data.inventory_id);

    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      !Array.isArray(data.items)
    ) {
      throw new Error("unknown");
    }

    resultBody.replaceChildren();

    data.items.forEach((item) => {
      const product = products.find((entry) => {
        return Number(entry.id) === Number(item.product_id);
      });

      const row = document.createElement("tr");

      td(
        row,
        "Товар",
        product
          ? `${product.sku} — ${product.name}`
          : `ID ${item.product_id}`
      );

      td(row, "Учёт", item.book_quantity);
      td(row, "Факт", item.actual_quantity);
      td(row, "Разница", item.difference);

      resultBody.append(row);
    });

    document.getElementById(
      "inventory-result-summary"
    ).textContent =
      `Инвентаризация №${id} сохранена. Остатки не изменены.`;

    document.getElementById(
      "inventory-result-link"
    ).href = `/api/inventories/${id}`;

    result.hidden = false;

    show(
      message,
      "Инвентаризация сохранена. Для новой инвентаризации обновите страницу.",
      "success"
    );
  } catch (error) {
    show(
      message,
      "Ответ о результате не получен. Инвентаризация могла сохраниться. Не отправляйте повторно, пока не проверите записи в базе.",
      "error"
    );
  } finally {
    if (retry) {
      locked = false;

      controls.forEach((element, index) => {
        element.disabled = previous[index];
      });
    }
  }
});

init();