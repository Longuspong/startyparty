import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { BOT_SKILL, clampLen, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Kurbel-Express (2 gegen 2): Pro Team kurbelt einer den Wagen vorwärts,
 * der andere läuft voraus, fegt Schneehaufen weg und legt Bretter über Lücken.
 * Fährt der Wagen in ein Hindernis, kracht es und er steckt kurz fest.
 * Welches Team zuerst im Ziel ist, gewinnt.
 *
 * Bahn: entlang -z, von z = 0 bis z = -CRANK.len. Team 0 links, Team 1 rechts.
 */

export const CRANK = {
  len: 100,
  lane: 2.3,
  half: 1.25,
  /** Höchsttempo des Wagens und des Bauarbeiters */
  cart: 7.5,
  walk: 6.2,
  /** Wie nah der Wagen an ein Hindernis heranfährt, bevor es kracht */
  hitDist: 1.25,
  bump: 1.3,
  /** Reichweite von Besen und Hammer */
  reach: 1.25,
  build: 0.9,
  piles: 2,
  nObs: 12,
};

export type ObsKind = 'pile' | 'gap';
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
  let z = -9;
  for (let i = 0; i < CRANK.nObs; i++) {
    const kind: ObsKind = i % 3 === 2 || rng.chance(0.2) ? 'gap' : 'pile';
    obs.push({ z: r2(z), x: kind === 'gap' ? 0 : r2((rng.next() - 0.5) * 1.4), kind });
    z -= 6.2 + rng.next() * 2.6;
  }
  const drivers = teams.map((t) => t[rng.int(0, t.length - 1)]);
  const helpers = teams.map((t, i) => (t.length === 1 ? [`_h${i}`] : []));
  return { obs: obs.filter((o) => o.z > -CRANK.len + 4), drivers, helpers };
}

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
  wasB: boolean;
  act: number;
  think: number;
  want: [number, number];
  wantB: boolean;
  holdB: number;
}

export function crankSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const course = crankCourse(rng, teams);
  const { obs } = course;
  const laneX = (team: number) => (team === 0 ? -CRANK.lane : CRANK.lane);
  // Zustand der Hindernisse pro Team: 0..2 (2 = weg / Brücke fertig)
  const state = teams.map(() => obs.map(() => 0));
  const carts: Cart[] = teams.map((_, i) => ({ team: i, id: course.drivers[i], z: 2, v: 0, bump: 0, phase: 0, fin: 0, botRate: 0, think: 0 }));
  const workers: Worker[] = teams.flatMap((t, i) =>
    [...t.filter((id) => id !== course.drivers[i]), ...course.helpers[i]].map((id, k) => ({
      team: i,
      id,
      x: (k % 2 ? 0.6 : -0.6) * (k ? 1 : 0),
      z: -1 - k * 0.8,
      face: Math.PI,
      wasB: false,
      act: 0,
      think: 0,
      want: [0, 0] as [number, number],
      wantB: false,
      holdB: 0,
    })),
  );
  let t = 0;
  const skill = (id: string) => BOT_SKILL[diffs[id] ?? (id.startsWith('_h') ? 'medium' : 'medium')];
  const isBot = (id: string, bots: Set<string>) => bots.has(id) || id.startsWith('_h');
  /** Nächstes Hindernis, das noch im Weg ist */
  const nextObs = (team: number, z: number) => {
    for (let i = 0; i < obs.length; i++) if (state[team][i] < 2 && obs[i].z < z + 0.2) return i;
    return -1;
  };

  function botWorker(w: Worker, dt: number) {
    const sk = skill(w.id);
    w.think -= dt;
    if (w.think > 0) return;
    w.think = sk.react * (0.5 + rng.next());
    const cart = carts[w.team];
    const k = nextObs(w.team, Math.min(cart.z, w.z + 6));
    if (k < 0) {
      // alles frei: vorneweg Richtung Ziel
      w.want = [-w.x * 0.5, -1];
      w.wantB = false;
      return;
    }
    const o = obs[k];
    const tx = o.kind === 'gap' ? 0 : o.x;
    const tz = o.z + 0.75;
    const dx = tx - w.x;
    const dz = tz - w.z;
    const d = Math.hypot(dx, dz);
    if (d < CRANK.reach * 0.75) {
      w.want = [0, 0];
      w.wantB = o.kind === 'gap' ? true : !w.wantB;
      if (rng.chance(sk.noise * 0.5)) w.wantB = false;
    } else {
      const [mx, mz] = clampLen(dx / (d || 1), dz / (d || 1));
      w.want = [mx * sk.speed, mz * sk.speed];
      w.wantB = false;
    }
  }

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

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      // Bauarbeiter
      for (const w of workers) {
        let ix: number;
        let iz: number;
        let b: boolean;
        if (isBot(w.id, bots)) {
          botWorker(w, dt);
          [ix, iz] = w.want;
          b = w.wantB;
        } else {
          const inp = inputs[w.id] ?? { x: 0, y: 0, b: false };
          ix = inp.x;
          iz = -inp.y;
          b = inp.b;
        }
        if (Math.hypot(ix, iz) > 0.15) w.face = Math.atan2(ix, iz);
        w.x += ix * CRANK.walk * dt;
        w.z += iz * CRANK.walk * dt;
        w.x = Math.max(-CRANK.half, Math.min(CRANK.half, w.x));
        w.z = Math.max(-CRANK.len - 1, Math.min(carts[w.team].z + 1.5, w.z));
        // nicht durch den Wagen laufen
        const cart = carts[w.team];
        if (Math.abs(w.z - cart.z) < 1.1 && Math.abs(w.x) < 1.0) w.z = cart.z - 1.1;
        // nicht über offene Lücken laufen
        for (let i = 0; i < obs.length; i++) {
          const o = obs[i];
          if (o.kind !== 'gap' || state[w.team][i] >= 2) continue;
          if (w.z < o.z + 0.55 && w.z > o.z - 0.55) w.z = w.z > o.z ? o.z + 0.55 : o.z - 0.55;
        }
        const press = b && !w.wasB;
        w.wasB = b;
        w.act = Math.max(0, w.act - dt);
        let building = false;
        for (let i = 0; i < obs.length; i++) {
          const o = obs[i];
          const s = state[w.team][i];
          if (s >= 2) continue;
          const d = Math.hypot((o.kind === 'gap' ? w.x : o.x) - w.x, o.z - w.z);
          if (d > CRANK.reach) continue;
          if (o.kind === 'pile' && press) {
            state[w.team][i] = s + 1;
            w.act = 0.25;
            break;
          }
          if (o.kind === 'gap' && b) {
            state[w.team][i] = Math.min(2, s + (2 * dt) / CRANK.build);
            building = true;
            break;
          }
        }
        if (press && w.act <= 0) w.act = 0.2;
        w.holdB = building ? 1 : 0;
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
      for (const w of workers) p[w.id] = [r2(laneX(w.team) + w.x), r2(w.z), r2(w.face), w.holdB ? 2 : w.act > 0 ? 1 : 0, 0];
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
