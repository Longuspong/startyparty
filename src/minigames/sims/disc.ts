import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

/*
 * Kreiselwurf: Die Scheibe hängt wabbelig am Finger, und die Handbewegung formt den Flug.
 * Ein kurzer Bogen von unten bis zur Bildmitte wird ein weiter Bogen, außen um Bäume herum.
 * Erst drehen und dann schnell nach oben durchziehen wird ein straffer, gerader Schuss, mitten durch ein Tor aus Bäumen.
 * Schnell ohne Drehen eiert. Gezielt wird mit der Richtung vom Anfang des Zugs bis zum Loslassen.
 * Drei Körbe: nah, mittel, fern. Alle paar Sekunden stehen Körbe und Bäume neu, für alle gleich.
 * Der ganze Flug steht im Moment des Abwurfs fest. Reine Rechnung ohne Grafik (für Handy, Bots und Tests).
 */
export const DISC = {
  duration: 45000,
  /** So oft stehen Körbe und Bäume neu (ms) */
  phase: 9000,
  /** Abwurfstelle, geworfen wird Richtung -z */
  z0: 7,
  /** Weite: schwächster und stärkster Zug, dazu etwas je Umdrehung */
  reach: [5.6, 15.6],
  lap: 0.35,
  /** Wie ruhig und straff sie nach 0 bis 3 Umdrehungen fliegt: Die erste bringt am meisten */
  calm: [0, 0.42, 0.52, 0.6],
  /** Tempo: weicher Bogen, straffer Schuss */
  speed: [9, 21],
  /** So nah muss die Scheibe an die Mitte von Korb oder Baum */
  basket: 0.9,
  tree: 0.6,
  /** So weit pendelt eine eiernde Scheibe zur Seite */
  sway: 1.3,
  /** Seitlich ist hier Schluss */
  W: 5.6,
  /** Mindestabstand zwischen zwei Würfen (ms) */
  again: 450,
  /** Kürzer als dieser Zug (Anteil der Wiese) ist kein Wurf */
  min: 0.05,
};
export const POINTS = [1, 2, 3];
const DIST = [[6, 7], [10, 11], [13.2, 14.2]];
const SPREAD = [2.7, 3.1, 3];
/** Tor aus zwei Bäumen: So weit steht jeder neben der Mitte */
const GATE = 1.5;
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/** Was der Finger gemacht hat: Länge des letzten Zugs (1 = ganze Wiese), Tempo (Wiesen je Sekunde), Krümmung (Bogenmaß, plus = nach rechts), Umdrehungen davor */
export interface Stroke {
  len: number;
  v: number;
  bow: number;
  spin: number;
}
/** Ein Wurf: Winkel zum Ziel (0 = geradeaus, plus = rechts), Weite, Bogen (Bogenmaß, plus = nach rechts), wie stark er eiert, wie straff er ist */
export interface Throw {
  a: number;
  r: number;
  b: number;
  e: number;
  s: number;
}
export const laps = (spin: number) => Math.min(3, Math.floor(spin + 0.14));

/** Aus der Handbewegung wird ein Wurf */
export function discThrow(k: Stroke, a: number): Throw {
  const quick = clamp((k.v - 0.5) / 3);
  const far = clamp((k.len - 0.08) / 0.5);
  const n = laps(k.spin);
  const s = clamp(0.5 * quick + DISC.calm[n]);
  // Niemand zieht ganz gerade: Ein wenig Krümmung zählt nicht, nach dem Drehen etwas mehr
  const free = 0.18 + 0.1 * Math.min(2, n);
  const bow = Math.sign(k.bow) * Math.max(0, Math.abs(k.bow) - free);
  return {
    a,
    r: DISC.reach[0] + (DISC.reach[1] - DISC.reach[0]) * (0.55 * quick + 0.45 * far) + DISC.lap * n,
    b: clamp(bow * 1.7, -2.1, 2.1) * (1 - 0.8 * s),
    e: clamp(quick * 1.3 - 0.35 - 2.1 * DISC.calm[n]),
    s,
  };
}

