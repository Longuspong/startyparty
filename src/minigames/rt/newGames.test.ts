import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { CHEST, chestInput, chestSim, chestValues, evenMix } from './chestSim';
import { CURL, ST, curlFmt, curlInput, curlPoints, curlScore, curlingSim, stepStones, type Stone } from './curlingSim';
import { PASS, isCovered, passBoxes, passInput, passSim } from './passSim';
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
      expect([4, 5, 6, 7].map((k) => w[6 + k * 4])).toEqual([-1, -1, -1, -1]);
      expect(run(sim, ids, CURL.duration)).toBeLessThan(90);
      const sc = sim.scores();
      const best = Math.max(...Object.values(sc));
      expect(best).toBeGreaterThan(0);
      wins[order.findIndex((o) => sc[ids[o]] === best)]++;
    }
    for (const w of wins) {
      expect(w).toBeGreaterThan(G * 0.1);
      expect(w).toBeLessThan(G * 0.4);
    }
    let hard = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const sim = curlingSim(solo(['a', 'b']), makeRng(seed), { a: 'hard', b: 'easy' }, CURL.duration);
      run(sim, ['a', 'b'], CURL.duration);
      if (sim.scores().a > sim.scores().b) hard++;
    }
    expect(hard).toBeGreaterThan(12);
  }, 60000);

  it('Steine kicken sich weg, die Bande hinten hält sie auf dem Eis', () => {
    const s = (z: number, vz = 0): Stone => ({ owner: 0, x: 0, z, vx: 0, vz, st: ST.ice });
    const l = [s(0, -6), s(CURL.targetZ)];
    expect(curlPoints(l[1].x, l[1].z)).toBe(5);
    for (let k = 0; k < 150; k++) stepStones(l, DT);
    expect(curlPoints(l[1].x, l[1].z)).toBeLessThan(5);
    // Schwere Steine: Der getroffene rutscht nur ein Stück, der Schütze schiebt etwas nach
    const pushed = CURL.targetZ - l[1].z;
    expect(pushed).toBeGreaterThan(0.6);
    expect(pushed).toBeLessThan(2.6);
    const wild = [s(CURL.startZ, -CURL.vMax)];
    for (let k = 0; k < 200; k++) stepStones(wild, DT);
    for (const x of [...l, ...wild]) {
      expect(x.st).toBe(ST.ice);
      expect(Math.abs(x.z)).toBeLessThan(CURL.L);
    }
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
    expect(v).toHaveLength(3);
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

  it('eine Truhe pro Spieler, mal gleich viele Münzen, mal verschieden, im Duell nie gleich', () => {
    const rng = makeRng(7);
    for (const n of [2, 3, 4]) {
      let same = 0;
      for (let k = 0; k < 400; k++) {
        const v = chestValues(rng, n);
        expect(v).toHaveLength(n);
        expect(Math.min(...v)).toBeGreaterThanOrEqual(1);
        expect(Math.max(...v)).toBeLessThanOrEqual(CHEST.max);
        if (new Set(v).size === 1) same++;
      }
      if (n === 2) expect(same).toBe(0);
      else expect(Math.abs(same / 400 - CHEST.same)).toBeLessThan(0.08);
    }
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
    expect(evenMix([5, 3, 2, 1], 4).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3);
  }, 30000);
});

