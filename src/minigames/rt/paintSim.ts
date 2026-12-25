import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtSim, type RtSnap } from './types';

/**
 * Schleuderklecks: Ein rundes Blatt dreht sich, wie beim Schleuderbild auf dem Jahrmarkt. Jeder hat an seiner Seite eine Düse:
 * Halten = Farbe läuft, schieben = Düse zur Mitte oder zum Rand, loslassen = der Tank füllt sich.
 * Die Drehung zieht frische Farbe nach außen, und wer zuletzt malt, liegt oben.
 * Alle 10 Sekunden kommt ein Ruck: Farbe am Rand fliegt herunter, und was in der Mitte liegt, platzt zu einem Stern auf.
 * Nach dem letzten Ruck hält auch der Rand. Nach 40 Sekunden zählt die Fläche.
 * Das Blatt ist ein rundes Raster. Der Host schickt es ein paar Mal pro Sekunde, dazwischen malt das Handy selbst weiter.
 */
export const PAINT = {
  rings: 26,
  spokes: 120,
  /** So lange wird gemalt, danach steht das fertige Bild noch kurz im Rahmen */
  play: 40000,
  duration: 43600,
  /** Ruck (ms) und wie lange vorher er angekündigt wird */
  jolts: [10000, 20000, 30000],
  warn: 3000,
  /** Halbmesser eines Kleckses (1 = ganzes Blatt) */
  brush: 0.052,
  /** Bis hierhin ist Mitte, ab hier ist Rand */
  core: 0.28,
  rim: 0.84,
  /** Voller Tank reicht so lange, leerer Tank füllt sich in dieser Zeit (Sekunden) */
  tank: 3,
  fill: 2,
  /** Drehung (Bogenmaß je Sekunde), Schwung durch den Ruck und wie schnell er nachlässt */
  spin: 2.3,
  boost: 8,
  calm: 0.55,
  /** So schnell fährt die Düse (Blätter je Sekunde) */
  slide: 1.8,
  /** Weiter innen und außen kommt sie nicht */
  near: 0.04,
  far: 0.96,
  /** Nur jeder so vielte Schnappschuss trägt das ganze Blatt */
  every: 6,
};
const { rings: NR, spokes: NA } = PAINT;
const TAU = Math.PI * 2;
/** Zusatzwerte: Fläche je Farbe in Prozent (vier Plätze), dann das gepackte Blatt */
export const PTW = { pct: 0, head: 4 } as const;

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

/** Das Blatt: Farbe je Feld (0 = leer), wie weit sie noch nach außen läuft, und wie viel in der Mitte liegt */
export interface Sheet {
  c: Uint8Array;
  flow: Uint8Array;
  wet: Float32Array;
}
export const newSheet = (): Sheet => ({ c: new Uint8Array(NR * NA), flow: new Uint8Array(NR * NA), wet: new Float32Array(NR * NA) });

/** Fester Zufall je Speiche: Dort läuft die Farbe immer etwas weiter oder kürzer, das gibt Fransen */
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
const DRIP = Array.from({ length: NA }, (_, j) => Math.floor(3.4 * hash(j) ** 1.6));

/** Wie weit sich das Blatt gedreht hat (Bogenmaß, von oben gesehen gegen den Uhrzeiger). Überall gleich gerechnet */
export function turnAt(ms: number) {
  const { spin, boost, calm, play, jolts } = PAINT;
  const t = Math.min(ms, play);
  let a = (spin * t) / 1000;
  for (const j of jolts) if (t > j) a += boost * calm * (1 - Math.exp(-(t - j) / 1000 / calm));
  // Am Ende rollt es aus
  if (ms > play) a += spin * 0.5 * (1 - Math.exp(-(ms - play) / 500));
  return a;
}
/** Feste Seite der Düse: Der erste sitzt unten, die anderen gleichmäßig rundherum */
export const seatOf = (i: number, n: number) => -Math.PI / 2 + (i * TAU) / n;

