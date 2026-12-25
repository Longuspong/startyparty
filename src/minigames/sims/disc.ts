import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

/*
 * Kreiselwurf: Ein Rennen über fünf Bahnen, jede mit einem Korb. Geworfen wird immer von derselben Stelle.
 * Trifft die Scheibe, geht es zur nächsten Bahn, sonst wirft man noch einmal. Wer zuerst alle fünf Körbe hat, gewinnt.
 * Die Scheibe fliegt genau die Linie, die der Finger zieht, nur doppelt so groß. Tempo spielt dabei keine Rolle.
 * Ein kurzer Bogen von unten bis zur Bildmitte wird ein weiter Bogen, außen um Bäume herum.
 * Erst einmal ganz drehen und dann schnell und gerade nach oben durchziehen wird ein straffer Schuss: quer über die ganze Wiese.
 * Drehen allein macht noch keinen straffen Schuss: Wer danach im Bogen oder langsam zieht, bekommt seinen Bogen.
 * Der ganze Flug steht im Moment des Abwurfs fest. Reine Rechnung ohne Grafik (für Handy, Bots und Tests).
 */
export const DISC = {
  duration: 80000,
  /** Bahnen: Wer zuerst alle Körbe getroffen hat, gewinnt */
  lanes: 5,
  /** So lange dürfen die anderen dann noch werfen (ms) */
  race: 6000,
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
  basket: 0.85,
  tree: 0.6,
  /** Seitlich ist hier Schluss */
  W: 5.6,
  /** Pause, bis die nächste Scheibe da ist: nach einem Fehlwurf, und nach einem Treffer der Weg zur nächsten Bahn (ms) */
  again: 200,
  next: 1000,
  /** Die Vorschau deutet nur den Anfang des Flugs an (Wiesen-Einheiten) */
  hint: 4.2,
  /** Kürzer als dieser Zug (Anteil der Wiese) ist kein Wurf */
  min: 0.06,
};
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

interface Spot {
  x: number;
  z: number;
}
/** So geht es sicher in den Korb: Der Wurf und wie weit man daneben zielen darf (Bogenmaß) */
export interface Plan extends Throw {
  wide: number;
}
export type LaneKind = 'frei' | 'baum' | 'schneise' | 'aussen' | 'versteckt' | 'nadel';
export interface Lane {
  kind: LaneKind;
  basket: Spot;
  trees: Spot[];
  /** Würfe, die treffen, der beste zuerst */
  best: Plan[];
}
export interface Flight {
  /** Weg in gleichen Schritten */
  path: Spot[];
  /** Im Korb */
  hit: boolean;
  /** An einem Baum hängen geblieben */
  tree: boolean;
  ms: number;
}
const STEP = 0.25;
/** Flug auf einem Kreisbogen: Er endet in Richtung a in der Weite r, dazwischen bauscht er sich nach außen. */
export function discFly(L: Pick<Lane, 'basket' | 'trees'>, w: Throw): Flight {
  const half = w.b / 2;
  const long = Math.abs(half) < 0.01 ? w.r : (w.r * half) / Math.sin(half);
  const steps = Math.max(1, Math.round(long / STEP));
  const path: Spot[] = [{ x: 0, z: DISC.z0 }];
  let [x, z] = [0, DISC.z0];
  let hit = false;
  let tree = false;
  for (let i = 1; i <= steps; i++) {
    const h = w.a - half + (w.b * (i - 0.5)) / steps;
    x += (Math.sin(h) * long) / steps;
    z -= (Math.cos(h) * long) / steps;
    const at = { x, z };
    path.push(at);
    hit = (L.basket.x - x) ** 2 + (L.basket.z - z) ** 2 < DISC.basket ** 2;
    tree = !hit && L.trees.some((b) => (b.x - at.x) ** 2 + (b.z - at.z) ** 2 < DISC.tree ** 2);
    if (hit || tree || Math.abs(at.x) > DISC.W) break;
  }
  return { path, hit, tree, ms: Math.round((((path.length - 1) * STEP) / (DISC.speed[0] + (DISC.speed[1] - DISC.speed[0]) * w.s)) * 1000) };
}

