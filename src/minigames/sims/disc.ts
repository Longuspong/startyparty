import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

/*
 * Kreiselwurf: Die Scheibe fliegt genau die Linie, die der Finger zieht, nur doppelt so groß.
 * Ein kurzer Bogen von unten bis zur Bildmitte wird ein weiter Bogen, außen um Bäume herum. Tempo spielt dabei keine Rolle.
 * Erst einmal ganz drehen und dann schnell und gerade nach oben durchziehen wird ein straffer Schuss: quer über die ganze Wiese.
 * Drehen allein macht noch keinen straffen Schuss: Wer danach im Bogen oder langsam zieht, bekommt seinen Bogen.
 * Drei Körbe: nah, mittel, fern. Alle paar Sekunden stehen Körbe und Bäume neu, für alle gleich.
 * Der ganze Flug steht im Moment des Abwurfs fest. Reine Rechnung ohne Grafik (für Handy, Bots und Tests).
 */
export const DISC = {
  duration: 45000,
  /** So oft stehen Körbe und Bäume neu (ms) */
  phase: 9000,
  /** Abwurfstelle, geworfen wird Richtung -z */
  z0: 7,
  /** So viel größer als die gezogene Linie ist der Flug */
  zoom: 2,
  /** Weiter fliegt sie nicht. Ein straffer Schuss geht immer so weit */
  far: 17,
  /** Ab so vielen Umdrehungen ist sie geladen: Dann wird ein schneller, gerader Zug zum straffen Schuss */
  loaded: 0.86,
  /** Schnell: Wiesen je Sekunde. Gerade: höchstens so krumm (Bogenmaß) */
  quick: 1.5,
  straight: 0.85,
  /** Tempo: weicher Bogen, straffer Schuss */
  speed: [10, 21],
  /** So nah muss die Scheibe an die Mitte von Korb oder Baum */
  basket: 0.9,
  tree: 0.6,
  /** Seitlich ist hier Schluss */
  W: 5.6,
  /** Mindestabstand zwischen zwei Würfen (ms) */
  again: 450,
  /** Kürzer als dieser Zug (Anteil der Wiese) ist kein Wurf */
  min: 0.06,
};
export const POINTS = [1, 2, 3];
const DIST = [[6, 7], [10, 11], [13.2, 14.2]];
const SPREAD = [2.7, 3.1, 3];
/** Tor aus zwei Bäumen: So weit steht jeder neben der Mitte */
const GATE = 1.5;

/** Ein Wurf: Winkel zum Ziel (0 = geradeaus, plus = rechts), Weite, Bogen (Bogenmaß, plus = nach rechts), straff (1) oder weich (0) */
export interface Throw {
  a: number;
  r: number;
  b: number;
  s: number;
}

/** Fingerpunkte: u nach rechts, v zum Ziel hin (1 = ganze Wiese), t in ms */
export interface Pt {
  u: number;
  v: number;
  t: number;
}
/** Der gezogene Zug: vom Anfang zum Finger, wie krumm er ist (Bogenmaß, plus = nach rechts), straff oder nicht */
export interface Stroke {
  du: number;
  dv: number;
  len: number;
  bow: number;
  tight: boolean;
}

/** Wie krumm ist die Linie? Aus der Fläche zwischen Linie und Sehne: Zittern und Tempo ändern daran nichts */
function bowOf(pts: Pt[], from: number) {
  const a = pts[from];
  const e = pts[pts.length - 1];
  const c2 = (e.u - a.u) ** 2 + (e.v - a.v) ** 2;
  if (c2 < 1e-6) return 0;
  let area = 0;
  for (let i = from + 1; i < pts.length; i++) area += (pts[i - 1].u - a.u) * (pts[i].v - a.v) - (pts[i].u - a.u) * (pts[i - 1].v - a.v);
  const q = Math.abs(area) / 2 / c2;
  // Kreisabschnitt: Fläche durch Sehne im Quadrat = (b - sin b) / (8 sin²(b/2))
  let [lo, hi] = [0, 2.6];
  for (let i = 0; i < 16; i++) {
    const b = (lo + hi) / 2;
    if ((b - Math.sin(b)) / (8 * Math.sin(b / 2) ** 2) < q) lo = b;
    else hi = b;
  }
  return -Math.sign(area) * lo;
}

