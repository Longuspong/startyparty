/**
 * Als App (Vollbild) auf dem Handy: Nach dem Neuladen, z. B. nach „App aktualisieren“, zeigt Chrome die Seite
 * manchmal unter einem schwarzen Streifen neben der Kamera statt über die volle Höhe. Die Angabe
 * viewport-fit=cover wird dann erst wieder beachtet, wenn sie sich ändert: also kurz wegnehmen und neu setzen.
 */

/** Streifen in Pixeln (0 = alles gut). Mehr als 90 ist die Tastatur oder ein geteilter Bildschirm. */
export function lostStrip(screenH: number, innerH: number, screenW: number, innerW: number) {
  const gap = Math.round(innerH >= innerW ? Math.max(screenH, screenW) - innerH : Math.max(screenH, screenW) - innerW);
  return gap > 8 && gap <= 90 ? gap : 0;
}

export function keepFullView() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (!meta || !meta.content.includes('viewport-fit=cover')) return;
  const full = meta.content;
  const plain = full.replace(/,?\s*viewport-fit=cover/, '');
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    if (!matchMedia('(display-mode: fullscreen)').matches || tries >= 4) return;
    if (!lostStrip(screen.height, innerHeight, screen.width, innerWidth)) return void (tries = 0);
    tries++;
    meta.content = plain;
    setTimeout(() => {
      meta.content = full;
      later(700);
    }, 80);
  };
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(check, ms);
  };
  later(400);
  addEventListener('resize', () => later(400));
  addEventListener('pageshow', () => later(400));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    tries = 0;
    later(400);
  });
}
