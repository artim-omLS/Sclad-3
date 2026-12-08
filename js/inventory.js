"use strict";

const inventoryForm = document.getElementById("inventory-form");
const inventoryStatus = document.getElementById("inventory-status");
const inventoryMessage = document.getElementById("inventory-message");
const resultsTable = document.getElementById("inventory-results");
const checkButton = document.getElementById("check-inventory");

const inventoryRows = [
  {
    productId: 1,
    input: document.getElementById("actual-cable"),
    book: document.getElementById("book-cable")
  },
  {
    productId: 2,
    input: document.getElementById("actual-mouse"),
    book: document.getElementById("book-mouse")
  },
  {
    productId: 3,
    input: document.getElementById("actual-ssd"),
    book: document.getElementById("book-ssd")
  }
];

const tableRows = Array.from(
  resultsTable.querySelectorAll("tbody tr")
);

const MAX_QUANTITY = 2147483647;

function getActualQuantity(input) {
  if (input.value === "") {
    return null;
  }

  const value = Number(input.value);

  if (
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_QUANTITY
  ) {
    return null;
  }

  return value;
}

function updateResults() {
  inventoryRows.forEach((item, index) => {
    const row = tableRows[index];
    const actual = getActualQuantity(item.input);
    const book = item.bookQuantity;

    row.cells[1].textContent = book;

    if (actual === null) {
      row.cells[2].textContent = "—";
      row.cells[3].textContent = "—";
      row.cells[4].textContent = "Укажите целое количество от 0";
      row.cells[4].className = "preview-error";
      return;
    }

    const difference = actual - book;

    row.cells[2].textContent = actual;
    row.cells[3].textContent =
      difference > 0 ? `+${difference}` : String(difference);

    const badge = document.createElement("span");
    badge.className = difference === 0
      ? "badge badge-ok"
      : "badge badge-danger";

    if (difference < 0) {
      badge.textContent = "Недостача";
    } else if (difference > 0) {
      badge.textContent = "Излишек";
    } else {
      badge.textContent = "Совпадает";
    }

    row.cells[4].className = "";
    row.cells[4].replaceChildren(badge);
  });
}

async function loadInventory() {
  try {
    const response = await fetch("data/warehouse-test.json");

    if (!response.ok) {
      throw new Error("Не удалось загрузить данные.");
    }

    const data = await response.json();
    const warehouse = data.stocks && data.stocks["1"];

    if (!warehouse || !Array.isArray(warehouse.stock)) {
      throw new Error("Остатки склада А не найдены.");
    }

    for (const item of inventoryRows) {
      const stock = warehouse.stock.find(
        (entry) => Number(entry.product_id) === item.productId
      );

      if (!stock) {
        throw new Error("Остаток товара не найден.");
      }

      item.bookQuantity = Number(stock.quantity);
      item.book.textContent = item.bookQuantity;
    }

    updateResults();
    resultsTable.hidden = false;
    checkButton.disabled = false;
    inventoryStatus.hidden = true;
  } catch (error) {
    inventoryStatus.textContent =
      "Не удалось загрузить остатки. Проверьте файл и обновите страницу.";
    inventoryStatus.className = "state-message state-error";
  }
}

inventoryForm.addEventListener("input", () => {
  inventoryMessage.hidden = true;
  updateResults();
});

inventoryForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const hasError = inventoryRows.some(
    (item) => getActualQuantity(item.input) === null
  );

  inventoryMessage.hidden = false;

  if (hasError) {
    inventoryMessage.className = "state-message state-error";
    inventoryMessage.textContent =
      "Укажите целые неотрицательные остатки для всех товаров.";
    return;
  }

  inventoryMessage.className = "state-message state-success";
  inventoryMessage.textContent =
    "Проверка пройдена. Инвентаризация не сохранена: работа с тестовыми данными.";
});

loadInventory();