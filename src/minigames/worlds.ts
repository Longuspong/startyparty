/** Sechs Welten: Jedes Minispiel spielt in einer davon. Himmel, Boden und Drumherum kommen aus stage3d/backdrop. */
export type World = 'wiese' | 'zelt' | 'hafen' | 'winter' | 'back' | 'neon';

const GAMES: Record<World, string[]> = {
  wiese: ['reaction', 'catcher', 'tower', 'mole', 'golf', 'cross', 'bike', 'decoy', 'statue', 'seesaw'],
  zelt: ['rps', 'pillow', 'climb', 'stopwatch', 'scratch', 'lift'],
  hafen: ['tug', 'row', 'chests'],
  winter: ['ice', 'curling', 'frost'],
  back: ['cookie', 'pass', 'lamp'],
  neon: ['simon', 'hockey', 'trail', 'pinball'],
};

const BY_GAME = Object.fromEntries(Object.entries(GAMES).flatMap(([w, l]) => l.map((g) => [g, w as World])));
export const worldOf = (game: string): World => BY_GAME[game] ?? 'wiese';
