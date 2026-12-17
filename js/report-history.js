"use strict";

const form = document.getElementById("history-form");
const at = document.getElementById("history-at");
const warehouse = document.getElementById("history-warehouse");
const product = document.getElementById("history-product");
const submit = document.getElementById("history-submit");
const csv = document.getElementById("history-csv");
const status = document.getElementById("history-status");
const table = document.getElementById("history-table");
const body = table.querySelector("tbody");

let sequence = 0;

function show(text, kind) {
  status.textContent = text;
  status.className = `state-message state-${kind}`;
  status.hidden = false;
}

async function getJson(url) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      Accept: "application/json"
    },
    cache: "no-store"
  });

  let data;

  try {
    data = await response.json();
  } catch (_) {
    throw new Error("Некорректный ответ сервера.");
  }

  if (!response.ok) {
    throw new Error(data.error || "Ошибка сервера.");
  }

  return data;
}

function clearReport() {
  sequence += 1;

  csv.hidden = true;
  csv.removeAttribute("href");

  table.hidden = true;
  body.replaceChildren();

  show(
    "Выберите параметры и сформируйте отчёт.",
    "empty"
  );
}

function fillSelect(select, list, label, makeName) {
  select.replaceChildren();

  const all = document.createElement("option");
  all.value = "";
  all.textContent = label;
  select.append(all);

  list.forEach((item) => {
    const option = document.createElement("option");

    option.value = String(item.id);
    option.textContent = makeName(item);

    select.append(option);
  });
}

async function init() {
  try {
    const [w, p] = await Promise.all([
      getJson("/api/warehouses"),
      getJson("/api/products")
    ]);

    if (
      !Array.isArray(w.warehouses) ||
      !Array.isArray(p.products)
    ) {
      throw new Error(
        "Некорректный список товаров или складов."
      );
    }

    fillSelect(
      warehouse,
      w.warehouses,
      "Все доступные склады",
      (item) => item.name
    );

    fillSelect(
      product,
      p.products,
      "Все товары",
      (item) => `${item.sku} — ${item.name}`
    );

    warehouse.disabled = false;
    product.disabled = false;
    submit.disabled = false;

    clearReport();
  } catch (error) {
    show(
      error.message || "Не удалось загрузить данные.",
      "error"
    );
  }
}

form.addEventListener("input", clearReport);
form.addEventListener("change", clearReport);

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  clearReport();
  const current = sequence;

  let date = at.value.replace("T", " ");

  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(date)) {
    date += ":00";
  }

  if (
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(date)
  ) {
    show("Укажите дату и время.", "error");
    return;
  }

  const params = new URLSearchParams({
    at: date
  });

  if (warehouse.value) {
    params.set("warehouse_id", warehouse.value);
  }

  if (product.value) {
    params.set("product_id", product.value);
  }

  show("Формируем отчёт...", "loading");

  try {
    const data = await getJson(
      `/api/reports/history?${params}`
    );

    if (current !== sequence) {
      return;
    }

    if (!Array.isArray(data.rows)) {
      throw new Error("Некорректные данные отчёта.");
    }

    const fields = [
      "warehouse_name",
      "sku",
      "product_name",
      "unit",
      "receipts",
      "write_offs",
      "transfer_in",
      "transfer_out",
      "adjustments",
      "balance"
    ];

    const labels = [
      "Склад",
      "Артикул",
      "Товар",
      "Ед.",
      "Поступления",
      "Списания",
      "На склад",
      "Со склада",
      "Корректировки",
      "Остаток"
    ];

    data.rows.forEach((item) => {
      const tr = document.createElement("tr");

      fields.forEach((field, index) => {
        const td = document.createElement("td");

        td.dataset.label = labels[index];
        td.textContent = item[field] == null
          ? "—"
          : String(item[field]);

        tr.append(td);
      });

      body.append(tr);
    });

    params.set("format", "csv");

    csv.href = `/api/reports/history?${params}`;
    csv.hidden = false;

    table.hidden = data.rows.length === 0;

    show(
      data.rows.length
        ? `Строк: ${data.rows.length}. Время сервера: ${data.server_now}.`
        : "Данных за выбранное время нет. Можно скачать CSV с заголовками.",
      data.rows.length ? "success" : "empty"
    );
  } catch (error) {
    if (current === sequence) {
      show(
        error.message || "Не удалось сформировать отчёт.",
        "error"
      );
    }
  }
});

init();