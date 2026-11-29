// Address of your backend API (local /site/ origin, explicit ?api= override, or Azure App Service)
(() => {
  const params = new URLSearchParams(location.search);
  const override = params.get("api");
  if (override && /^https?:\/\//i.test(override)) {
    window.API_BASE = override.replace(/\/+$/, "");
    return;
  }
  window.API_BASE = location.pathname.startsWith("/site/")
    ? location.origin
    : "https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net";
})();
