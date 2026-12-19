import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { BOT_SKILL, clampLen, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Riesenkugel (Einer gegen alle): Einer balanciert auf einer riesigen Kugel und rollt
 * damit durch die Arena. Wer überrollt wird, ist platt und raus.
 * Sind alle platt, gewinnt der Kugelroller. Sonst gewinnen die anderen.
 * Die Kugel ist schwer: Sie wird schneller als die Läufer, aber sie lenkt träge.
 */
export const BALL = {
  arena: 7.5,
  ballR: 1.15,
  r: 0.38,
  runner: 4.1,
  /** Kugel: Beschleunigung und Höchsttempo (steigt mit der Zeit) */
  acc: 6.5,
  max: 5.0,
  maxEnd: 7.0,
  drag: 0.6,
  wallBounce: 0.75,
  wait: 1.5,
  bDash: { mul: 1.5, dur: 0.6, cd: 5 },
  rDash: { mul: 1.6, dur: 0.45, cd: 2.8 },
  duration: 30000,
};

/** Läufer-Bots reagieren etwas träger (sonst weichen sie zu perfekt aus) */
const SLOW: Record<Difficulty, number> = { easy: 0.16, medium: 0.15, hard: 0.06 };

const ROLL: Record<Difficulty, { react: number; noise: number; speed: number }> = {
  easy: { react: 0.35, noise: 0.45, speed: 0.8 },
  medium: { react: 0.15, noise: 0.18, speed: 0.95 },
  hard: { react: 0.07, noise: 0.08, speed: 1 },
};

interface Runner {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  cd: number;
  dashT: number;
  flat: boolean;
  wasB: boolean;
  think: number;
  want: [number, number];
  wantDash: boolean;
}

export function ballSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const rollerId = teams[0][0];
  const runners: Runner[] = teams
    .slice(1)
    .flat()
    .map((id, i, all) => {
      const a = (i / all.length) * Math.PI * 2 + 0.5;
      const x = Math.sin(a) * 5.4;
      const z = Math.cos(a) * 5.4;
      return { id, x, z, vx: 0, vz: 0, face: Math.atan2(-x, -z), cd: 0, dashT: 0, flat: false, wasB: false, think: 0, want: [0, 0], wantDash: false };
    });
  const ball = { x: 0, z: 0, vx: 0, vz: 0, cd: 0, dashT: 0, wasB: false, think: 0, want: [0, 0] as [number, number], wantDash: false };
  let t = 0;
  let allFlat = false;
  const maxNow = () => BALL.max + (BALL.maxEnd - BALL.max) * Math.min(1, t / duration);

  function botRoller(dt: number) {
    const sk = ROLL[diffs[rollerId] ?? 'medium'];
    ball.think -= dt;
    if (ball.think > 0) return;
    ball.think = sk.react * (0.6 + rng.next() * 0.8);
    const alive = runners.filter((r) => !r.flat);
    if (!alive.length) return;
    // nächstes Ziel, mit Vorhalt; bevorzugt jemanden am Rand
    const score = (r: Runner) => Math.hypot(r.x - ball.x, r.z - ball.z) - Math.hypot(r.x, r.z) * 0.35;
    const tg = alive.reduce((m, o) => (score(o) < score(m) ? o : m));
    const d = Math.hypot(tg.x - ball.x, tg.z - ball.z);
    const lead = Math.min(0.8, d / 6);
    let wx = tg.x + tg.vx * lead - ball.x;
    let wz = tg.z + tg.vz * lead - ball.z;
    // gegen die eigene Geschwindigkeit lenken, damit sie nicht vorbeirollt
    wx -= ball.vx * 0.35;
    wz -= ball.vz * 0.35;
    const l = Math.hypot(wx, wz) || 1;
    const ang = (rng.next() - 0.5) * sk.noise * 1.4;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    ball.want = [((wx * c - wz * s) / l) * sk.speed, ((wx * s + wz * c) / l) * sk.speed];
    ball.wantDash = d < 3 && rng.chance((1 - sk.noise) * 0.5);
  }

  function botRunner(r: Runner, dt: number) {
    const sk = BOT_SKILL[diffs[r.id] ?? 'medium'];
    r.think -= dt;
    if (r.think > 0) return;
    r.think = sk.react * (0.6 + rng.next() * 0.8) + SLOW[diffs[r.id] ?? 'medium'];
    // wohin rollt die Kugel gleich?
    const px = ball.x + ball.vx * 0.4;
    const pz = ball.z + ball.vz * 0.4;
    let dx = r.x - px;
    let dz = r.z - pz;
    const d = Math.max(0.3, Math.hypot(dx, dz));
    dx /= d;
    dz /= d;
    const k = 9 / (d * d);
    let wx = dx * k;
    let wz = dz * k;
    // quer zur Kugelrichtung ausweichen (schneller als geradeaus weg)
    const sp = Math.hypot(ball.vx, ball.vz);
    if (sp > 0.5) {
      const ux = ball.vx / sp;
      const uz = ball.vz / sp;
      const side = ux * (r.z - ball.z) - uz * (r.x - ball.x) > 0 ? 1 : -1;
      wx += -uz * side * k * 1.2;
      wz += ux * side * k * 1.2;
    }
    // weg vom Rand
    const dc = Math.hypot(r.x, r.z);
    if (dc > BALL.arena - 2.2) {
      const o = dc - (BALL.arena - 2.2);
      wx -= (r.x / dc) * o * 1.6;
      wz -= (r.z / dc) * o * 1.6;
    }
    [wx, wz] = clampLen(wx, wz);
    const ang = (rng.next() - 0.5) * sk.noise * 1.6;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    r.want = [(wx * c - wz * s) * sk.speed, (wx * s + wz * c) * sk.speed];
    r.wantDash = d < 2.8 && rng.chance(1 - sk.noise);
  }

  const inputOf = (inputs: Record<string, RtInput>, id: string) => inputs[id] ?? { x: 0, y: 0, b: false };

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      const sec = t / 1000;
      // Kugel
      ball.cd = Math.max(0, ball.cd - dt);
      ball.dashT = Math.max(0, ball.dashT - dt);
      if (sec >= BALL.wait) {
        let ix: number;
        let iz: number;
        let press: boolean;
        if (bots.has(rollerId)) {
          botRoller(dt);
          [ix, iz] = ball.want;
          press = ball.wantDash;
          ball.wantDash = false;
        } else {
          const inp = inputOf(inputs, rollerId);
          ix = inp.x;
          iz = -inp.y;
          press = inp.b && !ball.wasB;
          ball.wasB = inp.b;
        }
        if (press && ball.cd <= 0) {
          ball.cd = BALL.bDash.cd;
          ball.dashT = BALL.bDash.dur;
        }
        const mul = ball.dashT > 0 ? BALL.bDash.mul : 1;
        ball.vx += ix * BALL.acc * mul * dt;
        ball.vz += iz * BALL.acc * mul * dt;
      }
      const drag = Math.exp(-BALL.drag * dt);
      ball.vx *= drag;
      ball.vz *= drag;
      const mx = maxNow() * (ball.dashT > 0 ? BALL.bDash.mul : 1);
      const sp = Math.hypot(ball.vx, ball.vz);
      if (sp > mx) {
        ball.vx *= mx / sp;
        ball.vz *= mx / sp;
      }
      ball.x += ball.vx * dt;
      ball.z += ball.vz * dt;
      const bc = Math.hypot(ball.x, ball.z);
      const bmax = BALL.arena - BALL.ballR;
      if (bc > bmax) {
        const nx = ball.x / bc;
        const nz = ball.z / bc;
        ball.x = nx * bmax;
        ball.z = nz * bmax;
        const vn = ball.vx * nx + ball.vz * nz;
        if (vn > 0) {
          ball.vx -= (1 + BALL.wallBounce) * vn * nx;
          ball.vz -= (1 + BALL.wallBounce) * vn * nz;
        }
      }
      // Läufer
      for (const r of runners) {
        r.cd = Math.max(0, r.cd - dt);
        r.dashT = Math.max(0, r.dashT - dt);
        if (r.flat) continue;
        let ix: number;
        let iz: number;
        let press: boolean;
        if (bots.has(r.id)) {
          botRunner(r, dt);
          [ix, iz] = r.want;
          press = r.wantDash;
          r.wantDash = false;
        } else {
          const inp = inputOf(inputs, r.id);
          ix = inp.x;
          iz = -inp.y;
          press = inp.b && !r.wasB;
          r.wasB = inp.b;
        }
        if (press && r.cd <= 0) {
          r.cd = BALL.rDash.cd;
          r.dashT = BALL.rDash.dur;
        }
        if (Math.hypot(ix, iz) > 0.15) r.face = Math.atan2(ix, iz);
        const max = BALL.runner * (r.dashT > 0 ? BALL.rDash.mul : 1);
        const k = 1 - Math.exp(-10 * dt);
        r.vx += (ix * max - r.vx) * k;
        r.vz += (iz * max - r.vz) * k;
        r.x += r.vx * dt;
        r.z += r.vz * dt;
        const dc = Math.hypot(r.x, r.z);
        if (dc > BALL.arena - BALL.r) {
          r.x *= (BALL.arena - BALL.r) / dc;
          r.z *= (BALL.arena - BALL.r) / dc;
        }
        // überrollt?
        if (sec >= BALL.wait && Math.hypot(r.x - ball.x, r.z - ball.z) < BALL.ballR + BALL.r * 0.4) {
          r.flat = true;
          r.dashT = 0;
        }
      }
      // Läufer schubsen sich gegenseitig ein wenig weg
      for (let i = 0; i < runners.length; i++)
        for (let j = i + 1; j < runners.length; j++) {
          const p = runners[i];
          const q = runners[j];
          if (p.flat || q.flat) continue;
          const dx = q.x - p.x;
          const dz = q.z - p.z;
          const d = Math.hypot(dx, dz);
          const min = BALL.r * 2;
          if (d >= min || d === 0) continue;
          const o = (min - d) / 2;
          p.x -= (dx / d) * o;
          p.z -= (dz / d) * o;
          q.x += (dx / d) * o;
          q.z += (dz / d) * o;
        }
      if (runners.length && runners.every((r) => r.flat)) allFlat = true;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      p[rollerId] = [r2(ball.x), r2(ball.z), r2(Math.atan2(ball.vx, ball.vz)), ball.dashT > 0 ? 1 : 0, r2(1 - ball.cd / BALL.bDash.cd)];
      for (const r of runners) p[r.id] = [r2(r.x), r2(r.z), r2(r.face), r.flat ? 2 : r.dashT > 0 ? 1 : 0, r2(1 - r.cd / BALL.rDash.cd)];
      return { t: Math.round(t), p, w: [r2(ball.vx), r2(ball.vz), runners.filter((r) => r.flat).length, runners.length] };
    },
    done() {
      return allFlat || t >= duration;
    },
    /** Kugel: 3 = alle platt, sonst 0. Die anderen: 2 = nicht erwischt, 1 = platt (Team hat trotzdem gewonnen), 0 = verloren */
    scores() {
      const out: Record<string, number> = { [rollerId]: allFlat ? 3 : 0 };
      for (const r of runners) out[r.id] = allFlat ? 0 : r.flat ? 1 : 2;
      return out;
    },
  };
}
