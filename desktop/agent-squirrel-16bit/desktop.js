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
