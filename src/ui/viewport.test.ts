import { describe, expect, it } from 'vitest';
import { lostStrip, realHeight } from './viewport';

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
  it('zieht die Adressleiste ab, die es in der App nicht gibt', () => {
    // Gemessen auf einem Handy nach „App aktualisieren“: Seite 975, Bildschirm 919
    expect(realHeight(975, [919, 975], 919)).toBe(919);
    // Dazu noch der Streifen neben der Kamera
    expect(realHeight(927, [871, 927], 919)).toBe(871);
    // Kein Maß passt: dann der Bildschirm
    expect(realHeight(975, [975, 975], 919)).toBe(919);
  });
  it('lässt richtige Höhen und den geteilten Bildschirm in Ruhe', () => {
    expect(realHeight(919, [919, 919], 919)).toBe(0);
    expect(realHeight(450, [450, 506], 919)).toBe(0);
    expect(realHeight(411, [411, 411], 411)).toBe(0);
  });
});
