import { defineConfig, mergeConfig } from "vitest/config";
import { createViteConfiguration } from "./vite.config.ts";

export default defineConfig((environment) => mergeConfig(createViteConfiguration(environment), {
  test: {
    // Keep storage tests independent of the developer's selected data source.
    env: { VITE_CLIENT_DATA_SOURCE: "local" },
  },
}));