/** Fingerpunkte: u nach rechts, v zum Ziel hin (1 = ganze Wiese), t in ms */
export interface Pt {
  u: number;
  v: number;
  t: number;
}
/** Der Zug vor dem Loslassen: vom tiefsten Punkt an, das Drehen davor zählt nicht dazu. null = kein Wurf */
export function strokeOf(pts: Pt[], spin: number): (Stroke & { du: number; dv: number }) | null {
  const end = pts.at(-1);
  if (!end) return null;
  let i0 = pts.length - 1;
  for (let i = pts.length - 2; i >= 0; i--) {
    if (end.t - pts[i].t > 700 || pts[i].v > pts[i0].v + 0.03) break;
    if (pts[i].v < pts[i0].v) i0 = i;
  }
  // Aus dem Kreis heraus ist das erste Stück noch krumm
  if (laps(spin) >= 1) {
    const cut = pts[i0].v + (end.v - pts[i0].v) * 0.25;
    while (i0 < pts.length - 2 && pts[i0].v < cut) i0++;
  }
  const a = pts[i0];
  const [du, dv] = [end.u - a.u, end.v - a.v];
  const len = Math.hypot(du, dv);
  if (len < DISC.min) return null;
  let left = 0;
  let right = 0;
  for (let i = i0; i < pts.length; i++) {
    const d = ((pts[i].u - a.u) * dv - (pts[i].v - a.v) * du) / len;
    right = Math.max(right, d);
    left = Math.max(left, -d);
  }
  // Tempo beim Loslassen zählt mehr als das des ganzen Zugs
  let j = pts.length - 1;
  while (j > i0 && end.t - pts[j].t < 90) j--;
  const pace = (p: Pt) => Math.hypot(end.u - p.u, end.v - p.v) / Math.max(0.016, (end.t - p.t) / 1000);
  return { len, v: 0.7 * pace(pts[j]) + 0.3 * pace(a), bow: (8 * (left - right)) / len, spin, du, dv };
}

export interface Spot {
  x: number;
  z: number;
}
export interface Plan extends Throw {
  /** So viel Spielraum lässt der Winkel */
  wide: number;
}
export interface Layout {
  baskets: Spot[];
  trees: Spot[];
  /** Je Korb die Würfe, die treffen, der sicherste zuerst */
  best: Plan[][];
}

export interface Flight {
  /** Weg in gleichen Schritten */
  path: Spot[];
  /** Getroffener Korb oder -1 */
  hit: number;
  /** An einem Baum hängen geblieben */
  tree: boolean;
  ms: number;
}
const STEP = 0.25;
/** Flug auf einem Kreisbogen: Er endet in Richtung a in der Weite r, dazwischen bauscht er sich nach außen. */
export function discFly(L: Pick<Layout, 'baskets' | 'trees'>, w: Throw): Flight {
  const half = w.b / 2;
  const long = Math.abs(half) < 0.01 ? w.r : (w.r * half) / Math.sin(half);
  const steps = Math.max(1, Math.round(long / STEP));
  const path: Spot[] = [{ x: 0, z: DISC.z0 }];
  let [x, z] = [0, DISC.z0];
  let hit = -1;
  let tree = false;
  for (let i = 1; i <= steps; i++) {
    const h = w.a - half + (w.b * (i - 0.5)) / steps;
    x += (Math.sin(h) * long) / steps;
    z -= (Math.cos(h) * long) / steps;
    // Eiern: Sie pendelt immer weiter zur Seite
    const u = i / steps;
    const off = w.e * DISC.sway * u * Math.sin(u * Math.PI * 3.2);
    const at = { x: x + Math.cos(h) * off, z: z + Math.sin(h) * off };
    path.push(at);
    hit = L.baskets.findIndex((b) => (b.x - at.x) ** 2 + (b.z - at.z) ** 2 < DISC.basket ** 2);
    tree = hit < 0 && L.trees.some((b) => (b.x - at.x) ** 2 + (b.z - at.z) ** 2 < DISC.tree ** 2);
    if (hit >= 0 || tree || Math.abs(at.x) > DISC.W) break;
  }
  return { path, hit, tree, ms: Math.round((((path.length - 1) * STEP) / (DISC.speed[0] + (DISC.speed[1] - DISC.speed[0]) * w.s)) * 1000) };
}

