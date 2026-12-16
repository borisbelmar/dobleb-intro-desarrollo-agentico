// @ts-check
import { defineConfig, fontProviders } from 'astro/config';

export default defineConfig({
  site: 'https://ia-fundamentals.dobleb.cl',
  // Fuentes descargadas en build y servidas desde /_astro/fonts/, igual que dobleb.cl.
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Inter',
      cssVariable: '--font-inter',
      weights: [300, 400, 500, 600],
      styles: ['normal'],
    },
    {
      provider: fontProviders.google(),
      name: 'JetBrains Mono',
      cssVariable: '--font-jetbrains-mono',
      weights: [400, 500],
      styles: ['normal'],
      fallbacks: ['monospace'],
    },
  ],
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  // En dev el quiz corre aparte (`pnpm dev:quiz`, puerto 8787); en producción el mismo server/index.ts sirve todo.
  vite: { server: { proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } } },
});
