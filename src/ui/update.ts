/**
 * App aktualisieren, ohne Browserdaten zu löschen: Die installierte PWA (oder ein lange offener Tab)
 * zeigt sonst weiter die alte Version. Neu laden mit frischer Adresse umgeht den Zwischenspeicher;
 * Skripte und Styles haben Hash-Namen, die neue Seite lädt also auch die neuen Dateien.
 */

/** Gibt es auf dem Server eine neuere Version als die laufende? (version.json entsteht beim Build) */
export async function newerBuild(): Promise<string | null> {
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const { build } = (await r.json()) as { build?: string };
    return build && build !== __BUILD__ ? build : null;
  } catch {
    return null;
  }
}

/** Kurzname der laufenden Version (Commit) */
export const buildName = () => __BUILD__.split(' ')[0];

/** join: Raumcode, in den ein Mitspieler nach dem Neuladen automatisch zurückkehrt */
export async function hardReload(join?: string) {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
    for (const r of regs) await r.unregister();
  } catch {
    /* kein Service Worker */
  }
  try {
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch {
    /* kein Cache-Speicher */
  }
  const q = new URLSearchParams(location.search);
  q.set('v', Date.now().toString(36));
  if (join) q.set('join', join);
  location.replace(`${location.pathname}?${q}`);
}

/** Nach dem Neuladen den Zusatz wieder aus der Adresse nehmen */
export function cleanReloadParam() {
  const q = new URLSearchParams(location.search);
  if (!q.has('v')) return;
  q.delete('v');
  const rest = q.toString();
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
}

/** Knopf fürs Menü: zeigt die Version und, sobald bekannt, ob es eine neuere gibt */
export function updateButton(cls = 'btn white') {
  return `<button class="${cls} updbtn" data-update>App aktualisieren<small>Version ${buildName()}</small></button>`;
}

/** Sucht nach einer neueren Version und markiert die Knöpfe (falls es eine gibt) */
export async function markUpdates(root: ParentNode = document) {
  const b = await newerBuild();
  if (!b) return;
  root.querySelectorAll<HTMLElement>('[data-update]').forEach((el) => {
    el.classList.add('fresh');
    el.innerHTML = `Neue Version da: aktualisieren<small>${buildName()} → ${b.split(' ')[0]}</small>`;
  });
}
