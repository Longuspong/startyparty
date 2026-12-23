import type { BoardDef, Space, SpaceType, Stop } from './types';

/**
 * Brett "Small Lake Island": eine Insel mit großem See in der Mitte, Wasserfall im Norden,
 * Marktstand im Westen, Strand im Südwesten, Steg im Südosten und Hummelbaum im Nordosten.
 * Ein Rundkurs (0–19, im Uhrzeigersinn) windet sich um den See. Der Hummelgang (20–24) zweigt bei Feld 5
 * am Markt ab, führt über eine Holzbrücke und einen Trampelpfad den Hügel hinauf und mündet bei Feld 15
 * am Hummelbaum wieder ein. Am Außenweg steht der Souvenirladen (zwischen Feld 6 und 7), am Hummelbaum der Stand der Schummelhummel (hinter Feld 15,
 * dort kommen beide Wege vorbei).
 */
const MAIN: SpaceType[] = [
  'start', 'plus', 'plus', 'event', 'plus', 'minus', 'plus', 'plus', 'item', 'minus',
  'plus', 'duel', 'plus', 'minus', 'item', 'plus', 'event', 'plus', 'duel', 'plus',
];
const SHORTCUT: SpaceType[] = ['minus', 'item', 'plus', 'event', 'minus'];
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
const toWorld = ([x, y]: readonly number[]): P2 => [(x - 500) / 50, (y - 500) / 50];

/**
 * Stand als Halt auf dem Weg von Feld from zum nächsten: Haltepunkt in der Wegmitte, der Stand daneben
 * auf der Seite, die näher an toward liegt (Weltkoordinaten). what: Souvenirladen oder Schummelhummel.
 */
function placeStop(b: BoardDef, what: 'shop' | 'bee', from: number, toward: P2, dist = 1.75) {
  const a = b.spaces[from];
  const to = a.next[0];
  const via = (a.via?.[0] ?? []).map((v) => toWorld([v[0], v[1]]));
  const pts: P2[] = [toWorld([a.x, a.y]), ...via, toWorld([b.spaces[to].x, b.spaces[to].y])];
  // Ungerade Zahl an Zwischenhüpfern: auf dem mittleren halten, sonst zwischen den beiden mittleren Punkten
  let at: P2;
  let hop: number;
  if (via.length % 2) {
    hop = (via.length - 1) / 2;
    at = via[hop];
  } else {
    const k = via.length / 2;
    at = [(pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2];
    hop = -1;
  }
  // Wegrichtung am Haltepunkt
  const p0 = hop >= 0 ? pts[hop] : pts[via.length / 2];
  const p1 = hop >= 0 ? pts[hop + 2] : pts[via.length / 2 + 1];
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  let n: P2 = [-(p1[1] - p0[1]) / len, (p1[0] - p0[0]) / len];
  const side = (q: P2) => Math.hypot(at[0] + q[0] - toward[0], at[1] + q[1] - toward[1]);
  if (side([-n[0], -n[1]]) < side(n)) n = [-n[0], -n[1]];
  const x = at[0] + n[0] * dist;
  const z = at[1] + n[1] * dist;
  const rot = Math.atan2(-n[0], -n[1]);
  const stop: Stop = { from, to, at: toBoard(at), hop, x, z, rot };
  b[what] = stop;
  b.marks.push({ kind: what === 'shop' ? 'market' : 'hive', x, z, rot });
}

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
  const lake: BoardDef = {
    id: 'insel',
    name: 'Small Lake Island',
    rounds: 10,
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
      { x: -8.4, z: 0.2, rx: 2.4, rz: 3.6, area: 0 },
      { x: 6.4, z: -6.0, rx: 3.3, rz: 3.0, area: 0 },
      // Platz für den Stand der Hummel
      { x: 8.1, z: -4.2, rx: 2.3, rz: 1.9, area: 0 },
      { x: -5.6, z: -6.2, rx: 3.4, rz: 2.9, area: 0 },
      { x: -5.0, z: 6.6, rx: 3.6, rz: 2.8, area: 0 },
      { x: 0.2, z: -8.4, rx: 3.2, rz: 1.8, area: 0 },
      { x: 1.2, z: 8.6, rx: 3.0, rz: 1.5, area: 0 },
    ],
    areas: [{ name: 'Small Lake Island', theme: 'classic' }],
    marks: [
      // Hummelbaum oben rechts
      { kind: 'bigtree', x: 7.9, z: -6.4 },
      // Wasserfall ins obere Becken: schmal genug für das Ufer zwischen See und Weg
      { kind: 'waterfall', x: -0.9, z: -4.95, scale: 0.85 },
      // Steg mit Ruderboot unten rechts
      { kind: 'pier', x: 6.4, z: 6.9, rot: 0.75 },
      // Holzzaun am Hang zum Hummelbaum, außen am Weg entlang
      { kind: 'fence', x: 7.65, z: -2.2, rot: 1.42, len: 2.0 },
    ],
    hint: 'Der Hummelgang führt über die Brücke und ist kürzer, hat aber mehr rote Felder. Außen steht der Souvenirladen.',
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
  // Souvenirladen außen am Weg, kurz hinter dem Abzweig
  placeStop(lake, 'shop', 6, [-14, -2]);
  // Schummelhummel am Hummelbaum, wo Außenweg und Hummelgang wieder zusammenlaufen
  placeStop(lake, 'bee', 15, [12, -4], 1.6);
  return lake;
}

