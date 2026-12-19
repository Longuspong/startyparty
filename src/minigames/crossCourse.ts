import { makeRng, type Rng } from '../core/rng';
import type { Difficulty, Player } from '../core/types';

/**
 * Hüpf-Parcours: Strecke und Bewegung aller Fahrzeuge und Schwimmteile.
 * Alles hängt nur vom Seed und der Spielzeit ab: Jedes Handy berechnet dieselbe Welt.
 */
export const CROSS = { rows: 26, duration: 40000, cols: 2, wrap: 9 };

export type RowKind = 'grass' | 'road' | 'river' | 'goal';
export interface Mover {
  /** Startposition (Mitte), Länge in Feldern */
  x0: number;
  len: number;
  /** Fass-Gruppe: taucht regelmäßig ab */
  sink?: { off: number };
}
export interface Row {
  kind: RowKind;
  /** Felder pro Sekunde (mit Richtung) */
  v: number;
  movers: Mover[];
  /** Grasreihe: blockierte Spalten (Bäume, Steine) */
  block: number[];
}

/** Fässer: Zyklus und wann sie unter Wasser sind */
export const SINK = { period: 4.2, warn: 2.6, down: 3.2 };

export function crossCourse(rng: Rng): Row[] {
  const rows: Row[] = [{ kind: 'grass', v: 0, movers: [], block: [] }];
  const grassRow = (): Row => {
    const block: number[] = [];
    // Bäume und Steine nur am Rand: Man soll geradeaus durchkommen, ohne die Bahn zu wechseln
    const n = rng.int(1, 3);
    for (let k = 0; k < n; k++) {
      const c = (rng.chance(0.5) ? -1 : 1) * rng.int(CROSS.cols + 1, CROSS.cols + 3);
      if (!block.includes(c)) block.push(c);
    }
    return { kind: 'grass', v: 0, movers: [], block };
  };
  let dir = rng.chance(0.5) ? 1 : -1;
  let lastKind: 'road' | 'river' | '' = '';
  while (rows.length < CROSS.rows) {
    // Abschnitt: Straße oder Fluss, danach eine sichere Wiese
    const kind: 'road' | 'river' = lastKind === 'road' ? (rng.chance(0.7) ? 'river' : 'road') : lastKind === 'river' ? 'road' : rng.chance(0.5) ? 'road' : 'river';
    lastKind = kind;
    const n = Math.min(CROSS.rows - rows.length, rng.int(2, 4));
    for (let k = 0; k < n; k++) {
      dir = -dir;
      const movers: Mover[] = [];
      if (kind === 'road') {
        const v = (1.6 + rng.next() * 2.4) * dir;
        let x = -CROSS.wrap + rng.next() * 2;
        while (x < CROSS.wrap - 2) {
          const len = rng.chance(0.25) ? 2 : 1;
          movers.push({ x0: x + len / 2, len });
          x += len + 2.6 + rng.next() * 3.2;
        }
        rows.push({ kind, v, movers, block: [] });
      } else {
        const v = (1.0 + rng.next() * 1.5) * dir;
        const barrels = rng.chance(0.35);
        let x = -CROSS.wrap + rng.next() * 1.5;
        while (x < CROSS.wrap - 2.5) {
          const len = barrels ? rng.int(2, 3) : rng.int(2, 4);
          movers.push({ x0: x + len / 2, len, sink: barrels ? { off: rng.next() * SINK.period } : undefined });
          x += len + 1.4 + rng.next() * 1.8;
        }
        rows.push({ kind, v, movers, block: [] });
      }
    }
    if (rows.length < CROSS.rows) rows.push(grassRow());
  }
  rows.push({ kind: 'goal', v: 0, movers: [], block: [] });
  return rows;
}

/** Position (Mitte) eines Fahrzeugs/Schwimmteils zur Zeit t (Sekunden), umlaufend */
export function moverX(row: Row, m: Mover, t: number) {
  const span = CROSS.wrap * 2;
  const x = m.x0 + row.v * t + CROSS.wrap;
  return (((x % span) + span) % span) - CROSS.wrap;
}

