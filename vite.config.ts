import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from any folder (GitHub Pages subpath, wallet in-app browsers, file hosts)
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { globals: true, environment: 'node' },
} as any);
