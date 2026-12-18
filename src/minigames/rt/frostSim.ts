import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { BOT_SKILL, clampLen, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Frostjagd (Einer gegen alle): Der Frostgeist friert die anderen per Berührung ein.
 * Die anderen tauen eingefrorene Freunde wieder auf, indem sie kurz bei ihnen stehen.
 * Sind alle gleichzeitig eingefroren, gewinnt der Frostgeist. Sonst gewinnen die anderen.
 */

export const FROST = {
  arena: 7.5,
  r: 0.42,
  runner: 4.5,
  hunter: 4.5,
  tag: 0.82,
  thawDist: 1.25,
  thawTime: 0.8,
  immune: 1.6,
  hunterWait: 2,
  hDash: { mul: 1.6, dur: 0.6, cd: 5.5 },
  rDash: { mul: 1.6, dur: 0.5, cd: 2.6 },
};

interface Body {
  id: string;
  hunter: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  cd: number;
  dashT: number;
  frozen: boolean;
  thaw: number;
  immune: number;
  wasB: boolean;
  think: number;
  want: [number, number];
  wantDash: boolean;
}

export interface Tree {
  x: number;
  z: number;
  r: number;
}

/** Bäume als Hindernisse; liegen bei allen gleich, weil der Seed gleich ist */
export function frostTrees(rng: Rng): Tree[] {
  const out: Tree[] = [];
  for (let tries = 0; out.length < 6 && tries < 200; tries++) {
    const a = rng.next() * Math.PI * 2;
    const d = 2.2 + rng.next() * 3.6;
    const x = Math.sin(a) * d;
    const z = Math.cos(a) * d;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 2.4)) continue;
    out.push({ x: r2(x), z: r2(z), r: 0.55 });
  }
  return out;
}

