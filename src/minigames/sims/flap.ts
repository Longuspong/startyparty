import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';

/*
 * Flattermann: Alle fliegen gleichzeitig durch dieselben Tore. Antippen = ein Flügelschlag, sonst fällt man.
 * Wo die Tore stehen, hängt nur vom Seed ab, wie schnell es geht, nur von der Uhr: So sind alle immer gleichauf.
 * Drei Herzen. Wer zuletzt noch fliegt, gewinnt. Reine Rechnung ohne Grafik (für Handy, Bots und Tests).
 */
export const FLAP = {
  duration: 60000,
  hearts: 3,
  /** Boden und Decke für die Mitte der Figur */
  floor: 0.45,
  top: 10.4,
  r: 0.4,
  g: 21,
  up: 7.1,
  /** Erstes Tor, Abstand der Tore, halbe Breite eines Pfostens */
  first: 9,
  every: 5.3,
  half: 0.5,
  /** Lücke zu Beginn und am Ende, erreicht nach so vielen Toren */
  gap: [3.5, 2.55],
  hardAt: 26,
  /** Nach einem Rumms kann einem so lange nichts passieren (s) */
  safe: 1.5,
  /** Bis zum ersten Tipp schwebt man, aber höchstens so lange (s) */
  hover: 2,
  speed: 3.2,
  faster: 0.045,
};

export interface Gate {
  x: number;
  y: number;
  gap: number;
  /** Wie weit das Tor auf und ab wandert (0 = steht) */
  sway: number;
  ph: number;
}

/** Zurückgelegter Weg nach t Sekunden, für alle gleich */
export const flapDist = (t: number) => (t <= 0 ? 0 : FLAP.speed * t + (FLAP.faster / 2) * t * t);
export const flapSpeed = (t: number) => FLAP.speed + FLAP.faster * Math.max(0, t);

export function flapCourse(seed: number): Gate[] {
  const rng = makeRng(seed ^ 0x5f1a9);
  const out: Gate[] = [];
  const end = flapDist(FLAP.duration / 1000) + 12;
  let y = 5.2;
  for (let i = 0; FLAP.first + i * FLAP.every < end; i++) {
    const k = Math.min(1, i / FLAP.hardAt);
    // Anfangs fast auf einer Höhe, später mit großen Sprüngen
    const jump = 1.1 + 2.5 * k;
    const lo = 2.4;
    const hi = 8.3;
    let n = y + (rng.next() * 2 - 1) * jump;
    if (n < lo || n > hi) n = y + (n < lo ? 1 : -1) * rng.next() * jump;
    y = Math.max(lo, Math.min(hi, n));
    out.push({ x: FLAP.first + i * FLAP.every, y, gap: FLAP.gap[0] + (FLAP.gap[1] - FLAP.gap[0]) * k, sway: i > 9 && i % 3 === 1 ? 0.55 : 0, ph: rng.next() * 6.28 });
  }
  return out;
}
export const gateY = (g: Gate, t: number) => g.y + (g.sway ? Math.sin(t * 1.7 + g.ph) * g.sway : 0);

export interface Bird {
  y: number;
  v: number;
  hearts: number;
  /** Schutzzeit nach einem Rumms (s) */
  safe: number;
  /** Zeitpunkt des Ausscheidens (s), -1 = fliegt noch */
  out: number;
  /** Hat schon einmal getippt */
  on: boolean;
}
export const newBird = (): Bird => ({ y: 5.2, v: 0, hearts: FLAP.hearts, safe: 0, out: -1, on: false });
/** Steckt eine Figur in Höhe y gerade in einem Pfosten? */
export function inGate(course: Gate[], y: number, t: number) {
  const x = flapDist(t);
  const i = Math.round((x - FLAP.first) / FLAP.every);
  const g = course[i];
  if (!g) return false;
  const dx = Math.max(0, Math.abs(g.x - x) - FLAP.half);
  if (dx >= FLAP.r) return false;
  // Ecken sind rund: Knapp vorbei ist vorbei
  const free = g.gap / 2 - Math.sqrt(FLAP.r ** 2 - dx ** 2);
  return Math.abs(y - gateY(g, t)) > free;
}

