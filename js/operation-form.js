"use strict";

const form = document.getElementById("operation-form");
const typeSelect = document.getElementById("operation-type");

const fromRow = document.getElementById("from-row");
const toRow = document.getElementById("to-row");
const fromSelect = document.getElementById("warehouse-from");
const toSelect = document.getElementById("warehouse-to");

const itemsContainer = document.getElementById("operation-items");
const addButton = document.getElementById("add-item");
const checkButton = document.getElementById("check-operation");

const dataStatus = document.getElementById("data-status");
const operationMessage = document.getElementById("operation-message");

const MAX_QUANTITY = 2147483647;
const MAX_ITEMS = 50;

let testData = null;
let nextRowId = 1;
let operationLocked = false;

function getStock(warehouseId, productId) {
  const warehouseStock = testData.stocks[String(warehouseId)];

  if (!warehouseStock || !Array.isArray(warehouseStock.stock)) {
    return null;
  }

  const item = warehouseStock.stock.find(
    (stockItem) => Number(stockItem.product_id) === productId
  );

  return item ? Number(item.quantity) : 0;
}

function showMessage(message, isError) {
  operationMessage.textContent = message;
  operationMessage.className = isError
    ? "state-message state-error"
    : "state-message state-success";
  operationMessage.hidden = false;
}

function clearMessage() {
  operationMessage.hidden = true;
  operationMessage.textContent = "";
}

function updateWarehouseFields() {
  const type = typeSelect.value;

  const needsFrom = type === "write_off" || type === "transfer";
  const needsTo = type === "receipt" || type === "transfer";

  fromRow.hidden = !needsFrom;
  fromSelect.disabled = !needsFrom;

  toRow.hidden = !needsTo;
  toSelect.disabled = !needsTo;

  updatePreviews();
}

function createItemRow() {
  if (!testData || itemsContainer.children.length >= MAX_ITEMS) {
    return;
  }

  const rowId = nextRowId;
  nextRowId += 1;

  const fieldset = document.createElement("fieldset");
  fieldset.className = "position-group";


  fieldset.innerHTML = `
    <legend>Позиция</legend>

    <div class="form-row">
      <label for="product-${rowId}">Товар</label>
      <select id="product-${rowId}" class="item-product">
        <option value="">Выберите товар</option>
      </select>
    </div>

    <div class="form-row">
      <label for="quantity-${rowId}">Количество</label>
      <input
        id="quantity-${rowId}"
        class="item-quantity"
        type="number"
        min="1"
        max="2147483647"
        step="1"
        inputmode="numeric"
      >
    </div>

    <p class="item-preview" aria-live="polite"></p>

    <button type="button" class="btn btn-secondary remove-item">
      Удалить позицию
    </button>
  `;

  const productSelect = fieldset.querySelector(".item-product");

  testData.products.forEach((product) => {
    const label = `${product.sku} — ${product.name}`;
    productSelect.add(new Option(label, String(product.id)));
  });

  fieldset.querySelector(".remove-item").addEventListener("click", () => {
    if (itemsContainer.children.length === 1) {
      showMessage("В операции должна остаться хотя бы одна позиция.", true);
      return;
    }

    fieldset.remove();
    clearMessage();
    updatePreviews();
  });

  itemsContainer.appendChild(fieldset);
  clearMessage();
  updatePreviews();
}