/** Ein Klecks an eine Stelle des Blatts (r = Abstand zur Mitte, a = Winkel auf dem Blatt, who = 1 bis 4) */
function blob(s: Sheet, r: number, a: number, who: number, dt: number) {
  const b = PAINT.brush;
  for (let k = Math.max(0, Math.ceil((r - b) * NR - 0.5)); k <= Math.min(NR - 1, Math.floor((r + b) * NR - 0.5)); k++) {
    const q = (k + 0.5) / NR;
    const cos = (q * q + r * r - b * b) / (2 * q * r);
    if (cos >= 1) continue;
    const w = cos <= -1 ? Math.PI : Math.acos(cos);
    for (let j = Math.ceil(((a - w) / TAU) * NA - 0.5); j <= Math.floor(((a + w) / TAU) * NA - 0.5); j++) {
      const i = k * NA + (((j % NA) + NA) % NA);
      if (s.c[i] !== who) s.wet[i] = 0;
      s.c[i] = who;
      s.flow[i] = 0;
      if (q < PAINT.core) s.wet[i] += dt;
    }
  }
  // Vom äußeren Rand des Kleckses läuft die Farbe weiter
  const w = r <= b ? Math.PI : Math.asin(b / r) * 0.9;
  for (let j = Math.ceil(((a - w) / TAU) * NA - 0.5); j <= Math.floor(((a + w) / TAU) * NA - 0.5); j++) {
    const d = ((j + 0.5) / NA) * TAU - a;
    const k = Math.floor((r * Math.cos(d) + Math.sqrt(Math.max(0, b * b - (r * Math.sin(d)) ** 2))) * NR - 0.5);
    const n = ((j % NA) + NA) % NA;
    if (k >= 0 && k < NR && s.c[k * NA + n] === who) s.flow[k * NA + n] = DRIP[n];
  }
}
/** Eine Düse malt, während sich das Blatt unter ihr weiterdreht: von r0/a0 nach r1/a1 */
export function spray(s: Sheet, r0: number, a0: number, r1: number, a1: number, who: number, dt: number) {
  const n = Math.max(1, Math.ceil(Math.hypot((a1 - a0) * Math.max(r0, r1), r1 - r0) / (PAINT.brush * 0.7)));
  for (let i = 1; i <= n; i++) blob(s, r0 + ((r1 - r0) * i) / n, a0 + ((a1 - a0) * i) / n, who, dt / n);
}

/** Frische Farbe rückt einen Ring nach außen und bleibt dabei etwas hinter der Drehung zurück */
export function creep(s: Sheet) {
  for (let k = NR - 1; k >= 0; k--)
    for (let j = 0; j < NA; j++) {
      const i = k * NA + j;
      const f = s.flow[i];
      if (!f) continue;
      s.flow[i] = 0;
      if (k === NR - 1) continue;
      const o = (k + 1) * NA + (k % 2 ? j : (j + NA - 1) % NA);
      s.c[o] = s.c[i];
      s.flow[o] = f - 1;
    }
}

/** Sekunden Farbe an einer Stelle der Mitte, ab der ein Strahl seine volle Länge hat */
const SOAK = 0.36;
/** Der Ruck: Der Rand wird leer, die Mitte platzt auf. Jede Speiche nimmt die Farbe, von der dort in der Mitte am meisten liegt */
export function jolt(s: Sheet, nth: number) {
  s.c.fill(0, Math.round(PAINT.rim * NR) * NA);
  s.flow.fill(0);
  const last = Math.floor(PAINT.core * NR) - 1;
  const add: [number, number][] = [];
  for (let j = 0; j < NA; j++) {
    const n = [0, 0, 0, 0, 0];
    let soak = 0;
    for (let k = 0; k <= last; k++) n[s.c[k * NA + j]] += k + 0.5;
    n[0] = 0;
    const who = n.indexOf(Math.max(...n));
    if (!who) continue;
    for (let k = 0; k <= last; k++) if (s.c[k * NA + j] === who) soak = Math.max(soak, s.wet[k * NA + j]);
    // Neun Zacken, jede etwas anders lang
    const p = ((j + nth * 17) / NA) * 9;
    const ray = Math.abs(Math.sin(p * Math.PI)) ** 1.2 * (0.82 + 0.18 * hash(Math.floor(p) + nth * 31));
    add.push([last * NA + j, who * 100 + Math.round((4 + 14 * ray) * (0.35 + 0.65 * Math.min(1, soak / SOAK)))]);
  }
  for (const [i, v] of add) {
    s.c[i] = Math.floor(v / 100);
    s.flow[i] = v % 100;
  }
  s.wet.fill(0);
}
/** So viele Bilder lang schießt die Farbe nach einem Ruck einen Ring je Bild nach außen, sonst läuft sie gemächlich */
const RUSH = 700;
export const flowing = (ms: number, tick: number) => PAINT.jolts.some((j) => ms >= j && ms < j + RUSH) || tick % 4 === 0;

/** Fläche je Farbe in Prozent: Ringe weiter außen sind größer */
export function areas(c: Uint8Array) {
  const n = [0, 0, 0, 0, 0];
  for (let k = 0; k < NR; k++) for (let j = 0; j < NA; j++) n[c[k * NA + j]] += 2 * k + 1;
  return n.slice(1).map((v) => Math.round((v / (NR * NR * NA)) * 1000) / 10);
}

