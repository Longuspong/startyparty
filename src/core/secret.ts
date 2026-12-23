import { SECRET_ITEMS, type GameState } from './types';

/**
 * Der Spielstand, wie ihn ein bestimmter Spieler sehen darf (null = Fernseher oder Gast):
 * Fallen sieht nur, wer sie gelegt hat, fremde Souvenirs sind verpackt. Gilt für alles, was der Host
 * verschickt, und für die eigene Anzeige.
 */
export function visibleTo(s: GameState, me: string | null): GameState {
  const hide = Object.values(s.players).some((p) => p.id !== me && p.items.some((i) => SECRET_ITEMS.includes(i)));
  const traps = Object.entries(s.traps ?? {});
  if (!hide && traps.every(([, t]) => t.by === me)) return s;
  return {
    ...s,
    traps: Object.fromEntries(traps.filter(([, t]) => t.by === me)),
    players: Object.fromEntries(
      Object.entries(s.players).map(([id, p]) => [id, id === me ? p : { ...p, items: p.items.map((i) => (SECRET_ITEMS.includes(i) ? 'gift' : i)) }]),
    ),
  };
}
