import type { Difficulty, Player } from '../core/types';
import { makeRng } from '../core/rng';

/**
 * Verlauf eines Bots, der ein klassisches Minispiel wirklich durchspielt (gleicher Seed wie alle).
 * steps: [ms Spielzeit, Stand ab dann], aufsteigend. fin: ab wann der Bot fertig ist (Stand = score).
 * extra: spielspezifische Daten für die Anzeige (z. B. Ballweg, gezogene Linie).
 */
export type BotTrace<X = unknown> = { score: number; fin: number; steps: [number, number][]; extra?: X };

/** Stand eines Bots nach ms Spielzeit */
export const traceAt = (tr: BotTrace<unknown>, ms: number) => {
  if (ms >= tr.fin) return tr.score;
  let v = 0;
  for (const [t, x] of tr.steps) {
    if (t > ms) break;
    v = x;
  }
  return v;
};

/** Schwierigkeit, mit der ein Bot spielt (Menschen-Ersatz: mittel), überall gleich gerechnet */
export const botDiff = (p: Pick<Player, 'bot' | 'diff'> | undefined): Difficulty => (p?.bot ? p.diff : 'medium');

export type TraceFn<X = unknown> = (diff: Difficulty, seed: number, id: string) => BotTrace<X>;

/** Merkt sich die Verläufe: Engine, Punkteleiste und Spiel brauchen denselben, gerechnet wird einmal */
const cache = new Map<string, BotTrace<unknown>>();
export function botTraceOf<X>(game: string, fn: TraceFn<X>, diff: Difficulty, seed: number, id: string): BotTrace<X> {
  const key = `${game}|${diff}|${seed}|${id}`;
  let tr = cache.get(key);
  if (!tr) {
    if (cache.size > 64) cache.clear();
    tr = fn(diff, seed, id);
    cache.set(key, tr);
  }
  return tr as BotTrace<X>;
}

/** Eigener Zufall pro Bot und Spiel (auf allen Geräten gleich) */
export const simRng = (seed: number, salt: string) => makeRng((seed ^ [...salt].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)) >>> 0);

/** Wert je Schwierigkeit */
export const bySkill = <T>(d: Difficulty, e: T, m: T, h: T) => (d === 'easy' ? e : d === 'medium' ? m : h);
