import { ICON } from './icons';

/** Raum-Code aus dem Inhalt eines QR-Codes: Einladungslink (?join=ABCD) oder nur die vier Buchstaben */
export function codeFromQr(text: string): string | null {
  const t = text.trim();
  let code = t;
  if (/^https?:/i.test(t)) {
    try {
      code = new URL(t).searchParams.get('join') ?? '';
    } catch {
      return null;
    }
  }
  return /^[a-z]{4}$/i.test(code) ? code.toUpperCase() : null;
}

export const canScan = () => !!navigator.mediaDevices?.getUserMedia;

/** So groß wird das Kamerabild höchstens ausgewertet: reicht für den Code und bleibt schnell */
const MAX = 640;

/**
 * Öffnet die Kamera und sucht nach einer Einladung. Liefert den Raum-Code oder null (abgebrochen).
 * Wirft, wenn die Kamera nicht aufgeht (z. B. keine Erlaubnis).
 */
export async function scanRoom(): Promise<string | null> {
  const ov = document.createElement('div');
  ov.className = 'scanov';
  ov.innerHTML = `<video playsinline muted autoplay></video><div class="scanframe"></div><p>Halte den QR-Code vom Host ins Bild</p><button class="iconbtn" aria-label="Abbrechen">${ICON.exit}</button>`;
  document.body.append(ov);
  const video = ov.querySelector('video')!;
  const msg = ov.querySelector('p')!;
  let stream: MediaStream | undefined;
  let stop = false;
  let onHide = () => {};
  const closed = new Promise<null>((done) => {
    const quit = () => {
      stop = true;
      done(null);
    };
    ov.querySelector('button')!.addEventListener('click', quit);
    // App im Hintergrund: Kamera nicht weiterlaufen lassen
    onHide = () => document.hidden && stream && quit();
    document.addEventListener('visibilitychange', onHide);
  });
  const look = async () => {
    // Der Leser wird erst beim Scannen geladen
    const [{ default: jsQR }, s] = await Promise.all([
      import('jsqr'),
      navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }).then((x) => {
        // Inzwischen abgebrochen: Kamera gleich wieder aus
        if (stop) x.getTracks().forEach((t) => t.stop());
        return (stream = x);
      }),
    ]);
    if (stop) return null;
    video.srcObject = s;
    await video.play().catch(() => {});
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    while (!stop) {
      const [w, h] = [video.videoWidth, video.videoHeight];
      if (w && h) {
        const k = Math.min(1, MAX / Math.max(w, h));
        cv.width = Math.round(w * k);
        cv.height = Math.round(h * k);
        g.drawImage(video, 0, 0, cv.width, cv.height);
        const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
        const code = hit?.data ? codeFromQr(hit.data) : null;
        if (code) return code;
        if (hit?.data) msg.textContent = 'Das ist kein Code von StartyParty';
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    return null;
  };
  try {
    return await Promise.race([look(), closed]);
  } finally {
    stop = true;
    document.removeEventListener('visibilitychange', onHide);
    stream?.getTracks().forEach((t) => t.stop());
    ov.remove();
  }
}
