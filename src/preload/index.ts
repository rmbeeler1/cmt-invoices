import { contextBridge, ipcRenderer } from "electron";
import type { CmtApi, Reply } from "../shared/api.ts";

// A failed call arrives as a plain message, so the screens can show it as is.
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const reply = (await ipcRenderer.invoke(channel, ...args)) as Reply<T>;
  if (!reply.ok) throw new Error(reply.message);
  return reply.value;
}

// The screens get exactly these calls and nothing else from the computer.
const api: CmtApi = {
  getState: () => call("app:getState"),
  useDefaultFolder: () => call("folder:useDefault"),
  chooseFolder: () => call("folder:choose"),
  openFolder: () => call("folder:open"),
  getData: () => call("data:get"),
  mutate: (action) => call("data:mutate", action),
  previewDraft: (draft) => call("invoice:previewDraft", draft),
  previewInvoice: (id) => call("invoice:preview", id),
  finalizeInvoice: (id) => call("invoice:finalize", id),
  openInvoicePdf: (id) => call("invoice:openPdf", id),
  showInvoiceInFolder: (id) => call("invoice:showInFolder", id),
  listBackups: () => call("backups:list"),
  restoreBackup: (name) => call("backups:restore", name),
};

contextBridge.exposeInMainWorld("cmt", api);
