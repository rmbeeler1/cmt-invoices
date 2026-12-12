import { copyFile, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { BackupInfo } from "../shared/api.ts";
import type { DataFile } from "../shared/model.ts";
import { emptyData, parseDataFile, UserError } from "../shared/store.ts";
import { writeFileSafely } from "./files.ts";

const DATA_FILE = "cmt-invoices.json";
const BACKUPS_TO_KEEP = 20;
const BACKUP_NAME = /^cmt-invoices-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-\d{3}\.json$/;

/**
 * Holds the app's data in memory and keeps data/cmt-invoices.json in step.
 * Changes run one at a time. Before each save the previous file is copied
 * into data/backups, and the newest 20 copies are kept.
 */
export class DataStore {
  private data: DataFile = emptyData();
  private folder: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Set when the data file exists but cannot be read. Saving is refused while set. */
  error: string | null = null;

  get current(): DataFile {
    return this.data;
  }

  get dataFolder(): string | null {
    return this.folder;
  }

  private get dataDir(): string {
    return join(this.folder!, "data");
  }

  async open(folder: string | null): Promise<void> {
    this.folder = folder;
    this.error = null;
    this.data = emptyData();
    if (!folder) return;
    try {
      this.data = parseDataFile(JSON.parse(await readFile(join(this.dataDir, DATA_FILE), "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return; // first run: nothing saved yet
      this.error =
        "The saved invoice data could not be read, so nothing will be changed. " +
        "Recent copies are in the data\\backups folder. " +
        `Details: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /** Runs one change at a time. The change returns the new data to save. */
  update<T extends { data: DataFile }>(change: (data: DataFile, folder: string) => Promise<T> | T): Promise<T> {
    const run = async (): Promise<T> => {
      if (!this.folder) throw new Error("Choose where invoices are kept first.");
      if (this.error) throw new Error(this.error);
      const result = await change(this.data, this.folder);
      await this.persist(result.data);
      this.data = result.data;
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The backup copies on disk, newest first. */
  async listBackups(): Promise<BackupInfo[]> {
    if (!this.folder) return [];
    const backups = join(this.dataDir, "backups");
    const names = (await readdir(backups).catch(() => [] as string[])).filter((name) => BACKUP_NAME.test(name)).sort().reverse();
    const list: BackupInfo[] = [];
    for (const name of names) {
      try {
        const data = parseDataFile(JSON.parse(await readFile(join(backups, name), "utf8")));
        const [, y, mo, d, h, mi, s] = BACKUP_NAME.exec(name)!;
        list.push({
          name,
          savedAt: `${y}-${mo}-${d}T${h}:${mi}:${s}.000Z`,
          invoices: data.invoices.length,
          clients: data.clients.length,
        });
      } catch {
        // an unreadable copy is simply not offered
      }
    }
    return list;
  }

  async readBackup(name: string): Promise<DataFile> {
    if (!this.folder || !BACKUP_NAME.test(name)) throw new UserError("That backup could not be found.");
    try {
      return parseDataFile(JSON.parse(await readFile(join(this.dataDir, "backups", name), "utf8")));
    } catch {
      throw new UserError("That backup could not be read.");
    }
  }

  private async persist(data: DataFile): Promise<void> {
    const file = join(this.dataDir, DATA_FILE);
    const backups = join(this.dataDir, "backups");
    await mkdir(backups, { recursive: true });
    try {
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "-").replace("Z", "");
      await copyFile(file, join(backups, `cmt-invoices-${stamp}.json`));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; // nothing to back up on the first save
    }
    await writeFileSafely(file, JSON.stringify(data, null, 2));
    const copies = (await readdir(backups)).filter((name) => BACKUP_NAME.test(name)).sort();
    for (const old of copies.slice(0, Math.max(0, copies.length - BACKUPS_TO_KEEP))) {
      await rm(join(backups, old), { force: true });
    }
  }
}
