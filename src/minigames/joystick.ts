import type { RtInput } from './rt/types';

/**
 * Virtueller Joystick (linke Bildschirmhälfte, erscheint dort, wo der Daumen aufsetzt)
 * und ein großer Aktionsknopf rechts. Ohne Beschriftung gibt es keinen Knopf, dann gehört die ganze Fläche dem Daumen.
 * Am Computer: WASD/Pfeiltasten und Leertaste.
 * follow: Nur die Richtung zählt. Der Kreis wandert dem Daumen hinterher (Umlenken geht so ohne langen Rückweg),
 * die ganze untere Fläche ist zum Lenken da, und jede Bewegung geht sofort raus.
 */
export function joystick(root: HTMLElement, label: string, send: (i: RtInput) => void, o: { follow?: boolean } = {}) {
  const wrap = document.createElement('div');
  wrap.className = `joy${label ? '' : ' solo'}${o.follow ? ' wide' : ''}`;
  wrap.innerHTML = `<div class="joyzone"><div class="joybase" hidden><div class="joyknob"></div></div><span class="joyhint">Hier ziehen</span></div><button class="joybtn"><span>${label}</span><i></i></button>`;
  root.append(wrap);
  const zone = wrap.querySelector<HTMLElement>('.joyzone')!;
  const base = wrap.querySelector<HTMLElement>('.joybase')!;
  const knob = wrap.querySelector<HTMLElement>('.joyknob')!;
  const hint = wrap.querySelector<HTMLElement>('.joyhint')!;
  const btn = wrap.querySelector<HTMLButtonElement>('.joybtn')!;
  const cdFill = btn.querySelector('i')!;
  const st: RtInput = { x: 0, y: 0, b: false };
  let pid: number | null = null;
  let ox = 0;
  let oy = 0;
  const R = o.follow ? 40 : 55;
  const keys = new Set<string>();

  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pid = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect();
    ox = e.clientX;
    oy = e.clientY;
    base.hidden = false;
    hint.hidden = true;
    base.style.left = `${e.clientX - r.left}px`;
    base.style.top = `${e.clientY - r.top}px`;
    knob.style.transform = '';
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    let dx = e.clientX - ox;
    let dy = e.clientY - oy;
    const l = Math.hypot(dx, dy);
    if (l > R && o.follow) {
      ox += dx - (dx / l) * R;
      oy += dy - (dy / l) * R;
      const r = zone.getBoundingClientRect();
      base.style.left = `${ox - r.left}px`;
      base.style.top = `${oy - r.top}px`;
    }
    if (l > R) {
      dx = (dx / l) * R;
      dy = (dy / l) * R;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    st.x = dx / R;
    st.y = -dy / R;
    if (o.follow && performance.now() - lastAt > 25) flush();
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    base.hidden = true;
    st.x = st.y = 0;
  };
  zone.addEventListener('pointerup', up);
  zone.addEventListener('pointercancel', up);
  // Touch-Standardaktionen (Doppeltipp-Zoom, Textauswahl, Klick-Nachbau, Fokus) ganz abschalten:
  // schnelles Mehrfachtippen löste sonst Browser-Gesten aus, die das Bild kurz einfrieren
  const noGesture = (e: Event) => e.preventDefault();
  btn.addEventListener('touchstart', noGesture, { passive: false });
  btn.addEventListener('touchend', noGesture, { passive: false });
  zone.addEventListener('touchstart', noGesture, { passive: false });
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (st.b) return;
    st.b = true;
    btn.classList.add('on');
    flush();
  });
  const btnUp = () => {
    st.b = false;
    btn.classList.remove('on');
  };
  btn.addEventListener('pointerup', btnUp);
  btn.addEventListener('pointercancel', btnUp);
  btn.addEventListener('pointerleave', btnUp);

  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) return;
    e.preventDefault();
    if (e.type === 'keydown') keys.add(k);
    else keys.delete(k);
    if (k === ' ') {
      st.b = keys.has(' ');
      btn.classList.toggle('on', st.b);
    } else if (pid === null) {
      const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      const y = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const l = Math.hypot(x, y) || 1;
      st.x = x / l;
      st.y = y / l;
    }
    flush();
  };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);

  // An den Host: bei Änderung sofort, sonst regelmäßig (falls etwas verloren geht)
  let lastSent = '';
  let lastAt = 0;
  function flush() {
    const msg = { x: Math.round(st.x * 100) / 100, y: Math.round(st.y * 100) / 100, b: st.b };
    const key = JSON.stringify(msg);
    const now = performance.now();
    if (key !== lastSent || now - lastAt > 300) {
      lastSent = key;
      lastAt = now;
      send(msg);
    }
  }
  const iv = setInterval(flush, 50);
  let lastCharge = -1;

  return {
    /** Was der Daumen gerade sagt (schon bevor der Host es weiß) */
    now: st as Readonly<RtInput>,
    /** Ladezustand des Knopfs (0..1) */
    charge(v: number) {
      // Nur bei sichtbarer Änderung neu zeichnen (sonst malt das Handy den Knopf in jedem Bild neu)
      const q = Math.round(Math.max(0, Math.min(1, v)) * 20) / 20;
      if (q === lastCharge) return;
      lastCharge = q;
      cdFill.style.transform = `scaleY(${q})`;
      btn.classList.toggle('ready', q >= 1);
    },
    hide() {
      wrap.hidden = true;
    },
    destroy() {
      clearInterval(iv);
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      send({ x: 0, y: 0, b: false });
      wrap.remove();
    },
  };
}
