import { BOARDS, DEFAULT_BOARD } from './board';
import type { Settings } from './types';

/** Rundenzahl: in 5er-Schritten ab 10. Der Testmodus (nur Minispiele) darf kürzer sein. */
export const ROUNDS = { step: 5, min: 10, minMg: 5, max: 50 };

type RoundCfg = Pick<Settings, 'rounds' | 'board' | 'mgOnly'>;

export const minRounds = (mgOnly: boolean) => (mgOnly ? ROUNDS.minMg : ROUNDS.min);
/** Empfohlene Rundenzahl des Spielbretts */
export const recRounds = (board: string) => (BOARDS[board] ?? BOARDS[DEFAULT_BOARD]).rounds;
/** Auf einen erlaubten Schritt bringen (z. B. alte gespeicherte Einstellung mit 5 Runden) */
export const fitRounds = (n: number, mgOnly: boolean) =>
  Math.max(minRounds(mgOnly), Math.min(ROUNDS.max, Math.round((Number(n) || 0) / ROUNDS.step) * ROUNDS.step));

/**
 * Rundenzahl nach einer Änderung im Menü: Wer die Empfehlung eingestellt hat, bekommt beim Brettwechsel
 * die des neuen Bretts. Eine selbst gewählte Zahl bleibt stehen.
 */
export function roundsAfter(cur: RoundCfg, patch: Partial<RoundCfg>): number {
  const next = { ...cur, ...patch };
  const follow = patch.rounds === undefined && next.board !== cur.board && cur.rounds === recRounds(cur.board);
  return fitRounds(follow ? recRounds(next.board) : next.rounds, next.mgOnly);
}
