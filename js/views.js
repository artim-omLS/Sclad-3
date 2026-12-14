"use strict";

const root = document.getElementById("live-view");

const page =
  window.location.pathname.split("/").pop() || "index.html";

const types = {
  receipt: "Поступление",
  write_off: "Списание",
  transfer: "Перемещение",
  adjustment: "Корректировка"
};

class ApiError extends Error {}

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
      "Войдите в систему, чтобы увидеть данные."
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

function element(tag, text, className) {
  const node = document.createElement(tag);

  if (text !== undefined) {
    node.textContent = String(text);
  }

  if (className) {
    node.className = className;
  }

  return node;
}

function paragraph(parent, text) {
  parent.append(element("p", text));
}

function valueOrDash(value) {
  return value == null || value === ""
    ? "—"
    : String(value);
}

function link(text, path) {
  const a = element("a", valueOrDash(text));
  a.href = path;
  return a;
}

function showTable(title, headers, rows) {
  root.append(element("h2", title));

  if (!rows.length) {
    paragraph(root, "Нет данных.");
    return;
  }

  const table = element("table", undefined, "data-table");
  const thead = element("thead");
  const headerRow = element("tr");

  headers.forEach((label) => {
    headerRow.append(element("th", label));
  });

  thead.append(headerRow);
  table.append(thead);

  const tbody = element("tbody");

  rows.forEach((values) => {
    const row = element("tr");

    values.forEach((value, index) => {
      const cell = element("td");
      cell.dataset.label = headers[index];

      if (value instanceof Node) {
        cell.append(value);
      } else {
        cell.textContent = valueOrDash(value);
      }

      row.append(cell);
    });

    tbody.append(row);
  });

  table.append(tbody);
  root.append(table);
}

function addDetails(entries) {
  const section = element("section", undefined, "card");

  entries.forEach(([label, value]) => {
    const p = element("p");
    const strong = element("strong", label + ": ");

    p.append(
      strong,
      document.createTextNode(valueOrDash(value))
    );

    section.append(p);
  });

  root.append(section);
}

function getId() {
  const raw =
    new URLSearchParams(window.location.search).get("id") || "";

  const id = Number(raw);

  if (
    !/^[1-9]\d*$/.test(raw) ||
    !Number.isSafeInteger(id) ||
    id > 2147483647
  ) {
    throw new ApiError(
      "Некорректный номер. Выберите запись в списке."
    );
  }

  return id;
}

function productLink(id, label) {
  const number = Number(id);

  return Number.isSafeInteger(number) && number > 0
    ? link(label, `product-card.html?id=${number}`)
    : valueOrDash(label);
}

function warehouseLink(id, label) {
  const number = Number(id);

  return Number.isSafeInteger(number) && number > 0
    ? link(label, `warehouse-card.html?id=${number}`)
    : valueOrDash(label);
}

function operationLink(id) {
  const number = Number(id);

  return Number.isSafeInteger(number) && number > 0
    ? link(number, `operation-card.html?id=${number}`)
    : valueOrDash(id);
}

function movementRows(movements) {
  return movements.map(({ warehouse, item }) => [
    item.created_at,
    operationLink(item.operation_id),
    types[item.operation_type] || item.operation_type,
    warehouseLink(warehouse.id, warehouse.name),
    productLink(
      item.product_id,
      `${valueOrDash(item.sku)} — ${valueOrDash(item.product_name)}`
    ),
    Number(item.quantity_change) > 0
      ? `+${item.quantity_change}`
      : item.quantity_change,
    item.unit
  ]);
}

async function warehouses() {
  const data = await api("/api/warehouses");

  if (!Array.isArray(data.warehouses)) {
    throw new ApiError("Некорректный список складов.");
  }

  return data.warehouses;
}

async function products() {
  const data = await api("/api/products");

  if (!Array.isArray(data.products)) {
    throw new ApiError("Некорректный список товаров.");
  }

  return data.products;
}

async function warehouseData(warehouse) {
  const id = Number(warehouse.id);

  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    id > 2147483647
  ) {
    throw new ApiError("Некорректный ID склада.");
  }

  const [stockData, movementData] = await Promise.all([
    api(`/api/warehouses/${id}/stock`),
    api(`/api/warehouses/${id}/movements`)
  ]);

  if (
    !Array.isArray(stockData.stock) ||
    !Array.isArray(movementData.movements)
  ) {
    throw new ApiError("Некорректные данные склада.");
  }

  return {
    warehouse,
    stock: stockData.stock,
    movements: movementData.movements
  };
}

function flattenedMovements(data) {
  return data
    .flatMap((entry) => {
      return entry.movements.map((item) => ({
        warehouse: entry.warehouse,
        item
      }));
    })
    .sort((a, b) => {
      return (
        String(b.item.created_at).localeCompare(
          String(a.item.created_at)
        ) ||
        Number(b.item.movement_id) - Number(a.item.movement_id)
      );
    });
}

function showMovements(title, entries) {
  paragraph(
    root,
    "По каждому складу доступны последние 100 движений."
  );

  showTable(
    title,
    [
      "Дата",
      "Операция",
      "Тип",
      "Склад",
      "Товар",
      "Изменение",
      "Ед."
    ],
    movementRows(entries)
  );
}

