import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Strand-Boule: Alle werfen nacheinander schwere Kugeln vom selben Punkt in den Sand, möglichst nah ans Ziel.
 * Wegkicken geht, aber der Sand bremst stark: Eine getroffene Kugel rutscht höchstens etwa einen Meter.
 * Selbst der schwächste und der stärkste Wurf landen im Sand, und jede Kugel dort zählt mindestens einen Punkt.
 * Der letzte Wurf ist der stärkste: Ab der zweiten Runde wirft der Führende zuerst und der Letzte zuletzt.
 *
 * Koordinaten: x nach rechts, y nach oben, geworfen wird Richtung -z.
 */
export const BOULE = {
  r: 0.36,
  startZ: 5,
  targetZ: -3.2,
  /** Sandkasten: halbe Breite, vorderer und hinterer Rand */
  W: 3.3,
  front: 1.4,
  back: -7.4,
  /** Ringe von innen nach außen: Radius und Punkte; überall sonst im Sand gibt es `sand` Punkte */
  rings: [
    [0.7, 5],
    [1.5, 3],
    [2.4, 2],
  ] as const,
  sand: 1,
  g: 9.8,
  /** Wurfweite bis zum Aufschlag beim schwächsten und beim stärksten Wurf */
  near: 4.5,
  far: 11,
  maxAng: 0.38,
  /** So viel Tempo bleibt nach dem Aufschlag, der Rest geht in den Sand */
  keep: 0.35,
  dec: 5,
  /** Höchsttempo einer getroffenen Kugel */
  kick: 3.2,
  /** Bedenkzeit pro Wurf (s), danach fliegt die Kugel von selbst */
  aim: 15,
  pause: 1,
  end: 2.4,
  duration: 200000,
};

/** Kugeln pro Person: im Duell drei, sonst zwei */
export const bouleBalls = (n: number) => (n <= 2 ? 3 : 2);

export const boulePoints = (x: number, z: number) => {
  const d = Math.hypot(x, z - BOULE.targetZ);
  return BOULE.rings.find(([r]) => d <= r)?.[1] ?? BOULE.sand;
};

/** Ergebnis: ganze Punkte, dahinter als Nachkommastellen der beste Abstand zur Mitte (entscheidet bei Gleichstand) */
export function bouleScore(points: number, dist: number | null) {
  return dist === null ? points : Math.round((points + (999 - Math.min(998, Math.round(dist * 100))) / 1000) * 1000) / 1000;
}
export function bouleFmt(v: number) {
  const pts = Math.floor(v + 1e-6);
  const rest = Math.round((v - pts) * 1000);
  const p = `${pts} ${pts === 1 ? 'Punkt' : 'Punkte'}`;
  return rest > 0 ? `${p} · beste Kugel ${((999 - rest) / 100).toFixed(2).replace('.', ',')} m neben der Mitte` : p;
}

/** Zustand einer Kugel: noch nicht geworfen, in der Luft, im Sand */
export const BS = { wait: 0, air: 1, sand: 2 } as const;

export interface Ball {
  owner: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  st: number;
}

const moving = (b: Ball) => b.st === BS.air || (b.st === BS.sand && (b.vx !== 0 || b.vz !== 0));

export function throwBall(b: Ball, ang: number, pow: number) {
  const dist = BOULE.near + (BOULE.far - BOULE.near) * Math.max(0, Math.min(1, pow));
  // 45-Grad-Wurf: Weite = v² / g
  const v = Math.sqrt(dist * BOULE.g) * Math.SQRT1_2;
  const a = Math.max(-BOULE.maxAng, Math.min(BOULE.maxAng, ang));
  Object.assign(b, { st: BS.air, x: 0, y: BOULE.r, z: BOULE.startZ, vx: Math.sin(a) * v, vy: v, vz: -Math.cos(a) * v });
}