/** Abtauchen der Fässer: 0 = oben, 0..1 = wackelt (Warnung), 1 = unter Wasser */
export function sinkState(m: Mover, t: number) {
  if (!m.sink) return 0;
  const p = (t + m.sink.off) % SINK.period;
  if (p >= SINK.down) return 1;
  if (p >= SINK.warn) return (p - SINK.warn) / (SINK.down - SINK.warn);
  return 0;
}

/** Abstand auf dem Kreis (wegen des Umlaufens) */
export function wrapDist(a: number, b: number) {
  const span = CROSS.wrap * 2;
  let d = (a - b) % span;
  if (d > CROSS.wrap) d -= span;
  if (d < -CROSS.wrap) d += span;
  return d;
}

/** Auf welchem Schwimmteil steht man bei x? (null = im Wasser) */
export function platformAt(row: Row, x: number, t: number) {
  for (const m of row.movers) {
    if (sinkState(m, t) >= 1) continue;
    if (Math.abs(wrapDist(x, moverX(row, m, t))) <= m.len / 2 + 0.12) return m;
  }
  return null;
}

/** Wird man auf der Straße bei x angefahren? */
export function carHits(row: Row, x: number, t: number) {
  for (const m of row.movers) if (Math.abs(wrapDist(x, moverX(row, m, t))) < m.len / 2 + 0.32) return true;
  return false;
}

/** Wertung: im Ziel 1000 + Restzeit/100, sonst die weiteste Reihe */
export const crossScore = (row: number, finMs: number | null) =>
  finMs !== null && finMs <= CROSS.duration ? 1000 + Math.round((CROSS.duration - finMs) / 100) : Math.min(row, CROSS.rows);

// ---------- Feste Bahnen und Laufen (für Menschen und Bots gleich) ----------

export const HOP = 0.14;
export const STUN = 0.9;
/** So weit darf man auf einem Baumstamm von der eigenen Bahn abtreiben */
export const DRIFT_MAX = 3;
/** Bahnen: die beiden mittleren zuerst (für die Menschen), dann außen */
export const LANES = [-0.5, 0.5, -1.5, 1.5];

/** Bahn eines Spielers: Menschen zuerst (mittlere Bahnen), dann Bots; auf allen Geräten gleich */
export const laneOf = (id: string, ids: string[], players: Record<string, Pick<Player, 'bot'> | undefined>) => {
  const order = [...ids.filter((i) => !players[i]?.bot), ...ids.filter((i) => players[i]?.bot)];
  return LANES[Math.max(0, order.indexOf(id)) % LANES.length];
};

/** Menschen laufen frei auf ganzzahligen Spalten -FREE..FREE (Bots bleiben in ihrer Bahn) */
export const FREE = 4;
export type Dir4 = 'f' | 'b' | 'l' | 'r';

export type Runner = {
  row: number;
  x: number;
  lane: number;
  /** frei laufen (vor, zurück, zur Seite) statt fester Bahn */
  free?: boolean;
  hop: null | { fx: number; fr: number; tr: number; tx: number; t: number };
  stun: number;
  maxRow: number;
  fin: number | null;
};
export const newRunner = (lane: number, free = false): Runner => ({ row: 0, x: lane, lane, free, hop: null, stun: 0, maxRow: 0, fin: null });

/** Steht auf einer Wiese bei Spalte x ein Baum oder Stein? */
export const blockedAt = (rows: Row[], r: number, x: number) => {
  const row = rows[r];
  return (row.kind === 'grass' || row.kind === 'goal') && row.block.includes(Math.round(x));
};

const checkpoint = (rows: Row[], r: number) => {
  for (let k = r; k >= 0; k--) if (rows[k].kind === 'grass') return k;
  return 0;
};