function updatePreviews() {
  if (!testData) {
    return;
  }

  const type = typeSelect.value;
  const fromId = Number(fromSelect.value);
  const toId = Number(toSelect.value);

  const rows = Array.from(itemsContainer.querySelectorAll(".position-group"));

  const selectedIds = rows
    .map((row) => Number(row.querySelector(".item-product").value))
    .filter((id) => id > 0);

  rows.forEach((row, index) => {
    row.querySelector("legend").textContent = `Позиция ${index + 1}`;

    const productId = Number(row.querySelector(".item-product").value);
    const quantityInput = row.querySelector(".item-quantity");
    const quantity = Number(quantityInput.value);
    const preview = row.querySelector(".item-preview");

    preview.className = "item-preview";

    if (!productId || quantityInput.value === "") {
      preview.textContent = "Выберите товар и укажите количество.";
      return;
    }

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_QUANTITY
    ) {
      preview.textContent = "Укажите целое количество больше нуля.";
      preview.classList.add("preview-error");
      return;
    }

    if (selectedIds.filter((id) => id === productId).length > 1) {
      preview.textContent = "Один товар нельзя указать дважды.";
      preview.classList.add("preview-error");
      return;
    }

    if (
      (type !== "receipt" && !fromId) ||
      (type !== "write_off" && !toId)
    ) {
      preview.textContent = "Выберите нужные склады.";
      return;
    }

    if (type === "transfer" && fromId === toId) {
      preview.textContent = "Для перемещения выберите разные склады.";
      preview.classList.add("preview-error");
      return;
    }

    const fromStock = type === "receipt"
      ? null
      : getStock(fromId, productId);

    const toStock = type === "write_off"
      ? null
      : getStock(toId, productId);

    if (
      (type !== "receipt" && fromStock === null) ||
      (type !== "write_off" && toStock === null)
    ) {
      preview.textContent = "Остаток для этого товара не найден.";
      preview.classList.add("preview-error");
      return;
    }

    if (type !== "receipt" && quantity > fromStock) {
      preview.textContent = `Недостаточно товара. Доступно: ${fromStock}.`;
      preview.classList.add("preview-error");
      return;
    }

    if (type !== "write_off" && toStock + quantity > MAX_QUANTITY) {
      preview.textContent = "Превышен допустимый остаток.";
      preview.classList.add("preview-error");
      return;
    }

    if (type === "receipt") {
      preview.textContent =
        `Склад назначения: ${toStock} → ${toStock + quantity}.`;
    } else if (type === "write_off") {
      preview.textContent =
        `Склад отправления: ${fromStock} → ${fromStock - quantity}.`;
    } else {
      preview.textContent =
        `Отправление: ${fromStock} → ${fromStock - quantity}. ` +
        `Назначение: ${toStock} → ${toStock + quantity}.`;
    }

    const product = testData.products.find(
      (item) => Number(item.id) === productId
    );

    if (product) {
      const minimum = Number(product.min_quantity);
      const warnings = [];

      if (type !== "receipt" && fromStock - quantity < minimum) {
        warnings.push("на складе отправления");
      }

      if (type !== "write_off" && toStock + quantity < minimum) {
        warnings.push("на складе назначения");
      }

      if (warnings.length > 0) {
        preview.textContent +=
          ` Остаток ниже минимума ${warnings.join(" и ")}.`;
        preview.classList.add("preview-warning");
      }
    }
  });

  addButton.disabled = rows.length >= MAX_ITEMS;
}

function validateForm() {
  const type = typeSelect.value;
  const fromId = Number(fromSelect.value);
  const toId = Number(toSelect.value);

  if (type !== "receipt" && !fromId) {
    return "Выберите склад отправления.";
  }

  if (type !== "write_off" && !toId) {
    return "Выберите склад назначения.";
  }

  if (type === "transfer" && fromId === toId) {
    return "Для перемещения выберите разные склады.";
  }

  const rows = Array.from(itemsContainer.querySelectorAll(".position-group"));
  const seenProducts = new Set();

  for (const row of rows) {
    const productId = Number(row.querySelector(".item-product").value);
    const quantityInput = row.querySelector(".item-quantity");
    const quantity = Number(quantityInput.value);

    if (!productId) {
      return "Выберите товар в каждой позиции.";
    }

    if (
      quantityInput.value === "" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_QUANTITY
    ) {
      return "Укажите положительное целое количество в каждой позиции.";
    }

    if (seenProducts.has(productId)) {
      return "Один товар нельзя указать дважды.";
    }

    seenProducts.add(productId);

    if (type !== "receipt") {
      const fromStock = getStock(fromId, productId);

      if (fromStock === null) {
        return "Не найден остаток на складе отправления.";
      }

      if (quantity > fromStock) {
        return "Недостаточно товара на складе отправления.";
      }
    }

    if (type !== "write_off") {
      const toStock = getStock(toId, productId);

      if (toStock === null) {
        return "Не найден остаток на складе назначения.";
      }

      if (toStock + quantity > MAX_QUANTITY) {
        return "Превышен допустимый остаток на складе назначения.";
      }
    }
  }

  return "";
}

