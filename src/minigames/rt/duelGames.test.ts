import { describe, expect, it } from 'vitest';
import { makeRng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { evaluate, fitsPlayers, fmtScore, MG_BY_ID, slotsOf } from '../defs';
import { CP, CUPS, CW, cupsSim, mixInput, pairOf, PAIRS, pickInput } from './cupsSim';
import { candidates, DGW, DIG, digInput, digSim, DP, stepsTo } from './digSim';
import { FOAM, foamInput, foamSim, FS, FW } from './foamSim';
import { cardOf, MEM, memInput, memorySim, MP, MW } from './memorySim';
import { fillLoops, packCells, PAINT, paintSim, PTW, stamp, unpackCells } from './paintSim';
import { cleanInput, type RtInput, type RtSim } from './types';
import { targetX, tempo, VOL, volleyInput, volleySim, VP, VW, zone } from './volleySim';

const DT = 1 / 30;
const DUEL = [['a'], ['b']];
const GAMES = ['memory', 'cups', 'dig', 'foam', 'volley', 'paint'];

function play(id: string, seed: number, lv: [Difficulty, Difficulty] = ['medium', 'medium']) {
  const def = MG_BY_ID[id];
  const sim = def.rt!(DUEL, makeRng(seed), { a: lv[0], b: lv[1] }, def.duration);
  const bots = new Set(['a', 'b']);
  let k = 0;
  while (!sim.done() && k < (def.duration / 1000 + 3) / DT) {
    sim.step(DT, {}, bots);
    k++;
  }
  expect(sim.done(), id).toBe(true);
  return { scores: sim.scores(), ev: evaluate(def, DUEL, sim.scores()), sec: k * DT };
}
const go = (sim: RtSim, sec: number, inp: Record<string, RtInput> = {}, bots = new Set<string>()) => {
  for (let i = 0; i < Math.round(sec / DT); i++) sim.step(DT, Object.fromEntries(Object.entries(inp).map(([k, v]) => [k, cleanInput(v)])), bots);
  return sim.snap();
};

describe('Duelle', () => {
  for (const id of GAMES)
    it(`${id}: nur für zwei, beide Seiten können gewinnen, stärkere Bots gewinnen öfter`, () => {
      const def = MG_BY_ID[id];
      expect(slotsOf(def)).toEqual(['duel']);
      expect(fitsPlayers(def, 2)).toBe(true);
      const wins = [0, 0];
      let strong = 0;
      for (let s = 1; s <= 30; s++) {
        const { scores, ev } = play(id, s * 13);
        expect(ev.rewards.a + ev.rewards.b).toBe(scores.a === scores.b ? 6 : 10);
        if (scores.a !== scores.b) wins[scores.a > scores.b ? 0 : 1]++;
        expect(fmtScore(def, scores.a).length).toBeGreaterThan(2);
        const r = play(id, s * 7 + 1, ['hard', 'easy']).scores;
        if (r.a > r.b) strong++;
      }
      expect(Math.min(...wins)).toBeGreaterThan(5);
      expect(strong).toBeGreaterThanOrEqual(18);
    });
});

describe('Memory', () => {
  const open = (sim: RtSim, id: string, c: number) => go(sim, DT, { [id]: memInput(c, sim.snap().w[MW.seq]) });
  it('Paar zählt und man bleibt dran, sonst wechselt es; verdeckte Karten verrät der Schnappschuss nicht', () => {
    const sim = memorySim(DUEL, makeRng(4), {}, MEM.duration);
    const seen = new Map<number, number>();
    const w0 = sim.snap().w;
    expect(w0.slice(MW.head).every((v) => v === -1)).toBe(true);
    let turn = w0[MW.turn];
    let n = 0;
    // Reihum aufdecken und mitschreiben
    for (let c = 0; c + 1 < MEM.pairs * 2; c += 2) {
      const me = DUEL[turn][0];
      const o = DUEL[1 - turn][0];
      const before = sim.snap().p[me][0];
      // Wer nicht dran ist, kann nichts aufdecken
      expect(open(sim, o, c).w[MW.phase]).toBe(MP.first);
      seen.set(c, open(sim, me, c).w[MW.head + c]);
      // Dieselbe Karte noch einmal gilt nicht
      expect(open(sim, me, c).w[MW.phase]).toBe(MP.second);
      const w = open(sim, me, c + 1).w;
      seen.set(c + 1, cardOf(w[MW.head + c + 1]).face);
      const hit = seen.get(c) === seen.get(c + 1);
      expect(w[MW.phase]).toBe(hit ? MP.match : MP.miss);
      const e = go(sim, 1.5);
      expect(e.p[me][0]).toBe(before + (hit ? 1 : 0));
      if (hit) n++;
      if (n === MEM.pairs) break;
      expect(e.w[MW.turn]).toBe(hit ? turn : 1 - turn);
      turn = e.w[MW.turn];
    }
    expect([...seen.values()].sort((a, b) => a - b)).toEqual(Array.from({ length: MEM.pairs * 2 }, (_, i) => i >> 1));
  });
  it('wer trödelt, verliert den Zug', () => {
    const sim = memorySim(DUEL, makeRng(5), {}, MEM.duration);
    const t = sim.snap().w[MW.turn];
    expect(go(sim, MEM.think + 0.2).w[MW.turn]).toBe(1 - t);
  });
});

describe('Hütchenspieler', () => {
  it('Tausch nach Wunsch, der Stern bleibt geheim, und wer ihn verfolgt, findet ihn', () => {
    const sim = cupsSim(DUEL, makeRng(3), {}, CUPS.duration);
    let s = sim.snap();
    const mix = DUEL[s.w[CW.mixer]][0];
    const eye = DUEL[1 - s.w[CW.mixer]][0];
    let star = s.w[CW.order + s.w[CW.star]];
    s = go(sim, CUPS.show + 0.1);
    expect(s.w[CW.phase]).toBe(CP.mix);
    expect(s.w[CW.star]).toBe(-1);
    // Wer sucht, kann nicht mischen
    expect(go(sim, 0.2, { [eye]: mixInput(0, 1) }).w[CW.count]).toBe(0);
    const before = s.w.slice(CW.order);
    go(sim, DT, { [mix]: mixInput(pairOf(2, 0), 1) });
    s = go(sim, CUPS.swap[0] * CUPS.ramp[0] + 0.1, { [mix]: mixInput(pairOf(2, 0), 1) });
    expect(s.w[CW.count]).toBe(1);
    expect(s.w.slice(CW.order)).toEqual([before[2], before[1], before[0]]);
    // Schnelle Tipps gehen nicht verloren: Das Spiel merkt sie sich
    go(sim, DT, { [mix]: mixInput(0, 2) });
    go(sim, DT, { [mix]: mixInput(1, 3) });
    s = go(sim, CUPS.swap[0] * CUPS.ramp[0] * 2 + 0.1, { [mix]: mixInput(1, 3) });
    expect(s.w[CW.count]).toBe(3);
    // Mischt keiner, mischt das Spiel
    s = go(sim, CUPS.mix);
    expect(s.w[CW.count]).toBeGreaterThan(2);
    expect(s.w[CW.phase]).toBe(CP.pick);
    s = go(sim, DT, { [eye]: pickInput(s.w.slice(CW.order).indexOf(star), 0) });
    expect(s.w[CW.phase]).toBe(CP.reveal);
    expect(s.p[eye][0]).toBe(1);
    expect(s.p[mix][0]).toBe(0);
    s = go(sim, CUPS.reveal + 0.1);
    expect(DUEL[s.w[CW.mixer]][0]).toBe(eye);
    star = s.w[CW.star];
    expect(star).toBeGreaterThanOrEqual(0);
    expect(PAIRS.length).toBe(3);
  });
});

describe('Buddel-Duell', () => {
  it('Zahlen stimmen, abwechselnd, und zwei Schätze gewinnen', () => {
    const sim = digSim(DUEL, makeRng(8), {}, DIG.duration);
    let s = sim.snap();
    const wins = [0, 0];
    for (let n = 0; n < 60 && s.w[DGW.phase] !== DP.end; n++) {
      const turn = s.w[DGW.turn];
      const dug = new Map(s.w.slice(DGW.head).flatMap((v, i) => (v < 0 ? [] : [[i, v % 20] as [number, number]])));
      const fit = candidates(dug);
      expect(fit.length).toBeGreaterThan(0);
      // Der andere darf nicht dazwischengraben
      expect(go(sim, DT, { [DUEL[1 - turn][0]]: digInput(fit[0], s.w[DGW.seq]) }).w[DGW.phase]).toBe(DP.pick);
      s = go(sim, DT, { [DUEL[turn][0]]: digInput(fit[0], s.w[DGW.seq]) });
      const v = s.w[DGW.head + fit[0]];
      expect(Math.floor(v / 20)).toBe(turn);
      if (s.w[DGW.phase] === DP.found) {
        wins[turn]++;
        s = go(sim, DIG.found + 0.1);
        if (s.w[DGW.phase] !== DP.end) expect(s.w[DGW.turn]).toBe(1 - turn);
      } else {
        expect(v % 20).toBeGreaterThan(0);
        s = go(sim, DIG.look + 0.1);
        expect(s.w[DGW.turn]).toBe(1 - turn);
      }
    }
    expect(Math.max(...wins)).toBe(DIG.need);
    expect(sim.scores()).toEqual({ a: wins[0], b: wins[1] });
    expect(stepsTo(0, DIG.cols * DIG.rows - 1)).toBe(DIG.cols + DIG.rows - 2);
  });
});

describe('Schaumstoff-Duell', () => {
  const S = FOAM.wind + FOAM.grace;
  it('Treffer schiebt eins, Abwehr bringt ins Taumeln, danebengewehrt zählt ein Treffer doppelt', () => {
    const sim = foamSim(DUEL, makeRng(1), {}, FOAM.duration);
    let s = go(sim, S + 0.1, { a: foamInput(true, 1) });
    expect(s.w[FW.pos]).toBe(1);
    expect(s.p.b[0]).toBe(FS.hurt);
    go(sim, 1, { a: foamInput(true, 1) });
    // b wehrt kurz vor dem Einschlag ab: keiner rutscht, aber a taumelt, und der Gegenstich kommt noch an
    go(sim, S - 0.15, { a: foamInput(true, 2) });
    s = go(sim, 0.25, { a: foamInput(true, 2), b: foamInput(false, 1) });
    expect(s.w[FW.pos]).toBe(1);
    expect(s.p.a[0]).toBe(FS.stun);
    s = go(sim, S + 0.05, { a: foamInput(true, 2), b: foamInput(true, 2) });
    expect(s.w[FW.pos]).toBe(0);
    go(sim, 1.2, { a: foamInput(true, 2), b: foamInput(true, 2) });
    // b wehrt ab, obwohl kein Stich kommt, und steht dann offen da
    s = go(sim, FOAM.guard + FOAM.grace + 0.05, { b: foamInput(false, 3) });
    expect(s.p.b[0]).toBe(FS.open);
    s = go(sim, S + 0.05, { a: foamInput(true, 3), b: foamInput(false, 3) });
    expect(s.w[FW.ev]).toBe(4);
    expect(s.w[FW.pos]).toBe(FOAM.full);
  });
  it('antäuschen lockt die Abwehr hervor, ohne selbst offen dazustehen; zweimal ins Wasser gewinnt', () => {
    const sim = foamSim(DUEL, makeRng(1), {}, FOAM.duration);
    go(sim, 0.15, { a: foamInput(true, 1) });
    // b fällt darauf herein, a ist gleich wieder bereit und trifft den offenen b
    expect(go(sim, 0.06, { a: foamInput(false, 2), b: foamInput(false, 1) }).p.a[0]).toBe(FS.fake);
    expect(go(sim, FOAM.fake + 0.05, { a: foamInput(false, 2), b: foamInput(false, 1) }).p.a[0]).toBe(FS.idle);
    expect(go(sim, S + 0.05, { a: foamInput(true, 3), b: foamInput(false, 1) }).w[FW.pos]).toBe(FOAM.full);
    let n = 3;
    for (let k = 0; k < 30 && !sim.done(); k++) go(sim, 1.4, { a: foamInput(true, ++n) });
    expect(sim.done()).toBe(true);
    expect(sim.scores().a).toBeGreaterThanOrEqual(FOAM.need * 20);
    expect(sim.scores().b).toBeLessThan(20);
  });
  it('wer nur blind abwehrt oder nur blind sticht, verliert gegen den mittleren Bot meistens', () => {
    for (const stab of [false, true]) {
      let lost = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const sim = foamSim(DUEL, makeRng(seed * 5), { b: 'medium' }, FOAM.duration);
        for (let k = 0; k < 90 && !sim.done(); k++) go(sim, stab ? 0.8 : 1.3, { a: foamInput(stab, k + 1) }, new Set(['b']));
        if (sim.scores().b > sim.scores().a) lost++;
      }
      expect(lost, stab ? 'nur stechen' : 'nur abwehren').toBeGreaterThan(12);
    }
  });
});

