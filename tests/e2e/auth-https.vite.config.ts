import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        application: resolve(process.cwd(), 'index.html'),
        authValidation: resolve(process.cwd(), 'tests/e2e/fixtures/auth-validation.html'),
      },
    },
  },
});
