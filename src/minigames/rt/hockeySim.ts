import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Luft-Hockey: Zwei Seiten, ein Puck. Jeder schiebt seinen Schläger in der eigenen
 * Hälfte herum (der Schläger folgt dem Finger) und versucht, den Puck ins Tor
 * der anderen zu schießen. Im 2 gegen 2 hat jedes Team einen Verteidiger
 * (hinten) und einen Stürmer (vorne).
 *
 * Koordinaten: x quer (-W..W), z längs (-L..L). Team 0 steht unten (z > 0, Tor bei z = +L),
 * Team 1 oben (Tor bei z = -L).
 */
export const HOCKEY = {
  W: 2.0,
  L: 3.3,
  puckR: 0.2,
  malletR: 0.32,
  goalW: 1.8,
  /** Schläger: Höchstgeschwindigkeit (Einheiten/s) */
  malletSpeed: 13,
  puckMax: 11.5,
  /** Reibung des Pucks (pro Sekunde) */
  drag: 0.16,
  /** Schwerer Puck: prallt weniger ab und nimmt weniger Schwung vom Schläger mit */
  wallBounce: 0.82,
  hitBounce: 0.72,
  winGoals: 5,
  duration: 60000,
  /** Pause nach einem Tor (ms) */
  pause: 1300,
  /** Liegt der Puck so lange (ms) praktisch still, wird er in der Mitte neu eingeworfen */
  idle: 5000,
  /** „Still“ heißt: er bleibt in diesem Umkreis um die Stelle, an der er zuletzt war */
  idleR: 0.35,
  /** Eingabe-Skalierung: x/y liegen in -IN..IN (damit die Länge ≤ 1 bleibt) */
  IN: 0.7,
};

/** Tiefe in der eigenen Hälfte: 0 = Mittellinie, 1 = eigene Torlinie. Bereich je Rolle. */
export function zoneOf(slot: number, teamSize: number): [number, number] {
  if (teamSize < 2) return [0, 1];
  return slot === 0 ? [0.42, 1] : [0, 0.6];
}

/** Lokale Eingabe (aus Sicht des eigenen Teams) → Weltposition */
export function inputToWorld(team: number, lx: number, ly: number): [number, number] {
  const H = HOCKEY;
  const x = (lx / H.IN) * (H.W - H.malletR);
  const depth = (H.IN - ly) / (2 * H.IN);
  const z = H.malletR + depth * (H.L - 2 * H.malletR);
  return team === 0 ? [x, z] : [-x, -z];
}

/** Weltposition → lokale Eingabe (Umkehrung von inputToWorld, ohne Begrenzung auf die Zone) */
export function worldToInput(team: number, x: number, z: number): [number, number] {
  const H = HOCKEY;
  const sx = team === 0 ? x : -x;
  const sz = team === 0 ? z : -z;
  const lx = (sx / (H.W - H.malletR)) * H.IN;
  const depth = (sz - H.malletR) / (H.L - 2 * H.malletR);
  const ly = H.IN - depth * 2 * H.IN;
  const c = (v: number) => Math.max(-H.IN, Math.min(H.IN, v));
  return [c(lx), c(ly)];
}

/** Ziel in die erlaubte Zone des Schlägers schieben */
export function clampMallet(team: number, zone: [number, number], x: number, z: number): [number, number] {
  const H = HOCKEY;
  const xm = H.W - H.malletR;
  const sz = team === 0 ? z : -z;
  const zmin = H.malletR + zone[0] * (H.L - 2 * H.malletR);
  const zmax = H.malletR + zone[1] * (H.L - 2 * H.malletR);
  const cz = Math.max(zmin, Math.min(zmax, sz));
  return [Math.max(-xm, Math.min(xm, x)), team === 0 ? cz : -cz];
}

/**
 * Bot-Stärke. Gegen Menschen am Handy (mit Netz-Verzögerung) deutlich schwächer eingestellt:
 * speed = Schlägertempo, shot = Tempo beim Schuss, lag = so lange braucht er, einen Schuss zu "lesen".
 */
