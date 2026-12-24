/**
 * Als App (Vollbild) auf dem Handy bringt Chrome nach dem Neuladen, z. B. nach „App aktualisieren“, zwei Maße
 * durcheinander:
 *
 * 1. Die Seite liegt unter einem schwarzen Streifen neben der Kamera statt über die volle Höhe. Die Angabe
 *    viewport-fit=cover wird erst wieder beachtet, wenn sie sich ändert: also kurz wegnehmen und neu setzen.
 * 2. 100dvh rechnet die Adressleiste (56 px) mit ein, die es in der App gar nicht gibt. Die Seite ist dann höher
 *    als der Bildschirm und die unteren Knöpfe sind abgeschnitten. Dafür setzen wir die Höhe selbst (--apph).
 */

/** Streifen in Pixeln (0 = alles gut). Mehr als 90 ist die Tastatur oder ein geteilter Bildschirm. */
export function lostStrip(screenH: number, innerH: number, screenW: number, innerW: number) {
  const gap = Math.round(innerH >= innerW ? Math.max(screenH, screenW) - innerH : Math.max(screenH, screenW) - innerW);
  return gap > 8 && gap <= 90 ? gap : 0;
}

/**
 * Richtige Höhe der App, oder 0, wenn 100dvh schon stimmt. Kein Fenster ist höher als der Bildschirm: Ist 100dvh
 * es doch, gilt das größte Maß (100svh, 100lvh), das noch passt, sonst der Bildschirm selbst.
 */
export function realHeight(dvh: number, others: number[], screenH: number) {
  if (dvh <= screenH + 2) return 0;
  const fit = others.filter((h) => h > screenH * 0.8 && h <= screenH + 2);
  return Math.floor(fit.length ? Math.max(...fit) : screenH);
}

/** Bildschirmhöhe in der aktuellen Lage (iPhones melden sie immer hochkant) */
const screenHeight = () => (innerHeight >= innerWidth ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width));

/** Nur auf Geräten zum Tippen und ohne „Desktopwebsite“: Sonst passen Seiten- und Bildschirmmaße nicht zusammen. */
const comparable = () => matchMedia('(pointer: coarse)').matches && innerWidth <= (innerHeight >= innerWidth ? Math.min(screen.height, screen.width) : Math.max(screen.height, screen.width)) + 2;

function keepHeight() {
  const probe = (unit: string) => {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:0;top:0;width:0;height:100${unit};visibility:hidden;pointer-events:none`;
    document.documentElement.append(d);
    return d;
  };
  const [dvh, svh, lvh] = ['dvh', 'svh', 'lvh'].map(probe);
  const root = document.documentElement;
  const set = () => {
    const h = comparable() ? realHeight(dvh.offsetHeight, [svh.offsetHeight, lvh.offsetHeight], screenHeight()) : 0;
    if (h) root.style.setProperty('--apph', `${h}px`);
    else root.style.removeProperty('--apph');
  };
  const ro = new ResizeObserver(set);
  for (const d of [dvh, svh, lvh]) ro.observe(d);
  addEventListener('resize', set);
  addEventListener('pageshow', set);
  document.addEventListener('visibilitychange', set);
  set();
}

export function keepFullView() {
  keepHeight();
  const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (!meta || !meta.content.includes('viewport-fit=cover')) return;
  const full = meta.content;
  const plain = full.replace(/,?\s*viewport-fit=cover/, '');
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    if (!matchMedia('(display-mode: fullscreen)').matches || tries >= 4) return;
    // clientHeight statt innerHeight: ohne die Adressleiste aus Punkt 2, die den Streifen sonst verdeckt
    if (!lostStrip(screen.height, document.documentElement.clientHeight, screen.width, innerWidth)) return void (tries = 0);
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
