import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Maulwurf-Jagd (Einer gegen alle): Die Maulwürfe tauchen aus 9 Löchern auf und sammeln
 * Konfetti, solange sie oben sind. Der mit dem Hammer haut auf ein Loch: Der Schatten
 * warnt kurz vorher. Wer getroffen wird, ist kurz benommen und verliert Konfetti.
 * Schaffen die Maulwürfe zusammen das Ziel, gewinnen sie, sonst der Hammer.
 */
export const MOLE = {
  /** Abstand der Löcher (3×3) */
  gap: 2.3,
  /** so lange zeigt der Schatten, wo der Hammer gleich landet */
  windup: 0.46,
  recover: 0.3,
  /** Wechsel in ein anderes Loch (unterirdisch) */
  travel: 0.35,
  pop: 0.12,
  stun: 2.2,
  /** Punkte pro Sekunde oben, Verlust beim Treffer */
  rate: 3,
  loss: 4,
  /** Ziel pro Maulwurf (wird mit der Anzahl multipliziert) */
  goalPer: 40,
  duration: 35000,
};

export const holePos = (i: number): [number, number] => [((i % 3) - 1) * MOLE.gap, (Math.floor(i / 3) - 1) * MOLE.gap];

/** Eingabe der Maulwürfe: Loch 0..8 und oben/unten (alles klein, wegen der Längenbegrenzung) */
export const moleInput = (hole: number, up: boolean): RtInput => ({ x: (hole + 1) / 10, y: up ? 0.3 : -0.3, b: false });
/** Eingabe des Hammers: Loch und laufende Nummer des Schlags */
export const hammerInput = (hole: number, seq: number): RtInput => ({ x: (hole + 1) / 10, y: (seq % 50) / 100, b: true });

const BOT: Record<Difficulty, { react: number; duck: number; aim: number; greedy: number }> = {
  easy: { react: 0.55, duck: 0.3, aim: 0.6, greedy: 0.7 },
  medium: { react: 0.36, duck: 0.55, aim: 0.8, greedy: 0.55 },
  hard: { react: 0.24, duck: 0.7, aim: 0.95, greedy: 0.45 },
};

interface Mole {
  id: string;
  hole: number;
  /** 0 = unten, 1 = oben, 2 = benommen, 3 = unterwegs */
  st: number;
  timer: number;
  pts: number;
  want: number;
  wantUp: boolean;
  think: number;
}

