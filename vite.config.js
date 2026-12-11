import { defineConfig } from "vite";
import { resolve } from "path";

// Vite config for the portfolio.
// - Root is src/pages. index.html is the whole site; Work.html only
//   redirects old links to the work section.
// - /public is served at "/" (Vite default), so images live at /Images/...
export default defineConfig({
  root: "src/pages",
  publicDir: resolve(__dirname, "public"),
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "src/pages/index.html"),
        work: resolve(__dirname, "src/pages/Work.html"),
      },
    },
  },
  server: {
    open: true,
  },
});
