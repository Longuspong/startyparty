import { makeRng } from '../core/rng';
import type { Difficulty, Player } from '../core/types';

/*
 * Schnick-Schnack: klassisches Schere-Stein-Papier-Duell (rein, ohne Grafik).
 * Nur 1 gegen 1, Best of 3: wer zuerst 2 Runden gewinnt (Gleichstand-Runden werden wiederholt).
 * Zeichen: 0 = Stein, 1 = Schere, 2 = Papier. -1 = nichts gewählt (verliert die Runde).
 */
export type Sign = 0 | 1 | 2;
export const SIGN_NAMES = ['Stein', 'Schere', 'Papier'] as const;
export const SIGN_EMOJI = ['✊', '✌️', '✋'] as const;
export const NONE = -1;

/**
 * rounds = höchstens so viele Runden (wenn oft Gleichstand), need = Siege zum Duell-Gewinn.
 * Ablauf einer Runde: choose (Zeit zum Wählen, sichtbarer Countdown) → Zeichen steht fest →
 * chant („Schnick, Schnack, Schnuck!“, Hände wippen) → show (beide Zeichen sichtbar).
 */
const R0 = { rounds: 6, need: 2, lead: 900, choose: 8000, chant: 1500, show: 2000 };
export const RPS = { ...R0, duration: R0.lead + R0.rounds * (R0.choose + R0.chant + R0.show) + 1100 };
/** Wer übrig bleibt (ungerade Zahl), spielt gegen den Steinriesen */
export const FAUSTUS = '_faustus';

export const roundTimes = (k: number) => {
  const open = RPS.lead + k * (RPS.choose + RPS.chant + RPS.show);
  /** ab hier steht das Zeichen fest */
  const lock = open + RPS.choose;
  /** hier zeigen beide */
  const close = lock + RPS.chant;
  return { open, lock, close, end: close + RPS.show };
};
export const rpsEnd = () => roundTimes(RPS.rounds - 1).end;

/** a schlägt b? */
export const beats = (a: number, b: number) => a >= 0 && b >= 0 && (b - a + 3) % 3 === 1;
/** Rundenergebnis aus Sicht von a: 1 gewonnen, 0 gleich, -1 verloren */
export const roundResult = (a: number, b: number) => {
  if (a < 0 && b < 0) return 0;
  if (a < 0) return -1;
  if (b < 0) return 1;
  return beats(a, b) ? 1 : beats(b, a) ? -1 : 0;
};
/**
 * Duell-Wertung (Best of 3): 2 gewonnen, 1 unentschieden, 0 verloren.
 * last = Runde, in der es entschieden wurde (sonst die letzte Runde).
 */
export const duelScore = (a: number[], b: number[]) => {
  let w = 0;
  let l = 0;
  let last = RPS.rounds - 1;
  for (let k = 0; k < RPS.rounds; k++) {
    const r = roundResult(a[k] ?? NONE, b[k] ?? NONE);
    if (r > 0) w++;
    else if (r < 0) l++;
    if (w >= RPS.need || l >= RPS.need) {
      last = k;
      break;
    }
  }
  return { w, l, last, score: w > l ? 2 : w === l ? 1 : 0 };
};

/** Paarungen: zwei Teams → jeweils i-ter gegen i-ten; sonst der Reihe nach; Übrige gegen Faustus */
export const pairsOf = (teams: string[][]): [string, string][] => {
  const out: [string, string][] = [];
  if (teams.length === 2) {
    const [a, b] = teams;
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) out.push([a[i] ?? FAUSTUS, b[i] ?? FAUSTUS]);
    return out;
  }
  const ids = teams.flat();
  for (let i = 0; i < ids.length; i += 2) out.push([ids[i], ids[i + 1] ?? FAUSTUS]);
  return out;
};
export const opponentOf = (id: string, pairs: [string, string][]) => {
  const p = pairs.find((q) => q[0] === id || q[1] === id);
  return p ? (p[0] === id ? p[1] : p[0]) : FAUSTUS;
};

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Zeichen eines Bots (oder von Faustus): auf allen Geräten gleich; wiederholt sich selten */
export const botPicks = (seed: number, id: string): Sign[] => {
  const r = makeRng((seed ^ hash(id)) >>> 0);
  const out: Sign[] = [];
  for (let k = 0; k < RPS.rounds; k++) {
    let s = r.int(0, 2) as Sign;
    if (k > 0 && s === out[k - 1] && r.chance(0.5)) s = ((s + r.int(1, 2)) % 3) as Sign;
    out.push(s);
  }
  return out;
};

type Players = Record<string, Pick<Player, 'bot'> | undefined>;
/**
 * Bot-Ergebnis für die Engine: gegen einen Bot (oder Faustus) steht es fest;
 * gegen einen Menschen wird es erst am Ende aus dessen Ergebnis gesetzt (siehe rpsSettle).
 */
export const rpsBotRun = (_d: Difficulty, seed: number, id: string, teams: string[][], players: Players) => {
  const opp = opponentOf(id, pairsOf(teams));
  if (opp !== FAUSTUS && !players[opp]?.bot) return 1;
  return duelScore(botPicks(seed, id), botPicks(seed, opp)).score;
};
/** Am Ende: Bot gegen Mensch ist Nullsumme (2 = Sieg, 1 = gleich, 0 = verloren) */
export const rpsSettle = (scores: Record<string, number>, teams: string[][], botLike: (id: string) => boolean) => {
  const out = { ...scores };
  for (const [a, b] of pairsOf(teams)) {
    if (a === FAUSTUS || b === FAUSTUS) continue;
    if (botLike(a) && !botLike(b) && b in scores) out[a] = 2 - scores[b];
    if (botLike(b) && !botLike(a) && a in scores) out[b] = 2 - scores[a];
  }
  return out;
};
