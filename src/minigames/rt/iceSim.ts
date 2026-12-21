import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { BOT_SKILL, clampLen, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Eisscholle: Alle stehen auf einer rutschigen, schrumpfenden Scholle.
 * Mit dem Stoß-Impuls (Knopf) schleudert man alle in der Nähe rundum weg.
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
  /** Stoß-Impuls: kreisrunde Druckwelle, schleudert alle in der Nähe weg */
  shove: {
    /** so lange ist die Welle sichtbar (s) */
    dur: 0.25,
    /** Reichweite (Abstand der Mittelpunkte) */
    reach: 1.45,
    /** Rückstoß direkt neben einem, nach außen hin schwächer */
    knock: 6.2,
    minKnock: 3.4,
    /** Anlauf: Eigenes Tempo in Richtung des Getroffenen geht so verstärkt mit in den Stoß */
    run: 1.5,
    /** ab diesem Tempo (in seine Richtung) zählt es als Anlauf */
    runFrom: 1.2,
    cd: 1.5,
  },
  /** So lange schlittert der Getroffene fast hilflos */
  stun: 0.4,
  /** mit vollem Anlauf schlittert der Getroffene länger */
  runStun: 0.75,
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
    b.think = sk.react * 0.85 * (0.6 + rng.next() * 0.8);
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
      // Impuls trifft rundum: zählt, wer in Reichweite ist und eher am Rand steht als man selbst
      const inReach = foes.filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < ICE.shove.reach - 0.25);
      const good = inReach.some((o) => Math.hypot(o.x, o.z) > d - 0.4);
      dash = b.cd <= 0 && inReach.length > 0 && (good || coming || inReach.length > 1) && rng.chance(0.85 - sk.noise * 0.8);
    }
    // Ausweichen: hat ein Gegner in der Nähe seinen Impuls bereit, nicht zwischen ihm und dem Rand kleben (gute Bots öfter)
    for (const o of foes) {
      if (o.cd > 0.3) continue;
      const dx = b.x - o.x;
      const dz = b.z - o.z;
      const dd = Math.hypot(dx, dz) || 1;
      if (dd < ICE.shove.reach + 0.3 && Math.hypot(o.x, o.z) < d && rng.chance(0.6 - sk.noise * 1.2) && !dash) {
        // Richtung Mitte an ihm vorbei
        wx = -b.x / (d || 1) * 1.2 + (-dz / dd) * 0.6;
        wz = -b.z / (d || 1) * 1.2 + (dx / dd) * 0.6;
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
      const pulses: Body[] = [];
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
          b.cd = ICE.shove.cd;
          b.dashT = ICE.shove.dur;
          pulses.push(b);
        }
        const ctl = b.hit > 0 ? 0.2 : 1;
        b.vx += ix * ICE.accel * ctl * dt;
        b.vz += iz * ICE.accel * ctl * dt;
        const drag = Math.exp(-ICE.drag * dt);
        b.vx *= drag;
        b.vz *= drag;
        const sp = Math.hypot(b.vx, b.vz);
        const cap = b.hit > 0 ? ICE.maxSpeed + ICE.shove.knock + ICE.maxSpeed * ICE.shove.run : ICE.maxSpeed;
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
      // Stoß-Impuls: alle Gegner im Umkreis fliegen radial weg und schlittern kurz hilflos
      for (const a of pulses) {
        if (a.fell !== null) continue;
        for (const c of al) {
          if (c === a || (teams.length < ids.length && c.team === a.team)) continue;
          const dx = c.x - a.x;
          const dz = c.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > ICE.shove.reach) continue;
          const nx = d > 0 ? dx / d : 1;
          const nz = d > 0 ? dz / d : 0;
          const f = Math.max(0, (d - ICE.r * 2) / (ICE.shove.reach - ICE.r * 2));
          // Anlauf: wer schnell auf den anderen zuschlittert, stößt viel stärker
          const runUp = Math.max(0, a.vx * nx + a.vz * nz - ICE.shove.runFrom);
          const k = ICE.shove.minKnock + (ICE.shove.knock - ICE.shove.minKnock) * (1 - f) + runUp * ICE.shove.run;
          const along = c.vx * nx + c.vz * nz;
          if (along < k) {
            c.vx += nx * (k - along);
            c.vz += nz * (k - along);
          }
          c.hit = ICE.stun + (ICE.runStun - ICE.stun) * Math.min(1, runUp / (ICE.maxSpeed - ICE.shove.runFrom));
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
      const sec = (ms: number) => Math.round(ms / 100) / 10;
      for (const b of bodies) if (b.fell !== null) out[b.id] = sec(b.fell);
      // Wer noch steht, bekommt die echte Spielzeit (endet die Runde früher, eben die kürzere Zeit),
      // aber immer etwas mehr als der zuletzt Heruntergefallene, damit die Reihenfolge stimmt.
      const lastFall = Math.max(0, ...Object.values(out));
      for (const b of bodies) if (b.fell === null) out[b.id] = Math.max(sec(end), Math.round((lastFall + 0.1) * 10) / 10);
      return out;
    },
  };
}
