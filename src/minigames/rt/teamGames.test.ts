import { describe, expect, it } from 'vitest';
import { makeRng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { evaluate, fitsPlayers, fmtScore, MG_BY_ID, MINIGAMES, slotsOf } from '../defs';
import { DECOY, DW, decoySim, hunterInput, netsFor } from './decoySim';
import { LAMP, LAMP_BOXES, lampInput, lampSetup, lampSim } from './lampSim';
import { LIFT, liftBoard, liftInput, liftSim } from './liftSim';
import { armOwner, PIN, pinballSim, tiltInput } from './pinballSim';
import { hitQuality, SEE, seesawSim, starsIn, stompInput, SW } from './seesawSim';
import { OX, oxInput, runInput, STATUE, statueSim } from './statueSim';
import { cleanInput, type RtInput, type RtSim } from './types';

const DT = 1 / 30;
const SOLO = [['s'], ['a', 'b', 'c']];
const PAIR = [['a', 'b'], ['c', 'd']];

/** Ein ganzes Spiel nur mit Bots */
function play(id: string, teams: string[][], seed: number, lv: [Difficulty, Difficulty] = ['medium', 'medium']) {
  const def = MG_BY_ID[id];
  const ids = teams.flat();
  const sim = def.rt!(teams, makeRng(seed), Object.fromEntries(ids.map((i) => [i, lv[teams[0].includes(i) ? 0 : 1]])), def.duration);
  const bots = new Set(ids);
  let k = 0;
  // Etwas Luft für die Auflösung am Ende
  while (!sim.done() && k < (def.duration / 1000 + 3) / DT) {
    sim.step(DT, {}, bots);
    k++;
  }
  expect(sim.done()).toBe(true);
  const scores = sim.scores();
  for (const i of ids) expect(Number.isFinite(scores[i])).toBe(true);
  return { scores, ev: evaluate(def, teams, scores) };
}
const run = (sim: RtSim, sec: number, inp: Record<string, RtInput> = {}, bots = new Set<string>()) => {
  for (let i = 0; i < sec / DT; i++) sim.step(DT, Object.fromEntries(Object.entries(inp).map(([k, v]) => [k, cleanInput(v)])), bots);
};

describe('Neue Team-Spiele: Bots', () => {
  for (const id of ['decoy', 'statue', 'pinball'])
    it(`${id}: beide Seiten können gewinnen, auch 1 gegen 2`, () => {
      for (const teams of [SOLO, [['s'], ['a', 'b']]]) {
        let solo = 0;
        const n = 40;
        for (let seed = 1; seed <= n; seed++) {
          const { ev, scores } = play(id, teams, seed * 13);
          const won = ev.teamRank[0] === 0;
          // Der Wert sagt eindeutig, wer gewonnen hat
          expect(won).toBe(scores.s >= 2000);
          for (const p of teams[1]) expect(scores[p] >= 3000).toBe(!won);
          expect(ev.winners.length).toBeGreaterThan(0);
          if (won) solo++;
        }
        expect(solo).toBeGreaterThan(n * 0.15);
        expect(solo).toBeLessThan(n * 0.8);
      }
    });
  for (const id of ['lift', 'lamp', 'seesaw'])
    it(`${id}: gleich starke Teams gewinnen etwa gleich oft, starke schlagen schwache`, () => {
      const n = 30;
      const wins = (lv: [Difficulty, Difficulty]) => {
        const w = [0, 0];
        for (let seed = 1; seed <= n; seed++) {
          const { ev, scores } = play(id, PAIR, seed * 13, lv);
          expect(scores.a).toBe(scores.b);
          if (ev.teamScore[0] !== ev.teamScore[1]) w[ev.teamRank[0] === 0 ? 0 : 1]++;
        }
        return w;
      };
      const [a, b] = wins(['medium', 'medium']);
      expect(a).toBeGreaterThan(n * 0.2);
      expect(b).toBeGreaterThan(n * 0.2);
      const [hard, easy] = wins(['hard', 'easy']);
      expect(hard).toBeGreaterThan(easy);
    });
  it('Ergebnisse sind lesbar', () => {
    for (const id of ['decoy', 'statue', 'pinball', 'lift', 'lamp', 'seesaw']) {
      const teams = slotsOf(MG_BY_ID[id])[0] === '2v2' ? PAIR : SOLO;
      const { scores } = play(id, teams, 5);
      for (const v of Object.values(scores)) expect(fmtScore(MG_BY_ID[id], v)).not.toMatch(/undefined|NaN|\d{4}/);
    }
    expect(fmtScore(MG_BY_ID.pinball, 2001)).toContain('1 Kugel ');
  });
  it('2 gegen 2 gibt es nur mit vier Spielern', () => {
    const fit = (n: number) => MINIGAMES.filter((m) => fitsPlayers(m, n)).map((m) => m.id);
    for (const id of ['lift', 'lamp', 'seesaw']) {
      expect(fit(2)).not.toContain(id);
      expect(fit(3)).not.toContain(id);
      expect(fit(4)).toContain(id);
    }
    expect(fit(2)).not.toContain('chests');
    expect(fit(3)).toContain('chests');
    expect(fit(2)).toContain('hockey');
  });
  it('Einer gegen alle (z. B. Maulwurf-Jagd) gibt es nicht zu zweit, auch nicht unter „Alle“', () => {
    const one = MINIGAMES.filter((m) => slotsOf(m).every((s) => s === '1v3'));
    expect(one.map((m) => m.id).sort()).toEqual(['decoy', 'frost', 'mole', 'pillow', 'pinball', 'statue']);
    for (const m of one) {
      expect(fitsPlayers(m, 2), m.id).toBe(false);
      expect(fitsPlayers(m, 3), m.id).toBe(true);
    }
  });
});

describe('Falsche Ente', () => {
  it('der richtige Fang beendet das Spiel, jede echte Ente kostet einen Kescher', () => {
    const start = () => decoySim(SOLO, makeRng(3), {}, DECOY.duration);
    const sim = start();
    sim.step(DT, {}, new Set());
    const me = sim.snap().p.s[2];
    run(sim, 1.5, { a: hunterInput(me, 1) });
    expect(sim.snap().w[DW.over]).toBe(2);
    expect(sim.scores()).toMatchObject({ s: 1000, a: 3001, b: 3000 });

    const miss = start();
    const n = netsFor(3);
    expect(n).toBe(2);
    let seq = 0;
    for (const h of ['a', 'b', 'c'])
      for (let k = 0; k < n; k++) {
        expect(miss.snap().w[DW.over]).toBe(0);
        const w = miss.snap().w;
        const real = Array.from({ length: DECOY.ducks }, (_, i) => i).find((i) => i !== me && !w[DW.head + i * DW.duck + 3])!;
        run(miss, 1.2, { [h]: hunterInput(real, ++seq) });
        expect(miss.snap().p[h][1]).toBe(n - k - 1);
      }
    expect(miss.snap().w[DW.over]).toBe(1);
    expect(miss.scores().s).toBeGreaterThanOrEqual(2000);
  });
  it('nur antippen wirft noch nichts', () => {
    const sim = decoySim(SOLO, makeRng(3), {}, DECOY.duration);
    run(sim, 3, { a: hunterInput(4, 0) });
    expect(sim.snap().p.a.slice(0, 2)).toEqual([4, 2]);
  });
});

describe('Ochs am Berg', () => {
  it('wer beim Umdrehen läuft, muss zurück; wer steht, bleibt', () => {
    const sim = statueSim(SOLO, makeRng(1), {}, STATUE.duration);
    run(sim, 3, { a: runInput(true), b: runInput(true) });
    const before = sim.snap().p.b[0];
    expect(before).toBeGreaterThan(0.1);
    run(sim, 0.5, { a: runInput(true), b: runInput(false), s: oxInput(false, 1) });
    run(sim, 1, { a: runInput(true), b: runInput(false), s: oxInput(false, 1) });
    const { p } = sim.snap();
    expect(p.a[2]).toBe(1);
    expect(p.a[0]).toBeLessThan(0.05);
    expect(p.b[2]).toBe(0);
    expect(p.b[0]).toBeGreaterThanOrEqual(before);
    expect(p.s[4]).toBe(1);
  });
  it('Antäuschen erwischt niemanden', () => {
    const sim = statueSim(SOLO, makeRng(1), {}, STATUE.duration);
    run(sim, 2, { a: runInput(true) });
    let looked = false;
    for (let i = 0; i < 60; i++) {
      run(sim, DT, { a: runInput(true), s: oxInput(true, 1) });
      looked ||= sim.snap().w[1] === OX.look;
    }
    expect(looked).toBe(false);
    expect(sim.snap().p.a[2]).toBe(0);
  });
  it('ohne Ochs kommt man an, ohne Läufer hält er durch', () => {
    const go = statueSim(SOLO, makeRng(1), {}, STATUE.duration);
    run(go, STATUE.duration / 1000 + 2, { a: runInput(true) });
    expect(go.done()).toBe(true);
    expect(go.scores().a).toBe(3999);
    const no = statueSim(SOLO, makeRng(1), {}, STATUE.duration);
    run(no, STATUE.duration / 1000 + 2);
    expect(no.scores()).toMatchObject({ s: 2000, a: 0 });
  });
});

describe('Flipper-Trio', () => {
  it('jeder Arm gehört jemandem, ohne Gegenwehr sind die Kugeln weg', () => {
    for (const crew of [['a', 'b', 'c'], ['a', 'b'], ['a']]) for (let i = 0; i < 3; i++) expect(crew).toContain(armOwner(crew, i));
    const sim = pinballSim(SOLO, makeRng(2), {}, PIN.duration);
    run(sim, PIN.duration / 1000 + 3, { s: tiltInput(0) });
    expect(sim.done()).toBe(true);
    expect(sim.scores().s).toBeGreaterThanOrEqual(2000);
  });
  it('zu langes Kippen sperrt den Tisch', () => {
    const sim = pinballSim(SOLO, makeRng(2), {}, PIN.duration);
    let locked = false;
    for (let i = 0; i < 150; i++) {
      run(sim, DT, { s: tiltInput(1) });
      locked ||= sim.snap().p.s[3] === 1;
    }
    expect(locked).toBe(true);
  });
});

describe('Kullerlift', () => {
  it('jedes Brett ist zu schaffen: Löcher lassen Platz, das Ziel ist frei', () => {
    for (let seed = 1; seed < 200; seed++) {
      const { holes, goalX } = liftBoard(makeRng(seed));
      expect(holes.length).toBeGreaterThan(8);
      for (const [x, y] of holes) {
        expect(Math.abs(x)).toBeLessThan(LIFT.w);
        expect(Math.hypot(x - goalX, y - LIFT.goalY)).toBeGreaterThan(LIFT.goalR + LIFT.hole);
        for (const [a, b] of holes) if (a !== x || b !== y) expect(Math.hypot(a - x, b - y)).toBeGreaterThan(LIFT.hole * 2);
      }
    }
  });
  it('halten hebt nur die eigene Seite, die Kugel rollt zur tieferen', () => {
    const sim = liftSim(PAIR, makeRng(1), {}, LIFT.duration);
    run(sim, 0.8, { a: liftInput(true) });
    const [l, r, x] = sim.snap().w;
    expect(l).toBeGreaterThan(r);
    expect(x).toBeGreaterThan(0.05);
    // Das andere Team hat nichts gedrückt
    expect(sim.snap().w[7]).toBeCloseTo(LIFT.start);
    run(sim, 3);
    expect(sim.snap().w[0]).toBeCloseTo(LIFT.start);
  });
});

describe('Licht an!', () => {
  it('überall Platz für Läufer, beide Rollen besetzt', () => {
    for (const boxes of LAMP_BOXES) for (const [x, z] of boxes) expect(Math.abs(x) <= LAMP.w && Math.abs(z) <= LAMP.d).toBe(true);
    for (let seed = 1; seed < 20; seed++) lampSetup(PAIR, makeRng(seed)).roles.forEach((r, i) => expect([r.lamp, r.run].sort()).toEqual(PAIR[i]));
  });
  it('Anzeige und Host teilen sich die Rollen, die Lampe erreicht jede Ecke', () => {
    const roles = lampSetup(PAIR, makeRng(7)).roles;
    const sim = lampSim(PAIR, makeRng(7), {}, LAMP.duration);
    for (const [x, z] of [[LAMP.w, LAMP.d], [-LAMP.w, LAMP.d], [LAMP.w, -LAMP.d]]) {
      run(sim, 2.5, { [roles[0].lamp]: lampInput(x, z) });
      const e = sim.snap().p[roles[0].lamp];
      expect(e[0]).toBeCloseTo(x, 1);
      expect(e[1]).toBeCloseTo(z, 1);
    }
    // Der Läufer bewegt sich nicht mit
    expect(sim.snap().p[roles[0].run][3]).toBe(0);
  });
});

describe('Wippenflug', () => {
  it('Fenster und Sterne', () => {
    expect([0, 0.07, -0.12, 0.25, 0.4].map(hitQuality)).toEqual([1, 1, 0.6, 0.25, 0]);
    expect(starsIn(SEE.star0 - 0.1)).toBe(0);
    expect(starsIn(SEE.star0)).toBe(1);
  });
  it('ein Tipp zählt auch, wenn er über eine langsame Verbindung kommt', () => {
    const sim = seesawSim(PAIR, makeRng(1), {}, SEE.duration);
    const land = sim.snap().w[3] / 1000;
    run(sim, land + 0.55, { a: stompInput(0, 0) });
    expect(sim.snap().w[4]).toBe(0);
    run(sim, 0.3, { b: stompInput(0, 0) });
    expect(sim.snap().w[4]).toBe(1);
    expect(sim.snap().w[6]).toBe(1);
  });
  it('zusammen perfekt geht immer höher, verschlafen halbiert', () => {
    const sim = seesawSim(PAIR, makeRng(1), {}, SEE.duration);
    const top: number[] = [];
    for (let i = 0; i < 20 / DT; i++) {
      const w = sim.snap().w;
      // Team 1 trifft jede Landung genau, Team 2 tippt nie
      const near = i * DT * 1000 >= w[3];
      sim.step(DT, near ? { a: cleanInput(stompInput(0, w[4])), b: cleanInput(stompInput(0.03, w[4])) } : {}, new Set());
      top.push(w[1]);
    }
    const w = sim.snap().w;
    expect(w[1]).toBeGreaterThan(10);
    for (let i = 1; i < top.length; i++) expect(top[i]).toBeGreaterThanOrEqual(top[i - 1]);
    expect(w[SW + 1]).toBe(SEE.low);
    expect(sim.scores().a).toBeGreaterThan(10);
    expect(sim.scores().c).toBe(0);
  });
});
