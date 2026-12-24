/* Copyright (c) 2026 Udjat contributors. All rights reserved. */
// Sessions are sent only to the production API or the same-origin local preview.
(() => {
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
  window.API_BASE = local && location.pathname.startsWith("/site/")
    ? location.origin
    : "https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net";
})();
