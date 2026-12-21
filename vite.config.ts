import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': new URL('./web/src', import.meta.url).pathname,
    },
  },
  server: { proxy: { '/api': 'http://localhost:3210' } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          groups: [
            {
              name: 'lightweight-charts',
              test: /node_modules[\\/](lightweight-charts|fancy-canvas)[\\/]/,
              includeDependenciesRecursively: false,
            },
            {
              name: 'framer-motion',
              test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
});