const SKILL: Record<Difficulty, { speed: number; react: number; aim: number; err: number; lag: number; shot: number }> = {
  easy: { speed: 0.38, react: 0.45, aim: 0.6, err: 1.5, lag: 0.5, shot: 4 },
  medium: { speed: 0.48, react: 0.32, aim: 0.45, err: 1.1, lag: 0.38, shot: 5.5 },
  hard: { speed: 0.62, react: 0.2, aim: 0.3, err: 0.7, lag: 0.25, shot: 7.5 },
};

interface Mallet {
  id: string;
  team: number;
  zone: [number, number];
  x: number;
  z: number;
  vx: number;
  vz: number;
  tx: number;
  tz: number;
  // Bot
  think: number;
  plan: 'guard' | 'strike' | 'home';
  wind: number;
  ax: number;
}

export function hockeySim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const H = HOCKEY;
  const mallets: Mallet[] = [];
  teams.forEach((t, ti) =>
    t.forEach((id, slot) => {
      const zone = zoneOf(slot, t.length);
      const depth = (zone[0] + zone[1]) / 2 + (t.length > 1 ? 0 : 0.25);
      const [x, z] = inputToWorld(ti, 0, H.IN - depth * 2 * H.IN);
      mallets.push({ id, team: ti, zone, x, z, vx: 0, vz: 0, tx: x, tz: z, think: 0, plan: 'home', wind: 0, ax: 0 });
    }),
  );
  const goals = [0, 0];
  let t = 0;
  let px = 0;
  let pz = 0;
  let pvx = 0;
  let pvz = 0;
  let pauseUntil = 0;
  let hits = 0;
  let walls = 0;
  let lastGoal = -1;
  let ended = false;
  /** Gegen das Mauern: wo der Puck zuletzt lag und seit wann (ms) er dort bleibt */
  let restX = 0;
  let restZ = 0;
  let restSince = 0;
  let rethrows = 0;

  const serve = (toTeam: number) => {
    // Puck liegt ruhig in der Hälfte des Teams, das den Gegentreffer kassiert hat
    px = (rng.next() - 0.5) * 0.6;
    pz = toTeam === 0 ? H.L * 0.42 : -H.L * 0.42;
    pvx = 0;
    pvz = 0;
  };
  /** Anstoß: Puck in der Mitte, rollt langsam zu einer Seite */
  const kickoff = () => {
    px = 0;
    pz = 0;
    pvz = rng.chance(0.5) ? 0.7 : -0.7;
    pvx = (rng.next() - 0.5) * 0.6;
  };
  kickoff();

  function botThink(m: Mallet, dt: number) {
    const sk = SKILL[diffs[m.id] ?? 'medium'];
    m.think -= dt;
    if (m.think > 0) return;
    m.think = sk.react * (0.7 + rng.next() * 0.6);
    const sgn = m.team === 0 ? 1 : -1;
    // Aus eigener Sicht: own = Tiefe in Richtung eigenes Tor
    const ownZ = pz * sgn;
    const toward = pvz * sgn;
    const goalZ = H.L * sgn;
    const [zmin, zmax] = [H.malletR + m.zone[0] * (H.L - 2 * H.malletR), H.malletR + m.zone[1] * (H.L - 2 * H.malletR)];
    const inMyZone = ownZ > zmin - 0.3 && ownZ < zmax + 0.4;
    const homeD = Math.min(zmax, Math.max(zmin, H.L - 0.75));
    const pSpeed = Math.hypot(pvx, pvz);
    if (ownZ > 0 && inMyZone && (toward < 2.5 || pSpeed < 3)) {
      // Angriff: hinter den Puck (von der eigenen Torseite) und durchziehen Richtung gegnerisches Tor
      if (m.plan !== 'strike') {
        m.plan = 'strike';
        m.wind = 0;
        m.ax = (rng.next() - 0.5) * 2 * (H.goalW * 0.5 + sk.aim * 2);
      }
      // Etwas vorausschauen
      const look = 0.12;
      const fx = px + pvx * look;
      const fz = pz + pvz * look;
      const aimX = m.ax;
      const aimZ = -goalZ;
      let dx = aimX - fx;
      let dz = aimZ - fz;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
      const behind = H.puckR + H.malletR + 0.12;
      const bx = fx - dx * behind;
      const bz = fz - dz * behind;
      const dMe = Math.hypot(m.x - bx, m.z - bz);
      if (m.wind < 1 && dMe > 0.18) {
        m.tx = bx;
        m.tz = bz;
      } else {
        m.wind = 1;
        m.tx = fx + dx * 0.9;
        m.tz = fz + dz * 0.9;
      }
      if (rng.chance(sk.err * 0.25)) m.tx += (rng.next() - 0.5) * 1.2;
      return;
    }
    m.plan = 'guard';
    if (toward > 0.5 && ownZ > -H.L * 0.6) {
      // Verteidigen: dort hin, wo der Puck die eigene Verteidigungslinie kreuzt (mit Bande)
      const lineZ = Math.min(zmax, Math.max(zmin, H.L - 0.7)) * sgn;
      const tt = (lineZ - pz) / (pvz || 1e-6);
      let ix = px + pvx * Math.max(0, tt);
      const span = H.W - H.puckR;
      // Spiegelung an den Banden
      for (let k = 0; k < 4 && Math.abs(ix) > span; k++) ix = Math.sign(ix) * 2 * span - ix;
      ix += (rng.next() - 0.5) * sk.err * 1.6;
      // Zwischen Puck-Linie und Tormitte
      m.tx = ix * 0.8;
      m.tz = lineZ;
      return;
    }
    // Sonst: vor dem eigenen Tor auf Höhe des Pucks warten
    m.plan = 'home';
    m.tx = px * 0.45;
    m.tz = homeD * sgn;
  }

  const ids = mallets.map((m) => m.id);

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      if (ended) return;
      t += dt * 1000;
      const paused = t < pauseUntil;
      // Ziele der Schläger
      for (const m of mallets) {
        if (bots.has(m.id)) {
          if (!paused) botThink(m, dt);
          else {
            m.plan = 'home';
            m.tx = 0;
            m.tz = (m.team === 0 ? 1 : -1) * Math.min(H.L - 0.8, H.malletR + m.zone[1] * (H.L - 2 * H.malletR));
          }
        } else {
          const inp = inputs[m.id];
          if (inp && inp.b) [m.tx, m.tz] = inputToWorld(m.team, inp.x, inp.y);
        }
        [m.tx, m.tz] = clampMallet(m.team, m.zone, m.tx, m.tz);
      }
      const SUB = 4;
      const h = dt / SUB;
      for (let s = 0; s < SUB; s++) {
        for (const m of mallets) {
          const sk = bots.has(m.id) ? SKILL[diffs[m.id] ?? 'medium'] : null;
          let sp = H.malletSpeed * (sk ? sk.speed : 1);
          // Bot-Schüsse nicht zu hart
          if (sk && m.plan === 'strike' && m.wind >= 1) sp = Math.min(sp, sk.shot);
          let dx = m.tx - m.x;
          let dz = m.tz - m.z;
          const d = Math.hypot(dx, dz);
          const maxStep = sp * h;
          if (d > maxStep) {
            dx = (dx / d) * maxStep;
            dz = (dz / d) * maxStep;
          }
          m.vx = dx / h;
          m.vz = dz / h;
          m.x += dx;
          m.z += dz;
        }
        // Schläger untereinander (nur im eigenen Team möglich) auseinanderschieben
        for (let i = 0; i < mallets.length; i++)
          for (let j = i + 1; j < mallets.length; j++) {
            const a = mallets[i];
            const b = mallets[j];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const d = Math.hypot(dx, dz);
            if (d >= H.malletR * 2 || d === 0) continue;
            const o = (H.malletR * 2 - d) / 2;
            a.x -= (dx / d) * o;
            a.z -= (dz / d) * o;
            b.x += (dx / d) * o;
            b.z += (dz / d) * o;
          }
        if (paused) continue;
        // Puck bewegen
        const dr = Math.exp(-H.drag * h);
        pvx *= dr;
        pvz *= dr;
        px += pvx * h;
        pz += pvz * h;
        // Seitenbanden
        const xs = H.W - H.puckR;
        if (Math.abs(px) > xs) {
          px = Math.sign(px) * (2 * xs - Math.abs(px));
          pvx = -pvx * H.wallBounce;
          walls++;
        }
        // Stirnseiten mit Tor
        const zs = H.L - H.puckR;
        if (Math.abs(pz) > zs) {
          if (Math.abs(px) < H.goalW / 2 - H.puckR * 0.3) {
            if (Math.abs(pz) > H.L + H.puckR) {
              // Tor! Wer bei z > 0 trifft, trifft das Tor von Team 0
              const scorer = pz > 0 ? 1 : 0;
              goals[scorer]++;
              lastGoal = scorer;
              if (goals[scorer] >= H.winGoals) {
                ended = true;
                pvx = pvz = 0;
                return;
              }
              pauseUntil = t + H.pause;
              serve(1 - scorer);
              break;
            }
          } else {
            pz = Math.sign(pz) * (2 * zs - Math.abs(pz));
            pvz = -pvz * H.wallBounce;
            walls++;
          }
        }
        // Puck gegen Schläger
        for (const m of mallets) {
          const dx = px - m.x;
          const dz = pz - m.z;
          const d = Math.hypot(dx, dz);
          const R = H.puckR + H.malletR;
          if (d >= R) continue;
          const nx = d > 0 ? dx / d : 0;
          const nz = d > 0 ? dz / d : m.team === 0 ? -1 : 1;
          px = m.x + nx * R;
          pz = m.z + nz * R;
          const rvx = pvx - m.vx;
          const rvz = pvz - m.vz;
          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            pvx -= (1 + H.hitBounce) * vn * nx;
            pvz -= (1 + H.hitBounce) * vn * nz;
            if (-vn > 1.2) {
              hits++;
              // Die Gegner-Bots brauchen einen Moment, bis sie den Schuss "lesen"
              for (const o of mallets) if (o.team !== m.team && bots.has(o.id)) o.think = Math.max(o.think, SKILL[diffs[o.id] ?? 'medium'].lag);
            }
          }
          const sp = Math.hypot(pvx, pvz);
          if (sp > H.puckMax) {
            pvx *= H.puckMax / sp;
            pvz *= H.puckMax / sp;
          }
        }
        // Eingeklemmt an der Bande: Puck bleibt auf dem Tisch
        px = Math.max(-xs, Math.min(xs, px));
      }
      // Bewegt sich der Puck 5 s lang nicht vom Fleck (z. B. weil jemand mauert), wird er neu eingeworfen
      if (!ended && t >= pauseUntil) {
        if (Math.hypot(px - restX, pz - restZ) > H.idleR) {
          restX = px;
          restZ = pz;
          restSince = t;
        } else if (t - restSince >= H.idle) {
          kickoff();
          rethrows++;
          // kurz blinken lassen (wie nach einem Tor), dann rollt er los
          pauseUntil = t + 700;
          restX = px;
          restZ = pz;
          restSince = pauseUntil;
        }
      } else restSince = t;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const m of mallets) p[m.id] = [r2(m.x), r2(m.z), 0, m.team, 0];
      const pause = t < pauseUntil ? 1 : 0;
      return { t: Math.round(t), p, w: [r2(px), r2(pz), goals[0], goals[1], pause, hits, walls, lastGoal, rethrows] };
    },
    done() {
      return ended || t >= duration;
    },
    scores() {
      const out: Record<string, number> = {};
      for (const id of ids) out[id] = goals[mallets.find((m) => m.id === id)!.team];
      return out;
    },
  };
}
