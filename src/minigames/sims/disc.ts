import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

/*
 * Kreiselwurf: Finger kreisen lassen, dann zum Korb wischen. Jede volle Runde (höchstens drei) gibt Tempo und Weite,
 * und die Scheibe zieht einen stärkeren Bogen in die Richtung, in die man gekreist hat.
 * Drei Körbe: nah, mittel, fern. Alle paar Sekunden stehen Körbe und Bäume neu, für alle gleich.
 * Der ganze Flug steht im Moment des Abwurfs fest. Reine Rechnung ohne Grafik (für Handy, Bots und Tests).
 */
export const DISC = {
  duration: 45000,
  /** So oft stehen Körbe und Bäume neu (ms) */
  phase: 9000,
  /** Abwurfstelle, geworfen wird Richtung -z */
  z0: 7,
  /** Weite je Runden */
  reach: [4.4, 8.6, 12.4, 16.6],
  speed: [9, 12, 14, 16],
  /** Bogen: so viel dreht sich die Flugrichtung je Einheit Weg und Runde */
  bend: 0.02,
  /** So nah muss die Scheibe an die Mitte von Korb oder Baum */
  basket: 0.9,
  tree: 0.6,
  /** Seitlich ist hier Schluss */
  W: 5.6,
  /** Mindestabstand zwischen zwei Würfen (ms) */
  again: 450,
};
export const POINTS = [1, 2, 3];
const DIST = [[6, 7], [10, 11], [13.4, 14.4]];
const SPREAD = [2.7, 3.1, 3];

export interface Spot {
  x: number;
  z: number;
}
export interface Layout {
  baskets: Spot[];
  trees: Spot[];
  /** Je Korb der sicherste Wurf (Runden mit Vorzeichen, Winkel) und wie viel Spiel er lässt */
  best: { l: number; a: number; wide: number }[][];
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
/** Flug: l = Runden (-3..3, plus = rechts herum), a = Winkel (0 = geradeaus, plus = rechts) */
export function discFly(L: Pick<Layout, 'baskets' | 'trees'>, l: number, a: number): Flight {
  const n = Math.min(3, Math.abs(Math.round(l)));
  let x = 0;
  let z = DISC.z0;
  let h = a;
  const path: Spot[] = [{ x, z }];
  const steps = Math.round(DISC.reach[n] / STEP);
  let hit = -1;
  let tree = false;
  for (let i = 0; i < steps; i++) {
    h += Math.sign(l) * n * DISC.bend * STEP;
    x += Math.sin(h) * STEP;
    z -= Math.cos(h) * STEP;
    path.push({ x, z });
    hit = L.baskets.findIndex((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < DISC.basket ** 2);
    tree = hit < 0 && L.trees.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < DISC.tree ** 2);
    if (hit >= 0 || tree || Math.abs(x) > DISC.W) break;
  }
  return { path, hit, tree, ms: Math.round((((path.length - 1) * STEP) / DISC.speed[n]) * 1000) };
}

/** Sichere Würfe auf einen Korb: je Rundenzahl und Drehrichtung die Mitte des breitesten Winkelbereichs, der trifft */
function plans(L: Pick<Layout, 'baskets' | 'trees'>, k: number) {
  const out: { l: number; a: number; wide: number }[] = [];
  const b = L.baskets[k];
  const dir = Math.atan2(b.x, DISC.z0 - b.z);
  const S = 0.03;
  for (const l of [1, 2, 3, -1, -2, -3]) {
    if (DISC.reach[Math.abs(l)] < Math.hypot(b.x, DISC.z0 - b.z) - 0.5) continue;
    let from = 0;
    let run = 0;
    let best = { l, a: 0, wide: 0 };
    for (let i = -24; i <= 25; i++) {
      const a = dir + i * S;
      if (i < 25 && discFly(L, l, a).hit === k) {
        if (!run++) from = a;
      } else {
        if (run * S > best.wide) best = { l, a: from + ((run - 1) * S) / 2, wide: run * S };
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
      // Erst freie Bahn, dann ein Baum vor dem fernen Korb, dann vor dem mittleren, am Ende vor beiden
      const front = [[], [2], [1], [1, 2], [1, 2]][Math.min(p, 4)];
      const trees = front.map((k) => {
        const u = 0.5 + rng.next() * 0.12;
        return { x: baskets[k].x * u, z: DISC.z0 + (baskets[k].z - DISC.z0) * u };
      });
      if (trees.some((t) => baskets.some((b) => Math.hypot(b.x - t.x, b.z - t.z) < 1.7))) continue;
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

/** Ein Wurf: Zeitpunkt (ms), Runden, Winkel, getroffener Korb */
export type Toss = [t: number, l: number, a: number, hit: number];

/** Ein Bot sucht sich den lohnendsten Korb und wirft wirklich, nur eben nie ganz genau */
export function discBot(diff: Difficulty, seed: number, id: string): BotTrace<Toss[]> {
  const rng = simRng(seed, `disc:${id}`);
  const course = courseOf(seed);
  const sd = bySkill(diff, 0.12, 0.085, 0.055);
  const steps: [number, number][] = [];
  const tosses: Toss[] = [];
  let score = 0;
  let t = 500;
  for (;;) {
    const L = layoutAt(course, t);
    // Erwartete Punkte je Sekunde
    let pick = { l: 1, a: 0, wide: 0 };
    let bv = -1;
    L.best.forEach((ps, k) =>
      ps.slice(0, 2).forEach((p) => {
        const v = ((Math.min(1, p.wide / (sd * 3)) * POINTS[k]) / (1.1 + Math.abs(p.l) * 0.35)) * (0.75 + rng.next() * 0.5);
        if (v > bv) [bv, pick] = [v, p];
      }),
    );
    t += bySkill(diff, 1000, 800, 620) + Math.abs(pick.l) * bySkill(diff, 480, 400, 330) + rng.next() * 350;
    if (t >= DISC.duration) break;
    // Steht inzwischen alles neu, zielt er noch einmal
    if (layoutAt(course, t) !== L) continue;
    const a = pick.a + rng.gauss(0, sd);
    const f = discFly(L, pick.l, a);
    tosses.push([Math.round(t), pick.l, Math.round(a * 1000) / 1000, f.hit]);
    if (f.hit >= 0) {
      score += POINTS[f.hit];
      steps.push([Math.round(t + f.ms), score]);
    }
    t += DISC.again;
  }
  return { score, fin: DISC.duration, steps, extra: tosses };
}
