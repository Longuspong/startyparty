import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { CHEST, chestInput, chestSim, evenMix } from './chestSim';
import { CURL, ST, curlFmt, curlInput, curlPoints, curlScore, curlingSim, stepStones, type Stone } from './curlingSim';
import type { RtInput, RtSim } from './types';

const DT = 1 / 30;
const ids = ['a', 'b', 'c', 'd'];
const solo = (l: string[]) => l.map((i) => [i]);
const run = (sim: RtSim, bots: string[], max: number) => {
  let n = 0;
  while (!sim.done() && n < (max / 1000) * 30 + 5) {
    sim.step(DT, {}, new Set(bots));
    n++;
  }
  return n * DT;
};
const all = (d: Difficulty, l = ids) => Object.fromEntries(l.map((i) => [i, d]));

describe('Eisstock', () => {
  it('gleich starke Bots: kein Startplatz ist klar im Vorteil, schwer schlägt leicht', () => {
    const wins = [0, 0, 0, 0];
    const G = 80;
    for (let seed = 1; seed <= G; seed++) {
      const sim = curlingSim(solo(ids), makeRng(seed), all('medium'), CURL.duration);
      const w = sim.snap().w;
      const order = [0, 1, 2, 3].map((k) => w[6 + k * 4]);
      expect([4, 5, 6, 7].map((k) => w[6 + k * 4])).toEqual([...order].reverse());
      expect(run(sim, ids, CURL.duration)).toBeLessThan(90);
      const sc = sim.scores();
      const best = Math.max(...Object.values(sc));
      expect(best).toBeGreaterThan(0);
      wins[order.findIndex((o) => sc[ids[o]] === best)]++;
    }
    for (const w of wins) {
      expect(w).toBeGreaterThan(G * 0.1);
      expect(w).toBeLessThan(G * 0.45);
    }
    let hard = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const sim = curlingSim(solo(['a', 'b']), makeRng(seed), { a: 'hard', b: 'easy' }, CURL.duration);
      run(sim, ['a', 'b'], CURL.duration);
      if (sim.scores().a > sim.scores().b) hard++;
    }
    expect(hard).toBeGreaterThan(12);
  }, 60000);

  it('Steine kicken sich weg, hinten fällt man ins Wasser', () => {
    const s = (z: number, vz = 0): Stone => ({ owner: 0, x: 0, z, vx: 0, vz, st: ST.ice });
    const l = [s(0, -6), s(CURL.targetZ)];
    expect(curlPoints(l[1].x, l[1].z)).toBe(5);
    for (let k = 0; k < 150; k++) stepStones(l, DT);
    expect(l[1].st).toBe(ST.gone);
    expect(l[0].st).toBe(ST.ice);
  });

  it('Mensch: ein Schuss pro Zug, altes Loslassen zählt nicht nochmal, ohne Eingabe verfällt der Stein', () => {
    const sim = curlingSim(solo(['a', 'b']), makeRng(3), {}, CURL.duration);
    const me = ['a', 'b'][sim.snap().w[6]];
    const step = (i: RtInput | undefined, sec: number) => {
      for (let k = 0; k < sec * 30; k++) sim.step(DT, i ? { [me]: i } : {}, new Set());
    };
    // Loslassen ohne vorher zu zielen zählt nicht
    step(curlInput(0, 0.8, true), 0.5);
    expect(sim.snap().w[0]).toBe(0);
    step(curlInput(0, 0.8, false), 0.2);
    expect(sim.snap().w[4]).toBeCloseTo(0.8);
    step(curlInput(0, 0.8, true), 6);
    expect(sim.snap().w.slice(0, 2)).toEqual([0, 1]);
    expect(sim.snap().p[me][0]).toBeGreaterThan(0);
    // b tut nichts und a hängt weiter auf „losgelassen“: beide verlieren nur ihre Steine, es geht zu Ende
    const before = sim.snap().p[me][1];
    step(curlInput(0, 0.8, true), 100);
    expect(before).toBe(2);
    expect(sim.done()).toBe(true);
    expect(sim.scores()[me]).toBeGreaterThan(1);
  });

  it('Gleichstand entscheidet der Abstand zur Mitte', () => {
    expect(curlScore(5, 0.1)).toBeGreaterThan(curlScore(5, 0.4));
    expect(curlScore(4, 0)).toBeLessThan(curlScore(5, 5));
    expect(curlFmt(curlScore(5, 0.23))).toBe('5 Punkte · bester Stein 0,23 m neben der Mitte');
    expect(curlFmt(0)).toBe('0 Punkte');
  });
});

describe('Schatztruhen', () => {
  it('allein bekommt man den Inhalt, zu zweit niemand; vor dem Aufdecken bleibt die Wahl geheim', () => {
    const sim = chestSim(solo(['a', 'b', 'c']), makeRng(1), {}, CHEST.duration);
    const v = sim.snap().w.slice(4);
    const inp = { a: chestInput(0, 0), b: chestInput(0, 0), c: chestInput(1, 0) };
    sim.step(DT, inp, new Set());
    for (const id of ['a', 'b', 'c']) expect(sim.snap().p[id].slice(1, 3)).toEqual([1, -1]);
    // umentscheiden geht noch
    inp.c = chestInput(2, 0);
    for (let k = 0; k < 45; k++) sim.step(DT, inp, new Set());
    expect(sim.snap().w[0]).toBe(1);
    expect(sim.scores()).toEqual({ a: 0, b: 0, c: v[2] });
    // die alte Wahl gilt nicht für die nächste Runde
    for (let k = 0; k < CHEST.reveal * 30 + 5; k++) sim.step(DT, inp, new Set());
    expect(sim.snap().w[1]).toBe(1);
    expect(sim.snap().p.a[1]).toBe(0);
  });

  it('endet auch ohne Eingaben, Bots spielen zu Ende, Duell selten unentschieden', () => {
    const idle = chestSim(solo(['a', 'b']), makeRng(1), {}, CHEST.duration);
    run(idle, [], CHEST.duration);
    expect(idle.done()).toBe(true);
    expect(idle.snap().w[0]).toBe(2);
    let ties = 0;
    let greedy = 0;
    let smart = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const duel = chestSim(solo(['a', 'b']), makeRng(seed), all('medium', ['a', 'b']), CHEST.duration);
      run(duel, ['a', 'b'], CHEST.duration);
      if (duel.scores().a === duel.scores().b) ties++;
      const four = chestSim(solo(ids), makeRng(seed), { a: 'hard', b: 'easy', c: 'easy', d: 'easy' }, CHEST.duration);
      run(four, ids, CHEST.duration);
      smart += four.scores().a;
      greedy += (four.scores().b + four.scores().c + four.scores().d) / 3;
    }
    expect(ties).toBeLessThan(10);
    expect(smart).toBeGreaterThan(greedy);
    expect(evenMix(CHEST.values, 4).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3);
  }, 30000);
});
