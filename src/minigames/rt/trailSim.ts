import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Lichtspur: Alle fahren ständig und ziehen eine leuchtende Wand hinter sich her.
 * Gelenkt wird frei (Joystick-Richtung), nicht nur in 90°-Schritten. Wer eine Spur
 * oder den Rand berührt, ist raus. Wer am längsten fährt, gewinnt.
 */
export const TRAIL = {
  W: 8,
  D: 11,
  speed: 3.0,
  /** wird langsam schneller */
  speedUp: 0.04,
  turn: 3.4,
  boost: 1.65,
  boostTime: 0.9,
  boostCd: 4,
  /** Abstand der Spurpunkte */
  gap: 0.2,
  hitR: 0.24,
  /** so viel eigene frische Spur wird ignoriert (Punkte) */
  ownSkip: 6,
  duration: 45000,
};

/** Start auf einem Oval, alle fahren in dieselbe Drehrichtung (keiner frontal auf einen anderen zu) */
const SPAWN: [number, number, number][] = [0, Math.PI, Math.PI / 2, -Math.PI / 2].map((a) => {
  const x = Math.sin(a) * 4.6;
  const z = Math.cos(a) * 7;
  return [x, z, a + Math.PI / 2];
});

const BOT: Record<Difficulty, { look: number; react: number; noise: number; chase: number }> = {
  easy: { look: 1.1, react: 0.38, noise: 0.9, chase: 0 },
  medium: { look: 1.7, react: 0.26, noise: 0.5, chase: 0 },
  hard: { look: 3, react: 0.07, noise: 0.05, chase: 0 },
};

interface Rider {
  id: string;
  x: number;
  z: number;
  h: number;
  alive: boolean;
  out: number;
  boost: number;
  cd: number;
  wasB: boolean;
  /** Länge seit dem letzten Spurpunkt */
  acc: number;
  pts: number;
  // Bot
  think: number;
  steer: number;
  wantB: boolean;
}

