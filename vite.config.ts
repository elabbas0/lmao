import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** `vite build --mode practice` produces one self-contained HTML file with offline practice only. */
export default defineConfig(({ mode }) => ({
  root: 'client', base: './',
  plugins: mode === 'practice' ? [viteSingleFile({ removeViteModuleLoader: true })] : [],
  build: {
    outDir: mode === 'practice' ? '../dist/practice' : '../dist/client',
    emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900,
  },
  server: { proxy: { '/api': 'http://localhost:3000', '/ws': { target: 'ws://localhost:3000', ws: true } } },
}));