async function dashboard() {
  const [catalog, list] = await Promise.all([
    products(),
    warehouses()
  ]);

  const data = await Promise.all(
    list.map(warehouseData)
  );

  root.replaceChildren();
  document.title = "Главная — СкладУчёт";

  root.append(element("h1", "Главная"));

  addDetails([
    ["Товаров в справочнике", catalog.length],
    ["Доступных складов", list.length]
  ]);

  if (!list.length) {
    paragraph(root, "Нет доступных складов.");
    return;
  }

  const stockRows = data.flatMap(({ warehouse, stock }) => {
    return stock.map((item) => [
      productLink(
        item.product_id,
        `${valueOrDash(item.sku)} — ${valueOrDash(item.name)}`
      ),
      warehouseLink(warehouse.id, warehouse.name),
      item.quantity,
      item.unit
    ]);
  });

  showTable(
    "Остатки",
    ["Товар", "Склад", "Остаток", "Ед."],
    stockRows
  );

  const low = data.flatMap(({ warehouse, stock }) => {
    return stock
      .filter((item) => Number(item.is_below_minimum) === 1)
      .map((item) => [
        productLink(
          item.product_id,
          `${valueOrDash(item.sku)} — ${valueOrDash(item.name)}`
        ),
        warehouseLink(warehouse.id, warehouse.name),
        item.quantity,
        item.unit,
        item.min_quantity
      ]);
  });

  showTable(
    "Остатки ниже минимума",
    ["Товар", "Склад", "Остаток", "Ед.", "Минимум"],
    low
  );

  showMovements(
    "Последние движения",
    flattenedMovements(data).slice(0, 10)
  );
}

async function productCard() {
  const id = getId();

  const [catalog, list] = await Promise.all([
    products(),
    warehouses()
  ]);

  const product = catalog.find((item) => {
    return Number(item.id) === id;
  });

  if (!product) {
    throw new ApiError("Товар не найден.");
  }

  const data = await Promise.all(
    list.map(warehouseData)
  );

  root.replaceChildren();
  document.title = "Товар — СкладУчёт";

  root.append(
    link("← К товарам", "products.html"),
    element("h1", product.name)
  );

  addDetails([
    ["Артикул", product.sku],
    ["Штрихкод", product.barcode],
    ["Единица", product.unit],
    ["Минимум", product.min_quantity],
    ["Поставщик", product.supplier_name],
    [
      "Статус",
      Number(product.is_active) === 1
        ? "Активен"
        : "В архиве"
    ]
  ]);

  const stocks = data.map(({ warehouse, stock }) => {
    const item = stock.find((entry) => {
      return Number(entry.product_id) === id;
    });

    return [
      warehouseLink(warehouse.id, warehouse.name),
      item ? item.quantity : "—",
      item
        ? Number(item.is_below_minimum) === 1
          ? "Ниже минимума"
          : "В норме"
        : "Нет данных"
    ];
  });

  showTable(
    "Остатки по доступным складам",
    ["Склад", "Остаток", "Статус"],
    stocks
  );

  const history = flattenedMovements(data).filter(({ item }) => {
    return Number(item.product_id) === id;
  });

  showMovements("История товара", history);
}

async function warehouseCard() {
  const id = getId();
  const list = await warehouses();

  const warehouse = list.find((item) => {
    return Number(item.id) === id;
  });

  if (!warehouse) {
    throw new ApiError("Склад не найден или нет доступа.");
  }

  const data = await warehouseData(warehouse);

  root.replaceChildren();
  document.title = "Склад — СкладУчёт";

  root.append(
    link("← К складам", "warehouses.html"),
    element("h1", warehouse.name)
  );

  addDetails([
    ["Адрес", warehouse.address],
    [
      "Статус",
      Number(warehouse.is_active) === 1
        ? "Активен"
        : "Неактивен"
    ]
  ]);

  const rows = data.stock.map((item) => [
    productLink(item.product_id, item.name),
    item.sku,
    item.quantity,
    item.unit,
    item.min_quantity,
    Number(item.is_below_minimum) === 1
      ? "Ниже минимума"
      : "В норме"
  ]);

  showTable(
    "Остатки",
    ["Товар", "Артикул", "Остаток", "Ед.", "Минимум", "Статус"],
    rows
  );

  showMovements(
    "Связанные движения",
    flattenedMovements([data])
  );
}

async function main() {
  try {
    if (page === "index.html") {
      await dashboard();
    } else if (page === "product-card.html") {
      await productCard();
    } else if (page === "warehouse-card.html") {
      await warehouseCard();
    } else {
      throw new ApiError("Страница не найдена.");
    }
  } catch (error) {
    root.replaceChildren();

    const text = error instanceof ApiError
      ? error.message
      : "Не удалось загрузить данные. Проверьте PHP и соединение.";

    root.append(
      element("p", text, "state-message state-error"),
      link("Перейти на страницу входа", "login.html")
    );
  }
}

main();