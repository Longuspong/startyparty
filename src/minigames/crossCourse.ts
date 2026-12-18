import type { Rng } from '../core/rng';

/**
 * Hüpf-Parcours: Strecke und Bewegung aller Fahrzeuge und Schwimmteile.
 * Alles hängt nur vom Seed und der Spielzeit ab: Jedes Handy berechnet dieselbe Welt.
 */
export const CROSS = { rows: 26, duration: 40000, cols: 4, wrap: 9 };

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
