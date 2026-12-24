import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Wippenflug (2 gegen 2): Jedes Team hat eine Wippe. Einer landet, der andere fliegt hoch, immer abwechselnd.
 * Bei jeder Landung tippen beide genau im richtigen Moment. Je besser ihr zusammen trefft, desto höher
 * geht der nächste Flug und desto mehr Sterne sammelt ihr. Verpatzt kostet die halbe Höhe.
 */
export const SEE = {
  g: 11,
  /** Erster Sprung, niedrigster und höchster Flug */
  first: 2.6,
  low: 1.8,
  high: 13,
  /** Zuwachs an Höhe, wenn beide perfekt treffen */
  gain: 1.9,
  /** Zeitfenster in Sekunden: perfekt, gut, gerade noch */
  win: [0.09, 0.18, 0.3],
  /** So lange bleibt die Wippe unten (Zeit, bis die Tipps aller Handys beim Host sind) */
  press: 0.42,
  /** Fehlt noch ein Tipp, wartet die Wippe so viel länger (langsame Verbindung) */
  grace: 0.3,
  /** Sterne: erster ab dieser Höhe, Abstand */
  star0: 3,
  star: 1.8,
  /** Drei Lichter zählen die Landung an, so weit liegen sie auseinander (s) */
  beat: 0.34,
  /** Vor diesem Teil des Flugs zählt ein Tipp noch nicht */
  open: 0.45,
  duration: 32000,
};

export const flightTime = (h: number) => 2 * Math.sqrt((2 * h) / SEE.g);
export const flightY = (h: number, s: number) => Math.max(0, Math.sqrt(2 * SEE.g * h) * s - (SEE.g * s * s) / 2);
export const starsIn = (h: number) => (h < SEE.star0 ? 0 : 1 + Math.floor((h - SEE.star0) / SEE.star));
/** 1 = perfekt, 0.6 = gut, 0.25 = gerade noch, 0 = verpatzt */
export const hitQuality = (off: number) => {
  const a = Math.abs(off);
  return a <= SEE.win[0] ? 1 : a <= SEE.win[1] ? 0.6 : a <= SEE.win[2] ? 0.25 : 0;
};

/** Eingabe: wie weit der Tipp neben der Landung lag (s, vom eigenen Bild aus gemessen), Nummer der Landung */
export const stompInput = (off: number, landing: number): RtInput => ({ x: Math.max(-0.7, Math.min(0.7, off)), y: (landing % 50) / 100, b: true });

interface Team {
  ids: string[];
  /** Wer fliegt gerade (0/1) */
  air: number;
  h: number;
  /** Start und Landung des Flugs (s) */
  t0: number;
  land: number;
  n: number;
  /** Tipps zu dieser Landung */
  off: (number | null)[];
  bots: number[];
  press: number;
  q: number;
  stars: number;
  top: number;
}

export function seesawSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  let t = 0;
  const aim = (k: Team) => (k.bots = k.ids.map((id) => {
    const D = diffs[id] ?? 'medium';
    // Je länger der Flug, desto schwerer der Moment
    return rng.gauss(0, bySkill(D, 0.15, 0.115, 0.085) * (0.75 + flightTime(k.h) * 0.22));
  }));
  const T: Team[] = teams.map((ids) => {
    const k: Team = { ids, air: 0, h: SEE.first, t0: 0, land: flightTime(SEE.first), n: 0, off: [null, null], bots: [], press: 0, q: -1, stars: 0, top: SEE.first };
    aim(k);
    return k;
  });

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      const s = t / 1000;
      for (const k of T) {
        k.ids.forEach((id, i) => {
          if (k.off[i] !== null) return;
          if (bots.has(id)) {
            if (s >= k.land + k.bots[i]) k.off[i] = k.bots[i];
            return;
          }
          const inp = inputs[id];
          if (inp?.b && Math.round(inp.y * 100) === k.n % 50) k.off[i] = inp.x;
        });
        if (s >= k.land) {
          k.press += dt;
          const missing = k.ids.some((_, i) => k.off[i] === null);
          if (k.press < SEE.press + (missing ? SEE.grace : 0)) continue;
          k.press = 0;
          // Abheben: Der andere fliegt, so hoch wie beide zusammen getroffen haben
          const qs = k.ids.map((_, i) => (k.off[i] === null ? 0 : hitQuality(k.off[i]!)));
          k.q = qs.reduce<number>((a, b) => a + b, 0) / qs.length;
          k.h = k.q < 0.13 ? Math.max(SEE.low, k.h / 2) : Math.max(SEE.low, Math.min(SEE.high, k.h - 0.6 + (SEE.gain + 0.6) * k.q));
          k.top = Math.max(k.top, k.h);
          k.air = 1 - k.air;
          k.t0 = s;
          k.land = s + flightTime(k.h);
          k.n++;
          k.off = [null, null];
          aim(k);
          // Sterne zählen beim Vorbeifliegen, der Zähler läuft in der Anzeige mit
          k.stars += t < duration ? starsIn(k.h) : 0;
        }
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      T.forEach((k) => k.ids.forEach((id, i) => (p[id] = [i, k.air === i ? 1 : 0, 0, k.off[i] === null ? 0 : 1, k.stars])));
      // je Team: wer fliegt, Höhe, Start, Landung, Nummer, gedrückt, Güte des letzten Sprungs, Sterne, Tipp links, Tipp rechts (9 = noch keiner)
      return { t: Math.round(t), p, w: T.flatMap((k) => [k.air, r2(k.h), Math.round(k.t0 * 1000), Math.round(k.land * 1000), k.n, k.press > 0 ? 1 : 0, r2(k.q), k.stars, r2(k.off[0] ?? 9), r2(k.off[1] ?? 9)]) };
    },
    done: () => t >= duration,
    scores() {
      const out: Record<string, number> = {};
      for (const k of T) for (const id of k.ids) out[id] = k.stars;
      return out;
    },
  };
}
/** Länge des Blocks je Team in w */
export const SW = 10;
