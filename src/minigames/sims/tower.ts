import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

export const TOWER = { duration: 30000 };

/** Gleiche Abläufe für alle: Startrichtung und Tempo-Schwankung je Block */
export function towerSetup(seed: number) {
  const rng = makeRng(seed);
  const startDir = rng.chance(0.5) ? 1 : -1;
  const speedJitter = Array.from({ length: 60 }, () => 0.9 + rng.next() * 0.25);
  return { startDir, speedJitter };
}
export const towerSpeed = (level: number, jitter: number[]) => (0.17 + level * 0.012) * jitter[level % jitter.length];

/**
 * Ein Bot stapelt wirklich: Der Block pendelt wie im Spiel, der Bot tippt, wenn er ihn über dem Turm
 * sieht, mit einem Zeitfehler je nach Stufe. Was übersteht, wird abgeschnitten; daneben = vorbei.
 */
export function towerBot(diff: Difficulty, seed: number, id: string): BotTrace {
  const { startDir, speedJitter } = towerSetup(seed);
  const rng = simRng(seed, `tower:${id}`);
  const errMs = bySkill(diff, 160, 100, 60);
  const late = bySkill(diff, 40, 20, 8);
  /** erst nach so vielen Vorbeiflügen tippen (vorsichtige Bots warten, bis sie den Takt haben) */
  const DT = 1000 / 60;
  let below = { x: 100, w: 200 };
  let level = 0;
  let cur = { x: startDir > 0 ? 0 : 200, w: 200, dir: startDir };
  let tapAt = -1;
  const steps: [number, number][] = [];
  for (let t = 0; t < TOWER.duration; t += DT) {
    const speed = towerSpeed(level, speedJitter);
    // Vorausschauen: kommt der Block gleich über dem Turm an, Tipp-Zeitpunkt festlegen
    if (tapAt < 0) {
      const dist = (below.x - cur.x) * cur.dir;
      if (dist > 0 && dist / speed < 700) tapAt = t + dist / speed + late + rng.gauss(0, errMs);
    }
    if (tapAt >= 0 && t >= tapAt) {
      tapAt = -1;
      const l = Math.max(cur.x, below.x);
      const r = Math.min(cur.x + cur.w, below.x + below.w);
      if (r - l <= 2) return { score: level, fin: Math.round(t), steps };
      const snap = Math.abs(cur.x - below.x) < 5;
      below = snap ? below : { x: l, w: r - l };
      level++;
      steps.push([Math.round(t), level]);
      const dir = level % 2 ? -startDir : startDir;
      cur = { x: dir > 0 ? -below.w : 400, w: below.w, dir };
      continue;
    }
    cur.x += cur.dir * speed * DT;
    if (cur.x > 400 - cur.w + 40) cur.dir = -1;
    if (cur.x < -40) cur.dir = 1;
  }
  return { score: level, fin: TOWER.duration, steps };
}
