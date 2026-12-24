import { describe, expect, it } from 'vitest';
import { makeRng } from '../../core/rng';
import { FLAP, flapBot, flapBotAt, flapCourse, flapDist, flapScore, flapStep, inGate, newBird } from '../sims/flap';
import { courseOf, DISC, discBot, discFly, discThrow, layoutAt, POINTS, strokeOf, throwOf, type Stroke } from '../sims/disc';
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
  const soft: Stroke = { len: 0.45, v: 1.3, bow: 1.2, spin: 0 };
  const tight: Stroke = { len: 0.8, v: 4, bow: 0.3, spin: 2 };
  /** Größter Abstand des Flugs von der geraden Verbindung */
  const bulge = (k: Stroke) => {
    const { path } = discFly(free, discThrow(k, 0));
    return Math.max(...path.map((p) => Math.abs(p.x)));
  };
  it('kurzer Bogen gibt einen weiten Bogen, drehen und schnell durchziehen einen straffen, geraden Schuss', () => {
    const [w, t] = [discThrow(soft, 0), discThrow(tight, 0)];
    expect(bulge(soft)).toBeGreaterThan(1.5);
    expect(bulge(tight)).toBeLessThan(0.3);
    expect(t.r).toBeGreaterThan(w.r + 4);
    // Der straffe Schuss ist viel schneller, obwohl er weiter fliegt
    expect(discFly(free, t).ms).toBeLessThan(discFly(free, w).ms);
    // Beide enden da, wohin man gezogen hat, und der Bogen geht auf die Seite, auf die man ihn zieht
    for (const k of [soft, { ...soft, bow: -1.2 }]) {
      const { path } = discFly(free, discThrow(k, 0.1));
      const e = path.at(-1)!;
      expect(Math.atan2(e.x, DISC.z0 - e.z)).toBeCloseTo(0.1, 1);
      expect(Math.sign(path[Math.floor(path.length / 2)].x - e.x / 2)).toBe(-Math.sign(k.bow));
    }
  });
  it('Tempo und Länge des Zugs geben Weite; schnell ohne Drehen eiert, Drehen beruhigt', () => {
    const r = (k: Partial<Stroke>) => discThrow({ ...soft, ...k }, 0).r;
    expect(r({ v: 2.5 })).toBeGreaterThan(r({}) + 1);
    expect(r({ len: 0.7 })).toBeGreaterThan(r({}) + 1);
    const e = [0, 1, 2, 3].map((spin) => discThrow({ ...tight, spin }, 0).e);
    expect(e[0]).toBeGreaterThan(0.6);
    // Eine Umdrehung reicht schon für einen ruhigen, straffen Schuss
    expect(e[1]).toBeLessThan(0.15);
    expect(discThrow({ ...tight, spin: 1 }, 0).s).toBeGreaterThan(0.75);
    expect(e[3]).toBe(0);
    expect(discThrow(soft, 0).e).toBe(0);
  });
  it('liest den Zug aus den Fingerpunkten: Richtung, Krümmung und das Drehen davor', () => {
    const line = (n: number, f: (k: number) => [number, number], ms: number, t0 = 0) => Array.from({ length: n + 1 }, (_, i) => ({ u: f(i / n)[0], v: f(i / n)[1], t: t0 + (ms * i) / n }));
    const up = strokeOf(line(12, (k) => [0.1 * k, 0.5 * k], 250), 0)!;
    expect(up.bow).toBeCloseTo(0);
    expect(Math.atan2(up.du, up.dv)).toBeCloseTo(Math.atan2(0.1, 0.5));
    expect(up.v).toBeCloseTo(Math.hypot(0.1, 0.5) / 0.25, 1);
    // Links ausholen, nach rechts oben zurück: Rechtskurve
    const bow = strokeOf(line(16, (k) => [-Math.sin(k * Math.PI) * 0.08, 0.4 * k], 300), 0)!;
    expect(bow.bow).toBeGreaterThan(1);
    expect(strokeOf(line(16, (k) => [Math.sin(k * Math.PI) * 0.08, 0.4 * k], 300), 0)!.bow).toBeCloseTo(-bow.bow);
    // Zwei Runden kreisen, dann schnell gerade nach oben: straff und gerade
    const ring = line(40, (k) => [Math.cos(k * 4 * Math.PI) * 0.09, Math.sin(k * 4 * Math.PI) * 0.09], 900);
    const shot = strokeOf([...ring, ...line(8, (k) => [0.09, 0.09 + 0.6 * k], 150, 920)], 2)!;
    const w = discThrow(shot, 0);
    expect(w.s).toBeGreaterThan(0.75);
    expect(Math.abs(w.b)).toBeLessThan(0.15);
    // Nach unten gezogen oder nur getippt ist kein Wurf
    expect(strokeOf(line(8, (k) => [0, -0.4 * k], 200), 0)).toBeNull();
    expect(strokeOf(line(2, () => [0, 0], 60), 0)).toBeNull();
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
    const w = { a: 0, r: 11, b: 0, e: 0, s: 0.2 };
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