/** Hüpfer nach vorn starten (immer zurück in die eigene Bahn). false = geht gerade nicht */
export const tryHop = (rows: Row[], R: Runner, t: number) => {
  if (R.hop || R.stun > 0 || R.fin !== null || t * 1000 > CROSS.duration || R.row >= rows.length - 1) return false;
  R.hop = { fx: R.x, fr: R.row, tr: R.row + 1, tx: R.lane, t: 0 };
  return true;
};

/** Freies Hüpfen (Menschen): vor, zurück, links, rechts. 'blocked' = Baum im Weg */
export const tryMove = (rows: Row[], R: Runner, d: Dir4, t: number): boolean | 'blocked' => {
  if (R.hop || R.stun > 0 || R.fin !== null || t * 1000 > CROSS.duration) return false;
  let tr = R.row;
  let tx = Math.round(R.x);
  if (d === 'f') tr++;
  else if (d === 'b') tr--;
  else tx += d === 'l' ? -1 : 1;
  if (tr < 0 || tr > rows.length - 1) return false;
  tx = Math.max(-FREE, Math.min(FREE, tx));
  if (tx === Math.round(R.x) && tr === R.row) return false;
  if (blockedAt(rows, tr, tx)) return 'blocked';
  R.hop = { fx: R.x, fr: R.row, tr, tx, t: 0 };
  return true;
};

export type RunEvent = 'car' | 'water' | 'land' | 'goal' | null;
const die = (rows: Row[], R: Runner, why: 'car' | 'water'): RunEvent => {
  R.hop = null;
  R.stun = STUN;
  R.row = checkpoint(rows, R.row);
  if (R.free) {
    // nächste freie Spalte auf der Wiese
    let x = Math.max(-FREE, Math.min(FREE, Math.round(R.x)));
    for (let d = 0; d <= FREE * 2 && blockedAt(rows, R.row, x); d++) x = Math.max(-FREE, Math.min(FREE, x + (d % 2 ? d : -d)));
    R.x = x;
  } else R.x = R.lane;
  return why;
};

/** Einen Zeitschritt weiter (t = Spielzeit in s am Anfang des Schritts) */
export const stepRunner = (rows: Row[], R: Runner, t: number, dt: number): RunEvent => {
  if (R.fin !== null) return null;
  if (R.stun > 0) {
    R.stun = Math.max(0, R.stun - dt);
    return null;
  }
  if (R.hop) {
    R.hop.t += dt / HOP;
    const k = Math.min(1, R.hop.t);
    R.x = R.hop.fx + (R.hop.tx - R.hop.fx) * k;
    if (k < 1) return null;
    const tl = t + dt;
    R.row = R.hop.tr;
    R.x = R.hop.tx;
    R.hop = null;
    const row = rows[R.row];
    if (row.kind === 'river' && !platformAt(row, R.x, tl)) return die(rows, R, 'water');
    if (row.kind === 'road' && carHits(row, R.x, tl)) return die(rows, R, 'car');
    if (R.row > R.maxRow) R.maxRow = R.row;
    if (row.kind === 'goal') {
      R.fin = Math.round(tl * 1000);
      return 'goal';
    }
    return 'land';
  }
  const row = rows[R.row];
  if (row.kind === 'river') {
    if (!platformAt(row, R.x, t)) return die(rows, R, 'water');
    R.x += row.v * dt;
    if (R.free ? Math.abs(R.x) > FREE + 0.6 : Math.abs(R.x - R.lane) > DRIFT_MAX) return die(rows, R, 'water');
  } else if (row.kind === 'road' && carHits(row, R.x, t)) return die(rows, R, 'car');
  return null;
};

export const runnerScore = (R: Runner) => crossScore(R.maxRow, R.fin);

