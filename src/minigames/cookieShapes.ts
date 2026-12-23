import type { Difficulty } from '../core/types';
import { makeRng, type Rng } from '../core/rng';
import { bySkill, simRng, type BotTrace } from './botTrace';

/**
 * Keks-Ausstecher: Formen als Umrisslinien (Punkte im Bereich etwa -1..1),
 * gleichmäßig neu verteilt, damit jeder Punkt gleich viel Strecke bedeutet.
 */
/**
 * Ein Keks pro Runde, gewertet wird nur die Genauigkeit.
 * need: so viel vom Umriss muss die eigene Linie abdecken (nur Stellen, an denen die Linie
 * höchstens tol entfernt ist, zählen als ausgestochen), dann ist der Keks auf jeden Fall fertig;
 * near/join: fertig ist er auch, sobald die eigene Linie einmal herum ist (siehe LoopCheck); acc: ab dieser Abweichung zählt ein
 * Messpunkt 0 % (0 Abweichung = 100 %); race: ist der Erste fertig, haben alle anderen noch
 * so lange (ms); duration: Notbremse, falls niemand fertig wird.
 */
export const COOKIE = { duration: 40000, points: 140, need: 0.99, scale: 1.55, tol: 0.13, near: 0.32, join: 0.18, acc: 0.18, race: 5000 };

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

