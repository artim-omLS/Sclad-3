"use strict";

const statusMessage = document.getElementById("operation-card-status");
const details = document.getElementById("operation-card-details");
const itemTable = document.getElementById("operation-card-table");
const tbody = itemTable.querySelector("tbody");
const reverseButton = document.getElementById("reverse-button");
const reverseMessage = document.getElementById("reverse-message");

let originalId = null;

function showError(text) {
  statusMessage.textContent = text;
  statusMessage.className = "state-message state-error";
  statusMessage.hidden = false;
}

function setText(id, value) {
  document.getElementById(id).textContent =
    value == null || value === ""
      ? "—"
      : String(value);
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

async function loadOperation() {
  const rawId =
    new URLSearchParams(window.location.search).get("id") || "";

  const id = Number(rawId);

  if (
    !/^[1-9]\d*$/.test(rawId) ||
    !Number.isSafeInteger(id) ||
    id > 2147483647
  ) {
    showError(
      "Некорректный номер операции. Выберите её в списке операций."
    );
    return;
  }

  try {
    const response = await fetch(`/api/operations/${id}`, {
      credentials: "same-origin",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    if (response.status === 401) {
      showError(
        "Войдите в систему, чтобы открыть операцию."
      );
      return;
    }

    const data = await response.json();

    if (
      !response.ok ||
      !data.operation ||
      !Array.isArray(data.items)
    ) {
      showError(
        typeof data.error === "string"
          ? data.error
          : "Не удалось загрузить операцию."
      );
      return;
    }

    const operation = data.operation;

    const types = {
      receipt: "Поступление",
      write_off: "Списание",
      transfer: "Перемещение",
      adjustment: "Корректировка"
    };

    setText("card-number", operation.id);

    setText(
      "card-type",
      types[operation.operation_type] || operation.operation_type
    );

    setText(
      "card-date",
      operation.posted_at || operation.created_at
    );

    setText("card-from", operation.warehouse_from_name);
    setText("card-to", operation.warehouse_to_name);
    setText("card-user", operation.created_by_name);
    setText("card-comment", operation.comment);
    setText("card-correction", operation.correction_of_id);

    tbody.replaceChildren();

    data.items.forEach((item) => {
      const row = document.createElement("tr");

      addCell(row, "Артикул", item.sku);
      addCell(row, "Товар", item.name);
      addCell(row, "Количество", item.quantity);
      addCell(row, "Ед.", item.unit);

      tbody.append(row);
    });

   originalId = id;

if (
  ["receipt", "write_off", "transfer"].includes(
    operation.operation_type
  )
) {
  try {
    const meResponse = await fetch("/api/me", {
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Accept": "application/json"
      }
    });

    const me = await meResponse.json();

    if (
      meResponse.ok &&
      me.user &&
      me.user.role === "admin"
    ) {
      reverseButton.hidden = false;
    } else if (!meResponse.ok) {
      reverseMessage.textContent =
        "Не удалось проверить права на корректировку. Обновите страницу.";

      reverseMessage.className = "state-message state-error";
      reverseMessage.hidden = false;
    }
  } catch (error) {
    reverseMessage.textContent =
      "Не удалось проверить права на корректировку. Обновите страницу.";

    reverseMessage.className = "state-message state-error";
    reverseMessage.hidden = false;
  }
}
    itemTable.hidden = data.items.length === 0;
    statusMessage.hidden = data.items.length > 0;

    if (!data.items.length) {
      statusMessage.textContent = "Позиций в операции нет.";
      statusMessage.className = "state-message state-empty";
    }
  } catch (error) {
    showError(
      "Не удалось загрузить операцию. Проверьте сервер и соединение."
    );
  }
}
reverseButton.addEventListener("click", async () => {
  if (reverseButton.disabled || originalId === null) {
    return;
  }

  const confirmed = window.confirm(
    "Создать обратную операцию? Остатки изменятся, а исходная запись останется в истории."
  );

  if (!confirmed) {
    return;
  }

  reverseButton.disabled = true;

  reverseMessage.className = "state-message state-loading";
  reverseMessage.textContent = "Проводим корректировку...";
  reverseMessage.hidden = false;

   try {
    const meResponse = await fetch("/api/me", {
      credentials: "same-origin",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    const me = await meResponse.json();
    const userId = Number(me.user && me.user.id);

    if (
      !meResponse.ok ||
      !me.user ||
      me.user.role !== "admin" ||
      !Number.isSafeInteger(userId) ||
      userId < 1 ||
      !window.crypto ||
      !crypto.subtle
    ) {
      throw new Error("Не удалось подготовить ключ отмены.");
    }

    const bytes = new TextEncoder().encode(
      `warehouse-reverse-v1:${userId}:${originalId}`
    );

    const hash = await crypto.subtle.digest("SHA-256", bytes);

    const requestKey = Array.from(
      new Uint8Array(hash).slice(0, 16)
    )
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("");

    const response = await fetch(
      `/api/operations/${originalId}/reverse`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Accept": "application/json",
          "Idempotency-Key": requestKey
        }
      }
    );

    let data;

    try {
      data = await response.json();
    } catch (error) {
      throw new Error("unknown");
    }

    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) {
        reverseMessage.className = "state-message state-error";

        reverseMessage.textContent =
          (
            typeof data.error === "string"
              ? data.error
              : "Корректировка отклонена."
          ) + " После исправления проблемы обновите страницу.";

        return;
      }

      throw new Error("unknown");
    }

    const id = Number(data.correction_id);

    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      id > 2147483647
    ) {
      throw new Error("unknown");
    }

    reverseMessage.className = "state-message state-success";

    reverseMessage.replaceChildren(
      document.createTextNode(
               data.already_exists
          ? `Операция уже отменена корректировкой №${id}. `
          : `Корректировка №${id} проведена. `
      )
    );

    const link = document.createElement("a");
    link.href = `operation-card.html?id=${id}`;
    link.textContent = "Открыть корректировку";

    reverseMessage.append(link);
  } catch (error) {
    reverseMessage.className = "state-message state-error";

    reverseMessage.textContent =
      "Ответ о результате не получен. Корректировка могла сохраниться. " +
          "Обновите карточку и повторите отмену этой же операции: " +
      "если она уже проведена, сервер вернёт её номер.";
  }
});
loadOperation();