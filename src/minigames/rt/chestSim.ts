import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Schatztruhen: So viele Truhen wie Spieler, alle offen, und jeder sieht die Münzen darin. Jeder tippt heimlich eine an.
 * Wer allein an seiner Truhe steht, bekommt den Inhalt. Wollten mehrere dieselbe, bekommt niemand etwas.
 * Vor dem Aufdecken verrät der Schnappschuss nur, WER schon gewählt hat, nie WAS.
 */
export const CHEST = {
  /** Höchstens so viele Münzen liegen in einer Truhe */
  max: 5,
  /** So oft liegt in allen Truhen gleich viel (nicht im Duell: dort brächte so eine Runde beiden dasselbe) */
  same: 0.25,
  rounds: 5,
  /** Im Duell bei Gleichstand höchstens so viele Zusatzrunden */
  extra: 3,
  /** Bedenkzeit (s): lang genug zum Drohen und Lügen */
  choose: 15,
  /** Haben alle gewählt, bleibt noch so lange Zeit zum Umentscheiden */
  hold: 1.2,
  reveal: 4.2,
  duration: 160000,
};

/** Truhe und Runde in einem Paket, damit eine alte Wahl nie für die nächste Runde zählt */
export const chestInput = (chest: number, round: number): RtInput => ({ x: (chest + 1) / 10, y: (round + 1) / 10, b: true });
const decode = (i: RtInput | undefined, round: number, n: number) => {
  if (!i?.b || Math.round(i.y * 10) - 1 !== round) return -1;
  const c = Math.round(i.x * 10) - 1;
  return c >= 0 && c < n ? c : -1;
};

/** Münzen je Truhe: mal überall gleich viele, sonst mindestens zwei verschiedene Werte */
export function chestValues(rng: Rng, n: number): number[] {
  if (n > 2 && rng.next() < CHEST.same) return Array(n).fill(rng.int(2, CHEST.max));
  for (;;) {
    const v = Array.from({ length: n }, () => rng.int(1, CHEST.max));
    if (new Set(v).size > 1) return v;
  }
}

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
    values = chestValues(rng, ids.length);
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
    const norm = (w: number[]) => {
      const sum = w.reduce((a, b) => a + b, 0);
      return w.map((x) => x / sum);
    };
    // Leichte Bots sind gierig (und stehen sich im Weg), mittlere mischen das mit kluger Verteilung
    const greedy = norm(values.map((v) => v ** 3));
    const blend = mix.map((m, i) => (m + greedy[i]) / 2);
    // Schwere rechnen damit, dass die anderen eher gierig sind, und nehmen, was dann am meisten bringt
    const smart = norm(values.map((v, i) => Math.pow(v * Math.pow(1 - (blend[i] + greedy[i]) / 2, ids.length - 1), 4)));
    let w = d === 'easy' ? greedy : d === 'medium' ? blend : smart;
    // Im Duell zählt nur der Abstand: Je mutiger zur vollen Truhe, desto besser. Etwas Zufall bleibt, sonst ginge es immer 0:0 aus
    if (ids.length === 2) w = norm(values.map((v) => Math.pow(v, d === 'easy' ? 0.3 : d === 'medium' ? 1 : 1.8)));
    let r = rng.next();
    for (let i = 0; i < values.length; i++) {
      r -= w[i];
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
            const c = decode(inputs[id], round, ids.length);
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
