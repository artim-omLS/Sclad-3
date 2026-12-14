"use strict";

const searchInput = document.getElementById("product-search");
const productsTable = document.getElementById("products-table");
const tbody = productsTable.querySelector("tbody");
const emptyMessage = document.getElementById("products-empty");

const openButton = document.getElementById("show-product-form");
const productForm = document.getElementById("new-product-form");
const formMessage = document.getElementById("product-form-message");
const resultMessage = document.getElementById("product-result");

const storageKey = "warehouse-test-added-products-v1";

let addedProducts = [];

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

  emptyMessage.hidden = count > 0;
}

function addRow(product) {
  const row = document.createElement("tr");

  const labels = [
    "Артикул",
    "Товар",
    "Штрихкод",
    "Ед.",
    "Минимум",
    "Всего",
    "Статус"
  ];

  const values = [
    product.sku,
    product.name,
    product.barcode,
    product.unit,
    product.minimum,
    0
  ];

  labels.forEach((label, index) => {
    const cell = document.createElement("td");
    cell.dataset.label = label;

    if (index < values.length) {
      cell.textContent = values[index];
    } else {
      const badge = document.createElement("span");

      badge.className = product.minimum > 0
        ? "badge badge-danger"
        : "badge badge-ok";

      badge.textContent = product.minimum > 0
        ? "Ниже минимума"
        : "В норме";

      cell.append(badge);
    }

    row.append(cell);
  });

  tbody.append(row);
}

try {
  const saved = JSON.parse(
    sessionStorage.getItem(storageKey) || "[]"
  );

  if (Array.isArray(saved)) {
    addedProducts = saved.filter((product) => {
      return (
        product &&
        [
          product.sku,
          product.name,
          product.barcode,
          product.unit
        ].every((value) => typeof value === "string") &&
        Number.isInteger(product.minimum) &&
        product.minimum >= 0
      );
    });

    addedProducts.forEach(addRow);
  }
} catch (error) {
  addedProducts = [];
}

function setFormOpen(open) {
  productForm.hidden = !open;
  openButton.setAttribute("aria-expanded", String(open));
  formMessage.hidden = true;

  if (open) {
    document.getElementById("new-sku").focus();
  } else {
    openButton.focus();
  }
}

openButton.addEventListener("click", () => {
  resultMessage.hidden = true;
  setFormOpen(productForm.hidden);
});

document.getElementById("cancel-product").addEventListener(
  "click",
  () => {
    productForm.reset();
    setFormOpen(false);
  }
);

productForm.addEventListener("input", () => {
  formMessage.hidden = true;
});

searchInput.addEventListener("input", filterProducts);

productForm.addEventListener("submit", (event) => {
  event.preventDefault();

  function value(id) {
    return document.getElementById(id).value.trim();
  }

  const sku = value("new-sku");
  const name = value("new-name");
  const barcode = value("new-barcode");
  const unit = value("new-unit");

  const minimumText = value("new-minimum");
  const minimum = Number(minimumText);

  let error = "";

  if (!sku || !name || !barcode || !unit) {
    error = "Заполните артикул, название, штрихкод и единицу измерения.";
  } else if (
    !/^\d+$/.test(minimumText) ||
    !Number.isSafeInteger(minimum) ||
    minimum > 2147483647
  ) {
    error = "Минимальный остаток должен быть целым числом от 0 до 2147483647.";
  } else if (
    [...tbody.rows].some((row) => {
      return row.cells[0].textContent.trim().toLowerCase() ===
        sku.toLowerCase();
    })
  ) {
    error = "Товар с таким артикулом уже есть в списке.";
  } else if (
    [...tbody.rows].some((row) => {
      return row.cells[2].textContent.trim().toLowerCase() ===
        barcode.toLowerCase();
    })
  ) {
    error = "Товар с таким штрихкодом уже есть в списке.";
  }

  if (error) {
    formMessage.textContent = error;
    formMessage.className = "state-message state-error";
    formMessage.hidden = false;
    return;
  }

  const product = {
    sku,
    name,
    barcode,
    unit,
    minimum
  };

  addedProducts.push(product);
  addRow(product);

  let saved = true;

  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify(addedProducts)
    );
  } catch (error) {
    saved = false;
  }

  productForm.reset();
  setFormOpen(false);

  searchInput.value = "";
  filterProducts();

  resultMessage.className = "state-message state-success";

  resultMessage.textContent = saved
    ? "Товар добавлен в тестовый список с нулевым остатком. Он доступен в этой вкладке до её закрытия."
    : "Товар добавлен в тестовый список. Сохранить его при обновлении страницы не удалось.";

  resultMessage.hidden = false;
});

filterProducts();