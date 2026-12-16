import { defineConfig } from "vite";
export default defineConfig({
  root: "desktop",
  base: "./",
  build: { outDir: "../dist/panel", emptyOutDir: true },
  oxc: { jsx: { runtime: "automatic" } },
});
