import { defineConfig } from 'vite';

// Spielversion fürs Log: Commit (auf Vercel) oder lokales Build-Datum
const build = `${(process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7)} ${new Date().toISOString().slice(0, 16)}`;

export default defineConfig({
  base: './',
  // Auf der Hauptadresse liegt das Spiel aus Godot (public/, entsteht mit godot/werkzeug/webexport.sh). Die alte Web-Version bleibt unter /alt/
  build: { target: 'es2020', chunkSizeWarningLimit: 800, rollupOptions: { input: 'alt/index.html' } },
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [
    {
      // Zum Vergleichen in der App (Knopf „App aktualisieren“): welche Version liegt gerade auf dem Server?
      name: 'version-json',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'alt/version.json', source: JSON.stringify({ build }) });
      },
    },
  ],
});
