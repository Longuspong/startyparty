import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Nimmersatt: Schlangen gleiten über den Tisch und fressen Streusel. Jeder Happen macht länger.
 * Wer mit dem Kopf gegen eine andere Schlange stößt, platzt: Die Hälfte bleibt als Futter liegen, und er kommt
 * kürzer wieder. Stoßen zwei Köpfe zusammen, platzt der Kürzere (gleich lang: beide). Flitzen (Knopf halten) kostet Länge. Der eigene Körper und der Rand tun nichts.
 * Wer am Ende am längsten ist, gewinnt.
 */
export const SNAKE = {
  W: 6.6,
  D: 10.6,
  speed: 3.6,
  /** Lange Schlangen sind träger: So viel langsamer je Happen, höchstens ein Viertel */
  heavy: 0.0035,
  dash: 1.75,
  /** Flitzen kostet so viele Happen pro Sekunde, und nur, solange man mehr als den Anfang hat */
  dashCost: 2.2,
  turn: 6.6,
  r: 0.42,
  /** Länge zu Beginn (Happen) und wie viel Weg ein Happen lang ist; was dazukommt, zählt nur halb, sonst ist der Tisch bald voll */
  start: 8,
  unit: 0.3,
  more: 0.12,
  /** Alle so viele Schritte (1/30 s) kommt ein neuer Streusel dazu */
  grow: 8,
  /** Abstand der gemerkten Wegpunkte */
  gap: 0.15,
  /** So weit muss der Daumen vom Mittelpunkt weg sein */
  dead: 0.15,
  food: 26,
  slots: 70,
  eat: 0.62,
  star: 5,
  starPause: 5,
  back: 1.7,
  safe: 1.6,
  /** Kopf zu Kopf, bis zu diesem Abstand gilt es als Zusammenstoß der Köpfe */
  heads: 0.95,
  /** So viel Länge muss man voraus sein, um einen Zusammenstoß der Köpfe zu überstehen */
  even: 1,
  duration: 60000,
  /** Nur jeder so vielte Schnappschuss trägt das Futter bzw. die ganzen Körper (für alle, die erst dazukommen) */
  foodEvery: 3,
  bodyEvery: 15,
};
/** Zustand: gleitet, flitzt, geschützt, geplatzt */
export const SS = { go: 0, dash: 1, safe: 2, out: 3 } as const;
/** Vorn in w: Art (0 = nichts weiter, 1 = Futter folgt, 2 = Futter und Körper), wie oft geplatzt wurde, wer zuletzt, durch wen, an welcher Stelle, Stern-Feld */
export const SN = { kind: 0, bursts: 1, who: 2, by: 3, at: 4, head: 5 } as const;

/** Ort als eine Zahl (auf 5 cm genau) */
export const packXZ = (x: number, z: number) => Math.round((x + 15) * 20) * 1000 + Math.round((z + 15) * 20);
export const unpackXZ = (n: number): [number, number] => [Math.floor(n / 1000) / 20 - 15, (n % 1000) / 20 - 15];

interface Worm {
  id: string;
  x: number;
  z: number;
  h: number;
  /** Weg des Kopfes, neuester Punkt zuerst */
  path: [number, number][];
  acc: number;
  len: number;
  st: number;
  t: number;
  /** Bot */
  want: number;
  think: number;
  dash: boolean;
}
/** Wie lang der Körper auf dem Tisch ist */
export const bodyLen = (len: number) => SNAKE.start * SNAKE.unit + (len - SNAKE.start) * SNAKE.more;
/** Dicke wächst nur wenig mit */
export const thick = (len: number) => SNAKE.r * (1 + Math.min(0.35, (len - SNAKE.start) * 0.007));
/** Dicke an einer Stelle des Körpers (d = Weg bis zum Schwanzende): hinten läuft er spitz zu. Zeichnung und Treffer nehmen dieselbe */
export const taper = (d: number) => Math.min(1, Math.max(0, d) / 1.4 + 0.35);
/** Der Kopf ist etwas dicker als der Körper */
export const HEAD = 1.2;
/** So viel dürfen sich zwei Schlangen überlappen, ehe es zählt: Es trifft nur, was man auch sieht */
const SLACK = 0.15;
/** Eine Lenkbewegung: neue Richtung nach dt Sekunden */
export function steer(h: number, want: number, dt: number) {
  const da = Math.atan2(Math.sin(want - h), Math.cos(want - h));
  return h + Math.max(-SNAKE.turn * dt, Math.min(SNAKE.turn * dt, da));
}
export const pace = (len: number, dash: boolean) => SNAKE.speed * (1 - Math.min(0.25, (len - SNAKE.start) * SNAKE.heavy)) * (dash ? SNAKE.dash : 1);

