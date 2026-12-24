import { describe, expect, it } from 'vitest';
import { BONUS } from '../core/bonus';
import { MINIGAMES } from '../minigames/defs';
import { GAME_QUIPS, LINES, LinePicker, gameQuip, type Occasion } from './lines';

const all = [...Object.values(LINES).flatMap((l) => l.t), ...Object.values(GAME_QUIPS).flat(), ...Object.values(BONUS).map((b) => b.quip)];

describe('Drehbuch von Mister Konfetti', () => {
  it('höchstens zwei kurze Sätze, keine Zaubersprüche, nichts doppelt', () => {
    for (const t of all) {
      expect(t.split(/[.!?]+(?=\s|$)/).filter((x) => x.trim()).length, t).toBeLessThanOrEqual(2);
      expect(t.length, t).toBeLessThanOrEqual(76);
      expect(t, t).not.toMatch(/hokus|pokus|simsala|abrakadabra|zauber|sesam/i);
    }
    expect(new Set(all).size).toBe(all.length);
  });
  it('drei Sprüche zu jedem Minispiel, immer ein gültiger', () => {
    for (const g of MINIGAMES) {
      expect(GAME_QUIPS[g.id]?.length, g.id).toBe(3);
      for (const seed of [0, 5, -7, 2 ** 31]) expect(GAME_QUIPS[g.id]).toContain(gameQuip(g.id, seed));
    }
  });
  it('wiederholt sich erst, wenn alle Sprüche dran waren', () => {
    const p = new LinePicker();
    for (const o of Object.keys(LINES) as Occasion[]) {
      const n = LINES[o].t.length;
      const said = LINES[o].t.map((_, i) => p.pick(o, i * 7919, 'Funki')!.text);
      expect(new Set(said).size, o).toBe(n);
      expect(p.pick(o, 1, 'Funki'), o).not.toBeNull();
    }
    // Ohne Namen kommt kein Spruch mit Platzhalter
    for (let i = 0; i < 30; i++) expect(p.pick('won', i * 31)!.text).not.toContain('{n}');
  });
});
