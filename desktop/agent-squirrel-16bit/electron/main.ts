import { app, BrowserWindow, dialog, ipcMain, Menu } from "electron";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

interface Companion {
  store: {
    getSettings(): { floating: boolean; transparent: boolean };
    setSetting(key: string, value: boolean): Promise<unknown>;
  };
  url: string;
  close(): Promise<void>;
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const resourceRoot = app.isPackaged ? process.resourcesPath : projectRoot;

let mainWindow: BrowserWindow | undefined;
let companion: Companion | undefined;
let normalSize = { width: 460, height: 780 };
let closing = false;
let windowModeTransition = false;

async function createWindow(): Promise<void> {
  if (!companion) {
    const serverModulePath = "../dist-server/server.js";
    const serverModule = await import(serverModulePath) as {
      createCompanionServer(options: Record<string, string>): Promise<Companion>;
    };
    companion = await serverModule.createCompanionServer({
      webRoot: join(projectRoot, "dist"),
      pluginFile: join(resourceRoot, "opencode-plugin.js"),
      hookFile: join(resourceRoot, "copilot-hook.mjs"),
      powershellHookFile: join(resourceRoot, "copilot-hook.ps1"),
      bashNode: "node",
    });
  }
  const settings = companion.store.getSettings();
  mainWindow = new BrowserWindow({
    width: settings.floating ? 320 : normalSize.width,
    height: settings.floating ? 410 : normalSize.height,
    minWidth: 300,
    minHeight: 360,
    frame: false,
    transparent: true,
    backgroundColor: settings.transparent ? "#00000000" : "#f7f7f7",
    alwaysOnTop: settings.floating,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(projectRoot, "dist-electron", "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url !== companion?.url && url !== `${companion?.url}/`) event.preventDefault();
  });
  mainWindow.webContents.on("did-fail-load", (_event, code, description) => {
    console.error(`Agent Squirrel UI failed to load (${code}): ${description}`);
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("resize", () => {
    if (!windowModeTransition && !companion?.store.getSettings().floating && mainWindow) {
      const { width, height } = mainWindow.getBounds();
      normalSize = { width, height };
    }
  });
  mainWindow.on("closed", () => { mainWindow = undefined; });
  await mainWindow.loadURL(companion.url);
  if (process.argv.includes("--devtools")) mainWindow.webContents.openDevTools({ mode: "detach" });
}

function registerWindowActions(): void {
  ipcMain.handle("squirrel:get-preferences", () => {
    if (!companion) throw new Error("Desktop companion is not ready");
    const { floating, transparent } = companion.store.getSettings();
    return { floating, transparent };
  });
  ipcMain.handle("squirrel:toggle-floating", async () => {
    if (!companion || !mainWindow) throw new Error("Desktop companion is not ready");
    const floating = !companion.store.getSettings().floating;
    const previousBounds = mainWindow.getBounds();
    windowModeTransition = true;
    try {
      if (!floating) {
        mainWindow.setSize(normalSize.width, normalSize.height);
      } else {
        const { width, height } = mainWindow.getBounds();
        normalSize = { width, height };
        mainWindow.setSize(320, 410);
      }
      mainWindow.setAlwaysOnTop(floating);
      await companion.store.setSetting("floating", floating);
    } catch (error) {
      mainWindow.setAlwaysOnTop(!floating);
      mainWindow.setSize(previousBounds.width, previousBounds.height);
      throw error;
    } finally {
      windowModeTransition = false;
    }
    return {
      floating,
      transparent: companion.store.getSettings().transparent,
    };
  });
  ipcMain.handle("squirrel:toggle-appearance", async () => {
    if (!companion || !mainWindow) throw new Error("Desktop companion is not ready");
    const transparent = !companion.store.getSettings().transparent;
    await companion.store.setSetting("transparent", transparent);
    mainWindow.setBackgroundColor(transparent ? "#00000000" : "#f7f7f7");
    return {
      floating: companion.store.getSettings().floating,
      transparent,
    };
  });
  ipcMain.handle("squirrel:minimize", () => mainWindow?.minimize());
  ipcMain.handle("squirrel:close", () => mainWindow?.close());
}

const hasSingleInstance = app.requestSingleInstanceLock();
if (!hasSingleInstance) {
  app.quit();
} else app.whenReady().then(async () => {
  registerWindowActions();
  try {
    await createWindow();
  } catch (error) {
    console.error("Could not start Agent Squirrel:", error);
    dialog.showErrorBox("Agent Squirrel could not start", error instanceof Error ? error.message : String(error));
    app.quit();
  }
});

app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void createWindow().catch(error => {
      console.error("Could not reopen Agent Squirrel:", error);
      dialog.showErrorBox("Agent Squirrel could not start", error instanceof Error ? error.message : String(error));
    });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", event => {
  if (!companion || closing) return;
  event.preventDefault();
  closing = true;
  void companion.close().then(() => {
    companion = undefined;
    app.quit();
  }, (error: unknown) => {
    console.error("Could not stop the local companion cleanly:", error);
    companion = undefined;
    app.quit();
  });
});
