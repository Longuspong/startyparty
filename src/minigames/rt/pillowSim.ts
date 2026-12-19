import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Kissen-Kanone (Einer gegen alle), von der Seite gesehen:
 * Einer feuert mit der Kanone Kissen, tief oder hoch. Die anderen stehen in einer Reihe:
 * tiefes Kissen = drüberspringen, hohes Kissen = ducken. Wer getroffen wird, verliert ein Herz.
 * Sind alle Herzen weg, gewinnt die Kanone. Steht am Ende noch jemand, gewinnen die anderen.
 */
export const PILLOW = {
  /** Kanone rechts, die Kissen fliegen nach links */
  cannonX: 3.9,
  spawnX: 3.2,
  endX: -7,
  /** Plätze der Ausweicher (von rechts nach links) */
  slots: [-0.7, -2.2, -3.7],
  speed0: 4,
  speed1: 6.2,
  cooldown: 0.7,
  wait: 1.5,
  /** Sprung: Dauer und Höhe; tiefe Kissen verfehlen, wer höher als clear ist */
  jumpDur: 0.62,
  jumpH: 1.1,
  clear: 0.5,
  hearts: 2,
  immune: 1.0,
  duration: 30000,
};

/** Höhe beim Sprung (p = 0..1) */
export const jumpHeight = (p: number) => (p <= 0 || p >= 1 ? 0 : 4 * PILLOW.jumpH * p * (1 - p));
/** Kissengeschwindigkeit zur Spielzeit (ms) */
export const pillowSpeed = (t: number) => PILLOW.speed0 + (PILLOW.speed1 - PILLOW.speed0) * Math.min(1, t / PILLOW.duration);

/** Eingabe der Kanone: hoch/tief und laufende Nummer des Schusses */
export const cannonInput = (high: boolean, seq: number): RtInput => ({ x: high ? 0.5 : -0.5, y: (seq % 50) / 100, b: true });
/** Eingabe der Ausweicher: laufende Nummer des Sprungs, Ducken gehalten */
export const dodgeInput = (jumpSeq: number, duck: boolean): RtInput => ({ x: (jumpSeq % 50) / 100, y: 0, b: duck });

const BOT: Record<Difficulty, { react: number; miss: number; fire: number; combo: number }> = {
  easy: { react: 0.34, miss: 0.13, fire: 1.3, combo: 0.1 },
  medium: { react: 0.26, miss: 0.1, fire: 1.0, combo: 0.25 },
  hard: { react: 0.18, miss: 0.05, fire: 0.8, combo: 0.4 },
};

interface Pillow {
  /** Startzeit (s), hoch/tief, Geschwindigkeit */
  t0: number;
  high: boolean;
  v: number;
  /** wer schon „dran“ war (getroffen oder ausgewichen) */
  done: Set<string>;
}

interface Dodger {
  id: string;
  x: number;
  hearts: number;
  /** Sprung läuft seit (s), -1 = am Boden */
  jumpAt: number;
  duck: boolean;
  /** Bot will sich ducken (sobald er am Boden ist) */
  wantDuck: boolean;
  immune: number;
  lastSeq: number;
  /** Bot: geplante Reaktionen */
  plan: { at: number; act: 'jump' | 'duck' | 'stand' }[];
  seen: Set<Pillow>;
}

