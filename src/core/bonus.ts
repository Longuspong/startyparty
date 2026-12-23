import { BOARD } from './board';
import type { BonusId, GameState, Player, PlayerStats, SpaceType } from './types';

interface Bonus {
  title: string;
  /** steht hinter „für“ */
  text: string;
  /** ganzer Satz für die Ziehung am Anfang */
  rule: string;
  /** Spruch von Mister Konfetti dazu */
  quip: string;
  stat: keyof PlayerStats;
  /** Kommt nur in den Hut, wenn es dieses Feld auf dem Brett gibt */
  space?: SpaceType;
}

/**
 * Bonus-Pokal: Pro Partie gibt es genau einen. Die Kategorie wird zu Beginn ausgelost und in der Eröffnung erklärt.
 * Neue Kategorie: BonusId in types.ts ergänzen und hier eintragen.
 */
export const BONUS: Record<BonusId, Bonus> = {
  mgWins: {
    title: 'Minispiel-Ass',
    text: 'die meisten Minispiel-Siege',
    rule: 'Wer die meisten Minispiele gewinnt.',
    quip: 'Für alle, deren Daumen einen Trainingsplan haben.',
    stat: 'mgWins',
  },
  confetti: {
    title: 'Sammelnase',
    text: 'das meiste gesammelte Konfetti',
    rule: 'Wer insgesamt das meiste Konfetti einsammelt. Ausgeben schadet nicht.',
    quip: 'Ihr sammelt mich auf. Danke dafür.',
    stat: 'confettiEarned',
  },
  reds: {
    title: 'Pechvogel',
    text: 'die meisten Landungen auf Rot',
    rule: 'Wer am häufigsten auf Rot landet.',
    quip: 'Endlich lohnt sich Pech!',
    stat: 'reds',
    space: 'minus',
  },
  events: {
    title: 'Fragezeichen-Fan',
    text: 'die meisten Ereignisfelder',
    rule: 'Wer die meisten grünen Ereignisfelder erwischt.',
    quip: 'Neugier ist eine Sportart.',
    stat: 'events',
    space: 'event',
  },
  duels: {
    title: 'Duell-Held',
    text: 'die meisten gewonnenen Duelle',
    rule: 'Wer die meisten Duelle gewinnt.',
    quip: 'Höflich bleiben. Dann gewinnen.',
    stat: 'duelWins',
    space: 'duel',
  },
  steps: {
    title: 'Wandervogel',
    text: 'die meisten gelaufenen Felder',
    rule: 'Wer die meisten Felder läuft.',
    quip: 'Zehntausend Schritte, aber lustig.',
    stat: 'steps',
  },
};

export const BONUS_IDS = Object.keys(BONUS) as BonusId[];

/** Kategorien, die auf dem gewählten Brett überhaupt vorkommen */
export const bonusPool = () => BONUS_IDS.filter((id) => !BONUS[id].space || BOARD.spaces.some((sp) => sp.type === BONUS[id].space));

/** Punktestand in der Kategorie (fehlt bei Partien, die vor einer Aktualisierung begonnen haben) */
export const bonusValue = (p: Player, id: BonusId) => p.stats[BONUS[id].stat] ?? 0;

/** Wer bekommt den Bonus-Pokal? Bei Gleichstand, wer weiter hinten liegt. Niemand, wenn alle bei 0 stehen. */
export function bonusWinner(s: GameState, id: BonusId): { pid: string | null; tie: boolean } {
  const ps = Object.values(s.players);
  const max = Math.max(...ps.map((p) => bonusValue(p, id)));
  if (max <= 0) return { pid: null, tie: false };
  const best = ps.filter((p) => bonusValue(p, id) === max).sort((a, b) => a.trophies - b.trophies || a.confetti - b.confetti);
  return { pid: best[0].id, tie: best.length > 1 };
}
