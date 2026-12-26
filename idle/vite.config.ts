import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // relative paths work on GitHub Pages and inside a native app wrapper
  plugins: [react()],
  // don't inherit the main game's Tailwind PostCSS config from the parent folder
  css: { postcss: {} },
});
