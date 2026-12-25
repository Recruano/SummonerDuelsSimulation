import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  // Rutas relativas: el sitio compilado funciona igual en local (npm run preview)
  // que en cualquier subcarpeta (por ejemplo, GitHub Pages más adelante).
  base: './',
  plugins: [preact()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    // Varias pruebas hacen miles de combates (una por skill del catálogo).
    testTimeout: 60_000,
  },
});