/**
 * Brett "Konfetti-Inseln": vier Inseln in den Ecken, im Uhrzeigersinn durch lange Brücken verbunden.
 * Unten links: Startbucht, oben links: Palmenhain (Wasserfall), oben rechts: Konfetti-Markt (Souvenirladen zwischen Feld 13 und 14),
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
  'plus', 'plus', 'item', 'event', 'minus', 'plus', 'minus', 'event',
  // Hummelhügel
  'plus', 'minus', 'item', 'plus', 'event', 'plus', 'duel', 'minus',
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
type Mark = BoardDef['marks'][number];
/**
 * Die vier Inseln liegen grob in den Ecken eines Quadrats (Startbucht unten links, Palmenhain oben links,
 * Konfetti-Markt oben rechts, Hummelhügel unten rechts). Jede hat ihre eigene Form und ihren eigenen Weg.
 * Alles in Inselkoordinaten (relativ zu c): path läuft von der ankommenden Brücke zur abgehenden,
 * spur ist der Weg zum Steg (hin, Steg, zurück), land sind Ellipsen [x, z, rx, rz].
 */
const ARCH_ISLANDS: {
  c: P2;
  path: P2[];
  spur: [P2, P2, P2];
  land: [number, number, number, number][];
  hills?: [number, number, number, number][];
  pond?: [number, number, number, number];
  marks?: Mark[];
}[] = [
  // Startbucht: breite, flache Bucht; der Weg wellt sich am Strand entlang und biegt dann nach Norden
  {
    c: [-8.6, 7.8],
    path: [[5.5, -0.4], [3.7, 1.2], [1.4, 2.1], [-0.9, 1.5], [-3.2, 2.3], [-5.3, 1.3], [-5.4, -1.0], [-3.6, -2.4], [-2.3, -4.0]],
    spur: [[1.0, -0.4], [3.0, -2.6], [-1.6, -0.6]],
    land: [[0, 0.5, 6.6, 4.0], [-3.6, -1.6, 2.8, 2.6], [3.2, -1.6, 2.6, 2.0], [6.4, 0.9, 1.6, 1.1], [-7.0, 0.3, 2.1, 1.9]],
    marks: [
      { kind: 'hut', x: -7.2, z: 0.3, rot: 1.4 },
      { kind: 'umbrella', x: 3.0, z: 3.0 },
      { kind: 'umbrella', x: -1.8, z: 3.5 },
      { kind: 'castle', x: 0.6, z: 3.4 },
    ],
  },
  // Palmenhain: schmale, hohe Felseninsel; Serpentinen hinauf, oben ein Wasserfall in einen Teich
  {
    c: [-7.4, -8.0],
    path: [[-0.4, 4.7], [-2.4, 3.7], [-3.6, 1.6], [-2.8, -0.6], [-0.8, -1.2], [1.4, -0.6], [2.6, -2.4], [1.4, -4.4], [3.2, -4.9], [4.6, -3.2]],
    spur: [[-1.4, 1.5], [1.6, 3.4], [2.7, 1.4]],
    land: [[-0.4, 0, 3.7, 5.4], [1.8, -2.8, 2.6, 2.4], [1.6, 2.4, 2.2, 2.0], [-2.4, 2.8, 1.9, 1.8], [-2.6, -3.4, 2.2, 2.0]],
    hills: [[-3.6, -4.2, 2.0, 1.8], [-4.0, -2.2, 1.2, 0.8]],
    pond: [-2.0, -2.9, 0.95, 0.75],
    marks: [
      { kind: 'waterfall', x: -2.9, z: -3.8, rot: 0.6, scale: 1.2 },
      { kind: 'ruin', x: 0.5, z: -2.6, rot: 0.2, scale: 0.8 },
    ],
  },
  // Konfetti-Markt: große, eckige Insel; der Weg läuft einmal um den Marktplatz in der Mitte
  {
    c: [8.9, -7.6],
    path: [[-5.0, 0.4], [-3.6, -0.7], [-3.5, -3.0], [-1.2, -3.9], [1.3, -3.9], [3.6, -3.2], [3.9, -0.9], [3.7, 1.5], [2.3, 3.5], [0.3, 4.8]],
    spur: [[-0.6, -1.6], [-3.4, 3.2], [0.8, 1.0]],
    land: [[-2.5, -1.9, 2.9, 2.9], [2.1, -1.9, 2.9, 2.9], [2.1, 1.9, 2.9, 2.7], [-2.1, 2.1, 2.7, 2.7], [0, 0, 3.2, 3.2], [5.2, -2.0, 1.5, 1.6]],
    marks: [
      { kind: 'tent', x: 1.5, z: -2.0, rot: 0.2 },
      { kind: 'tent', x: -1.3, z: 3.8, rot: -0.4 },
      { kind: 'umbrella', x: 5.0, z: -2.0 },
    ],
  },
  // Hummelhügel: lange Insel schräg nach Südosten; außen der große Hügel mit dem Nest
  {
    c: [7.4, 8.3],
    path: [[0.6, -4.8], [2.3, -3.0], [3.4, -0.8], [2.8, 1.6], [0.8, 2.6], [-1.4, 2.6], [-3.4, 1.9], [-4.9, 0.4]],
    spur: [[1.0, -0.8], [-2.6, -2.8], [-0.9, 0.5]],
    land: [[0, 0, 4.6, 4.0], [3.2, 3.2, 3.2, 2.8], [5.0, 5.0, 2.2, 1.9], [-2.4, -2.2, 2.0, 1.9]],
    hills: [[4.5, 4.1, 2.9, 1.5], [5.4, 5.4, 1.4, 0.8]],
  },
];

