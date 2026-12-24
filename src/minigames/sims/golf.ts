import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { bySkill, simRng, type BotTrace } from '../botTrace';
import { GOLF, V_MAX, golfCourse, golfScore, holeWalls, simShot, stepBall, type Ball, type Hole, type P } from '../golfCourse';

/** Pause nach versenktem Ball (wie im Spiel) und nach Wasser */
export const SINK_SHOW = 2.3;
const WATER_WAIT = 0.9;

/**
 * Ballweg eines Bots zum Anzeigen: je Eintrag ms Spielzeit, Bahn, x, z, sichtbar (0/1).
 * Zwischen zwei Einträgen rollt der Ball geradlinig weiter.
 * done: beendete Löcher als [ms, Schläge].
 */
export type GolfTrack = { t: number[]; h: number[]; x: number[]; z: number[]; v: number[]; done: [number, number][] };

/** Restweg bis zum Loch entlang der Bot-Linie (Abkürzungen durch Wände zählen nicht) */
function restWay(route: P[], x: number, z: number) {
  let best = Infinity;
  let rest = 0;
  const lens = route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1]));
  for (let i = lens.length - 1, after = 0; i >= 0; after += lens[i], i--) {
    const [ax, az] = route[i];
    const [bx, bz] = route[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1e-9;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * u;
    const pz = az + dz * u;
    const off = Math.hypot(x - px, z - pz);
    const cost = off * 1.6 + (1 - u) * lens[i] + after;
    if (cost < best) {
      best = cost;
      rest = cost;
    }
  }
  return rest;
}

/** Bot überlegt sich einen Schlag: probiert im Kopf Richtungen und Stärken durch und nimmt den besten */
function planShot(h: Hole, walls: [number, number, number, number][], b: Ball, t: number, diff: Difficulty) {
  const cupDir = Math.atan2(h.cup[1] - b.z, h.cup[0] - b.x);
  // Richtungen: zum Loch und zu den nächsten Punkten der Bot-Linie, die noch vor einem liegen
  const here = restWay(h.route, b.x, b.z);
  const aims = [cupDir];
  for (let i = 1; i < h.route.length && aims.length < bySkill(diff, 2, 3, 3); i++) {
    const [rx, rz] = h.route[i];
    if (restWay(h.route, rx, rz) < here - 0.3) aims.push(Math.atan2(rz - b.z, rx - b.x));
  }
  const spread = bySkill(diff, [-0.15, 0, 0.15], [-0.25, 0, 0.25], [-0.3, -0.15, 0, 0.15, 0.3]);
  const powers = bySkill(diff, [0.35, 0.6, 0.85], [0.25, 0.45, 0.65, 0.9], [0.2, 0.38, 0.56, 0.74, 0.95]);
  const rough = { walls };
  let best = { ang: cupDir, pw: 0.5, v: Infinity };
  const tryShot = (ang: number, pw: number) => {
    if (pw <= 0.05 || pw > 1) return;
    const r = simShot(h, b.x, b.z, ang, pw, t, rough);
    const v = r.ev === 'sink' ? -10 + pw : r.ev === 'water' ? 50 : restWay(h.route, r.b.x, r.b.z);
    if (v < best.v) best = { ang, pw, v };
  };
  for (const a of aims) for (const da of spread) for (const pw of powers) tryShot(a + da, pw);
  // um den besten Versuch herum noch etwas feiner
  const fine = bySkill(diff, 0, 1, 1);
  if (fine) {
    const c = best;
    for (const da of [-0.06, 0, 0.06]) for (const dp of [-0.07, 0, 0.07]) if (da || dp) tryShot(c.ang + da, c.pw + dp);
  }
  return best;
}

/**
 * Ein Bot spielt die drei Bahnen wirklich: Er plant jeden Schlag (je nach Stufe gründlicher),
 * führt ihn mit etwas Zittern in Richtung und Stärke aus, und der Ball rollt mit derselben Physik wie bei allen.
 */
