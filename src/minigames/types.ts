import type { Player } from '../core/types';
import type { RtInput, RtSnap } from './rt/types';

export interface MgCtx {
  root: HTMLElement;
  seed: number;
  me: string;
  teams: string[][];
  players: Record<string, Player>;
  /** Endergebnis melden (nur einmal) */
  finish(score: number): void;
  /** Zwischenstand für Live-Spiele */
  sendLive(v: number): void;
  /** Letzte Live-Stände aller Spieler vom Host */
  live(): Record<string, number>;
  /** Echtzeit-Spiele: Schnappschüsse vom Host und eigene Steuerung */
  rt: {
    snaps(): { at: number; s: RtSnap }[];
    input(i: RtInput): void;
    /** Wie weit die Darstellung hinter dem neuesten Schnappschuss liegt (ms) */
    delay: number;
  };
}

export interface MgRun {
  /** Aufräumen (Timer, Listener) */
  stop(): void;
  /** Aktueller Punktestand, falls die Zeit abläuft */
  score(): number;
}

export type MgStart = (ctx: MgCtx) => MgRun;

export function makeStage(root: HTMLElement, w = 400, h = 600) {
  root.innerHTML = `<svg class="mg-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet"></svg>`;
  return root.firstElementChild as SVGSVGElement;
}

/** Kleiner Helfer für eine Animationsschleife mit Zeitdelta */
export function loop(fn: (dt: number, t: number) => void) {
  let raf = 0;
  let last = performance.now();
  const t0 = last;
  const f = (now: number) => {
    const dt = Math.min(50, now - last);
    last = now;
    fn(dt, now - t0);
    raf = requestAnimationFrame(f);
  };
  raf = requestAnimationFrame(f);
  return () => cancelAnimationFrame(raf);
}

/** Low-Poly-Edelstein als SVG-Polygon-Gruppe (Mittelpunkt 0,0) */
export function gem(color: string, dark: string, light: string, r = 60) {
  const p = (pts: number[][]) => pts.map(([x, y]) => `${(x * r).toFixed(1)},${(y * r).toFixed(1)}`).join(' ');
  return `
    <polygon fill="${dark}" points="${p([[-1, -0.2], [-0.55, -0.75], [0.55, -0.75], [1, -0.2], [0, 1]])}"/>
    <polygon fill="${color}" points="${p([[-1, -0.2], [-0.55, -0.75], [0, -0.2], [0, 1]])}"/>
    <polygon fill="${light}" points="${p([[-0.55, -0.75], [0.55, -0.75], [0, -0.2]])}"/>
    <polygon fill="${color}" opacity=".8" points="${p([[0.55, -0.75], [1, -0.2], [0, -0.2]])}"/>`;
}
