import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Tauri expects a fixed port and no screen clearing so Rust errors stay visible.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  // The whole app runs in a simulated window; test/setup.ts stands in for the Tauri bridge.
  // Stylesheets are left out of the tests, except where one asks for the text (`?raw`).
  test: { environment: "jsdom", css: { include: [/\.css\?raw$/] }, setupFiles: ["test/setup.ts"], include: ["src/**/*.test.ts", "test/**/*.test.{ts,tsx}"] },
});
