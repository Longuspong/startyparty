import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Flipper-Trio (Einer gegen alle): Drei teilen sich einen Flipper, jeder hat genau einen Arm.
 * Sie wollen alle Sterne oben anzünden. Der Einzelne kippt den Tisch nach links oder rechts,
 * damit die Kugel unten durchrutscht. Kippt er zu lange, sperrt der Tisch kurz.
 */
export const PIN = {
  w: 3.05,
  top: -6,
  bottom: 6.2,
  r: 0.27,
  g: 3.5,
  vMax: 9,
  /** Arme: Drehpunkt, Richtung (1 = zeigt nach rechts), Länge */
  arms: [
    { x: -1.75, z: 4.45, dir: 1, len: 1.42 },
    { x: 1.75, z: 4.45, dir: -1, len: 1.42 },
    { x: 2.15, z: 0.95, dir: -1, len: 1.3 },
  ],
  /** Winkel in Ruhe und oben, Drehtempo hoch und zurück (rad/s) */
  down: 0.45,
  up: -0.5,
  spin: 15,
  fall: 8,
  bumps: [
    { x: -1.3, z: -1.9, r: 0.52 },
    { x: 1.2, z: -2.4, r: 0.52 },
    { x: -0.1, z: -0.5, r: 0.45 },
  ],
  stars: [
    [-2.1, -4.0],
    [-1.1, -4.75],
    [0, -5.05],
    [1.1, -4.75],
    [2.1, -4.0],
  ] as [number, number][],
  starR: 0.5,
  balls: 3,
  tilt: 3.2,
  /** Sekunden Dauerkippen bis zur Sperre, Dauer der Sperre */
  heat: 1.5,
  lock: 2.5,
  drop: 1,
  reveal: 0.7,
  duration: 60000,
};

/** Banden als Strecken x1, z1, x2, z2 */
export const PIN_WALLS: [number, number, number, number][] = [
  [-PIN.w, PIN.top, -PIN.w, 7],
  [PIN.w, PIN.top, PIN.w, 7],
  [-PIN.w, PIN.top, PIN.w, PIN.top],
  [-PIN.w, -4.9, -1.9, PIN.top],
  [PIN.w, -4.9, 1.9, PIN.top],
  [-PIN.w, 3.2, -1.75, 4.45],
  [PIN.w, 3.2, 1.75, 4.45],
  [PIN.w, 0.05, 2.15, 0.95],
];

export const tiltInput = (dir: number): RtInput => ({ x: dir, y: 0, b: false });
export const flipInput = (on: boolean): RtInput => ({ x: 0, y: 0, b: on });
/** Welcher Mitspieler hat welchen Arm? Zu zweit übernimmt der Erste auch den Seitenarm. */
export const armOwner = (crew: string[], arm: number) => crew[arm % crew.length];

