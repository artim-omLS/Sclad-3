"use strict";

const searchInput = document.getElementById("product-search");
const productsTable = document.getElementById("products-table");
const tbody = productsTable.querySelector("tbody");

const emptyMessage = document.getElementById("products-empty");
const productsStatus = document.getElementById("products-status");

const openButton = document.getElementById("show-product-form");
const productForm = document.getElementById("new-product-form");
const formTitle = document.getElementById("product-form-title");
const formMessage = document.getElementById("product-form-message");
const resultMessage = document.getElementById("product-result");

const supplierSelect = document.getElementById("product-supplier");
const activeSelect = document.getElementById("product-active");

const submitButton = productForm.querySelector(
  'button[type="submit"]'
);

const cancelButton = document.getElementById("cancel-product");

let isAdmin = false;
let editingId = null;
let busy = false;
let blocked = false;

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function showStatus(element, text, type) {
  element.textContent = text;
  element.className = `state-message state-${type}`;
  element.hidden = false;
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
    throw new ApiError(
      "Войдите в систему, чтобы открыть товары.",
      401
    );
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

function errorText(error) {
  if (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500
  ) {
    return error.message;
  }

  return (
    "Результат не подтверждён. Изменение могло сохраниться: " +
    "обновите страницу и проверьте товар перед повтором."
  );
}

function markUnknown(error) {
  return !(
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500
  );
}

function filterProducts() {
  const query = searchInput.value.trim().toLowerCase();
  let count = 0;

  tbody.querySelectorAll("tr").forEach((row) => {
    const sku = row.cells[0].textContent.toLowerCase();
    const barcode = row.cells[2].textContent.toLowerCase();

    const matches =
      sku.includes(query) ||
      barcode.includes(query);

    row.hidden = !matches;

    if (matches) {
      count += 1;
    }
  });

  emptyMessage.hidden = count > 0 || productsTable.hidden;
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

function setFormOpen(open) {
  productForm.hidden = !open;
  openButton.setAttribute("aria-expanded", String(open));
  formMessage.hidden = true;

  if (open) {
    document.getElementById("new-sku").focus();
  } else if (!openButton.hidden) {
    openButton.focus();
  }
}

function editProduct(product) {
  if (!isAdmin || busy || blocked) {
    return;
  }

  if (
    product.supplier_id != null &&
    ![...supplierSelect.options].some((option) => {
      return option.value === String(product.supplier_id);
    })
  ) {
    showStatus(
      resultMessage,
      "Поставщик товара не найден в справочнике. Обновите страницу.",
      "error"
    );
    return;
  }

  editingId = Number(product.id);
  formTitle.textContent = "Изменить товар";

  document.getElementById("new-sku").value = product.sku;
  document.getElementById("new-name").value = product.name;
  document.getElementById("new-barcode").value = product.barcode;
  document.getElementById("new-unit").value = product.unit;
  document.getElementById("new-minimum").value =
    product.min_quantity;

  supplierSelect.value = product.supplier_id == null
    ? ""
    : String(product.supplier_id);

  activeSelect.value = String(Number(product.is_active));

  resultMessage.hidden = true;
  setFormOpen(true);
}

async function archiveProduct(product) {
  if (!isAdmin || busy || blocked) {
    return;
  }

  const confirmed = window.confirm(
    `Отправить товар «${product.name}» в архив? История и остатки сохранятся.`
  );

  if (!confirmed) {
    return;
  }

  busy = true;
  resultMessage.hidden = true;

  try {
    await api(
      `/api/products/${Number(product.id)}`,
      { method: "DELETE" }
    );

    productForm.reset();
    editingId = null;
    setFormOpen(false);

    const reloaded = await loadProducts();

    showStatus(
      resultMessage,
      reloaded
        ? "Товар отправлен в архив. История сохранена."
        : "Товар отправлен в архив, но список не обновился. Обновите страницу.",
      reloaded ? "success" : "error"
    );
  } catch (error) {
    blocked = markUnknown(error);
    showStatus(resultMessage, errorText(error), "error");
  } finally {
    busy = false;

    if (blocked) {
      openButton.disabled = true;
      submitButton.disabled = true;
    }
  }
}

function addProductRow(product, stocks) {
  const row = document.createElement("tr");

  addCell(row, "Артикул", product.sku);

  const productCell = document.createElement("td");
  productCell.dataset.label = "Товар";

  const productLink = document.createElement("a");

  productLink.href =
    `product-card.html?id=${encodeURIComponent(product.id)}`;

  productLink.textContent = product.name;

  productCell.append(productLink);
  row.append(productCell);

  addCell(row, "Штрихкод", product.barcode);
  addCell(row, "Ед.", product.unit);
  addCell(row, "Поставщик", product.supplier_name);
  addCell(row, "Минимум", product.min_quantity);

  let total = stocks.length ? 0 : null;

  for (const entries of stocks) {
    const item = entries.find((entry) => {
      return Number(entry.product_id) === Number(product.id);
    });

    const quantity = item
      ? Number(item.quantity)
      : NaN;

    if (
      !item ||
      !Number.isSafeInteger(quantity) ||
      quantity < 0 ||
      !Number.isSafeInteger(total + quantity)
    ) {
      total = null;
      break;
    }

    total += quantity;
  }

  addCell(row, "Остаток", total);

  const statusCell = document.createElement("td");
  statusCell.dataset.label = "Статус";

  const badge = document.createElement("span");

  const archived = Number(product.is_active) !== 1;

  const low =
    total !== null &&
    total < Number(product.min_quantity);

  badge.className = archived || low
    ? "badge badge-danger"
    : "badge badge-ok";

  if (archived) {
    badge.textContent = "В архиве";
  } else if (total === null) {
    badge.textContent = "Нет данных об остатке";
    badge.className = "";
  } else if (low) {
    badge.textContent = "Ниже минимума";
  } else {
    badge.textContent = "В норме";
  }

  statusCell.append(badge);
  row.append(statusCell);

  const actions = document.createElement("td");
  actions.dataset.label = "Действия";

  if (isAdmin) {
    const editButton = document.createElement("button");

    editButton.type = "button";
    editButton.className = "btn btn-secondary";
    editButton.textContent = "Изменить";

    editButton.addEventListener("click", () => {
      editProduct(product);
    });

    actions.append(editButton);

    if (!archived) {
      const archiveButton = document.createElement("button");

      archiveButton.type = "button";
      archiveButton.className = "btn btn-secondary";
      archiveButton.textContent = "В архив";

      archiveButton.addEventListener("click", () => {
        archiveProduct(product);
      });

      actions.append(" ", archiveButton);
    }
  } else {
    actions.textContent = "Только просмотр";
  }

  row.append(actions);
  tbody.append(row);
}

async function loadProducts() {
  productsTable.hidden = true;
  emptyMessage.hidden = true;
  openButton.hidden = true;

  tbody.replaceChildren();

  showStatus(
    productsStatus,
    "Загружаем товары и остатки...",
    "loading"
  );

  try {
    const [me, catalog, warehouses, suppliers] =
      await Promise.all([
        api("/api/me"),
        api("/api/products"),
        api("/api/warehouses"),
        api("/api/suppliers")
      ]);

    if (
      !me.user ||
      !Array.isArray(catalog.products) ||
      !Array.isArray(warehouses.warehouses) ||
      !Array.isArray(suppliers.suppliers)
    ) {
      throw new Error("Некорректные данные.");
    }

    const stocks = await Promise.all(
      warehouses.warehouses.map(async (warehouse) => {
        const id = Number(warehouse.id);

        if (
          !Number.isSafeInteger(id) ||
          id < 1 ||
          id > 2147483647
        ) {
          throw new Error("Некорректный ID склада.");
        }

        const data = await api(
          `/api/warehouses/${id}/stock`
        );

        if (!Array.isArray(data.stock)) {
          throw new Error("Некорректные остатки.");
        }

        return data.stock;
      })
    );

    supplierSelect.replaceChildren(
      new Option("Без поставщика", "")
    );

    suppliers.suppliers.forEach((supplier) => {
      supplierSelect.add(
        new Option(supplier.name, String(supplier.id))
      );
    });

    isAdmin = me.user.role === "admin";

    catalog.products.forEach((product) => {
      addProductRow(product, stocks);
    });

    openButton.hidden = !isAdmin;
    productsStatus.hidden = true;
    productsTable.hidden = false;

    filterProducts();

    return true;
  } catch (error) {
    showStatus(
      productsStatus,
      error instanceof ApiError
        ? error.message
        : "Не удалось загрузить товары. Проверьте сервер и соединение.",
      "error"
    );

    return false;
  }
}

openButton.addEventListener("click", () => {
  if (!isAdmin || busy || blocked) {
    return;
  }

  if (!productForm.hidden) {
    productForm.reset();
    editingId = null;
    setFormOpen(false);
    return;
  }

  productForm.reset();
  editingId = null;
  formTitle.textContent = "Новый товар";
  resultMessage.hidden = true;

  setFormOpen(true);
});

cancelButton.addEventListener("click", () => {
  if (busy || blocked) {
    return;
  }

  productForm.reset();
  editingId = null;
  setFormOpen(false);
});

productForm.addEventListener("input", () => {
  if (!blocked) {
    formMessage.hidden = true;
  }
});

searchInput.addEventListener("input", filterProducts);

productForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!isAdmin || busy || blocked) {
    return;
  }

  function value(id) {
    return document.getElementById(id).value.trim();
  }

  function bytes(text) {
    return new TextEncoder().encode(text).length;
  }

  const sku = value("new-sku");
  const name = value("new-name");
  const barcode = value("new-barcode");
  const unit = value("new-unit");

  const minimumText = value("new-minimum");
  const minimum = Number(minimumText);

  const supplierId = supplierSelect.value === ""
    ? null
    : Number(supplierSelect.value);

  const active = Number(activeSelect.value);

  let error = "";

  if (!sku || !name || !barcode || !unit) {
    error =
      "Заполните артикул, название, штрихкод и единицу измерения.";
  } else if (
    bytes(sku) > 50 ||
    bytes(name) > 150 ||
    bytes(barcode) > 50 ||
    bytes(unit) > 30
  ) {
    error =
      "Превышена длина одного из полей. API считает длину в байтах.";
  } else if (
    !/^\d+$/.test(minimumText) ||
    !Number.isSafeInteger(minimum) ||
    minimum > 2147483647
  ) {
    error =
      "Минимальный остаток должен быть целым числом от 0 до 2147483647.";
  } else if (
    supplierId !== null &&
    (
      !Number.isSafeInteger(supplierId) ||
      supplierId < 1 ||
      supplierId > 2147483647
    )
  ) {
    error = "Выберите корректного поставщика.";
  } else if (![0, 1].includes(active)) {
    error = "Выберите статус товара.";
  }

  if (error) {
    showStatus(formMessage, error, "error");
    return;
  }

  const isEdit = editingId !== null;

  busy = true;
  submitButton.disabled = true;
  cancelButton.disabled = true;
  openButton.disabled = true;

  showStatus(
    formMessage,
    "Сохраняем товар...",
    "loading"
  );

  try {
    await api(
      isEdit
        ? `/api/products/${editingId}`
        : "/api/products",
      {
        method: isEdit ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          sku,
          name,
          barcode,
          unit,
          min_quantity: minimum,
          supplier_id: supplierId,
          is_active: active
        })
      }
    );

    productForm.reset();
    editingId = null;
    setFormOpen(false);

    searchInput.value = "";

    const reloaded = await loadProducts();

    showStatus(
      resultMessage,
      reloaded
        ? "Товар сохранён в базе."
        : "Товар сохранён, но список не обновился. Обновите страницу.",
      reloaded ? "success" : "error"
    );
  } catch (error) {
    blocked = markUnknown(error);
    showStatus(formMessage, errorText(error), "error");
  } finally {
    busy = false;
    submitButton.disabled = blocked;
    cancelButton.disabled = false;
    openButton.disabled = blocked;
  }
});

loadProducts();