export function moleSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const hammerId = teams[0][0];
  const moles: Mole[] = teams
    .slice(1)
    .flat()
    .map((id, i) => ({ id, hole: [0, 2, 6, 8, 4][i % 5], st: 0, timer: 0, pts: 0, want: [0, 2, 6, 8, 4][i % 5], wantUp: false, think: 0.6 + i * 0.2 }));
  const goal = MOLE.goalPer * moles.length;
  // Hammer: 0 = bereit, 1 = holt aus, 2 = erholt sich
  const ham = { hole: 4, st: 0, timer: 0, hits: 0, lastSeq: -1, slam: 0, think: 1, botHole: -1 };
  let t = 0;
  let total = 0;
  let won = false;

  const occupied = (h: number, me: Mole) => moles.some((m) => m !== me && (m.hole === h || (m.st === 3 && m.want === h)));

  function botMole(m: Mole, dt: number) {
    const P = BOT[diffs[m.id] ?? 'medium'];
    m.think -= dt;
    // Schatten über mir? Abtauchen (mit Reaktionszeit)
    if (ham.st === 1 && ham.hole === m.hole && m.st === 1 && m.wantUp) {
      if (ham.timer < MOLE.windup - P.react * 0.6 && rng.chance(P.duck * dt * 8)) {
        m.wantUp = false;
        m.think = 0.4 + rng.next() * 0.5;
        // manchmal gleich das Loch wechseln
        if (rng.chance(0.5)) {
          const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((h) => h !== m.hole && h !== ham.hole && !occupied(h, m));
          if (free.length) m.want = rng.pick(free);
        }
      }
      return;
    }
    if (m.think > 0) return;
    m.think = P.react + rng.next() * 0.6;
    if (m.st === 1 && rng.chance((1 - P.greedy) * 0.3)) m.wantUp = false;
    else if (m.st !== 2) m.wantUp = true;
    // ab und zu umziehen, weg vom Hammer
    const near = Math.hypot(holePos(m.hole)[0] - holePos(ham.hole)[0], holePos(m.hole)[1] - holePos(ham.hole)[1]);
    if (rng.chance(near < 0.1 ? 0.6 : 0.12)) {
      const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((h) => h !== ham.hole && !occupied(h, m));
      if (free.length) m.want = rng.pick(free);
    }
  }

  function botHammer(dt: number) {
    const P = BOT[diffs[hammerId] ?? 'medium'];
    ham.think -= dt;
    if (ham.st !== 0 || ham.think > 0) return -1;
    ham.think = P.react * (0.5 + rng.next());
    const up = moles.filter((m) => m.st === 1);
    if (!up.length) return rng.chance(0.3) ? rng.int(0, 8) : -1;
    const tg = rng.pick(up);
    if (rng.chance(P.aim)) return tg.hole;
    const n = [tg.hole - 1, tg.hole + 1, tg.hole - 3, tg.hole + 3].filter((h) => h >= 0 && h <= 8);
    return rng.pick(n);
  }

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      // Hammer
      let swing = -1;
      if (bots.has(hammerId)) swing = botHammer(dt);
      else {
        const inp = inputs[hammerId];
        if (inp?.b) {
          const seq = Math.round(inp.y * 100);
          const h = Math.round(inp.x * 10) - 1;
          if (seq !== ham.lastSeq && h >= 0 && h <= 8 && ham.st === 0) {
            ham.lastSeq = seq;
            swing = h;
          }
        }
      }
      ham.slam = Math.max(0, ham.slam - dt);
      if (ham.st === 0 && swing >= 0) {
        ham.hole = swing;
        ham.st = 1;
        ham.timer = MOLE.windup;
      } else if (ham.st === 1) {
        ham.timer -= dt;
        if (ham.timer <= 0) {
          // Zack!
          ham.slam = 0.25;
          for (const m of moles)
            if (m.hole === ham.hole && (m.st === 1 || (m.st === 0 && m.wantUp && m.timer > 0))) {
              m.st = 2;
              m.timer = MOLE.stun;
              m.pts = Math.max(0, m.pts - MOLE.loss);
              ham.hits++;
            }
          ham.st = 2;
          ham.timer = MOLE.recover;
        }
      } else if (ham.st === 2) {
        ham.timer -= dt;
        if (ham.timer <= 0) ham.st = 0;
      }
      // Maulwürfe
      for (const m of moles) {
        if (bots.has(m.id)) botMole(m, dt);
        else {
          const inp = inputs[m.id];
          if (inp) {
            const h = Math.round(inp.x * 10) - 1;
            if (h >= 0 && h <= 8) m.want = h;
            m.wantUp = inp.y > 0;
          }
        }
        if (m.st === 2) {
          m.timer -= dt;
          if (m.timer <= 0) {
            m.st = 0;
            m.timer = 0;
          }
          continue;
        }
        if (m.st === 3) {
          m.timer -= dt;
          if (m.timer <= 0) {
            m.hole = m.want;
            m.st = 0;
            m.timer = 0;
          }
          continue;
        }
        if (m.want !== m.hole && !occupied(m.want, m)) {
          m.st = 3;
          m.timer = MOLE.travel;
          continue;
        }
        if (m.st === 0 && m.wantUp) {
          // kurz hochkommen, dann oben
          m.timer += dt;
          if (m.timer >= MOLE.pop) {
            m.st = 1;
            m.timer = 0;
          }
        } else if (m.st === 1 && !m.wantUp) {
          m.st = 0;
          m.timer = 0;
        }
        if (m.st === 1 && t > 1000) {
          m.pts += MOLE.rate * dt;
        }
      }
      total = moles.reduce((s, m) => s + m.pts, 0);
      if (total >= goal) won = true;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      const [hx, hz] = holePos(ham.hole);
      p[hammerId] = [hx, hz, ham.hits, ham.st, r2(ham.st === 1 ? 1 - ham.timer / MOLE.windup : ham.slam > 0 ? 1 : 0)];
      for (const m of moles) {
        const [x, z] = holePos(m.st === 3 ? m.want : m.hole);
        p[m.id] = [x, z, m.hole, m.st, r2(m.pts)];
      }
      return { t: Math.round(t), p, w: [r2(Math.min(total, goal)), goal, ham.hits, ham.hole, ham.slam > 0 ? 1 : 0] };
    },
    done() {
      return won || t >= duration;
    },
    /**
     * Wertung (die Tausender sagen Rolle und Ausgang, damit die Anzeige es erklären kann):
     * Maulwürfe gewinnen 3000 + Konfetti, verlieren: Konfetti; Hammer gewinnt 2000 + Treffer, verliert 1000 + Treffer.
     */
    scores() {
      const out: Record<string, number> = { [hammerId]: (won ? 1000 : 2000) + Math.min(999, ham.hits) };
      for (const m of moles) out[m.id] = (won ? 3000 : 0) + Math.min(999, Math.round(m.pts));
      return out;
    },
  };
}
