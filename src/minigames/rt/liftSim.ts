import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Kullerlift (2 gegen 2): Jedes Team zieht eine Stange nach oben, jeder an einem Ende.
 * Obendrauf rollt eine Kugel. Knopf halten = deine Seite steigt, loslassen = sie sinkt langsam.
 * Fällt die Kugel in ein Loch, geht es unten wieder los. Wer sie zuerst in den Zielstern rollt, gewinnt.
 */
export const LIFT = {
  /** Halbe Breite der Stange, Kugel, Löcher, Ziel */
  w: 2.3,
  ball: 0.26,
  hole: 0.33,
  goalR: 0.46,
  goalY: 9.3,
  start: 0.7,
  top: 10,
  rise: 0.95,
  sink: 0.55,
  /** Größter Höhenunterschied der beiden Enden */
  tilt: 1.15,
  g: 7.5,
  roll: 0.55,
  /** Kugel fällt, Stange fährt nach unten */
  reset: 1.1,
  reveal: 0.6,
  duration: 60000,
};

export const liftInput = (hold: boolean): RtInput => ({ x: 0, y: 0, b: hold });

/** Löcher und Ziel (für beide Teams gleich, hängt vom Seed ab) */
export function liftBoard(rng: Rng) {
  const holes: [number, number][] = [];
  let k = rng.int(0, 1);
  for (let y = 1.95; y < LIFT.goalY - 0.75; y += 0.86, k++) {
    const row = k % 2 ? [-1.75, 0, 1.75] : [-0.9, 0.9];
    // Mal fehlt eins: Lücken, durch die man schneller kommt
    const skip = rng.int(0, row.length + 1);
    row.forEach((x, i) => i !== skip && holes.push([x + (rng.next() - 0.5) * 0.55, y + (rng.next() - 0.5) * 0.24]));
  }
  return { holes, goalX: (rng.next() - 0.5) * 1.6 };
}

interface Lift {
  ids: string[];
  y: [number, number];
  x: number;
  v: number;
  best: number;
  falls: number;
  reset: number;
  /** Wo die Kugel verschwunden ist */
  hole: number;
  fin: number;
  hold: [boolean, boolean];
  think: [number, number];
}