/** Ein Schritt. t = Spielzeit am Ende des Schritts. Rückgabe: 'hit' (Herz weg), 'out' (letztes Herz weg) */
export function flapStep(b: Bird, course: Gate[], dt: number, t: number, flap: boolean): '' | 'hit' | 'out' {
  if (b.out >= 0) return '';
  b.on ||= flap || t >= FLAP.hover;
  if (!b.on) return '';
  if (flap) b.v = FLAP.up;
  b.v = Math.max(-11, b.v - FLAP.g * dt);
  b.y += b.v * dt;
  b.safe = Math.max(0, b.safe - dt);
  if (b.y > FLAP.top) {
    b.y = FLAP.top;
    b.v = Math.min(0, b.v);
  }
  const floor = b.y <= FLAP.floor;
  if (floor) {
    b.y = FLAP.floor;
    b.v = FLAP.up * 1.15;
  }
  if (b.safe > 0 || (!floor && !inGate(course, b.y, t))) return '';
  b.hearts--;
  if (b.hearts <= 0) {
    b.out = t;
    return 'out';
  }
  b.safe = FLAP.safe;
  if (!floor) b.v = FLAP.up * 0.8;
  return 'hit';
}

/** Meter auf eine Stelle genau: Wer am selben Tor hängen bleibt, liegt selten gleichauf */
export const flapScore = (t: number) => Math.round(flapDist(Math.min(t, FLAP.duration / 1000)) * 10) / 10;

/** Höhe eines Bots alle 40 ms, dazu Herzen */
export interface FlapTrack {
  y: number[];
  h: number[];
}
export const TRACK_MS = 40;

/** Ein Bot fliegt die Strecke wirklich: Er zielt auf die Lücke, schätzt sie aber nie ganz genau und wird mit dem Tempo unsicherer */
export function flapBot(diff: Difficulty, seed: number, id: string): BotTrace<FlapTrack> {
  const rng = simRng(seed, `flap:${id}`);
  const course = flapCourse(seed);
  const b = newBird();
  const track: FlapTrack = { y: [], h: [] };
  const steps: [number, number][] = [];
  const DT = 1 / 100;
  const sd = bySkill(diff, 0.52, 0.42, 0.3);
  let gate = -1;
  let err = 0;
  let wait = 0;
  let t = 0;
  while (t < FLAP.duration / 1000 && b.out < 0) {
    if (Math.round(t * 1000) % TRACK_MS === 0) {
      track.y.push(Math.round(b.y * 100) / 100);
      track.h.push(b.hearts);
    }
    if (Math.round(t * 100) % 25 === 0) steps.push([Math.round(t * 1000), flapScore(t)]);
    t = Math.round((t + DT) * 100) / 100;
    const x = flapDist(t);
    let i = Math.max(0, Math.ceil((x - FLAP.half - FLAP.r - FLAP.first) / FLAP.every));
    if (i !== gate) {
      gate = i;
      err = rng.gauss(0, sd * (0.55 + 0.75 * Math.min(1.4, t / 40)));
    }
    const g = course[i];
    wait -= DT;
    // Flügelschlag, wenn er gleich unter seine Ziellinie sinkt
    const aim = (g ? gateY(g, t) : 5) - 0.55 + err;
    const flap = wait <= 0 && b.v < 1.5 && b.y + b.v * 0.05 < aim;
    if (flap) wait = 0.13 + rng.next() * 0.05;
    flapStep(b, course, DT, t, flap);
  }
  track.y.push(Math.round(b.y * 100) / 100);
  track.h.push(b.hearts);
  const fin = b.out >= 0 ? b.out : FLAP.duration / 1000;
  return { score: flapScore(fin), fin: Math.round(fin * 1000), steps, extra: track };
}
/** Höhe und Herzen eines Bots nach ms */
export function flapBotAt(tr: BotTrace<FlapTrack>, ms: number) {
  const { y, h } = tr.extra!;
  const k = Math.max(0, Math.min(y.length - 1, ms / TRACK_MS));
  const i = Math.floor(k);
  const j = Math.min(y.length - 1, i + 1);
  const out = ms >= tr.fin && tr.fin < FLAP.duration;
  return { y: y[i] + (y[j] - y[i]) * (k - i), h: out ? 0 : h[i], out: out ? tr.fin / 1000 : -1 };
}
