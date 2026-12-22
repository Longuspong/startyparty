import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../core/types';
import { makeRng } from '../../core/rng';
import { CHEST, chestInput, chestSim, evenMix } from './chestSim';
import { BOULE, BS, bouleFmt, bouleInput, boulePoints, bouleScore, bouleSim, stepBalls, throwBall, type Ball } from './bouleSim';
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

describe('Strand-Boule', () => {
  const ball = (x = 0, z: number = BOULE.startZ, st: number = BS.wait): Ball => ({ owner: 0, x, y: BOULE.r, z, vx: 0, vy: 0, vz: 0, st });
  const settle = (l: Ball[]) => {
    for (let k = 0; k < 150; k++) stepBalls(l, DT);
  };

  it('gleich starke Bots: kein Startplatz ist klar im Vorteil, schwer schlägt leicht', () => {
    const wins = [0, 0, 0, 0];
    const G = 150;
    for (let seed = 1; seed <= G; seed++) {
      const sim = bouleSim(solo(ids), makeRng(seed), all('medium'), BOULE.duration);
      const order = [0, 1, 2, 3].map((k) => sim.snap().w[4 + k * 5]);
      expect(run(sim, ids, BOULE.duration)).toBeLessThan(60);
      const sc = sim.scores();
      // Zwei Kugeln im Sand: niemand geht leer aus
      expect(Math.min(...Object.values(sc))).toBeGreaterThanOrEqual(2);
      const best = Math.max(...Object.values(sc));
      wins[order.findIndex((o) => sc[ids[o]] === best)]++;
    }
    for (const w of wins) {
      expect(w).toBeGreaterThan(G * 0.13);
      expect(w).toBeLessThan(G * 0.4);
    }
    let hard = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const sim = bouleSim(solo(['a', 'b']), makeRng(seed), { a: 'hard', b: 'easy' }, BOULE.duration);
      run(sim, ['a', 'b'], BOULE.duration);
      if (sim.scores().a > sim.scores().b) hard++;
    }
    expect(hard).toBeGreaterThan(18);
  }, 60000);

  it('jeder Wurf landet im Sand und zählt; mittlere Stärke trifft die Mitte', () => {
    for (const pow of [0, 0.25, 0.5, 0.75, 1])
      for (const ang of [-1, 0, 1]) {
        const b = ball();
        throwBall(b, ang, pow);
        settle([b]);
        expect(b.st).toBe(BS.sand);
        expect(b.vx || b.vz).toBeCloseTo(0);
        expect(Math.abs(b.x)).toBeLessThan(BOULE.W);
        expect(b.z).toBeLessThan(BOULE.front);
        expect(b.z).toBeGreaterThan(BOULE.back);
        expect(boulePoints(b.x, b.z)).toBeGreaterThanOrEqual(1);
        if (pow === 0.5 && ang === 0) expect(boulePoints(b.x, b.z)).toBe(5);
      }
  });

  it('Kicken schiebt eine Kugel weg, aber nur ein kurzes Stück', () => {
    let moved = 0;
    for (let pow = 0.3; pow < 0.7; pow += 0.02) {
      const b = ball();
      const rest = ball(0, BOULE.targetZ, BS.sand);
      throwBall(b, 0, pow);
      settle([b, rest]);
      const d = Math.hypot(rest.x, rest.z - BOULE.targetZ);
      moved = Math.max(moved, d);
      expect(d).toBeLessThan(1.8);
      expect(Math.hypot(b.x - rest.x, b.z - rest.z)).toBeGreaterThan(BOULE.r * 2 - 0.05);
    }
    expect(moved).toBeGreaterThan(0.5);
  });

  it('Mensch: ein Wurf pro Zug, ein alter Wurf zählt nicht nochmal, ohne Eingabe fliegt die Kugel von selbst', () => {
    const sim = bouleSim(solo(['a', 'b']), makeRng(3), {}, BOULE.duration);
    const me = ['a', 'b'][sim.snap().w[4]];
    const step = (i: RtInput, sec: number) => {
      for (let k = 0; k < sec * 30; k++) sim.step(DT, { [me]: i }, new Set());
    };
    step(bouleInput(0, 0.5, true), 0.5);
    expect(sim.snap().w[0]).toBe(0);
    step(bouleInput(0, 0, false), 0.2);
    step(bouleInput(0, 0.5, true), 5);
    expect(sim.snap().w.slice(0, 2)).toEqual([0, 1]);
    expect(sim.snap().p[me].slice(0, 2)).toEqual([5, 2]);
    step(bouleInput(0, 0.5, true), 120);
    expect(sim.done()).toBe(true);
    for (const v of Object.values(sim.scores())) expect(v).toBeGreaterThan(3);
  });

  it('Gleichstand entscheidet der Abstand zur Mitte', () => {
    expect(bouleScore(5, 0.1)).toBeGreaterThan(bouleScore(5, 0.4));
    expect(bouleScore(4, 0)).toBeLessThan(bouleScore(5, 5));
    expect(bouleFmt(bouleScore(5, 0.23))).toBe('5 Punkte · beste Kugel 0,23 m neben der Mitte');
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
