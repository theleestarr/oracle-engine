import { defineConfig } from "vite";
import { resolve } from "path";

const ORACLE_API = process.env.VITE_ORACLE_API ?? "http://127.0.0.1:8088";

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/oracle": ORACLE_API,
      "/metrics": ORACLE_API,
      "/health": ORACLE_API,
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        spikes: resolve(__dirname, "spikes.html"),
      },
    },
  },
});