describe('Rüber damit!', () => {
  const boxes = (sim: RtSim, n = 4) => passBoxes(sim.snap().w, n);
  const idle = (sim: RtSim, sec: number) => {
    for (let k = 0; k < sec * 30; k++) sim.step(DT, {}, new Set());
  };

  it('eigene Form gibt einen Punkt, fremde nicht; schieben landet beim Nachbarn', () => {
    const sim = passSim(solo(ids), makeRng(5), {}, PASS.duration);
    const find = (own: boolean) => {
      const b = boxes(sim)[0];
      return b.find((c) => (c.shape === 0) === own && c.y < 1 && !isCovered(c, b));
    };
    for (let k = 0; k < 20 && !(find(true) && find(false)); k++) idle(sim, 0.5);
    let seq = 0;
    const act = (id: number, dir: 0 | 1 | 2) => {
      const i = { a: passInput(id, dir, ++seq) };
      sim.step(DT, i, new Set());
      // dieselbe Eingabe nochmal darf nichts auslösen
      const n = sim.snap().p.a[0];
      sim.step(DT, i, new Set());
      expect(sim.snap().p.a.slice(0, 2)).toEqual([n, seq]);
    };
    act(find(true)!.id, 2);
    expect(sim.snap().p.a[0]).toBe(1);
    const foe = find(false)!;
    act(foe.id, 2);
    expect(sim.snap().p.a[0]).toBe(1);
    act(foe.id, 1);
    expect(boxes(sim)[0].some((c) => c.id === foe.id)).toBe(false);
    expect(boxes(sim)[1].filter((c) => c.from === 1 && c.shape === foe.shape)).toHaveLength(1);
    expect(boxes(sim)[2].some((c) => c.from)).toBe(false);
  });

  it('Kiste: Teile stapeln sich ruhig, unten kommt man nicht heran, Überschuss fällt heraus', () => {
    const sim = passSim(solo(ids), makeRng(2), {}, PASS.duration);
    idle(sim, 6);
    expect(boxes(sim)[0].some((c) => c.out)).toBe(false);
    let lost = false;
    for (let k = 0; k < 40 * 30; k++) {
      sim.step(DT, {}, new Set());
      lost ||= boxes(sim)[0].some((c) => c.out);
    }
    expect(lost).toBe(true);
    const b = boxes(sim)[0].filter((c) => !c.out);
    expect(b.length).toBeGreaterThan(10);
    expect(b.length).toBeLessThan(28);
    for (const c of b) {
      expect(Math.abs(c.x)).toBeLessThan(PASS.W + 0.1);
      expect(c.y).toBeGreaterThan(PASS.r - 0.1);
    }
    // Verschüttetes lässt sich nicht herausziehen
    const under = b.find((c) => c.y < 0.6 && isCovered(c, b))!;
    expect(under).toBeTruthy();
    sim.step(DT, { a: passInput(under.id, 1, 1) }, new Set());
    expect(boxes(sim)[0].some((c) => c.id === under.id && c.shape === under.shape)).toBe(true);
    // Paket bleibt klein
    expect(JSON.stringify(sim.snap()).length).toBeLessThan(2600);
    // Der Stapel zittert nicht
    let jit = 0;
    let cnt = 0;
    for (let k = 0; k < 90; k++) {
      const before = boxes(sim)[0].filter((c) => c.y < 0.7);
      sim.step(DT, {}, new Set());
      const after = boxes(sim)[0];
      for (const c of before) {
        const d = after.find((o) => o.id === c.id && !o.out);
        if (!d || c.out) continue;
        jit += Math.hypot(d.x - c.x, d.y - c.y, d.z - c.z);
        cnt++;
      }
    }
    expect(jit / cnt).toBeLessThan(0.01);
  });

  it('Bots: volle Zeit, wer mehr sammelt gewinnt, schwer schlägt leicht, kein Platz im Vorteil', () => {
    let hard = 0;
    let sum = 0;
    let fill = 0;
    const wins = [0, 0, 0, 0];
    for (let seed = 1; seed <= 24; seed++) {
      const sim = passSim(solo(ids), makeRng(seed), all('medium'), PASS.duration);
      expect(run(sim, ids, PASS.duration)).toBeGreaterThan(59);
      expect(sim.done()).toBe(true);
      const sc = sim.scores();
      sum += Object.values(sc).reduce((a, b) => a + b, 0) / 96;
      fill += boxes(sim).reduce((a, b) => a + b.length, 0) / 96;
      const best = Math.max(...Object.values(sc));
      ids.forEach((i, k) => sc[i] === best && wins[k]++);
      const three = passSim(solo(['a', 'b', 'c']), makeRng(seed), { a: 'hard', b: 'easy', c: 'easy' }, PASS.duration);
      run(three, ['a', 'b', 'c'], PASS.duration);
      if (three.scores().a > Math.max(three.scores().b, three.scores().c)) hard++;
    }
    expect(sum).toBeGreaterThan(8);
    expect(hard).toBeGreaterThan(17);
    for (const w of wins) expect(w).toBeGreaterThan(1);
  }, 60000);
});
