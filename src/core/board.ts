import type { BoardDef, Space, SpaceType } from './types';

/**
 * Brett "Small Lake Island": eine runde Insel mit Teich.
 * Ein Rundkurs (0–19, im Uhrzeigersinn) und der Hummelgang (20–24), eine riskante Abkürzung
 * quer über die Insel, die bei Feld 5 abzweigt und bei Feld 15 wieder einmündet.
 * Auf dem Außenweg liegt der Würfelshop (Feld 10), im Hummelgang wartet die Schummelhummel (Feld 21).
 */
const MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'plus', 'item', 'plus', 'minus',
  'shop', 'duel', 'plus', 'minus', 'item', 'plus', 'event', 'plus', 'duel', 'plus',
];
const SHORTCUT: SpaceType[] = ['minus', 'bee', 'item', 'plus', 'minus'];
const TROPHY_SPOTS = new Set([4, 8, 12, 17, 22, 1]);

function buildLake(): BoardDef {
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
    name: 'Small Lake Island',
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    pond: { x: 500, y: 690, rx: 95, ry: 55 },
    lands: [{ x: 0, z: 0, rx: 9.6, rz: 9.4, area: 0 }],
    areas: [{ name: 'Small Lake Island', theme: 'classic' }],
    // Hummelnest auf dem Hügel, Marktstand beim Würfelshop, Steg mit Boot in der Startbucht
    marks: [
      { kind: 'hive', x: -2.2, z: -3.9, rot: 0.3 },
      { kind: 'market', x: 0.9, z: -5.8, rot: -0.25 },
      { kind: 'pier', x: 1.3, z: 8.5 },
    ],
    hint: 'Der Hummelgang ist kürzer, hat aber mehr rote Felder (und die Schummelhummel). Außen liegt der Würfelshop.',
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

/**
 * Brett "Konfetti-Inseln": vier Inseln im Kreis, im Uhrzeigersinn durch Brücken verbunden.
 * Süden: Startbucht, Westen: Palmenhain, Norden: Konfetti-Markt (Würfelshop), Osten: Hummelhügel (Schummelhummel).
 * Jede Insel hat einen Abzweig nach innen zum Steg: Dort fährt für Konfetti eine Fähre zur gegenüberliegenden Insel.
 *
 * Rundkurs 0–23 (je Insel fünf Felder, dazwischen ein Brückenfeld), Stege 24–27.
 */
const ARCH_AREAS: BoardDef['areas'] = [
  { name: 'Startbucht', theme: 'beach', to: 'zur Startbucht' },
  { name: 'Palmenhain', theme: 'jungle', to: 'zum Palmenhain' },
  { name: 'Konfetti-Markt', theme: 'market', to: 'zum Konfetti-Markt' },
  { name: 'Hummelhügel', theme: 'bee', to: 'zum Hummelhügel' },
];
/** Felder je Insel (7) und Brücke danach; Insel 0 beginnt in der Mitte mit dem Start */
const ARCH_RING: SpaceType[] = [
  // Startbucht (Mitte … +3), Brücke
  'start', 'plus', 'event', 'plus', 'minus',
  // Palmenhain (−3 … +3), Brücke
  'plus', 'item', 'plus', 'event', 'minus', 'plus', 'duel', 'plus',
  // Konfetti-Markt
  'minus', 'plus', 'item', 'event', 'shop', 'plus', 'minus', 'event',
  // Hummelhügel
  'plus', 'minus', 'item', 'plus', 'bee', 'plus', 'duel', 'minus',
  // Startbucht (−3 … −1)
  'plus', 'plus', 'minus',
];
const ARCH_TROPHY = new Set([3, 5, 8, 10, 14, 18, 21, 24, 26, 29]);
/** Felder je Insel und Radius des Rundkurses (Welt) */
const PER_ISLAND = 7;
const RING_R = 9.2;
/** Winkelabstand der Felder auf einer Insel (≈ 1,75 Welteinheiten) */
const STEP = 1.75 / RING_R;

function buildArchipel(): BoardDef {
  const toB = (v: number) => Math.round(500 + v * 50);
  const spaces: Space[] = [];
  const half = (PER_ISLAND - 1) / 2;
  // Winkel der Ringfelder: Insel i liegt bei 90° + 90°·i (Süden, Westen, Norden, Osten)
  const angles: { th: number; area: number | undefined }[] = [];
  for (let i = 0; i < 4; i++) {
    const A = Math.PI / 2 + (i * Math.PI) / 2;
    for (let k = -half; k <= half; k++) angles.push({ th: A + k * STEP, area: i });
    angles.push({ th: A + Math.PI / 4, area: undefined });
  }
  // Start in der Mitte der Startbucht: die Felder davor ans Ende
  const ring = [...angles.slice(half), ...angles.slice(0, half)];
  const per = PER_ISLAND + 1;
  ring.forEach(({ th, area }, i) => {
    spaces.push({
      id: i,
      x: toB(Math.cos(th) * RING_R),
      y: toB(Math.sin(th) * RING_R),
      type: ARCH_RING[i],
      next: [(i + 1) % ring.length],
      area,
    });
  });
  // Stege: Abzweig beim Feld vor der Inselmitte, zurück beim Feld danach
  const piers: number[] = [];
  for (let i = 0; i < 4; i++) {
    const A = Math.PI / 2 + (i * Math.PI) / 2;
    const mid = (i * per) % ring.length;
    const fork = (mid + ring.length - 1) % ring.length;
    const back = (mid + 1) % ring.length;
    const id = spaces.length;
    spaces.push({ id, x: toB(Math.cos(A) * (RING_R - 1.9)), y: toB(Math.sin(A) * (RING_R - 1.9)), type: 'ferry', next: [back], area: i, label: 'Fähre' });
    spaces[fork].next = [mid, id];
    spaces[mid].label = 'Inselweg';
    piers.push(id);
  }
  for (let i = 0; i < 4; i++) spaces[piers[i]].ferry = piers[(i + 2) % 4];
  for (const s of spaces) if (ARCH_TROPHY.has(s.id)) s.trophy = true;
  // Land: jede Insel aus fünf Kreisen entlang des Rundkurses, etwas unterschiedlich geformt
  const shape: [number, number, number, number][] = [
    // Mitte, innere Seiten, äußere Spitzen, Radialversatz der Mitte
    [3.7, 3.1, 2.1, 0.3],
    [3.9, 3.2, 2.2, 0],
    [3.6, 3.0, 2.0, 0.2],
    [4.0, 3.2, 2.1, 0.1],
  ];
  const lands: BoardDef['lands'] = [];
  const deg = Math.PI / 180;
  for (let i = 0; i < 4; i++) {
    const A = Math.PI / 2 + (i * Math.PI) / 2;
    const [rm, rs, rt, off] = shape[i];
    lands.push({ x: Math.cos(A) * (RING_R + off), z: Math.sin(A) * (RING_R + off), rx: rm, rz: rm, area: i });
    for (const s of [-1, 1]) {
      for (const [a, r, ro] of [[15, rs, 0.15], [27, rt, 0]] as [number, number, number][]) {
        const th = A + s * a * deg;
        lands.push({ x: Math.cos(th) * (RING_R + ro), z: Math.sin(th) * (RING_R + ro), rx: r, rz: r, area: i });
      }
    }
  }
  const at = (d: number, r: number): [number, number] => [Math.cos(d * deg) * r, Math.sin(d * deg) * r];
  const [hx, hz] = at(-5, RING_R + 2.1);
  const [mx, mz] = at(278, RING_R + 2.15);
  const [m2x, m2z] = at(258, RING_R + 2.2);
  return {
    id: 'konfetti',
    name: 'Konfetti-Inseln',
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    lands,
    areas: ARCH_AREAS,
    extent: 13.4,
    hint: `Am Steg fährt für 10 Konfetti eine Fähre zur gegenüberliegenden Insel.`,
    hills: [
      // Hummelhügel: großer Hügel mit dem Nest
      [hx, hz, 2.3, 1.9],
      [...at(14, RING_R + 2.3), 1.4, 0.8] as [number, number, number, number],
      // Palmenhain: kleine Kuppen
      [...at(170, RING_R + 2.2), 1.5, 0.8] as [number, number, number, number],
      [...at(192, RING_R + 2.2), 1.3, 0.6] as [number, number, number, number],
      // Startbucht: Düne
      [...at(100, RING_R + 2.4), 1.4, 0.4] as [number, number, number, number],
    ],
    marks: [
      { kind: 'hive', x: hx, z: hz },
      { kind: 'market', x: mx, z: mz, rot: 0.1 },
      { kind: 'tent', x: m2x, z: m2z, rot: -0.2 },
      { kind: 'umbrella', ...xz(at(74, RING_R + 2.1)) },
      { kind: 'umbrella', ...xz(at(108, RING_R + 2.1)) },
    ],
  };
}

function xz([x, z]: [number, number]) {
  return { x, z };
}

export const BOARDS: Record<string, BoardDef> = { konfetti: buildArchipel(), insel: buildLake() };
export const DEFAULT_BOARD = 'konfetti';
export const BOARD_LIST: [string, string][] = Object.values(BOARDS).map((b) => [b.id, b.name]);

/**
 * Das aktuelle Brett. Live-Bindung: Wer `BOARD` importiert, sieht nach setBoard das neue.
 * Engine und Ansicht setzen es aus den Einstellungen der Partie.
 */
export let BOARD: BoardDef = BOARDS[DEFAULT_BOARD];
export function setBoard(id: string | undefined) {
  const b = BOARDS[id ?? ''] ?? BOARDS[DEFAULT_BOARD];
  if (b === BOARD) return false;
  BOARD = b;
  return true;
}

/**
 * Kürzeste Schrittzahl von a nach b entlang der Pfeile (oder Infinity).
 * Mit ferry zählt die Fähre am Steg als kostenloser Sprung zum gegenüberliegenden Steg.
 */
export function distance(board: BoardDef, from: number, to: number, ferry = false): number {
  if (from === to) return 0;
  const dist = new Map<number, number>([[from, 0]]);
  // 0-1-Breitensuche: Fähre kostet 0 Schritte, ein Feld 1
  const q: number[] = [from];
  while (q.length) {
    const cur = q.shift()!;
    const d = dist.get(cur)!;
    if (cur === to) return d;
    const sp = board.spaces[cur];
    if (ferry && sp.ferry !== undefined && (dist.get(sp.ferry) ?? Infinity) > d) {
      dist.set(sp.ferry, d);
      q.unshift(sp.ferry);
    }
    for (const n of sp.next) {
      if ((dist.get(n) ?? Infinity) <= d + 1) continue;
      dist.set(n, d + 1);
      q.push(n);
    }
  }
  return Infinity;
}