describe('Strandball', () => {
  it('Eingabe trifft das Ziel auf beiden Seiten gespiegelt', () => {
    for (const k of [0, 0.3, 1]) {
      const l = targetX(0, cleanInput(volleyInput(k)).x);
      expect(targetX(1, cleanInput(volleyInput(k)).x)).toBeCloseTo(-l);
      expect(l).toBeCloseTo(zone(0)[0] + (zone(0)[1] - zone(0)[0]) * k);
    }
    expect(tempo(20)).toBeGreaterThan(tempo(1));
  });
  it('wer steht, wo der Ball fällt, köpft ihn zurück; sonst Punkt für den anderen', () => {
    const sim = volleySim(DUEL, makeRng(2), {}, VOL.duration);
    const mid = 0.5;
    let s = go(sim, VOL.hang + 1.2, { a: volleyInput(mid), b: volleyInput(mid) });
    expect(s.w[VW.touches]).toBeGreaterThan(0);
    const other = volleySim(DUEL, makeRng(2), {}, VOL.duration);
    const serve = other.snap().w[VW.serve];
    // Vor dem Ball weglaufen: Der andere bekommt den Punkt
    s = go(other, VOL.hang + 1.4, { [DUEL[serve][0]]: volleyInput(1), [DUEL[1 - serve][0]]: volleyInput(0) });
    expect(s.w[VW.phase]).toBe(VP.point);
    expect(s.p[DUEL[1 - serve][0]][4]).toBe(1);
    // Wer den Punkt verloren hat, bekommt den Ball
    expect(go(other, VOL.pause + 0.1).w[VW.serve]).toBe(serve);
  });
});

