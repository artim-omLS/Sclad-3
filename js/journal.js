"use strict";

const statusMessage = document.getElementById("journal-status");
const table = document.getElementById("journal-table");
const tbody = table.querySelector("tbody");
const moreButton = document.getElementById("journal-more");

let nextOffset = 0;
let loading = false;
let loaded = 0;

const types = {
  receipt: "Поступление",
  write_off: "Списание",
  transfer: "Перемещение",
  adjustment: "Корректировка"
};

function show(text, type) {
  statusMessage.textContent = text;
  statusMessage.className = `state-message state-${type}`;
  statusMessage.hidden = false;
}

function cell(row, label, value) {
  const td = document.createElement("td");

  td.dataset.label = label;
  td.textContent =
    value == null || value === ""
      ? "—"
      : String(value);

  row.append(td);
}

function addEvent(event) {
  const row = document.createElement("tr");

  cell(row, "Дата", event.event_time);
  cell(row, "Пользователь", event.user_name);

  const kind = event.event_kind === "inventory"
    ? "Инвентаризация"
    : (types[event.operation_type] || "Операция");

  cell(row, "Действие", kind);
  cell(row, "Склад", event.warehouse_name);

  const object = document.createElement("td");
  object.dataset.label = "Запись";

  const id = Number(event.event_id);

  if (
    Number.isSafeInteger(id) &&
    id > 0 &&
    id <= 2147483647 &&
    ["operation", "inventory"].includes(event.event_kind)
  ) {
    const link = document.createElement("a");

    link.href = event.event_kind === "operation"
      ? `operation-card.html?id=${id}`
      : `/api/inventories/${id}`;

    link.textContent = event.event_kind === "operation"
      ? `Операция №${id}`
      : `Инвентаризация (JSON) №${id}`;

    object.append(link);
  } else {
    object.textContent = "—";
  }

  row.append(object);
  tbody.append(row);
}

async function load() {
  if (loading || nextOffset === null) {
    return;
  }

  loading = true;
  moreButton.disabled = true;

  show("Загружаем журнал...", "loading");

  try {
    const response = await fetch(
      `/api/admin/journal?offset=${nextOffset}`,
      {
        credentials: "same-origin",
        headers: {
          "Accept": "application/json"
        },
        cache: "no-store"
      }
    );

    if (response.status === 401) {
      throw new Error("Войдите в систему.");
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        typeof data.error === "string"
          ? data.error
          : "Ошибка сервера."
      );
    }

    if (
      !Array.isArray(data.events) ||
      typeof data.has_more !== "boolean" ||
      (
        data.has_more &&
        (
          !Number.isSafeInteger(data.next_offset) ||
          data.next_offset <= nextOffset
        )
      )
    ) {
      throw new Error("Некорректные данные журнала.");
    }

    data.events.forEach(addEvent);
    loaded += data.events.length;

    nextOffset = data.has_more
      ? data.next_offset
      : null;

    table.hidden = loaded === 0;
    moreButton.hidden = nextOffset === null;

    if (!loaded) {
      show("Записей пока нет.", "empty");
    } else {
      statusMessage.hidden = true;
    }
  } catch (error) {
    show(
      error instanceof TypeError
        ? "Не удалось связаться с сервером. Проверьте PHP и соединение."
        : error.message,
      "error"
    );
  } finally {
    loading = false;
    moreButton.disabled = false;
  }
}

moreButton.addEventListener("click", load);

load();