(() => {
  const preference = window.matchMedia("(prefers-color-scheme: dark)");
  const key = "udjat-theme";
  let theme = "system";
  try { theme = localStorage.getItem(key) || "system"; } catch { /* storage is optional */ }
  if (!["system", "light", "dark"].includes(theme)) theme = "system";

  function applyTheme() {
    const resolved = theme === "system" ? (preference.matches ? "dark" : "light") : theme;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = theme;
    window.dispatchEvent(new CustomEvent("udjat-theme", { detail: resolved }));
  }

  applyTheme();
  preference.addEventListener("change", applyTheme);
  document.addEventListener("DOMContentLoaded", () => {
    const menu = document.querySelector(".theme-menu");
    const summary = menu.querySelector("summary");
    const choices = [...menu.querySelectorAll("[data-theme-choice]")];

    function showSelection() {
      const label = `Colour theme: ${theme}`;
      summary.setAttribute("aria-label", label);
      summary.title = label;
      choices.forEach((choice) => choice.setAttribute("aria-pressed", String(choice.dataset.themeChoice === theme)));
    }

    showSelection();
    choices.forEach((choice) => {
      choice.addEventListener("click", () => {
        theme = choice.dataset.themeChoice;
        try { localStorage.setItem(key, theme); } catch { /* storage is optional */ }
        applyTheme();
        showSelection();
        menu.open = false;
        summary.focus();
      });
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.open) {
        menu.open = false;
        summary.focus();
      }
    });
    document.addEventListener("pointerdown", (event) => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
  });
})();
