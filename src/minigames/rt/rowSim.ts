import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Ruder-Rennen: Jedes Team hat ein Boot mit zwei Rudern. Im 2 gegen 2 rudert einer links,
 * einer rechts; im Duell rudert jeder mit beiden. Ein Schlag links dreht das Boot nach rechts
 * (und umgekehrt), beide zusammen = geradeaus. Gleiche Strecke für alle, Boote stoßen zusammen.
 *
 * Eingabe (Zustand, kein Ereignis): x = Zahl der Schläge links mod 64 / 100,
 * y = Zahl der Schläge rechts mod 64 / 100. Der Host zählt die Differenz.
 */
export const ROW = {
  len: 140,
  width: 5.2,
  /** Schub eines Schlags */
  push: 1.05,
  /** Drehimpuls eines einseitigen Schlags */
  turn: 1.05,
  /** Ruder braucht so lange, bis es wieder voll im Wasser ist (sonst schwächerer Schlag) */
  recover: 0.42,
  drag: 0.55,
  turnDrag: 2.6,
  maxSpeed: 6,
  boatR: 0.42,
  duration: 60000,
  step: 0.5,
  /** Strömung flussabwärts (trägt die Boote sanft weiter, auch aus Engstellen) */
  current: 0.7,
};

export interface RowCourse {
  /** Mittellinie in Schritten von ROW.step (x, z) */
  pts: [number, number][];
  rocks: { x: number; z: number; r: number }[];
}

export function rowCourse(rng: Rng): RowCourse {
  const a1 = 3 + rng.next() * 3;
  const a2 = 1.5 + rng.next() * 2;
  const f1 = 0.035 + rng.next() * 0.02;
  const f2 = 0.08 + rng.next() * 0.04;
  const p1 = rng.next() * 6;
  const p2 = rng.next() * 6;
  const pts: [number, number][] = [];
  const n = Math.ceil(ROW.len / ROW.step) + 1;
  for (let i = 0; i < n; i++) {
    const s = i * ROW.step;
    // erst ein Stück geradeaus, dann Kurven
    const k = Math.min(1, s / 18);
    pts.push([k * (a1 * Math.sin(s * f1 + p1) + a2 * Math.sin(s * f2 + p2) - (a1 * Math.sin(p1) + a2 * Math.sin(p2)) * 0), -s]);
  }
  // Startversatz ausgleichen: Start bei x = 0
  const x0 = pts[0][0];
  for (const p of pts) p[0] -= x0;
  const rocks: RowCourse['rocks'] = [];
  for (let s = 26; s < ROW.len - 12; s += 9 + rng.next() * 8) {
    const i = Math.round(s / ROW.step);
    const side = rng.chance(0.5) ? -1 : 1;
    const off = side * (0.3 + rng.next() * 0.6);
    const [x, z] = pts[i];
    const [tx, tz] = tangent(pts, i);
    rocks.push({ x: r2(x - tz * off), z: r2(z + tx * off), r: 0.35 + rng.next() * 0.2 });
  }
  return { pts, rocks };
}