/** Ein Physik-Schritt; gibt zurück, wie oft es gekracht hat (Kugel auf Kugel) */
export function stepBalls(balls: Ball[], dt: number, sub = 5): number {
  const h = dt / sub;
  let hits = 0;
  for (let k = 0; k < sub; k++) {
    for (const b of balls) {
      if (!moving(b)) continue;
      if (b.st === BS.air) {
        b.vy -= BOULE.g * h;
        b.y += b.vy * h;
        if (b.y <= BOULE.r && b.vy < 0) {
          b.y = BOULE.r;
          b.vy = 0;
          b.st = BS.sand;
          b.vx *= BOULE.keep;
          b.vz *= BOULE.keep;
        }
      } else {
        const v = Math.hypot(b.vx, b.vz);
        const f = Math.max(0, v - BOULE.dec * h) / (v || 1);
        b.vx *= f;
        b.vz *= f;
      }
      b.x += b.vx * h;
      b.z += b.vz * h;
      // Der Rand des Sandkastens hält jede Kugel im Spiel
      const lx = BOULE.W - BOULE.r;
      if (Math.abs(b.x) > lx) {
        b.x = Math.sign(b.x) * lx;
        b.vx *= -0.25;
      }
      if (b.z < BOULE.back + BOULE.r) {
        b.z = BOULE.back + BOULE.r;
        b.vz *= -0.25;
      } else if (b.st === BS.sand && b.z > BOULE.front - BOULE.r) {
        b.z = BOULE.front - BOULE.r;
        b.vz *= -0.25;
      }
    }
    for (let i = 0; i < balls.length; i++)
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i];
        const b = balls[j];
        if (a.st === BS.wait || b.st === BS.wait || (!moving(a) && !moving(b))) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (Math.hypot(d, b.y - a.y) >= BOULE.r * 2) continue;
        // Genau von oben getroffen: in Flugrichtung wegdrücken
        const sp = Math.hypot(a.vx - b.vx, a.vz - b.vz) || 1;
        const nx = d > 0.02 ? dx / d : (a.vx - b.vx) / sp;
        const nz = d > 0.02 ? dz / d : (a.vz - b.vz) / sp;
        const over = (BOULE.r * 2 - d) / 2;
        // In der Luft nicht seitlich auseinanderschieben, das sähe nach Teleport aus
        const push = a.st === BS.air || b.st === BS.air ? Math.min(over, 0.03) : over;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const vr = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (vr >= 0) continue;
        const p = (-(1 + 0.3) * vr) / 2;
        a.vx -= p * nx;
        a.vz -= p * nz;
        b.vx += p * nx;
        b.vz += p * nz;
        for (const c of [a, b]) {
          const v = Math.hypot(c.vx, c.vz);
          if (v > BOULE.kick) {
            c.vx *= BOULE.kick / v;
            c.vz *= BOULE.kick / v;
          }
        }
        if (vr < -0.25) hits++;
      }
  }
  return hits;
}

/** Wurf als Steuerung: x = Winkel, y = Stärke; b = geworfen */
export const bouleInput = (ang: number, pow: number, go: boolean): RtInput => ({ x: ang, y: pow * 0.8 + 0.1, b: go });

/** Bots probieren im Kopf ein paar Würfe durch und wackeln dann je nach Stufe */
const BOT: Record<Difficulty, { tries: number; ang: number; pow: number }> = {
  easy: { tries: 4, ang: 0.13, pow: 0.17 },
  medium: { tries: 10, ang: 0.085, pow: 0.11 },
  hard: { tries: 24, ang: 0.045, pow: 0.06 },
};

