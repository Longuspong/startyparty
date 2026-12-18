import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { BOT_SKILL, clampLen, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Eisscholle: Alle stehen auf einer rutschigen, schrumpfenden Scholle.
 * Mit dem Rempler (Knopf) schubst man die anderen ins Wasser.
 * Wer am längsten oben bleibt, gewinnt.
 */

export const ICE = {
  r: 0.45,
  startRadius: 6,
  shrinkEvery: 9000,
  shrinkBy: 0.8,
  minRadius: 2.4,
  warn: 2200,
  accel: 8.5,
  drag: 1.3,
  maxSpeed: 4.3,
  dash: 6.5,
  dashCd: 1.6,
};

interface Body {
  id: string;
  team: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  cd: number;
  dashT: number;
  fell: number | null;
  wasB: boolean;
  // Bot-Gedächtnis
  think: number;
  want: [number, number];
  wantDash: boolean;
}

export function iceSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const bodies: Body[] = ids.map((id, i) => {
    const a = (i / ids.length) * Math.PI * 2 + Math.PI / 4;
    const x = Math.sin(a) * 3.2;
    const z = Math.cos(a) * 3.2;
    return {
      id,
      team: teams.findIndex((t) => t.includes(id)),
      x,
      z,
      vx: 0,
      vz: 0,
      face: Math.atan2(-x, -z),
      cd: 0.5,
      dashT: 0,
      fell: null,
      wasB: false,
      think: 0,
      want: [0, 0],
      wantDash: false,
    };
  });
  let t = 0;

  const radiusAt = (ms: number) => {
    const k = Math.floor(ms / ICE.shrinkEvery);
    const from = Math.max(ICE.minRadius, ICE.startRadius - (k - 1) * ICE.shrinkBy);
    const to = Math.max(ICE.minRadius, ICE.startRadius - k * ICE.shrinkBy);
    if (k === 0) return ICE.startRadius;
    // Schrumpft innerhalb einer Sekunde
    const f = Math.min(1, (ms - k * ICE.shrinkEvery) / 1000);
    return from + (to - from) * f;
  };
  const alive = () => bodies.filter((b) => b.fell === null);

  function botThink(b: Body, dt: number) {
    const sk = BOT_SKILL[diffs[b.id] ?? 'medium'];
    b.think -= dt;
    if (b.think > 0) return;
    b.think = sk.react * (0.6 + rng.next() * 0.8);
    const R = radiusAt(t);
    const d = Math.hypot(b.x, b.z);
    const foes = alive().filter((o) => o !== b && (teams.length === ids.length || o.team !== b.team));
    let wx = 0;
    let wz = 0;
    let dash = false;
    if (foes.length) {
      const tg = foes.reduce((m, o) => (Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(m.x - b.x, m.z - b.z) ? o : m));
      const dx = tg.x - b.x;
      const dz = tg.z - b.z;
      const dist = Math.hypot(dx, dz) || 1;
      wx = dx / dist;
      wz = dz / dist;
      // Rempeln, wenn das Ziel nah ist und eher am Rand steht als man selbst
      const tgEdge = Math.hypot(tg.x, tg.z);
      dash = dist < 2.3 && tgEdge > d - 0.4 && rng.chance(1 - sk.noise * 0.8);
    }
    // Vom Rand fernhalten (bremst auch den eigenen Schwung)
    const edge = d - (R - 1.8);
    if (edge > 0) {
      const k = Math.min(3, edge * 2.5);
      wx -= (b.x / (d || 1)) * k + b.vx * 0.25;
      wz -= (b.z / (d || 1)) * k + b.vz * 0.25;
    }
    const ang = (rng.next() - 0.5) * sk.noise * 2;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const [nx, nz] = clampLen(wx * c - wz * s, wx * s + wz * c);
    b.want = [nx * sk.speed, nz * sk.speed];
    b.wantDash = dash;
  }

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      const R = radiusAt(t);
      for (const b of bodies) {
        if (b.fell !== null) continue;
        let ix: number;
        let iz: number;
        let press: boolean;
        if (bots.has(b.id)) {
          botThink(b, dt);
          [ix, iz] = b.want;
          press = b.wantDash;
          b.wantDash = false;
        } else {
          const inp = inputs[b.id] ?? { x: 0, y: 0, b: false };
          ix = inp.x;
          iz = -inp.y;
          press = inp.b && !b.wasB;
          b.wasB = inp.b;
        }
        b.cd = Math.max(0, b.cd - dt);
        b.dashT = Math.max(0, b.dashT - dt);
        if (Math.hypot(ix, iz) > 0.15) b.face = Math.atan2(ix, iz);
        if (press && b.cd <= 0) {
          b.vx += Math.sin(b.face) * ICE.dash;
          b.vz += Math.cos(b.face) * ICE.dash;
          b.cd = ICE.dashCd;
          b.dashT = 0.3;
        }
        b.vx += ix * ICE.accel * dt;
        b.vz += iz * ICE.accel * dt;
        const drag = Math.exp(-ICE.drag * dt);
        b.vx *= drag;
        b.vz *= drag;
        const sp = Math.hypot(b.vx, b.vz);
        const cap = b.dashT > 0 ? ICE.maxSpeed + ICE.dash : ICE.maxSpeed;
        if (sp > cap) {
          b.vx *= cap / sp;
          b.vz *= cap / sp;
        }
        b.x += b.vx * dt;
        b.z += b.vz * dt;
      }
      // Zusammenstöße
      const al = alive();
      for (let i = 0; i < al.length; i++)
        for (let j = i + 1; j < al.length; j++) {
          const a = al[i];
          const c = al[j];
          const dx = c.x - a.x;
          const dz = c.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d >= ICE.r * 2 || d === 0) continue;
          const nx = dx / d;
          const nz = dz / d;
          const over = ICE.r * 2 - d;
          a.x -= (nx * over) / 2;
          a.z -= (nz * over) / 2;
          c.x += (nx * over) / 2;
          c.z += (nz * over) / 2;
          const vr = (c.vx - a.vx) * nx + (c.vz - a.vz) * nz;
          if (vr < 0) {
            const j2 = (-(1 + 0.9) * vr) / 2;
            a.vx -= j2 * nx;
            a.vz -= j2 * nz;
            c.vx += j2 * nx;
            c.vz += j2 * nz;
          }
          // Wer rempelt, schubst extra kräftig
          if (a.dashT > 0) {
            c.vx += nx * 3;
            c.vz += nz * 3;
            a.dashT = 0;
          }
          if (c.dashT > 0) {
            a.vx -= nx * 3;
            a.vz -= nz * 3;
            c.dashT = 0;
          }
        }
      for (const b of al) if (Math.hypot(b.x, b.z) > R + 0.15) b.fell = t;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const b of bodies)
        p[b.id] = [r2(b.x), r2(b.z), r2(b.face), b.fell !== null ? 2 : b.dashT > 0 ? 1 : 0, r2(1 - b.cd / ICE.dashCd)];
      const k = Math.floor(t / ICE.shrinkEvery);
      const nextAt = (k + 1) * ICE.shrinkEvery;
      const warn = nextAt - t < ICE.warn && ICE.startRadius - (k + 1) * ICE.shrinkBy >= ICE.minRadius - 0.01 ? 1 : 0;
      return { t: Math.round(t), p, w: [r2(radiusAt(t)), warn] };
    },
    done() {
      return t >= duration || alive().length <= (ids.length > 1 ? 1 : 0) || (teams.length > 1 && new Set(alive().map((b) => b.team)).size <= 1);
    },
    scores() {
      const out: Record<string, number> = {};
      const end = Math.min(t, duration);
      for (const b of bodies) out[b.id] = Math.round((b.fell === null ? Math.max(end, duration) : b.fell) / 100) / 10;
      return out;
    },
  };
}
