import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type ConfigEnv, type UserConfig } from 'vite'

export function createViteConfiguration({ mode }: ConfigEnv): UserConfig {
  const environmentDirectory = mode === 'local-test'
    ? resolve(process.cwd(), 'config/local-test')
    : process.cwd();
  const environment = loadEnv(mode, environmentDirectory, ['VITE_', 'API_PROXY_']);
  const apiProxyTarget = environment.API_PROXY_TARGET;

  return {
    envDir: environmentDirectory,
    plugins: [react()],
    test: {
      exclude: ['tests/e2e/local-test/**', '**/node_modules/**', '**/dist/**'],
    },
    server: {
      proxy: apiProxyTarget ? Object.fromEntries(
        ['/api', '/login', '/logout', '/sanctum'].map((path) => [path, {
          target: apiProxyTarget,
          changeOrigin: false,
        }]),
      ) : undefined,
    },
  };
}

export default defineConfig(createViteConfiguration);
