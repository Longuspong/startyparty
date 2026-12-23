import type { BonusId, GameState, Player } from './types';

/**
 * Bonus-Pokal: Pro Partie gibt es genau einen. Die Kategorie wird zu Beginn ausgelost und in Runde 1 erklärt.
 * Neue Kategorie: BonusId in types.ts ergänzen und hier eintragen (text steht hinter „für“).
 */
export const BONUS: Record<BonusId, { title: string; text: string; value: (p: Player) => number }> = {
  mgWins: { title: 'Minispiel-Ass', text: 'die meisten Minispiel-Siege', value: (p) => p.stats.mgWins },
  confetti: { title: 'Sammelnase', text: 'das meiste gesammelte Konfetti', value: (p) => p.stats.confettiEarned },
};

export const BONUS_IDS = Object.keys(BONUS) as BonusId[];

/** Wer bekommt den Bonus-Pokal? Bei Gleichstand, wer weiter hinten liegt. Niemand, wenn alle bei 0 stehen. */
export function bonusWinner(s: GameState, id: BonusId): { pid: string | null; tie: boolean } {
  const { value } = BONUS[id];
  const ps = Object.values(s.players);
  const max = Math.max(...ps.map(value));
  if (max <= 0) return { pid: null, tie: false };
  const best = ps.filter((p) => value(p) === max).sort((a, b) => a.trophies - b.trophies || a.confetti - b.confetti);
  return { pid: best[0].id, tie: best.length > 1 };
}
