import type { Difficulty } from '../../core/types';
import { makeRng, type Rng } from '../../core/rng';
import { BOT_SKILL, r2, type RtInput, type RtSim, type RtSnap } from './types';

/**
 * Kurbel-Express als Gleisleger (2 gegen 2): Pro Team legt einer (der Bauer) Schienen,
 * der andere kurbelt den Wagen darüber. Der Wagen fährt nur auf gelegten Schienen.
 * Zu schnell in eine Kurve = der Wagen springt aus den Schienen. Wer zuerst im Ziel ist, gewinnt.
 *
 * Spielfeld pro Team: ein Gitter mit CRANK.cols Spalten und CRANK.rows Reihen (Richtung -z),
 * darin Felsen, Bäume und Teiche. Der Bauer hat drei Karten (gerade, Kurve links, Kurve rechts)
 * und legt mit einer Karte das nächste Stück an das Ende der Strecke. Stücke, die in eine
 * Sackgasse führen würden, lassen sich gar nicht erst legen.
 *
 * Eingabe Bauer (Zustand, kein Ereignis – verlorene Pakete schaden nicht):
 *   x = Anzahl gelegter Stücke / 100, y = 0.2/0.4/0.6 für Karte 1/2/3
 *   oder x = Anzahl Tausch-Vorgänge / 100, y = 0.8 für "Karten tauschen".
 * Eingabe Kurbler: x = Kurbeltempo 0..1.
 */

export const CRANK = {
  cols: 5,
  rows: 24,
  cell: 1.6,
  /** Abstand der beiden Spielfelder (Mitte zu Mitte) */
  lane: 10,
  /** Höchsttempo des Wagens (Stücke pro Sekunde) */
  cart: 2.4,
  /** schneller als das in einer Kurve = raus aus den Schienen */
  curve: 1.45,
  derail: 1.3,
  /** höchstens so viele Stücke vor dem Wagen */
  lead: 9,
  swapCd: 0.8,
  maxPieces: 64,
};

/** Richtungen: 0 = vorwärts (-z), 1 = rechts (+x), 2 = links (-x) */
export type Dir = 0 | 1 | 2;
const DX = [0, 1, -1];
const DR = [1, 0, 0];
/** Karten: 0 = gerade, 1 = Kurve links, 2 = Kurve rechts */
export type Card = 0 | 1 | 2;
export const CARD_NAME = ['Gerade', 'Kurve links', 'Kurve rechts'];

/** Neue Richtung nach einer Karte (-1 = ginge rückwärts, nicht erlaubt) */
export function turn(h: Dir, c: Card): Dir | -1 {
  if (c === 0) return h;
  if (h === 0) return c === 1 ? 2 : 1;
  if (h === 1) return c === 1 ? 0 : -1;
  return c === 2 ? 0 : -1;
}

export type Cell = 0 | 1 | 2 | 3; // frei, Fels, Baum, Teich
export interface CrankCourse {
  grid: Cell[][]; // grid[row][col]
  drivers: string[];
  helpers: string[][];
}

/** Ende der Strecke: letztes Stück liegt in (c, r) und zeigt in Richtung h */
export interface End {
  c: number;
  r: number;
  h: Dir;
}
export const START: End = { c: 2, r: 0, h: 0 };

const key = (c: number, r: number, h: number) => (r * 8 + c) * 3 + h;

/** Kürzeste Zahl weiterer Stücke bis ins Ziel (Infinity = Sackgasse). Ziel = vorne über die letzte Reihe hinaus. */
export function distToGoal(grid: Cell[][], e: End, memo = new Map<number, number>()): number {
  const k = key(e.c, e.r, e.h);
  const m = memo.get(k);
  if (m !== undefined) return m;
  memo.set(k, Infinity);
  const nc = e.c + DX[e.h];
  const nr = e.r + DR[e.h];
  let best = Infinity;
  if (nr >= CRANK.rows) best = 0;
  else if (nc >= 0 && nc < CRANK.cols && grid[nr][nc] === 0) {
    for (const cd of [0, 1, 2] as Card[]) {
      const h = turn(e.h, cd);
      if (h < 0) continue;
      best = Math.min(best, 1 + distToGoal(grid, { c: nc, r: nr, h: h as Dir }, memo));
    }
  }
  memo.set(k, best);
  return best;
}

/** Wohin eine Karte das Ende verschiebt, oder null, wenn sie nicht passt (blockiert, Rand, Sackgasse) */
export function place(grid: Cell[][], e: End, cd: Card): End | null {
  const nr = e.r + DR[e.h];
  const nc = e.c + DX[e.h];
  if (nr >= CRANK.rows) return null;
  if (nc < 0 || nc >= CRANK.cols || grid[nr][nc] !== 0) return null;
  const h = turn(e.h, cd);
  if (h < 0) return null;
  const n: End = { c: nc, r: nr, h: h as Dir };
  return distToGoal(grid, n) < Infinity ? n : null;
}