/** Der Zug bis zum Finger. Er beginnt am tiefsten Punkt, nach dem Kreisen am tiefsten Punkt des letzten Kreises. null = kein Wurf */
export function strokeOf(pts: Pt[], loaded: boolean, circled = loaded): Stroke | null {
  const n = pts.length - 1;
  if (n < 1) return null;
  const end = pts[n];
  let i0 = n;
  for (let i = n - 1; i >= 0; i--) {
    if (circled && end.v - pts[i0].v > 0.12 && pts[i].v > pts[i0].v + 0.05) break;
    if (pts[i].v < pts[i0].v) i0 = i;
  }
  const chord = (k: number) => {
    const [du, dv] = [end.u - pts[k].u, end.v - pts[k].v];
    return { du, dv, len: Math.hypot(du, dv) };
  };
  const all = chord(i0);
  if (all.len < DISC.min) return null;
  if (loaded) {
    // Aus dem Kreis heraus ist das erste Stück noch krumm: Fürs Zielen zählt der gerade Rest
    let k = i0;
    while (k < n - 1 && pts[k].v < pts[i0].v + all.dv * 0.35) k++;
    let j = n - 1;
    while (j > i0 && end.t - pts[j].t < 150) j--;
    const pace = chord(j).len / Math.max(0.016, (end.t - pts[j].t) / 1000);
    if (pace >= DISC.quick && Math.abs(bowOf(pts, k)) < DISC.straight) return { ...chord(k), bow: 0, tight: true };
  }
  return { ...all, bow: bowOf(pts, i0), tight: false };
}

/** Aus dem Zug wird ein Wurf: a und r führen dorthin, wo die vergrößerte Linie endet */
export const discThrow = (k: Pick<Stroke, 'bow' | 'tight'>, a: number, r: number): Throw => (k.tight ? { a, r: DISC.far, b: 0, s: 1 } : { a, r: Math.min(DISC.far, r), b: k.bow, s: 0 });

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
    const at = { x, z };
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
    const w: Throw = bow ? { a: 0, r: d, b: bow, s: 0 } : { a: 0, r: DISC.far, b: 0, s: 1 };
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
export type Toss = [t: number, hit: number, a: number, r: number, b: number, s: number];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Gerundet, damit überall genau derselbe Flug herauskommt */
export const roundThrow = (w: Throw): Throw => ({ a: r3(w.a), r: r3(w.r), b: r3(w.b), s: w.s });
export const tossOf = (t: number, hit: number, w: Throw): Toss => [Math.round(t), hit, w.a, w.r, w.b, w.s];
export const throwOf = ([, , a, r, b, s]: Toss): Throw => ({ a, r, b, s });

/** Ein Bot sucht sich den lohnendsten Korb und wirft wirklich, nur eben nie ganz genau */
export function discBot(diff: Difficulty, seed: number, id: string): BotTrace<Toss[]> {
  const rng = simRng(seed, `disc:${id}`);
  const course = courseOf(seed);
  const sd = bySkill(diff, 0.135, 0.105, 0.065);
  // Ein straffer Schuss braucht erst eine Umdrehung
  const wind = bySkill(diff, 1300, 1100, 900);
  const steps: [number, number][] = [];
  const tosses: Toss[] = [];
  let score = 0;
  let t = 500;
  for (;;) {
    const L = layoutAt(course, t);
    // Erwartete Punkte je Sekunde
    let pick: Plan = { a: 0, r: 8, b: 0, s: 0, wide: 0 };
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
