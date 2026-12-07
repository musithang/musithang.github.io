(() => {
  const root = document.documentElement;
  const preference = window.matchMedia("(prefers-color-scheme: light)");
  let chosenTheme;

  try {
    const savedTheme = localStorage.getItem("musithang-theme");
    if (savedTheme === "light" || savedTheme === "dark") chosenTheme = savedTheme;
  } catch {
    // The theme can still be changed for the current page.
  }

  function applyTheme() {
    root.dataset.theme = chosenTheme ?? (preference.matches ? "light" : "dark");
    const label = document.querySelector(".theme-label");
    if (label) label.textContent = root.dataset.theme === "light" ? "Dark mode" : "Light mode";
  }

  applyTheme();
  preference.addEventListener("change", applyTheme);
  document.addEventListener("DOMContentLoaded", () => {
    const button = document.querySelector(".theme-switch");
    applyTheme();
    button.hidden = false;
    button.addEventListener("click", () => {
      chosenTheme = root.dataset.theme === "light" ? "dark" : "light";
      try {
        localStorage.setItem("musithang-theme", chosenTheme);
      } catch {
        // Keep the page's selection when storage is disabled.
      }
      applyTheme();
    });
  });
})();
