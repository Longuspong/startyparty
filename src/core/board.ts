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
/** Felder je Insel und mittlerer Radius des Rundgangs (Welt) */
const PER_ISLAND = 7;
const RING_R = 11.1;
/** Abstand der Felder auf einer Insel (Welt) */
const GAP = 2.25;
/** Felder auf dem Weg zum Steg und zurück (je Insel: hin, zurück) */
const SPUR: [SpaceType, SpaceType][] = [
  ['plus', 'minus'],
  ['item', 'plus'],
  ['plus', 'event'],
  ['minus', 'plus'],
];

function buildArchipel(): BoardDef {
  const toB = (v: number) => Math.round(500 + v * 50);
  const deg = Math.PI / 180;
  const spaces: Space[] = [];
  const half = (PER_ISLAND - 1) / 2;
  const step = GAP / RING_R;
  /** Kein perfekter Kreis: der Radius schwankt, auf den Inseln schlängelt sich der Weg */
  const radius = (th: number, k: number | null, i: number) =>
    RING_R + 0.55 * Math.sin(3 * th + 0.6) + 0.35 * Math.cos(5 * th + 1.3) + (k === null ? 0 : 0.55 * Math.sin(k * 1.4 + i * 1.9) * (1 - Math.abs(k) / (half + 1)));
  const pos = (th: number, r: number) => ({ x: Math.cos(th) * r, z: Math.sin(th) * r });
  // Ringfelder: Insel i liegt bei 90° + 90°·i (Süden, Westen, Norden, Osten), dazwischen je ein Brückenfeld
  const ring: { x: number; z: number; th: number; area: number | undefined }[] = [];
  for (let i = 0; i < 4; i++) {
    const A = Math.PI / 2 + (i * Math.PI) / 2;
    for (let k = -half; k <= half; k++) {
      const th = A + k * step;
      ring.push({ ...pos(th, radius(th, k, i)), th, area: i });
    }
    const tb = A + Math.PI / 4;
    ring.push({ ...pos(tb, radius(tb, null, i)), th: tb, area: undefined });
  }
  // Start in der Mitte der Startbucht: die Felder davor ans Ende
  const order = [...ring.slice(half), ...ring.slice(0, half)];
  const per = PER_ISLAND + 1;
  order.forEach((r, i) => {
    spaces.push({ id: i, x: toB(r.x), y: toB(r.z), type: ARCH_RING[i], next: [(i + 1) % order.length], area: r.area });
  });
  const lands: BoardDef['lands'] = [];
  const blob = (x: number, z: number, r: number, area: number) => lands.push({ x, z, rx: r, rz: r, area });
  const out = (p: { x: number; z: number }, d: number) => {
    const l = Math.hypot(p.x, p.z);
    return { x: p.x + (p.x / l) * d, z: p.z + (p.z / l) * d };
  };
  // Land: um jedes Inselfeld ein Kreis, nach außen etwas Platz für Deko; die Enden schmal (Brücken)
  order.forEach((r, i) => {
    if (r.area === undefined) return;
    const k = ((i - r.area * per + half + order.length) % order.length) - half;
    const tip = Math.abs(k) === half;
    const o = out(r, 0.4);
    blob(o.x, o.z, tip ? 1.3 : 2.3, r.area);
    if (!tip) {
      const o2 = out(r, 1.7);
      blob(o2.x, o2.z, 1.75, r.area);
    }
  });
  // Weg zum Steg: Abzweig beim Feld vor der Inselmitte, hin, Steg am Innenufer, zurück zum Feld nach der Mitte
  const piers: number[] = [];
  for (let i = 0; i < 4; i++) {
    const mid = (i * per) % order.length;
    const fork = (mid + order.length - 1) % order.length;
    const back = (mid + 1) % order.length;
    const c = order[mid];
    const rc = Math.hypot(c.x, c.z);
    const thL = order[fork].th + (c.th - order[fork].th) * 0.25;
    const thR = order[back].th + (c.th - order[back].th) * 0.25;
    const a1 = pos(thL, rc - 2.2);
    const pier = pos(c.th, rc - 3.9);
    const a2 = pos(thR, rc - 2.2);
    const id = spaces.length;
    spaces.push({ id, x: toB(a1.x), y: toB(a1.z), type: SPUR[i][0], next: [id + 1], area: i, label: 'Zum Steg' });
    spaces.push({ id: id + 1, x: toB(pier.x), y: toB(pier.z), type: 'ferry', next: [id + 2], area: i });
    spaces.push({ id: id + 2, x: toB(a2.x), y: toB(a2.z), type: SPUR[i][1], next: [back], area: i });
    spaces[fork].next = [mid, id];
    spaces[mid].label = 'Inselweg';
    piers.push(id + 1);
    blob(a1.x, a1.z, 1.9, i);
    blob(a2.x, a2.z, 1.9, i);
    blob((a1.x + a2.x) / 2, (a1.z + a2.z) / 2, 1.9, i);
    blob(pier.x, pier.z, 1.25, i);
  }
  for (let i = 0; i < 4; i++) spaces[piers[i]].ferry = piers[(i + 2) % 4];
  for (const s of spaces) if (ARCH_TROPHY.has(s.id)) s.trophy = true;
  /** Punkt außen neben einem Ringfeld (für Hügel und Wahrzeichen) */
  const beside = (id: number, d: number, shift = 0): [number, number] => {
    const r = order[id];
    const th = r.th + shift * deg;
    const rr = Math.hypot(r.x, r.z) + d;
    return [Math.cos(th) * rr, Math.sin(th) * rr];
  };
  const [hx, hz] = beside(24, 2.0, -2);
  const [mx, mz] = beside(17, 2.0, 2);
  const [m2x, m2z] = beside(14, 2.0, -3);
  const extent = Math.max(...lands.map((l) => Math.hypot(l.x, l.z) + l.rx)) + 0.3;
  return {
    id: 'konfetti',
    name: 'Konfetti-Inseln',
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    lands,
    areas: ARCH_AREAS,
    extent,
    hint: `Am Steg fährt für 10 Konfetti eine Fähre zur gegenüberliegenden Insel.`,
    hills: [
      // Hummelhügel: großer Hügel mit dem Nest
      [hx, hz, 2.3, 1.9],
      [...beside(21, 1.9), 1.4, 0.8] as [number, number, number, number],
      // Palmenhain: kleine Kuppen
      [...beside(6, 2.0), 1.5, 0.8] as [number, number, number, number],
      [...beside(10, 2.0), 1.3, 0.6] as [number, number, number, number],
      // Startbucht: Düne
      [...beside(2, 2.0), 1.4, 0.4] as [number, number, number, number],
    ],
    marks: [
      { kind: 'hive', x: hx, z: hz },
      { kind: 'market', x: mx, z: mz, rot: 0.1 },
      { kind: 'tent', x: m2x, z: m2z, rot: -0.2 },
      { kind: 'umbrella', ...xz(beside(30, 1.9)) },
      { kind: 'umbrella', ...xz(beside(3, 1.9)) },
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
