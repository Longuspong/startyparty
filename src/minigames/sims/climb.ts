import type { Difficulty } from '../../core/types';
import { bySkill, simRng, type BotTrace } from '../botTrace';

export const CLIMB = { height: 40, duration: 30000 };
const SLIDE_MAX = 7;

/** Ergebnis wie im Spiel: oben = 1000 + Restzeit/100, sonst Höhe */
export const climbScore = (h: number, fin: number | null) =>
  fin !== null && fin <= CLIMB.duration ? 1000 + Math.round((CLIMB.duration - fin) / 100) : Math.round(Math.min(h, CLIMB.height - 0.1) * 10) / 10;

/**
 * Ein Bot klettert Hand über Hand: Zug für Zug ein Stück Seil nach unten ziehen, dann umgreifen.
 * Manchmal lässt er zu früh los und rutscht ab, bis er wieder greift (wie im Spiel).
 */
export function climbBot(diff: Difficulty, seed: number, id: string): BotTrace {
  const rng = simRng(seed, `climb:${id}`);
  const len = bySkill(diff, 1.35, 1.5, 1.6);
  const pullMs = bySkill(diff, 450, 380, 345);
  const hand = bySkill(diff, 230, 150, 110);
  const slip = bySkill(diff, 0.07, 0.04, 0.015);
  const regrab = bySkill(diff, 420, 300, 220);
  const H = CLIMB.height;
  const DT = 1000 / 60;
  const steps: [number, number][] = [];
  let h = 0;
  let t = 0;
  let lastStep = -1000;
  const log = () => {
    if (t - lastStep < 50) return;
    lastStep = t;
    steps.push([Math.round(t), Math.round(h * 100) / 100]);
  };
  while (t < CLIMB.duration) {
    // ein Zug
    const L = Math.max(0.6, len + rng.gauss(0, 0.2));
    const D = Math.max(150, pullMs * (0.85 + rng.next() * 0.3));
    for (let u = 0; u < D && t < CLIMB.duration; u += DT) {
      h = Math.min(H, h + (L * DT) / D);
      t += DT;
      log();
      if (h >= H) {
        steps.push([Math.round(t), H]);
        return { score: climbScore(H, Math.round(t)), fin: Math.round(t), steps };
      }
    }
    // umgreifen: der andere Daumen setzt an; zu früh losgelassen = abrutschen
    if (rng.next() < slip) {
      let slide = 0;
      const until = t + regrab * (0.7 + rng.next() * 0.6);
      while (t < until && t < CLIMB.duration) {
        slide = Math.min(SLIDE_MAX, slide + (DT / 1000) * 9);
        h = Math.max(0, h - (slide * DT) / 1000);
        t += DT;
        log();
      }
    } else t += hand * (0.8 + rng.next() * 0.4);
  }
  return { score: climbScore(h, null), fin: CLIMB.duration, steps };
}