export function frostSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const hunters = teams[0];
  const runners = teams.slice(1).flat();
  const trees = frostTrees(rng);
  const mk = (id: string, hunter: boolean, x: number, z: number): Body => ({
    id,
    hunter,
    x,
    z,
    vx: 0,
    vz: 0,
    face: Math.atan2(-x, -z),
    cd: 0,
    dashT: 0,
    frozen: false,
    thaw: 0,
    immune: 0,
    wasB: false,
    think: 0,
    want: [0, 0],
    wantDash: false,
  });
  const bodies: Body[] = [
    ...hunters.map((id, i) => mk(id, true, (i - (hunters.length - 1) / 2) * 1.2, 0)),
    ...runners.map((id, i) => {
      const a = (i / runners.length) * Math.PI * 2 + 0.4;
      return mk(id, false, Math.sin(a) * 5.6, Math.cos(a) * 5.6);
    }),
  ];
  const rs = bodies.filter((b) => !b.hunter);
  const hs = bodies.filter((b) => b.hunter);
  let t = 0;
  let allFrozen = false;

  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

  /** Weicht Bäumen aus, die im Weg stehen */
  function avoid(b: Body, wx: number, wz: number): [number, number] {
    for (const tr of trees) {
      const dx = tr.x - b.x;
      const dz = tr.z - b.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.2) continue;
      const ahead = (dx * wx + dz * wz) / (d || 1);
      if (ahead < 0.3) continue;
      // seitlich vorbei, auf der vom Baum abgewandten Seite
      const cross = wz * dx - wx * dz;
      const sd = cross > 0 ? -1 : 1;
      const k = (2.2 - d) * 1.2;
      const px = wz * sd;
      const pz = -wx * sd;
      wx += px * k;
      wz += pz * k;
    }
    return clampLen(wx, wz);
  }

  function botThink(b: Body, dt: number) {
    const sk = BOT_SKILL[diffs[b.id] ?? 'medium'];
    b.think -= dt;
    if (b.think > 0) return;
    b.think = sk.react * (0.6 + rng.next() * 0.8);
    let wx = 0;
    let wz = 0;
    let dash = false;
    if (b.hunter) {
      const prey = rs.filter((r) => !r.frozen && r.immune <= 0);
      const pool = prey.length ? prey : rs.filter((r) => !r.frozen);
      if (pool.length) {
        const tg = pool.reduce((m, o) => (dist(o, b) < dist(m, b) ? o : m));
        const px = tg.x + tg.vx * 0.35 - b.x;
        const pz = tg.z + tg.vz * 0.35 - b.z;
        const d = Math.hypot(px, pz) || 1;
        wx = px / d;
        wz = pz / d;
        dash = d < 3.2 && rng.chance(1 - sk.noise);
      }
    } else {
      // Weg vom Frostgeist
      for (const h of hs) {
        const dx = b.x - h.x;
        const dz = b.z - h.z;
        const d = Math.max(0.3, Math.hypot(dx, dz));
        const k = 6 / (d * d);
        wx += (dx / d) * k;
        wz += (dz / d) * k;
        // seitlich wegdrehen statt geradeaus in die Wand zu laufen
        const side = b.x * dz - b.z * dx > 0 ? 1 : -1;
        wx += (-dz / d) * side * k * 0.6;
        wz += (dx / d) * side * k * 0.6;
        if (d < 1.9) dash = rng.chance(1 - sk.noise);
      }
      // Eingefrorene Freunde retten, wenn der Frostgeist weit genug weg ist
      const friend = rs.filter((r) => r.frozen && r !== b).sort((a, c) => dist(a, b) - dist(c, b))[0];
      if (friend) {
        const hd = Math.min(...hs.map((h) => dist(h, friend)));
        if (hd > 3) {
          const dx = friend.x - b.x;
          const dz = friend.z - b.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 0.6) {
            wx += (dx / d) * 2.2;
            wz += (dz / d) * 2.2;
          }
        }
      }
      // Nicht in die Ecke drängen lassen
      const dc = Math.hypot(b.x, b.z);
      if (dc > FROST.arena - 2) {
        wx -= (b.x / dc) * (dc - (FROST.arena - 2)) * 1.5;
        wz -= (b.z / dc) * (dc - (FROST.arena - 2)) * 1.5;
        // seitlich ausweichen statt in der Wand zu kleben
        wx += (-b.z / dc) * 0.6;
        wz += (b.x / dc) * 0.6;
      }
    }
    [wx, wz] = clampLen(wx, wz);
    if (Math.hypot(wx, wz) > 0.05) {
      const l = Math.hypot(wx, wz);
      [wx, wz] = avoid(b, wx / l, wz / l);
    }
    const ang = (rng.next() - 0.5) * sk.noise * 1.6;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    b.want = [(wx * c - wz * s) * sk.speed, (wx * s + wz * c) * sk.speed];
    b.wantDash = dash;
  }

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      const sec = t / 1000;
      for (const b of bodies) {
        b.cd = Math.max(0, b.cd - dt);
        b.dashT = Math.max(0, b.dashT - dt);
        b.immune = Math.max(0, b.immune - dt);
        if (b.frozen) {
          b.vx = b.vz = 0;
          continue;
        }
        if (b.hunter && sec < FROST.hunterWait) continue;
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
        const dcfg = b.hunter ? FROST.hDash : FROST.rDash;
        if (press && b.cd <= 0) {
          b.cd = dcfg.cd;
          b.dashT = dcfg.dur;
        }
        if (Math.hypot(ix, iz) > 0.15) b.face = Math.atan2(ix, iz);
        const max = (b.hunter ? FROST.hunter : FROST.runner) * (b.dashT > 0 ? dcfg.mul : 1);
        const k = 1 - Math.exp(-10 * dt);
        b.vx += (ix * max - b.vx) * k;
        b.vz += (iz * max - b.vz) * k;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        // Bäume und Rand
        for (const tr of trees) {
          const d = dist(b, tr);
          const min = tr.r + FROST.r;
          if (d < min && d > 0) {
            b.x = tr.x + ((b.x - tr.x) / d) * min;
            b.z = tr.z + ((b.z - tr.z) / d) * min;
          }
        }
        const dc = Math.hypot(b.x, b.z);
        if (dc > FROST.arena - FROST.r) {
          b.x *= (FROST.arena - FROST.r) / dc;
          b.z *= (FROST.arena - FROST.r) / dc;
        }
      }
      // Teamkollision: Mitspieler (auch eingefrorene Eisblöcke) sind im Weg, man kann sich gegenseitig blockieren
      for (let i = 0; i < bodies.length; i++)
        for (let j = i + 1; j < bodies.length; j++) {
          const p = bodies[i];
          const q = bodies[j];
          if (p.hunter !== q.hunter) continue;
          const dx = q.x - p.x;
          const dz = q.z - p.z;
          const d = Math.hypot(dx, dz);
          const min = FROST.r * 2;
          if (d >= min || d === 0) continue;
          const over = min - d;
          // Eingefrorene stehen fest wie ein Block
          const wp = p.frozen ? 0 : q.frozen ? 1 : 0.5;
          const wq = 1 - wp;
          if (p.frozen && q.frozen) continue;
          p.x -= (dx / d) * over * wp;
          p.z -= (dz / d) * over * wp;
          q.x += (dx / d) * over * wq;
          q.z += (dz / d) * over * wq;
        }
      // Einfrieren
      for (const h of hs)
        for (const r of rs)
          if (!r.frozen && r.immune <= 0 && dist(h, r) < FROST.tag) {
            r.frozen = true;
            r.thaw = 0;
            r.dashT = 0;
          }
      // Auftauen
      for (const r of rs) {
        if (!r.frozen) continue;
        const helper = rs.some((o) => o !== r && !o.frozen && dist(o, r) < FROST.thawDist);
        r.thaw = helper ? r.thaw + dt / FROST.thawTime : Math.max(0, r.thaw - dt * 0.4);
        if (r.thaw >= 1) {
          r.frozen = false;
          r.thaw = 0;
          r.immune = FROST.immune;
        }
      }
      if (rs.length && rs.every((r) => r.frozen)) allFrozen = true;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const b of bodies) {
        const st = b.frozen ? 2 : b.immune > 0 ? 3 : b.dashT > 0 ? 1 : 0;
        const dcfg = b.hunter ? FROST.hDash : FROST.rDash;
        p[b.id] = [r2(b.x), r2(b.z), r2(b.face), st, r2(b.frozen ? b.thaw : 1 - b.cd / dcfg.cd)];
      }
      return { t: Math.round(t), p, w: [rs.filter((r) => r.frozen).length, rs.length] };
    },
    done() {
      return allFrozen || t >= duration;
    },
    /**
     * Frostgeist: 3 = alle eingefroren, sonst 0.
     * Die anderen: 2 = am Ende frei, 1 = am Ende eingefroren (Team hat trotzdem gewonnen), 0 = verloren.
     */
    scores() {
      const out: Record<string, number> = {};
      for (const h of hs) out[h.id] = allFrozen ? 3 : 0;
      for (const r of rs) out[r.id] = allFrozen ? 0 : r.frozen ? 1 : 2;
      return out;
    },
  };
}
