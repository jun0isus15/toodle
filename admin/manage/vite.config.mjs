import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: path.join(import.meta.dirname, 'ui'),
  publicDir: false,
  build: { outDir: path.join(import.meta.dirname, '../build/manage'), emptyOutDir: true },
});
