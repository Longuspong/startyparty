import { describe, expect, it } from 'vitest';
import { lostStrip } from './viewport';

describe('Vollbild nach dem Neuladen', () => {
  it('erkennt den schwarzen Streifen neben der Kamera, hoch und quer', () => {
    expect(lostStrip(919, 871, 411, 411)).toBe(48);
    expect(lostStrip(411, 411, 919, 871)).toBe(48);
  });
  it('lässt volle Höhe, Rundungen und die Tastatur in Ruhe', () => {
    expect(lostStrip(919, 919, 411, 411)).toBe(0);
    expect(lostStrip(919, 915, 411, 411)).toBe(0);
    expect(lostStrip(919, 560, 411, 411)).toBe(0);
  });
});
