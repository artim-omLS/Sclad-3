"use strict";

const form = document.getElementById("report-form");
const warehouse = document.getElementById("report-warehouse");
const type = document.getElementById("report-type");

const generate = document.getElementById("report-generate");
const csvButton = document.getElementById("report-csv");

const status = document.getElementById("report-status");
const table = document.getElementById("report-table");

let report = null;
let requestNumber = 0;

class ApiError extends Error {}

function show(text, kind) {
  status.textContent = text;
  status.className = `state-message state-${kind}`;
  status.hidden = false;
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

function resetReport() {
  requestNumber += 1;
  report = null;

  csvButton.disabled = true;
  table.hidden = true;

  table.querySelector("thead").replaceChildren();
  table.querySelector("tbody").replaceChildren();

  show(
    "Выберите параметры и сформируйте отчёт.",
    "empty"
  );
}

function render() {
  const head = document.createElement("tr");

  report.headers.forEach((label) => {
    const th = document.createElement("th");
    th.textContent = label;
    head.append(th);
  });

  table.querySelector("thead").replaceChildren(head);

  const body = table.querySelector("tbody");
  body.replaceChildren();

  report.rows.forEach((values) => {
    const row = document.createElement("tr");

    values.forEach((value, index) => {
      const cell = document.createElement("td");

      cell.dataset.label = report.headers[index];
      cell.textContent = value == null ? "—" : String(value);

      row.append(cell);
    });

    body.append(row);
  });

  csvButton.disabled = false;

  if (!report.rows.length) {
    table.hidden = true;

    show(
      "Данных для отчёта нет. Можно скачать CSV с заголовками.",
      "empty"
    );
  } else {
    status.hidden = true;
    table.hidden = false;
  }
}

async function init() {
  try {
    const data = await api("/api/warehouses");

    if (!Array.isArray(data.warehouses)) {
      throw new ApiError(
        "Сервер вернул некорректный список складов."
      );
    }

    if (!data.warehouses.length) {
      show("Нет доступных складов.", "empty");
      return;
    }

    warehouse.replaceChildren();

    data.warehouses.forEach((item) => {
      const option = document.createElement("option");

      option.value = String(item.id);
      option.textContent = item.name;

      warehouse.append(option);
    });

    warehouse.disabled = false;
    generate.disabled = false;

    resetReport();
  } catch (error) {
    show(
      error instanceof ApiError
        ? error.message
        : "Не удалось загрузить склады. Проверьте PHP и соединение.",
      "error"
    );
  }
}

warehouse.addEventListener("change", resetReport);
type.addEventListener("change", resetReport);

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const current = ++requestNumber;
  const id = Number(warehouse.value);
  const reportType = type.value;

  report = null;
  csvButton.disabled = true;
  table.hidden = true;

  show("Формируем отчёт...", "loading");

  try {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new ApiError("Выберите склад.");
    }

    if (!["stock", "low", "movements"].includes(reportType)) {
      throw new ApiError("Выберите тип отчёта.");
    }

    const endpoint = reportType === "movements"
      ? "movements"
      : "stock";

    const data = await api(
      `/api/warehouses/${id}/${endpoint}`
    );

    if (current !== requestNumber) {
      return;
    }

    if (reportType === "movements") {
      if (!Array.isArray(data.movements)) {
        throw new ApiError(
          "Сервер вернул некорректные движения."
        );
      }

      const names = {
        receipt: "Поступление",
        write_off: "Списание",
        transfer: "Перемещение",
        adjustment: "Корректировка"
      };

      report = {
        headers: [
          "Дата",
          "Операция №",
          "Тип",
          "Артикул",
          "Товар",
          "Изменение",
          "Ед."
        ],
        rows: data.movements.map((item) => [
          item.created_at,
          Number(item.operation_id),
          names[item.operation_type] || item.operation_type,
          item.sku,
          item.product_name,
          Number(item.quantity_change),
          item.unit
        ])
      };
    } else {
      if (!Array.isArray(data.stock)) {
        throw new ApiError(
          "Сервер вернул некорректные остатки."
        );
      }

      const stock = reportType === "low"
        ? data.stock.filter((item) => {
            return Number(item.is_below_minimum) === 1;
          })
        : data.stock;

      report = {
        headers: [
          "Артикул",
          "Товар",
          "Остаток",
          "Ед.",
          "Минимум",
          "Статус"
        ],
        rows: stock.map((item) => [
          item.sku,
          item.name,
          Number(item.quantity),
          item.unit,
          Number(item.min_quantity),
          Number(item.is_below_minimum) === 1
            ? "Ниже минимума"
            : "В норме"
        ])
      };
    }

    render();
  } catch (error) {
    if (current !== requestNumber) {
      return;
    }

    show(
      error instanceof ApiError
        ? error.message
        : "Не удалось сформировать отчёт. Проверьте PHP и соединение.",
      "error"
    );
  }
});

function csvCell(value) {
  let text = value == null ? "" : String(value);

  if (
    typeof value !== "number" &&
    (
      /^[\t\r\n]/.test(text) ||
      /^[\s\u0000-\u001f]*[=+\-@]/.test(text)
    )
  ) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

csvButton.addEventListener("click", () => {
  if (!report) {
    return;
  }

  const lines = [report.headers, ...report.rows].map((row) => {
    return row.map(csvCell).join(",");
  });

  const blob = new Blob(
    ["\uFEFF", lines.join("\r\n"), "\r\n"],
    { type: "text/csv;charset=utf-8" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download =
    `report-${type.value}-warehouse-${warehouse.value}.csv`;

  link.hidden = true;

  document.body.append(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
});

init();