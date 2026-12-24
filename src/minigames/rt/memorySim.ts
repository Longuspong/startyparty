import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Memory (1 gegen 1): Neun Paare liegen verdeckt. Wer dran ist, deckt zwei Karten auf.
 * Ein Paar gehört dir, und du darfst gleich noch einmal. Sonst ist der andere dran.
 * Neun ist ungerade: Unentschieden gibt es nur, wenn die Zeit ausgeht.
 * Was unter einer verdeckten Karte liegt, steht nie im Schnappschuss.
 */
export const MEM = {
  cols: 3,
  rows: 6,
  pairs: 9,
  /** Bedenkzeit je Karte (s) */
  think: 7,
  /** So lange bleibt ein falsches Paar offen (s) */
  miss: 1.3,
  match: 0.9,
  duration: 170000,
};
/** Zustand: erste Karte wählen, zweite wählen, falsches Paar, richtiges Paar, Schluss */
export const MP = { first: 0, second: 1, miss: 2, match: 3, end: 4 } as const;
/** Vorn in w: Zustand, wer dran ist, Züge bisher, Restzeit, die beiden offenen Karten */
export const MW = { phase: 0, turn: 1, seq: 2, left: 3, a: 4, b: 5, head: 6 } as const;
/** Karte im Schnappschuss: -1 = verdeckt, 0–8 = offen, ab 20 = gehört Spieler 0, ab 40 = gehört Spieler 1 */
export const cardOf = (v: number) => ({ face: v < 0 ? -1 : v % 20, owner: v >= 40 ? 1 : v >= 20 ? 0 : -1 });

/** Karte und Zugnummer in einem Paket, damit ein alter Tipp nie für den nächsten Zug zählt */
export const memInput = (card: number, seq: number): RtInput => ({ x: (card + 1) / 25, y: (seq % 50) / 100, b: true });

export function memorySim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.map((t) => t[0]);
  const N = MEM.pairs * 2;
  const deck = Array.from({ length: N }, (_, i) => i >> 1);
  for (let i = N - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const owner = Array<number>(N).fill(-1);
  const pairs = [0, 0];
  let t = 0;
  let pt = 0;
  let turn = rng.int(0, 1);
  let seq = 0;
  let phase: number = MP.first;
  let a = -1;
  let b = -1;
  /** Was ein Bot sich gemerkt hat: Karte -> Motiv */
  const mind = ids.map(() => new Map<number, number>());
  let botAt = 1.2;

  const go = (p: number) => {
    phase = p;
    pt = 0;
    botAt = 0.55 + rng.next() * 0.7;
  };
  const open = (c: number) => {
    seq++;
    ids.forEach((id, i) => {
      if (rng.chance(bySkill(diffs[id] ?? 'medium', 0.42, 0.66, 0.9))) mind[i].set(c, deck[c]);
    });
    if (phase === MP.first) {
      a = c;
      return go(MP.second);
    }
    b = c;
    if (deck[a] === deck[b]) {
      owner[a] = owner[b] = turn;
      pairs[turn]++;
      go(MP.match);
    } else go(MP.miss);
  };
  const free = () => deck.map((_, i) => i).filter((i) => owner[i] < 0 && i !== a);
  const botCard = () => {
    const know = mind[turn];
    const all = free();
    if (phase === MP.second) {
      const hit = all.find((i) => know.get(i) === deck[a]);
      if (hit !== undefined) return hit;
    } else for (const i of all) if (know.has(i) && all.some((j) => j !== i && know.get(j) === know.get(i))) return i;
    const fresh = all.filter((i) => !know.has(i));
    return rng.pick(fresh.length ? fresh : all);
  };

  return {
    step(dt, inputs, bots) {
      if (phase === MP.end) return;
      t += dt * 1000;
      pt += dt;
      if (phase === MP.first || phase === MP.second) {
        const id = ids[turn];
        if (bots.has(id)) {
          if (pt >= botAt) open(botCard());
          return;
        }
        const inp = inputs[id];
        const c = Math.round((inp?.x ?? 0) * 25) - 1;
        if (inp?.b && Math.round(inp.y * 100) === seq % 50 && c >= 0 && c < N && owner[c] < 0 && c !== a) return open(c);
        // Zu lange überlegt: Der andere ist dran
        if (pt >= MEM.think) {
          seq++;
          a = b = -1;
          turn = 1 - turn;
          go(MP.first);
        }
        return;
      }
      if (pt < (phase === MP.match ? MEM.match : MEM.miss)) return;
      const done = pairs[0] + pairs[1] === MEM.pairs;
      if (phase === MP.miss) turn = 1 - turn;
      // Nach jedem Fehlversuch vergisst ein Bot auch mal etwas
      ids.forEach((id, i) => {
        for (const k of [...mind[i].keys()]) if (rng.chance(bySkill(diffs[id] ?? 'medium', 0.12, 0.05, 0.015))) mind[i].delete(k);
      });
      a = b = -1;
      go(done ? MP.end : MP.first);
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [pairs[i], 0, 0, i === turn ? 1 : 0, 0]));
      const cards = deck.map((f, i) => (owner[i] >= 0 ? 20 + owner[i] * 20 + f : i === a || i === b ? f : -1));
      const left = phase <= MP.second ? Math.max(0, Math.round((MEM.think - pt) * 10) / 10) : 0;
      return { t: Math.round(t), p, w: [phase, turn, seq, left, a, b, ...cards] };
    },
    done: () => t >= duration || phase === MP.end,
    scores: () => Object.fromEntries(ids.map((id, i) => [id, pairs[i]])),
  };
}
