import { describe, expect, it } from 'vitest';
import { makeRng } from '../../core/rng';
import { FLAP, flapBot, flapBotAt, flapCourse, flapDist, flapScore, flapStep, inGate, newBird } from '../sims/flap';
import { courseOf, DISC, discBot, discFly, discThrow, layoutAt, POINTS, strokeOf, throwOf, type Pt } from '../sims/disc';
import { HEAD, SN, SNAKE, SS, packXZ, snakeSim, thick, unpackXZ } from './snakeSim';
import type { RtInput } from './types';

const go = (x: number, y: number, b = false): RtInput => ({ x, y, b });

describe('Flattermann', () => {
  it('Jede Strecke ist zu schaffen: Lücken im Bild, Sprünge fliegbar', () => {
    for (let seed = 1; seed < 60; seed++) {
      const c = flapCourse(seed);
      expect(c.at(-1)!.x).toBeGreaterThan(flapDist(FLAP.duration / 1000));
      for (const g of c) {
        expect(g.gap).toBeGreaterThanOrEqual(FLAP.gap[1] - 1e-9);
        expect(g.y - g.sway - g.gap / 2).toBeGreaterThan(0.3);
        expect(g.y + g.sway + g.gap / 2).toBeLessThan(FLAP.top);
      }
    }
    // Mit perfekten Tipps kommt man ohne Kratzer bis zum Schluss: alle erreichbaren Zustände (Höhe, Tempo) durchgehen
    for (let seed = 1; seed <= 6; seed++) {
      const c = flapCourse(seed);
      const dt = 1 / 60;
      let all = new Map<number, [number, number]>([[0, [5.2, 0]]]);
      let k = 0;
      while (k * dt < FLAP.duration / 1000 && all.size) {
        k++;
        const next = new Map<number, [number, number]>();
        for (const [y, v] of all.values())
          for (const flap of k % 6 ? [false] : [false, true]) {
            const nv = Math.max(-11, (flap ? FLAP.up : v) - FLAP.g * dt);
            const ny = Math.min(FLAP.top, y + nv * dt);
            if (ny > FLAP.floor && !inGate(c, ny, k * dt)) next.set(Math.round(ny * 15) * 1000 + Math.round(nv * 3) + 100, [ny, nv]);
          }
        all = next;
      }
      expect(all.size, `Strecke ${seed} nach ${k * dt} s`).toBeGreaterThan(0);
    }
  });
  it('Bis zum ersten Tipp schwebt man, danach kostet jeder Rumms ein Herz und schützt kurz', () => {
    const c = flapCourse(3);
    const b = newBird();
    const y0 = b.y;
    let t = 0;
    const hits: number[] = [];
    while (b.out < 0 && t < 30) {
      t += 1 / 60;
      const ev = flapStep(b, c, 1 / 60, t, false);
      if (t < FLAP.hover - 0.05) expect(b.y).toBe(y0);
      if (ev) hits.push(t);
    }
    expect(hits).toHaveLength(FLAP.hearts);
    for (let i = 1; i < hits.length; i++) expect(hits[i] - hits[i - 1]).toBeGreaterThanOrEqual(FLAP.safe - 0.05);
    expect(b.out).toBeCloseTo(hits.at(-1)!);
  });
  it('Pfosten trifft man oben und unten, die Lücke ist frei', () => {
    const c = flapCourse(5);
    const g = c[0];
    // Zeit, zu der man genau am ersten Tor ist
    let t = 0;
    while (flapDist(t) < g.x) t += 0.001;
    expect(inGate(c, g.y, t)).toBe(false);
    expect(inGate(c, g.y + g.gap / 2, t)).toBe(true);
    expect(inGate(c, g.y - g.gap / 2, t)).toBe(true);
  });
  it('Bots fliegen wirklich: gleiche Strecke, gleicher Lauf, bessere kommen weiter', () => {
    const mean = (d: 'easy' | 'medium' | 'hard') => Array.from({ length: 60 }, (_, i) => flapBot(d, i + 1, 'b').score).reduce((a, x) => a + x, 0) / 60;
    expect(mean('hard')).toBeGreaterThan(mean('medium'));
    expect(mean('medium')).toBeGreaterThan(mean('easy'));
    const a = flapBot('medium', 9, 'x');
    expect(flapBot('medium', 9, 'x')).toEqual(a);
    expect(a.score).toBe(flapScore(a.fin / 1000));
    expect(flapBotAt(a, 0).h).toBe(FLAP.hearts);
    expect(flapBotAt(a, a.fin).h).toBe(0);
    expect(flapBotAt(a, a.fin).out).toBeCloseTo(a.fin / 1000);
  });
});

