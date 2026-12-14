"use strict";

const warehouseFilter = document.getElementById("warehouse-filter");
const typeFilter = document.getElementById("type-filter");

const table = document.getElementById("operations-table");
const tbody = table.querySelector("tbody");

const statusMessage = document.getElementById("operations-status");
const moreButton = document.getElementById("operations-more");

let movements = [];
let requestNumber = 0;
let movementsReady = false;

let hasMore = false;
let nextCursor = null;
let loading = false;

function showStatus(text, type) {
  statusMessage.textContent = text;
  statusMessage.className = `state-message state-${type}`;
  statusMessage.hidden = false;
}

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
      "Войдите в систему, чтобы увидеть историю."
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

function addCell(row, label, value) {
  const cell = document.createElement("td");

  cell.dataset.label = label;
  cell.textContent =
    value == null || value === ""
      ? "—"
      : String(value);

  row.append(cell);
}

function render() {
  tbody.replaceChildren();

  const filtered = movements.filter((item) => {
    return (
      !typeFilter.value ||
      item.operation_type === typeFilter.value
    );
  });

  if (!filtered.length) {
    table.hidden = true;

    showStatus(
      movements.length
        ? "Среди загруженных записей нет движений выбранного типа."
        : "Движений по этому складу нет.",
      "empty"
    );

    return;
  }

  const types = {
    receipt: "Поступление",
    write_off: "Списание",
    transfer: "Перемещение",
    adjustment: "Корректировка"
  };

  filtered.forEach((item) => {
    const row = document.createElement("tr");

    const operationCell = document.createElement("td");
    operationCell.dataset.label = "Операция";

    const link = document.createElement("a");

    link.href =
      `operation-card.html?id=${encodeURIComponent(item.operation_id)}`;

    link.textContent = String(item.operation_id);

    operationCell.append(link);
    row.append(operationCell);

    const quantity = Number(item.quantity_change);

    const change =
      Number.isFinite(quantity) && quantity > 0
        ? `+${quantity}`
        : item.quantity_change;

    addCell(row, "Дата", item.created_at);

    addCell(
      row,
      "Тип",
      types[item.operation_type] || item.operation_type
    );

    addCell(row, "Артикул", item.sku);
    addCell(row, "Товар", item.product_name);
    addCell(row, "Изменение", change);
    addCell(row, "Ед.", item.unit);

    tbody.append(row);
  });

  statusMessage.hidden = true;
  table.hidden = false;
}

async function loadMovements(append = false) {
  if (
    append &&
    (loading || !hasMore || nextCursor === null)
  ) {
    return;
  }

  const current = ++requestNumber;
  const id = Number(warehouseFilter.value);
  const cursor = append ? nextCursor : null;

  if (!append) {
    movements = [];
    movementsReady = false;
    hasMore = false;
    nextCursor = null;

    tbody.replaceChildren();
    table.hidden = true;
  }

  moreButton.hidden = true;
  moreButton.disabled = true;

  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
    loading = false;
    showStatus("Выберите склад.", "empty");
    return;
  }

  loading = true;
  showStatus("Загружаем движения...", "loading");

  try {
    const suffix = cursor === null
      ? ""
      : `?before_id=${encodeURIComponent(cursor)}`;

    const data = await getJson(
      `/api/warehouses/${id}/movements${suffix}`
    );

    if (current !== requestNumber) {
      return;
    }

    if (
      !Array.isArray(data.movements) ||
      typeof data.has_more !== "boolean" ||
      (
        data.has_more &&
        (
          typeof data.next_before_id !== "string" ||
          !/^[1-9]\d{0,19}$/.test(data.next_before_id)
        )
      )
    ) {
      throw new Error(
        "Сервер вернул некорректные данные истории."
      );
    }

    movements = append
      ? movements.concat(data.movements)
      : data.movements;

    hasMore = data.has_more;
    nextCursor = hasMore ? data.next_before_id : null;
    movementsReady = true;

    render();
  } catch (error) {
    if (current !== requestNumber) {
      return;
    }

    showStatus(
      error instanceof TypeError
        ? "Не удалось связаться с сервером. Проверьте PHP и соединение."
        : error.message,
      "error"
    );
  } finally {
    if (current === requestNumber) {
      loading = false;
      moreButton.hidden = !hasMore;
      moreButton.disabled = !hasMore;
    }
  }
}

async function loadWarehouses() {
  showStatus("Загружаем склады...", "loading");

  try {
    const data = await getJson("/api/warehouses");

    if (!Array.isArray(data.warehouses)) {
      throw new Error(
        "Сервер вернул некорректный список складов."
      );
    }

    if (!data.warehouses.length) {
      showStatus(
        "Доступных складов нет. Если вы кладовщик, обратитесь к администратору.",
        "empty"
      );
      return;
    }

    warehouseFilter.replaceChildren();

    data.warehouses.forEach((warehouse) => {
      const option = document.createElement("option");

      option.value = String(warehouse.id);
      option.textContent = warehouse.name;

      warehouseFilter.append(option);
    });

    warehouseFilter.disabled = false;
    typeFilter.disabled = false;

    await loadMovements();
  } catch (error) {
    showStatus(
      error instanceof TypeError
        ? "Не удалось связаться с сервером. Проверьте PHP и соединение."
        : error.message,
      "error"
    );
  }
}

warehouseFilter.addEventListener("change", () => {
  loadMovements();
});

typeFilter.addEventListener("change", () => {
  if (movementsReady && !loading) {
    render();
  }
});

moreButton.addEventListener("click", () => {
  loadMovements(true);
});

loadWarehouses();