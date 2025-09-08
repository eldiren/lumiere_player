import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [svelte()],
  base: "./",
  build: {
    outDir: "build"
  },
  server: {
    port: 3000
  },
  resolve: {
    mainFields: ["browser"],
    alias: {
      $lib: path.resolve("./src/lib")
    }
  }
});
