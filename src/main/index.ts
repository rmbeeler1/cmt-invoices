import { randomUUID } from "node:crypto";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { mkdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { AppState, MutationResult, Reply } from "../shared/api.ts";
import { todayIso } from "../shared/invoiceMath.ts";
import type { Action, DataFile, DraftInput } from "../shared/model.ts";
import { applyAction, finalizeInvoice, restoreFrom, UserError, type Context } from "../shared/store.ts";
import { DataStore } from "./dataStore.ts";
import { FileInUseError, writeFileSafely } from "./files.ts";
import { draftHtml, ensurePdf, invoiceHtml, ledgerRows, ledgerSummary, pdfRelativePath, savePdf } from "./invoices.ts";
import { LEDGER_FILE_NAME, writeLedger } from "./ledger.ts";

const DATA_FOLDER_NAME = "CMT Invoices";

// Test runs point the app at throwaway folders so they never touch real data.
if (process.env.CMT_USER_DATA_DIR) app.setPath("userData", process.env.CMT_USER_DATA_DIR);

let mainWindow: BrowserWindow | null = null;
const store = new DataStore();

const configPath = () => join(app.getPath("userData"), "config.json");

async function readConfiguredFolder(): Promise<string | null> {
  try {
    const parsed = JSON.parse(await readFile(configPath(), "utf8"));
    return typeof parsed.dataFolder === "string" ? parsed.dataFolder : null;
  } catch {
    return null;
  }
}

function defaultFolder(): string {
  return process.env.CMT_DEFAULT_FOLDER ?? join(app.getPath("documents"), DATA_FOLDER_NAME);
}

function getState(): AppState {
  return {
    version: app.getVersion(),
    platform: `${process.platform} ${process.getSystemVersion()}`,
    dataFolder: store.dataFolder,
    defaultFolder: defaultFolder(),
    dataError: store.error,
  };
}

async function setDataFolder(folder: string): Promise<AppState> {
  for (const dir of [join(folder, "data", "backups"), join(folder, "Invoices"), join(folder, "Logos")]) {
    await mkdir(dir, { recursive: true });
  }
  await writeFileSafely(configPath(), JSON.stringify({ dataFolder: folder }, null, 2));
  await store.open(folder);
  return getState();
}

function context(): Context {
  return { newId: randomUUID, now: new Date().toISOString(), today: todayIso() };
}

/**
 * Rewrites the ledger spreadsheet from the data. A locked ledger never blocks
 * a save: the data is already safe, and the ledger catches up next time.
 */
async function refreshLedger(data: DataFile, folder: string): Promise<string | undefined> {
  try {
    await writeLedger(join(folder, LEDGER_FILE_NAME), ledgerRows(data), ledgerSummary(data));
    return undefined;
  } catch (error) {
    if (error instanceof FileInUseError) {
      return "Saved. The ledger spreadsheet is open in another program, so it was not updated. Close it and it will catch up on the next change.";
    }
    return `Saved, but the ledger spreadsheet could not be updated: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function findInvoice(id: unknown) {
  const invoice = store.current.invoices.find((entry) => entry.id === id);
  if (!invoice) throw new UserError("That invoice could not be found.");
  return invoice;
}

/** Registers a call from the screens. Errors travel back as plain messages. */
function handle<T>(channel: string, action: (...args: any[]) => Promise<T> | T): void {
  ipcMain.handle(channel, async (_event, ...args): Promise<Reply<T>> => {
    try {
      return { ok: true, value: await action(...args) };
    } catch (error) {
      if (!(error instanceof UserError)) console.error(`[${channel}]`, error);
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });
}

function registerHandlers(): void {
  handle("app:getState", () => getState());
  handle("folder:useDefault", () => setDataFolder(defaultFolder()));

  handle("folder:choose", async () => {
    if (!mainWindow) return getState();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Choose where the CMT Invoices folder lives",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return getState();
    const picked = result.filePaths[0];
    // Picking "Google Drive" gives "Google Drive/CMT Invoices". Picking an
    // existing "CMT Invoices" folder uses it as is.
    return setDataFolder(basename(picked) === DATA_FOLDER_NAME ? picked : join(picked, DATA_FOLDER_NAME));
  });

  handle("folder:open", async () => {
    if (store.dataFolder) await shell.openPath(store.dataFolder);
  });

  handle("data:get", () => store.current);

  handle("data:mutate", (action: Action): Promise<MutationResult> =>
    store
      .update((data) => applyAction(data, action, context()))
      .then(async (change) => ({ ...change, warning: await refreshLedger(change.data, store.dataFolder!) })),
  );

  handle("invoice:previewDraft", (draft: DraftInput) => draftHtml(store.current, draft));
  handle("invoice:preview", (id: string) => invoiceHtml(store.current, findInvoice(id)));

  handle("invoice:finalize", async (id: string): Promise<MutationResult> => {
    // The PDF is saved before the data is, so a failed PDF never uses up a number.
    const change = await store.update(async (data, folder) => {
      const { data: next, invoice } = finalizeInvoice(data, id, context());
      invoice.pdfFile = pdfRelativePath(invoice);
      await savePdf(next, invoice, folder);
      return { data: next, id: invoice.id };
    });
    return { ...change, warning: await refreshLedger(change.data, store.dataFolder!) };
  });

  handle("invoice:openPdf", async (id: string) => {
    const problem = await shell.openPath(await ensurePdf(store.current, findInvoice(id), store.dataFolder!));
    if (problem) throw new UserError(`The PDF could not be opened: ${problem}`);
  });

  handle("backups:list", () => store.listBackups());

  handle("backups:restore", async (name: string): Promise<MutationResult> => {
    const backup = await store.readBackup(String(name));
    const change = await store.update((data) => ({ data: restoreFrom(data, backup) }));
    return { ...change, warning: await refreshLedger(change.data, store.dataFolder!) };
  });

  handle("invoice:showInFolder", async (id: string) => {
    shell.showItemInFolder(await ensurePdf(store.current, findInvoice(id), store.dataFolder!));
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 1000,
    minHeight: 660,
    title: "CMT Invoices",
    backgroundColor: "#FAF9F5",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // The app only ever shows its own screens. Links never open inside it.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event) => event.preventDefault());

  void mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(async () => {
    app.setAppUserModelId("com.cantmisstalent.invoices");
    await store.open(await readConfiguredFolder());
    registerHandlers();
    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
