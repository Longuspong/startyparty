import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Buddel-Duell (1 gegen 1): Auf einem Strand aus Feldern liegt ein Schatz. Beide graben abwechselnd,
 * und jedes Loch zeigt, wie viele Schritte es bis zum Schatz sind (seitlich plus längs, nie schräg).
 * Die Zahlen sieht auch der andere. Wer zuerst zwei Schätze hat, gewinnt.
 */
export const DIG = {
  cols: 5,
  rows: 7,
  need: 2,
  /** Bedenkzeit je Zug (s), danach gräbt der Zufall */
  think: 8,
  /** Pause, in der man die Zahl liest */
  look: 0.8,
  found: 2.6,
  duration: 170000,
};
export const DP = { pick: 0, look: 1, found: 2, end: 3 } as const;
/** w: Zustand, wer dran ist, Zugnummer, Restzeit, letztes Feld, wer dort grub, Schatzfeld (nur wenn gefunden), Runde, dann die Felder */
export const DGW = { phase: 0, turn: 1, seq: 2, left: 3, last: 4, who: 5, chest: 6, round: 7, head: 8 } as const;
export const cellXY = (c: number): [number, number] => [c % DIG.cols, Math.floor(c / DIG.cols)];
export const stepsTo = (a: number, b: number) => {
  const [ax, ay] = cellXY(a);
  const [bx, by] = cellXY(b);
  return Math.abs(ax - bx) + Math.abs(ay - by);
};
export const digInput = (cell: number, seq: number): RtInput => ({ x: (cell + 1) / 50, y: (seq % 50) / 100, b: true });

/** Felder, die zu allen bisherigen Zahlen passen */
export const candidates = (dug: Map<number, number>) => {
  const out: number[] = [];
  for (let c = 0; c < DIG.cols * DIG.rows; c++) if (!dug.has(c) && [...dug].every(([d, n]) => stepsTo(c, d) === n)) out.push(c);
  return out;
};

export function digSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.map((x) => x[0]);
  const N = DIG.cols * DIG.rows;
  const wins = [0, 0];
  let dug = new Map<number, number>();
  let by = new Map<number, number>();
  let chest = rng.int(0, N - 1);
  let turn = rng.int(0, 1);
  let seq = 0;
  let round = 0;
  let t = 0;
  let pt = 0;
  let phase: number = DP.pick;
  let last = -1;
  let who = -1;
  let botAt = 1.5;

  const go = (p: number) => {
    phase = p;
    pt = 0;
  };
  const free = () => Array.from({ length: N }, (_, i) => i).filter((i) => !dug.has(i));
  const botCell = () => {
    const d = diffs[ids[turn]] ?? 'medium';
    const all = free();
    const fit = candidates(dug);
    // Schwache Bots graben manchmal einfach irgendwo in der Nähe der letzten Zahl
    if (rng.chance(bySkill(d, 0.45, 0.14, 0))) return rng.pick(fit.length && rng.chance(0.4) ? fit : all);
    if (d !== 'hard' || fit.length > 20) return rng.pick(fit.length ? fit : all);
    // Starke Bots wägen ab: selbst treffen, aber dem anderen möglichst wenig verraten
    let best = -1;
    let bv = -Infinity;
    for (const c of all) {
      const groups = new Set(fit.filter((f) => f !== c).map((f) => stepsTo(f, c))).size;
      const v = (fit.includes(c) ? 1 : 0) - 0.9 * groups + rng.next() * 0.01;
      if (v > bv) [bv, best] = [v, c];
    }
    return best;
  };
  const dig = (c: number) => {
    seq++;
    last = c;
    who = turn;
    const n = stepsTo(c, chest);
    dug.set(c, n);
    by.set(c, turn);
    if (n === 0) wins[turn]++;
    go(n === 0 ? DP.found : DP.look);
  };

  return {
    step(dt, inputs, bots) {
      if (phase === DP.end) return;
      t += dt * 1000;
      pt += dt;
      if (phase === DP.pick) {
        const id = ids[turn];
        if (bots.has(id)) {
          if (pt >= botAt) dig(botCell());
          return;
        }
        const inp = inputs[id];
        const c = Math.round((inp?.x ?? 0) * 50) - 1;
        if (inp?.b && Math.round(inp.y * 100) === seq % 50 && c >= 0 && c < N && !dug.has(c)) return dig(c);
        if (pt >= DIG.think) dig(rng.pick(free()));
      } else if (phase === DP.look && pt >= DIG.look) {
        turn = 1 - turn;
        botAt = 0.8 + rng.next() * 1.1;
        go(DP.pick);
      } else if (phase === DP.found && pt >= DIG.found) {
        if (wins[who] >= DIG.need) return go(DP.end);
        // Neuer Schatz, neuer Strand. Wer eben leer ausging, fängt an
        turn = 1 - who;
        dug = new Map();
        by = new Map();
        chest = rng.int(0, N - 1);
        round++;
        last = who = -1;
        botAt = 1.4;
        go(DP.pick);
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [wins[i], 0, 0, i === turn ? 1 : 0, 0]));
      const left = phase === DP.pick ? Math.max(0, Math.round((DIG.think - pt) * 10) / 10) : 0;
      // Feld: -1 = unberührt, sonst Schritte bis zum Schatz, + 20, wenn Spieler 1 dort gegraben hat
      const cells = Array.from({ length: N }, (_, c) => (dug.has(c) ? dug.get(c)! + by.get(c)! * 20 : -1));
      return { t: Math.round(t), p, w: [phase, turn, seq, left, last, who, phase >= DP.found ? last : -1, round, ...cells] };
    },
    done: () => t >= duration || phase === DP.end,
    scores: () => Object.fromEntries(ids.map((id, i) => [id, wins[i]])),
  };
}