export function pillowSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const cannonId = teams[0][0];
  const ds: Dodger[] = teams
    .slice(1)
    .flat()
    .map((id, i) => ({ id, x: PILLOW.slots[i % PILLOW.slots.length], hearts: PILLOW.hearts, jumpAt: -1, duck: false, wantDuck: false, immune: 0, lastSeq: -1, plan: [], seen: new Set() }));
  const pillows: Pillow[] = [];
  let t = 0;
  let cd = 0;
  let lastSeq = -1;
  let shots = 0;
  let botNext = PILLOW.wait + 0.3;
  let botQueue: boolean[] = [];
  let hits = 0;

  const sec = () => t / 1000;
  const xAt = (p: Pillow, s: number) => PILLOW.spawnX - p.v * (s - p.t0);
  const height = (d: Dodger, s: number) => (d.jumpAt < 0 ? 0 : jumpHeight((s - d.jumpAt) / PILLOW.jumpDur));

  function fire(high: boolean) {
    pillows.push({ t0: sec(), high, v: pillowSpeed(t), done: new Set() });
    shots++;
    cd = PILLOW.cooldown;
  }

  function botCannon() {
    const P = BOT[diffs[cannonId] ?? 'medium'];
    if (sec() < botNext || cd > 0) return;
    if (!botQueue.length) {
      // mal einzeln, mal fiese Folgen (tief, dann gleich hoch)
      const r = rng.next();
      if (r < P.combo) botQueue = rng.chance(0.5) ? [false, true] : [true, false];
      else if (r < P.combo + 0.15) botQueue = [false, false];
      else botQueue = [rng.chance(0.5)];
    }
    fire(botQueue.shift()!);
    botNext = sec() + (botQueue.length ? PILLOW.cooldown : P.fire * (0.7 + rng.next() * 0.8));
  }

  function botDodge(d: Dodger) {
    const P = BOT[diffs[d.id] ?? 'medium'];
    const s = sec();
    for (const p of pillows) {
      if (d.seen.has(p)) continue;
      // Bot „sieht“ das Kissen erst nach der Reaktionszeit
      if (s - p.t0 < P.react * (0.7 + rng.next() * 0.6)) continue;
      d.seen.add(p);
      const arrive = p.t0 + (PILLOW.spawnX - d.x) / p.v;
      const wrong = rng.chance(P.miss);
      const high = wrong ? !p.high : p.high;
      if (high) {
        d.plan.push({ at: arrive - 0.28, act: 'duck' }, { at: arrive + 0.18, act: 'stand' });
      } else {
        d.plan.push({ at: arrive - PILLOW.jumpDur / 2 + (rng.next() - 0.5) * 0.12, act: 'jump' });
      }
    }
    d.plan.sort((a, b) => a.at - b.at);
    while (d.plan.length && d.plan[0].at <= s) {
      const a = d.plan.shift()!;
      if (a.act === 'jump') {
        if (d.jumpAt < 0) {
          d.jumpAt = s;
          d.wantDuck = false;
        }
      } else d.wantDuck = a.act === 'duck';
    }
    d.duck = d.wantDuck && d.jumpAt < 0;
  }

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      const s = sec();
      cd = Math.max(0, cd - dt);
      // Kanone
      if (bots.has(cannonId)) {
        if (s >= PILLOW.wait) botCannon();
      } else {
        const inp = inputs[cannonId];
        if (inp?.b) {
          const seq = Math.round(inp.y * 100);
          // vor dem Start zählt kein Schuss; während des Nachladens wartet der Schuss kurz
          if (seq !== lastSeq && s < PILLOW.wait) lastSeq = seq;
          else if (seq !== lastSeq && cd <= 0) {
            lastSeq = seq;
            fire(inp.x > 0);
          }
        }
      }
      // Ausweicher
      for (const d of ds) {
        d.immune = Math.max(0, d.immune - dt);
        if (d.jumpAt >= 0 && s - d.jumpAt >= PILLOW.jumpDur) d.jumpAt = -1;
        if (d.hearts <= 0) continue;
        if (bots.has(d.id)) botDodge(d);
        else {
          const inp = inputs[d.id];
          if (inp) {
            const seq = Math.round(inp.x * 100);
            if (seq !== d.lastSeq) {
              if (d.lastSeq >= 0 && d.jumpAt < 0) d.jumpAt = s;
              d.lastSeq = seq;
            }
            d.duck = inp.b && d.jumpAt < 0;
          }
        }
      }
      // Treffer: wenn ein Kissen an jemandem vorbeifliegt
      for (const p of pillows) {
        const x = xAt(p, s);
        for (const d of ds) {
          if (d.hearts <= 0 || p.done.has(d.id) || x > d.x + 0.3) continue;
          p.done.add(d.id);
          const h = height(d, s);
          const safe = p.high ? d.duck && h === 0 : h > PILLOW.clear;
          if (!safe && d.immune <= 0) {
            d.hearts--;
            d.immune = PILLOW.immune;
            d.duck = false;
            hits++;
          }
        }
      }
      for (let i = pillows.length - 1; i >= 0; i--) if (xAt(pillows[i], s) < PILLOW.endX) pillows.splice(i, 1);
    },
    snap(): RtSnap {
      const s = sec();
      const p: RtSnap['p'] = {};
      p[cannonId] = [PILLOW.cannonX, 0, shots, cd > 0 ? 1 : 0, r2(1 - cd / PILLOW.cooldown)];
      for (const d of ds) {
        // Zustand: 0 steht, 1 duckt, 2 raus, 3 gerade getroffen (blinkt)
        const st = d.hearts <= 0 ? 2 : d.immune > 0 ? 3 : d.duck ? 1 : 0;
        p[d.id] = [d.x, r2(height(d, s)), d.hearts, st, d.duck ? 1 : 0];
      }
      // w: übrig, alle, Treffer, Anzahl Kissen, dann je Kissen: Startzeit (ms), hoch (1/0), Tempo
      const w = [ds.filter((d) => d.hearts > 0).length, ds.length, hits, pillows.length];
      for (const q of pillows) w.push(Math.round(q.t0 * 1000), q.high ? 1 : 0, r2(q.v));
      return { t: Math.round(t), p, w };
    },
    done() {
      return t >= duration || (ds.length > 0 && ds.every((d) => d.hearts <= 0));
    },
    /**
     * Wie bei der Frostjagd: Kanone 3 = alle getroffen, sonst 0.
     * Die anderen: 2 = am Ende noch dabei, 1 = raus, aber Team gewinnt, 0 = verloren.
     */
    scores() {
      const allOut = ds.every((d) => d.hearts <= 0);
      const out: Record<string, number> = { [cannonId]: allOut ? 3 : 0 };
      for (const d of ds) out[d.id] = allOut ? 0 : d.hearts > 0 ? 2 : 1;
      return out;
    },
  };
}
