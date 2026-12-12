import { contextBridge, ipcRenderer } from "electron";
import type { CmtApi } from "../shared/api.ts";

// The screens get exactly these calls and nothing else from the computer.
const api: CmtApi = {
  getState: () => ipcRenderer.invoke("app:getState"),
  useDefaultFolder: () => ipcRenderer.invoke("folder:useDefault"),
  chooseFolder: () => ipcRenderer.invoke("folder:choose"),
  openFolder: () => ipcRenderer.invoke("folder:open"),
  previewSampleInvoice: () => ipcRenderer.invoke("invoice:previewSample"),
  runSpike: () => ipcRenderer.invoke("spike:run"),
};

contextBridge.exposeInMainWorld("cmt", api);
