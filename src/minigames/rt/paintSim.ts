import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import { r2, type RtSim, type RtSnap } from './types';

/**
 * Klecks-Duell (1 gegen 1): Zwei laufen über ein großes Blatt und malen mit den Füßen. Alles darf übermalt werden.
 * Wer mit seiner Farbe eine Fläche ganz umrundet, füllt sie aus. Der Blattrand zählt nicht als Linie.
 * Das Blatt ist ein Raster. Der Host schickt es ein paar Mal pro Sekunde, dazwischen malt das Handy selbst weiter.
 */
export const PAINT = {
  cols: 27,
  rows: 46,
  cell: 0.25,
  /** Halbmesser der Farbspur */
  brush: 0.43,
  speed: 3.35,
  duration: 40000,
  /** Nur jeder so vielte Schnappschuss trägt das ganze Blatt */
  every: 6,
};
export const PW_ = PAINT.cols * PAINT.cell / 2;
export const PD_ = PAINT.rows * PAINT.cell / 2;
/** w: Anteil Spieler 0, Anteil Spieler 1 (Prozent), Zahl der Füllungen, wer zuletzt füllte, wie viele Felder, dann das gepackte Blatt */
export const PTW = { a: 0, b: 1, fills: 2, who: 3, size: 4, head: 5 } as const;

const PACK = 18;
export function packCells(c: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < c.length; i += PACK) {
    let v = 0;
    for (let k = Math.min(c.length, i + PACK) - 1; k >= i; k--) v = v * 3 + c[k];
    out.push(v);
  }
  return out;
}
export function unpackCells(w: number[], from: number, c: Uint8Array) {
  for (let i = 0, j = from; i < c.length; i += PACK, j++) {
    let v = w[j];
    for (let k = i; k < Math.min(c.length, i + PACK); k++) {
      c[k] = v % 3;
      v = Math.floor(v / 3);
    }
  }
}

/** Farbe an eine Stelle setzen (who = 1 oder 2). Rückgabe: Hat sich etwas geändert? */
export function stamp(c: Uint8Array, x: number, z: number, who: number) {
  const { cols, rows, cell, brush } = PAINT;
  const cx = (x + PW_) / cell - 0.5;
  const cz = (z + PD_) / cell - 0.5;
  const r = brush / cell;
  let ch = false;
  for (let j = Math.max(0, Math.ceil(cz - r)); j <= Math.min(rows - 1, Math.floor(cz + r)); j++)
    for (let i = Math.max(0, Math.ceil(cx - r)); i <= Math.min(cols - 1, Math.floor(cx + r)); i++) {
      if ((i - cx) ** 2 + (j - cz) ** 2 > r * r || c[j * cols + i] === who) continue;
      c[j * cols + i] = who;
      ch = true;
    }
  return ch;
}

/** Alles füllen, was die eigene Farbe umschließt. Rückgabe: Zahl der neuen Felder */
export function fillLoops(c: Uint8Array, who: number) {
  const { cols, rows } = PAINT;
  const out = new Uint8Array(c.length);
  const stack: number[] = [];
  const add = (i: number, j: number) => {
    const k = j * cols + i;
    if (i < 0 || j < 0 || i >= cols || j >= rows || out[k] || c[k] === who) return;
    out[k] = 1;
    stack.push(k);
  };
  for (let i = 0; i < cols; i++) {
    add(i, 0);
    add(i, rows - 1);
  }
  for (let j = 0; j < rows; j++) {
    add(0, j);
    add(cols - 1, j);
  }
  while (stack.length) {
    const k = stack.pop()!;
    const i = k % cols;
    const j = (k - i) / cols;
    add(i + 1, j);
    add(i - 1, j);
    add(i, j + 1);
    add(i, j - 1);
  }
  let n = 0;
  for (let k = 0; k < c.length; k++)
    if (!out[k] && c[k] !== who) {
      c[k] = who;
      n++;
    }
  return n;
}

