import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

export const WATCH = { rounds: 3, visible: 1500, maxOver: 3000, gap: 1700, lead: 1200 };

/** Zielzeiten (für alle gleich) */
export const watchTargets = (seed: number) => {
  const rng = makeRng(seed);
  return Array.from({ length: WATCH.rounds }, () => rng.int(6, 12) * 500);
};

/**
 * Ein Bot zählt im Kopf mit: Sein Zeitgefühl hat einen festen Hang (zu früh oder zu spät)
 * und streut je Versuch, mehr bei langen Zielzeiten. Stand = Summe der Abweichungen bisher.
 */
export function stopwatchBot(diff: Difficulty, seed: number, id: string): BotTrace {
  const targets = watchTargets(seed);
  const rng = simRng(seed, `watch:${id}`);
  const bias = rng.gauss(0, bySkill(diff, 0.09, 0.055, 0.03));
  const sd = bySkill(diff, 0.11, 0.07, 0.04);
  const steps: [number, number][] = [];
  let t = 0;
  let total = 0;
  for (let k = 0; k < WATCH.rounds; k++) {
    t += WATCH.lead;
    const tg = targets[k];
    const el = Math.max(300, Math.min(tg + WATCH.maxOver, tg * (1 + bias + rng.gauss(0, sd))));
    t += el;
    total += Math.round(Math.abs(el - tg));
    steps.push([Math.round(t), total]);
    t += WATCH.gap;
  }
  return { score: total, fin: steps[steps.length - 1][0], steps };
}
