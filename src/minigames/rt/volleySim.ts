import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Strandball (1 gegen 1): Kopfball über ein Netz, von der Seite gesehen. Man läuft nur hin und her, geköpft wird von allein.
 * Wo der Ball den Kopf trifft, bestimmt die Richtung, Anlauf macht ihn schnell und flach.
 * Spieler 0 steht links, Spieler 1 rechts (jeder sieht sich selbst links).
 */
export const VOL = {
  /** Halbe Breite des Platzes, Netzhöhe */
  W: 3.3,
  net: 2.35,
  ballR: 0.46,
  headR: 0.6,
  headY: 1.25,
  speed: 5.6,
  g: 10,
  /** Kopfball: Tempo nach oben, immer etwas nach vorn, und wie stark der Rand des Kopfes lenkt */
  up: 9.4,
  fwd: 0.95,
  edge: 3.1,
  run: 0.34,
  win: 5,
  /** Bei Gleichstand am Ende geht es höchstens so lange weiter, bis ein Punkt fällt */
  golden: 20000,
  duration: 60000,
  /** Pause nach einem Punkt, dann schwebt der Ball noch kurz über dem, der ihn bekommt */
  pause: 1.2,
  hang: 0.9,
  serveY: 4.6,
};
export const VP = { hang: 0, play: 1, point: 2, end: 3 } as const;

export interface VState {
  bx: number;
  by: number;
  vx: number;
  vy: number;
  /** Figuren: Ort und Tempo */
  x: [number, number];
  v: [number, number];
  phase: number;
  pt: number;
  touches: number;
  serve: number;
}
/** Bereich einer Figur auf ihrer Seite */
export const zone = (i: number): [number, number] => (i ? [0.62, VOL.W - 0.4] : [-VOL.W + 0.4, -0.62]);
/** Eingabe: Ziel in der eigenen Hälfte, 0 = hinten, 1 = am Netz */
export const volleyInput = (k: number): RtInput => ({ x: (Math.max(0, Math.min(1, k)) - 0.5) * 1.8, y: 0, b: true });
export const targetX = (i: number, inp: number) => {
  const [a, b] = zone(i);
  const k = inp / 1.8 + 0.5;
  return i ? b + (a - b) * k : a + (b - a) * k;
};
/** Mit jedem Kopfball wird das Spiel etwas schneller, so endet jeder Ballwechsel */
export const tempo = (touches: number) => Math.min(2.4, 1.08 + touches * 0.095);

/** Ein Rechenschritt, auf Host und Handy gleich (das Handy rechnet damit das kleine Stück voraus, das im Netz verloren geht). Rückgabe: 'head', 'net' oder 'sand' */
export function volleyStep(S: VState, target: [number, number], dt: number): string {
  for (const i of [0, 1] as const) {
    const d = target[i] - S.x[i];
    const mv = Math.max(-VOL.speed * dt, Math.min(VOL.speed * dt, d));
    S.x[i] += mv;
    S.v[i] = mv / dt;
  }
  if (S.phase !== VP.play) return '';
  let ev = '';
  const q = dt * tempo(S.touches);
  const N = 2;
  for (let n = 0; n < N; n++) {
    const h = q / N;
    S.vy -= VOL.g * h;
    S.bx += S.vx * h;
    S.by += S.vy * h;
    if (Math.abs(S.bx) > VOL.W - VOL.ballR + 0.25) {
      S.bx = Math.sign(S.bx) * (VOL.W - VOL.ballR + 0.25);
      S.vx = -Math.sign(S.bx) * Math.abs(S.vx) * 0.85;
    }
    // Netz: Kante oben ist rund, sonst eine Wand
    const ny = Math.min(S.by, VOL.net);
    const dx = S.bx;
    const dy = S.by - ny;
    const dd = Math.hypot(dx, dy);
    if (dd < VOL.ballR + 0.06 && dd > 1e-6) {
      const [nx, nn] = [dx / dd, dy / dd];
      const vn = S.vx * nx + S.vy * nn;
      if (vn < 0) {
        S.vx -= 1.65 * vn * nx;
        S.vy -= 1.65 * vn * nn;
        ev ||= 'net';
      }
      S.bx = nx * (VOL.ballR + 0.06);
      S.by = ny + nn * (VOL.ballR + 0.06);
    }
    for (const i of [0, 1] as const) {
      const hx = S.bx - S.x[i];
      const hy = S.by - VOL.headY;
      const d = Math.hypot(hx, hy);
      if (d >= VOL.ballR + VOL.headR || S.vy > 0.5 || hy < -0.1) continue;
      const nx = hx / (d || 1);
      const dir = i ? -1 : 1;
      const run = S.v[i] / tempo(S.touches);
      S.vx = Math.max(-5.2, Math.min(5.2, dir * VOL.fwd + nx * VOL.edge + run * VOL.run));
      S.vy = VOL.up - Math.min(2.2, Math.abs(run) * 0.24);
      S.by = Math.max(S.by, VOL.headY + Math.sqrt(Math.max(0.01, (VOL.ballR + VOL.headR) ** 2 - hx * hx)));
      S.touches++;
      ev = 'head';
    }
    if (S.by <= VOL.ballR) {
      S.by = VOL.ballR;
      return 'sand';
    }
  }
  return ev;
}