async function loadApiData() {
  try {
    async function getJson(url) {
      const response = await fetch(url, {
        credentials: "same-origin",
        headers: {
          "Accept": "application/json"
        },
        cache: "no-store"
      });

      if (response.status === 401) {
        throw new Error(
          "Войдите в систему и обновите страницу."
        );
      }

      let data;

      try {
        data = await response.json();
      } catch (error) {
        throw new Error(
          "Сервер вернул некорректный ответ."
        );
      }

      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Ошибка сервера."
        );
      }

      return data;
    }

    const [productData, warehouseData] = await Promise.all([
      getJson("/api/products"),
      getJson("/api/warehouses")
    ]);

    if (
      !Array.isArray(productData.products) ||
      !Array.isArray(warehouseData.warehouses)
    ) {
      throw new Error(
        "Сервер вернул некорректные данные."
      );
    }

    const products = productData.products.filter((product) => {
      return Number(product.is_active) === 1;
    });

    const warehouses = warehouseData.warehouses.filter((warehouse) => {
      return Number(warehouse.is_active) === 1;
    });

    if (products.length === 0 || warehouses.length === 0) {
      dataStatus.textContent =
        "Нет активных товаров или доступных активных складов.";

      dataStatus.className = "state-message state-empty";
      return;
    }

    const stocks = {};

    await Promise.all(
      warehouses.map(async (warehouse) => {
        const id = Number(warehouse.id);

        if (!Number.isSafeInteger(id) || id < 1) {
          throw new Error("Некорректный ID склада.");
        }

        const data = await getJson(
          `/api/warehouses/${id}/stock`
        );

        if (!Array.isArray(data.stock)) {
          throw new Error(
            "Сервер вернул некорректные остатки."
          );
        }

        stocks[String(id)] = data;
      })
    );

    testData = {
      products,
      warehouses,
      stocks
    };

    warehouses.forEach((warehouse) => {
      fromSelect.add(
        new Option(warehouse.name, String(warehouse.id))
      );

      toSelect.add(
        new Option(warehouse.name, String(warehouse.id))
      );
    });

    createItemRow();

    checkButton.disabled = false;
    dataStatus.hidden = true;

    updateWarehouseFields();
  } catch (error) {
    dataStatus.textContent = error instanceof TypeError
      ? "Не удалось связаться с сервером. Проверьте PHP и соединение."
      : error.message;

    dataStatus.className = "state-message state-error";
  }
}

addButton.addEventListener("click", createItemRow);

typeSelect.addEventListener("change", () => {
  clearMessage();
  updateWarehouseFields();
});

form.addEventListener("input", () => {
  clearMessage();
  updatePreviews();
});

form.addEventListener("change", () => {
  clearMessage();
  updatePreviews();
});

const pendingStorageKey = "warehouse.pendingOperation.v1";

const recovery = document.createElement("section");
recovery.className = "card";
recovery.hidden = true;

const recoveryMessage = document.createElement("p");
recoveryMessage.setAttribute("role", "status");
recoveryMessage.setAttribute("aria-live", "polite");

const retryButton = document.createElement("button");
retryButton.type = "button";
retryButton.className = "btn btn-primary";
retryButton.textContent = "Повторить тот же запрос";

const discardButton = document.createElement("button");
discardButton.type = "button";
discardButton.className = "btn btn-secondary";
discardButton.textContent = "Отказаться от повтора";

recovery.append(
  recoveryMessage,
  retryButton,
  discardButton
);

form.before(recovery);

function readPending() {
  const saved = sessionStorage.getItem(pendingStorageKey);

  if (saved === null) {
    return null;
  }

  const value = JSON.parse(saved);

  if (
    !value ||
    value.version !== 1 ||
    typeof value.key !== "string" ||
    !/^[0-9a-f]{32}$/.test(value.key) ||
    !Number.isSafeInteger(value.userId) ||
    value.userId < 1 ||
    !value.payload ||
    typeof value.payload !== "object" ||
    Array.isArray(value.payload)
  ) {
    throw new Error(
      "Сохранённый запрос повреждён. Не создавайте новую операцию, пока не проверите историю."
    );
  }

  return value;
}

async function currentUserId() {
  const response = await fetch("/api/me", {
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "Accept": "application/json"
    }
  });

  if (!response.ok) {
    throw new Error(
      "Войдите в свой аккаунт и повторите попытку."
    );
  }

  const data = await response.json();
  const id = Number(data.user && data.user.id);

  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error(
      "Не удалось определить пользователя."
    );
  }

  return id;
}

function showRecovery(text) {
  operationLocked = true;
  form.hidden = true;
  dataStatus.hidden = true;

  recovery.hidden = false;
  recoveryMessage.textContent = text;
}

