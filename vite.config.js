import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative URLs: works at a domain root and under /hydor-launch/ on GitHub Pages
  server: { host: true, port: 5173 }, // host: true so you can open it on your iPhone over Wi-Fi
  preview: { host: true, port: 4173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