export function liftSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const { holes, goalX } = liftBoard(rng);
  const ls: Lift[] = teams.map((ids) => ({ ids, y: [LIFT.start, LIFT.start], x: 0, v: 0, best: 0, falls: 0, reset: 0, hole: -1, fin: 0, hold: [false, false], think: [rng.next() * 0.2, rng.next() * 0.2] }));
  let t = 0;
  let end = -1;
  const yAt = (l: Lift, x: number) => (l.y[0] + l.y[1]) / 2 + ((l.y[1] - l.y[0]) / (2 * LIFT.w)) * x;
  const prog = (l: Lift) => Math.max(0, Math.min(1, (yAt(l, l.x) - LIFT.start) / (LIFT.goalY - LIFT.start)));

  /** Wohin soll die Kugel? Die Stelle mit dem meisten Platz zu den Löchern gleich darüber */
  function plan(l: Lift) {
    const y = yAt(l, l.x);
    if (y > LIFT.goalY - 1.25) return goalX;
    let best = l.x;
    let bs = -1e9;
    for (let x = -LIFT.w + 0.35; x <= LIFT.w - 0.35; x += 0.15) {
      let free = 1.1;
      for (const [hx, hy] of holes) if (hy > y - 0.15 && hy < y + 1.15) free = Math.min(free, Math.abs(hx - x) + Math.max(0, hy - y - 0.5) * 0.4);
      const s = Math.min(free, 0.75) * 3 - Math.abs(x - l.x) * 0.55;
      if (s > bs) {
        bs = s;
        best = x;
      }
    }
    return best;
  }

  function bot(l: Lift, side: 0 | 1, id: string, dt: number) {
    const D = diffs[id] ?? 'medium';
    l.think[side] -= dt;
    if (l.think[side] > 0) return;
    l.think[side] = bySkill(D, 0.17, 0.12, 0.08) * (0.7 + rng.next() * 0.6);
    const y = yAt(l, l.x);
    const to = plan(l);
    const want = Math.max(-0.75, Math.min(0.75, (to - l.x) * 0.55 - l.v * 0.85)) + rng.gauss(0, bySkill(D, 0.17, 0.11, 0.05));
    // Rechts höher rollt nach links: positiver Wunsch = linke Seite höher
    const dir = side === 0 ? 1 : -1;
    const mate = l.y[1 - side];
    // Erst ausrichten, dann weiter hoch
    let block = 9;
    for (const [hx, hy] of holes) if (hy > y - 0.1 && Math.abs(hx - l.x) < 0.55) block = Math.min(block, hy - y);
    const climb = y > LIFT.goalY - 0.05 ? -0.3 : block > 0.55 ? 0.3 : block > 0.38 ? 0 : -0.25;
    l.hold[side] = l.y[side] < mate + dir * want + climb;
  }

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      if (end >= 0) {
        end -= dt;
        return;
      }
      for (const l of ls) {
        if (l.fin) continue;
        if (l.reset > 0) {
          l.reset -= dt;
          for (const s of [0, 1] as const) l.y[s] = Math.max(LIFT.start, l.y[s] - 9 * dt);
          if (l.reset <= 0) {
            l.y = [LIFT.start, LIFT.start];
            l.x = (rng.next() - 0.5) * 0.4;
            l.v = 0;
          }
          continue;
        }
        for (const s of [0, 1] as const) {
          const id = l.ids[s] ?? l.ids[0];
          if (bots.has(id)) bot(l, s, id, dt);
          else l.hold[s] = !!inputs[id]?.b;
        }
        for (const s of [0, 1] as const) {
          const o = l.y[1 - s];
          const y = l.y[s] + (l.hold[s] ? LIFT.rise : -LIFT.sink) * dt;
          l.y[s] = Math.max(LIFT.start, Math.min(LIFT.top, o + LIFT.tilt, Math.max(o - LIFT.tilt, y)));
        }
        const slope = (l.y[1] - l.y[0]) / (2 * LIFT.w);
        l.v += (-LIFT.g * Math.sin(Math.atan(slope)) - LIFT.roll * l.v) * dt;
        l.x += l.v * dt;
        if (Math.abs(l.x) > LIFT.w - 0.2) {
          l.x = Math.sign(l.x) * (LIFT.w - 0.2);
          l.v *= -0.25;
        }
        const y = yAt(l, l.x);
        l.best = Math.max(l.best, prog(l));
        if (Math.hypot(l.x - goalX, y - LIFT.goalY) < LIFT.goalR) {
          l.fin = t;
          l.best = 1;
          continue;
        }
        const i = holes.findIndex(([hx, hy]) => Math.hypot(l.x - hx, y - hy) < LIFT.hole);
        if (i >= 0) {
          l.hole = i;
          l.falls++;
          l.reset = LIFT.reset;
        }
      }
      if (ls.some((l) => l.fin) || t >= duration) end = LIFT.reveal;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ls.forEach((l) => l.ids.forEach((id, s) => (p[id] = [r2(l.x), r2(l.y[s]), 0, l.hold[s as 0 | 1] ? 1 : 0, Math.round(prog(l) * 100)])));
      // je Team: Ende links, Ende rechts, Kugel, Zustand (0 rollt, 1 im Loch, 2 im Ziel), Loch, beste Höhe, Abstürze
      return { t: Math.round(t), p, w: ls.flatMap((l) => [r2(l.y[0]), r2(l.y[1]), r2(l.x), l.fin ? 2 : l.reset > 0 ? 1 : 0, l.hole, Math.round(l.best * 100), l.falls]) };
    },
    done: () => end >= 0 && end <= 0.001,
    /** Im Ziel: 1000 + übrige Zehntelsekunden, sonst die beste Höhe in Prozent */
    scores() {
      const out: Record<string, number> = {};
      for (const l of ls) for (const id of l.ids) out[id] = l.fin ? 1000 + Math.round((duration - l.fin) / 100) : Math.min(99, Math.round(l.best * 100));
      return out;
    },
  };
}