describe('Nimmersatt', () => {
  const make = (n: number, seed = 4) => snakeSim(['a', 'b', 'c', 'd'].slice(0, n).map((i) => [i]), makeRng(seed), {}, SNAKE.duration);
  it('Orte passen in eine Zahl und wieder zurück', () => {
    for (const [x, z] of [[0, 0], [-6.4, 10.2], [6.35, -10.4]]) {
      const [a, b] = unpackXZ(packXZ(x, z));
      expect(Math.abs(a - x)).toBeLessThan(0.03);
      expect(Math.abs(b - z)).toBeLessThan(0.03);
    }
  });
  it('Fressen macht länger, der Rand und der eigene Körper tun nichts', () => {
    const sim = make(1);
    for (let i = 0; i < 30 * 40; i++) {
      const a = i / 40;
      sim.step(1 / 30, { a: go(Math.sin(a) * (i % 300 < 150 ? 1 : 0.4), Math.cos(a * 0.7)) }, new Set());
      const [x, z] = sim.snap().p.a;
      expect(Math.abs(x)).toBeLessThanOrEqual(SNAKE.W);
      expect(Math.abs(z)).toBeLessThanOrEqual(SNAKE.D);
    }
    expect(sim.snap().w[SN.bursts]).toBe(0);
    expect(sim.scores().a).toBeGreaterThan(SNAKE.start + 5);
  });
  it('Platzen gibt es nur bei sichtbarer Berührung, nie aus der Ferne und nie, solange man blinkt', () => {
    let seen = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const sim = make(2, seed);
      const bots = new Set(['a', 'b']);
      const way: Record<string, [number, number][]> = { a: [], b: [] };
      let old = sim.snap();
      for (let i = 0; i < 30 * 60; i++) {
        sim.step(1 / 30, {}, bots);
        const s = sim.snap();
        for (const id of ['a', 'b']) way[id].unshift([s.p[id][0], s.p[id][1]]);
        if (s.w[SN.bursts] > old.w[SN.bursts]) {
          seen++;
          const [w, o] = [['a', 'b'][s.w[SN.who]], ['a', 'b'][s.w[SN.by]]];
          const [x, z] = unpackXZ(s.w[SN.at]);
          expect(old.p[w][3]).not.toBe(SS.safe);
          const near = Math.min(...way[o].slice(0, 200).map(([a, b]) => Math.hypot(a - x, b - z)));
          expect(near).toBeLessThan((thick(old.p[w][4]) + thick(old.p[o][4])) * HEAD);
        }
        old = s;
      }
    }
    expect(seen).toBeGreaterThan(5);
  });
  it('Flitzen ist schneller, kostet Länge und geht nicht unter die Anfangslänge', () => {
    const run = (b: boolean) => {
      const sim = make(1, 8);
      for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30, { a: go(Math.sin(i / 25), Math.cos(i / 25)) }, new Set());
      const l0 = sim.snap().p.a[4];
      let way = 0;
      let [x, z] = sim.snap().p.a;
      for (let i = 0; i < 20; i++) {
        sim.step(1 / 30, { a: go(Math.sin(i / 25), Math.cos(i / 25), b) }, new Set());
        const p = sim.snap().p.a;
        way += Math.hypot(p[0] - x, p[1] - z);
        [x, z] = p;
      }
      return { way, l0, l1: sim.snap().p.a[4] };
    };
    expect(run(true).way).toBeGreaterThan(run(false).way * 1.2);
    const sim = make(1, 8);
    for (let i = 0; i < 300; i++) sim.step(1 / 30, { a: go(0, 1, true) }, new Set());
    expect(sim.snap().p.a[4]).toBeGreaterThanOrEqual(SNAKE.start);
  });
  it('Wer mit dem Kopf in eine andere Schlange fährt, platzt und kommt wieder', () => {
    let seen = false;
    for (let seed = 1; seed < 12 && !seen; seed++) {
      const sim = make(2, seed);
      for (let i = 0; i < 30 * 30 && !seen; i++) {
        const s = sim.snap();
        const [ax, az] = s.p.a;
        const [bx, bz, bh] = s.p.b;
        // a jagt die Mitte von b, b fährt im Kreis
        const tx = bx - Math.sin(bh) * 1.2 - ax;
        const tz = bz - Math.cos(bh) * 1.2 - az;
        const l = Math.hypot(tx, tz) || 1;
        sim.step(1 / 30, { a: go(tx / l, -tz / l), b: go(Math.sin(i / 20), Math.cos(i / 20)) }, new Set());
        const n = sim.snap();
        if (n.w[SN.bursts] < 1 || n.w[SN.who] !== 0) continue;
        seen = true;
        expect(n.p.a[3]).toBe(SS.out);
        expect(n.w[SN.by]).toBe(1);
        expect(n.p.a[4]).toBeGreaterThanOrEqual(SNAKE.start);
        for (let k = 0; k < 30 * (SNAKE.back + 0.2); k++) sim.step(1 / 30, {}, new Set());
        expect(sim.snap().p.a[3]).toBe(SS.safe);
      }
    }
    expect(seen).toBe(true);
  });
  it('Bots spielen durch, Futter und Körper stehen regelmäßig im Schnappschuss', () => {
    const sim = make(4);
    const bots = new Set(['a', 'b', 'c', 'd']);
    let full = 0;
    while (!sim.done()) {
      sim.step(1 / 30, {}, bots);
      const s = sim.snap();
      if (s.w[SN.kind] !== 2) continue;
      full++;
      let at = SN.head + SNAKE.slots;
      for (let i = 0; i < 4; i++) at += 1 + s.w[at];
      expect(at).toBe(s.w.length);
    }
    expect(full).toBeGreaterThan(80);
    expect(Math.max(...Object.values(sim.scores()))).toBeGreaterThan(20);
  });
});

