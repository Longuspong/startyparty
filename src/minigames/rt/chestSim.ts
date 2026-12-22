import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Schatztruhen: Vier Truhen, deren Wert alle sehen. Jeder tippt heimlich eine an.
 * Wer allein an seiner Truhe steht, bekommt den Inhalt. Wollten mehrere dieselbe, bekommt niemand etwas.
 * Vor dem Aufdecken verrät der Schnappschuss nur, WER schon gewählt hat, nie WAS.
 */
export const CHEST = {
  values: [5, 3, 2, 1],
  rounds: 5,
  /** Im Duell bei Gleichstand höchstens so viele Zusatzrunden */
  extra: 2,
  /** Bedenkzeit (s): lang genug zum Drohen und Lügen */
  choose: 15,
  /** Haben alle gewählt, bleibt noch so lange Zeit zum Umentscheiden */
  hold: 1.2,
  reveal: 4.2,
  duration: 150000,
};

/** Truhe und Runde in einem Paket, damit eine alte Wahl nie für die nächste Runde zählt */
export const chestInput = (chest: number, round: number): RtInput => ({ x: (chest + 1) / 10, y: (round + 1) / 10, b: true });
const decode = (i: RtInput | undefined, round: number) => {
  if (!i?.b || Math.round(i.y * 10) - 1 !== round) return -1;
  const c = Math.round(i.x * 10) - 1;
  return c >= 0 && c < CHEST.values.length ? c : -1;
};

/** Mischung, bei der jede Truhe gleich viel lohnt, wenn alle n Spieler so wählen: v · (1−p)^(n−1) = c */
export function evenMix(values: number[], n: number): number[] {
  const probs = (c: number) => values.map((v) => (v <= c ? 0 : 1 - Math.pow(c / v, 1 / Math.max(1, n - 1))));
  let lo = 0;
  let hi = Math.max(...values);
  for (let k = 0; k < 40; k++) {
    const c = (lo + hi) / 2;
    if (probs(c).reduce((a, b) => a + b, 0) > 1) lo = c;
    else hi = c;
  }
  return probs((lo + hi) / 2);
}

export function chestSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const total: Record<string, number> = Object.fromEntries(ids.map((i) => [i, 0]));
  let pick: Record<string, number> = {};
  let gain: Record<string, number> = {};
  let botAt: Record<string, number> = {};
  let values: number[] = [];
  let round = 0;
  let t = 0;
  let pt = 0;
  let allSince: number | null = null;
  /** 0 = wählen, 1 = aufdecken, 2 = Schluss */
  let phase = 0;

  const start = () => {
    values = rng.shuffle([...CHEST.values]);
    pick = Object.fromEntries(ids.map((i) => [i, -1]));
    gain = Object.fromEntries(ids.map((i) => [i, 0]));
    botAt = Object.fromEntries(ids.map((i) => [i, 1 + rng.next() * 3]));
    allSince = null;
    phase = 0;
    pt = 0;
  };
  start();

  const botPick = (id: string) => {
    const d = diffs[id] ?? 'medium';
    const mix = evenMix(values, ids.length);
    // Leichte Bots sind gierig (und stehen sich im Weg), schwere mischen klug
    const g = d === 'easy' ? 1 : d === 'medium' ? 0.4 : 0;
    const greedy = values.map((v) => v * v);
    const sum = greedy.reduce((a, b) => a + b, 0);
    let r = rng.next();
    for (let i = 0; i < values.length; i++) {
      r -= mix[i] * (1 - g) + (greedy[i] / sum) * g;
      if (r <= 0) return i;
    }
    return values.indexOf(Math.max(...values));
  };

  const reveal = () => {
    phase = 1;
    pt = 0;
    for (const id of ids) {
      const c = pick[id];
      if (c < 0 || ids.some((o) => o !== id && pick[o] === c)) continue;
      gain[id] = values[c];
      total[id] += values[c];
    }
  };
  const more = () => round + 1 < CHEST.rounds || (ids.length === 2 && total[ids[0]] === total[ids[1]] && round + 1 < CHEST.rounds + CHEST.extra);

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      pt += dt;
      if (phase === 0) {
        for (const id of ids) {
          if (bots.has(id)) {
            if (pick[id] < 0 && pt >= botAt[id]) pick[id] = botPick(id);
          } else {
            const c = decode(inputs[id], round);
            if (c >= 0) pick[id] = c;
          }
        }
        if (ids.every((i) => pick[i] >= 0)) allSince ??= pt;
        if (pt >= CHEST.choose || (allSince !== null && pt - allSince >= CHEST.hold)) reveal();
      } else if (phase === 1 && pt >= CHEST.reveal) {
        if (more()) {
          round++;
          start();
        } else phase = 2;
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      // Beim Wählen zählt der Gewinn noch nicht mit, beim Aufdecken steht er extra dabei
      for (const id of ids) p[id] = [total[id], pick[id] >= 0 ? 1 : 0, phase === 0 ? -1 : pick[id], gain[id], 0];
      return { t: Math.round(t), p, w: [phase, round, Math.max(0, Math.round((phase === 0 ? CHEST.choose - pt : 0) * 10) / 10), Math.max(CHEST.rounds, round + 1), ...values] };
    },
    done: () => t >= duration || phase === 2,
    scores: () => ({ ...total }),
  };
}