/** Der Keks dieser Runde, für alle gleich (Seed) */
export function cookieShape(rng: Rng): Shape {
  const s = rng.pick(SHAPES.filter((x) => x.name !== 'Kreis'));
  return { name: s.name, pts: resample(s.make(), COOKIE.points).map(([x, y]) => [x * COOKIE.scale, y * COOKIE.scale] as Pt) };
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

/** Genauigkeit in Prozent aus der mittleren Abweichung der eigenen Linie (Messpunkte je höchstens acc) */
export function precisionOf(devSum: number, devN: number) {
  if (!devN) return 0;
  return Math.max(0, Math.min(100, 100 * (1 - devSum / devN / COOKIE.acc)));
}

/**
 * Erkennt, ob die eigene Linie einmal um die Form herum ist und sich selbst wieder trifft.
 * Herum heißt: Sie kam an (fast) jeder Stelle des Umrisses in der Nähe vorbei (near), auch wenn sie nicht
 * überall genau genug war. Treffen heißt: Der neue Punkt liegt höchstens join neben einem älteren Stück Linie.
 */
export class LoopCheck {
  private passed: Uint8Array;
  private passedN = 0;
  constructor(private pts: Pt[]) {
    this.passed = new Uint8Array(pts.length);
  }

  /** Neuer Punkt der Linie; lines sind alle bisherigen Linien, die letzte wird gerade gezogen */
  add(x: number, z: number, lines: Pt[][]): boolean {
    this.pts.forEach(([px, pz], i) => {
      if (!this.passed[i] && Math.hypot(px - x, pz - z) < COOKIE.near) {
        this.passed[i] = 1;
        this.passedN++;
      }
    });
    if (this.passedN < this.pts.length) return false;
    // Das gerade erst gezogene Stück (etwa 1 Einheit) zählt nicht als Treffer
    return lines.some((l, k) => (k === lines.length - 1 ? l.slice(0, -22) : l).some(([lx, lz]) => Math.hypot(lx - x, lz - z) < COOKIE.join));
  }
}

/** Gezogene Linien eines Bots: Punkte [x, z] und wann (ms Spielzeit) er dort war; abgesetzt = neue Linie */
export type CookieLine = { lines: Pt[][]; t: number[][] };

/**
 * Ein Bot sticht seinen Keks wirklich aus: Er fährt den Umriss mit der Hand nach, die etwas
 * seitlich wackelt (je nach Stufe mehr oder weniger), und wird genauso gewertet wie Menschen.
 * Trifft sich seine Linie nach dem ersten Umlauf noch nicht, fährt er offene Stellen in einer zweiten Runde nach.
 */
export function cookieBot(diff: Difficulty, seed: number, id: string): BotTrace<CookieLine> {
  const shape = cookieShape(makeRng(seed));
  const s = shape.pts;
  const N = s.length;
  const rng = simRng(seed, `cookie:${id}`);
  const sd = bySkill(diff, 0.12, 0.085, 0.06);
  const tau = bySkill(diff, 0.7, 0.85, 1); // wie lang (Einheiten Weg) ein Wackler dauert
  const speed = bySkill(diff, 0.00053, 0.00067, 0.00081) * (0.9 + rng.next() * 0.2); // Einheiten pro ms
  const bias = rng.gauss(0, sd * 0.35);
  const segLen = s.map((a, i) => Math.hypot(s[(i + 1) % N][0] - a[0], s[(i + 1) % N][1] - a[1]));
  const cut = new Uint8Array(N);
  let cutN = 0;
  let devSum = 0;
  let devN = 0;
  const steps: [number, number][] = [];
  const line: CookieLine = { lines: [], t: [] };
  const loop = new LoopCheck(s);
  let lift = true;
  const prec = () => precisionOf(devSum, devN);
  const prog = () => Math.min(1, cutN / N / COOKIE.need);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  let t = 700 + rng.next() * 700; // Finger ansetzen
  let o = 0;
  let lastStep = -1000;
  const STEP = 0.05;
  const start = rng.int(0, N - 1);
  let i = start;
  let u = 0;
  for (let lap = 0; lap < 3; lap++) {
    for (let walked = 0; walked < N; ) {
      // auf dem Umriss weiter
      u += STEP;
      while (u >= segLen[i]) {
        u -= segLen[i];
        i = (i + 1) % N;
        walked++;
      }
      const a = s[i];
      const b = s[(i + 1) % N];
      const f = segLen[i] ? u / segLen[i] : 0;
      const nx = -(b[1] - a[1]) / (segLen[i] || 1);
      const nz = (b[0] - a[0]) / (segLen[i] || 1);
      // seitliches Wackeln: zieht zur Mitte zurück, bekommt immer neue kleine Stöße
      o += (-o * STEP) / tau + sd * Math.sqrt((2 * STEP) / tau) * rng.gauss(0, 1);
      const x = a[0] + (b[0] - a[0]) * f + nx * (o + bias);
      const z = a[1] + (b[1] - a[1]) * f + nz * (o + bias);
      t += STEP / speed;
      // in der zweiten Runde nur an offenen Stellen langsam nachfahren, sonst schnell drüber
      if (lap > 0 && cut[i]) {
        lift = true;
        continue;
      }
      if (lift) {
        line.lines.push([]);
        line.t.push([]);
        lift = false;
      }
      const pts = line.lines[line.lines.length - 1];
      const ts = line.t[line.t.length - 1];
      const d = distToShape(s, x, z);
      devSum += Math.min(d, COOKIE.acc);
      devN++;
      const lp = pts[pts.length - 1];
      if (!lp || Math.hypot(lp[0] - x, lp[1] - z) >= 0.04) {
        pts.push([x, z]);
        ts.push(Math.round(t));
      }
      if (d < COOKIE.tol)
        for (let k = 0; k < N; k++)
          if (!cut[k] && Math.hypot(s[k][0] - x, s[k][1] - z) < COOKIE.tol * 1.2) {
            cut[k] = 1;
            cutN++;
          }
      if (t - lastStep >= 200) {
        lastStep = t;
        steps.push([Math.round(t), r1(prec() * prog())]);
      }
      if (t >= COOKIE.duration) return { score: r1(prec() * prog()), fin: COOKIE.duration, steps, extra: line };
      if (loop.add(x, z, line.lines) || prog() >= 1) {
        const fin = Math.round(t);
        steps.push([fin, r1(prec())]);
        return { score: r1(prec()), fin, steps, extra: line };
      }
    }
  }
  return { score: r1(prec() * prog()), fin: COOKIE.duration, steps, extra: line };
}

// Gezogene Linien kompakt: je Koordinate zwei Zeichen (Basis 36), Linien durch Komma getrennt
const enc = (v: number) => Math.round(Math.max(0, Math.min(1295, ((v + 2.4) / 4.8) * 1295))).toString(36).padStart(2, '0');
const dec = (t: string) => (parseInt(t, 36) / 1295) * 4.8 - 2.4;
export const encodeLines = (lines: Pt[][]) => lines.map((l) => l.map(([x, z]) => enc(x) + enc(z)).join('')).join(',');
export const decodeLines = (str: string): Pt[][] =>
  str ? str.split(',').map((l) => Array.from({ length: Math.floor(l.length / 4) }, (_, i) => [dec(l.slice(i * 4, i * 4 + 2)), dec(l.slice(i * 4 + 2, i * 4 + 4))] as Pt)) : [];

/**
 * Keks-Übersicht nach dem Spiel: ein kleines Bild je Spieler mit Umriss (gestrichelt) und der gezogenen Linie.
 * Rand des Kekses: Radius r (Spielkoordinaten).
 */
export function cookieSvg(shape: Shape, lines: Pt[][], r = 2.2) {
  const pt = ([x, z]: Pt) => `${x.toFixed(2)},${z.toFixed(2)}`;
  const outline = `<polygon points="${shape.pts.map(pt).join(' ')}" fill="#f2c98f" stroke="#8a5a33" stroke-width="0.05" stroke-dasharray="0.12 0.09"/>`;
  const drawn = lines
    .filter((l) => l.length > 1)
    .map((l) => `<polyline points="${l.map(pt).join(' ')}" fill="none" stroke="#d6336c" stroke-width="0.07" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
  return `<svg viewBox="${-r - 0.1} ${-r - 0.1} ${2 * r + 0.2} ${2 * r + 0.2}" aria-hidden="true"><circle r="${r}" fill="#e8b878" stroke="#c98b4f" stroke-width="0.08"/>${outline}${drawn}</svg>`;
}
