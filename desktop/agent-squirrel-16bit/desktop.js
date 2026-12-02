  const invoke = window.__TAURI__.core.invoke;
  async function desktopFetch(_url, options = {}) {
    try {
      const settings = options.method === "POST"
        ? await invoke("set_setting", { input: JSON.parse(options.body) })
        : await invoke("get_settings");
      settings.activeTheme = settings.theme === "auto"
        ? automaticTheme(new Date(), settings.birthday) : settings.theme;
      return { ok: true, json: async () => settings };
    } catch (error) {
      console.error("Desktop settings error:", error);
      return { ok: false, status: String(error).includes("Invalid setting") ? 400 : 500 };
    }
  }
  class DesktopEventSource {
    constructor() {
      const update = async () => {
        try {
          const value = await invoke("get_status");
          this.onmessage?.({ data: JSON.stringify(value) });
        } catch (error) {
          console.error("Desktop status error:", error);
          this.onerror?.({ message: String(error) });
        }
      };
      setTimeout(update, 0);
      setInterval(update, 1000);
    }
  }
  const integrationMessage = document.getElementById("integration-message");
  const desktopError = document.getElementById("desktop-error");
  for (const source of ["copilot", "opencode"]) {
    for (const action of ["install", "remove"]) {
      document.getElementById(`${action}-${source}`).addEventListener("click", async () => {
        try {
          integrationMessage.textContent = await invoke("integration", { source, install: action === "install" });
        } catch (error) {
          integrationMessage.textContent = String(error);
        }
      });
    }
  }
  const modeButton = document.getElementById("window-mode");
  modeButton.addEventListener("click", async () => {
    try {
      const floating = await invoke("toggle_floating");
      desktopError.textContent = "";
      document.body.dataset.windowMode = floating ? "floating" : "normal";
      modeButton.textContent = floating ? "Use normal window" : "Float on desktop";
    } catch (error) { desktopError.textContent = String(error); }
  });
  const appearanceButton = document.getElementById("appearance");
  appearanceButton.addEventListener("click", async () => {
    try {
      const transparent = await invoke("toggle_appearance");
      desktopError.textContent = "";
      document.body.dataset.appearance = transparent ? "transparent" : "scene";
      appearanceButton.textContent = transparent ? "Seasonal appearance" : "Transparent appearance";
    } catch (error) { desktopError.textContent = String(error); }
  });
  invoke("get_window_preferences").then(({ floating, transparent }) => {
    document.body.dataset.appearance = transparent ? "transparent" : "scene";
    document.body.dataset.windowMode = floating ? "floating" : "normal";
    modeButton.textContent = floating ? "Use normal window" : "Float on desktop";
    appearanceButton.textContent = transparent ? "Seasonal appearance" : "Transparent appearance";
  }).catch(error => { desktopError.textContent = String(error); });
