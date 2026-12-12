import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { mkdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { AppState } from "../shared/api.ts";
import { writeFileSafely } from "./files.ts";
import { runSpike, sampleInvoiceHtml } from "./spike.ts";

const DATA_FOLDER_NAME = "CMT Invoices";

// Test runs point the app at throwaway folders so they never touch real data.
if (process.env.CMT_USER_DATA_DIR) app.setPath("userData", process.env.CMT_USER_DATA_DIR);

let mainWindow: BrowserWindow | null = null;

interface Config {
  dataFolder: string | null;
}

const configPath = () => join(app.getPath("userData"), "config.json");

async function readConfig(): Promise<Config> {
  try {
    const parsed = JSON.parse(await readFile(configPath(), "utf8"));
    return { dataFolder: typeof parsed.dataFolder === "string" ? parsed.dataFolder : null };
  } catch {
    return { dataFolder: null };
  }
}

async function saveConfig(config: Config): Promise<void> {
  await writeFileSafely(configPath(), JSON.stringify(config, null, 2));
}

function defaultFolder(): string {
  return process.env.CMT_DEFAULT_FOLDER ?? join(app.getPath("documents"), DATA_FOLDER_NAME);
}

async function getState(): Promise<AppState> {
  const config = await readConfig();
  return {
    version: app.getVersion(),
    platform: `${process.platform} ${process.getSystemVersion()}`,
    dataFolder: config.dataFolder,
    defaultFolder: defaultFolder(),
  };
}

async function setDataFolder(folder: string): Promise<AppState> {
  await mkdir(folder, { recursive: true });
  await saveConfig({ dataFolder: folder });
  return getState();
}

function registerHandlers(): void {
  ipcMain.handle("app:getState", () => getState());

  ipcMain.handle("folder:useDefault", () => setDataFolder(defaultFolder()));

  ipcMain.handle("folder:choose", async () => {
    if (!mainWindow) return getState();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Choose where the CMT Invoices folder lives",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return getState();
    const picked = result.filePaths[0];
    // Picking "Google Drive" gives "Google Drive/CMT Invoices". Picking an
    // existing "CMT Invoices" folder uses it as is.
    const folder = basename(picked) === DATA_FOLDER_NAME ? picked : join(picked, DATA_FOLDER_NAME);
    return setDataFolder(folder);
  });

  ipcMain.handle("folder:open", async () => {
    const { dataFolder } = await readConfig();
    if (dataFolder) await shell.openPath(dataFolder);
  });

  ipcMain.handle("invoice:previewSample", () => sampleInvoiceHtml());

  ipcMain.handle("spike:run", async () => {
    const { dataFolder } = await readConfig();
    if (!dataFolder) {
      return { ok: false, checks: [{ label: "Choose a folder first", ok: false, detail: "No folder has been chosen yet." }] };
    }
    return runSpike(dataFolder);
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 860,
    minWidth: 900,
    minHeight: 640,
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

  void app.whenReady().then(() => {
    app.setAppUserModelId("com.cantmisstalent.invoices");
    registerHandlers();
    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
