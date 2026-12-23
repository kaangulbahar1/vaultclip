import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The page the computer serves to phones (electron/phone.ts). Its Content-Security-Policy is a header there.
export default defineConfig({
  root: 'phone',
  plugins: [react()],
  base: './',
  build: {
    outDir: path.resolve(__dirname, 'dist', 'phone'),
    emptyOutDir: true,
    target: ['es2022', 'safari16', 'chrome100'],
    rollupOptions: { input: path.resolve(__dirname, 'phone', 'phone.html') }
  }
});
