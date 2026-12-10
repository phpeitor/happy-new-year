import { existsSync } from "node:fs";
import { defineConfig } from "vite";

// La canción es opcional y no está en el repo: al compilar se anota si el archivo existe,
// para que la página no tenga que preguntarlo (ni reciba un 404) al abrirse.
const HAY_MUSICA = existsSync("public/musica/aires-de-navidad.mp3");

// base "./": rutas relativas, para que dist/ funcione en cualquier carpeta
// (GitHub Pages, un subdirectorio o dentro de un iframe).
export default defineConfig({
  base: "./",
  define: { __HAY_MUSICA__: JSON.stringify(HAY_MUSICA) },
  server: { port: 3020, host: true },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
