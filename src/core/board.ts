import type { BoardDef, Space, SpaceType } from './types';

/**
 * Brett 1: "Konfetti-Insel"
 * Ein Rundkurs (0–19, im Uhrzeigersinn) und eine riskante Abkürzung (20–24)
 * quer über die Insel, die bei Feld 5 abzweigt und bei Feld 15 wieder einmündet.
 */
const MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'plus', 'item', 'plus', 'minus',
  'event', 'plus', 'plus', 'minus', 'item', 'plus', 'event', 'plus', 'minus', 'plus',
];
const SHORTCUT: SpaceType[] = ['minus', 'event', 'minus', 'item', 'minus'];
const TROPHY_SPOTS = new Set([4, 8, 12, 17, 22, 1]);

function build(): BoardDef {
  const cx = 500;
  const cy = 500;
  const spaces: Space[] = [];
  MAIN.forEach((type, i) => {
    const th = Math.PI / 2 + (i * 2 * Math.PI) / MAIN.length;
    const wob = 1 + 0.07 * Math.sin(3 * th + 0.6) + 0.03 * Math.cos(5 * th);
    spaces.push({
      id: i,
      x: Math.round(cx + Math.cos(th) * 370 * wob),
      y: Math.round(cy + Math.sin(th) * 360 * wob),
      type,
      next: [(i + 1) % MAIN.length],
    });
  });
  const a = spaces[5];
  const b = spaces[15];
  SHORTCUT.forEach((type, j) => {
    const t = (j + 1) / (SHORTCUT.length + 1);
    const id = MAIN.length + j;
    spaces.push({
      id,
      x: Math.round(a.x + (b.x - a.x) * t),
      y: Math.round(a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 90),
      type,
      next: [j === SHORTCUT.length - 1 ? 15 : id + 1],
    });
  });
  spaces[5].next = [6, 20];
  spaces[6].label = 'Außenweg';
  spaces[20].label = 'Abkürzung';
  for (const s of spaces) if (TROPHY_SPOTS.has(s.id)) s.trophy = true;
  return {
    id: 'insel',
    name: 'Konfetti-Insel',
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    pond: { x: 500, y: 690, rx: 95, ry: 55 },
  };
}

export const BOARD: BoardDef = build();

/** Kürzeste Schrittzahl von a nach b entlang der Pfeile (oder Infinity). */
export function distance(board: BoardDef, from: number, to: number): number {
  if (from === to) return 0;
  const seen = new Map<number, number>([[from, 0]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift()!;
    for (const n of board.spaces[cur].next) {
      if (seen.has(n)) continue;
      const d = seen.get(cur)! + 1;
      if (n === to) return d;
      seen.set(n, d);
      q.push(n);
    }
  }
  return Infinity;
}
