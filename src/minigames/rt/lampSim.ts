import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { clampLen, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Licht an! (2 gegen 2): Stromausfall im Keller. In jedem Team hält einer die Lampe, der andere läuft.
 * Sterne sieht man nur im Licht. Beide Teams suchen im selben Keller, das Licht der anderen hilft also auch.
 * Wer am Ende die meisten Sterne hat, gewinnt.
 */
export const LAMP = {
  /** Halbe Breite und Tiefe des Kellers */
  w: 3.1,
  d: 5.6,
  light: 1.75,
  lightSpeed: 8,
  speed: 3.1,
  body: 0.36,
  grab: 0.62,
  stars: 5,
  duration: 40000,
};

/** Kisten (x, z) für die eine Hälfte des Kellers. Die andere ist gespiegelt, damit es für beide Teams gleich ist. */
const HALF: [number, number][][] = [
  [[-2.55, -3.9], [-1.55, -3.9], [2.3, -4.4], [0.7, -2.6], [2.55, -1.1], [-1.4, -1.1]],
  [[-0.5, -4.1], [0.5, -4.1], [-2.5, -2.4], [1.9, -2.3], [0.2, -1.0], [-2.6, -0.2]],
  [[2.5, -3.6], [1.5, -3.6], [-2.2, -4.3], [-0.6, -2.1], [-1.6, -2.1], [1.6, -0.6]],
];
export const LAMP_BOXES = HALF.map((h) => h.flatMap(([x, z]) => [[x, z], [-x, -z]] as [number, number][]));
export const BOX = 0.5;

/** Kisten und Rollen (wer hält die Lampe?), auf allen Geräten gleich */
export function lampSetup(teams: string[][], rng: Rng) {
  const boxes = rng.pick(LAMP_BOXES);
  // Ein Mitspieler hält die Lampe, der andere läuft (allein im Team: beides, das Licht folgt)
  const roles = teams.map((t) => {
    const k = t.length > 1 ? rng.int(0, 1) : 0;
    return { lamp: t[k], run: t[t.length > 1 ? 1 - k : 0] };
  });
  return { boxes, roles };
}

/** Lampe: Ziel auf dem Kellerboden. Klein gerechnet, weil die Eingabe höchstens die Länge 1 haben darf */
export const lampInput = (x: number, z: number): RtInput => ({ x: Math.max(-1, Math.min(1, x / LAMP.w)) * 0.7, y: Math.max(-1, Math.min(1, z / LAMP.d)) * 0.7, b: true });

const CELL = 0.4;

export function lampSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const { boxes, roles } = lampSetup(teams, rng);
  const free = (x: number, z: number, r: number) => Math.abs(x) <= LAMP.w - r && Math.abs(z) <= LAMP.d - r && !boxes.some(([a, b]) => Math.hypot(Math.max(0, Math.abs(x - a) - BOX), Math.max(0, Math.abs(z - b) - BOX)) < r);
  // Wegekarte für die Bots
  const NX = Math.floor((LAMP.w * 2) / CELL) + 1;
  const NZ = Math.floor((LAMP.d * 2) / CELL) + 1;
  const cx = (i: number) => -LAMP.w + (i % NX) * CELL;
  const cz = (i: number) => -LAMP.d + Math.floor(i / NX) * CELL;
  const open = Array.from({ length: NX * NZ }, (_, i) => free(cx(i), cz(i), LAMP.body * 0.95));
  const cellOf = (x: number, z: number) => {
    // Fast immer passt gleich das Feld, auf dem man steht. Nur dicht an einer Kiste wird gesucht.
    const col = Math.max(0, Math.min(NX - 1, Math.round((x + LAMP.w) / CELL)));
    const row = Math.max(0, Math.min(NZ - 1, Math.round((z + LAMP.d) / CELL)));
    if (open[row * NX + col]) return row * NX + col;
    let best = 0;
    let bd = 1e9;
    for (let i = 0; i < open.length; i++) {
      if (!open[i]) continue;
      const d = (cx(i) - x) ** 2 + (cz(i) - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };
  /** Entfernung aller Felder zu einem Ziel (Breitensuche) */
  const field = (x: number, z: number) => {
    const dist = new Array<number>(open.length).fill(1e9);
    const s = cellOf(x, z);
    dist[s] = 0;
    const q = [s];
    for (let k = 0; k < q.length; k++) {
      const c = q[k];
      const col = c % NX;
      for (const n of [col > 0 ? c - 1 : -1, col < NX - 1 ? c + 1 : -1, c - NX, c + NX])
        if (n >= 0 && n < open.length && open[n] && dist[n] > dist[c] + 1) {
          dist[n] = dist[c] + 1;
          q.push(n);
        }
    }
    return dist;
  };

  const stars: { x: number; z: number; id: number; field: number[] }[] = [];
  let nextId = 1;
  const start: [number, number][] = [
    [-0.6, LAMP.d - 0.5],
    [0.6, -LAMP.d + 0.5],
  ];
  const T = roles.map((r, i) => ({ ...r, x: start[i % 2][0], z: start[i % 2][1], h: i ? 0 : Math.PI, v: 0, lx: start[i % 2][0], lz: start[i % 2][1], tx: 0, tz: 0, stars: 0, seen: new Map<number, number>(), goal: -1, think: 0, scan: rng.next() * 6, wx: 0, wz: 0, got: 0 }));
  for (const k of T) if (!free(k.x, k.z, LAMP.body)) [k.x, k.z] = [cx(cellOf(k.x, k.z)), cz(cellOf(k.x, k.z))];
  const add = () => {
    let best: [number, number, number] = [0, 0, -1];
    for (let k = 0; k < 24; k++) {
      const x = (rng.next() * 2 - 1) * (LAMP.w - 0.5);
      const z = (rng.next() * 2 - 1) * (LAMP.d - 0.5);
      if (!free(x, z, 0.45) || ways[cellOf(x, z)] > 1e8) continue;
      // Weit weg von beiden Läufern, Lichtern und anderen Sternen, damit gesucht werden muss
      const d = Math.min(...T.map((o) => Math.hypot(o.x - x, o.z - z)), ...T.map((o) => Math.hypot(o.lx - x, o.lz - z)), ...stars.map((o) => Math.hypot(o.x - x, o.z - z) * 1.3));
      if (d > best[2]) best = [x, z, d];
    }
    stars.push({ x: best[0], z: best[1], id: nextId++, field: field(best[0], best[1]) });
  };
  /** Was man vom Start aus erreicht: Nur dort liegen Sterne */
  const ways = field(T[0].x, T[0].z);
  for (let k = 0; k < LAMP.stars; k++) add();
  let t = 0;

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      for (const k of T) {
        k.got = Math.max(0, k.got - dt);
        // Was jemand im Licht gesehen hat, merkt er sich eine Weile (auch im Licht der anderen)
        for (const s of stars) if (T.some((o) => Math.hypot(o.lx - s.x, o.lz - s.z) < LAMP.light * 0.92)) k.seen.set(s.id, t);
        const D = diffs[k.run] ?? 'medium';
        const known = stars.filter((s) => t - (k.seen.get(s.id) ?? -1e9) < bySkill(D, 2500, 5000, 9000));
        const c = cellOf(k.x, k.z);
        known.sort((a, b) => a.field[c] - b.field[c]);
        // Lampe
        if (bots.has(k.lamp) || k.lamp === k.run) {
          const L = diffs[k.lamp] ?? 'medium';
          k.think -= dt;
          if (k.think <= 0) {
            k.think = bySkill(L, 0.5, 0.35, 0.22) * (0.7 + rng.next() * 0.6);
            const s = known[0];
            if (s) {
              // Zum Stern leuchten, solange der Läufer noch weit weg ist auch ein Stück Weg
              k.tx = s.x * 0.8 + k.x * 0.2 + rng.gauss(0, bySkill(L, 0.4, 0.25, 0.1));
              k.tz = s.z * 0.8 + k.z * 0.2 + rng.gauss(0, bySkill(L, 0.4, 0.25, 0.1));
            } else {
              // Suchen: in Schlangenlinien durch den Keller
              k.scan += bySkill(L, 0.3, 0.42, 0.55);
              k.tz = LAMP.d * 0.85 * Math.sin(k.scan * 0.61);
              k.tx = LAMP.w * 0.7 * Math.sin(k.scan * 1.7 + 1);
            }
          }
        } else {
          const inp = inputs[k.lamp];
          if (inp?.b) {
            k.tx = (inp.x / 0.7) * LAMP.w;
            k.tz = (inp.y / 0.7) * LAMP.d;
          } else {
            k.tx = k.lx;
            k.tz = k.lz;
          }
        }
        const [ax, az] = clampLen(k.tx - k.lx, k.tz - k.lz, LAMP.lightSpeed * dt);
        k.lx += ax;
        k.lz += az;
        // Läufer
        let dx = 0;
        let dz = 0;
        if (bots.has(k.run)) {
          const s = known[0];
          if (s) {
            if (Math.hypot(s.x - k.x, s.z - k.z) < 0.7) [dx, dz] = [s.x - k.x, s.z - k.z];
            else {
              // Bergab auf der Wegekarte, ein paar Felder voraus
              let n = c;
              for (let i = 0; i < 2; i++) {
                const col = n % NX;
                for (const o of [col > 0 ? n - 1 : -1, col < NX - 1 ? n + 1 : -1, n - NX, n + NX]) if (o >= 0 && o < open.length && s.field[o] < s.field[n]) n = o;
              }
              [dx, dz] = [cx(n) - k.x, cz(n) - k.z];
            }
          } else if (Math.hypot(k.lx - k.x, k.lz - k.z) > 1.2) {
            if (rng.chance(dt * 3) || k.goal < 0) [k.wx, k.wz] = [k.lx + rng.gauss(0, 0.5), k.lz + rng.gauss(0, 0.5)];
            k.goal = 0;
            [dx, dz] = [k.wx - k.x, k.wz - k.z];
          }
          const l = Math.hypot(dx, dz) || 1;
          const f = bySkill(D, 0.74, 0.88, 1);
          [dx, dz] = [(dx / l) * f, (dz / l) * f];
        } else if (k.lamp !== k.run || !bots.has(k.run)) {
          const inp = inputs[k.run];
          [dx, dz] = clampLen(inp?.x ?? 0, -(inp?.y ?? 0));
        }
        const v = Math.hypot(dx, dz);
        k.v = v;
        if (v > 0.1) k.h = Math.atan2(dx, dz);
        k.x += dx * LAMP.speed * dt;
        k.z += dz * LAMP.speed * dt;
        // Kisten und Wände: herausschieben
        for (const [a, b] of boxes) {
          const qx = Math.max(a - BOX, Math.min(a + BOX, k.x));
          const qz = Math.max(b - BOX, Math.min(b + BOX, k.z));
          const l = Math.hypot(k.x - qx, k.z - qz);
          if (l >= LAMP.body) continue;
          if (l < 1e-4) k.x += k.x > a ? 0.1 : -0.1;
          else {
            k.x = qx + ((k.x - qx) / l) * LAMP.body;
            k.z = qz + ((k.z - qz) / l) * LAMP.body;
          }
        }
        k.x = Math.max(-LAMP.w + LAMP.body, Math.min(LAMP.w - LAMP.body, k.x));
        k.z = Math.max(-LAMP.d + LAMP.body, Math.min(LAMP.d - LAMP.body, k.z));
        const i = stars.findIndex((s) => Math.hypot(s.x - k.x, s.z - k.z) < LAMP.grab);
        if (i >= 0 && t < duration) {
          stars.splice(i, 1);
          k.stars++;
          k.got = 0.3;
          add();
        }
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      T.forEach((k) => {
        p[k.lamp] = [r2(k.lx), r2(k.lz), 0, 0, k.stars];
        p[k.run] = [r2(k.x), r2(k.z), r2(k.h), k.got > 0 ? 2 : k.v > 0.1 ? 1 : 0, k.stars];
      });
      return { t: Math.round(t), p, w: [...T.flatMap((k) => [r2(k.lx), r2(k.lz), k.stars]), ...stars.flatMap((s) => [s.id, r2(s.x), r2(s.z)])] };
    },
    done: () => t >= duration,
    scores() {
      const out: Record<string, number> = {};
      T.forEach((k, i) => teams[i].forEach((id) => (out[id] = k.stars)));
      return out;
    },
  };
}
