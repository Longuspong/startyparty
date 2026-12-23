import { describe, expect, it } from 'vitest';
import { BAR, OVER, SONGS, trackFor, type Track } from './music';

const files = import.meta.glob<string>('../audio/*.mp3', { eager: true, import: 'default', query: '?inline' });

describe('Musik', () => {
  it('spielt den Song im Menü und die Schleife in der Lobby', () => {
    for (const s of ['menu', 'create', 'solo', 'logs']) expect(trackFor(s, false)).toBe('start');
    expect(trackFor('wait', true)).toBe('start');
    expect(trackFor('lobby', true)).toBe('lobby');
  });

  it('ist im Spiel, beim Beitreten und bei Mitspielern still', () => {
    for (const host of [true, false]) for (const s of ['game', 'join']) expect(trackFor(s, host)).toBe(null);
    for (const s of ['wait', 'lobby']) expect(trackFor(s, false)).toBe(null);
  });

  // Wer eine Datei austauscht, muss auch intro und bars anpassen, sonst hakt die Schleife
  it.each(Object.keys(SONGS) as Track[])('%s.mp3 ist so lang wie ihre Schleife', (t) => {
    const b = Uint8Array.from(atob(files[`../audio/${t}.mp3`].split(',')[1]), (c) => c.charCodeAt(0));
    // MP3-Blöcke hinter dem ID3-Kopf zählen: MPEG 1 Layer III, 1152 Abtastwerte je Block
    const kbit = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    let n = 0;
    const id3 = b[0] === 0x49 ? 10 + (b[6] << 21) + (b[7] << 14) + (b[8] << 7) + b[9] : 0;
    for (let i = id3; i + 4 <= b.length && b[i] === 0xff && (b[i + 1] & 0xfe) === 0xfa; n++) i += Math.floor((144 * kbit[b[i + 2] >> 4] * 1000) / 44100) + ((b[i + 2] >> 1) & 1);
    const left = (n * 1152) / 44100 - (SONGS[t].bars * BAR + OVER);
    expect(left).toBeGreaterThan(0.2);
    expect(left).toBeLessThan(0.5);
  });
});
