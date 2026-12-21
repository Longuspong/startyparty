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
