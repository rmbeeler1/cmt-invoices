// Builds the app into dist/: the main process and preload with esbuild,
// the screens with Vite.
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";
import react from "@vitejs/plugin-react";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
await rm(join(root, "dist"), { recursive: true, force: true });

const shared = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  sourcemap: true,
  logLevel: "info",
};

await esbuild({
  ...shared,
  entryPoints: [join(root, "src/main/index.ts")],
  outfile: join(root, "dist/main/index.cjs"),
  // electron is provided by the app itself; exceljs ships as a normal dependency.
  external: ["electron", "exceljs"],
  // Template CSS, fonts and the logo are inlined so nothing is read from disk at run time.
  loader: { ".css": "text", ".woff2": "dataurl", ".png": "dataurl" },
});

await esbuild({
  ...shared,
  entryPoints: [join(root, "src/preload/index.ts")],
  outfile: join(root, "dist/preload/index.cjs"),
  external: ["electron"],
});

await viteBuild({
  root: join(root, "src/renderer"),
  base: "./",
  plugins: [react()],
  logLevel: "warn",
  build: { outDir: join(root, "dist/renderer"), emptyOutDir: true },
});

console.log("build complete");
