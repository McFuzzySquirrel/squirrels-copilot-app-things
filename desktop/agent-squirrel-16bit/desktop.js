  async function desktopFetch(url, options = {}) {
    const response = await fetch(url, options);
    if (!response.ok || url !== "/api/settings") return response;
    const settings = await response.json();
    settings.activeTheme = settings.theme === "auto"
      ? automaticTheme(new Date(), settings.birthday) : settings.theme;
    return { ok: true, status: response.status, json: async () => settings };
  }

  const integrationMessage = document.getElementById("integration-message");
  for (const source of ["copilot", "opencode"]) {
    for (const action of ["install", "remove"]) {
      document.getElementById(`${action}-${source}`).addEventListener("click", async () => {
        try {
          const response = await fetch("/api/integration", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source, install: action === "install" }),
          });
          const result = await response.json();
          integrationMessage.textContent = response.ok ? result.message : result.error;
        } catch (error) {
          integrationMessage.textContent = String(error);
        }
      });
    }
  }

  const nativeWindow = window.squirrelDesktop;
  const modeButton = document.getElementById("window-mode");
  const appearanceButton = document.getElementById("appearance");
  const errorMessage = document.getElementById("desktop-error");
  function applyWindowPreferences({ floating, transparent }) {
    document.body.dataset.windowMode = floating ? "floating" : "normal";
    document.body.dataset.appearance = transparent ? "transparent" : "scene";
    modeButton.textContent = floating ? "Dock" : "Float";
    modeButton.title = floating ? "Use a normal window" : "Float on desktop";
    appearanceButton.textContent = transparent ? "Solid" : "Glass";
    appearanceButton.title = transparent ? "Use seasonal appearance" : "Transparent appearance";
  }
  nativeWindow.getPreferences().then(applyWindowPreferences).catch(error => {
    errorMessage.textContent = String(error);
  });
  modeButton.addEventListener("click", async () => {
    try {
      applyWindowPreferences(await nativeWindow.toggleFloating());
      errorMessage.textContent = "";
    } catch (error) {
      errorMessage.textContent = String(error);
    }
  });
  appearanceButton.addEventListener("click", async () => {
    try {
      applyWindowPreferences(await nativeWindow.toggleAppearance());
      errorMessage.textContent = "";
    } catch (error) {
      errorMessage.textContent = String(error);
    }
  });
  document.getElementById("window-minimize").addEventListener("click", () => nativeWindow.minimize());
  document.getElementById("window-close").addEventListener("click", () => nativeWindow.close());