export function pinballSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const soloId = teams[0][0];
  const crew = teams.slice(1).flat();
  const arms = PIN.arms.map(() => ({ a: PIN.down, w: 0, on: false, bot: 0, cool: 0, hits: 0 }));
  const ball = { x: 0, z: 0, vx: 0, vz: 0, wait: PIN.drop, slow: 0, by: -1 };
  const lit = PIN.stars.map(() => -1);
  let lost = 0;
  let t = 0;
  let dir = 0;
  let heat = 0;
  let lock = 0;
  let bump = 0;
  /** 0 = läuft, 1 = der Einzelne gewinnt, 2 = das Trio gewinnt */
  let over = 0;
  let end = 0;
  const bot = { think: 0, dir: 0 };
  /** Sterne, die der k-te Mitspieler mit seinem Arm angezündet hat */
  const starsOf = (k: number) => lit.filter((o) => o >= 0 && o % crew.length === k).length;

  const launch = () => {
    ball.x = (rng.next() - 0.5) * 2.4;
    ball.z = -3.2;
    ball.vx = (rng.chance(0.5) ? 1 : -1) * (0.8 + rng.next() * 1.4);
    ball.vz = 0;
    ball.by = -1;
  };
  launch();

  /** Kugel an einer Strecke mit Dicke pr abprallen lassen; Oberflächentempo (für die Arme) über vel */
  function seg(x1: number, z1: number, x2: number, z2: number, pr: number, rest: number, vel?: (px: number, pz: number) => [number, number]) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const k = Math.max(0, Math.min(1, ((ball.x - x1) * dx + (ball.z - z1) * dz) / (dx * dx + dz * dz)));
    const px = x1 + dx * k;
    const pz = z1 + dz * k;
    let nx = ball.x - px;
    let nz = ball.z - pz;
    const l = Math.hypot(nx, nz);
    const R = PIN.r + pr;
    if (l >= R || l < 1e-6) return false;
    nx /= l;
    nz /= l;
    ball.x = px + nx * R;
    ball.z = pz + nz * R;
    const [sx, sz] = vel?.(px, pz) ?? [0, 0];
    const vn = (ball.vx - sx) * nx + (ball.vz - sz) * nz;
    if (vn < 0) {
      ball.vx -= (1 + rest) * vn * nx;
      ball.vz -= (1 + rest) * vn * nz;
    }
    return true;
  }

  function botArm(i: number, dt: number) {
    const A = PIN.arms[i];
    const s = arms[i];
    const D = diffs[armOwner(crew, i)] ?? 'medium';
    s.cool -= dt;
    if (s.bot > 0) {
      s.bot -= dt;
      s.on = s.bot > 0;
      return;
    }
    s.on = false;
    if (ball.wait > 0 || s.cool > 0) return;
    // Wo ist die Kugel in 0,07 s? Liegt sie dann auf dem Arm, drücken
    const ahead = 0.07 + rng.gauss(0, bySkill(D, 0.06, 0.04, 0.022));
    const x = ball.x + ball.vx * ahead;
    const z = ball.z + ball.vz * ahead + 0.5 * PIN.g * ahead * ahead;
    const u = ((x - A.x) * A.dir) / A.len;
    const line = A.z + Math.tan(PIN.down) * u * A.len;
    if (u > 0.3 && u < 1.08 && z > line - 0.55 && z < line + 0.25 && ball.vz > -1) {
      s.cool = 0.35;
      if (rng.chance(bySkill(D, 0.8, 0.88, 0.96))) s.bot = 0.2;
    }
  }

  function sub(dt: number) {
    arms.forEach((s) => {
      const to = s.on ? PIN.up : PIN.down;
      const v = s.on ? PIN.spin : PIN.fall;
      const d = Math.max(-v * dt, Math.min(v * dt, to - s.a));
      s.a += d;
      s.w = d / dt;
    });
    if (ball.wait > 0) return;
    ball.vz += PIN.g * dt;
    ball.vx += dir * PIN.tilt * dt;
    const sp = Math.hypot(ball.vx, ball.vz);
    if (sp > PIN.vMax) {
      ball.vx *= PIN.vMax / sp;
      ball.vz *= PIN.vMax / sp;
    }
    ball.x += ball.vx * dt;
    ball.z += ball.vz * dt;
    for (const [a, b, c, d] of PIN_WALLS) seg(a, b, c, d, 0.12, 0.45);
    PIN.arms.forEach((A, i) => {
      const s = arms[i];
      const c = Math.cos(s.a);
      const sn = Math.sin(s.a);
      const hit = seg(A.x, A.z, A.x + A.dir * c * A.len, A.z + sn * A.len, 0.17, 0.12, (px, pz) => {
        // Tempo der Armfläche: Drehung um den Drehpunkt
        const rx = px - A.x;
        const rz = pz - A.z;
        return [-s.w * A.dir * rz, s.w * A.dir * rx];
      });
      if (hit && s.w < -2) {
        s.hits++;
        ball.by = i;
      }
    });
    PIN.bumps.forEach((b, i) => {
      const dx = ball.x - b.x;
      const dz = ball.z - b.z;
      const l = Math.hypot(dx, dz) || 0.01;
      if (l >= b.r + PIN.r) return;
      ball.x = b.x + (dx / l) * (b.r + PIN.r);
      ball.z = b.z + (dz / l) * (b.r + PIN.r);
      const v = Math.max(3.6, Math.hypot(ball.vx, ball.vz) * 0.85);
      ball.vx = (dx / l) * v;
      ball.vz = (dz / l) * v;
      bump = i + 1 + (Math.floor(bump / 10) + 1) * 10;
    });
    PIN.stars.forEach(([x, z], i) => {
      if (lit[i] < 0 && Math.hypot(ball.x - x, ball.z - z) < PIN.starR) lit[i] = Math.max(0, ball.by);
    });
    if (ball.z > PIN.bottom) {
      lost++;
      ball.wait = PIN.drop;
      launch();
    }
  }

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      if (over) {
        end -= dt;
        return;
      }
      if (ball.wait > 0) ball.wait -= dt;
      // Kippen
      let want = 0;
      if (bots.has(soloId)) {
        const D = diffs[soloId] ?? 'medium';
        bot.think -= dt;
        if (bot.think <= 0) {
          bot.think = bySkill(D, 0.4, 0.26, 0.15) * (0.7 + rng.next() * 0.6);
          // Unten in die Lücke zur Mitte drücken, sonst den Tisch schonen
          bot.dir = ball.wait <= 0 && ball.z > 1.4 && ball.vz > 0 && heat < PIN.heat * 0.85 && Math.abs(ball.x) > 0.15 ? -Math.sign(ball.x) : 0;
        }
        want = bot.dir;
      } else want = Math.sign(Math.round((inputs[soloId]?.x ?? 0) * 2));
      if (lock > 0) {
        lock -= dt;
        dir = 0;
        if (lock <= 0) heat = 0;
      } else {
        dir = want;
        heat = want ? heat + dt : Math.max(0, heat - dt * 0.6);
        if (heat >= PIN.heat) {
          lock = PIN.lock;
          dir = 0;
        }
      }
      PIN.arms.forEach((_, i) => {
        const id = armOwner(crew, i);
        if (bots.has(id)) botArm(i, dt);
        else arms[i].on = !!inputs[id]?.b;
      });
      for (let k = 0; k < 8; k++) sub(dt / 8);
      // Liegen geblieben? Kleiner Schubs
      ball.slow = ball.wait <= 0 && Math.hypot(ball.vx, ball.vz) < 0.5 ? ball.slow + dt : 0;
      if (ball.slow > 2.5) {
        ball.vx += rng.next() - 0.5;
        ball.vz -= 2;
        ball.slow = 0;
      }
      if (lit.every((k) => k >= 0)) over = 2;
      else if (lost >= PIN.balls || t >= duration) over = 1;
      if (over) end = PIN.reveal;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = { [soloId]: [dir, r2(lock > 0 ? 1 : heat / PIN.heat), 0, lock > 0 ? 1 : 0, lost] };
      crew.forEach((id, k) => (p[id] = [0, 0, 0, 0, starsOf(k)]));
      return {
        t: Math.round(t),
        p,
        w: [r2(ball.x), r2(ball.z), ball.wait > 0 ? 1 : 0, lost, over, bump, r2(dir), ...arms.map((s) => r2(s.a)), ...arms.map((s) => s.hits), ...lit.map((k) => (k >= 0 ? 1 : 0))],
      };
    },
    done: () => over > 0 && end <= 0,
    /** Der Einzelne gewinnt 2000 + verlorene Kugeln, verliert 1000 + …; das Trio gewinnt 3000 + eigene Sterne, sonst eigene Sterne */
    scores() {
      const out: Record<string, number> = { [soloId]: (over === 2 ? 1000 : 2000) + lost };
      crew.forEach((id, k) => (out[id] = (over === 2 ? 3000 : 0) + starsOf(k)));
      return out;
    },
  };
}
/** Aufbau von w */
export const PW = { x: 0, z: 1, wait: 2, lost: 3, over: 4, bump: 5, dir: 6, arm: 7, hits: 10, star: 13 };
