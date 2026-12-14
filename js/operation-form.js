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

  const controls = Array.from(
    form.querySelectorAll("input, select, button, textarea")
  );

  const previousDisabled = controls.map((control) => {
    return control.disabled;
  });

  controls.forEach((control) => {
    control.disabled = true;
  });

  showMessage("Операция отправляется...", false);

  let allowRetry = false;

  try {
    const response = await fetch("/api/operations", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        operation_type: type,
        warehouse_from_id: fromId,
        warehouse_to_id: toId,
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
        allowRetry = true;

        showMessage(
          typeof data.error === "string"
            ? data.error
            : "Операция отклонена.",
          true
        );
      } else {
        throw new Error("unknown");
      }

      return;
    }

    const id = Number(data.operation_id);

    if (!Number.isSafeInteger(id) || id < 1) {
      throw new Error("unknown");
    }

    showMessage(
      `Операция №${id} проведена. Чтобы создать новую, обновите страницу.`,
      false
    );
  } catch (error) {
    const warehouseId = fromId || toId;

    showMessage(
      "Ответ о результате не получен. Операция могла сохраниться. " +
      "Не отправляйте её повторно, пока не проверите движения и остатки. " +
      `История склада: /api/warehouses/${warehouseId}/movements`,
      true
    );
  } finally {
    if (allowRetry) {
      operationLocked = false;

      controls.forEach((control, index) => {
        control.disabled = previousDisabled[index];
      });
    }
  }
});

loadApiData();