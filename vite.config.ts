import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: './',
  // Production builds ship code only. The large art libraries are installed at
  // runtime under public/ (as resource packs) and served next to dist/.
  publicDir: command === 'serve' ? 'public' : false,
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
  preview: { host: '127.0.0.1', port: 4178, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
}));
