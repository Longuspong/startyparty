import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Eisstock: Alle schießen nacheinander vom selben Punkt auf eine Zielscheibe.
 * Fremde Steine darf man wegkicken, gezählt wird erst, wenn alle Steine liegen.
 * Reihenfolge hin und zurück (1-2-3-4, 4-3-2-1), damit niemand immer als Letzter schießt.
 *
 * Koordinaten: x nach rechts, z nach unten (geschossen wird von unten nach oben, also Richtung -z).
 */
export const CURL = {
  /** halbe Breite und halbe Länge der Bahn; an den Seiten Bande, hinten fällt man ins Wasser */
  W: 2.4,
  L: 5,
  r: 0.34,
  startZ: 4.2,
  /** Wer diese Linie nicht überquert, dessen Stein kommt weg (sonst liegt er im Weg) */
  hogZ: 2.2,
  /** Mitte der Zielscheibe */
  targetZ: -2.3,
  /** Ringe von innen nach außen: Radius (zur Steinmitte) und Punkte */
  rings: [
    [0.5, 5],
    [1.05, 3],
    [1.6, 2],
    [2.15, 1],
  ] as const,
  /** Bremsen auf dem Eis */
  dec: 2.2,
  vMax: 6.9,
  /** größte Abweichung von geradeaus */
  maxAng: 1.1,
  minPow: 0.12,
  /** Bedenkzeit pro Schuss (s) */
  aim: 15,
  pause: 0.7,
  end: 2.2,
  duration: 180000,
};

/** Steine pro Person: im Duell drei, sonst zwei */
export const curlStones = (n: number) => (n <= 2 ? 3 : 2);

export const curlPoints = (x: number, z: number) => {
  const d = Math.hypot(x, z - CURL.targetZ);
  return CURL.rings.find(([r]) => d <= r)?.[1] ?? 0;
};

/** Ergebnis: ganze Punkte, dahinter als Nachkommastellen der beste Abstand zur Mitte (entscheidet bei Gleichstand) */
export function curlScore(points: number, dist: number | null) {
  return dist === null ? points : Math.round((points + (999 - Math.min(998, Math.round(dist * 100))) / 1000) * 1000) / 1000;
}
export function curlFmt(v: number) {
  const pts = Math.floor(v + 1e-6);
  const rest = Math.round((v - pts) * 1000);
  const p = `${pts} ${pts === 1 ? 'Punkt' : 'Punkte'}`;
  return rest > 0 ? `${p} · bester Stein ${((999 - rest) / 100).toFixed(2).replace('.', ',')} m neben der Mitte` : p;
}

/** Zustand eines Steins: noch nicht dran, auf dem Eis, weg */
export const ST = { wait: 0, ice: 1, gone: 2 } as const;

export interface Stone {
  owner: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  st: number;
}

const moving = (s: Stone) => s.st === ST.ice && (s.vx !== 0 || s.vz !== 0);

/** Ein Physik-Schritt für alle Steine; gibt zurück, wie viele Zusammenstöße es gab */
export function stepStones(stones: Stone[], dt: number, sub = 6): number {
  const h = dt / sub;
  let hits = 0;
  for (let k = 0; k < sub; k++) {
    for (const s of stones) {
      if (!moving(s)) continue;
      const v = Math.hypot(s.vx, s.vz);
      const nv = v - CURL.dec * h;
      if (nv <= 0) {
        s.vx = s.vz = 0;
        continue;
      }
      s.vx *= nv / v;
      s.vz *= nv / v;
      s.x += s.vx * h;
      s.z += s.vz * h;
      const lim = CURL.W - CURL.r;
      if (Math.abs(s.x) > lim) {
        s.x = Math.sign(s.x) * lim;
        s.vx *= -0.75;
      }
      // unten Bande, oben offen: Wer zu weit schießt, plumpst ins Wasser
      if (s.z > CURL.L - CURL.r) {
        s.z = CURL.L - CURL.r;
        s.vz *= -0.5;
      }
      if (s.z < -CURL.L) {
        s.st = ST.gone;
        s.vx = s.vz = 0;
      }
    }
    for (let i = 0; i < stones.length; i++)
      for (let j = i + 1; j < stones.length; j++) {
        const a = stones[i];
        const b = stones[j];
        if (a.st !== ST.ice || b.st !== ST.ice || (!moving(a) && !moving(b))) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= CURL.r * 2 || d === 0) continue;
        const nx = dx / d;
        const nz = dz / d;
        const over = (CURL.r * 2 - d) / 2;
        a.x -= nx * over;
        a.z -= nz * over;
        b.x += nx * over;
        b.z += nz * over;
        const vr = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (vr >= 0) continue;
        const p = (-(1 + 0.92) * vr) / 2;
        a.vx -= p * nx;
        a.vz -= p * nz;
        b.vx += p * nx;
        b.vz += p * nz;
        if (vr < -0.25) hits++;
      }
  }
  return hits;
}

