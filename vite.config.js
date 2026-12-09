import { defineConfig } from "vite";

// base "./": rutas relativas, para que dist/ funcione en cualquier carpeta
// (GitHub Pages, un subdirectorio o dentro de un iframe).
export default defineConfig({
  base: "./",
  server: { port: 3020, host: true },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