/** Ein straffer Schuss und weiche Bögen nach beiden Seiten */
const SHOTS = [0, 0.8, -0.8, 1.3, -1.3, 1.8, -1.8];
function plans(L: Pick<Layout, 'baskets' | 'trees'>, k: number) {
  const out: Plan[] = [];
  const b = L.baskets[k];
  const dir = Math.atan2(b.x, DISC.z0 - b.z);
  const d = Math.hypot(b.x, DISC.z0 - b.z);
  const S = 0.02;
  for (const bow of SHOTS) {
    const w: Throw = bow ? { a: 0, r: d, b: bow, e: 0, s: 0.12 } : { a: 0, r: 16, b: 0, e: 0, s: 0.9 };
    let from = 0;
    let run = 0;
    let best: Plan = { ...w, wide: 0 };
    for (let i = -9; i <= 10; i++) {
      const a = dir + i * S;
      if (i < 10 && discFly(L, { ...w, a }).hit === k) {
        if (!run++) from = a;
      } else {
        if (run * S > best.wide) best = { ...w, a: from + ((run - 1) * S) / 2, wide: run * S };
        run = 0;
      }
    }
    if (best.wide > 0) out.push(best);
  }
  return out.sort((p, q) => q.wide - p.wide);
}

/** Alle Aufstellungen eines Spiels. Jeder Korb ist immer zu treffen, auch wenn ein Baum davor steht */
export function discCourse(seed: number): Layout[] {
  const rng = makeRng(seed ^ 0x3d15c);
  const out: Layout[] = [];
  for (let p = 0; p * DISC.phase < DISC.duration; p++) {
    let keep: Layout | null = null;
    let room = -1;
    // Gibt es nach vielen Versuchen keine wirklich faire Aufstellung, zählt die beste davon
    for (let tries = 0; tries < 500 && room < 0.12; tries++) {
      const baskets = DIST.map(([lo, hi], i) => {
        const x = (rng.next() * 2 - 1) * SPREAD[i];
        const d = lo + rng.next() * (hi - lo);
        return { x, z: DISC.z0 - Math.sqrt(d * d - x * x) };
      });
      const ang = baskets.map((b) => Math.atan2(b.x, DISC.z0 - b.z));
      if (Math.min(Math.abs(ang[0] - ang[1]), Math.abs(ang[0] - ang[2]), Math.abs(ang[1] - ang[2])) < 0.17) continue;
      // Erst freie Bahn, dann ein Baum vor dem mittleren Korb (außen herum), dann ein Tor vor dem fernen (straff hindurch), am Ende beides
      const [mid, gate] = [[null, null], [1, null], [null, 2], [1, 2], [2, 1]][Math.min(p, 4)];
      const trees: Spot[] = [];
      const plant = (k: number, side: number) => {
        const u = 0.5 + rng.next() * 0.12;
        const d = Math.hypot(baskets[k].x, DISC.z0 - baskets[k].z);
        const [nx, nz] = [(DISC.z0 - baskets[k].z) / d, baskets[k].x / d];
        trees.push({ x: baskets[k].x * u + nx * side, z: DISC.z0 + (baskets[k].z - DISC.z0) * u + nz * side });
      };
      if (mid !== null) plant(mid, 0);
      if (gate !== null) [-1, 1].forEach((k) => plant(gate, k * GATE));
      if (trees.some((t) => baskets.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < 1.7))) continue;
      if (trees.some((t, i) => trees.some((o, j) => j > i && Math.hypot(o.x - t.x, o.z - t.z) < 1.9))) continue;
      const L = { baskets, trees };
      const best = baskets.map((_, k) => plans(L, k));
      const min = Math.min(...best.map((b) => b[0]?.wide ?? 0));
      if (min > room) [keep, room] = [{ ...L, best }, min];
    }
    out.push(keep ?? { baskets: DIST.map(([lo], i) => ({ x: [-2, 2, 0][i], z: DISC.z0 - lo })), trees: [], best: [[], [], []] });
  }
  return out;
}
const kept = new Map<number, Layout[]>();
export const courseOf = (seed: number) => {
  let c = kept.get(seed);
  if (!c) {
    if (kept.size > 8) kept.clear();
    kept.set(seed, (c = discCourse(seed)));
  }
  return c;
};
export const layoutAt = (c: Layout[], ms: number) => c[Math.max(0, Math.min(c.length - 1, Math.floor(ms / DISC.phase)))];

