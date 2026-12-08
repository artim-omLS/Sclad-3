"use strict";

const warehouseFilter = document.getElementById("warehouse-filter");
const typeFilter = document.getElementById("type-filter");
const operationsTable = document.getElementById("operations-table");
const emptyMessage = document.getElementById("operations-empty");

const operationRows = Array.from(
  operationsTable.querySelectorAll("tbody tr")
);

function filterOperations() {
  const selectedWarehouse = warehouseFilter.value;
  const selectedType = typeFilter.value;
  let visibleCount = 0;

  operationRows.forEach((row) => {
    const type = row.cells[2].textContent.trim();
    const warehouseText = row.cells[3].textContent.trim();
    const warehouses = warehouseText
      .replace(/склад\s*/gi, "")
      .split("→")
      .map((warehouse) => warehouse.trim());

    const matchesWarehouse =
      selectedWarehouse === "" || warehouses.includes(selectedWarehouse);

    const matchesType =
      selectedType === "" || type === selectedType;

    const matches = matchesWarehouse && matchesType;
    row.hidden = !matches;

    if (matches) {
      visibleCount += 1;
    }
  });

  emptyMessage.hidden = visibleCount > 0;
}

warehouseFilter.addEventListener("change", filterOperations);
typeFilter.addEventListener("change", filterOperations);