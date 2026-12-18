import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';

/**
 * Echtzeit-Minispiele (mit Bewegung und Zusammenstößen):
 * Der Host rechnet die Physik (30 Mal pro Sekunde) und schickt kurze
 * Schnappschüsse an alle. Die Handys schicken nur ihre Steuerung.
 * So sehen alle dasselbe, und niemand kann schummeln.
 */

export interface RtInput {
  /** Richtung, jeweils -1..1 (y = nach vorne/oben auf dem Bildschirm) */
  x: number;
  y: number;
  /** Aktionsknopf gedrückt */
  b: boolean;
}

/** Ein Spieler im Schnappschuss: x, z, Blickwinkel, Zustand, Zusatzwert */
export type RtEnt = [number, number, number, number, number];

export interface RtSnap {
  /** Spielzeit in ms */
  t: number;
  p: Record<string, RtEnt>;
  /** Spielabhängige Zusatzwerte (z. B. Größe der Eisscholle) */
  w: number[];
}

export interface RtSim {
  step(dt: number, inputs: Record<string, RtInput>, bots: Set<string>): void;
  snap(): RtSnap;
  done(): boolean;
  scores(): Record<string, number>;
}

export type RtFactory = (teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number) => RtSim;

export const RT_HZ = 30;

export const r2 = (v: number) => Math.round(v * 100) / 100;

export function clampLen(x: number, y: number, max = 1): [number, number] {
  const l = Math.hypot(x, y);
  return l > max ? [(x / l) * max, (y / l) * max] : [x, y];
}

export function cleanInput(a: { x: unknown; y: unknown; b: unknown }): RtInput {
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(-1, Math.min(1, Number(v))) : 0);
  const [x, y] = clampLen(n(a.x), n(a.y));
  return { x, y, b: !!a.b };
}

/** Wie gut ein Bot reagiert */
export const BOT_SKILL: Record<Difficulty, { react: number; noise: number; speed: number }> = {
  easy: { react: 0.45, noise: 0.55, speed: 0.75 },
  medium: { react: 0.22, noise: 0.28, speed: 0.9 },
  hard: { react: 0.08, noise: 0.1, speed: 1 },
};
