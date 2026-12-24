import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Hütchenspieler (1 gegen 1): Unter einem von drei gleichen Hüten liegt ein Stern. Einer vertauscht die Hüte
 * selbst (Hut um Hut antippen: jeder Tipp tauscht), der andere verfolgt den Stern mit den Augen und zeigt darauf.
 * Dann wird getauscht. Die Hüte werden in jeder Runde schneller und ziehen auch beim Mischen an. Bei Gleichstand gibt es höchstens zwei Zusatzrunden.
 * Wo der Stern liegt, steht nur beim Zeigen und Aufdecken im Schnappschuss.
 */
export const CUPS = {
  hats: 3,
  rounds: 3,
  extra: 2,
  show: 1.7,
  mix: 6.5,
  pick: 6,
  reveal: 2.1,
  /** So lange dauert ein Tausch, je Runde (s) */
  swap: [0.33, 0.26, 0.21, 0.18, 0.16],
  /** Beim Mischen wird es schneller: Dauer am Anfang und am Ende (mal swap) */
  ramp: [1.25, 0.8],
  /** So viele Tipps merkt sich das Spiel im Voraus */
  queue: 3,
  /** Trödelt der Mischer so lange (s), vertauscht das Spiel selbst zwei Hüte */
  idle: 0.7,
  duration: 165000,
};
export const CP = { show: 0, mix: 1, pick: 2, reveal: 3, end: 4 } as const;
/** w: Zustand, Durchgang, wer mischt, Restzeit, Tausch (Platz a, b, Beginn ms, Dauer ms), Zahl der Tausche, Stern-Platz, gezeigter Platz, Reihenfolge der Hüte */
export const CW = { phase: 0, half: 1, mixer: 2, left: 3, a: 4, b: 5, from: 6, dur: 7, count: 8, star: 9, pick: 10, order: 11 } as const;
export const PAIRS: [number, number][] = [[0, 1], [1, 2], [0, 2]];
export const pairOf = (a: number, b: number) => PAIRS.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Mischen: welche zwei Plätze, fortlaufende Nummer */
export const mixInput = (pair: number, req: number): RtInput => ({ x: (pair + 1) / 10, y: (req % 50) / 100, b: true });
/** Zeigen: Platz und Durchgang */
export const pickInput = (slot: number, half: number): RtInput => ({ x: (slot + 1) / 10, y: (half % 50) / 100, b: false });