/** Ein Wurf für die anderen Geräte: Zeitpunkt (ms), getroffener Korb, dann alles, woraus der Flug entsteht */
export type Toss = [t: number, hit: number, a: number, r: number, b: number, e: number, s: number];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Gerundet, damit überall genau derselbe Flug herauskommt */
export const roundThrow = (w: Throw): Throw => ({ a: r3(w.a), r: r3(w.r), b: r3(w.b), e: r3(w.e), s: r3(w.s) });
export const tossOf = (t: number, hit: number, w: Throw): Toss => [Math.round(t), hit, w.a, w.r, w.b, w.e, w.s];
export const throwOf = ([, , a, r, b, e, s]: Toss): Throw => ({ a, r, b, e, s });

/** Ein Bot sucht sich den lohnendsten Korb und wirft wirklich, nur eben nie ganz genau */
export function discBot(diff: Difficulty, seed: number, id: string): BotTrace<Toss[]> {
  const rng = simRng(seed, `disc:${id}`);
  const course = courseOf(seed);
  const sd = bySkill(diff, 0.135, 0.105, 0.065);
  // Ein straffer Schuss braucht erst ein paar Umdrehungen
  const wind = bySkill(diff, 1300, 1100, 900);
  const steps: [number, number][] = [];
  const tosses: Toss[] = [];
  let score = 0;
  let t = 500;
  for (;;) {
    const L = layoutAt(course, t);
    // Erwartete Punkte je Sekunde
    let pick: Plan = { a: 0, r: 8, b: 0, e: 0, s: 0.2, wide: 0 };
    let bv = -1;
    L.best.forEach((ps, k) =>
      ps.slice(0, 3).forEach((p) => {
        const v = ((Math.min(1, p.wide / (sd * 3)) * (p.b ? 0.8 : 1) * POINTS[k]) / (1.5 + (p.b ? 0.25 : wind / 1000))) * (0.75 + rng.next() * 0.5);
        if (v > bv) [bv, pick] = [v, p];
      }),
    );
    t += bySkill(diff, 1300, 1050, 850) + (pick.b ? 250 : wind) + rng.next() * 350;
    if (t >= DISC.duration) break;
    // Steht inzwischen alles neu, zielt er noch einmal
    if (layoutAt(course, t) !== L) continue;
    const w = roundThrow({
      a: pick.a + rng.gauss(0, sd),
      r: pick.r * (1 + rng.gauss(0, sd * 0.8)),
      b: pick.b && pick.b + rng.gauss(0, sd * 2),
      e: pick.b ? 0 : clamp(rng.gauss(0, sd * 2)),
      s: pick.s,
    });
    const f = discFly(L, w);
    tosses.push(tossOf(t, f.hit, w));
    if (f.hit >= 0) {
      score += POINTS[f.hit];
      steps.push([Math.round(t + f.ms), score]);
    }
    t += DISC.again;
  }
  return { score, fin: DISC.duration, steps, extra: tosses };
}
