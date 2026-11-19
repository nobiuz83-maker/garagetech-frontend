import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type ConfigEnv } from 'vite'

export function createViteConfiguration({ mode }: ConfigEnv) {
  const environment = loadEnv(mode, process.cwd(), ['VITE_', 'API_PROXY_']);
  const apiProxyTarget = environment.API_PROXY_TARGET;

  return {
    plugins: [react()],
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