function buildArchipel(): BoardDef {
  const spaces: Space[] = [];
  const lands: BoardDef['lands'] = [];
  const add = (p: P2, q: P2): P2 => [p[0] + q[0], p[1] + q[1]];
  /** Gerade Verbindung mit so vielen Zwischenhüpfern wie nötig */
  const line = (a: P2, b: P2): P2[] => {
    const hops = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / HOP - 0.08);
    return Array.from({ length: hops - 1 }, (_, j) => toBoard([a[0] + ((b[0] - a[0]) * (j + 1)) / hops, a[1] + ((b[1] - a[1]) * (j + 1)) / hops]));
  };
  type R = { p: P2; area?: number; via: P2[] };
  const ring: R[] = [];
  const ends: { e: P2; x: P2 }[] = [];
  const hills: BoardDef['hills'] = [];
  const marks: Mark[] = [];
  const ponds: NonNullable<BoardDef['ponds']> = [];
  ARCH_ISLANDS.forEach((isl, i) => {
    const ctrl = isl.path.map((p) => add(isl.c, p));
    const poly = curve(ctrl);
    const n = PER_ISLAND;
    const seg = arcLen(poly) / n;
    for (let k = 0; k < n; k++) {
      const via: P2[] = [];
      if (k < n - 1) {
        const hops = Math.ceil(seg / HOP - 0.08);
        for (let j = 1; j < hops; j++) via.push(toBoard(along(poly, (k + 0.5 + j / hops) / n)));
      }
      ring.push({ p: along(poly, (k + 0.5) / n), area: i, via });
    }
    ends.push({ e: ctrl[0], x: ctrl[ctrl.length - 1] });
    // Brückenfeld mitten auf der Brücke zur nächsten Insel (Platz wird gleich ausgerechnet)
    ring.push({ p: [0, 0], via: [] });
    for (const p of poly.filter((_, j) => j % 6 === 0)) lands.push({ x: p[0], z: p[1], rx: 1.45, rz: 1.45, area: i });
    for (const [x, z, rx, rz] of isl.land) lands.push({ x: isl.c[0] + x, z: isl.c[1] + z, rx, rz, area: i });
    for (const [x, z, r, h] of isl.hills ?? []) hills.push([isl.c[0] + x, isl.c[1] + z, r, h]);
    for (const m of isl.marks ?? []) marks.push({ ...m, x: isl.c[0] + m.x, z: isl.c[1] + m.z });
    if (isl.pond) ponds.push({ x: isl.c[0] + isl.pond[0], z: isl.c[1] + isl.pond[1], rx: isl.pond[2], rz: isl.pond[3] });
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
  // Weg zum Steg: Abzweig beim Feld vor der Inselmitte, hin, Steg an der Innenseite, zurück zum Feld nach der Mitte
  const piers: number[] = [];
  for (let i = 0; i < 4; i++) {
    const isl = ARCH_ISLANDS[i];
    const mid = (i * per) % order.length;
    const fork = (mid + order.length - 1) % order.length;
    const back = (mid + 1) % order.length;
    const [a1, pier, a2] = isl.spur.map((p) => add(isl.c, p));
    const id = spaces.length;
    const at = (p: P2) => toBoard(p);
    spaces.push({ id, x: at(a1)[0], y: at(a1)[1], type: SPUR[i][0], next: [id + 1], area: i, label: 'Zum Steg', via: [line(a1, pier)] });
    spaces.push({ id: id + 1, x: at(pier)[0], y: at(pier)[1], type: 'ferry', next: [id + 2], area: i, via: [line(pier, a2)] });
    spaces.push({ id: id + 2, x: at(a2)[0], y: at(a2)[1], type: SPUR[i][1], next: [back], area: i, via: [line(a2, order[back].p)] });
    spaces[fork].next = [mid, id];
    spaces[fork].via = [spaces[fork].via![0], line(order[fork].p, a1)];
    spaces[mid].label = 'Inselweg';
    piers.push(id + 1);
    for (const p of [a1, a2]) lands.push({ x: p[0], z: p[1], rx: 1.4, rz: 1.4, area: i });
    lands.push({ x: pier[0], z: pier[1], rx: 1.4, rz: 1.4, area: i });
  }
  for (let i = 0; i < 4; i++) spaces[piers[i]].ferry = piers[(i + 2) % 4];
  for (const s of spaces) if (ARCH_TROPHY.has(s.id)) s.trophy = true;
  const extent = Math.max(...lands.map((l) => Math.hypot(l.x, l.z) + Math.max(l.rx, l.rz))) + 0.3;
  const arch: BoardDef = {
    id: 'konfetti',
    name: 'Konfetti-Inseln',
    rounds: 15,
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    lands,
    areas: ARCH_AREAS,
    extent,
    paving: 'pastel',
    ponds,
    hint: `Am Steg fährt für 10 Konfetti eine Fähre zur gegenüberliegenden Insel.`,
    hills,
    marks,
  };
  // Souvenirladen zwischen den beiden blauen Feldern am Marktplatz, der Stand zur Inselmitte hin
  placeStop(arch, 'shop', 13, ARCH_ISLANDS[2].c, 1.5);
  // Schummelhummel am Fuß des Hummelhügels
  placeStop(arch, 'bee', 23, [14, 14]);
  return arch;
}

/**
 * Brett "Riesentorte": eine Festwiese mit einer dreistöckigen Torte in der Mitte.
 * Außen läuft ein Rundweg (0–17, im Uhrzeigersinn, Start unten). Bei Feld 4 geht es über die
 * Sahnetreppe auf die Torte: einmal ganz rund um die erste Etage (18–23), über eine Treppe auf die zweite
 * und dort wieder ganz rund herum (24–27), dann über die Wendelrampe hinauf zum Pokal (28, fest).
 * Vom Gipfel führt die Brücke nach unten (am Ende eine Rutsche) zurück zum Start; beide Etagenwege
 * laufen unter ihr durch. Auf den Sahnetupfern kann man Schnapp-Kirschen pflanzen: Wer genau auf der
 * Kirsche eines anderen landet, gibt dem Besitzer einen Pokal.
 */
const CAKE_RING: SpaceType[] = [
  'start', 'plus', 'minus', 'event', 'plus', 'item', 'plus', 'duel', 'plus',
  'cream', 'minus', 'event', 'plus', 'item', 'plus', 'plus', 'cream', 'minus',
];
/** Festzelte: neben welchem Feld des Rundwegs, Abstand zur Mitte */
const CAKE_TENTS: P2[] = [[7, 8.8], [11, 8.8]];
/** Erste Etage, einmal ganz rund herum (Winkel in Grad, 380 = 20 nach einer vollen Runde) */
const CAKE_T1: [SpaceType, number][] = [['plus', 90], ['cream', 150], ['plus', 210], ['cream', 270], ['event', 340], ['cream', 380]];
/** Zweite Etage, wieder ganz rund herum */
const CAKE_T2: [SpaceType, number][] = [['cream', 45], ['minus', 135], ['cream', 225], ['plus', 315]];
const CAKE_FORK = 4;
const CAKE_JOIN = 0;
/** Etagen von unten nach oben: Radius und Höhe der Oberseite (die oberste ist der Gipfel mit dem Pokal) */
const CAKE_TIERS = [
  { r: 4.45, h: 0.9 },
  { r: 2.7, h: 1.8 },
  { r: 0.8, h: 3.5 },
];

function buildCake(): BoardDef {
  const [t1, t2, t3] = CAKE_TIERS;
  const deg = Math.PI / 180;
  /** Punkt auf einem Kreis um die Torte: Winkel 0 = unten (Start), dann im Uhrzeigersinn über links nach oben */
  const ringAt = (a: number, r: number): P2 => [-Math.sin(a) * r, Math.cos(a) * r];
  const ring: P2[] = CAKE_RING.map((_, i) => {
    const a = i * 20 * deg;
    return ringAt(a, 6.35 + Math.sin(a * 3 + 0.6) * 0.3);
  });
  const R1 = 3.55;
  const R2 = 1.95;
  const helix = { r: 0.98, w: 0.5, a0: 30 * deg, a1: 300 * deg, h0: 1.95, h1: 3.25 };
  const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const at = (p: P2, h?: number): [number, number, number?] => {
    const [x, y] = toBoard(p);
    return h === undefined ? [x, y] : [x, y, h];
  };
  /** Gerade Hüpfer von a nach b (Höhe aus dem Gelände) */
  const line = (a: P2, b: P2): [number, number, number?][] => {
    const hops = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / HOP - 0.08);
    return Array.from({ length: hops - 1 }, (_, j) => at(mix(a, b, (j + 1) / hops)));
  };
  /** Hüpfer auf einem Kreisbogen (Grad) in fester Höhe */
  const arc = (d0: number, d1: number, r: number, h: number): [number, number, number?][] => {
    const hops = Math.ceil((Math.abs(d1 - d0) * deg * r) / HOP - 0.08);
    return Array.from({ length: hops - 1 }, (_, j) => at(ringAt((d0 + ((d1 - d0) * (j + 1)) / hops) * deg, r), h));
  };
  /** Wo kreuzt die Strecke a → b den Rand einer Etage (Radius r)? */
  const rim = (a: P2, b: P2, r: number): P2 => {
    let lo = 0;
    let hi = 1;
    const out = Math.hypot(a[0], a[1]) > r;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (Math.hypot(...mix(a, b, m)) > r === out) lo = m;
      else hi = m;
    }
    return mix(a, b, hi);
  };
  const spaces: Space[] = ring.map((p, i) => {
    const [x, y] = toBoard(p);
    const n = (i + 1) % ring.length;
    return { id: i, x, y, type: CAKE_RING[i], next: [n], via: [line(p, ring[n])] };
  });
  const lv1 = CAKE_T1.map(([, d]) => ringAt(d * deg, R1));
  const lv2 = CAKE_T2.map(([, d]) => ringAt(d * deg, R2));
  const peak: P2 = [0, 0];
  const down = ring[CAKE_JOIN];
  const first = ring.length;
  const add = (p: P2, type: SpaceType, via: [number, number, number?][]) => {
    const id = spaces.length;
    const [x, y] = toBoard(p);
    spaces.push({ id, x, y, type, next: [id + 1], via: [via] });
    return spaces[id];
  };
  // Etage 1: Bögen, der letzte führt unter der Brücke durch; dann die Treppe hinauf
  CAKE_T1.forEach(([type, d], k) => {
    const last = k === CAKE_T1.length - 1;
    add(lv1[k], type, last ? line(lv1[k], lv2[0]) : arc(d, CAKE_T1[k + 1][1], R1, t1.h));
  });
  // Etage 2: Bögen; vom letzten Feld unter der Brücke durch und die Wendelrampe hinauf zum Gipfel
  const steps = 4;
  const spiral: [number, number, number?][] = [
    ...arc(CAKE_T2[3][1], 360, R2, t2.h),
    at(ringAt(360 * deg, R2), t2.h),
    ...Array.from({ length: steps }, (_, j) => {
      const u = j / (steps - 1);
      return at(ringAt(helix.a0 + (helix.a1 - helix.a0) * u, helix.r), helix.h0 + (helix.h1 - helix.h0) * u);
    }),
  ];
  CAKE_T2.forEach(([type, d], k) => {
    const last = k === CAKE_T2.length - 1;
    const sp = add(lv2[k], type, last ? spiral : arc(d, CAKE_T2[k + 1][1], R2, t2.h));
    if (last) sp.track = true;
  });
  // Gipfel mit dem Pokal; die Brücke nach unten: erst sanft über beide Etagenwege, dann als Rutsche
  const bridge: [number, number, number][] = [
    [...ringAt(0, t3.r - 0.08), t3.h],
    [...ringAt(0, 4.0), 2.2],
    [...down, 0],
  ];
  const bridgeH = (r: number) => {
    const pts = bridge.map(([x, z, h]) => [Math.hypot(x, z), h]);
    for (let i = 1; i < pts.length; i++)
      if (r <= pts[i][0]) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (r - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0]);
    return 0;
  };
  const len = Math.hypot(...down);
  const hops = Math.ceil(len / HOP - 0.08);
  const slideVia = Array.from({ length: hops - 1 }, (_, j) => {
    const r = (len * (j + 1)) / hops;
    return at(ringAt(0, r), bridgeH(r));
  });
  const top = add(peak, 'plus', slideVia);
  top.next = [CAKE_JOIN];
  top.track = true;
  top.trophy = true;
  const trophyId = top.id;
  spaces[CAKE_FORK].next = [CAKE_FORK + 1, first];
  spaces[CAKE_FORK].via = [spaces[CAKE_FORK].via![0], line(ring[CAKE_FORK], lv1[0])];
  spaces[CAKE_FORK + 1].label = 'Außen herum';
  spaces[first].label = 'Auf die Torte';
  const up = ring[CAKE_FORK];
  const l1end = lv1[lv1.length - 1];
  const ramps: [number, number, number, number, number, number][] = [
    [...up, ...rim(up, lv1[0], t1.r), 0, t1.h],
    [...l1end, ...rim(l1end, lv2[0], t2.r), t1.h, t2.h],
  ];
  // Festwiese: große, leicht wellige Insel
  const lands: BoardDef['lands'] = [{ x: 0, z: 0, rx: 8.4, rz: 8.4, area: 0 }];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + 0.3;
    lands.push({ x: Math.cos(a) * 7.0, z: Math.sin(a) * 7.0, rx: 2.6 + (k % 3) * 0.4, rz: 2.4 + ((k + 1) % 3) * 0.4, area: 0 });
  }
  // Unter den Zelten reicht die Wiese etwas weiter hinaus
  for (const [i, r] of CAKE_TENTS) {
    const [x, z] = ringAt(i * 20 * deg, r);
    lands.push({ x, z, rx: 1.8, rz: 1.8, area: 0 });
  }
  /** Wahrzeichen außen neben einem Feld des Rundwegs */
  const beside = (i: number, r: number) => ringAt(i * 20 * deg, r);
  const mk = (kind: BoardDef['marks'][number]['kind'], i: number, r: number, rot?: number) => {
    const [x, z] = beside(i, r);
    return { kind, x, z, rot: rot ?? Math.atan2(-x, -z) };
  };
  const cakeBoard: BoardDef = {
    id: 'torte',
    name: 'Riesentorte',
    rounds: 20,
    w: 1000,
    h: 1000,
    start: 0,
    spaces,
    lands,
    areas: [{ name: 'Riesentorte', theme: 'cake' }],
    extent: 9.6,
    paving: 'pastel',
    cake: { x: 0, z: 0, r: t1.r, h: t3.h, tiers: CAKE_TIERS, ramps, bridge, helix },
    fixedTrophy: trophyId,
    hint: 'Einmal ganz rund um jede Etage und die Wendelrampe hinauf geht es zum Pokal, dort lauern aber die meisten Schnapp-Kirschen. Ist der Pokal weg, kommt erst nach einer vollen Runde ein neuer.',
    hills: [],
    marks: [
      ...CAKE_TENTS.map(([i, r]) => mk('tent', i, r)),
      mk('umbrella', 17, 8.1),
      mk('umbrella', 12.5, 8.2),
    ],
  };
  // Souvenirladen außen am Rundweg zwischen zwei blauen Feldern
  placeStop(cakeBoard, 'shop', 14, beside(14.5, 14));
  // Schummelhummel außen herum: Wer nicht auf die Torte klettert, kommt dafür an ihr und am Laden vorbei.
  // (Am gemeinsamen Stück hinter dem Start kam jeder fast jede Runde vorbei, das waren zu viele Diebstähle.)
  placeStop(cakeBoard, 'bee', 8, beside(8.5, 14));
  return cakeBoard;
}