export function cupsSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.map((x) => x[0]);
  const first = rng.int(0, 1);
  const found = [0, 0];
  /** Letzte angenommene Anfrage je Spieler */
  const seen = [-1, -1];
  let order = [0, 1, 2];
  let star = 0;
  let half = 0;
  let phase: number = CP.show;
  let t = 0;
  let pt = 0;
  let swap: { pair: number; at: number; dur: number } | null = null;
  let queue: number[] = [];
  let count = 0;
  let quiet = 0;
  let last = -1;
  let pick = -1;
  /** Hut, dem ein zeigender Bot gerade folgt */
  let eye = 0;
  let botAt = 0;
  const mixer = () => (first + half) % 2;
  const round = () => half >> 1;
  const go = (p: number) => {
    phase = p;
    pt = 0;
  };
  const begin = () => {
    star = rng.int(0, 2);
    eye = star;
    swap = null;
    queue = [];
    pick = -1;
    quiet = 0;
    count = 0;
    go(CP.show);
  };
  begin();
  const diff = (i: number) => diffs[ids[i]] ?? 'medium';
  const slotOf = (hat: number) => order.indexOf(hat);

  return {
    step(dt, inputs, bots) {
      if (phase === CP.end) return;
      t += dt * 1000;
      pt += dt;
      const m = mixer();
      const g = 1 - m;
      if (phase === CP.show && pt >= CUPS.show) go(CP.mix);
      else if (phase === CP.mix) {
        const D = CUPS.swap[Math.min(round(), CUPS.swap.length - 1)] * (CUPS.ramp[0] + (CUPS.ramp[1] - CUPS.ramp[0]) * Math.min(1, pt / CUPS.mix));
        if (bots.has(ids[m])) {
          if (!swap && !queue.length && pt >= botAt) {
            let q = rng.int(0, 2);
            if (q === last && rng.chance(0.7)) q = (q + 1 + rng.int(0, 1)) % 3;
            queue.push(q);
            botAt = pt + D + bySkill(diff(m), 0.28, 0.12, 0.03) * (0.5 + rng.next());
          }
        } else {
          const inp = inputs[ids[m]];
          const req = Math.round((inp?.y ?? 0) * 100);
          const q = Math.round((inp?.x ?? 0) * 10) - 1;
          if (inp?.b && req !== seen[m] && q >= 0 && q < 3 && queue.length < CUPS.queue) {
            seen[m] = req;
            queue.push(q);
          }
          quiet = swap || queue.length ? 0 : quiet + dt;
          if (quiet > CUPS.idle) queue.push(rng.int(0, 2));
        }
        if (swap && t >= swap.at + swap.dur) {
          const [a, b] = PAIRS[swap.pair];
          [order[a], order[b]] = [order[b], order[a]];
          // Ein Bot verliert den Hut beim Kreuzen auch mal aus den Augen, bei schnellen Hüten öfter
          const two = [order[a], order[b]];
          if (two.includes(eye) && rng.chance(bySkill(diff(g), 0.08, 0.045, 0.018) * (0.33 / D) ** 1.3)) eye = rng.pick(two);
          last = swap.pair;
          swap = null;
        }
        if (!swap && queue.length && pt < CUPS.mix) {
          swap = { pair: queue.shift()!, at: t, dur: D * 1000 };
          count++;
        }
        if (!swap && pt >= CUPS.mix) {
          queue = [];
          botAt = 0.5 + rng.next() * 0.9;
          go(CP.pick);
        }
      } else if (phase === CP.pick) {
        if (bots.has(ids[g])) {
          if (pt >= botAt) pick = slotOf(eye);
        } else {
          const inp = inputs[ids[g]];
          const s = Math.round((inp?.x ?? 0) * 10) - 1;
          if (inp && !inp.b && s >= 0 && s < 3 && Math.round(inp.y * 100) === half % 50) pick = s;
        }
        if (pick >= 0 || pt >= CUPS.pick) {
          if (pick >= 0 && order[pick] === star) found[g]++;
          go(CP.reveal);
        }
      } else if (phase === CP.reveal && pt >= CUPS.reveal) {
        half++;
        const even = half % 2 === 0;
        const r = half >> 1;
        const left = CUPS.rounds - r;
        // Schluss nach drei Runden, sobald jemand vorn liegt, oder früher, wenn es nicht mehr aufzuholen ist
        const gap = Math.abs(found[0] - found[1]);
        const over = even && (r >= CUPS.rounds ? gap > 0 || r >= CUPS.rounds + CUPS.extra : gap > left);
        if (over) return go(CP.end);
        botAt = 0.2;
        order = [0, 1, 2];
        begin();
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [found[i], 0, 0, i === mixer() ? 1 : 0, 0]));
      const [a, b] = swap ? PAIRS[swap.pair] : [-1, -1];
      const left = phase === CP.mix ? CUPS.mix - pt : phase === CP.pick ? CUPS.pick - pt : 0;
      const known = phase === CP.show || phase === CP.reveal || phase === CP.end;
      return {
        t: Math.round(t),
        p,
        w: [phase, half, mixer(), Math.max(0, Math.round(left * 10) / 10), a, b, Math.round(swap?.at ?? 0), Math.round(swap?.dur ?? 0), count, known ? slotOf(star) : -1, phase >= CP.reveal ? pick : -1, ...order],
      };
    },
    done: () => t >= duration || phase === CP.end,
    scores: () => Object.fromEntries(ids.map((id, i) => [id, found[i]])),
  };
}
