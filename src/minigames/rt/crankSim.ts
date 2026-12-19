import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { BOT_SKILL, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Kurbel-Express (2 gegen 2): Pro Team kurbelt einer den Wagen vorwärts,
 * der andere (der Bauer) hüpft von selbst von Hindernis zu Hindernis und räumt es
 * mit einer Touch-Aufgabe weg: Felsbrocken aufmeißeln, Bretter über einen Graben legen,
 * einen Erdhaufen wegschaufeln. Fährt der Wagen in ein Hindernis, kracht es.
 * Welches Team zuerst im Ziel ist, gewinnt.
 *
 * Bahn: entlang -z, von z = 0 bis z = -CRANK.len. Team 0 links, Team 1 rechts.
 *
 * Steuerung des Bauern über RtInput.x: (Hindernis-Index * 8 + erledigte Schritte) / 256.
 * Das ist ein Zustand (kein Ereignis), deshalb schadet ein verlorenes Paket nicht.
 */

export const CRANK = {
  len: 100,
  lane: 2.3,
  half: 1.25,
  /** Höchsttempo des Wagens */
  cart: 7.5,
  /** Hüpftempo des Bauern */
  hop: 8.5,
  /** Wie nah der Wagen an ein Hindernis heranfährt, bevor es kracht */
  hitDist: 1.25,
  bump: 1.3,
  /** So weit darf der Bauer dem Wagen höchstens vorauseilen */
  lead: 15,
  nObs: 10,
};

export type ObsKind = 'rock' | 'gap' | 'mound';
/** Schritte pro Hindernis: 3 Meißelschläge, 3 Bretter, 4 Schaufeln */
export const OBS_NEED: Record<ObsKind, number> = { rock: 3, gap: 3, mound: 4 };
export const OBS_CODE: Record<ObsKind, number> = { rock: 1, gap: 2, mound: 3 };

export interface Obs {
  z: number;
  x: number;
  kind: ObsKind;
}

export interface CrankCourse {
  obs: Obs[];
  /** Pro Team: wer kurbelt; die anderen bauen */
  drivers: string[];
  /** Helfer-Bot für Teams mit nur einer Person */
  helpers: string[][];
}

/** Strecke und Rollen: auf allen Geräten gleich, weil der Seed gleich ist (muss als Erstes gezogen werden) */
export function crankCourse(rng: Rng, teams: string[][]): CrankCourse {
  const obs: Obs[] = [];
  // nur Felsen und Gräben (Erdhaufen gibt es nicht mehr); selten zweimal dasselbe hintereinander
  const kinds: ObsKind[] = ['rock', 'gap'];
  let z = -10;
  let prev = -1;
  for (let i = 0; i < CRANK.nObs; i++) {
    let k = rng.int(0, 1);
    if (k === prev && rng.chance(0.7)) k = 1 - k;
    prev = k;
    const kind = kinds[k];
    obs.push({ z: r2(z), x: kind === 'gap' ? 0 : r2((rng.next() - 0.5) * 0.8), kind });
    z -= 8 + rng.next() * 2.5;
  }
  const drivers = teams.map((t) => t[rng.int(0, t.length - 1)]);
  const helpers = teams.map((t, i) => (t.length === 1 ? [`_h${i}`] : []));
  return { obs: obs.filter((o) => o.z > -CRANK.len + 4), drivers, helpers };
}

/** Wo der Bauer an einem Hindernis steht: seitlich davor, damit der Wagen nicht durch ihn fährt */
export function workSpot(o: Obs): [number, number] {
  const side = o.x > 0.05 ? -1 : 1;
  return [side * 1.0, o.z + 0.75];
}

/** Kodierung der Bauer-Eingabe */
export const encodeWork = (k: number, n: number) => (k * 8 + n) / 256;
export const decodeWork = (x: number): [number, number] => {
  const v = Math.round(x * 256);
  return [Math.floor(v / 8), v % 8];
};

interface Cart {
  team: number;
  id: string;
  z: number;
  v: number;
  bump: number;
  phase: number;
  fin: number;
  botRate: number;
  think: number;
}
interface Worker {
  team: number;
  id: string;
  x: number;
  z: number;
  face: number;
  /** Arbeitsimpuls (für die Animation) */
  act: number;
  /** Bot: Zeit bis zum nächsten Schritt */
  next: number;
  /** angekommen an Hindernis k (sonst -1) */
  at: number;
}

export function crankSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const course = crankCourse(rng, teams);
  const { obs } = course;
  const laneX = (team: number) => (team === 0 ? -CRANK.lane : CRANK.lane);
  // Fortschritt der Hindernisse pro Team: 0..2 (2 = weg / Brücke fertig)
  const state = teams.map(() => obs.map(() => 0));
  const carts: Cart[] = teams.map((_, i) => ({ team: i, id: course.drivers[i], z: 2, v: 0, bump: 0, phase: 0, fin: 0, botRate: 0, think: 0 }));
  const workers: Worker[] = teams.flatMap((t, i) =>
    [...t.filter((id) => id !== course.drivers[i]), ...course.helpers[i]].map((id, k) => ({
      team: i,
      id,
      x: k ? -0.6 : 0.6,
      z: -1 - k * 0.8,
      face: Math.PI,
      act: 0,
      next: 0.6,
      at: -1,
    })),
  );
  let t = 0;
  const skill = (id: string) => BOT_SKILL[diffs[id] ?? 'medium'];
  const isBot = (id: string, bots: Set<string>) => bots.has(id) || id.startsWith('_h');
  /** Nächstes Hindernis, das noch im Weg des Wagens ist */
  const nextObs = (team: number, z: number) => {
    for (let i = 0; i < obs.length; i++) if (state[team][i] < 2 && obs[i].z < z + 0.2) return i;
    return -1;
  };
  /** Erstes Hindernis, das noch nicht weggeräumt ist */
  const firstOpen = (team: number) => state[team].findIndex((s) => s < 2);

  function botCart(c: Cart, dt: number) {
    const sk = skill(c.id);
    c.think -= dt;
    if (c.think > 0) return;
    c.think = sk.react * (0.6 + rng.next() * 0.6);
    const k = nextObs(c.team, c.z);
    let rate = sk.speed * (0.85 + rng.next() * 0.15);
    if (k >= 0) {
      const gap = c.z - obs[k].z;
      // vor einem Hindernis bremsen (leichte Bots passen manchmal nicht auf)
      if (gap < 5 && !rng.chance(sk.noise * 0.35)) rate *= Math.max(0, (gap - CRANK.hitDist - 0.3) / 3.5);
    }
    c.botRate = Math.max(0, Math.min(1, rate));
  }

  /** Bot-Bauer: Sekunden pro Arbeitsschritt */
  const botStep = (id: string) => {
    const d = id.startsWith('_h') ? 'medium' : (diffs[id] ?? 'medium');
    const base = d === 'hard' ? 0.42 : d === 'easy' ? 0.95 : 0.62;
    return base * (0.75 + rng.next() * 0.5);
  };

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      // Bauer: hüpft von selbst zum nächsten offenen Hindernis
      for (const w of workers) {
        const cart = carts[w.team];
        const k = firstOpen(w.team);
        let tx: number;
        let tz: number;
        let waiting = false;
        if (k < 0) {
          // alles frei: vorne am Ziel warten
          tx = 0.9;
          tz = -CRANK.len - 2.5;
        } else {
          [tx, tz] = workSpot(obs[k]);
          // nicht zu weit vorauseilen: erst wenn der Wagen nachkommt
          if (tz < cart.z - CRANK.lead) {
            waiting = true;
            tz = Math.min(w.z, cart.z - CRANK.lead);
          }
        }
        const dx = tx - w.x;
        const dz = tz - w.z;
        const d = Math.hypot(dx, dz);
        const step = CRANK.hop * dt;
        if (d > step) {
          w.x += (dx / d) * step;
          w.z += (dz / d) * step;
          w.face = Math.atan2(dx, dz);
        } else {
          w.x = tx;
          w.z = tz;
          w.face = Math.PI;
        }
        w.at = k >= 0 && !waiting && d < 0.35 ? k : -1;
        w.act = Math.max(0, w.act - dt);
        if (k < 0) continue;
        const need = OBS_NEED[obs[k].kind];
        const before = state[w.team][k];
        if (isBot(w.id, bots)) {
          if (w.at === k) {
            w.next -= dt;
            if (w.next <= 0) {
              w.next = botStep(w.id);
              const s = before + 2 / need;
              state[w.team][k] = s > 1.99 ? 2 : s;
            }
          } else w.next = Math.max(w.next, 0.35);
        } else {
          const inp = inputs[w.id];
          if (inp) {
            const [ik, n] = decodeWork(inp.x);
            // nur für das aktuelle Hindernis, und nie rückwärts
            if (ik === k && n > 0) state[w.team][k] = Math.max(before, n >= need ? 2 : (2 * n) / need);
          }
        }
        if (state[w.team][k] > before) w.act = 0.3;
      }
      // Wagen
      for (const c of carts) {
        if (c.fin) continue;
        let rate: number;
        if (isBot(c.id, bots)) {
          botCart(c, dt);
          rate = c.botRate;
        } else {
          // Kurbeltempo misst das Handy selbst und schickt es als x (0..1)
          rate = Math.max(0, Math.min(1, inputs[c.id]?.x ?? 0));
        }
        c.bump = Math.max(0, c.bump - dt);
        const target = c.bump > 0 ? 0 : rate * CRANK.cart;
        c.v += (target - c.v) * (1 - Math.exp(-dt * (target > c.v ? 2.2 : 5)));
        c.phase += rate * dt * 14;
        let nz = c.z - c.v * dt;
        const k = nextObs(c.team, c.z);
        if (k >= 0 && nz < obs[k].z + CRANK.hitDist) {
          nz = obs[k].z + CRANK.hitDist;
          if (c.v > 1.5) c.bump = CRANK.bump;
          c.v = 0;
        }
        c.z = nz;
        if (c.z <= -CRANK.len) {
          c.z = -CRANK.len;
          c.fin = t;
        }
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const c of carts) p[c.id] = [laneX(c.team), r2(c.z), r2(c.phase % (Math.PI * 2)), c.bump > 0 ? 1 : 0, r2(c.v)];
      // Bauer: Zustand = Art des Hindernisses, an dem er arbeitet (0 = unterwegs/wartet), Zusatz = Arbeitsimpuls
      for (const w of workers) p[w.id] = [r2(laneX(w.team) + w.x), r2(w.z), r2(w.face), w.at >= 0 ? OBS_CODE[obs[w.at].kind] : 0, w.act > 0 ? 1 : 0];
      return { t: Math.round(t), p, w: [...carts.map((c) => c.fin), ...state.flat().map(r2)] };
    },
    done() {
      return carts.every((c) => c.fin) || t >= duration;
    },
    /** Team im Ziel: 1000 + Restzeit/100. Sonst: gefahrene Meter. Beide im Team bekommen dasselbe. */
    scores() {
      const out: Record<string, number> = {};
      teams.forEach((tm, i) => {
        const c = carts[i];
        const v = c.fin ? 1000 + Math.round((duration - c.fin) / 100) : Math.round(Math.max(0, 2 - c.z));
        for (const id of tm) out[id] = v;
      });
      return out;
    },
  };
}
