import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

export const REACT = { rounds: 3, miss: 1500, early: 1000, pause: 1400, lead: 700 };
/** Zu früh getippt (wird als Strafe gezählt) */
export const EARLY_MARK = -1;
export const reactCost = (v: number) => (v === EARLY_MARK ? REACT.early : v);

/** Fester Ablauf für alle: wann es rot wird, wann grün, wann der Durchgang endet */
export function reactSchedule(seed: number) {
  const rng = makeRng(seed);
  const delays = Array.from({ length: REACT.rounds }, () => 1500 + rng.next() * 2600);
  const sched: { w: number; g: number; end: number }[] = [];
  let at = REACT.lead;
  for (const d of delays) {
    sched.push({ w: at, g: at + d, end: at + d + REACT.miss });
    at += d + REACT.miss + REACT.pause;
  }
  return sched;
}

/**
 * Ein Bot spielt die drei Durchgänge: Er wartet auf Grün und reagiert mit seiner Reaktionszeit.
 * Je länger das Warten dauert, desto eher zuckt er zu früh.
 * extra: Ergebnis je Durchgang (ms, EARLY_MARK) und wann er zu früh getippt hat (ms nach Rot).
 */
export function reactionBot(diff: Difficulty, seed: number, id: string): BotTrace<{ r: number[]; e: number[] }> {
  const sched = reactSchedule(seed);
  const rng = simRng(seed, `react:${id}`);
  const mu = bySkill(diff, 560, 460, 370);
  const sd = bySkill(diff, 110, 75, 50);
  const jumpy = bySkill(diff, 0.16, 0.09, 0.04);
  const r: number[] = [];
  const e: number[] = [];
  const steps: [number, number][] = [];
  let sum = 0;
  let fin = 0;
  for (const x of sched) {
    const wait = x.g - x.w;
    // Nervosität: Chance pro Durchgang wächst mit der Wartezeit
    if (rng.next() < jumpy * (wait / 2800)) {
      const at = 400 + rng.next() * (wait - 450);
      r.push(EARLY_MARK);
      e.push(Math.round(at));
      sum += REACT.early;
      fin = x.w + at;
    } else {
      const ms = Math.round(Math.max(170, Math.min(REACT.miss, mu + rng.gauss(0, sd))));
      r.push(ms);
      e.push(0);
      sum += ms;
      fin = ms >= REACT.miss ? x.end : x.g + ms;
    }
    steps.push([Math.round(fin), sum]);
  }
  return { score: sum, fin: Math.round(fin), steps, extra: { r, e } };
}
