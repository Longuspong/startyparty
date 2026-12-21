import type { BoardDef, Space, SpaceType } from './types';

/**
 * Brett "Small Lake Island": eine Insel mit großem See in der Mitte, Wasserfall im Norden,
 * Marktstand im Westen, Strand im Südwesten, Steg im Südosten und Hummelbaum im Nordosten.
 * Ein Rundkurs (0–19, im Uhrzeigersinn) windet sich um den See. Der Hummelgang (20–24) zweigt bei Feld 5
 * am Markt ab, führt über eine Holzbrücke und einen Trampelpfad den Hügel hinauf und mündet bei Feld 15
 * am Hummelbaum wieder ein. Auf dem Außenweg liegt der Würfelshop (Feld 6), im Hummelgang die Schummelhummel (Feld 23).
 */
const MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'shop', 'item', 'plus', 'minus',
  'plus', 'duel', 'plus', 'minus', 'item', 'plus', 'event', 'plus', 'duel', 'plus',
];
const SHORTCUT: SpaceType[] = ['minus', 'item', 'plus', 'bee', 'minus'];
const TROPHY_SPOTS = new Set([4, 8, 12, 17, 22, 1]);
/** So weit darf ein einzelner Hüpfer höchstens gehen (Welt); längere Wege bekommen Zwischenhüpfer */
const HOP = 2.45;

type P2 = [number, number];
/** Weiche Kurve (Catmull-Rom) durch die Stützpunkte, fein abgetastet */
function curve(ctrl: P2[]): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let k = 0; k < 12; k++) {
      const t = k / 12;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}
