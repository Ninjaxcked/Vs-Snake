import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Objetivo: publicar 404.html como copia de index.html.
 * Entradas: ninguna.
 * Salidas: plugin de Vite.
 * Restricciones: solo en "npm run build". GitHub Pages responde 404.html en las rutas que no son
 *                archivos (como /juego/ABC123), así que al recargarlas se abre la aplicación.
 */
function githubPagesFallback() {
  let outDir;
  return {
    name: 'github-pages-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'));
    }
  };
}

export default defineConfig({
  // Carpeta donde se publica el sitio: '/Vs-Snake/' en GitHub Pages (ver .github/workflows/deploy-pages.yml).
  base: process.env.BASE_PATH || '/',
  plugins: [react(), githubPagesFallback()],
  server: {
    port: 5173,
    host: true
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    // Las pruebas de integración juegan partidas reales; en GitHub Actions tardan más.
    testTimeout: 20000
  }
});
