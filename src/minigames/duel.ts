import * as THREE from 'three';
import type { Stage3D } from './stage3d';
import type { MgCtx } from './types';

/** Bausteine für die Duelle: Antippen mit Vorschau, wer auf welcher Seite steht */

interface PickOpts {
  /** Ziele in der Welt; null = gerade nicht wählbar */
  points: () => (readonly [number, number, number] | null)[];
  /** Wie weit daneben noch zählt (Anteil der kürzeren Bildschirmseite) */
  reach: number;
  on: () => boolean;
  /** Ziel unter dem Finger, -1 = keins */
  hover: (i: number) => void;
  pick: (i: number) => void;
}

/**
 * Ziele antippen: Finger auflegen markiert das nächste Ziel, erst das Loslassen wählt es.
 * Wer danebengetippt hat, schiebt einfach weiter oder zieht den Finger weg.
 */
export function picker(ctx: MgCtx, st: Stage3D, o: PickOpts) {
  let pid: number | null = null;
  let cur = -1;
  const v = new THREE.Vector3();
  const near = (e: PointerEvent) => {
    const r = st.canvas.getBoundingClientRect();
    let best = -1;
    let bd = Math.min(r.width, r.height) * o.reach;
    o.points().forEach((p, i) => {
      if (!p) return;
      v.set(p[0], p[1], p[2]).project(st.camera);
      const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - v.y) / 2) * r.height - e.clientY);
      if (d < bd) [bd, best] = [d, i];
    });
    return best;
  };
  const show = (i: number) => {
    if (i !== cur) o.hover((cur = i));
  };
  const down = (e: PointerEvent) => {
    if (!o.on() || pid !== null || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    pid = e.pointerId;
    show(near(e));
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId === pid) show(o.on() ? near(e) : -1);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    const i = e.type === 'pointerup' && o.on() ? near(e) : -1;
    show(-1);
    if (i >= 0) o.pick(i);
  };
  const prev = ctx.root.style.touchAction;
  ctx.root.style.touchAction = 'none';
  ctx.root.addEventListener('pointerdown', down);
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  return {
    destroy() {
      ctx.root.style.touchAction = prev;
      ctx.root.removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    },
  };
}

/** Die beiden Spieler und mein Platz (-1 = ich schaue zu) */
export const duelists = (ctx: MgCtx) => {
  const ids = ctx.teams.map((t) => t[0]);
  return { ids, mine: ids.indexOf(ctx.me) };
};
export const nameOf = (ctx: MgCtx, id: string) => ctx.players[id]?.name ?? '?';
/** Farben der beiden Spieler */
export const SIDE = ['#ff9550', '#3a9bff'];