/** Punkt bei Bogenlänge-Anteil t (0–1) auf der Kurve */
function along(poly: P2[], t: number): P2 {
  const len: number[] = [0];
  for (let i = 1; i < poly.length; i++) len.push(len[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const want = t * len[len.length - 1];
  let i = 1;
  while (i < poly.length - 1 && len[i] < want) i++;
  const u = (want - len[i - 1]) / (len[i] - len[i - 1] || 1);
  return [poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * u, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * u];
}
function arcLen(poly: P2[]) {
  let l = 0;
  for (let i = 1; i < poly.length; i++) l += Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
  return l;
}
const toBoard = ([x, z]: P2): P2 => [Math.round(x * 50 + 500), Math.round(z * 50 + 500)];

/**
 * Verteilt n Felder gleichmäßig auf eine Kurve (das erste liegt am Anfang, das Ende gehört schon zum nächsten Feld)
 * und liefert je Feld die Wegpunkte bis zum nächsten.
 */
function lay(ctrl: P2[], n: number) {
  const poly = curve(ctrl);
  const pos: P2[] = [];
  const via: P2[][] = [];
  for (let k = 0; k < n; k++) {
    pos.push(along(poly, k / n));
    const a = k / n;
    const b = (k + 1) / n;
    const seg = arcLen(poly) / n;
    const hops = Math.ceil(seg / HOP - 0.08);
    via.push(Array.from({ length: hops - 1 }, (_, j) => toBoard(along(poly, a + ((b - a) * (j + 1)) / hops))));
  }
  return { pos, via };
}

function buildLake(): BoardDef {
  // Rundweg in drei Stücken: Start → Markt (0–5), Markt → Hummelbaum über den Norden (5–15), Hummelbaum → Start über den Steg (15–20)
  const START: P2 = [0.2, 7.1];
  const FORK: P2 = [-6.5, 0.9];
  const HIVE: P2 = [5.9, -5.2];
  const west = lay([START, [-1.6, 7.5], [-3.6, 6.9], [-5.2, 5.4], [-5.8, 3.4], [-6.0, 2.0], FORK], 5);
  const north = lay(
    [FORK, [-7.3, -0.9], [-7.0, -3.0], [-5.6, -4.9], [-3.8, -5.6], [-2.6, -7.0], [-0.8, -7.5], [0.9, -6.7], [2.4, -6.4], [3.6, -7.6], [5.0, -7.0], HIVE],
    10,
  );
  const east = lay([HIVE, [7.0, -3.6], [6.4, -1.7], [7.2, 0.3], [6.8, 2.4], [5.3, 3.6], [4.4, 5.4], [2.6, 6.3], START], 5);
  const ring = [...west.pos, ...north.pos, ...east.pos];
  const ringVia = [...west.via, ...north.via, ...east.via];
  const spaces: Space[] = MAIN.map((type, i) => {
    const [x, y] = toBoard(ring[i]);
    return { id: i, x, y, type, next: [(i + 1) % MAIN.length], via: [ringVia[i]] };
  });
  // Hummelgang: über die Brücke am Markt, dann als Trampelpfad schräg den Hügel hinauf
  // Erst mit zwei Hüpfern über die Brücke, dann gleichmäßig den Hang hinauf
  const cut = lay([[-2.5, -0.1], [-0.8, -1.1], [1.1, -2.2], [2.8, -3.3], [4.3, -4.4], HIVE], 5);
  SHORTCUT.forEach((type, j) => {
    const id = MAIN.length + j;
    const [x, y] = toBoard(cut.pos[j]);
    spaces.push({ id, x, y, type, next: [j === SHORTCUT.length - 1 ? 15 : id + 1], via: [cut.via[j]], dirt: true });
  });
  spaces[5].next = [6, 20];
  spaces[5].via = [ringVia[5], [toBoard([-4.5, 0.5])]];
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
    // Großer See: oben das Becken unter dem Wasserfall, links der Kanal unter der Brücke, unten und rechts der Seerosenteich
    ponds: [
      { x: -1.7, z: -3.7, rx: 2.7, rz: 1.45 },
      { x: -3.7, z: -2.7, rx: 1.2, rz: 1.1 },
      { x: -4.3, z: -0.5, rx: 1.05, rz: 1.9 },
      { x: -3.3, z: 1.7, rx: 1.3, rz: 1.1 },
      { x: -0.7, z: 3.0, rx: 3.3, rz: 1.75 },
      { x: 2.5, z: 1.0, rx: 2.0, rz: 2.3 },
    ],
    paving: 'slabs',
    sands: [
      [-5.2, 7.6, 2.6],
      [-7.6, 5.6, 1.6],
    ],
    lands: [
      { x: 0, z: 0, rx: 9.0, rz: 8.7, area: 0 },
      { x: 6.2, z: 5.6, rx: 3.2, rz: 2.8, area: 0 },
      { x: -8.2, z: 0.6, rx: 2.2, rz: 3.2, area: 0 },
      { x: 6.4, z: -6.0, rx: 3.3, rz: 3.0, area: 0 },
      { x: -5.6, z: -6.2, rx: 3.4, rz: 2.9, area: 0 },
      { x: -5.0, z: 6.6, rx: 3.6, rz: 2.8, area: 0 },
      { x: 0.2, z: -8.4, rx: 3.2, rz: 1.8, area: 0 },
      { x: 1.2, z: 8.6, rx: 3.0, rz: 1.5, area: 0 },
    ],
    areas: [{ name: 'Small Lake Island', theme: 'classic' }],
    marks: [
      // Hummelnest unter dem großen Baum oben rechts
      { kind: 'bigtree', x: 7.9, z: -6.4 },
      { kind: 'hive', x: 7.6, z: -4.9, rot: -0.9 },
      // Marktstand links am Abzweig
      { kind: 'market', x: -8.6, z: 0.7, rot: Math.PI / 2 },
      // Wasserfall in das obere Becken
      { kind: 'waterfall', x: -1.6, z: -5.6 },
      // Steg mit Ruderboot unten rechts
      { kind: 'pier', x: 6.4, z: 6.9, rot: 0.75 },
      // Holzzaun am Hang zum Hummelbaum
      { kind: 'fence', x: 7.6, z: -2.6, rot: 0.25, len: 2.6 },
      { kind: 'fence', x: 3.9, z: -8.7, rot: 1.45, len: 2.2 },
    ],
    hint: 'Der Hummelgang führt über die Brücke und ist kürzer, hat aber mehr rote Felder (und die Schummelhummel). Außen liegt der Würfelshop.',
    hills: [
      // x, z (Welt), Radius, Höhe
      [-7.4, -6.6, 2.4, 1.4],
      [7.6, -6.8, 2.6, 1.2],
      [8.2, 2.0, 1.8, 0.8],
      [-2.2, -8.6, 2.0, 1.0],
      // Rücken zwischen den Becken, über den der Hummelgang läuft
      [1.4, -3.9, 1.6, 0.9],
    ],
  };
}

/**
 * Brett "Konfetti-Inseln": vier Inseln in den Ecken, im Uhrzeigersinn durch lange Brücken verbunden.
 * Unten links: Startbucht, oben links: Palmenhain (Wasserfall), oben rechts: Konfetti-Markt (Würfelshop),
 * unten rechts: Hummelhügel (Schummelhummel).
 * Jede Insel hat einen Abzweig nach innen zum Steg: Dort fährt für Konfetti eine Fähre zur gegenüberliegenden Insel.
 *
 * Rundkurs 0–31 (je Insel sieben Felder, dazwischen ein Brückenfeld), Wege zum Steg 32–43 (hin, Steg, zurück).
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
/** Felder je Insel */
const PER_ISLAND = 7;
/** Felder auf dem Weg zum Steg und zurück (je Insel: hin, zurück) */
const SPUR: [SpaceType, SpaceType][] = [
  ['plus', 'minus'],
  ['item', 'plus'],
  ['plus', 'event'],
  ['minus', 'plus'],
];
/**
 * Die vier Inseln liegen grob in den Ecken eines Quadrats (Startbucht unten links, Palmenhain oben links,
 * Konfetti-Markt oben rechts, Hummelhügel unten rechts), jede etwas anders groß und verschoben.
 * c: Mitte, inn/out: Richtung zur Brücke, über die man kommt bzw. geht, r: Größe
 */
const ARCH_ISLANDS: { c: P2; inn: P2; out: P2; r: number; lobes: [number, number, number][] }[] = [
  { c: [-8.1, 7.3], inn: [1, 0.2], out: [-0.15, -1], r: 4.8, lobes: [[2.3, 3.0, 2.4], [3.4, 2.9, 2.2], [1.4, 3.9, 1.9]] },
  { c: [-7.5, -7.7], inn: [-0.1, 1], out: [1, -0.2], r: 4.5, lobes: [[3.9, 3.1, 2.3], [3.0, 2.8, 2.0], [4.7, 3.3, 1.7]] },
  { c: [8.4, -7.1], inn: [-1, 0.15], out: [0.2, 1], r: 4.9, lobes: [[5.5, 3.0, 2.4], [4.5, 3.1, 2.0], [6.1, 3.8, 1.6]] },
  { c: [7.4, 8.0], inn: [0.15, -1], out: [-1, -0.1], r: 4.5, lobes: [[0.9, 3.0, 2.3], [-0.2, 2.9, 2.1], [1.6, 3.7, 1.8]] },
];

function buildArchipel(): BoardDef {
  const spaces: Space[] = [];
  const lands: BoardDef['lands'] = [];
  const blob = (x: number, z: number, r: number, area: number, rz = r) => lands.push({ x, z, rx: r, rz, area });
  const add = (p: P2, q: P2): P2 => [p[0] + q[0], p[1] + q[1]];
  const mul = (p: P2, k: number): P2 => [p[0] * k, p[1] * k];
  const dir = (a: number): P2 => [Math.cos(a), Math.sin(a)];
  const norm = (p: P2): P2 => mul(p, 1 / Math.hypot(p[0], p[1]));
  /** Gerade Verbindung mit so vielen Zwischenhüpfern wie nötig */
  const line = (a: P2, b: P2): P2[] => {
    const hops = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / HOP - 0.08);
    return Array.from({ length: hops - 1 }, (_, j) => toBoard([a[0] + ((b[0] - a[0]) * (j + 1)) / hops, a[1] + ((b[1] - a[1]) * (j + 1)) / hops]));
  };
  // Je Insel: der Weg kommt von der einen Brücke, schwingt im großen Bogen an der Außenseite entlang
  // und verlässt die Insel zur nächsten Brücke; die Innenseite (zur Meeresmitte) bleibt für den Steg frei.
  type R = { p: P2; area?: number; via: P2[] };
  const ring: R[] = [];
  const ends: { e: P2; x: P2 }[] = [];
  ARCH_ISLANDS.forEach((isl, i) => {
    const a0 = Math.atan2(isl.inn[1], isl.inn[0]);
    const a1 = Math.atan2(isl.out[1], isl.out[0]);
    let d = a1 - a0;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const long = d - Math.sign(d) * Math.PI * 2;
    const ctrl: P2[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const r = k === 0 || k === 8 ? isl.r - 0.25 : 3.25 + 0.32 * Math.sin(t * Math.PI * 3 + i * 1.7);
      ctrl.push(add(isl.c, mul(dir(a0 + long * t), r)));
    }
    const poly = curve(ctrl);
    const n = PER_ISLAND;
    const at = (k: number) => along(poly, (k + 0.5) / n);
    for (let k = 0; k < n; k++) {
      const via: P2[] = [];
      if (k < n - 1) {
        const seg = arcLen(poly) / n;
        const hops = Math.ceil(seg / HOP - 0.08);
        for (let j = 1; j < hops; j++) via.push(toBoard(along(poly, (k + 0.5 + j / hops) / n)));
      }
      ring.push({ p: at(k), area: i, via });
    }
    ends.push({ e: ctrl[0], x: ctrl[8] });
    // Brückenfeld mitten auf der Brücke zur nächsten Insel (Platz wird gleich ausgerechnet)
    ring.push({ p: [0, 0], via: [] });
    for (const p of poly.filter((_, j) => j % 6 === 0)) blob(p[0], p[1], 1.5, i);
    blob(isl.c[0], isl.c[1], isl.r * 0.82, i, isl.r * 0.74);
    for (const [ang, dd, rr] of isl.lobes) {
      const q = add(isl.c, mul(dir(ang), dd));
      blob(q[0], q[1], rr, i, rr * 0.8);
    }
  });
  const per = PER_ISLAND + 1;
  for (let i = 0; i < 4; i++) {
    const from = ends[i].x;
    const to = ends[(i + 1) % 4].e;
    const b = i * per + PER_ISLAND;
    const mid: P2 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    ring[b].p = mid;
    // letzte Insel-Feld → über den Brückenanfang zur Brückenmitte → zum ersten Feld der nächsten Insel
    const last = ring[b - 1].p;
    const next = ring[(b + 1) % ring.length].p;
    ring[b - 1].via = [...line(last, from), toBoard(from), ...line(from, mid)];
    ring[b].via = [...line(mid, to), toBoard(to), ...line(to, next)];
  }
  // Start in der Mitte der Startbucht: die Felder davor ans Ende
  const half = (PER_ISLAND - 1) / 2;
  const order = [...ring.slice(half), ...ring.slice(0, half)];
  order.forEach((r, i) => {
    const [x, y] = toBoard(r.p);
    spaces.push({ id: i, x, y, type: ARCH_RING[i], next: [(i + 1) % order.length], via: [r.via], area: r.area });
  });
  // Weg zum Steg: Abzweig beim Feld vor der Inselmitte, quer über die Insel zum Steg an der Innenseite, zurück zum Feld nach der Mitte
  const piers: number[] = [];
  for (let i = 0; i < 4; i++) {
    const isl = ARCH_ISLANDS[i];
    const mid = (i * per) % order.length;
    const fork = (mid + order.length - 1) % order.length;
    const back = (mid + 1) % order.length;
    const inward = norm(mul(isl.c, -1));
    const side: P2 = [-inward[1], inward[0]];
    const fp = order[fork].p;
    const s = (fp[0] - isl.c[0]) * side[0] + (fp[1] - isl.c[1]) * side[1] > 0 ? 1 : -1;
    const a1 = add(isl.c, add(mul(inward, 0.75), mul(side, 0.98 * s)));
    const pier = add(isl.c, mul(inward, isl.r - 0.7));
    const a2 = add(isl.c, add(mul(inward, 0.75), mul(side, -0.98 * s)));
    const id = spaces.length;
    const at = (p: P2) => toBoard(p);
    spaces.push({ id, x: at(a1)[0], y: at(a1)[1], type: SPUR[i][0], next: [id + 1], area: i, label: 'Zum Steg', via: [line(a1, pier)] });
    spaces.push({ id: id + 1, x: at(pier)[0], y: at(pier)[1], type: 'ferry', next: [id + 2], area: i, via: [line(pier, a2)] });
    spaces.push({ id: id + 2, x: at(a2)[0], y: at(a2)[1], type: SPUR[i][1], next: [back], area: i, via: [line(a2, order[back].p)] });
    spaces[fork].next = [mid, id];
    spaces[fork].via = [spaces[fork].via![0], line(fp, a1)];
    spaces[mid].label = 'Inselweg';
    piers.push(id + 1);
    blob(pier[0], pier[1], 1.4, i);
  }
  for (let i = 0; i < 4; i++) spaces[piers[i]].ferry = piers[(i + 2) % 4];
  for (const s of spaces) if (ARCH_TROPHY.has(s.id)) s.trophy = true;
  /** Punkt auf Insel i: Winkel (Grad, 0 = nach außen weg von der Meeresmitte) und Abstand zur Inselmitte */
  const spot = (i: number, deg: number, d: number): [number, number] => {
    const c = ARCH_ISLANDS[i].c;
    const a = Math.atan2(c[1], c[0]) + (deg * Math.PI) / 180;
    return [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
  };
  const extent = Math.max(...lands.map((l) => Math.hypot(l.x, l.z) + Math.max(l.rx, l.rz))) + 0.3;
  const [hx, hz] = spot(3, 0, 1.0);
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
    paving: 'pastel',
    // kleiner Teich unter dem Wasserfall im Palmenhain
    ponds: [{ ...xz(spot(1, 0, 1.0)), rx: 0.9, rz: 0.7 }],
    hint: `Am Steg fährt für 10 Konfetti eine Fähre zur gegenüberliegenden Insel.`,
    hills: [
      // Hummelhügel: Hügel mit dem Nest
      [hx, hz, 1.7, 1.3],
      // Palmenhain: Felsen hinter dem Wasserfall
      [...spot(1, 0, 2.2), 1.4, 1.0] as [number, number, number, number],
      [...spot(1, 60, 2.6), 1.3, 0.7] as [number, number, number, number],
    ],
    marks: [
      { kind: 'hive', x: hx, z: hz },
      { kind: 'market', ...xz(spot(2, -25, 1.1)), rot: 0.4 },
      { kind: 'tent', ...xz(spot(2, 30, 1.2)), rot: -0.2 },
      { kind: 'waterfall', ...xz(spot(1, 0, 1.9)), rot: Math.atan2(-ARCH_ISLANDS[1].c[0], -ARCH_ISLANDS[1].c[1]) },
      { kind: 'umbrella', ...xz(spot(0, -30, 1.2)) },
      { kind: 'umbrella', ...xz(spot(0, 35, 1.0)) },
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