/** Ist die Strecke fertig (letztes Stück zeigt über die letzte Reihe hinaus)? */
export const finished = (e: End) => e.h === 0 && e.r === CRANK.rows - 1;

/** Ein gelegtes Stück: Zelle, Eingangs- und Ausgangsrichtung */
export interface Piece {
  c: number;
  r: number;
  din: Dir;
  dout: Dir;
}
/** Strecke aus den Kartenfolgen nachbauen (das erste Stück ist das Startstück) */
export function buildTrack(cards: Card[]): { pieces: Piece[]; end: End } {
  const pieces: Piece[] = [{ c: START.c, r: START.r, din: 0, dout: 0 }];
  let e: End = { ...START };
  for (let i = 1; i < cards.length; i++) {
    const nc = e.c + DX[e.h];
    const nr = e.r + DR[e.h];
    const h = turn(e.h, cards[i]) as Dir;
    pieces.push({ c: nc, r: nr, din: e.h, dout: h });
    e = { c: nc, r: nr, h };
  }
  return { pieces, end: e };
}

/** Weltposition einer Zelle (Mitte) */
export const cellPos = (team: number, c: number, r: number): [number, number] => [
  (team === 0 ? -CRANK.lane / 2 : CRANK.lane / 2) + (c - (CRANK.cols - 1) / 2) * CRANK.cell,
  -(r + 0.5) * CRANK.cell,
];
const vec = (h: Dir): [number, number] => [DX[h], -DR[h]];

/** Punkt und Fahrtrichtung auf der Strecke (s in Stücken) */
export function trackAt(team: number, pieces: Piece[], s: number): { x: number; z: number; face: number } {
  const i = Math.max(0, Math.min(pieces.length - 1, Math.floor(s)));
  const f = Math.max(0, Math.min(1, s - i));
  const p = pieces[i];
  const [cx, cz] = cellPos(team, p.c, p.r);
  const h = CRANK.cell / 2;
  const [ix, iz] = vec(p.din);
  const [ox, oz] = vec(p.dout);
  const p0x = cx - ix * h;
  const p0z = cz - iz * h;
  const p1x = cx + ox * h;
  const p1z = cz + oz * h;
  // Quadratische Kurve mit der Zellmitte als Kontrollpunkt (gerade Stücke werden zur Linie)
  const a = (1 - f) * (1 - f);
  const b = 2 * f * (1 - f);
  const c = f * f;
  const x = a * p0x + b * cx + c * p1x;
  const z = a * p0z + b * cz + c * p1z;
  const dx = 2 * (1 - f) * (cx - p0x) + 2 * f * (p1x - cx);
  const dz = 2 * (1 - f) * (cz - p0z) + 2 * f * (p1z - cz);
  return { x, z, face: Math.atan2(dx, dz) };
}

/** Strecke und Rollen: auf allen Geräten gleich, weil der Seed gleich ist (muss als Erstes gezogen werden) */
export function crankCourse(rng: Rng, teams: string[][]): CrankCourse {
  let grid: Cell[][] = [];
  for (let tries = 0; tries < 50; tries++) {
    grid = Array.from({ length: CRANK.rows }, () => Array<Cell>(CRANK.cols).fill(0));
    for (let r = 2; r < CRANK.rows - 1; r++) {
      if (!rng.chance(0.72)) continue;
      const n = rng.chance(0.35) ? 2 : 1;
      for (let k = 0; k < n; k++) grid[r][rng.int(0, CRANK.cols - 1)] = (1 + rng.int(0, 2)) as Cell;
    }
    // Teiche gern zwei Felder breit
    for (let r = 2; r < CRANK.rows - 1; r++)
      for (let c = 0; c < CRANK.cols - 1; c++) if (grid[r][c] === 3 && rng.chance(0.4)) grid[r][c + 1] = 3;
    if (distToGoal(grid, START) < Infinity && distToGoal(grid, START) <= CRANK.rows + 8) break;
  }
  const drivers = teams.map((t) => t[rng.int(0, t.length - 1)]);
  const helpers = teams.map((t, i) => (t.length === 1 ? [`_h${i}`] : []));
  return { grid, drivers, helpers };
}

/** Aufbau des Zusatz-Arrays im Schnappschuss */
export const W = {
  /** pro Team ein Block: [gelegt, Karte1, Karte2, Karte3, Tausch-Zähler, Stück 0..maxPieces-1] */
  block: 5 + CRANK.maxPieces,
  start: (nT: number, team: number) => nT + team * (5 + CRANK.maxPieces),
};

