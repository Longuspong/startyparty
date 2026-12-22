import type { Difficulty } from '../../core/types';
import { bySkill, simRng, type BotTrace } from '../botTrace';

export const SIMON = { duration: 45000 };

/** Ablauf einer Runde der Länge level (gleich wie im Spiel): Vorführen, dann nachtippen */
export const simonShowMs = (level: number) => 500 + level * Math.max(260, 560 - level * 25);

/**
 * Ein Bot spielt Kristall-Echo: Er schaut sich die Reihe an und tippt sie nach.
 * Je länger die Reihe über seine Merkfähigkeit hinausgeht, desto eher vertut er sich.
 */
export function simonBot(diff: Difficulty, seed: number, id: string): BotTrace {
  const rng = simRng(seed, `simon:${id}`);
  const span = bySkill(diff, 4.6, 7, 9.2) + rng.gauss(0, 0.8);
  const tap = bySkill(diff, 640, 470, 360);
  const steps: [number, number][] = [];
  let t = 0;
  let best = 0;
  for (let level = 1; ; level++) {
    t += simonShowMs(level);
    // Fehlerwahrscheinlichkeit für diese Länge
    const pFail = 0.02 + 0.96 / (1 + Math.exp(-(level - span) / 0.7));
    const failAt = rng.next() < pFail ? rng.int(0, level - 1) : -1;
    for (let k = 0; k < level; k++) {
      t += tap * (0.7 + rng.next() * 0.6) + (k === 0 ? 250 : 0);
      if (t >= SIMON.duration) return { score: best, fin: SIMON.duration, steps };
      if (k === failAt) return { score: best, fin: Math.round(t), steps };
    }
    best = level;
    steps.push([Math.round(t), best]);
    t += 700;
  }
}
