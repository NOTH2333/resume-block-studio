import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base:
    process.env.ELECTRON_BUILD === '1'
      ? './'
      : process.env.GITHUB_ACTIONS
        ? '/resume-block-studio/'
        : '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    open: false,
  },
});