/** Bot-Verstand: denkt in Abständen nach und hüpft, wenn es von dort einen sicheren Weg bis zur nächsten Wiese gibt */
const BOT = {
  easy: { think: 2.0, fast: 0.14, err: 0.05 },
  medium: { think: 1.5, fast: 0.1, err: 0.03 },
  hard: { think: 1.1, fast: 0.06, err: 0.015 },
};
export const BOT_DT = 1 / 30;
const H_TICKS = Math.ceil(HOP / BOT_DT - 1e-9);
/** Gibt es nach einer Landung in Reihe `row` zum Takt `tl` einen Weg bis zur nächsten Wiese? */
export const canReachSafe = (rows: Row[], lane: number, row: number, tl: number, horizon = 240) => {
  const end = Math.min(tl + horizon, Math.floor(CROSS.duration / 1000 / BOT_DT));
  let landed: number[] = [tl];
  for (let r = row; r < rows.length; r++) {
    const R = rows[r];
    if (R.kind === 'grass' || R.kind === 'goal') return landed.length > 0;
    const can = new Uint8Array(end + 1);
    for (const tb of landed) {
      if (tb > end) continue;
      if (R.kind === 'road') {
        for (let t = tb; t <= end; t++) {
          if (carHits(R, lane, t * BOT_DT)) break;
          if (can[t]) break;
          can[t] = 1;
        }
      } else {
        for (let t = tb; t <= end; t++) {
          const x = lane + R.v * (t - tb) * BOT_DT;
          if (!platformAt(R, x, t * BOT_DT) || Math.abs(x - lane) > DRIFT_MAX - 0.2) break;
          can[t] = 1;
        }
      }
    }
    const next: number[] = [];
    for (let t = 0; t <= end; t++) if (can[t] && t + H_TICKS <= end) next.push(t + H_TICKS);
    if (!next.length) return false;
    landed = next;
  }
  return landed.length > 0;
};
export type BotBrain = { R: Runner; t: number; next: number; rng: Rng; diff: Difficulty; ev: RunEvent };
export const newBot = (lane: number, diff: Difficulty, rng: Rng): BotBrain => ({ R: newRunner(lane), t: 0, next: 0.25, rng, diff, ev: null });
/** Bot bis zur Spielzeit `until` (s) in festen Schritten weiterrechnen */
export const advanceBot = (rows: Row[], b: BotBrain, until: number) => {
  const P = BOT[b.diff];
  while (b.t + BOT_DT <= until) {
    const R = b.R;
    if (!R.hop && R.stun <= 0 && R.fin === null && b.t >= b.next) {
      const calm = rows[R.row].kind === 'grass';
      const wait = (calm ? P.think : P.fast) * (0.7 + 0.6 * b.rng.next());
      b.next = b.t + wait;
      // Fehlerquote pro Sekunde (unabhängig davon, wie oft der Bot nachdenkt)
      const blunder = b.rng.next() < P.err * wait;
      const k = Math.round(b.t / BOT_DT);
      if ((blunder || canReachSafe(rows, R.lane, R.row + 1, k + H_TICKS)) && tryHop(rows, R, b.t)) {
        // nach dem Hüpfer: auf gefährlichen Reihen gleich wieder aufpassen
        const nk = rows[R.row + 1]?.kind;
        b.next = b.t + HOP + (nk === 'grass' ? P.think * (0.5 + 0.5 * b.rng.next()) : P.fast);
      }
    }
    const ev = stepRunner(rows, R, b.t, BOT_DT);
    if (ev === 'car' || ev === 'water') b.ev = ev;
    b.t += BOT_DT;
  }
  return b;
};
export const crossHash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const botRng = (seed: number, id: string) => makeRng((seed ^ crossHash(id)) >>> 0);
/** Ergebnis eines Bots (auch die Engine rechnet so, damit Anzeige und Wertung gleich sind) */
export const crossBotScore = (diff: Difficulty, seed: number, id: string, ids: string[], players: Record<string, Pick<Player, 'bot'> | undefined>) => {
  const rows = crossCourse(makeRng(seed));
  const b = newBot(laneOf(id, ids, players), diff, botRng(seed, id));
  // eine Sekunde weiter, damit ein laufender Hüpfer noch landet (neue Hüpfer gibt es nach Ablauf nicht)
  advanceBot(rows, b, CROSS.duration / 1000 + 1);
  return runnerScore(b.R);
};