export function paintSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const n = ids.length;
  const sheet = newSheet();
  const f = ids.map((id) => {
    const D = diffs[id] ?? 'medium';
    return {
      r: 0.6,
      to: 0.6,
      tank: 1,
      on: false,
      // Nur für Bots: wohin, bis wann warten, was er sich für den nächsten Ruck vornimmt
      D,
      aim: 0.6,
      rest: true,
      wait: rng.next() * 0.8,
      next: -1,
      core: false,
      lead: 0,
    };
  });
  const play = Math.min(PAINT.play, duration);
  let t = 0;
  let tick = 0;
  let done = 0;
  /** Wann das ganze Blatt zuletzt mitging */
  let sent = -PAINT.every;
  let full = true;

  /** Lohnendster Abstand für einen Bot: wo am meisten Fremdes oder Leeres liegt */
  const band = (i: number) => {
    const me = f[i];
    const last = t > PAINT.jolts.at(-1)!;
    let best = 0.6;
    let bv = -1;
    for (let k = 0; k < bySkill(me.D, 2, 4, 9); k++) {
      const r = 0.3 + rng.next() * 0.64;
      let v = 0;
      for (let q = r - 0.05; q < r + 0.1; q += 1 / NR) {
        const ring = Math.floor(q * NR);
        if (ring < 0 || ring >= NR || (!last && q > PAINT.rim && me.D !== 'easy')) continue;
        for (let j = 0; j < NA; j += 3) if (sheet.c[ring * NA + j] !== i + 1) v += q;
      }
      if (v > bv) [bv, best] = [v, r];
    }
    return best;
  };
  const think = (i: number, dt: number) => {
    const me = f[i];
    const j = PAINT.jolts.findIndex((x) => x > t);
    const left = j < 0 ? Infinity : (PAINT.jolts[j] - t) / 1000;
    if (j !== me.next) {
      me.next = j;
      me.core = rng.chance(bySkill(me.D, 0.35, 0.7, 0.95));
      me.lead = bySkill(me.D, 1.2 + rng.next() * 2.4, 2.2 + rng.next() * 1.1, 2.7 + rng.next() * 0.35);
      me.aim = band(i);
    }
    if (me.core && left < me.lead) {
      // Mitte füllen, bis es ruckt
      me.to = 0.19 + Math.sin(t / 260 + i) * bySkill(me.D, 0.1, 0.05, 0.02);
      return true;
    }
    // Vor dem Ruck den Tank füllen
    if (me.core && left < me.lead + 2 * (1 - me.tank) + 0.1) {
      me.to = 0.24;
      return false;
    }
    const end = (play - t) / 1000;
    if (me.D === 'hard' && end < 5 && end > 3 && me.tank < 0.98) return false;
    if (me.rest) {
      me.wait -= dt;
      if (me.tank < bySkill(me.D, 0.6, 0.85, 0.98) || me.wait > 0) return false;
      me.rest = false;
      me.aim = band(i);
    } else if (me.tank <= 0) {
      me.rest = true;
      me.wait = bySkill(me.D, 0.9, 0.35, 0.08) * (0.5 + rng.next());
      return false;
    }
    me.to = me.aim + Math.sin(t / 700 + i * 2) * bySkill(me.D, 0.1, 0.06, 0.04);
    return true;
  };

  return {
    step(dt, inputs, bots) {
      if (t >= duration) return;
      const a0 = turnAt(t);
      t += dt * 1000;
      tick++;
      if (t >= play) {
        f.forEach((me) => (me.on = false));
        return;
      }
      const a1 = turnAt(t);
      // Reihum anfangen, damit niemand immer oben liegt
      for (let q = 0; q < n; q++) {
        const i = (q + tick) % n;
        const me = f[i];
        let hold: boolean;
        if (bots.has(ids[i])) hold = think(i, dt);
        else {
          const p = inputs[ids[i]];
          hold = !!p?.b;
          if (p) me.to = p.y;
        }
        const r0 = me.r;
        const to = Math.max(PAINT.near, Math.min(PAINT.far, me.to));
        me.r += Math.max(-PAINT.slide * dt, Math.min(PAINT.slide * dt, to - me.r));
        me.on = hold && me.tank > 0;
        if (me.on) {
          me.tank = Math.max(0, me.tank - dt / PAINT.tank);
          const s = seatOf(i, n);
          spray(sheet, r0, s - a0, me.r, s - a1, i + 1, dt);
        } else if (!hold) me.tank = Math.min(1, me.tank + dt / PAINT.fill);
      }
      if (done < PAINT.jolts.length && t >= PAINT.jolts[done]) {
        jolt(sheet, done++);
        full = true;
      }
      if (flowing(t, tick)) creep(sheet);
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [Math.round(f[i].r * 1000) / 1000, r2(f[i].tank), 0, f[i].on ? 1 : 0, 0]));
      const w = areas(sheet.c);
      if (full || tick - sent >= PAINT.every || t >= play) {
        sent = tick;
        full = false;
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