/**
 * Höhe des Bodens (über der Ebene) an einer Stelle in Weltkoordinaten: auf einer Tortenetage deren Höhe,
 * auf einer Treppe anteilig, sonst 0. (Brücke und Wendelrampe tragen ihre Höhe in den Wegpunkten.)
 */
export function levelAt(b: BoardDef, x: number, z: number): number {
  const c = b.cake;
  if (!c) return 0;
  const d = Math.hypot(x - c.x, z - c.z);
  let best = 0;
  for (const t of c.tiers) if (d <= t.r + 0.02) best = Math.max(best, t.h);
  for (const [ax, az, bx, bz, h0, h1] of c.ramps) {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = ((x - ax) * dx + (z - az) * dz) / len2;
    if (t < -0.05 || t > 1.02) continue;
    const side = Math.abs((x - ax) * dz - (z - az) * dx) / Math.sqrt(len2);
    if (side < 0.85) best = Math.max(best, h0 + (h1 - h0) * Math.max(0, Math.min(1, t)));
  }
  return best;
}

/** Bodenhöhe eines Feldes (Brettkoordinaten) */
export function spaceLevel(b: BoardDef, id: number) {
  const sp = b.spaces[id];
  return levelAt(b, (sp.x - 500) / 50, (sp.y - 500) / 50);
}

export const BOARDS: Record<string, BoardDef> = { konfetti: buildArchipel(), insel: buildLake(), torte: buildCake() };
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

/** Felder, auf denen man nach n Schritten steht (bis max, an Abzweigungen alle Wege; das nächste n zählt) */
export function reach(board: BoardDef, from: number, max: number): { id: number; n: number }[] {
  const out = new Map<number, number>();
  let ids = [from];
  for (let n = 1; n <= max; n++) {
    ids = [...new Set(ids.flatMap((id) => board.spaces[id].next))];
    for (const id of ids) if (!out.has(id) && id !== from) out.set(id, n);
  }
  return [...out].map(([id, n]) => ({ id, n }));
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
