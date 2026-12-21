(function () {
  const key = "punpiti-theme";
  const root = document.documentElement;
  let preference = "system";
  let selector;

  function apply(value) {
    preference = value === "light" || value === "dark" ? value : "system";
    if (preference === "system") delete root.dataset.theme;
    else root.dataset.theme = preference;
    if (selector) selector.value = preference;
  }

  try {
    apply(localStorage.getItem(key));
  } catch {
    apply("system");
  }

  function mount() {
    const topbar = document.querySelector(".topbar");
    if (!topbar) return;
    selector = document.createElement("select");
    selector.className = "site-theme-select";
    selector.setAttribute("aria-label", root.lang === "en" ? "Color theme" : "โหมดสีของเว็บไซต์");
    selector.append(new Option("System", "system"), new Option("Light", "light"), new Option("Dark", "dark"));
    selector.value = preference;
    selector.addEventListener("change", () => {
      apply(selector.value);
      try {
        localStorage.setItem(key, preference);
      } catch {
        // The theme still works for this page when storage is unavailable.
      }
    });
    topbar.append(selector);
  }

  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
}());
