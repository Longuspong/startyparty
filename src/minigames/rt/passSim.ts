import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Rüber damit!: Jeder hat ein Feld mit sechs Plätzen und sammelt genau eine Form.
 * Eigene Form nach unten = Punkt, alles andere nach links/rechts zum Nachbarn (die Spieler sitzen im Kreis).
 * Gegen „alle auf einen“: Nur die beiden Nachbarn können werfen, und an einem vollen Feld prallt alles ab.
 */
export const PASS = {
  goal: 10,
  slots: 6,
  cols: 3,
  /** Abstand zwischen zwei neuen Teilen (s) */
  every: 1.25,
  /** So lange liegt ein Teil höchstens; so kann sich das Spiel nie festfahren */
  life: 14,
  /** Weitergeschobene Teile liegen beim Nachbarn mindestens noch so lange */
  minLife: 5,
  /** Ein geleerter Platz bleibt kurz frei, damit ein später Wisch nicht das nächste Teil trifft */
  rest: 0.4,
  end: 1,
  duration: 60000,
};

/** Richtung: 0 = links, 1 = rechts, 2 = einsammeln */
export type PassDir = 0 | 1 | 2;

/** Eine Aktion mit laufender Nummer (1..15): Das Handy wiederholt sie, bis der Host sie bestätigt */
export const passInput = (slot: number, dir: PassDir, seq: number): RtInput => ({ x: (slot * 3 + dir + 1) / 32, y: seq / 32, b: true });

export interface PassCell {
  shape: number;
  /** 0 = neu gekommen, 1 = vom linken Nachbarn, 2 = vom rechten */
  from: number;
  life: number;
}
/** Ein Platz im Schnappschuss ist eine einzige Zahl (0 = leer) */
export const passCell = (v: number): PassCell | null => (v ? { shape: (v % 10) - 1, from: Math.floor(v / 10) % 10, life: Math.floor(v / 100) / 10 } : null);
const pack = (c: PassCell | null) => (c ? Math.max(0, Math.round(c.life * 10)) * 100 + c.from * 10 + c.shape + 1 : 0);

/** Nachbar im Kreis: links = vorheriger, rechts = nächster */
export const passNeighbor = (i: number, dir: 0 | 1, n: number) => (i + (dir ? 1 : n - 1)) % n;

/** Tempo und wie oft ein Bot aufpasst, dem Nachbarn nicht dessen Form zu schenken */
const BOT: Record<Difficulty, { every: number; care: number }> = {
  easy: { every: 1.7, care: 0.5 },
  medium: { every: 1.15, care: 0.8 },
  hard: { every: 0.8, care: 0.97 },
};

export function passSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const n = ids.length;
  const ps = ids.map((id) => ({
    id,
    cells: Array<PassCell | null>(PASS.slots).fill(null),
    free: Array<number>(PASS.slots).fill(0),
    bag: [] as number[],
    next: 0.3,
    count: 0,
    seq: 0,
    think: 1 + rng.next(),
  }));
  let t = 0;
  let over = -1;

  const freeSlot = (i: number) => {
    const l = ps[i].cells.flatMap((c, k) => (!c && ps[i].free[k] <= 0 ? [k] : []));
    return l.length ? rng.pick(l) : -1;
  };
  /** Beutel statt reinem Zufall: Alle bekommen gleich oft die eigene Form */
  const draw = (i: number) => {
    const p = ps[i];
    if (!p.bag.length) {
      const others = ids.map((_, k) => k).filter((k) => k !== i);
      p.bag = rng.shuffle([i, i, i, ...Array.from({ length: 6 }, (_, k) => others[k % others.length])]);
    }
    return p.bag.pop()!;
  };

  const act = (i: number, slot: number, dir: PassDir) => {
    const p = ps[i];
    const c = p.cells[slot];
    if (!c) return;
    if (dir === 2) {
      if (c.shape !== i) return;
      p.count++;
    } else {
      const to = passNeighbor(i, dir, n);
      const s = freeSlot(to);
      // Feld voll: prallt ab, das Teil bleibt beim Absender
      if (s < 0) return;
      ps[to].cells[s] = { shape: c.shape, from: dir === 1 ? 1 : 2, life: Math.max(PASS.minLife, c.life) };
    }
    p.cells[slot] = null;
    p.free[slot] = PASS.rest;
  };

  const bot = (i: number) => {
    const p = ps[i];
    const b = BOT[diffs[p.id] ?? 'medium'];
    p.think = b.every * (0.6 + rng.next() * 0.8);
    const own = p.cells.findIndex((c) => c?.shape === i);
    if (own >= 0) return act(i, own, 2);
    const l = p.cells.flatMap((c, k) => (c ? [k] : []));
    if (!l.length) return;
    const slot = rng.pick(l);
    const shape = p.cells[slot]!.shape;
    const open = ([0, 1] as const).filter((d) => freeSlot(passNeighbor(i, d, n)) >= 0);
    const safe = open.filter((d) => passNeighbor(i, d, n) !== shape);
    if (safe.length) act(i, slot, rng.chance(b.care) ? rng.pick(safe) : rng.pick(open));
    else if (open.length && !rng.chance(b.care)) act(i, slot, open[0]);
  };

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      if (over >= 0) {
        over += dt;
        return;
      }
      ps.forEach((p, i) => {
        p.cells.forEach((c, k) => {
          p.free[k] = Math.max(0, p.free[k] - dt);
          if (c && (c.life -= dt) <= 0) {
            p.cells[k] = null;
            p.free[k] = PASS.rest;
          }
        });
        p.next -= dt;
        if (p.next <= 0) {
          const s = freeSlot(i);
          if (s >= 0) {
            p.cells[s] = { shape: draw(i), from: 0, life: PASS.life };
            p.next = PASS.every;
          } else p.next = 0;
        }
      });
      // Reihenfolge wechselt, damit bei gleichzeitigen Aktionen niemand immer zuerst drankommt
      const first = Math.floor(t / 33) % n;
      for (let k = 0; k < n; k++) {
        const i = (first + k) % n;
        const p = ps[i];
        if (bots.has(p.id)) {
          p.think -= dt;
          if (p.think <= 0) bot(i);
          continue;
        }
        const inp = inputs[p.id];
        const seq = inp?.b ? Math.round(inp.y * 32) : 0;
        if (!inp || seq < 1 || seq > 15 || seq === p.seq) continue;
        p.seq = seq;
        const code = Math.round(inp.x * 32) - 1;
        if (code >= 0 && code < PASS.slots * 3) act(i, Math.floor(code / 3), (code % 3) as PassDir);
      }
      if (ps.some((p) => p.count >= PASS.goal)) over = 0;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const q of ps) p[q.id] = [q.count, q.seq, q.cells.every(Boolean) ? 1 : 0, 0, 0];
      return { t: Math.round(t), p, w: ps.flatMap((q) => q.cells.map(pack)) };
    },
    done: () => t >= duration || over >= PASS.end,
    scores: () => Object.fromEntries(ps.map((p) => [p.id, p.count])),
  };
}
