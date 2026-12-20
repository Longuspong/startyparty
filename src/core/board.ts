import type { BoardDef, Space, SpaceType } from './types';

/**
 * Brett 1: "Konfetti-Insel"
 * Ein Rundkurs (0–19, im Uhrzeigersinn) und der Hummelgang (20–24), eine riskante Abkürzung
 * quer über die Insel, die bei Feld 5 abzweigt und bei Feld 15 wieder einmündet.
 * Auf dem Außenweg liegt der Würfelshop (Konfetti-Markt, Feld 10), im Hummelgang
 * wartet die Schummelhummel (Feld 21).
 */
const MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'plus', 'item', 'plus', 'minus',
  'shop', 'duel', 'plus', 'minus', 'item', 'plus', 'event', 'plus', 'duel', 'plus',
];
const SHORTCUT: SpaceType[] = ['minus', 'bee', 'item', 'plus', 'minus'];
const TROPHY_SPOTS = new Set([4, 8, 12, 17, 22, 1]);

function buildInsel(): BoardDef {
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
  spaces[20].label = 'Hummelgang';
  for (const s of spaces) if (TROPHY_SPOTS.has(s.id)) s.trophy = true;
  return {
    id: 'insel',
    name: 'Konfetti-Insel',
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    pond: { x: 500, y: 690, rx: 95, ry: 55 },
    // Wahrzeichen (Weltkoordinaten): Hummelnest auf dem Hügel, Marktstand beim Würfelshop, Steg in der Startbucht
    marks: { hive: [-2.2, -3.9], market: [0.9, -5.8], pier: [1.3, 8.5] },
    hills: [
      // x, z (Welt), Radius, Höhe
      [-7.6, -7.2, 2.6, 1.6],
      [7.8, -6.8, 2.2, 1.3],
      [8.4, 6.2, 2.0, 1.0],
      [-8.6, 5.4, 1.8, 0.9],
      // Hummelhügel mit dem Nest der Schummelhummel
      [-2.2, -3.9, 1.9, 1.3],
    ],
  };
}

export const BOARDS: Record<string, BoardDef> = { insel: buildInsel() };
export const BOARD_LIST: [string, string][] = Object.values(BOARDS).map((b) => [b.id, b.name]);

/**
 * Das aktuelle Brett. Live-Bindung: Wer `BOARD` importiert, sieht nach setBoard das neue.
 * Engine und Ansicht setzen es aus den Einstellungen der Partie.
 */
export let BOARD: BoardDef = BOARDS.insel;
export function setBoard(id: string | undefined) {
  const b = BOARDS[id ?? ''] ?? BOARDS.insel;
  if (b === BOARD) return false;
  BOARD = b;
  return true;
}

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
