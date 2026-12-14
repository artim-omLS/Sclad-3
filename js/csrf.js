"use strict";

(() => {
  const originalFetch = window.fetch.bind(window);

  window.fetch = async function (input, options = {}) {
    const source = input instanceof Request
      ? input.url
      : input;

    const url = new URL(source, window.location.href);

    const method = String(
      options.method ||
      (input instanceof Request ? input.method : "GET")
    ).toUpperCase();

    const changesData = [
      "POST",
      "PUT",
      "PATCH",
      "DELETE"
    ].includes(method);

    const isOwnApi =
      url.origin === window.location.origin &&
      (
        url.pathname === "/api" ||
        url.pathname.startsWith("/api/")
      );

    if (!changesData || !isOwnApi) {
      return originalFetch(input, options);
    }

    const response = await originalFetch("/api/csrf", {
      credentials: "same-origin",
      headers: {
        "Accept": "application/json"
      },
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(
        "Не удалось получить защитный токен."
      );
    }

    const data = await response.json();

    if (
      typeof data.csrf_token !== "string" ||
      !/^[0-9a-f]{64}$/.test(data.csrf_token)
    ) {
      throw new Error(
        "Сервер вернул некорректный защитный токен."
      );
    }

    const headers = new Headers(
      options.headers ||
      (input instanceof Request ? input.headers : undefined)
    );

    headers.set("X-CSRF-Token", data.csrf_token);

    return originalFetch(input, {
      ...options,
      headers
    });
  };
})();