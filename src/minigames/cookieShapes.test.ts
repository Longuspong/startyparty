import { describe, expect, it } from 'vitest';
import { makeRng } from '../core/rng';
import { COOKIE, LoopCheck, SHAPES, cookieBot, cookieShape, type Pt } from './cookieShapes';

/** Fährt die Form ab (from bis to als Anteil), off versetzt die Linie; liefert den Anteil, bei dem sie als geschlossen gilt */
function drive(pts: Pt[], to: number, off = 0) {
  const loop = new LoopCheck(pts);
  const lines: Pt[][] = [[]];
  const n = pts.length;
  for (let k = 0; k < n * to * 4; k++) {
    const i = Math.floor(k / 4);
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    const f = (k % 4) / 4;
    const x = a[0] + (b[0] - a[0]) * f + off;
    const z = a[1] + (b[1] - a[1]) * f;
    const l = lines[0];
    const lp = l[l.length - 1];
    if (!lp || Math.hypot(lp[0] - x, lp[1] - z) >= 0.04) l.push([x, z]);
    if (loop.add(x, z, lines)) return k / 4 / n;
  }
  return null;
}

const shapes = new Map(Array.from({ length: 60 }, (_, i) => cookieShape(makeRng(i + 1))).map((s) => [s.name, s.pts]));

describe('Keks-Ausstecher: Linie trifft sich wieder', () => {
  it('kennt alle Formen', () => expect(shapes.size).toBe(SHAPES.length - 1));
  for (const [name, pts] of shapes) {
    it(`${name}: fertig nach einer Runde, auch wenn die Linie daneben liegt`, () => {
      for (const off of [0, 0.1, 0.2]) {
        const at = drive(pts, 1.05, off);
        expect(at).not.toBeNull();
        expect(at!).toBeGreaterThan(0.93);
      }
    });
    it(`${name}: nicht fertig bei 85 % der Runde`, () => expect(drive(pts, 0.85)).toBeNull());
  }
  it('Bots werden fertig, bevor die Zeit um ist', () => {
    for (const d of ['easy', 'medium', 'hard'] as const) {
      const runs = Array.from({ length: 40 }, (_, i) => cookieBot(d, i + 1, 'bot1'));
      // leichte Bots zeichnen so krumm, dass sich ihre Linie ganz selten nicht trifft
      expect(runs.filter((r) => r.fin < COOKIE.duration).length).toBeGreaterThanOrEqual(d === 'easy' ? 36 : 40);
      expect(runs.every((r) => r.score > 0)).toBe(true);
    }
  });
});