/** Ein straffer Schuss und weiche Bögen nach beiden Seiten */
const SHOTS = [0, 0.8, -0.8, 1.3, -1.3, 1.8, -1.8];
function plans(L: Pick<Lane, 'basket' | 'trees'>) {
  const out: Plan[] = [];
  const b = L.basket;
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
      if (i < 10 && discFly(L, { ...w, a }).hit) {
        if (!run++) from = a;
      } else {
        if (run * S > best.wide) best = { ...w, a: from + ((run - 1) * S) / 2, wide: run * S };
        run = 0;
      }
    }
    if (best.wide > 0) out.push(best);
  }
  // Führt ein straffer Schuss hindurch, ist er der erste Gedanke
  return out.sort((p, q) => q.wide * (q.s ? 1.6 : 1) - p.wide * (p.s ? 1.6 : 1));
}

/** Bäume einer Bahn: [Anteil des Wegs zum Korb, Versatz zur Seite] */
const WOODS: Record<LaneKind, (side: number, j: () => number) => [number, number][]> = {
  frei: () => [],
  // Zwei Bäume mitten im Weg: links oder rechts herum
  baum: (_, j) => [[0.55 + j(), -0.55], [0.55 + j(), 0.55]],
  // Allee: gerade und straff hindurch
  schneise: (_, j) => [[0.3, 1.4], [0.44, 1.4], [0.44, 2.9], [0.58, 1.4], [0.72, 1.4]].flatMap(([u, o]) => [[u + j(), -o], [u + j(), o]] as [number, number][]),
  // Hecke, die nur auf einer Seite aufhört
  aussen: (s, j) => [0.7, -0.4, -1.5, -2.6, -3.7].map((o) => [0.52 + j(), o * s]),
  // Der Korb steckt hinter einem Wäldchen
  versteckt: (_, j) => [[0.42 + j(), 0], [0.7 + j(), -0.6], [0.7 + j(), 0.6]],
  // Nur ein schmaler Spalt führt hindurch
  nadel: (_, j) => [[0.36 + j(), -1.25], [0.36 + j(), 1.25], [0.6 + j(), -1.25], [0.6 + j(), 1.25], [0.6 + j(), -2.7], [0.6 + j(), 2.7]],
};
/** Weite des Korbs, seitlicher Versatz, und so viel Platz zum Zielen muss mindestens bleiben (Bogenmaß) */
const ROOM: Record<LaneKind, [number, number, number, number]> = {
  frei: [8, 9.5, 2.6, 0.14],
  baum: [10, 11.5, 2, 0.1],
  schneise: [13.6, 14.6, 1.6, 0.08],
  aussen: [11, 12.2, 1, 0.1],
  versteckt: [12.8, 14, 1.2, 0.08],
  nadel: [13.8, 14.8, 1.2, 0.08],
};

/** Die fünf Bahnen eines Spiels, für alle gleich. Jeder Korb ist zu treffen */
export function discCourse(seed: number): Lane[] {
  const rng = makeRng(seed ^ 0x3d15c);
  const kinds: LaneKind[] = ['frei', 'baum', 'schneise', 'aussen', rng.chance(0.5) ? 'versteckt' : 'nadel'];
  let before = 0;
  return kinds.map((kind) => {
    const [lo, hi, spread, need] = ROOM[kind];
    let keep: Lane | null = null;
    // Gibt es nach vielen Versuchen keine wirklich faire Bahn, zählt die beste davon
    for (let tries = 0; tries < 60 && (keep?.best[0]?.wide ?? 0) < need; tries++) {
      const d = lo + rng.next() * (hi - lo);
      // Der Korb steht jedes Mal woanders als zuvor
      let x = (rng.next() * 2 - 1) * spread;
      if (Math.abs(x - before) < 0.9) x = before > 0 ? Math.max(-spread, before - 1.4) : Math.min(spread, before + 1.4);
      // Neben der Hecke braucht der Bogen Platz bis zum Rand: Sie ist dort offen, wo der Korb nicht steht
      if (kind === 'aussen') x = (before > 0 ? -1 : 1) * (0.3 + rng.next() * 0.7);
      const side = x > 0 ? -1 : 1;
      const basket = { x, z: DISC.z0 - Math.sqrt(d * d - x * x) };
      const [nx, nz] = [(DISC.z0 - basket.z) / d, x / d];
      const trees = WOODS[kind](side, () => (rng.next() - 0.5) * 0.04).map(([u, o]) => ({ x: x * u + nx * o, z: DISC.z0 + (basket.z - DISC.z0) * u + nz * o }));
      const best = plans({ basket, trees });
      if (!keep || (best[0]?.wide ?? 0) > (keep.best[0]?.wide ?? 0)) keep = { kind, basket, trees, best };
    }
    before = keep!.basket.x;
    return keep!;
  });
}
const kept = new Map<number, Lane[]>();
export const courseOf = (seed: number) => {
  let c = kept.get(seed);
  if (!c) {
    if (kept.size > 8) kept.clear();
    kept.set(seed, (c = discCourse(seed)));
  }
  return c;
};