export function snakeSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const { W, D } = SNAKE;
  const SPOT: [number, number, number][] = [[-4, 7.5, Math.PI], [4, -7.5, 0], [4, 7.5, Math.PI], [-4, -7.5, 0]];
  const start = rng.int(0, 3);
  const worms: Worm[] = ids.map((id, i) => {
    const [x, z, h] = SPOT[(i + (ids.length > 2 ? start : (start % 2) * 2)) % 4];
    return { id, x, z, h, path: [], acc: 0, len: SNAKE.start, st: SS.safe, t: 0, want: h, think: 0, dash: false };
  });
  const lay = (w: Worm) => {
    // Beim Erscheinen liegt der Körper gerade hinter dem Kopf
    w.path = Array.from({ length: Math.ceil(bodyLen(w.len) / SNAKE.gap) }, (_, i) => [w.x - Math.sin(w.h) * i * SNAKE.gap, w.z - Math.cos(w.h) * i * SNAKE.gap]);
  };
  worms.forEach(lay);
  /** Futter: Ort, Wert (1 oder Stern), 0 = Platz frei */
  const food = Array.from({ length: SNAKE.slots }, () => ({ x: 0, z: 0, v: 0 }));
  let starAt = 3;
  let t = 0;
  let tick = 0;
  let bursts = 0;
  let who = -1;
  let by = -1;
  let where = -1;
  const put = (x: number, z: number, v: number) => {
    const f = food.find((k, i) => !k.v && (v > 1 ? i === 0 : i > 0));
    if (f) Object.assign(f, { x: Math.max(-W + 0.4, Math.min(W - 0.4, x)), z: Math.max(-D + 0.4, Math.min(D - 0.4, z)), v });
  };
  const scatter = () => put((rng.next() * 2 - 1) * (W - 0.5), (rng.next() * 2 - 1) * (D - 0.5), 1);
  for (let i = 0; i < SNAKE.food; i++) scatter();
  const solid = (w: Worm) => w.st === SS.go || w.st === SS.dash;
  /** Letzter Wegpunkt, der noch zum Körper gehört */
  const tail = (w: Worm) => Math.min(w.path.length, Math.ceil(bodyLen(w.len) / SNAKE.gap));
  /** Trifft ein Kopf an dieser Stelle einen fremden Körper? */
  const touch = (me: Worm, x: number, z: number, pad: number) => {
    for (const o of worms) {
      if (o === me || !solid(o)) continue;
      const mine = thick(me.len) * HEAD - SLACK + pad;
      const body = thick(o.len);
      const L = bodyLen(o.len);
      if ((o.x - x) ** 2 + (o.z - z) ** 2 < (mine + body * HEAD) ** 2) return o;
      for (let i = 1, n = tail(o); i < n; i++) if ((o.path[i][0] - x) ** 2 + (o.path[i][1] - z) ** 2 < (mine + body * taper(L - i * SNAKE.gap)) ** 2) return o;
    }
    return null;
  };
  const burst = (w: Worm, killer: Worm | null) => {
    const lose = Math.max(3, Math.floor(w.len / 2));
    const n = tail(w);
    for (let i = 0; i < lose; i++) {
      const [x, z] = w.path[Math.min(n - 1, Math.floor((i / lose) * n))];
      put(x + (rng.next() - 0.5) * 0.7, z + (rng.next() - 0.5) * 0.7, 1);
    }
    w.len = Math.max(SNAKE.start, w.len - lose);
    w.st = SS.out;
    w.t = 0;
    bursts++;
    who = worms.indexOf(w);
    by = killer ? worms.indexOf(killer) : -1;
    where = packXZ(w.x, w.z);
  };
  const think = (w: Worm, dt: number) => {
    if ((w.think -= dt) > 0) return;
    const df = diffs[w.id] ?? 'medium';
    w.think = bySkill(df, 0.32, 0.2, 0.11) * (0.7 + rng.next() * 0.6);
    // Lohnendstes Futter: viel, nah und möglichst voraus
    let goal: number | null = null;
    let gv = 0;
    for (const f of food) {
      if (!f.v) continue;
      const d = Math.hypot(f.x - w.x, f.z - w.z);
      const a = Math.atan2(f.x - w.x, f.z - w.z);
      const da = Math.abs(Math.atan2(Math.sin(a - w.h), Math.cos(a - w.h)));
      const near = food.reduce((s, k) => s + (k.v && Math.hypot(k.x - f.x, k.z - f.z) < 1.3 ? k.v : 0), 0);
      const v = near / (d + 0.6 + da * 0.9);
      if (v > gv) [gv, goal] = [v, a];
    }
    const look = bySkill(df, 1.2, 1.9, 2.8);
    let best = w.want;
    let bs = -Infinity;
    for (let k = -6; k <= 6; k++) {
      const h = w.h + k * 0.4;
      let free = look;
      let x = w.x;
      let z = w.z;
      let a = w.h;
      for (let d = 0.3; d <= look; d += 0.3) {
        a += Math.max(-0.45, Math.min(0.45, Math.atan2(Math.sin(h - a), Math.cos(h - a))));
        x += Math.sin(a) * 0.3;
        z += Math.cos(a) * 0.3;
        if (touch(w, x, z, 0.14)) {
          free = d;
          break;
        }
      }
      const off = goal === null ? 0 : Math.abs(Math.atan2(Math.sin(h - goal), Math.cos(h - goal)));
      const s = (free / look) * 5 - off + (rng.next() - 0.5) * bySkill(df, 1.3, 0.5, 0.15);
      if (s > bs) [bs, best] = [s, h];
    }
    w.want = best;
    w.dash = w.len > SNAKE.start + 6 && gv > 1.6 && rng.chance(bySkill(df, 0, 0.12, 0.3));
  };

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      if (t * 1000 >= duration) return;
      t += dt;
      tick++;
      for (const w of worms) {
        w.t += dt;
        if (w.st === SS.out) {
          if (w.t < SNAKE.back) continue;
          // Zurück an der freiesten der vier Ecken
          const free = (p: [number, number, number]) => Math.min(...worms.filter((o) => o !== w && o.st !== SS.out).flatMap((o) => o.path.slice(0, tail(o)).map(([x, z]) => Math.hypot(x - p[0], z - p[1]))), 99);
          const p = SPOT.reduce((a, b) => (free(b) > free(a) ? b : a));
          [w.x, w.z, w.h] = p;
          w.want = w.h;
          w.st = SS.safe;
          w.t = 0;
          lay(w);
          continue;
        }
        let dash = false;
        if (bots.has(w.id)) {
          think(w, dt);
          dash = w.dash;
        } else {
          const i = inputs[w.id];
          if (i && Math.hypot(i.x, i.y) > SNAKE.dead) w.want = Math.atan2(i.x, -i.y);
          dash = !!i?.b;
        }
        // Der Schutz endet erst, wenn man niemanden mehr berührt: sonst platzt man, ohne etwas getan zu haben
        if (w.st === SS.safe && w.t >= SNAKE.safe && (w.t > SNAKE.safe * 2.5 || !touch(w, w.x, w.z, 0.1))) w.st = SS.go;
        if (w.st !== SS.safe) {
          dash &&= w.len > SNAKE.start;
          w.st = dash ? SS.dash : SS.go;
          if (dash) w.len = Math.max(SNAKE.start, w.len - SNAKE.dashCost * dt);
        }
        w.h = steer(w.h, w.want, dt);
        const v = pace(w.len, w.st === SS.dash) * dt;
        const nx = w.x + Math.sin(w.h) * v;
        const nz = w.z + Math.cos(w.h) * v;
        // Am Rand entlanggleiten statt platzen
        const R = SNAKE.r;
        w.x = Math.max(-W + R, Math.min(W - R, nx));
        w.z = Math.max(-D + R, Math.min(D - R, nz));
        w.acc += Math.hypot(w.x - (w.path[0]?.[0] ?? 9e9), w.z - (w.path[0]?.[1] ?? 9e9)) >= SNAKE.gap ? 1 : 0;
        if (w.acc) {
          w.acc = 0;
          w.path.unshift([w.x, w.z]);
          w.path.length = Math.min(w.path.length, 700);
        }
        for (const [i, f] of food.entries()) {
          if (!f.v || Math.hypot(f.x - w.x, f.z - w.z) > SNAKE.eat + (i ? 0 : 0.2)) continue;
          w.len += f.v;
          f.v = 0;
          if (!i) starAt = t + SNAKE.starPause;
        }
      }
      // Wer mit dem Kopf in eine andere Schlange fährt, platzt. Fahren beide aufeinander zu, trifft es den Kürzeren
      const into = (a: Worm, b: Worm) => (b.x - a.x) * Math.sin(a.h) + (b.z - a.z) * Math.cos(a.h) > 0.25 * Math.hypot(b.x - a.x, b.z - a.z);
      const hit: [Worm, Worm][] = [];
      for (const w of worms) {
        if (!solid(w)) continue;
        const o = touch(w, w.x, w.z, 0);
        if (!o) continue;
        let [mine, other] = [true, false];
        if (Math.hypot(o.x - w.x, o.z - w.z) < SNAKE.heads) {
          [mine, other] = [into(w, o), into(o, w)];
          if (mine === other) [mine, other] = [w.len < o.len + SNAKE.even, o.len < w.len + SNAKE.even];
        }
        if (mine) hit.push([w, o]);
        if (other) hit.push([o, w]);
      }
      for (const [w, o] of hit) if (solid(w)) burst(w, o);
      let n = 0;
      for (let i = 1; i < food.length; i++) if (food[i].v) n++;
      if (n < SNAKE.food && tick % SNAKE.grow === 0) scatter();
      if (!food[0].v && t >= starAt) put((rng.next() * 2 - 1) * (W - 1.5), (rng.next() * 2 - 1) * (D - 2.5), SNAKE.star);
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const w of worms) p[w.id] = [r2(w.x), r2(w.z), r2(w.h), w.st, Math.round(w.len * 10) / 10];
      const kind = tick % SNAKE.bodyEvery === 0 ? 2 : tick % SNAKE.foodEvery === 0 || t * 1000 >= duration ? 1 : 0;
      const w = [kind, bursts, who, by, where];
      if (kind) w.push(...food.map((f) => (f.v ? packXZ(f.x, f.z) : -1)));
      // Körper: Zahl der Punkte, dann jeder zweite Wegpunkt
      if (kind === 2)
        for (const k of worms) {
          const pts = k.st === SS.out ? [] : k.path.slice(0, tail(k)).filter((_, i) => i % 2 === 0);
          w.push(pts.length, ...pts.map(([x, z]) => packXZ(x, z)));
        }
      return { t: Math.round(t * 1000), p, w };
    },
    done: () => t * 1000 >= duration,
    scores: () => Object.fromEntries(worms.map((w) => [w.id, Math.round(w.len)])),
  };
}
