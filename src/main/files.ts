import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Thrown when another program (usually Excel) has the file open. */
export class FileInUseError extends Error {
  constructor(public readonly path: string) {
    super(`The file is open in another program: ${path}`);
    this.name = "FileInUseError";
  }
}

const LOCK_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Writes a file so it is never left half written: the data goes to a
 * temporary file first, then replaces the real one in a single step.
 * If the real file is locked, retries briefly and then reports it.
 */
export async function writeFileSafely(path: string, data: Buffer | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, data);
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        await rename(temp, path);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (!LOCK_CODES.has(code)) throw error;
        if (attempt >= 4) throw new FileInUseError(path);
        await wait(250 * attempt);
      }
    }
  } finally {
    await rm(temp, { force: true });
  }
}
