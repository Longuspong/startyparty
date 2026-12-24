import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Ochs am Berg (Einer gegen alle): Die Läufer schleichen auf ihren Bahnen zum Pokal.
 * Knopf halten = laufen, loslassen = stehen bleiben, aus vollem Lauf dauert das einen Moment.
 * Der Ochs dreht sich um oder täuscht nur an. Wer sich bewegt, während er schaut, muss zurück.
 * Berührt einer den Pokal, gewinnen die Läufer. Hält der Ochs bis zum Schluss durch, gewinnt er.
 */
export const STATUE = {
  /** Strecke bei einem Läufer; jeder weitere macht sie etwas länger, weil nur einer ankommen muss */
  dist: 19.2,
  more: 0.9,
  speed: 1.6,
  /** Beschleunigen und Bremsen (m/s²) */
  acc: 3.6,
  brake: 6,
  /** Ab diesem Tempo gilt es als Wackeln */
  still: 0.12,
  /** Umdrehen, Schauen, Zurückdrehen, Pause bis zum nächsten Mal */
  turn: 0.75,
  look: 1.1,
  back: 0.35,
  rest: 0.8,
  /** Antäuschen: Er dreht sich nur ein Stück und wieder zurück */
  feint: 0.38,
  /** So lange sitzt man nach dem Wackeln am Start */
  stun: 1,
  reveal: 0.9,
  duration: 40000,
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** 0 = Rücken zu uns, 1 = dreht sich um, 2 = schaut, 3 = dreht sich zurück, 4 = täuscht an */
export const OX = { away: 0, turn: 1, look: 2, back: 3, feint: 4 } as const;

/** Eingabe des Ochsen: umdrehen oder antäuschen, laufende Nummer */
export const oxInput = (feint: boolean, seq: number): RtInput => ({ x: feint ? -0.5 : 0.5, y: (seq % 50) / 100, b: true });
export const runInput = (hold: boolean): RtInput => ({ x: 0, y: 0, b: hold });

interface Runner {
  id: string;
  d: number;
  best: number;
  v: number;
  stun: number;
  falls: number;
  hold: boolean;
  /** Bot: reagiert erst nach dieser Zeit auf den Ochsen */
  lag: number;
  seen: number;
  wait: number;
}

export function statueSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const oxId = teams[0][0];
  const rs: Runner[] = teams
    .slice(1)
    .flat()
    .map((id) => ({ id, d: 0, best: 0, v: 0, stun: 0, falls: 0, hold: false, lag: 0, seen: 0, wait: 0.2 + rng.next() * 0.5 }));
  const dist = STATUE.dist + STATUE.more * (rs.length - 1);
  const ox = { st: 0 as number, k: 0, rest: 1, seq: 0, caught: 0, think: 1.6 };
  let t = 0;
  /** 0 = läuft, 1 = Ochs gewinnt, 2 = Läufer gewinnen */
  let over = 0;
  let end = 0;
  let first = '';

  function botOx(dt: number): 0 | 1 | 2 {
    const D = diffs[oxId] ?? 'medium';
    ox.think -= dt;
    if (ox.st !== 0 || ox.rest > 0 || ox.think > 0) return 0;
    const near = Math.max(...rs.map((r) => r.d / dist));
    // Je näher jemand ist, desto hektischer wird er
    ox.think = bySkill(D, 1.3, 1, 0.75) * (0.4 + rng.next()) * (1.15 - near * 0.7);
    return rng.chance(bySkill(D, 0.15, 0.26, 0.34)) ? 2 : 1;
  }
  function botRun(r: Runner, dt: number) {
    const D = diffs[r.id] ?? 'medium';
    // Merkt jede Bewegung des Ochsen erst nach einer Schrecksekunde
    const danger = ox.st === OX.turn || ox.st === OX.look || ox.st === OX.feint;
    if (danger !== r.seen > 0) {
      r.lag -= dt;
      if (r.lag <= 0) {
        r.seen = danger ? 1 : 0;
        r.lag = danger ? 0.2 + rng.next() * 0.35 : Math.max(0.12, rng.gauss(bySkill(D, 0.46, 0.45, 0.44), bySkill(D, 0.14, 0.12, 0.115)));
        if (!danger) r.wait = 0;
      }
    }
    r.wait -= dt;
    // Vorsichtige laufen in kurzen Stücken: dann stehen sie schneller
    if (r.seen) r.hold = false;
    else if (r.wait <= 0) {
      r.hold = !r.hold || r.d > dist * 0.85;
      r.wait = r.hold ? 0.7 + rng.next() * 0.8 : bySkill(D, 0.4, 0.3, 0.2) * rng.next();
    }
  }

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      if (over) {
        end -= dt;
        return;
      }
      // Ochs
      let act: 0 | 1 | 2 = 0;
      if (bots.has(oxId)) act = botOx(dt);
      else {
        const inp = inputs[oxId];
        const seq = inp?.b ? Math.round(inp.y * 100) : ox.seq;
        if (seq !== ox.seq) {
          // Zu früh gedrückt: merken, bis er darf
          if (ox.st === 0 && ox.rest <= 0) {
            ox.seq = seq;
            act = inp!.x < 0 ? 2 : 1;
          } else if (ox.st === 0 ? ox.rest > 0.35 : ox.st !== OX.back) ox.seq = seq;
        }
      }
      if (ox.st === 0) {
        ox.rest -= dt;
        if (act) {
          ox.st = act === 1 ? OX.turn : OX.feint;
          ox.k = 0;
        }
      } else {
        const len = [1, STATUE.turn, STATUE.look, STATUE.back, STATUE.feint * 2][ox.st];
        ox.k += dt / len;
        if (ox.k >= 1) {
          ox.k = 0;
          ox.rest = ox.st === OX.feint ? 0.45 : STATUE.rest;
          ox.st = ox.st === OX.turn ? OX.look : ox.st === OX.look ? OX.back : OX.away;
        }
      }
      // Läufer
      for (const r of rs) {
        if (r.stun > 0) {
          r.stun -= dt;
          r.v = 0;
          r.d = Math.max(0, r.d - dt * dist * 2.2);
          if (r.stun <= 0) r.d = 0;
          r.hold = false;
          continue;
        }
        if (bots.has(r.id)) botRun(r, dt);
        else r.hold = !!inputs[r.id]?.b;
        r.v = r.hold ? Math.min(STATUE.speed, r.v + STATUE.acc * dt) : Math.max(0, r.v - STATUE.brake * dt);
        r.d = Math.min(dist, r.d + r.v * dt);
        r.best = Math.max(r.best, r.d);
        if (ox.st === OX.look && r.v > STATUE.still) {
          r.stun = STATUE.stun;
          r.falls++;
          ox.caught++;
        } else if (r.d >= dist && !over) {
          over = 2;
          first = r.id;
        }
      }
      if (!over && t >= duration) over = 1;
      if (over) end = STATUE.reveal;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = { [oxId]: [ox.st, r2(ox.k), 0, ox.st, ox.caught] };
      rs.forEach((r) => (p[r.id] = [r3(r.d / dist), r2(r.v), r.falls, r.stun > 0 ? 2 : r.v > STATUE.still ? 1 : 0, r3(r.best / dist)]));
      return { t: Math.round(t), p, w: [over, ox.st, r2(ox.k), r2(Math.max(0, ox.rest)), first ? rs.findIndex((r) => r.id === first) : -1] };
    },
    done: () => over > 0 && end <= 0,
    /** Ochs gewinnt 2000 + Erwischte, verliert 1000 + Erwischte; Läufer gewinnen 3000 (am Pokal 3999), sonst ihre Strecke in % */
    scores() {
      const out: Record<string, number> = { [oxId]: (over === 2 ? 1000 : 2000) + Math.min(999, ox.caught) };
      for (const r of rs) out[r.id] = r.id === first ? 3999 : (over === 2 ? 3000 : 0) + Math.round((r.best / dist) * 100);
      return out;
    },
  };
}