interface Team {
  cards: Card[];
  end: End;
  hand: Card[];
  swaps: number;
  swapCd: number;
  deck: Rng;
  pieces: Piece[];
  // Wagen
  driver: string;
  s: number;
  v: number;
  bump: number;
  phase: number;
  fin: number;
  botRate: number;
  think: number;
  // Bauer
  builder: string;
  next: number;
  act: number;
}

export function crankSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const course = crankCourse(rng, teams);
  const { grid } = course;
  const T: Team[] = teams.map((tm, i) => {
    const builder = tm.find((id) => id !== course.drivers[i]) ?? course.helpers[i][0];
    const t: Team = {
      cards: [0],
      end: { ...START },
      hand: [],
      swaps: 0,
      swapCd: 0,
      deck: makeRng(1),
      pieces: buildTrack([0]).pieces,
      driver: course.drivers[i],
      s: 0,
      v: 0,
      bump: 0,
      phase: 0,
      fin: 0,
      botRate: 0,
      think: 0,
      builder,
      next: 0.8,
      act: 0,
    };
    return t;
  });
  // Beide Teams ziehen dieselben Karten (fair)
  const deckSeed = rng.int(1, 1e9);
  for (const t of T) t.deck = makeRng(deckSeed);
  const draw = (t: Team): Card => {
    const v = t.deck.next();
    return (v < 0.44 ? 0 : v < 0.72 ? 1 : 2) as Card;
  };
  /** Mindestens eine Karte auf der Hand muss passen, sonst wird die zuletzt gezogene ersetzt */
  const ensurePlayable = (t: Team, slot: number) => {
    if (finished(t.end)) return;
    if (t.hand.some((c) => place(grid, t.end, c))) return;
    for (const c of [0, 1, 2] as Card[])
      if (place(grid, t.end, c)) {
        t.hand[slot] = c;
        return;
      }
  };
  for (const t of T) {
    t.hand = [draw(t), draw(t), draw(t)];
    ensurePlayable(t, 2);
  }
  let time = 0;
  const isBot = (id: string, bots: Set<string>) => bots.has(id) || id.startsWith('_h');
  const diffOf = (id: string): Difficulty => (id.startsWith('_h') ? 'medium' : (diffs[id] ?? 'medium'));

  const lay = (t: Team, slot: number) => {
    if (finished(t.end) || t.cards.length >= CRANK.maxPieces) return false;
    if (t.cards.length - t.s > CRANK.lead) return false;
    const cd = t.hand[slot];
    const n = place(grid, t.end, cd);
    if (!n) return false;
    t.cards.push(cd);
    t.end = n;
    t.pieces = buildTrack(t.cards).pieces;
    t.hand[slot] = draw(t);
    ensurePlayable(t, slot);
    t.act = 0.3;
    return true;
  };
  const swap = (t: Team) => {
    if (t.swapCd > 0 || finished(t.end)) return false;
    t.hand = [draw(t), draw(t), draw(t)];
    ensurePlayable(t, 2);
    t.swaps++;
    t.swapCd = CRANK.swapCd;
    return true;
  };

  function botBuild(t: Team, dt: number) {
    t.next -= dt;
    if (t.next > 0 || finished(t.end)) return;
    const d = diffOf(t.builder);
    const base = d === 'hard' ? 0.5 : d === 'easy' ? 1.05 : 0.72;
    t.next = base * (0.8 + rng.next() * 0.4);
    if (t.cards.length - t.s > CRANK.lead) return;
    // Karte auf dem kürzesten Weg; sonst eine, die nur wenig Umweg macht; sonst tauschen
    let best = -1;
    let bestD = Infinity;
    t.hand.forEach((c, i) => {
      const n = place(grid, t.end, c);
      if (!n) return;
      const dd = distToGoal(grid, n) + (rng.chance(d === 'easy' ? 0.25 : d === 'medium' ? 0.1 : 0.03) ? 2 : 0);
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    });
    const opt = distToGoal(grid, t.end) - 1;
    if (best >= 0 && (bestD <= opt + 2 || t.swapCd > 0)) lay(t, best);
    else if (!swap(t) && best >= 0) lay(t, best);
  }

  /** Nächste Kurve vor dem Wagen (Abstand in Stücken), oder Infinity */
  const curveAhead = (t: Team) => {
    for (let i = Math.max(0, Math.floor(t.s)); i < t.pieces.length; i++) {
      const p = t.pieces[i];
      if (p.din !== p.dout) return Math.max(0, i - t.s);
    }
    return Infinity;
  };
  function botCart(t: Team, dt: number) {
    const sk = BOT_SKILL[diffOf(t.driver)];
    t.think -= dt;
    if (t.think > 0) return;
    t.think = sk.react * (0.6 + rng.next() * 0.6);
    let target = CRANK.cart * sk.speed * (0.9 + rng.next() * 0.1);
    const dc = curveAhead(t);
    // vor Kurven abbremsen (leichte Bots vergessen das manchmal)
    if (dc < 1.3 && !rng.chance(sk.noise * 0.25)) target = Math.min(target, CRANK.curve * (0.78 + rng.next() * 0.12));
    const left = t.pieces.length - t.s;
    if (left < 1.5) target = Math.min(target, left * 1.4);
    t.botRate = Math.max(0, Math.min(1, target / CRANK.cart));
  }

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      time += dt * 1000;
      for (const t of T) {
        t.swapCd = Math.max(0, t.swapCd - dt);
        t.act = Math.max(0, t.act - dt);
        // Bauer
        if (isBot(t.builder, bots)) botBuild(t, dt);
        else {
          const inp = inputs[t.builder];
          if (inp) {
            const n = Math.round(inp.x * 100);
            const y = inp.y;
            if (y > 0.7) {
              if (n === t.swaps) swap(t);
            } else if (y > 0.1 && n === t.cards.length) lay(t, Math.max(0, Math.min(2, Math.round(y / 0.2) - 1)));
          }
        }
        // Wagen
        if (t.fin) continue;
        let rate: number;
        if (isBot(t.driver, bots)) {
          botCart(t, dt);
          rate = t.botRate;
        } else rate = Math.max(0, Math.min(1, inputs[t.driver]?.x ?? 0));
        t.bump = Math.max(0, t.bump - dt);
        const target = t.bump > 0 ? 0 : rate * CRANK.cart;
        t.v += (target - t.v) * (1 - Math.exp(-dt * (target > t.v ? 2.4 : 5)));
        t.phase += rate * dt * 14;
        let ns = t.s + t.v * dt;
        const end = t.pieces.length;
        // In der Kurve zu schnell? Raus aus den Schienen, zurück an den Anfang der Kurve
        const i = Math.floor(ns);
        const p = t.pieces[Math.min(i, end - 1)];
        if (p && p.din !== p.dout && ns - i > 0.15 && t.v > CRANK.curve) {
          t.bump = CRANK.derail;
          t.v = 0;
          ns = i;
        }
        if (ns >= end) {
          ns = end;
          t.v = 0;
          if (finished(t.end)) t.fin = time;
        }
        t.s = ns;
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      T.forEach((t, team) => {
        const a = trackAt(team, t.pieces, Math.min(t.s, t.pieces.length - 0.001));
        p[t.driver] = [r2(a.x), r2(a.z), r2(a.face), t.bump > 0 ? 1 : 0, r2(t.v)];
        // Bauer steht neben dem Feld, das als Nächstes belegt wird
        const e = t.end;
        const nc = Math.max(0, Math.min(CRANK.cols - 1, e.c + DX[e.h]));
        const nr = Math.min(CRANK.rows - 1, e.r + DR[e.h]);
        const [x, z] = cellPos(team, nc, nr);
        const side = nc >= CRANK.cols / 2 ? -0.55 : 0.55;
        p[t.builder] = [r2(x + side), r2(z + 0.5), Math.PI, finished(e) ? 1 : 0, t.act > 0 ? 1 : 0];
      });
      const w: number[] = T.map((t) => t.fin);
      for (const t of T) {
        const blk = Array<number>(W.block).fill(0);
        blk[0] = t.cards.length;
        blk[1] = t.hand[0];
        blk[2] = t.hand[1];
        blk[3] = t.hand[2];
        blk[4] = t.swaps;
        t.cards.forEach((c, i) => (blk[5 + i] = c));
        w.push(...blk);
      }
      return { t: Math.round(time), p, w };
    },
    done() {
      return T.every((t) => t.fin) || time >= duration;
    },
    /** Team im Ziel: 1000 + Restzeit/100. Sonst: geschaffte Meter. Beide im Team bekommen dasselbe. */
    scores() {
      const out: Record<string, number> = {};
      teams.forEach((tm, i) => {
        const t = T[i];
        const row = t.pieces[Math.min(t.pieces.length - 1, Math.floor(t.s))]?.r ?? 0;
        const v = t.fin ? 1000 + Math.round((duration - t.fin) / 100) : Math.round((row + (t.s % 1)) * CRANK.cell);
        for (const id of tm) out[id] = v;
      });
      return out;
    },
  };
}