describe('Kreiselwurf', () => {
  const free = { baskets: [], trees: [] };
  /** Bogen des Fingers: ms lang, Höhe v, nach links (-) oder rechts (+) ausgebaucht, mit etwas Zittern */
  const arc = (ms: number, side: number, u = 0, v = 0.4, shake = 0): Pt[] => {
    const n = Math.max(6, Math.round(ms / 9));
    return Array.from({ length: n + 1 }, (_, i) => {
      const k = i / n;
      return { u: u * k + side * Math.sin(k * Math.PI) + Math.sin(i * 2.4) * shake, v: v * k + Math.cos(i * 1.9) * shake, t: k * ms };
    });
  };
  /** Erst Kreise (plus = im Uhrzeigersinn), dann ein Zug */
  const circled = (turns: number, stroke: Pt[], size = 0.07): Pt[] => {
    const n = Math.round(Math.abs(turns) * 26);
    // Der Kreis endet dort, wo er nach oben führt
    const at = (i: number) => (turns > 0 ? Math.PI : 0) - ((turns * Math.PI * 2) * (i - n)) / n;
    const c = Array.from({ length: n }, (_, i) => ({ u: Math.cos(at(i)) * size, v: Math.sin(at(i)) * size, t: i * 14 }));
    const [ou, t] = [Math.cos(at(n)) * size, n * 14];
    return [...c, ...stroke.map((p) => ({ u: p.u + ou, v: p.v, t: p.t + t }))];
  };
  const deg = (r: number) => (r * 180) / Math.PI;
  it('derselbe Zug gibt immer denselben Wurf: Tempo und Zittern ändern nichts', () => {
    const want = strokeOf(arc(350, -0.07, 0.1), false)!;
    expect(want.bow).toBeGreaterThan(0.8);
    for (const ms of [120, 200, 500, 900, 1600, 3000])
      for (const shake of [0, 0.004]) {
        const k = strokeOf(arc(ms, -0.07, 0.1, 0.4, shake), false)!;
        expect(Math.abs(deg(Math.atan2(k.du, k.dv) - Math.atan2(want.du, want.dv)))).toBeLessThan(2);
        expect(k.len / want.len).toBeGreaterThan(0.96);
        expect(k.len / want.len).toBeLessThan(1.04);
        expect(Math.abs(k.bow - want.bow)).toBeLessThan(0.15);
        expect(k.tight).toBe(false);
      }
  });
  it('sie fliegt die gezogene Linie: gleiches Ende, gleiche Form, gleiche Seite', () => {
    for (const side of [-0.09, -0.05, 0, 0.05, 0.09]) {
      const k = strokeOf(arc(400, side, 0.06), false)!;
      const { path } = discFly(free, discThrow(k, 0.1, 11));
      const e = path.at(-1)!;
      expect(Math.atan2(e.x, DISC.z0 - e.z)).toBeCloseTo(0.1, 1);
      expect(Math.hypot(e.x, DISC.z0 - e.z)).toBeCloseTo(11, 0);
      // Ausbauchung im Verhältnis zur Länge wie beim Finger
      const mid = path[Math.floor(path.length / 2)];
      const out = (mid.x * Math.cos(0.1) - (DISC.z0 - mid.z) * Math.sin(0.1)) / 11;
      expect(Math.abs(out - side / k.len)).toBeLessThan(0.045);
    }
  });
  it('straff wird es nur nach dem Drehen, und nur schnell und gerade', () => {
    for (const turns of [1, -1, 1.5, -2, 3]) {
      for (const [u, ms] of [[0, 140], [0.12, 180], [-0.12, 220]]) {
        const k = strokeOf(circled(turns, arc(ms, 0, u, 0.5)), true)!;
        expect(k.tight, `${turns} Umdrehungen`).toBe(true);
        // Sie geht dorthin, wohin der Finger zuletzt zieht
        expect(Math.abs(deg(Math.atan2(k.du, k.dv) - Math.atan2(u, 0.5)))).toBeLessThan(5);
      }
      // Gedreht, aber im Bogen gezogen: bleibt ein Bogen nach der gezogenen Seite, auch wenn es schnell geht
      for (const side of [0.12, -0.12])
        for (const ms of [180, 700]) {
          const k = strokeOf(circled(turns, arc(ms, side, 0, 0.45)), true)!;
          expect(k.tight).toBe(false);
          expect(Math.sign(k.bow)).toBe(-Math.sign(side));
        }
      // Gedreht, aber langsam: weich
      expect(strokeOf(circled(turns, arc(700, 0, 0, 0.45)), true)!.tight).toBe(false);
    }
    // Schnell ohne Drehen: weich
    expect(strokeOf(arc(120, 0, 0, 0.5), false)!.tight).toBe(false);
    const [w, t] = [discThrow({ bow: 1, tight: false }, 0, 11), discThrow({ bow: 0, tight: true }, 0, 11)];
    expect(t.r).toBe(DISC.far);
    expect(discFly(free, t).ms).toBeLessThan(discFly(free, w).ms);
  });
  it('nach unten gezogen oder nur getippt ist kein Wurf', () => {
    expect(strokeOf(arc(200, 0, 0, -0.4), false)).toBeNull();
    expect(strokeOf(arc(60, 0, 0, 0), false)).toBeNull();
  });
  it('Jeder Korb ist zu treffen, auch hinter Bäumen; mal braucht es einen Bogen, mal einen straffen Schuss', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const c = courseOf(seed * 7);
      expect(c).toHaveLength(DISC.duration / DISC.phase);
      expect(c[0].trees).toHaveLength(0);
      for (const L of c)
        L.baskets.forEach((b, k) => {
          expect(Math.abs(b.x)).toBeLessThan(3.2);
          const p = L.best[k][0];
          expect(p.wide, `Strecke ${seed}, Korb ${k}`).toBeGreaterThan(0.08);
          expect(discFly(L, p).hit).toBe(k);
        });
      // Baum vor dem mittleren Korb: geradeaus geht es nicht gut, im Bogen schon
      expect(c[1].best[1][0].b).not.toBe(0);
      // Tor vor dem fernen: straff hindurch
      expect(c[2].best[2].some((p) => p.b === 0)).toBe(true);
    }
  });
  it('Ein Baum hält die Scheibe auf, außen herum geht es', () => {
    const L = { baskets: [{ x: 0, z: -4 }], trees: [{ x: 0, z: 1.5 }] };
    const w = { a: 0, r: 11, b: 0, s: 0 };
    expect(discFly(L, w)).toMatchObject({ tree: true, hit: -1 });
    for (const b of [1.2, -1.2]) expect(discFly(L, { ...w, b })).toMatchObject({ tree: false, hit: 0 });
  });
  it('Bots werfen wirklich: Punkte passen zu den Würfen, bessere treffen öfter', () => {
    const mean = (d: 'easy' | 'medium' | 'hard') => Array.from({ length: 40 }, (_, i) => discBot(d, i + 1, 'b').score).reduce((a, x) => a + x, 0) / 40;
    const [e, m, h] = [mean('easy'), mean('medium'), mean('hard')];
    expect(h).toBeGreaterThan(m);
    expect(m).toBeGreaterThan(e);
    const tr = discBot('medium', 5, 'x');
    expect(discBot('medium', 5, 'x')).toEqual(tr);
    let sum = 0;
    for (const q of tr.extra!) {
      expect(discFly(layoutAt(courseOf(5), q[0]), throwOf(q)).hit).toBe(q[1]);
      if (q[1] >= 0) sum += POINTS[q[1]];
    }
    expect(sum).toBe(tr.score);
    expect(tr.steps.at(-1)![1]).toBe(tr.score);
  });
});
