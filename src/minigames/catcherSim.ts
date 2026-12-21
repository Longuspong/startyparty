import type { Difficulty } from '../core/types';
import { makeRng } from '../core/rng';
import { botRng } from './crossCourse';

/**
 * Konfetti-Kescher ohne Grafik: Ablauf der fallenden Teile (für alle gleich, Seed) und
 * Bots, die wirklich mitspielen. Sie sehen dieselben Teile, laufen mit begrenztem Tempo
 * hin, reagieren etwas verzögert und übersehen manchmal eine Gewitterwolke.
 * Das Spiel und die Engine rechnen beide hiermit, damit Anzeige und Wertung gleich sind.
 *
 * Koordinaten wie im Spiel: x 0..400, y 0..600 (nach unten), gefangen wird bei y 535..575.
 */
export const CATCH = {
  duration: 20000,
  /** Wer einen Blitz fängt, kann sich so lange nicht bewegen (ms) */
  stun: 1500,
  drops: 58,
  /** Halbe Kescher-Breite (Spielkoordinaten) */
  reach: 50,
  colors: ['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f', '#9b5de5', '#ff8a1f'],
};

export interface CatchDrop {
  at: number;
  x: number;
  v: number;
  bad: boolean;
  color: string;
  spin: number;
}

export function catcherDrops(seed: number): CatchDrop[] {
  const rng = makeRng(seed);
  const out: CatchDrop[] = [];
  for (let i = 0; i < CATCH.drops; i++) {
    const at = (i / CATCH.drops) * (CATCH.duration - 2200) + rng.next() * 250;
    out.push({
      at,
      x: 30 + rng.next() * 340,
      v: 210 + (at / CATCH.duration) * 190 + rng.next() * 60,
      bad: rng.next() < 0.2,
      color: rng.pick(CATCH.colors),
      spin: rng.next() * 360,
    });
  }
  return out;
}

/** Wann (ms Spielzeit) ein Teil die Fanghöhe erreicht (Mitte des Fangbereichs) */
const arrive = (d: CatchDrop) => d.at + ((555 + 30) / d.v) * 1000;

/**
 * Bot-Stärke: Laufgeschwindigkeit (px/ms), Reaktionszeit (ms), wie genau er zielt (px)
 * und wie oft er eine Gewitterwolke bemerkt.
 */
const SKILL: Record<Difficulty, { speed: number; react: number; aim: number; see: number }> = {
  easy: { speed: 0.17, react: 750, aim: 40, see: 0.3 },
  medium: { speed: 0.34, react: 380, aim: 24, see: 0.6 },
  hard: { speed: 0.5, react: 220, aim: 10, see: 0.95 },
};

/** Ein Bot spielt die ganze Runde: Punkte am Ende und wann sich der Stand geändert hat */
export function catcherBot(diff: Difficulty, seed: number, id: string): { score: number; steps: [number, number][] } {
  const drops = catcherDrops(seed);
  const rng = botRng(seed, `catch:${id}`);
  const sk = SKILL[diff];
  const DT = 1000 / 60;
  const done = new Uint8Array(drops.length);
  const ys = drops.map(() => -30);
  /** bemerkt der Bot diese Wolke? (einmal pro Wolke entschieden) */
  const noticed = drops.map((d) => d.bad && rng.next() < sk.see);
  let bx = 200;
  let aim = 200;
  let score = 0;
  let stunUntil = 0;
  let think = 0;
  const steps: [number, number][] = [];
  for (let t = 0; t < CATCH.duration; t += DT) {
    // Nachdenken: nächstes erreichbares Konfetti, bemerkte Wolken meiden
    if (t >= think) {
      think = t + sk.react * (0.7 + rng.next() * 0.6);
      let best: { x: number; ta: number } | null = null;
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        if (done[i] || d.bad || t < d.at + sk.react * 0.5) continue;
        const ta = arrive(d);
        if (ta < t + 60) continue;
        if (Math.abs(d.x - bx) - CATCH.reach * 0.7 > sk.speed * (ta - t)) continue;
        // Gewitterwolke, die gleichzeitig dort ankommt und bemerkt wurde: lieber nicht
        const risky = drops.some((w, j) => noticed[j] && !done[j] && Math.abs(arrive(w) - ta) < 450 && Math.abs(w.x - d.x) < CATCH.reach * 1.3);
        if (risky) continue;
        if (!best || ta < best.ta) best = { x: d.x, ta };
      }
      if (best) aim = best.x + (rng.next() - 0.5) * 2 * sk.aim;
      // bemerkte Wolke direkt über ihm: ausweichen
      for (let j = 0; j < drops.length; j++) {
        const w = drops[j];
        if (!noticed[j] || done[j]) continue;
        const ta = arrive(w);
        if (ta > t && ta - t < 700 && Math.abs(w.x - aim) < CATCH.reach + 10) aim = w.x + (aim >= w.x ? 1 : -1) * (CATCH.reach + 30);
      }
      aim = Math.max(40, Math.min(360, aim));
    }
    if (t >= stunUntil) {
      const step = sk.speed * DT;
      bx += Math.max(-step, Math.min(step, aim - bx));
    }
    // Teile fallen, Fang wie im Spiel
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (done[i] || t < d.at) continue;
      ys[i] += (d.v * DT) / 1000;
      if (ys[i] > 535 && ys[i] < 575 && Math.abs(d.x - bx) < CATCH.reach) {
        done[i] = 1;
        if (d.bad) {
          score = Math.max(0, score - 1);
          stunUntil = t + CATCH.stun;
        } else score++;
        steps.push([Math.round(t), score]);
      } else if (ys[i] > 640) done[i] = 1;
    }
  }
  return { score, steps };
}

/** Stand eines Bots nach ms Spielzeit */
export const catcherAt = (steps: [number, number][], ms: number) => {
  let v = 0;
  for (const [t, s] of steps) {
    if (t > ms) break;
    v = s;
  }
  return v;
};
