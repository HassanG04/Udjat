// Address of your backend API (local /site/ origin, trusted ?api= override, or Azure App Service)
(() => {
  const PROD_API = "https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net";
  const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
  const params = new URLSearchParams(location.search);
  const override = params.get("api");
  if (override && /^https?:\/\//i.test(override)) {
    try {
      const parsed = new URL(override);
      const host = parsed.hostname.toLowerCase();
      const onLocalPage = LOCAL_HOSTS.has(location.hostname.toLowerCase());
      const trustedTarget = (parsed.protocol === "https:" && (host === "udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net" || host.endsWith(".azurewebsites.net")))
        || (onLocalPage && LOCAL_HOSTS.has(host));
      if (trustedTarget) {
        window.API_BASE = parsed.origin + parsed.pathname.replace(/\/+$/, "");
        return;
      }
    } catch { /* ignore malformed override */ }
  }
  window.API_BASE = location.pathname.startsWith("/site/")
    ? location.origin
    : PROD_API;
})();