export function paintSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.map((x) => x[0]);
  const cells = new Uint8Array(PAINT.cols * PAINT.rows);
  // Spieler 0 startet unten, Spieler 1 oben
  const f = ids.map((_, i) => ({ x: i ? 1.6 : -1.6, z: i ? -PD_ + 1.4 : PD_ - 1.4, a: i ? 0 : Math.PI, go: false, path: [] as [number, number][] }));
  f.forEach((k, i) => stamp(cells, k.x, k.z, i + 1));
  let t = 0;
  let tick = 0;
  /** Wann das ganze Blatt zuletzt mitging */
  let sent = -PAINT.every;
  let fills = 0;
  let who = 0;
  let size = 0;
  const pct = () => {
    const n = [0, 0, 0];
    for (const v of cells) n[v]++;
    return [n[1], n[2]].map((v) => Math.round((v / cells.length) * 1000) / 10);
  };
  /** Rundweg für einen Bot: ein Rechteck, das viel fremde oder leere Fläche für wenig Weg bringt */
  const plan = (i: number) => {
    const D = diffs[ids[i]] ?? 'medium';
    const me = f[i];
    let best: [number, number][] = [];
    let bv = -1;
    for (let n = 0; n < bySkill(D, 2, 7, 16); n++) {
      const w = 1.1 + rng.next() * bySkill(D, 1.4, 2.6, 3.4);
      const h = 1.1 + rng.next() * bySkill(D, 1.6, 3.2, 4.2);
      const sx = rng.chance(0.5) ? 1 : -1;
      const sz = rng.chance(0.5) ? 1 : -1;
      const x1 = Math.max(-PW_ + 0.3, Math.min(PW_ - 0.3, me.x + sx * w));
      const z1 = Math.max(-PD_ + 0.3, Math.min(PD_ - 0.3, me.z + sz * h));
      const [a, b, c, d] = [Math.min(me.x, x1), Math.max(me.x, x1), Math.min(me.z, z1), Math.max(me.z, z1)];
      if (b - a < 0.9 || d - c < 0.9) continue;
      let gain = 0;
      for (let z = c; z <= d; z += PAINT.cell) for (let x = a; x <= b; x += PAINT.cell) if (cells[Math.floor((z + PD_) / PAINT.cell) * PAINT.cols + Math.floor((x + PW_) / PAINT.cell)] !== i + 1) gain++;
      const v = gain / (b - a + (d - c) + 1.2);
      if (v > bv) {
        bv = v;
        best = rng.chance(0.5) ? [[x1, me.z], [x1, z1], [me.x, z1], [me.x, me.z]] : [[me.x, z1], [x1, z1], [x1, me.z], [me.x, me.z]];
      }
    }
    // Nichts Lohnendes in der Nähe: woanders hinlaufen
    me.path = bv > 1.2 ? best : [[(rng.next() - 0.5) * 2 * (PW_ - 0.6), (rng.next() - 0.5) * 2 * (PD_ - 0.6)]];
  };

  return {
    step(dt, inputs, bots) {
      if (t >= duration) return;
      t += dt * 1000;
      tick++;
      const order = tick % 2 ? [0, 1] : [1, 0];
      for (const i of order) {
        const me = f[i];
        let x = 0;
        let y = 0;
        let sp = PAINT.speed;
        if (bots.has(ids[i])) {
          sp *= bySkill(diffs[ids[i]] ?? 'medium', 0.72, 0.86, 0.96);
          if (!me.path.length) plan(i);
          const [px, pz] = me.path[0];
          const l = Math.hypot(px - me.x, pz - me.z);
          if (l < 0.12) me.path.shift();
          else [x, y] = [(px - me.x) / l, -(pz - me.z) / l];
        } else {
          x = inputs[ids[i]]?.x ?? 0;
          y = inputs[ids[i]]?.y ?? 0;
          // Etwas ziehen reicht für volles Tempo
          const l = Math.hypot(x, y);
          if (l < 0.18) x = y = 0;
          else [x, y] = [x / Math.max(l, 0.55), y / Math.max(l, 0.55)];
        }
        me.go = x !== 0 || y !== 0;
        if (!me.go) continue;
        me.x = Math.max(-PW_ + 0.1, Math.min(PW_ - 0.1, me.x + x * sp * dt));
        me.z = Math.max(-PD_ + 0.1, Math.min(PD_ - 0.1, me.z - y * sp * dt));
        me.a = Math.atan2(x, -y);
        if (!stamp(cells, me.x, me.z, i + 1)) continue;
        const n = fillLoops(cells, i + 1);
        // Einzelne Krümel in den Rundungen sind keine Füllung
        if (n > 5) {
          fills++;
          who = i;
          size = n;
        }
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [r2(f[i].x), r2(f[i].z), r2(f[i].a), f[i].go ? 1 : 0, 0]));
      const w = [...pct(), fills, who, size];
      if (tick - sent >= PAINT.every || t >= duration) {
        sent = tick;
        w.push(...packCells(cells));
      }
      return { t: Math.round(t), p, w };
    },
    done: () => t >= duration,
    scores: () => {
      const v = pct();
      return Object.fromEntries(ids.map((id, i) => [id, v[i]]));
    },
  };
}
