import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import type { CharId } from '../core/types';
import { esc, vibrate } from '../ui/dom';
import { textSprite } from '../three/world';
import type { MgCtx } from './types';
import type { RtInput } from './rt/types';

/** Bausteine für die Team-Spiele: große Tasten unten, Namensschilder, Steuerung an den Host */

export interface PadBtn {
  label: string;
  /** Zeichen über der Beschriftung */
  icon?: string;
  /** Farbe: Standard ist Pink */
  look?: 'pink' | 'white' | 'sun' | 'blue' | 'green';
  keys?: string[];
}

/** Eine oder zwei große Tasten am unteren Rand. on(i, down) kommt beim Drücken und beim Loslassen. */
export function pad(root: HTMLElement, btns: PadBtn[], on: (i: number, down: boolean) => void) {
  const box = document.createElement('div');
  box.className = `pillowpad ${btns.length === 1 ? 'one' : ''}`;
  box.style.zIndex = '5';
  box.innerHTML = btns.map((b, i) => `<button data-i="${i}" class="${b.look ?? ''}" ${!b.look || b.look === 'pink' ? 'data-up' : ''}>${b.icon ? `<b>${b.icon}</b>` : ''}<span>${esc(b.label)}</span><small hidden></small></button>`).join('');
  root.append(box);
  const els = [...box.querySelectorAll<HTMLButtonElement>('button')];
  /** Taste -> Finger, der sie hält (-1 = Tastatur) */
  const held = new Map<number, number>();
  const press = (i: number, by: number) => {
    if (held.has(i)) return;
    held.set(i, by);
    els[i].classList.add('on');
    vibrate(12);
    on(i, true);
  };
  const free = (i: number) => {
    if (!held.delete(i)) return;
    els[i].classList.remove('on');
    on(i, false);
  };
  const down = (e: PointerEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-i]');
    if (!b) return;
    e.preventDefault();
    press(Number(b.dataset.i), e.pointerId);
  };
  const up = (e: PointerEvent) => {
    for (const [i, p] of held) if (p === e.pointerId) free(i);
  };
  const key = (e: KeyboardEvent) => {
    const i = btns.findIndex((b) => b.keys?.includes(e.key.toLowerCase()));
    if (i < 0) return;
    e.preventDefault();
    if (e.type === 'keyup') free(i);
    else if (!e.repeat) press(i, -1);
  };
  const noGesture = (e: Event) => e.preventDefault();
  box.addEventListener('pointerdown', down);
  box.addEventListener('touchstart', noGesture, { passive: false });
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  addEventListener('keydown', key);
  addEventListener('keyup', key);
  return {
    /** Taste ausgrauen (gedrückt werden kann sie trotzdem) */
    off: (i: number, v: boolean) => els[i].classList.toggle('off', v),
    /** Beschriftung ändern */
    label: (i: number, t: string) => {
      const s = els[i].querySelector('span:not(.lights)')!;
      if (s.textContent !== t) s.textContent = t;
    },
    /** Zusatzklasse an- oder ausschalten */
    mark: (i: number, cls: string, v: boolean) => els[i].classList.toggle(cls, v),
    /** Drei Lämpchen im Knopf (siehe LIGHTS): So viele leuchten */
    lights: (i: number, n: number) => els[i].querySelectorAll('.lights i').forEach((l, k) => l.classList.toggle('lit', k < n)),
    /** Kleine Zeile unter der Beschriftung */
    note: (i: number, t: string) => {
      const s = els[i].querySelector('small')!;
      if (s.textContent !== t) {
        s.textContent = t;
        s.hidden = !t;
      }
    },
    destroy() {
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      box.remove();
    },
  };
}

/** Zeichen für einen Knopf mit drei Lämpchen, die einen Moment ankündigen */
export const LIGHTS = '<span class="lights"><i></i><i></i><i></i></span>';

/** Eingabe an den Host: bei Änderung sofort, sonst alle 100 ms (falls etwas verloren geht) */
export function sender(ctx: MgCtx, make: () => RtInput | null) {
  const send = () => {
    const i = make();
    if (i) ctx.rt.input(i);
  };
  const iv = setInterval(send, 100);
  return { send, stop: () => clearInterval(iv) };
}

export const colorOf = (ctx: MgCtx, id: string) => CHAR_BY_ID[ctx.players[id]?.char as CharId]?.color ?? '#9b5de5';

/** Namensschild, das eigene ist gelb und größer */
export function nameTag(ctx: MgCtx, id: string, k = 0.42, text?: string) {
  const me = id === ctx.me;
  return textSprite(text ?? (me ? 'DU' : ctx.players[id].name), { bg: me ? '#ffd166' : '#ffffff', size: 48, scale: me ? k * 1.2 : k });
}

/** Flacher Ring auf dem Boden */
export function ring(r: number, color: string, w = 0.12, opacity = 1) {
  const k = new THREE.Mesh(new THREE.RingGeometry(r, r + w, 40), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false }));
  k.rotation.x = -Math.PI / 2;
  return k;
}

/** Weicher Lichtfleck */
export function glow(color: string, s: number, opacity = 0.8) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const q = c.getContext('2d')!;
  const g = q.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.3, color);
  g.addColorStop(1, `${color}00`);
  q.fillStyle = g;
  q.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const k = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  k.scale.setScalar(s);
  return k;
}

/** Anzeige oben: Zeit, eine Zeile Text und zu Beginn, was man selbst ist */
export function hudTop(hud: HTMLElement, sec: number, msg = '', bar = false) {
  hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-goal></span><span class="hudpill" data-time>${sec}</span></div>${bar ? '<div class="molebar"><i></i></div>' : ''}<div class="hudmsg" ${msg ? '' : 'hidden'}>${msg}</div>`;
  const $ = (q: string) => hud.querySelector<HTMLElement>(q)!;
  const goal = $('[data-goal]');
  const time = $('[data-time]');
  const box = $('.hudmsg');
  const fill = hud.querySelector<HTMLElement>('.molebar i');
  let to = setTimeout(() => (box.hidden = true), 6500);
  const put = (e: HTMLElement, t: string) => e.textContent !== t && (e.textContent = t);
  return {
    goal: (t: string) => put(goal, t),
    /** Restzeit eines Zuges statt der Spielzeit (null = nichts anzeigen) */
    left: (n: number | null) => put(time, n === null ? '' : String(Math.ceil(n))),
    time: (ms: number) => put(time, String(Math.max(0, Math.min(sec, Math.ceil(sec - ms / 1000))))),
    bar: (k: number) => fill && (fill.style.width = `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%`),
    say(t: string, ms = 1600) {
      clearTimeout(to);
      box.textContent = t;
      box.hidden = !t;
      to = setTimeout(() => (box.hidden = true), ms);
    },
  };
}

/** Stand der beiden Teams aus der eigenen Sicht („Ihr 5 · Sie 3“), beim Zuschauen nach Farbe */
export function versus(ctx: MgCtx, v: (string | number)[]) {
  const mine = ctx.teams.findIndex((t) => t.includes(ctx.me));
  return mine < 0 ? `Gelb ${v[0]} · Blau ${v[1]}` : `Ihr ${v[mine]} · Sie ${v[1 - mine]}`;
}
