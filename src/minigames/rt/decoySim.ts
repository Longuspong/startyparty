import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Falsche Ente (Einer gegen alle), Blick von oben auf einen Teich:
 * Einer schwimmt als Ente zwischen lauter echten Enten und futtert heimlich Krümel.
 * Die anderen tippen eine verdächtige Ente an und werfen ihren Kescher. Jeder hat nur wenige.
 * Genug Krümel gefuttert oder alle Kescher daneben: Die falsche Ente gewinnt. Sonst die anderen.
 */
export const DECOY = {
  /** Halbe Breite und Tiefe des Teichs */
  rx: 3.4,
  rz: 6,
  ducks: 14,
  crumbs: 7,
  goal: 6,
  /** Tempo der echten Enten und Höchsttempo der falschen */
  cruise: 0.95,
  fast: 1.5,
  turn: 2.6,
  eat: 0.5,
  /** So lange fliegt der Kescher, so lange bleibt eine echte Ente danach abgetaucht */
  net: 0.7,
  dive: 2.4,
  /** Zeit zum Staunen, bevor das Ergebnis kommt */
  reveal: 1.4,
  duration: 45000,
};

/** Kescher pro Fänger: zu dritt je zwei, zu zweit drei, allein fünf */
export const netsFor = (hunters: number) => (hunters >= 3 ? 2 : hunters === 2 ? 3 : 5);

/** Eingabe der Fänger: angetippte Ente und laufende Nummer des Wurfs */
export const hunterInput = (duck: number, seq: number): RtInput => ({ x: (duck + 1) / 20, y: (seq % 40) / 100, b: true });

/** Aufbau von w: Kopf, dann je Ente x, z, Blickwinkel, abgetaucht, dann je Krümel x, z (x > 50 = gerade keiner) */
export const DW = { eaten: 0, over: 1, caught: 2, head: 4, duck: 4 };

interface Duck {
  x: number;
  z: number;
  h: number;
  v: number;
  tx: number;
  tz: number;
  /** Krümel, zu dem sie will (-1 = nur so herumschwimmen) */
  crumb: number;
  pause: number;
  dive: number;
  scare: number;
}
interface Hunter {
  id: string;
  mark: number;
  seq: number;
  nets: number;
  /** Kescher fliegt gerade (Restzeit) auf diese Ente */
  fly: number;
  on: number;
  hit: boolean;
  susp: number[];
  think: number;
}

