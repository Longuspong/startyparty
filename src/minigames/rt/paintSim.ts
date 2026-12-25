import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtSim, type RtSnap } from './types';

/**
 * Schleuderklecks: Eine Scheibe mit Nägeln dreht sich, alle werfen Farbballons darauf.
 * Halten: Der Ballon wächst. Loslassen: Er fliegt. Er platzt nur auf einem Nagel, sonst hüpft er mit „Boing“ davon.
 * Der Flug dauert, und die Scheibe dreht sich weiter: Man muss dorthin zielen, wo der Nagel gleich ist.
 * Wer zu lange hält, bekommt den Ballon selbst ab. Ein getroffener Nagel versinkt, woanders kommt ein neuer.
 * Zweimal dreht die Scheibe um, zum Schluss läuft sie schneller und hat mehr Nägel. Nach 40 Sekunden zählt die Fläche.
 *
 * Gezielt wird auf eine Stelle der Scheibe, nicht der Wiese: So trifft jeder, was er auf seinem Handy sieht, auch bei träger Verbindung.
 * Das Blatt ist ein rundes Raster. Der Host schickt es nur, wenn sich etwas geändert hat.
 */
export const PAINT = {
  rings: 26,
  spokes: 120,
  /** So lange wird geworfen, danach steht das fertige Bild noch kurz im Rahmen */
  play: 40000,
  duration: 43600,
  /** Drehung (Bogenmaß je Sekunde) ab diesen Zeiten (ms), dazwischen wird weich gewechselt */
  turns: [[0, 0.75], [14000, -0.95], [28000, 1.25]] as [number, number][],
  ease: 900,
  /** So lange vorher wird der Wechsel angesagt */
  warn: 1600,
  /** Flugzeit eines Ballons, Pause bis zum nächsten (ms) */
  fly: 650,
  reload: 350,
  /** Der Ballon ist nach so vielen Sekunden voll, wackelt, und platzt dann in der Hand */
  full: 1.2,
  shaky: 2.1,
  pop: 3,
  /** Danach muss man sich so lange abwischen (ms) */
  mess: 1300,
  /** So nah muss der Ballon an den Nagel (1 = ganze Scheibe): klein, und so viel mehr, wenn er voll ist */
  hit: 0.075,
  more: 0.075,
  /** Nägel: Grundzahl plus einer je Spieler, zum Schluss noch mehr */
  nails: 2,
  extra: 3,
  /** Getroffen: So lange dauert es, bis woanders ein neuer steht; so lange fährt er heraus (ms) */
  back: 800,
  rise: 260,
};
const { rings: NR, spokes: NA } = PAINT;
const TAU = Math.PI * 2;

const PACK = 22;
export function packCells(c: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < c.length; i += PACK) {
    let v = 0;
    for (let k = Math.min(c.length, i + PACK) - 1; k >= i; k--) v = v * 5 + c[k];
    out.push(v);
  }
  return out;
}
export function unpackCells(w: number[], from: number, c: Uint8Array) {
  for (let i = 0, j = from; i < c.length; i += PACK, j++) {
    let v = w[j];
    for (let k = i; k < Math.min(c.length, i + PACK); k++) {
      c[k] = v % 5;
      v = Math.floor(v / 5);
    }
  }
}

/** Das Blatt: Farbe je Feld (0 = leer) und wie weit sie noch nach außen läuft */
export interface Sheet {
  c: Uint8Array;
  flow: Uint8Array;
}
export const newSheet = (): Sheet => ({ c: new Uint8Array(NR * NA), flow: new Uint8Array(NR * NA) });

/** Fester Zufall je Speiche: Dort läuft die Farbe immer etwas weiter oder kürzer, das gibt Fransen */
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Wie weit sich die Scheibe gedreht hat (Bogenmaß, von oben gesehen gegen den Uhrzeiger). Überall gleich gerechnet */
export function turnAt(ms: number) {
  const { turns, ease, play } = PAINT;
  let a = 0;
  let was = 0;
  const add = (from: number, to: number, start: number, len: number) => {
    const t = ms - start;
    if (t > 0) a += ((to - from) * (t < len ? (t * t) / (2 * len) : t - len / 2)) / 1000;
  };
  for (const [at, v] of turns) {
    if (at) add(was, v, at, ease);
    else a += (v * ms) / 1000;
    was = v;
  }
  // Am Ende rollt sie aus
  add(was, 0, play, 700);
  return a;
}
/** Feste Seite jedes Spielers: Der erste sitzt unten, die anderen gleichmäßig rundherum */
export const seatOf = (i: number, n: number) => -Math.PI / 2 + (i * TAU) / n;