/** Schuss als Steuerung: Richtung und Stärke in einem Vektor (y = nach vorne), b = losgelassen */
export const curlInput = (ang: number, pow: number, shoot: boolean): RtInput => ({ x: Math.sin(ang) * pow, y: Math.cos(ang) * pow, b: shoot });

const angOf = (x: number, y: number) => Math.max(-CURL.maxAng, Math.min(CURL.maxAng, Math.atan2(x, y)));

const launch = (s: Stone, ang: number, pow: number) => {
  s.st = ST.ice;
  s.x = 0;
  s.z = CURL.startZ;
  s.vx = Math.sin(ang) * pow * CURL.vMax;
  s.vz = -Math.cos(ang) * pow * CURL.vMax;
};

/** Bots probieren im Kopf ein paar Schüsse durch und zittern dann je nach Stufe */
const BOT: Record<Difficulty, { tries: number; ang: number; pow: number }> = {
  easy: { tries: 5, ang: 0.085, pow: 0.075 },
  medium: { tries: 14, ang: 0.045, pow: 0.042 },
  hard: { tries: 30, ang: 0.02, pow: 0.02 },
};

export function curlingSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const teamOf = ids.map((id) => teams.findIndex((t) => t.includes(id)));
  const first = rng.shuffle(ids.map((_, i) => i));
  const order: number[] = [];
  for (let k = 0; k < curlStones(ids.length); k++) order.push(...(k % 2 ? [...first].reverse() : first));
  const stones: Stone[] = order.map((owner) => ({ owner, x: 0, z: CURL.startZ, vx: 0, vz: 0, st: ST.wait }));

  let t = 0;
  let turn = 0;
  /** 0 = zielen, 1 = Steine rutschen, 2 = kurze Pause, 3 = Schluss, alle Steine liegen */
  let phase = 0;
  let pt = 0;
  let hits = 0;
  let aim: [number, number] = [0, 0];
  /** Erst wenn in diesem Zug einmal „nicht losgelassen“ ankam, zählt das Loslassen (sonst schießt der alte Schuss nochmal) */
  let armed = false;
  let plan: { left: number; best: number; ang: number; pow: number; wob: [number, number] } | null = null;

  const points = (o: number, list = stones) => list.reduce((a, s) => a + (s.owner === o && s.st === ST.ice ? curlPoints(s.x, s.z) : 0), 0);
  const nearest = (o: number, list = stones) => {
    const d = list.filter((s) => s.owner === o && s.st === ST.ice).map((s) => Math.hypot(s.x, s.z - CURL.targetZ));
    return d.length ? Math.min(...d) : null;
  };
  const clearShort = (list: Stone[]) => {
    for (const s of list) if (s.st === ST.ice && s.z > CURL.hogZ) s.st = ST.gone;
  };

  /** Wie gut wäre dieser Schuss für den Spieler? */
  const judge = (me: number, ang: number, pow: number) => {
    const c = stones.map((s) => ({ ...s }));
    launch(c[turn], ang, pow);
    for (let k = 0; k < 150 && c.some(moving); k++) stepStones(c, 1 / 30, 3);
    clearShort(c);
    let mine = 0;
    let foe = 0;
    ids.forEach((_, o) => {
      const p = points(o, c) + 0.3 / (1 + (nearest(o, c) ?? 9));
      if (teamOf[o] === teamOf[me]) mine += p;
      else foe = Math.max(foe, p);
    });
    return mine - foe * 0.7;
  };

  const straight = Math.sqrt(2 * CURL.dec * (CURL.startZ - CURL.targetZ)) / CURL.vMax;
  const botStep = (o: number) => {
    const b = BOT[diffs[ids[o]] ?? 'medium'];
    if (!plan) plan = { left: b.tries, best: -Infinity, ang: 0, pow: straight, wob: [rng.gauss(0, b.ang), rng.gauss(0, b.pow)] };
    // pro Schritt nur ein Versuch, damit auch schwache Host-Handys nicht ruckeln
    if (plan.left > 0) {
      const foes = stones.filter((s) => s.st === ST.ice && teamOf[s.owner] !== teamOf[o] && curlPoints(s.x, s.z) > 0);
      let ang: number;
      let pow: number;
      if (plan.left === b.tries) [ang, pow] = [0, straight];
      else if (foes.length && rng.chance(0.5)) {
        const f = rng.pick(foes);
        ang = Math.atan2(f.x, CURL.startZ - f.z) + rng.gauss(0, 0.03);
        pow = Math.min(1, straight * (1 + rng.next() * 0.5));
      } else {
        const a = rng.next() * Math.PI * 2;
        const r = Math.sqrt(rng.next()) * 1.2;
        const x = Math.cos(a) * r;
        const z = CURL.startZ - CURL.targetZ + Math.sin(a) * r;
        ang = Math.atan2(x, z);
        pow = Math.sqrt(2 * CURL.dec * Math.hypot(x, z)) / CURL.vMax;
      }
      const v = judge(o, ang, pow);
      if (v > plan.best) Object.assign(plan, { best: v, ang, pow });
      plan.left--;
    }
    const ang = plan.ang + plan.wob[0];
    const pow = Math.max(CURL.minPow, Math.min(1, plan.pow + plan.wob[1]));
    const k = Math.max(0, Math.min(1, (pt - 0.6) / 0.9));
    aim = [Math.sin(ang) * pow * k, Math.cos(ang) * pow * k];
    if (pt > 1.8 && plan.left <= 0) shoot(ang, pow);
  };
  const shoot = (ang: number, pow: number) => {
    launch(stones[turn], ang, pow);
    phase = 1;
    pt = 0;
    aim = [0, 0];
  };
  const next = () => {
    turn++;
    pt = 0;
    armed = false;
    plan = null;
    phase = turn >= stones.length ? 3 : 0;
  };

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      pt += dt;
      if (phase === 0) {
        const o = order[turn];
        const id = ids[o];
        if (bots.has(id)) botStep(o);
        else {
          plan = null;
          const i = inputs[id];
          if (i && !i.b) {
            armed = true;
            aim = [i.x, i.y];
          }
          const pow = i ? Math.min(1, Math.hypot(i.x, i.y)) : 0;
          if (i?.b && armed && pow >= CURL.minPow) shoot(angOf(i.x, i.y), pow);
          else if (pt >= CURL.aim) {
            // Zeit um: Der Stein ist verloren
            stones[turn].st = ST.gone;
            aim = [0, 0];
            phase = 2;
            pt = 0;
          }
        }
      } else if (phase === 1) {
        hits += stepStones(stones, dt);
        if (!stones.some(moving)) {
          clearShort(stones);
          phase = 2;
          pt = 0;
        }
      } else if (phase === 2 && pt >= CURL.pause) next();
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, o) => (p[id] = [points(o), order.filter((x, k) => x === o && stones[k].st === ST.wait).length, 0, 0, 0]));
      const cur = Math.min(turn, stones.length - 1);
      return {
        t: Math.round(t),
        p,
        w: [phase, cur, r2(phase === 0 ? CURL.aim - pt : 0), r2(aim[0]), r2(aim[1]), hits, ...stones.flatMap((s) => [s.owner, r2(s.x), r2(s.z), s.st])],
      };
    },
    done: () => t >= duration || (phase === 3 && pt >= CURL.end),
    scores: () => Object.fromEntries(ids.map((id, o) => [id, curlScore(points(o), nearest(o))])),
  };
}
