import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDir = path.resolve(dirname, "../Backend/shared");
const backendUrl = process.env.BACKEND_URL ?? "http://localhost:5000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Element and permission definitions shared with the backend.
      "@shared": sharedDir,
    },
  },
  server: {
    port: 5173,
    // Serve the API through the dev server so the auth cookie is same-origin.
    proxy: {
      "/api": { target: backendUrl },
      "/socket.io": { target: backendUrl, ws: true },
    },
    fs: {
      allow: [dirname, sharedDir],
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.js"],
  },
});
