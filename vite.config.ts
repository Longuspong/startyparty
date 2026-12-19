import { defineConfig } from 'vite';

// Spielversion fürs Log: Commit (auf Vercel) oder lokales Build-Datum
const build = `${(process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7)} ${new Date().toISOString().slice(0, 16)}`;

export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 800 },
  define: { __BUILD__: JSON.stringify(build) },
});
