import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("squirrelDesktop", {
  getPreferences: () => ipcRenderer.invoke("squirrel:get-preferences"),
  toggleFloating: () => ipcRenderer.invoke("squirrel:toggle-floating"),
  toggleAppearance: () => ipcRenderer.invoke("squirrel:toggle-appearance"),
  minimize: () => ipcRenderer.invoke("squirrel:minimize"),
  close: () => ipcRenderer.invoke("squirrel:close"),
});