/** Ein Wurf für die anderen Geräte: Zeitpunkt (ms), Bahn, dann alles, woraus der Flug entsteht */
export type Toss = [t: number, lane: number, a: number, r: number, b: number, s: number];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** Gerundet, damit überall genau derselbe Flug herauskommt */
export const roundThrow = (w: Throw): Throw => ({ a: r3(w.a), r: r3(w.r), b: r3(w.b), s: w.s });
export const tossOf = (t: number, lane: number, w: Throw): Toss => [Math.round(t), lane, w.a, w.r, w.b, w.s];
export const throwOf = ([, , a, r, b, s]: Toss): Throw => ({ a, r, b, s });

/** Wertung: getroffene Körbe; wer alle hat, bekommt 1000 plus die übrige Zeit in Zehntelsekunden */
export const discScore = (baskets: number, ms: number) => (baskets < DISC.lanes ? baskets : 1000 + Math.round((DISC.duration - ms) / 100));

/** Ein Bot sucht sich auf jeder Bahn den besten Wurf und wirft wirklich, nur eben nie ganz genau. Nach jedem Fehlwurf zielt er besser */
export function discBot(diff: Difficulty, seed: number, id: string): BotTrace<Toss[]> {
  const rng = simRng(seed, `disc:${id}`);
  const course = courseOf(seed);
  const base = bySkill(diff, 0.24, 0.18, 0.115);
  // Ein straffer Schuss braucht erst eine Umdrehung
  const wind = bySkill(diff, 1300, 1100, 900);
  const steps: [number, number][] = [];
  const tosses: Toss[] = [];
  let lane = 0;
  let sd = base;
  let t = 500;
  for (;;) {
    const L = course[lane];
    let pick: Plan = { a: 0, r: 8, b: 0, s: 0, wide: 0 };
    let bv = -1;
    for (const p of L.best.slice(0, 3)) {
      const v = Math.min(1, p.wide / (sd * 2)) * (p.b ? 0.9 : 1) * (0.7 + rng.next() * 0.6);
      if (v > bv) [bv, pick] = [v, p];
    }
    t += bySkill(diff, 1500, 1150, 850) + (pick.b ? 250 : wind) + rng.next() * 500;
    if (t >= DISC.duration) break;
    const w = roundThrow({
      a: pick.a + rng.gauss(0, sd * 0.7),
      r: Math.min(DISC.far, pick.r * (1.04 + rng.gauss(0, sd * 0.6))),
      b: pick.b && pick.b + rng.gauss(0, sd * 1.6),
      s: pick.s,
    });
    const f = discFly(L, w);
    tosses.push(tossOf(t, lane, w));
    t += f.ms;
    if (!f.hit) {
      sd *= 0.86;
      t += DISC.again;
      continue;
    }
    if (t >= DISC.duration) break;
    lane++;
    steps.push([Math.round(t), discScore(lane, t)]);
    if (lane === DISC.lanes) return { score: discScore(lane, t), fin: Math.round(t), steps, extra: tosses };
    sd = base;
    t += DISC.next;
  }
  return { score: lane, fin: DISC.duration, steps, extra: tosses };
}