/** Ein runder Klecks (r = Abstand zur Mitte, a = Winkel auf dem Blatt, b = Halbmesser, who = 1 bis 4), der am äußeren Rand weiterläuft */
export function blob(s: Sheet, r: number, a: number, b: number, who: number, run = 0) {
  for (let k = Math.max(0, Math.ceil((r - b) * NR - 0.5)); k <= Math.min(NR - 1, Math.floor((r + b) * NR - 0.5)); k++) {
    const q = (k + 0.5) / NR;
    const cos = (q * q + r * r - b * b) / (2 * q * r);
    if (cos >= 1) continue;
    const w = cos <= -1 ? Math.PI : Math.acos(cos);
    for (let j = Math.ceil(((a - w) / TAU) * NA - 0.5); j <= Math.floor(((a + w) / TAU) * NA - 0.5); j++) {
      const i = k * NA + (((j % NA) + NA) % NA);
      s.c[i] = who;
      s.flow[i] = 0;
    }
  }
  if (!run) return;
  const w = r <= b ? Math.PI : Math.asin(b / r) * 0.95;
  for (let j = Math.ceil(((a - w) / TAU) * NA - 0.5); j <= Math.floor(((a + w) / TAU) * NA - 0.5); j++) {
    const d = ((j + 0.5) / NA) * TAU - a;
    const k = Math.floor((r * Math.cos(d) + Math.sqrt(Math.max(0, b * b - (r * Math.sin(d)) ** 2))) * NR - 0.5);
    const n = ((j % NA) + NA) % NA;
    if (k >= 0 && k < NR && s.c[k * NA + n] === who) s.flow[k * NA + n] = Math.round(run * hash(n + who * 7) ** 1.7);
  }
}

/** Ein Ballon platzt: großer Klecks, dazu Spritzer, die die Drehung nach außen und nach hinten zieht */
export function splat(s: Sheet, r: number, a: number, size: number, who: number, way: number, rnd: () => number) {
  const b = 0.095 + 0.125 * size;
  const n = 4 + Math.round(size * 6);
  for (let i = 0; i < n; i++) {
    const out = b * (1 + rnd() * 1.1);
    const w = (rnd() - 0.5) * 2.4;
    // Vom Klecks aus nach außen, mal links, mal rechts, und immer etwas gegen die Drehung
    const [x, y] = [r + Math.cos(w) * out, Math.sin(w) * out - way * out * 0.35];
    const q = Math.hypot(x, y);
    if (q < 0.98) blob(s, q, a + Math.atan2(y, x), 0.022 + rnd() * 0.03, who);
  }
  blob(s, r, a, b, who, 3 + size * 5);
}

/** Frische Farbe rückt einen Ring nach außen und bleibt dabei etwas hinter der Drehung zurück. false = alles liegt still */
export function creep(s: Sheet, way: number) {
  let any = false;
  for (let k = NR - 1; k >= 0; k--)
    for (let j = 0; j < NA; j++) {
      const i = k * NA + j;
      const f = s.flow[i];
      if (!f) continue;
      any = true;
      s.flow[i] = 0;
      if (k === NR - 1) continue;
      const o = (k + 1) * NA + (k % 2 ? j : (j + NA - Math.sign(way)) % NA);
      s.c[o] = s.c[i];
      s.flow[o] = f - 1;
    }
  return any;
}

/** Fläche je Farbe in Prozent: Ringe weiter außen sind größer */
export function areas(c: Uint8Array) {
  const n = [0, 0, 0, 0, 0];
  for (let k = 0; k < NR; k++) for (let j = 0; j < NA; j++) n[c[k * NA + j]] += 2 * k + 1;
  return n.slice(1).map((v) => Math.round((v / (NR * NR * NA)) * 1000) / 10);
}