/** w: Ball (x, y, vx, vy), Zustand, Zeit darin, Ballberührungen, wer den Ball bekommt, wer zuletzt punktete */
export const VW = { bx: 0, by: 1, vx: 2, vy: 3, phase: 4, pt: 5, touches: 6, serve: 7, who: 8 } as const;

export function volleySim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.map((x) => x[0]);
  const mid = (i: number) => (zone(i)[0] + zone(i)[1]) / 2;
  const serve = rng.int(0, 1);
  const S: VState = { bx: mid(serve), by: VOL.serveY, vx: 0, vy: 0, x: [mid(0), mid(1)], v: [0, 0], phase: VP.hang, pt: 0, touches: 0, serve };
  const pts = [0, 0];
  const want: [number, number] = [mid(0), mid(1)];
  const bot = ids.map(() => ({ at: 0, err: 0, aim: 0, tx: 0, touches: -1 }));
  let who = -1;
  let t = 0;
  /** Wo der Ball auf Kopfhöhe ankommt */
  const landing = () => {
    const s = { ...S, x: [-99, 99] as [number, number], v: [0, 0] as [number, number] };
    for (let k = 0; k < 120; k++) {
      volleyStep(s, [-99, 99], 1 / 30);
      if (s.vy < 0 && s.by < VOL.headY + VOL.ballR + VOL.headR * 0.8) break;
    }
    return s.bx;
  };
  const steer = (i: number, dt: number) => {
    const D = diffs[ids[i]] ?? 'medium';
    const b = bot[i];
    if (S.phase !== VP.play) {
      b.tx = S.phase === VP.hang && S.serve === i ? S.bx - (i ? -1 : 1) * 0.15 : mid(i);
      b.touches = -1;
    } else if (b.touches !== S.touches) {
      // Neuer Ballflug: kurz schauen, dann hinlaufen. Je schneller das Spiel, desto öfter liegt er daneben
      b.touches = S.touches;
      b.at = bySkill(D, 0.46, 0.34, 0.24) * (0.7 + rng.next() * 0.6);
      b.err = rng.gauss(0, bySkill(D, 0.56, 0.47, 0.36) * tempo(S.touches));
      b.aim = 0.12 + rng.next() * bySkill(D, 0.4, 0.5, 0.55);
    }
    if (S.phase === VP.play && (b.at -= dt) <= 0) {
      const lx = landing();
      const mine = i ? lx > 0 : lx < 0;
      // Etwas hinter dem Ball stehen, damit er nach vorn fliegt
      b.tx = mine ? lx + b.err - (i ? -1 : 1) * b.aim : mid(i);
    }
    const [a, z] = zone(i);
    const goal = Math.max(a, Math.min(z, b.tx));
    const v = VOL.speed * bySkill(D, 0.62, 0.78, 0.92) * dt;
    want[i] = S.x[i] + Math.max(-v, Math.min(v, goal - S.x[i]));
  };

  return {
    step(dt, inputs, bots) {
      if (S.phase === VP.end) return;
      t += dt * 1000;
      S.pt += dt;
      ids.forEach((id, i) => {
        if (bots.has(id)) return steer(i, dt);
        const inp = inputs[id];
        if (inp?.b) want[i] = targetX(i, inp.x);
      });
      const ev = volleyStep(S, want, dt);
      if (S.phase === VP.hang && S.pt >= VOL.hang) {
        S.phase = VP.play;
        S.pt = 0;
      } else if (ev === 'sand') {
        who = S.bx < 0 ? 1 : 0;
        pts[who]++;
        S.phase = VP.point;
        S.pt = 0;
        S.vx = S.vy = 0;
      } else if (S.phase === VP.point && S.pt >= VOL.pause) {
        if (pts[who] >= VOL.win || (t >= duration && pts[0] !== pts[1])) {
          S.phase = VP.end;
          return;
        }
        // Wer den Punkt verloren hat, bekommt den Ball
        S.serve = 1 - who;
        Object.assign(S, { bx: mid(S.serve), by: VOL.serveY, vx: 0, vy: 0, phase: VP.hang, pt: 0, touches: 0 });
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [r2(S.x[i]), r2(S.v[i]), 0, r2(want[i]), pts[i]]));
      return { t: Math.round(t), p, w: [r2(S.bx), r2(S.by), r2(S.vx), r2(S.vy), S.phase, r2(S.pt), S.touches, S.serve, who] };
    },
    // Ist die Zeit um, zählt noch der laufende Ballwechsel. Bei Gleichstand geht es bis zum nächsten Punkt weiter
    done: () => S.phase === VP.end || (t >= duration && pts[0] !== pts[1] && S.phase === VP.hang) || t >= duration + VOL.golden,
    scores: () => Object.fromEntries(ids.map((id, i) => [id, pts[i]])),
  };
}