export function decoySim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const duckId = teams[0][0];
  const inside = (x: number, z: number, k = 0.92) => (x / (DECOY.rx * k)) ** 2 + (z / (DECOY.rz * k)) ** 2 <= 1;
  const spot = (k = 0.88): [number, number] => {
    for (;;) {
      const x = (rng.next() * 2 - 1) * DECOY.rx;
      const z = (rng.next() * 2 - 1) * DECOY.rz;
      if (inside(x, z, k)) return [x, z];
    }
  };
  const ducks: Duck[] = [];
  while (ducks.length < DECOY.ducks) {
    let [x, z] = spot(0.86);
    for (let k = 0; k < 40 && ducks.some((d) => Math.hypot(d.x - x, d.z - z) < 1.15); k++) [x, z] = spot(0.86);
    ducks.push({ x, z, h: rng.next() * 6.28, v: 0, tx: x, tz: z, crumb: -1, pause: rng.next(), dive: 0, scare: 0 });
  }
  const me = rng.int(0, DECOY.ducks - 1);
  const crumbs = Array.from({ length: DECOY.crumbs }, () => ({ x: 0, z: 0, wait: 0 }));
  const drop = (c: (typeof crumbs)[number]) => {
    for (let k = 0; k < 30; k++) {
      [c.x, c.z] = spot(0.84);
      if (!ducks.some((d) => Math.hypot(d.x - c.x, d.z - c.z) < 1.1) && !crumbs.some((o) => o !== c && o.wait <= 0 && Math.hypot(o.x - c.x, o.z - c.z) < 1.4)) break;
    }
  };
  crumbs.forEach(drop);
  const hs: Hunter[] = teams
    .slice(1)
    .flat()
    .map((id, i, l) => ({ id, mark: -1, seq: 0, nets: netsFor(l.length), fly: 0, on: -1, hit: false, susp: ducks.map(() => rng.next() * 0.6), think: 1 + i * 0.4 }));
  let t = 0;
  let eaten = 0;
  /** 0 = läuft, 1 = Ente gewinnt, 2 = Fänger gewinnen */
  let over = 0;
  let end = 0;
  const botDuck = { think: 0 };

  function aim(d: Duck, crumbChance: number) {
    d.crumb = -1;
    if (rng.chance(crumbChance)) {
      const free = crumbs.map((c, i) => [i, Math.hypot(c.x - d.x, c.z - d.z)] as const).filter(([i]) => crumbs[i].wait <= 0 && !ducks.some((o) => o !== d && o.crumb === i));
      free.sort((a, b) => a[1] - b[1]);
      if (free.length) {
        d.crumb = free[Math.min(free.length - 1, rng.int(0, 1))][0];
        d.tx = crumbs[d.crumb].x;
        d.tz = crumbs[d.crumb].z;
        return;
      }
    }
    // Dorthin, wo gerade Platz ist, sonst drängeln sich alle in der Mitte
    let far = -1;
    for (let k = 0; k < 4; k++) {
      const [x, z] = spot(0.9);
      const f = Math.min(...ducks.map((o) => (o === d ? 9 : Math.min(Math.hypot(o.x - x, o.z - z), Math.hypot(o.tx - x, o.tz - z))))) - Math.hypot(d.x - x, d.z - z) * 0.12;
      if (k && f <= far) continue;
      far = f;
      [d.tx, d.tz] = [x, z];
    }
  }

  /** Schwimmen: gleiche Trägheit für echte und falsche Enten, sonst fiele man sofort auf */
  function swim(d: Duck, dx: number, dz: number, speed: number, dt: number) {
    if (speed > 0.02) {
      let a = Math.atan2(dx, dz) - d.h;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      d.h += Math.max(-DECOY.turn * dt, Math.min(DECOY.turn * dt, a));
      // erst drehen, dann losschwimmen
      speed *= Math.max(0.25, Math.cos(a));
    }
    d.v += Math.max(-1.6 * dt, Math.min(1.4 * dt, speed - d.v));
    d.x += Math.sin(d.h) * d.v * dt;
    d.z += Math.cos(d.h) * d.v * dt;
    const r = Math.hypot(d.x / DECOY.rx, d.z / DECOY.rz) / 0.93;
    if (r > 1) {
      d.x /= r;
      d.z /= r;
    }
  }

  function wander(d: Duck, dt: number, crumbChance: number, speed: number) {
    d.pause -= dt;
    d.scare = Math.max(0, d.scare - dt);
    if (d.crumb >= 0 && crumbs[d.crumb].wait > 0) aim(d, crumbChance);
    const dx = d.tx - d.x;
    const dz = d.tz - d.z;
    if (Math.hypot(dx, dz) < 0.35) {
      if (rng.chance(d === ducks[me] ? 0.25 : 0.55)) d.pause = 0.4 + rng.next() * 1.6;
      aim(d, crumbChance);
    }
    swim(d, dx, dz, d.scare > 0 ? DECOY.fast : d.pause > 0 ? 0 : speed, dt);
  }

  function eat(i: number, mine: boolean) {
    const d = ducks[i];
    crumbs.forEach((c, k) => {
      if (c.wait > 0 || (!mine && d.crumb !== k) || Math.hypot(c.x - d.x, c.z - d.z) > DECOY.eat) return;
      c.wait = 1.2 + rng.next() * 1.6;
      if (mine) eaten++;
      // Wer hinschaut, merkt sich, welche Ente gefuttert hat
      for (const h of hs) if (rng.chance(bySkill(diffs[h.id] ?? 'medium', 0.5, 0.6, 0.72))) h.susp[i] += 0.7 + rng.next() * 0.6;
    });
  }

  function botHunter(h: Hunter, dt: number) {
    const D = diffs[h.id] ?? 'medium';
    // Auffällig schnelle Enten
    ducks.forEach((d, i) => {
      h.susp[i] *= 1 - 0.02 * dt;
      if (d.scare <= 0 && d.v > DECOY.cruise * 1.25) h.susp[i] += dt * bySkill(D, 0.35, 0.6, 0.9);
    });
    h.think -= dt;
    if (h.think > 0 || h.fly > 0 || h.nets <= 0) return;
    h.think = bySkill(D, 1.1, 0.8, 0.55) * (0.7 + rng.next() * 0.6);
    let best = -1;
    ducks.forEach((d, i) => d.dive <= 0 && !hs.some((o) => o !== h && o.fly > 0 && o.on === i) && (best < 0 || h.susp[i] > h.susp[best]) && (best = i));
    if (best < 0) return;
    if (h.susp[best] > 1.3) h.mark = best;
    const late = eaten >= DECOY.goal - 2 || t > duration * 0.7 ? 0.8 : 0;
    if (h.mark === best && t > 5000 && h.susp[best] > bySkill(D, 4.3, 4.45, 4.7) - late) h.seq = -1 - Math.abs(h.seq);
  }

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      if (over) {
        end -= dt;
        ducks.forEach((d, i) => i !== me && wander(d, dt, 0, DECOY.cruise * 0.6));
        return;
      }
      for (const c of crumbs)
        if (c.wait > 0) {
          c.wait -= dt;
          if (c.wait <= 0) drop(c);
        }
      ducks.forEach((d, i) => {
        if (d.dive > 0) {
          d.dive -= dt;
          if (d.dive <= 0) [d.x, d.z] = spot(0.8);
          return;
        }
        if (i !== me) wander(d, dt, 0.2, DECOY.cruise);
        else if (bots.has(duckId)) {
          const D = diffs[duckId] ?? 'medium';
          botDuck.think -= dt;
          // Wird sie gerade verdächtigt, stellt sie sich harmlos
          if (botDuck.think <= 0) {
            botDuck.think = 0.8;
            if (hs.some((h) => h.mark === me) && rng.chance(bySkill(D, 0.2, 0.4, 0.4))) aim(d, 0);
          }
          wander(d, dt, 0.92, DECOY.cruise * bySkill(D, 1.14, 1.2, 1.24));
        } else {
          const inp = inputs[duckId];
          const l = inp ? Math.hypot(inp.x, inp.y) : 0;
          swim(d, inp?.x ?? 0, -(inp?.y ?? 0), l > 0.12 ? l * DECOY.fast : 0, dt);
        }
        eat(i, i === me);
      });
      // Enten schieben sich sanft auseinander
      for (let i = 0; i < ducks.length; i++)
        for (let k = i + 1; k < ducks.length; k++) {
          const a = ducks[i];
          const b = ducks[k];
          if (a.dive > 0 || b.dive > 0) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const l = Math.hypot(dx, dz) || 0.01;
          if (l > 0.85) continue;
          const p = ((0.85 - l) / l) * 0.5 * Math.min(1, dt * 6);
          a.x -= dx * p;
          a.z -= dz * p;
          b.x += dx * p;
          b.z += dz * p;
        }
      for (const h of hs) {
        let shoot = false;
        if (bots.has(h.id)) {
          botHunter(h, dt);
          if (h.seq < 0) {
            shoot = true;
            h.seq = -h.seq;
          }
        } else {
          const inp = inputs[h.id];
          if (inp?.b) {
            const i = Math.round(inp.x * 20) - 1;
            const seq = Math.round(inp.y * 100);
            if (i >= 0 && i < ducks.length) h.mark = i;
            if (seq !== h.seq % 40) {
              h.seq = seq;
              shoot = true;
            }
          }
        }
        if (h.mark >= 0 && ducks[h.mark].dive > 0) h.mark = -1;
        if (shoot && h.mark >= 0 && h.nets > 0 && h.fly <= 0) {
          h.nets--;
          h.on = h.mark;
          h.fly = DECOY.net;
        }
        if (h.fly > 0) {
          h.fly -= dt;
          if (h.fly > 0) continue;
          const d = ducks[h.on];
          if (h.on === me) {
            h.hit = true;
            over = 2;
          } else if (d.dive <= 0) {
            // Quak! Eine echte Ente: taucht ab, die Nachbarn erschrecken
            d.dive = DECOY.dive;
            d.crumb = -1;
            for (const o of ducks) if (o !== d && Math.hypot(o.x - d.x, o.z - d.z) < 1.7) o.scare = 0.7;
            for (const o of hs) o.susp[h.on] = 0;
          }
          h.mark = -1;
          h.think = 1.5;
        }
      }
      if (!over && eaten >= DECOY.goal) over = 1;
      if (!over && hs.every((h) => h.nets <= 0 && h.fly <= 0)) over = 1;
      if (!over && t >= duration) over = 2;
      if (over) end = DECOY.reveal;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      const d = ducks[me];
      p[duckId] = [r2(d.x), r2(d.z), me, 0, eaten];
      for (const h of hs) p[h.id] = [h.mark, h.nets, h.on, h.fly > 0 ? 1 : 0, r2(h.fly > 0 ? 1 - h.fly / DECOY.net : 0)];
      return {
        t: Math.round(t),
        p,
        w: [eaten, over, hs.some((h) => h.hit) ? 1 : 0, 0, ...ducks.flatMap((k) => [r2(k.x), r2(k.z), r2(k.h), k.dive > 0 ? 1 : 0]), ...crumbs.flatMap((c) => (c.wait > 0 ? [99, 0] : [r2(c.x), r2(c.z)]))],
      };
    },
    done: () => over > 0 && end <= 0,
    /** Ente gewinnt 2000 + Krümel, verliert 1000 + Krümel; Fänger gewinnen 3000 (wer sie erwischt hat, 3001), sonst 0 */
    scores() {
      const out: Record<string, number> = { [duckId]: (over === 1 ? 2000 : 1000) + eaten };
      for (const h of hs) out[h.id] = over === 1 ? 0 : 3000 + (h.hit ? 1 : 0);
      return out;
    },
  };
}