/** Zustand eines Spielers: bereit oder Pause, hält einen Ballon, hat ihn selbst abbekommen */
export const PST = { idle: 0, hold: 1, mess: 2 } as const;
/** Was aus einem Ballon wurde */
export const BST = { fly: 0, splat: 1, boing: 2 } as const;
/** Auf der Scheibe: x nach rechts, y nach oben (Drehung 0, 1 = Rand) */
export interface Nail {
  id: number;
  x: number;
  y: number;
  /** Steht seit (ms) */
  at: number;
}
export interface Ball {
  who: number;
  x: number;
  y: number;
  size: number;
  /** Abwurf (ms) */
  at: number;
  st: number;
}
export interface PaintView {
  pct: number[];
  nails: Nail[];
  balls: Ball[];
  /** Ab hier steht das gepackte Blatt, -1 = diesmal nicht dabei */
  cells: number;
}
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const pack = (v: Omit<PaintView, 'cells'>) => [...v.pct, v.nails.length, ...v.nails.flatMap((n) => [n.id, r3(n.x), r3(n.y), Math.round(n.at)]), v.balls.length, ...v.balls.flatMap((b) => [b.who, r3(b.x), r3(b.y), r2(b.size), Math.round(b.at), b.st])];
export function readPaint(w: number[]): PaintView {
  let i = 4;
  const nails = Array.from({ length: w[i++] ?? 0 }, () => ({ id: w[i++], x: w[i++], y: w[i++], at: w[i++] }));
  const balls = Array.from({ length: w[i++] ?? 0 }, () => ({ who: w[i++], x: w[i++], y: w[i++], size: w[i++], at: w[i++], st: w[i++] }));
  return { pct: w.slice(0, 4), nails, balls, cells: w.length > i ? i : -1 };
}

/** So voll ist ein Ballon nach s Sekunden Halten (0 bis 1) */
export const sizeOf = (s: number) => Math.min(1, s / PAINT.full);
/** So weit darf er neben dem Nagel landen */
export const reachOf = (size: number) => PAINT.hit + PAINT.more * size;