export function golfBot(diff: Difficulty, seed: number, id: string): BotTrace<GolfTrack> {
  const holes = golfCourse(makeRng(seed));
  const rng = simRng(seed, `golf:${id}`);
  const think = bySkill(diff, 2.4, 1.8, 1.4);
  const angSd = bySkill(diff, 0.075, 0.045, 0.03);
  const pwSd = bySkill(diff, 0.16, 0.1, 0.07);
  const tSd = bySkill(diff, 0.35, 0.2, 0.1);
  const dur = GOLF.duration / 1000;
  const track: GolfTrack = { t: [], h: [], x: [], z: [], v: [], done: [] };
  const mark = (t: number, k: number, b: Ball, vis: boolean) => {
    track.t.push(Math.round(t * 1000));
    track.h.push(k);
    track.x.push(Math.round(b.x * 100) / 100);
    track.z.push(Math.round(b.z * 100) / 100);
    track.v.push(vis ? 1 : 0);
  };
  const strokes: number[] = [];
  const steps: [number, number][] = [];
  let t = 0;
  const live = (s: number) => strokes.reduce((a, b) => a + b, 0) + s;
  const end = (tt: number): BotTrace<GolfTrack> => {
    const fin = Math.round(Math.min(dur, tt) * 1000);
    return { score: golfScore(strokes, strokes.length), fin, steps, extra: track };
  };
  for (let k = 0; k < holes.length; k++) {
    const h = holes[k];
    const walls = holeWalls(h);
    const b: Ball = { x: h.tee[0], z: h.tee[1], vx: 0, vz: 0 };
    let s = 0;
    mark(t, k, b, true);
    for (;;) {
      t += think * (0.75 + rng.next() * 0.5);
      if (t >= dur) return end(dur);
      mark(t, k, b, true);
      const plan = planShot(h, walls, b, t, diff);
      // Timing: der Schlag kommt nicht ganz im geplanten Moment (zählt bei Mühlen)
      t += Math.abs(rng.gauss(0, tSd));
      const ang = plan.ang + rng.gauss(0, angSd);
      const pw = Math.max(0.08, Math.min(1, plan.pw * (1 + rng.gauss(0, pwSd))));
      const last = { x: b.x, z: b.z };
      b.vx = Math.cos(ang) * pw * V_MAX;
      b.vz = Math.sin(ang) * pw * V_MAX;
      s++;
      steps.push([Math.round(t * 1000), live(s)]);
      let ev: string | null = null;
      for (let n = 0; n < 60 * 20 && (b.vx || b.vz); n++) {
        ev = stepBall(h, walls, b, 1 / 60, t);
        t += 1 / 60;
        if (n % 6 === 5) mark(t, k, b, true);
        if (ev === 'sink' || ev === 'water') break;
      }
      mark(t, k, b, ev !== 'water');
      if (ev === 'sink') {
        strokes.push(s);
        track.done.push([Math.round(t * 1000), s]);
        steps.push([Math.round(t * 1000), live(0)]);
        t += SINK_SHOW;
        mark(t, k, b, false);
        break;
      }
      if (ev === 'water') {
        s++;
        steps.push([Math.round(t * 1000), live(s)]);
        t += WATER_WAIT;
        b.x = last.x;
        b.z = last.z;
        b.vx = b.vz = 0;
        mark(t, k, b, true);
      }
      if (s >= GOLF.maxStrokes) {
        strokes.push(GOLF.giveUp);
        track.done.push([Math.round(t * 1000), GOLF.giveUp]);
        steps.push([Math.round(t * 1000), live(0)]);
        t += SINK_SHOW;
        mark(t, k, b, false);
        break;
      }
      if (t >= dur) return end(dur);
    }
  }
  return end(t);
}

/** Wo der Ball eines Bots gerade ist */
export function golfBotAt(tr: GolfTrack, ms: number) {
  const n = tr.t.length;
  if (!n || ms <= tr.t[0]) return { h: tr.h[0] ?? 0, x: tr.x[0] ?? 0, z: tr.z[0] ?? 0, vis: true };
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tr.t[mid] <= ms) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  if (i >= n - 1) return { h: tr.h[i], x: tr.x[i], z: tr.z[i], vis: false };
  const j = i + 1;
  const same = tr.h[i] === tr.h[j] && tr.v[i] && tr.v[j];
  const f = same && tr.t[j] > tr.t[i] ? (ms - tr.t[i]) / (tr.t[j] - tr.t[i]) : 0;
  return { h: tr.h[i], x: tr.x[i] + (tr.x[j] - tr.x[i]) * f, z: tr.z[i] + (tr.z[j] - tr.z[i]) * f, vis: !!tr.v[i] };
}
