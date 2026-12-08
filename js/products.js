"use strict";

const searchInput = document.getElementById("product-search");
const productsTable = document.getElementById("products-table");
const emptyMessage = document.getElementById("products-empty");

const productRows = Array.from(
  productsTable.querySelectorAll("tbody tr")
);

function filterProducts() {
  const query = searchInput.value.trim().toLowerCase();
  let visibleCount = 0;

  productRows.forEach((row) => {
    const sku = row.cells[0].textContent.trim().toLowerCase();
    const barcode = row.cells[2].textContent.trim().toLowerCase();

    const matches = sku.includes(query) || barcode.includes(query);

    row.hidden = !matches;

    if (matches) {
      visibleCount += 1;
    }
  });

  emptyMessage.hidden = visibleCount > 0;
}

searchInput.addEventListener("input", filterProducts);