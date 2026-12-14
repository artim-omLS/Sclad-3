"use strict";

const warehouseStatus = document.getElementById("warehouse-status");
const warehouseTable = document.getElementById("warehouse-table");
const warehouseBody = warehouseTable.querySelector("tbody");

const stockSection = document.getElementById("stock-section");
const stockHeading = document.getElementById("stock-heading");
const stockStatus = document.getElementById("stock-status");
const stockTable = document.getElementById("stock-table");
const stockBody = stockTable.querySelector("tbody");

let stockRequestNumber = 0;

function showStatus(element, text, type) {
  element.textContent = text;
  element.className = `state-message state-${type}`;
  element.hidden = false;
}

async function getData(url) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Accept": "application/json"
    },
    cache: "no-store"
  });

  if (response.status === 401) {
    throw new Error(
      "Сессия закончилась или вход не выполнен. Войдите в систему."
    );
  }

  let data;

  try {
    data = await response.json();
  } catch (error) {
    throw new Error("Сервер вернул некорректный ответ.");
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

async function loadWarehouses() {
  warehouseTable.hidden = true;
  warehouseBody.replaceChildren();

  showStatus(
    warehouseStatus,
    "Загружаем склады...",
    "loading"
  );

  try {
    const data = await getData("/api/warehouses");

    if (!Array.isArray(data.warehouses)) {
      throw new Error(
        "Сервер вернул некорректный список складов."
      );
    }

    if (data.warehouses.length === 0) {
      showStatus(
        warehouseStatus,
        "Доступных складов нет. Если вы кладовщик, обратитесь к администратору.",
        "empty"
      );
      return;
    }

    data.warehouses.forEach((warehouse) => {
      const row = document.createElement("tr");

      const warehouseCell = document.createElement("td");
warehouseCell.dataset.label = "Склад";

const warehouseLink = document.createElement("a");

warehouseLink.href =
  `warehouse-card.html?id=${encodeURIComponent(warehouse.id)}`;

warehouseLink.textContent = warehouse.name;

warehouseCell.append(warehouseLink);
row.append(warehouseCell);
      addCell(row, "Адрес", warehouse.address);

      addCell(
        row,
        "Статус",
        Number(warehouse.is_active) === 1
          ? "Активен"
          : "Неактивен"
      );

      const actionCell = document.createElement("td");
      actionCell.dataset.label = "Остатки";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-secondary";
      button.textContent = "Показать остатки";

      button.addEventListener("click", () => {
        loadStock(warehouse);
      });

      actionCell.append(button);
      row.append(actionCell);
      warehouseBody.append(row);
    });

    warehouseStatus.hidden = true;
    warehouseTable.hidden = false;
  } catch (error) {
    const text = error instanceof TypeError
      ? "Не удалось связаться с сервером. Проверьте запуск PHP и соединение."
      : error.message;

    showStatus(warehouseStatus, text, "error");
  }
}

async function loadStock(warehouse) {
  const requestNumber = ++stockRequestNumber;
  const id = Number(warehouse.id);

  stockSection.hidden = false;
  stockTable.hidden = true;
  stockBody.replaceChildren();

  stockHeading.textContent = `Остатки: ${warehouse.name}`;

  showStatus(
    stockStatus,
    "Загружаем остатки...",
    "loading"
  );

  if (!Number.isSafeInteger(id) || id < 1) {
    showStatus(stockStatus, "Некорректный ID склада.", "error");
    return;
  }

  try {
    const data = await getData(`/api/warehouses/${id}/stock`);

    if (requestNumber !== stockRequestNumber) {
      return;
    }

    if (!Array.isArray(data.stock)) {
      throw new Error("Сервер вернул некорректные остатки.");
    }

    if (data.stock.length === 0) {
      showStatus(
        stockStatus,
        "Для этого склада остатки не найдены.",
        "empty"
      );
      return;
    }

    data.stock.forEach((item) => {
      const row = document.createElement("tr");

      addCell(row, "Артикул", item.sku);
      addCell(row, "Товар", item.name);
      addCell(row, "Количество", item.quantity);
      addCell(row, "Ед.", item.unit);
      addCell(row, "Минимум", item.min_quantity);

      const statusCell = document.createElement("td");
      statusCell.dataset.label = "Статус";

      const badge = document.createElement("span");
      const low = Number(item.is_below_minimum) === 1;

      badge.className = low
        ? "badge badge-danger"
        : "badge badge-ok";

      badge.textContent = low
        ? "Ниже минимума"
        : "В норме";

      statusCell.append(badge);
      row.append(statusCell);
      stockBody.append(row);
    });

    stockStatus.hidden = true;
    stockTable.hidden = false;
  } catch (error) {
    if (requestNumber !== stockRequestNumber) {
      return;
    }

    const text = error instanceof TypeError
      ? "Не удалось связаться с сервером. Проверьте запуск PHP и соединение."
      : error.message;

    showStatus(stockStatus, text, "error");
  }
}

loadWarehouses();