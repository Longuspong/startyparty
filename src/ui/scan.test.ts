import { describe, expect, it } from 'vitest';
import { codeFromQr } from './scan';

describe('Einladung aus dem QR-Code', () => {
  it('erkennt Einladungslinks und bloße Codes, alles andere nicht', () => {
    expect(codeFromQr('https://party.example/?join=ABCD')).toBe('ABCD');
    expect(codeFromQr('https://party.example/spiel/?peer=x&join=abcd#a')).toBe('ABCD');
    expect(codeFromQr(' wxyz ')).toBe('WXYZ');
    for (const t of ['', 'https://party.example/', 'https://party.example/?join=ABCDE', 'https://party.example/?join=<b>x', 'https://', 'WIFI:S:x;;', 'AB1D']) expect(codeFromQr(t)).toBeNull();
  });
});
