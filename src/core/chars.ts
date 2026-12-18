import type { CharId, Difficulty, ItemId } from './types';

export const CHARS: { id: CharId; name: string; color: string; animal: string }[] = [
  { id: 'fox', name: 'Funki', color: '#f2762e', animal: 'Fuchs' },
  { id: 'frog', name: 'Quabbel', color: '#43b649', animal: 'Frosch' },
  { id: 'penguin', name: 'Pingo', color: '#3d5a9e', animal: 'Pinguin' },
  { id: 'bunny', name: 'Hoppla', color: '#ef7fb3', animal: 'Hase' },
  { id: 'bear', name: 'Brummbo', color: '#9b6a42', animal: 'Bär' },
  { id: 'chick', name: 'Piepsi', color: '#e9b81c', animal: 'Küken' },
];

export const CHAR_BY_ID = Object.fromEntries(CHARS.map((c) => [c.id, c])) as Record<CharId, (typeof CHARS)[number]>;

export const ITEMS: Record<ItemId, { name: string; text: string }> = {
  double: { name: 'Doppelwürfel', text: 'Würfle mit zwei Würfeln (2–12).' },
  mini: { name: 'Mini-Würfel', text: 'Würfle nur 1–3, perfekt zum Zielen.' },
  magnet: { name: 'Konfetti-Magnet', text: 'Klaut dem reichsten Gegner 5 Konfetti.' },
};

export const DIFF_NAMES: Record<Difficulty, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' };
