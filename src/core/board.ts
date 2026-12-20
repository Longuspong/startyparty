import type { BoardDef, Space, SpaceType } from './types';

/**
 * Brett 1: "Konfetti-Insel"
 * Ein Rundkurs (0–19, im Uhrzeigersinn) und eine riskante Abkürzung (20–24)
 * quer über die Insel, die bei Feld 5 abzweigt und bei Feld 15 wieder einmündet.
 */
const MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'plus', 'item', 'plus', 'minus',
  'event', 'duel', 'plus', 'minus', 'item', 'plus', 'event', 'plus', 'duel', 'plus',
];
const SHORTCUT: SpaceType[] = ['minus', 'event', 'minus', 'item', 'minus'];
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
    theme: 'insel',
    hills: [
      // x, z (Welt), Radius, Höhe
      [-7.6, -7.2, 2.6, 1.6],
      [7.8, -6.8, 2.2, 1.3],
      [8.4, 6.2, 2.0, 1.0],
      [-8.6, 5.4, 1.8, 0.9],
      [0.8, -1.6, 1.6, 0.7],
    ],
  };
}

/**
 * Brett 2: "Frostgipfel"
 * Verschneite Insel mit einem Berg in der Mitte. Rundkurs (0–23) mit zwei Abzweigungen:
 * der Eisweg (24–27) über den gefrorenen See (riskant: Minus, Item, Duell) und
 * der Gipfelpass (28–31) am Berg vorbei (eher freundlich, mit Ereignis).
 */
const F_MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'item', 'plus', 'duel', 'plus', 'event', 'plus',
  'minus', 'plus', 'item', 'plus', 'event', 'plus', 'minus', 'duel', 'plus', 'plus', 'event', 'plus',
];
const F_ICE: SpaceType[] = ['minus', 'item', 'duel', 'minus'];
const F_PASS: SpaceType[] = ['plus', 'event', 'plus', 'minus'];
const F_TROPHY = new Set([4, 7, 10, 13, 17, 20, 23, 26, 29]);

function buildFrost(): BoardDef {
  const cx = 500;
  const cy = 500;
  const spaces: Space[] = [];
  // Rundkurs als abgerundetes Viereck (anders als die runde Konfetti-Insel)
  const pw = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.62);
  F_MAIN.forEach((type, i) => {
    const th = Math.PI / 2 + (i * 2 * Math.PI) / F_MAIN.length;
    spaces.push({
      id: i,
      x: Math.round(cx + pw(Math.cos(th)) * 355),
      y: Math.round(cy + pw(Math.sin(th)) * 345),
      type,
      next: [(i + 1) % F_MAIN.length],
    });
  });
  /** Abzweigung von `from` nach `to`, nach innen gebogen */
  const branch = (types: SpaceType[], from: number, to: number, bend: number) => {
    const a = spaces[from];
    const b = spaces[to];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = cx - mx;
    const dy = cy - my;
    const dl = Math.hypot(dx, dy) || 1;
    const first = spaces.length;
    types.forEach((type, j) => {
      const t = (j + 1) / (types.length + 1);
      const k = Math.sin(t * Math.PI) * bend;
      spaces.push({
        id: first + j,
        x: Math.round(a.x + (b.x - a.x) * t + (dx / dl) * k),
        y: Math.round(a.y + (b.y - a.y) * t + (dy / dl) * k),
        type,
        next: [j === types.length - 1 ? to : first + j + 1],
      });
    });
    spaces[from].next = [from + 1, first];
    return first;
  };
  const ice = branch(F_ICE, 3, 9, 150);
  const pass = branch(F_PASS, 15, 21, 150);
  spaces[4].label = 'Außenweg';
  spaces[ice].label = 'Eisweg';
  spaces[16].label = 'Außenweg';
  spaces[pass].label = 'Gipfelpass';
  for (const s of spaces) if (F_TROPHY.has(s.id)) s.trophy = true;
  // Der gefrorene See liegt unter dem Eisweg
  const mid = spaces[ice + 1];
  const mid2 = spaces[ice + 2];
  return {
    id: 'frost',
    name: 'Frostgipfel',
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    pond: { x: Math.round((mid.x + mid2.x) / 2), y: Math.round((mid.y + mid2.y) / 2), rx: 120, ry: 95 },
    theme: 'frost',
    hills: [
      [0.6, -0.4, 3.0, 3.6],
      [-7.4, -7.0, 2.2, 1.2],
      [7.6, 6.8, 2.0, 1.1],
      [7.9, -7.2, 1.8, 0.9],
    ],
  };
}

export const BOARDS: Record<string, BoardDef> = { insel: buildInsel(), frost: buildFrost() };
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
