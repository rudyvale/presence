// Apply the saved paper color before loading the stylesheets.
(() => {
  const key = "presence-theme";
  const root = document.documentElement;
  let button;
  const apply = light => {
    root.toggleAttribute("data-paper", light);
    if (!button) return;
    button.title = light ? "Switch to dark theme" : "Switch to light theme";
    button.setAttribute("aria-label", button.title);
    button.querySelector("span").textContent = light ? "Dark theme" : "Light theme";
  };
  const sync = () => {
    try { apply(localStorage.getItem(key) === "paper"); } catch { apply(false); }
  };
  sync();
  document.addEventListener("DOMContentLoaded", () => {
    const menu = document.getElementById("nav-menu");
    if (!menu) return;
    button = document.createElement("button");
    button.type = "button";
    button.className = "theme-switch";
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><g><circle cx="12" cy="12" r="4.25"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g><path d="M20 14.5A8.8 8.8 0 0 1 9.5 4 8.4 8.4 0 1 0 20 14.5Z"/></svg><span></span>';
    menu.append(button);
    apply(root.hasAttribute("data-paper"));
    button.addEventListener("click", () => {
      const light = !root.hasAttribute("data-paper");
      apply(light);
      try { localStorage.setItem(key, light ? "paper" : "dark"); } catch {}
    });
  });
  window.addEventListener("storage", event => { if (!event.key || event.key === key) sync(); });
  window.addEventListener("pageshow", event => { if (event.persisted) sync(); });
})();