async function sendPending() {
  if (retryButton.disabled) {
    return;
  }

  retryButton.disabled = true;
  discardButton.disabled = true;

  try {
    const pending = readPending();

    if (!pending) {
      throw new Error(
        "Сохранённый запрос не найден."
      );
    }

    recoveryMessage.textContent =
      "Проверяем пользователя и отправляем сохранённый запрос...";

    const currentId = await currentUserId();

    if (currentId !== pending.userId) {
      throw new Error(
        "Войдите под тем пользователем, который создавал операцию."
      );
    }

    const response = await fetch("/api/operations", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Idempotency-Key": pending.key
      },
      body: JSON.stringify(pending.payload)
    });

    let data;

    try {
      data = await response.json();
    } catch (_) {
      throw new Error(
        "Не удалось прочитать ответ сервера."
      );
    }

    if (response.status !== 201) {
      throw new Error(
        typeof data.error === "string"
          ? data.error
          : "Не удалось подтвердить результат."
      );
    }

    const id = Number(data.operation_id);

    if (!Number.isSafeInteger(id) || id < 1) {
      throw new Error(
        "Сервер вернул некорректный результат."
      );
    }

    sessionStorage.removeItem(pendingStorageKey);

    recoveryMessage.textContent =
      `Операция №${id} проведена. Чтобы создать новую, обновите страницу.`;

    retryButton.hidden = true;
    discardButton.hidden = true;
  } catch (error) {
    recoveryMessage.textContent =
      `${
        error instanceof TypeError
          ? "Не удалось связаться с сервером."
          : error.message
      } ` +
      "Результат не подтверждён. Не создавайте новую операцию с теми же данными; " +
      "можно повторить сохранённый запрос или проверить историю.";
  } finally {
    retryButton.disabled = false;
    discardButton.disabled = false;
  }
}

retryButton.addEventListener("click", sendPending);

discardButton.addEventListener("click", () => {
  const confirmed = window.confirm(
    "Отказаться от повтора? Если операция уже прошла или ещё выполняется, " +
    "новый запрос может провести её повторно. Сначала проверьте историю " +
    "и убедитесь, что запросы завершились."
  );

  if (!confirmed) {
    return;
  }

  try {
    sessionStorage.removeItem(pendingStorageKey);
  } catch (_) {
    recoveryMessage.textContent =
      "Не удалось удалить сохранённый запрос. Обновите страницу и проверьте историю.";
    return;
  }

  window.location.reload();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!testData || operationLocked) {
    return;
  }

  updatePreviews();

  const error = validateForm();

  if (error) {
    showMessage(error, true);
    return;
  }

  const type = typeSelect.value;

  const fromId = type === "receipt"
    ? null
    : Number(fromSelect.value);

  const toId = type === "write_off"
    ? null
    : Number(toSelect.value);

  const items = Array.from(
    itemsContainer.querySelectorAll(".position-group")
  ).map((row) => ({
    product_id: Number(
      row.querySelector(".item-product").value
    ),
    quantity: Number(
      row.querySelector(".item-quantity").value
    )
  }));

  const confirmed = window.confirm(
    "Провести операцию? Остатки в базе изменятся."
  );

  if (!confirmed) {
    return;
  }

  operationLocked = true;
  checkButton.disabled = true;

  showMessage("Подготавливаем запрос...", false);

  try {
    if (readPending()) {
      throw new Error(
        "В этой вкладке уже есть незавершённый запрос."
      );
    }

    const userId = await currentUserId();

    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);

    const key = Array.from(
      bytes,
      (value) => value.toString(16).padStart(2, "0")
    ).join("");

    const pending = {
      version: 1,
      key,
      userId,
      payload: {
        operation_type: type,
        warehouse_from_id: fromId,
        warehouse_to_id: toId,
        items
      }
    };
    sessionStorage.setItem(
      pendingStorageKey,
      JSON.stringify(pending)
    );
  } catch (error) {
    operationLocked = false;
    checkButton.disabled = false;

    showMessage(
      (
        error instanceof Error
          ? error.message
          : "Ошибка подготовки."
      ) + " Операция не отправлена.",
      true
    );

    return;
  }

  showRecovery("Отправляем операцию...");

  await sendPending();
});

try {
  if (readPending()) {
    showRecovery(
      "Есть незавершённый запрос. Повтор использует те же данные и ключ " +
      "и может провести операцию, если она ещё не была проведена."
    );
  } else {
    loadApiData();
  }
} catch (error) {
  showRecovery(
    error instanceof Error
      ? error.message
      : "Не удалось открыть сохранённый запрос."
  );

  retryButton.hidden = true;

  discardButton.hidden = true;
}