describe('Klecks-Duell', () => {
  it('Blatt packen und auspacken', () => {
    const r = makeRng(3);
    const c = Uint8Array.from({ length: PAINT.cols * PAINT.rows }, () => r.int(0, 2));
    const d = new Uint8Array(c.length);
    const p = JSON.parse(JSON.stringify(packCells(c))) as number[];
    unpackCells(p, 0, d);
    expect([...d]).toEqual([...c]);
    expect(p.length).toBeLessThan(80);
  });
  it('ein geschlossener Kreis füllt sich, auch über fremder Farbe; am Rand und mit Lücke nicht', () => {
    const ring = (c: Uint8Array, cx: number, cz: number, to = Math.PI * 2) => {
      for (let a = 0; a <= to; a += 0.05) stamp(c, cx + Math.cos(a) * 1.5, cz + Math.sin(a) * 1.5, 1);
    };
    const c = new Uint8Array(PAINT.cols * PAINT.rows);
    stamp(c, 0, 0, 2);
    ring(c, 0, 0, 5.2);
    expect(fillLoops(c, 1)).toBe(0);
    ring(c, 0, 0);
    expect(fillLoops(c, 1)).toBeGreaterThan(40);
    expect(c.includes(2)).toBe(false);
    // Halbkreis am Blattrand: bleibt offen
    const e = new Uint8Array(c.length);
    ring(e, -3.3, 0);
    expect(fillLoops(e, 1)).toBe(0);
  });
  it('im Kreis laufen bringt mehr als geradeaus, das Blatt kommt regelmäßig mit', () => {
    const run = (turn: number) => {
      const sim = paintSim(DUEL, makeRng(1), {}, PAINT.duration);
      let full = 0;
      for (let k = 0; k < 150; k++) {
        const a = Math.PI / 2 - k * turn;
        sim.step(DT, { a: { x: Math.cos(a), y: Math.sin(a), b: false } }, new Set());
        if (sim.snap().w.length > PTW.head) full++;
      }
      return { a: sim.scores().a, full };
    };
    expect(run(0.05).a).toBeGreaterThan(run(0).a * 1.3);
    expect(run(0).full).toBeGreaterThan(20);
  });
});
