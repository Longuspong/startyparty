import type { Rng } from '../core/rng';

/**
 * Keks-Ausstecher: Formen als Umrisslinien (Punkte im Bereich etwa -1..1),
 * gleichmäßig neu verteilt, damit jeder Punkt gleich viel Strecke bedeutet.
 */
/**
 * need: so viel vom Umriss muss die eigene Linie abdecken; acc: ab dieser mittleren
 * Abweichung gibt es 0 % Genauigkeit (0 Abweichung = 100 %)
 */
export const COOKIE = { duration: 40000, cookies: 3, points: 140, need: 0.95, scale: 1.55, tol: 0.2, crackDist: 0.42, maxCracks: 3, maxSpeed: 7.5, acc: 0.28 };

export type Pt = [number, number];
export interface Shape {
  name: string;
  pts: Pt[];
}

function resample(raw: Pt[], n: number, closed = true): Pt[] {
  const p = closed ? [...raw, raw[0]] : raw;
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < p.length; i++) {
    const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    seg.push(d);
    total += d;
  }
  const out: Pt[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * total;
    while (i < seg.length - 1 && acc + seg[i] < want) acc += seg[i++];
    const f = seg[i] ? (want - acc) / seg[i] : 0;
    out.push([p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]);
  }
  return out;
}

const circle = (): Pt[] => Array.from({ length: 64 }, (_, i) => [Math.sin((i / 64) * Math.PI * 2), -Math.cos((i / 64) * Math.PI * 2)]);
const star = (): Pt[] =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.48 : 1.02;
    return [Math.sin(a) * r, -Math.cos(a) * r];
  });
const heart = (): Pt[] =>
  Array.from({ length: 80 }, (_, i) => {
    const t = (i / 80) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [x / 16.5, -y / 16.5 + 0.1];
  });
const tree = (): Pt[] => [
  [0, -1.05],
  [0.45, -0.45],
  [0.25, -0.45],
  [0.75, 0.15],
  [0.45, 0.15],
  [0.95, 0.75],
  [0.2, 0.75],
  [0.2, 1.05],
  [-0.2, 1.05],
  [-0.2, 0.75],
  [-0.95, 0.75],
  [-0.45, 0.15],
  [-0.75, 0.15],
  [-0.25, -0.45],
  [-0.45, -0.45],
];
const moon = (): Pt[] => {
  // Sichel: großer Kreis minus versetzter Kreis, etwas schräg gestellt
  const R2 = 0.8;
  const d = 0.52;
  const ix = (1 - R2 * R2 + d * d) / (2 * d);
  const iy = Math.sqrt(1 - ix * ix);
  const raw: Pt[] = [];
  const a0 = Math.atan2(iy, ix);
  for (let i = 0; i <= 60; i++) {
    const a = a0 + (i / 60) * (Math.PI * 2 - 2 * a0);
    raw.push([Math.cos(a), Math.sin(a)]);
  }
  const b0 = Math.atan2(iy, ix - d);
  for (let i = 0; i <= 50; i++) {
    const a = Math.PI * 2 - b0 - (i / 50) * (Math.PI * 2 - 2 * b0);
    raw.push([d + Math.cos(a) * R2, Math.sin(a) * R2]);
  }
  const tilt = -0.35;
  const c = Math.cos(tilt);
  const sn = Math.sin(tilt);
  return raw.map(([x, y]) => {
    const cx = x + 0.2;
    return [cx * c - y * sn, cx * sn + y * c] as Pt;
  });
};
const flower = (): Pt[] =>
  Array.from({ length: 90 }, (_, i) => {
    const a = (i / 90) * Math.PI * 2;
    const r = 0.72 + 0.28 * Math.cos(a * 6);
    return [Math.sin(a) * r, -Math.cos(a) * r];
  });

export const SHAPES: { name: string; make: () => Pt[] }[] = [
  { name: 'Kreis', make: circle },
  { name: 'Stern', make: star },
  { name: 'Herz', make: heart },
  { name: 'Tanne', make: tree },
  { name: 'Mond', make: moon },
  { name: 'Blume', make: flower },
];

/** Drei Kekse, für alle gleich (Seed): leicht, mittel, knifflig */
export function cookieSet(rng: Rng): Shape[] {
  const first = SHAPES[rng.int(0, 1) === 0 ? 0 : 2];
  const rest = SHAPES.filter((s) => s !== first && s.name !== 'Kreis');
  const a = rng.pick(rest);
  const b = rng.pick(rest.filter((s) => s !== a));
  return [first, a, b].map((s) => ({ name: s.name, pts: resample(s.make(), COOKIE.points).map(([x, y]) => [x * COOKIE.scale, y * COOKIE.scale] as Pt) }));
}

/** Abstand eines Punkts zur Umrisslinie */
export function distToShape(pts: Pt[], x: number, y: number) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
  }
  return best;
}

/** Genauigkeit in Prozent aus der mittleren Abweichung der eigenen Linie */
export function precisionOf(devSum: number, devN: number) {
  if (!devN) return 0;
  return Math.max(0, Math.min(100, 100 * (1 - devSum / devN / COOKIE.acc)));
}