export function trailSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const riders: Rider[] = ids.map((id, i) => {
    const [x, z, h] = SPAWN[i % SPAWN.length];
    return { id, x, z, h, alive: true, out: 0, boost: 0, cd: 1, wasB: false, acc: 0, pts: 0, think: 0, steer: 0, wantB: false };
  });
  // Raster für die Spurpunkte (Zellgröße 1)
  const grid = new Map<number, { x: number; z: number; o: number; n: number }[]>();
  const cellKey = (x: number, z: number) => (Math.floor(x + 50) << 8) | Math.floor(z + 50);
  const addPt = (r: Rider, owner: number) => {
    const k = cellKey(r.x, r.z);
    let b = grid.get(k);
    if (!b) grid.set(k, (b = []));
    b.push({ x: r.x, z: r.z, o: owner, n: r.pts++ });
  };
  const hitAt = (x: number, z: number, owner: number, ownN: number, rad = TRAIL.hitR) => {
    if (Math.abs(x) > TRAIL.W - 0.15 || Math.abs(z) > TRAIL.D - 0.15) return true;
    const cx = Math.floor(x + 50);
    const cz = Math.floor(z + 50);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const b = grid.get(((cx + dx) << 8) | (cz + dz));
        if (!b) continue;
        for (const p of b) {
          if (p.o === owner && p.n > ownN - TRAIL.ownSkip) continue;
          if ((p.x - x) ** 2 + (p.z - z) ** 2 < rad * rad) return true;
        }
      }
    return false;
  };
  let t = 0;
  const speedAt = () => TRAIL.speed + TRAIL.speedUp * t;

  /** Wie weit kommt man auf einem Bogen (Lenkung s), bevor es kracht? Danach optional weiter geradeaus. */
  const arcDist = (r: Rider, owner: number, s: number, arcLen: number, max: number) => {
    let x = r.x;
    let z = r.z;
    let h = r.h;
    const ds = 0.25;
    const dh = (s * TRAIL.turn * ds) / speedAt();
    for (let d = ds; d <= max; d += ds) {
      if (d <= arcLen) h += dh;
      x += Math.sin(h) * ds;
      z += Math.cos(h) * ds;
      if (hitAt(x, z, owner, r.pts + 2, TRAIL.hitR + 0.08)) return d;
      // dorthin, wo ein anderer gleich ist? (grob: gerade weiter gedacht)
      const ahead = d / speedAt();
      for (const o of riders)
        if (o !== r && o.alive && ahead < 1.2 && (o.x + Math.sin(o.h) * d - x) ** 2 + (o.z + Math.cos(o.h) * d - z) ** 2 < 0.5) return d;
    }
    return max + 1;
  };
  function botThink(r: Rider, owner: number, dt: number) {
    const P = BOT[diffs[r.id] ?? 'medium'];
    r.think -= dt;
    if (r.think > 0) return;
    r.think = P.react * (0.7 + rng.next() * 0.6);
    const look = P.look * 2;
    let foe: Rider | null = null;
    let fd = Infinity;
    for (const o of riders) {
      if (o === r || !o.alive) continue;
      const d = Math.hypot(o.x - r.x, o.z - r.z);
      if (d < fd) {
        fd = d;
        foe = o;
      }
    }
    let best = 0;
    let bestScore = -Infinity;
    for (const s of [-1, -0.6, -0.3, 0, 0.3, 0.6, 1]) {
      // kurzer Bogen und dann geradeaus, oder dauerhaft im Kreis: das Bessere zählt
      const a1 = arcDist(r, owner, s, 1.2, look);
      const a2 = arcDist(r, owner, s, 3, look);
      const a3 = arcDist(r, owner, s, look, look);
      let score = Math.max(a1, a2, a3) + (a1 + a2 + a3) * 0.1;
      score -= Math.abs(s) * 0.3;
      if (foe && fd < 7 && P.chase > 0 && score > look) {
        // genug Platz: vor den Gegner fahren
        const ax = foe.x + Math.sin(foe.h) * 2.5;
        const az = foe.z + Math.cos(foe.h) * 2.5;
        let da = Math.atan2(ax - r.x, az - r.z) - (r.h + s * 0.6);
        da = Math.atan2(Math.sin(da), Math.cos(da));
        score -= Math.abs(da) * P.chase;
      }
      score += (rng.next() - 0.5) * P.noise * 2;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    r.steer = best;
    r.wantB = r.cd <= 0 && bestScore > look && !!foe && fd < 4 && rng.chance(P.chase);
  }

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt;
      riders.forEach((r, i) => {
        if (!r.alive) return;
        r.cd = Math.max(0, r.cd - dt);
        r.boost = Math.max(0, r.boost - dt);
        let press = false;
        if (bots.has(r.id)) {
          botThink(r, i, dt);
          r.h += r.steer * TRAIL.turn * dt;
          press = r.wantB;
          r.wantB = false;
        } else {
          const inp = inputs[r.id];
          if (inp) {
            // Joystick: oben = -z (vom Bildschirm weg)
            if (Math.hypot(inp.x, inp.y) > 0.35) {
              const want = Math.atan2(inp.x, -inp.y);
              let da = want - r.h;
              da = Math.atan2(Math.sin(da), Math.cos(da));
              const mx = TRAIL.turn * dt;
              r.h += Math.max(-mx, Math.min(mx, da));
            }
            press = inp.b && !r.wasB;
            r.wasB = inp.b;
          }
        }
        if (press && r.cd <= 0) {
          r.boost = TRAIL.boostTime;
          r.cd = TRAIL.boostCd;
        }
        const v = speedAt() * (r.boost > 0 ? TRAIL.boost : 1);
        // in kleinen Schritten, damit man nicht durch eine Spur springt
        let move = v * dt;
        while (move > 0 && r.alive) {
          const s = Math.min(move, TRAIL.gap);
          move -= s;
          r.x += Math.sin(r.h) * s;
          r.z += Math.cos(r.h) * s;
          r.acc += s;
          if (hitAt(r.x, r.z, i, r.pts)) {
            r.alive = false;
            r.out = t;
            break;
          }
          if (r.acc >= TRAIL.gap) {
            r.acc = 0;
            addPt(r, i);
          }
        }
      });
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const r of riders) p[r.id] = [r2(r.x), r2(r.z), r2(r.h), r.alive ? (r.boost > 0 ? 1 : 0) : 2, r2(1 - r.cd / TRAIL.boostCd)];
      return { t: Math.round(t * 1000), p, w: [] };
    },
    done() {
      const alive = riders.filter((r) => r.alive).length;
      return t * 1000 >= duration || alive <= (ids.length > 1 ? 1 : 0);
    },
    scores() {
      const out: Record<string, number> = {};
      const end = Math.min(t, duration / 1000);
      for (const r of riders) out[r.id] = Math.round((r.alive ? Math.max(end, duration / 1000) : r.out) * 10) / 10;
      return out;
    },
  };
}
