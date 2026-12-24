// Schriften selbst gehostet (nicht von Google geladen)
import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import './css/style.css';
import './css/ui.css';
import './css/board.css';
import './css/show.css';
import './css/mg.css';
import { boot } from './ui/app';
import { keepFullView } from './ui/viewport';

keepFullView();

// Doppeltipp-Zoom und Kontextmenü im Spiel verhindern
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => {
  if ((e.target as Element).closest('.mgstage, .panel, .board')) e.preventDefault();
});

// Fehler sichtbar machen (hilft beim Testen auf älteren Handys: einfach abfotografieren)
let shown = 0;
function showError(msg: string) {
  if (shown++ > 2) return;
  const d = document.createElement('div');
  d.className = 'errbox';
  d.textContent = `Fehler: ${msg.slice(0, 220)} (antippen zum Schließen)`;
  d.addEventListener('click', () => d.remove());
  document.body.append(d);
}
addEventListener('error', (e) => showError(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => showError(String((e.reason as Error)?.message ?? e.reason)));

// Grafik abgestürzt (z. B. zu wenig Grafikspeicher): Hinweis mit Neu-laden-Knopf
addEventListener('sp-gl-lost', () => {
  if (document.querySelector('.glbox')) return;
  const d = document.createElement('div');
  d.className = 'errbox glbox';
  d.innerHTML = 'Die 3D-Grafik ist abgestürzt. <button class="btn white">Neu laden</button>';
  d.querySelector('button')!.addEventListener('click', () => location.reload());
  document.body.append(d);
});

boot();