export function paintSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const n = ids.length;
  const sheet = newSheet();
  const play = Math.min(PAINT.play, duration);
  const f = ids.map((id) => ({
    st: PST.idle as number,
    /** Sekunden gehalten, frei ab (ms) */
    held: 0,
    free: 0,
    was: false,
    // Nur für Bots: welcher Nagel, wie groß der Ballon werden soll, wann er zu zielen anfängt
    D: diffs[id] ?? ('medium' as Difficulty),
    nail: -1,
    want: 0,
    wait: 300 + rng.next() * 900,
  }));
  let t = 0;
  let tick = 0;
  let nextId = 0;
  let nails: Nail[] = [];
  let balls: Ball[] = [];
  /** Hier kommen gleich neue Nägel (ms) */
  let due: number[] = [];
  let sent = true;
  let last = 0;

  const grow = (at: number) => {
    let best = { x: 0.5, y: 0 };
    let bv = -1;
    // Möglichst weit weg von den anderen
    for (let k = 0; k < 14 && bv < 0.42; k++) {
      const r = Math.sqrt(0.03 + rng.next() * 0.68);
      const a = rng.next() * TAU;
      const p = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      const v = Math.min(9, ...nails.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
      if (v > bv) [bv, best] = [v, p];
    }
    nails.push({ id: nextId++, ...best, at });
  };
  for (let i = 0; i < PAINT.nails + n; i++) grow(-1000);

  const colorAt = (x: number, y: number) => {
    const k = Math.min(NR - 1, Math.floor(Math.hypot(x, y) * NR));
    return sheet.c[k * NA + (((Math.floor((Math.atan2(y, x) / TAU) * NA) % NA) + NA) % NA)];
  };
  const toss = (i: number, x: number, y: number) => {
    const me = f[i];
    const l = Math.max(1, Math.hypot(x, y));
    balls.push({ who: i, x: x / l, y: y / l, size: sizeOf(me.held), at: t, st: BST.fly });
    me.st = PST.idle;
    me.held = 0;
    me.free = t + PAINT.reload;
  };
  /** Bot: sucht sich einen Nagel, bläst auf und wirft. Er zielt nie ganz genau */
  const think = (i: number): { b: boolean; x: number; y: number } => {
    const me = f[i];
    if (me.st === PST.idle) {
      if (t < me.free + me.wait) return { b: false, x: 0, y: 0 };
      let bv = -1;
      for (const q of nails) {
        // Lieber dort, wo noch nicht die eigene Farbe liegt, und wo keiner schneller ist
        const v = rng.next() + (colorAt(q.x, q.y) === i + 1 ? 0 : 0.5) + Math.hypot(q.x, q.y) * 0.4 - (balls.some((b) => !b.st && Math.hypot(b.x - q.x, b.y - q.y) < 0.15) ? 2 : 0);
        if (v > bv) [bv, me.nail] = [v, q.id];
      }
      me.want = bySkill(me.D, 0.35, 0.6, 0.95) + rng.next() * bySkill(me.D, 0.7, 0.5, 0.3);
      // Manchmal vergisst er sich beim Aufblasen
      if (rng.chance(bySkill(me.D, 0.07, 0.03, 0))) me.want = 9;
      return { b: true, x: 0, y: 0 };
    }
    const q = nails.find((v) => v.id === me.nail);
    if (me.held < me.want && q) return { b: true, x: 0, y: 0 };
    me.wait = rng.next() * bySkill(me.D, 1300, 750, 300);
    if (!q) {
      // Jemand war schneller: Er sucht sich gleich den nächsten und bläst weiter
      if (!nails.length || me.held > PAINT.shaky) return { b: false, x: rng.next() - 0.5, y: rng.next() - 0.5 };
      me.nail = rng.pick(nails).id;
      me.want = me.held + bySkill(me.D, 0.6, 0.4, 0.25);
      return { b: true, x: 0, y: 0 };
    }
    const sd = bySkill(me.D, 0.135, 0.095, 0.06);
    return { b: false, x: q.x + rng.gauss(0, sd), y: q.y + rng.gauss(0, sd) };
  };

  return {
    step(dt, inputs, bots) {
      if (t >= duration) return;
      t += dt * 1000;
      tick++;
      const way = Math.sign(turnAt(t + 20) - turnAt(t));
      if (tick % 2 === 0 && creep(sheet, way || 1)) sent = false;
      if (t < play) {
        // Reihum anfangen, damit niemand immer zuerst dran ist
        for (let q = 0; q < n; q++) {
          const i = (q + tick) % n;
          const me = f[i];
          const p = bots.has(ids[i]) ? think(i) : (inputs[ids[i]] ?? { b: false, x: 0, y: 0 });
          if (me.st === PST.mess && t >= me.free) me.st = PST.idle;
          // Nach dem Abwischen muss der Finger erst einmal weg
          if (me.st === PST.idle && p.b && !me.was && t >= me.free) me.st = PST.hold;
          if (me.st === PST.idle && !p.b) me.was = false;
          if (me.st !== PST.hold) continue;
          me.was = true;
          if (p.b) {
            me.held += dt;
            if (me.held < PAINT.pop) continue;
            me.st = PST.mess;
            me.held = 0;
            me.free = t + PAINT.mess;
          } else {
            me.was = false;
            toss(i, p.x, p.y);
          }
        }
      } else for (const me of f) [me.st, me.held] = [PST.idle, 0];
      // Landen zwei im selben Moment, bekommt der den Nagel, der genauer gezielt hat
      const off = (b: Ball) => Math.min(9, ...nails.map((q) => Math.hypot(q.x - b.x, q.y - b.y)));
      const down = balls.filter((b) => !b.st && t >= b.at + PAINT.fly);
      if (down.length > 1) down.sort((a, b) => off(a) - off(b));
      for (const b of down) {
        let near = reachOf(b.size);
        let hit = -1;
        nails.forEach((q, k) => {
          const d = Math.hypot(q.x - b.x, q.y - b.y);
          if (d < near && t - q.at > PAINT.rise * 0.5) [near, hit] = [d, k];
        });
        b.st = hit < 0 || t > play + PAINT.fly ? BST.boing : BST.splat;
        if (hit < 0) continue;
        const q = nails[hit];
        [b.x, b.y] = [q.x, q.y];
        nails.splice(hit, 1);
        splat(sheet, Math.max(0.02, Math.hypot(q.x, q.y)), Math.atan2(q.y, q.x), b.size, b.who + 1, way || 1, () => rng.next());
        sent = false;
        due.push(t + PAINT.back);
      }
      balls = balls.filter((b) => t < b.at + PAINT.fly + 700);
      // Zum Schluss kommen mehr Nägel
      if (last < PAINT.turns[2][0] && t >= PAINT.turns[2][0]) for (let k = 0; k < PAINT.extra; k++) due.push(t + k * 250);
      last = t;
      while (due.length && due[0] <= t) {
        due.shift();
        if (t < play - 600) grow(t);
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [0, 0, 0, f[i].st, r2(f[i].held)]));
      const w = pack({ pct: areas(sheet.c), nails, balls });
      // Das ganze Blatt nur nach Änderungen, und ab und zu für den Fall, dass etwas verloren ging
      if (!sent || tick % 45 === 0 || t >= play) {
        sent = true;
        w.push(...packCells(sheet.c));
      }
      return { t: Math.round(t), p, w };
    },
    done: () => t >= duration,
    scores: () => {
      const v = areas(sheet.c);
      return Object.fromEntries(ids.map((id, i) => [id, v[i]]));
    },
  };
}