export function bouleSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const first = rng.shuffle(ids.map((_, i) => i));
  const rounds = bouleBalls(ids.length);
  // Wem die Kugeln späterer Runden gehören, steht erst zu Beginn der Runde fest (-1 = noch offen)
  const balls: Ball[] = Array.from({ length: ids.length * rounds }, (_, k) => ({ owner: first[k] ?? -1, x: 0, y: BOULE.r, z: BOULE.startZ, vx: 0, vy: 0, vz: 0, st: BS.wait }));

  let t = 0;
  let turn = 0;
  /** 0 = werfen, 1 = Kugel unterwegs, 2 = kurze Pause, 3 = Schluss */
  let phase = 0;
  let pt = 0;
  let hits = 0;
  /** Erst wenn in diesem Zug einmal „noch nicht geworfen“ ankam, zählt ein Wurf (sonst fliegt der alte nochmal) */
  let armed = false;
  let plan: { left: number; best: number; ang: number; pow: number } | null = null;

  const lies = (list: Ball[], o: number) => list.filter((b) => b.owner === o && b.st === BS.sand);
  const points = (o: number, list = balls) => lies(list, o).reduce((a, b) => a + boulePoints(b.x, b.z), 0);
  const nearest = (o: number, list = balls) => {
    const d = lies(list, o).map((b) => Math.hypot(b.x, b.z - BOULE.targetZ));
    return d.length ? Math.min(...d) : null;
  };

  /** Wie gut wäre dieser Wurf für den Spieler? */
  const judge = (me: number, ang: number, pow: number) => {
    const c = balls.map((b) => ({ ...b }));
    throwBall(c[turn], ang, pow);
    for (let k = 0; k < 120 && c.some(moving); k++) stepBalls(c, 1 / 30, 3);
    const val = (o: number) => points(o, c) + 0.5 / (1 + (nearest(o, c) ?? 9));
    return val(me) - 0.7 * Math.max(...ids.map((_, o) => (o === me ? 0 : val(o))));
  };

  /** Stärke, mit der eine Kugel nach Aufschlag und Ausrollen etwa bei dieser Entfernung liegt */
  const powFor = (dist: number) => {
    const roll = (BOULE.keep * BOULE.keep * BOULE.g) / (4 * BOULE.dec);
    return (dist / (1 + roll) - BOULE.near) / (BOULE.far - BOULE.near);
  };
  const botStep = (o: number) => {
    const b = BOT[diffs[ids[o]] ?? 'medium'];
    if (!plan) plan = { left: b.tries, best: -Infinity, ang: 0, pow: 0.5 };
    // pro Schritt nur ein Versuch, damit auch schwache Host-Handys nicht ruckeln
    if (plan.left > 0) {
      const foes = balls.filter((q) => q.st === BS.sand && q.owner !== o && boulePoints(q.x, q.z) > 1);
      const f = plan.left < b.tries && foes.length && rng.chance(0.5) ? rng.pick(foes) : null;
      const spread = plan.left === b.tries ? 0 : 0.7;
      const x = f ? f.x : rng.gauss(0, spread);
      const z = BOULE.startZ - (f ? f.z : BOULE.targetZ + rng.gauss(0, spread));
      const ang = Math.atan2(x, z);
      const pow = powFor(Math.hypot(x, z));
      const v = judge(o, ang, pow);
      if (v > plan.best) Object.assign(plan, { best: v, ang, pow });
      plan.left--;
    } else if (pt > 1.5) toss(plan.ang + rng.gauss(0, b.ang), plan.pow + rng.gauss(0, b.pow));
  };
  const toss = (ang: number, pow: number) => {
    throwBall(balls[turn], ang, pow);
    phase = 1;
    pt = 0;
  };
  /** Neue Runde: Wer vorne liegt, wirft zuerst, wer hinten liegt, hat den wertvollen letzten Wurf */
  const reorder = () => {
    const val = (o: number) => bouleScore(points(o), nearest(o));
    [...first].reverse().sort((a, b) => val(b) - val(a)).forEach((o, k) => (balls[turn + k].owner = o));
  };
  const next = () => {
    turn++;
    if (turn < balls.length && turn % ids.length === 0) reorder();
    pt = 0;
    armed = false;
    plan = null;
    phase = turn >= balls.length ? 3 : 0;
  };

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      pt += dt;
      if (phase === 0) {
        const o = balls[turn].owner;
        const i = inputs[ids[o]];
        if (bots.has(ids[o])) botStep(o);
        else {
          plan = null;
          if (i && !i.b) armed = true;
          if (i?.b && armed) toss(i.x, (i.y - 0.1) / 0.8);
          // Zeit um: Die Kugel fliegt trotzdem, niemand verliert einen Wurf
          else if (pt >= BOULE.aim) toss(rng.gauss(0, 0.12), 0.5 + rng.gauss(0, 0.2));
        }
      } else if (phase === 1) {
        hits += stepBalls(balls, dt);
        if (!balls.some(moving)) {
          phase = 2;
          pt = 0;
        }
      } else if (phase === 2 && pt >= BOULE.pause) next();
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, o) => (p[id] = [points(o), rounds - balls.filter((b, k) => b.owner === o && (k < turn || b.st !== BS.wait)).length, 0, 0, 0]));
      return {
        t: Math.round(t),
        p,
        w: [phase, Math.min(turn, balls.length - 1), r2(phase === 0 ? BOULE.aim - pt : 0), hits, ...balls.flatMap((b) => [b.owner, r2(b.x), r2(b.y), r2(b.z), b.st])],
      };
    },
    done: () => t >= duration || (phase === 3 && pt >= BOULE.end),
    scores: () => Object.fromEntries(ids.map((id, o) => [id, bouleScore(points(o), nearest(o))])),
  };
}