/** Richtung der Mittellinie an Punkt i (Einheitsvektor) */
export function tangent(pts: [number, number][], i: number): [number, number] {
  const a = pts[Math.max(0, i - 1)];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** Nächster Punkt der Mittellinie (Suche um einen Startindex herum) */
export function nearest(pts: [number, number][], x: number, z: number, hint = 0): number {
  let best = hint;
  let bd = Infinity;
  const from = Math.max(0, hint - 30);
  const to = Math.min(pts.length - 1, hint + 30);
  for (let i = from; i <= to; i++) {
    const d = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

const BOT: Record<Difficulty, { period: number; jitter: number; err: number }> = {
  easy: { period: 0.78, jitter: 0.25, err: 0.22 },
  medium: { period: 0.62, jitter: 0.16, err: 0.14 },
  hard: { period: 0.5, jitter: 0.1, err: 0.07 },
};

interface Boat {
  team: number;
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  w: number;
  idx: number;
  bump: number;
  fin: number;
  /** wer welches Ruder hat (0 = links, 1 = rechts) */
  oar: [string, string];
  last: [number, number];
  seen: [number, number];
  next: [number, number];
  strokes: [number, number];
}

export function rowSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const course = rowCourse(rng);
  const { pts, rocks } = course;
  const boats: Boat[] = teams.map((t, i) => {
    const x = (i - (teams.length - 1) / 2) * 1.6;
    return {
      team: i,
      x,
      z: -1,
      h: Math.PI,
      vx: 0,
      vz: 0,
      w: 0,
      idx: 2,
      bump: 0,
      fin: 0,
      oar: [t[0], t[1] ?? t[0]],
      last: [-9, -9],
      seen: [0, 0],
      next: [0.3 + rng.next() * 0.2, 0.3 + rng.next() * 0.2],
      strokes: [0, 0],
    };
  });
  let t = 0;
  const diffOf = (id: string): Difficulty => diffs[id] ?? 'medium';

  const stroke = (b: Boat, side: 0 | 1) => {
    const since = t - b.last[side];
    // zu hastig gerudert = Ruder noch nicht wieder im Wasser: deutlich schwächer (Takt halten lohnt sich)
    const k = since < ROW.recover ? 0.1 + 0.9 * (since / ROW.recover) ** 2 : 1;
    b.last[side] = t;
    b.strokes[side]++;
    b.vx += Math.sin(b.h) * ROW.push * k;
    b.vz += Math.cos(b.h) * ROW.push * k;
    // links rudern dreht nach rechts (Richtung kleiner), rechts nach links
    b.w += (side === 0 ? -1 : 1) * ROW.turn * k;
  };

  function bot(b: Boat, side: 0 | 1, id: string) {
    const P = BOT[diffOf(id)];
    if (t < b.next[side]) return;
    const look = Math.min(pts.length - 1, b.idx + 12);
    const [lx, lz] = pts[look];
    // Felsen in der Nähe umfahren: Ziel etwas zur Seite schieben
    let tx = lx;
    let tz = lz;
    for (const r of rocks) {
      const d = Math.hypot(r.x - b.x, r.z - b.z);
      if (d < 5 && (r.x - b.x) * Math.sin(b.h) + (r.z - b.z) * Math.cos(b.h) > 0) {
        const [ux, uz] = tangent(pts, b.idx);
        const sideOff = (r.x - pts[b.idx][0]) * -uz + (r.z - pts[b.idx][1]) * ux;
        tx += -uz * -Math.sign(sideOff) * 1.6;
        tz += ux * -Math.sign(sideOff) * 1.6;
      }
    }
    const want = Math.atan2(tx - b.x, tz - b.z);
    let err = want - b.h - b.w * 0.35;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    err += (rng.next() - 0.5) * P.err * 2;
    // need > 0: nach links drehen (rechts rudern), need < 0: links rudern
    const needRight = err > 0.1;
    const needLeft = err < -0.1;
    const skip = (side === 0 && needRight) || (side === 1 && needLeft);
    b.next[side] = t + P.period * (1 + (rng.next() - 0.5) * 2 * P.jitter) * (skip ? 0.5 : 1);
    if (!skip) stroke(b, side);
  }

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt;
      for (const b of boats) {
        if (b.fin) {
          b.vx *= Math.exp(-2 * dt);
          b.vz *= Math.exp(-2 * dt);
          b.w *= Math.exp(-4 * dt);
          b.x += b.vx * dt;
          b.z += b.vz * dt;
          continue;
        }
        for (const side of [0, 1] as const) {
          const id = b.oar[side];
          if (bots.has(id)) bot(b, side, id);
          else {
            const inp = inputs[id];
            if (!inp) continue;
            const raw = Math.round((side === 0 ? inp.x : inp.y) * 100);
            // Im 2 gegen 2 schickt jeder seine Schläge in x
            const v = b.oar[0] !== b.oar[1] ? Math.round(inp.x * 100) : raw;
            let d = (v - b.seen[side] + 64) % 64;
            if (d > 3) d = 0;
            b.seen[side] = v;
            for (let k = 0; k < d; k++) stroke(b, side);
          }
        }
        b.bump = Math.max(0, b.bump - dt);
        // Kiel: Querbewegung wird stark gebremst
        const fx = Math.sin(b.h);
        const fz = Math.cos(b.h);
        let fwd = b.vx * fx + b.vz * fz;
        let side = b.vx * fz - b.vz * fx;
        fwd *= Math.exp(-ROW.drag * dt);
        side *= Math.exp(-4 * dt);
        fwd = Math.max(-1, Math.min(ROW.maxSpeed, fwd));
        b.vx = fx * fwd + fz * side;
        b.vz = fz * fwd - fx * side;
        b.w *= Math.exp(-ROW.turnDrag * dt);
        b.h += b.w * dt;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        {
          const [ux, uz] = tangent(pts, b.idx);
          b.x += ux * ROW.current * dt;
          b.z += uz * ROW.current * dt;
        }
        // Ufer
        b.idx = nearest(pts, b.x, b.z, b.idx);
        const [cx, cz] = pts[b.idx];
        const [tx, tz] = tangent(pts, b.idx);
        const off = (b.x - cx) * -tz + (b.z - cz) * tx;
        const lim = ROW.width / 2 - ROW.boatR;
        if (Math.abs(off) > lim) {
          const nx = -tz * Math.sign(off);
          const nz = tx * Math.sign(off);
          const over = Math.abs(off) - lim;
          b.x -= nx * over;
          b.z -= nz * over;
          const vn = b.vx * nx + b.vz * nz;
          if (vn > 0) {
            b.vx -= vn * nx * 1.5;
            b.vz -= vn * nz * 1.5;
          }
          if (vn > 1.2) b.bump = 0.4;
          b.vx *= 0.97;
          b.vz *= 0.97;
          // vom Ufer wegdrehen
          const want = Math.atan2(tx, tz);
          let da = want - b.h;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          b.w += da * 2 * dt;
        }
        // Felsen
        for (const r of rocks) {
          const dx = b.x - r.x;
          const dz = b.z - r.z;
          const d = Math.hypot(dx, dz);
          const R = r.r + ROW.boatR;
          if (d >= R || d === 0) continue;
          const nx = dx / d;
          const nz = dz / d;
          b.x = r.x + nx * R;
          b.z = r.z + nz * R;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) {
            b.vx -= vn * nx * 1.6;
            b.vz -= vn * nz * 1.6;
            if (vn < -1.2) b.bump = 0.6;
          }
          b.vx *= 0.6;
          b.vz *= 0.6;
        }
        if (b.idx >= pts.length - 2 || b.z < pts[pts.length - 1][1]) b.fin = Math.round(t * 1000);
      }
      // Boote stoßen zusammen
      for (let i = 0; i < boats.length; i++)
        for (let j = i + 1; j < boats.length; j++) {
          const a = boats[i];
          const c = boats[j];
          const dx = c.x - a.x;
          const dz = c.z - a.z;
          const d = Math.hypot(dx, dz);
          const R = ROW.boatR * 2 + 0.25;
          if (d >= R || d === 0) continue;
          const nx = dx / d;
          const nz = dz / d;
          const o = (R - d) / 2;
          a.x -= nx * o;
          a.z -= nz * o;
          c.x += nx * o;
          c.z += nz * o;
          const vr = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz;
          if (vr < 0) {
            const j2 = -vr * 0.8;
            a.vx -= nx * j2;
            a.vz -= nz * j2;
            c.vx += nx * j2;
            c.vz += nz * j2;
            a.w += (rng.next() - 0.5) * 0.6;
            c.w += (rng.next() - 0.5) * 0.6;
          }
        }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      boats.forEach((b) => {
        const speed = Math.hypot(b.vx, b.vz);
        for (const id of new Set(b.oar)) p[id] = [r2(b.x), r2(b.z), r2(b.h), b.bump > 0 ? 1 : 0, r2(speed)];
      });
      // pro Boot: Zeit seit letztem Schlag links/rechts, Fortschritt (0..1), Zielzeit
      const w: number[] = [];
      for (const b of boats) w.push(r2(Math.min(9, t - b.last[0])), r2(Math.min(9, t - b.last[1])), r2(b.idx / (pts.length - 1)), b.fin);
      return { t: Math.round(t * 1000), p, w };
    },
    done() {
      return boats.every((b) => b.fin) || t * 1000 >= duration;
    },
    scores() {
      const out: Record<string, number> = {};
      teams.forEach((tm, i) => {
        const b = boats[i];
        const v = b.fin ? 1000 + Math.round((duration - b.fin) / 100) : Math.round(b.idx * ROW.step);
        for (const id of tm) out[id] = v;
      });
      return out;
    },
  };
}
