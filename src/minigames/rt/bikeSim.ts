import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtSim, type RtSnap } from './types';

/**
 * Tandem-Tour: Radrennen über Hügel. Getreten wird mit zwei Pedal-Knöpfen,
 * immer abwechselnd links und rechts. Zu hastiges Treten bringt weniger,
 * zweimal dieselbe Seite bringt gar nichts. Bergauf wird es zäh, bergab rollt es.
 * Im 2 gegen 2 sitzt das Team auf einem Tandem: Treten beide im Gleichtakt
 * (dieselbe Seite fast gleichzeitig), gibt es einen Bonus.
 */
export const BIKE = {
  len: 180,
  push: 0.62,
  /** ideal: so viel Zeit zwischen zwei Tritten */
  beat: 0.24,
  drag: 0.28,
  grav: 3.2,
  maxSpeed: 13,
  sync: 0.16,
  syncBonus: 1.35,
  duration: 50000,
};

/** Höhe der Strecke bei x (für alle gleich, hängt vom Seed ab) */
export function bikeHills(rng: Rng) {
  const p1 = rng.next() * 6;
  const p2 = rng.next() * 6;
  const h = (x: number) => {
    if (x < 6) return 0;
    const k = Math.min(1, (x - 6) / 10);
    return k * (2.4 * Math.sin(x / 17 + p1) + 1.1 * Math.sin(x / 7.5 + p2) - 2.4 * Math.sin(6 / 17 + p1) - 1.1 * Math.sin(6 / 7.5 + p2));
  };
  const slope = (x: number) => (h(x + 0.25) - h(x - 0.25)) / 0.5;
  return { h, slope };
}

export const bikeInput = (left: number, right: number) => ({ x: (left % 64) / 100, y: (right % 64) / 100, b: false });

const BOT: Record<Difficulty, { beat: number; jitter: number; miss: number; sync: number }> = {
  easy: { beat: 0.36, jitter: 0.12, miss: 0.08, sync: 0.1 },
  medium: { beat: 0.29, jitter: 0.08, miss: 0.04, sync: 0.4 },
  hard: { beat: 0.25, jitter: 0.05, miss: 0.015, sync: 0.75 },
};

interface Rider {
  id: string;
  seen: [number, number];
  last: number;
  lastT: number;
  next: number;
}
interface Bike {
  riders: Rider[];
  s: number;
  v: number;
  fin: number;
  crank: number;
  syncs: number;
}

export function bikeSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const hills = bikeHills(rng);
  const bikes: Bike[] = teams.map((ids) => ({
    riders: ids.map((id) => ({ id, seen: [-1, -1], last: -1, lastT: -1, next: 0.2 + rng.next() * 0.3 })),
    s: 0,
    v: 0,
    fin: 0,
    crank: 0,
    syncs: 0,
  }));
  let t = 0;

  function press(b: Bike, r: Rider, side: number) {
    if (b.fin) return;
    if (side === r.last) return; // dieselbe Seite: Leertritt
    const gap = r.lastT < 0 ? 1 : t - r.lastT;
    r.last = side;
    r.lastT = t;
    // zu hastig getreten bringt deutlich weniger (Quadrat), sonst lohnt sich Gehämmer
    const eff = Math.max(0.1, Math.min(1, gap / BIKE.beat) ** 2);
    let imp = (BIKE.push * eff) / b.riders.length;
    // Tandem: Partner hat gerade dieselbe Seite getreten?
    if (b.riders.length > 1 && b.riders.some((o) => o !== r && o.last === side && t - o.lastT < BIKE.sync)) {
      imp *= BIKE.syncBonus;
      b.syncs++;
    }
    b.v = Math.min(BIKE.maxSpeed, b.v + imp);
    b.crank += Math.PI / b.riders.length;
  }

  return {
    step(dt, inputs, bots) {
      t += dt;
      for (const b of bikes) {
        for (const r of b.riders) {
          if (bots.has(r.id)) {
            const P = BOT[diffs[r.id] ?? 'medium'];
            r.next -= dt;
            if (r.next <= 0) {
              r.next = P.beat + (rng.next() - 0.5) * 2 * P.jitter;
              // im Tandem dem Partner folgen (Gleichtakt)
              const mate = b.riders.find((o) => o !== r);
              let side = r.last === 0 ? 1 : 0;
              if (mate && mate.lastT > 0 && t - mate.lastT < 0.1 && rng.chance(P.sync)) side = mate.last;
              if (rng.chance(P.miss)) side = r.last < 0 ? 0 : r.last;
              press(b, r, side);
            }
            continue;
          }
          const inp = inputs[r.id];
          if (!inp) continue;
          for (const side of [0, 1]) {
            const v = Math.round(((side === 0 ? inp.x : inp.y) * 100 + 6400) % 64);
            if (r.seen[side] < 0) r.seen[side] = v;
            const d = (v - r.seen[side] + 64) % 64;
            if (d > 0 && d < 10) {
              r.seen[side] = (r.seen[side] + 1) % 64;
              press(b, r, side);
            } else if (d >= 10) r.seen[side] = v;
          }
        }
        // Fahrphysik: Luftwiderstand und Steigung
        const sl = hills.slope(b.s);
        b.v -= (BIKE.drag * b.v + BIKE.grav * sl) * dt;
        if (b.fin) b.v *= Math.exp(-2.5 * dt);
        b.v = Math.max(0, Math.min(BIKE.maxSpeed, b.v));
        b.s += b.v * dt;
        if (!b.fin && b.s >= BIKE.len) b.fin = Math.max(1, Math.round(t * 1000));
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      bikes.forEach((b, i) => {
        for (const r of b.riders) p[r.id] = [r2(b.s), i, r.last, b.syncs, r2(b.v)];
      });
      const w: number[] = [];
      for (const b of bikes) w.push(r2(b.s), r2(b.v), b.fin ? 1 : 0, r2(b.crank));
      return { t: Math.round(t * 1000), p, w };
    },
    done() {
      return t * 1000 >= duration || bikes.every((b) => b.fin);
    },
    scores() {
      const out: Record<string, number> = {};
      for (const b of bikes) {
        const v = b.fin ? 1000 + Math.round((duration - b.fin) / 100) : Math.round(Math.min(b.s, BIKE.len - 1));
        for (const r of b.riders) out[r.id] = v;
      }
      return out;
    },
  };
}
