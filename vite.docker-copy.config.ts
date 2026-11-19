import { defineConfig, mergeConfig } from "vite";
import { createViteConfiguration } from "./vite.config.ts";

const gatewayTarget = "http://172.29.60.20:8080";

// Keep Docker addresses on the development server; browser requests stay same-origin.
export default defineConfig((environment) => mergeConfig(createViteConfiguration(environment), {
  server: {
    host: "127.0.0.1",
    port: 5175,
    strictPort: true,
    proxy: Object.fromEntries(
      ["/api", "/login", "/logout", "/sanctum"].map((path) => [path, {
        target: gatewayTarget,
        changeOrigin: false,
      }]),
    ),
  },
}));
