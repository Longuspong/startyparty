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
  /** Rempler: kurzer Schubser nach vorne (kein Sprint) */
  shove: {
    /** kleiner Ausfallschritt */
    lunge: 2.4,
    /** so lange ist der Schubser "scharf" (s) */
    dur: 0.2,
    /** Reichweite (Abstand der Mittelpunkte) und Kegel nach vorne */
    reach: 1.45,
    cone: 0.95,
    /** Rückstoß für den Getroffenen */
    knock: 4.0,
    cd: 1.1,
  },
  /** So lange schlittert der Getroffene fast hilflos */
  stun: 0.4,
  /** Zielhilfe: Rempler dreht sich zu einem Gegner in der Nähe */
  aimDist: 2.4,
  aimAngle: 0.8,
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
  /** Nach einem Rempler: schlittert, kaum Kontrolle */
  hit: number;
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
      hit: 0,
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
    b.think = sk.react * 0.65 * (0.6 + rng.next() * 0.8);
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
      const tgEdge = Math.hypot(tg.x, tg.z);
      // Steht man selbst weiter draußen als das Ziel: erst Richtung Mitte, nicht mit dem Rücken zum Wasser kämpfen
      if (d > tgEdge + 0.5) {
        wx = wx * 0.4 - (b.x / d) * 0.9;
        wz = wz * 0.4 - (b.z / d) * 0.9;
      }
      // Rempeln, wenn das Ziel nah ist und eher am Rand steht, oder wenn es selbst angerutscht kommt
      const coming = (tg.vx * -dx + tg.vz * -dz) / dist > 1.5 && rng.chance(1 - sk.noise * 2);
      dash = dist < 1.5 && (tgEdge > d - 0.4 || coming) && rng.chance(1 - sk.noise * 0.8);
    }
    // Ausweichen: rempelt jemand auf mich zu, seitlich wegrutschen (gute Bots öfter)
    for (const o of foes) {
      if (o.dashT <= 0) continue;
      const dx = b.x - o.x;
      const dz = b.z - o.z;
      const dd = Math.hypot(dx, dz) || 1;
      const toward = (o.vx * dx + o.vz * dz) / dd;
      if (dd < 3.5 && toward > 2 && rng.chance(0.75 - sk.noise * 1.2)) {
        // zur Mitte hin ausweichen, nicht Richtung Rand
        let px = -dz / dd;
        let pz = dx / dd;
        if (px * b.x + pz * b.z > 0) {
          px = -px;
          pz = -pz;
        }
        wx = px * 1.5;
        wz = pz * 1.5;
        dash = false;
        b.think = sk.react;
        break;
      }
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
        b.hit = Math.max(0, b.hit - dt);
        if (Math.hypot(ix, iz) > 0.15) b.face = Math.atan2(ix, iz);
        if (press && b.cd <= 0) {
          // Zielhilfe: steht ein Gegner ungefähr in Blickrichtung, geht der Rempler genau auf ihn
          let best: Body | null = null;
          let bestA = ICE.aimAngle;
          for (const o of bodies) {
            if (o === b || o.fell !== null || (teams.length < ids.length && o.team === b.team)) continue;
            const dx = o.x - b.x;
            const dz = o.z - b.z;
            if (Math.hypot(dx, dz) > ICE.aimDist) continue;
            let da = Math.atan2(dx, dz) - b.face;
            da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
            if (da < bestA) {
              bestA = da;
              best = o;
            }
          }
          if (best) b.face = Math.atan2(best.x - b.x, best.z - b.z);
          b.vx += Math.sin(b.face) * ICE.shove.lunge;
          b.vz += Math.cos(b.face) * ICE.shove.lunge;
          b.cd = ICE.shove.cd;
          b.dashT = ICE.shove.dur;
        }
        const ctl = b.hit > 0 ? 0.2 : 1;
        b.vx += ix * ICE.accel * ctl * dt;
        b.vz += iz * ICE.accel * ctl * dt;
        const drag = Math.exp(-ICE.drag * dt);
        b.vx *= drag;
        b.vz *= drag;
        const sp = Math.hypot(b.vx, b.vz);
        const cap = b.dashT > 0 || b.hit > 0 ? ICE.maxSpeed + ICE.shove.knock : ICE.maxSpeed;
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
        }
      // Schubser: wer in Reichweite direkt vor einem steht, fliegt weg und schlittert kurz hilflos
      for (const a of al) {
        if (a.dashT <= 0) continue;
        let hitAny = false;
        for (const c of al) {
          if (c === a || (teams.length < ids.length && c.team === a.team)) continue;
          const dx = c.x - a.x;
          const dz = c.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > ICE.shove.reach || d === 0) continue;
          let da = Math.atan2(dx, dz) - a.face;
          da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
          if (da > ICE.shove.cone) continue;
          const nx = dx / d;
          const nz = dz / d;
          // etwas Schwung des Schubsers geht mit
          const own = Math.max(0, a.vx * nx + a.vz * nz);
          const k = ICE.shove.knock + own * 0.25;
          const along = c.vx * nx + c.vz * nz;
          if (along < k) {
            c.vx += nx * (k - along);
            c.vz += nz * (k - along);
          }
          c.hit = ICE.stun;
          hitAny = true;
        }
        if (hitAny) {
          a.dashT = 0;
          a.vx *= 0.3;
          a.vz *= 0.3;
        }
      }
      for (const b of al) if (Math.hypot(b.x, b.z) > R + 0.15) b.fell = t;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const b of bodies)
        p[b.id] = [r2(b.x), r2(b.z), r2(b.face), b.fell !== null ? 2 : b.dashT > 0 ? 1 : b.hit > 0 ? 3 : 0, r2(1 - b.cd / ICE.shove.cd)];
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
