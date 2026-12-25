import { describe, expect, it } from 'vitest';
import { makeRng } from '../../core/rng';
import type { Difficulty } from '../../core/types';
import { MG_BY_ID } from '../defs';
import { FLAP, flapBot, flapBotAt, flapCourse, flapDist, flapScore, flapStep, inGate, newBird } from '../sims/flap';
import { courseOf, DISC, discBot, discFly, discScore, discThrow, strokeOf, throwOf, type Pt } from '../sims/disc';
import { HEAD, SN, SNAKE, SS, packXZ, snakeSim, thick, unpackXZ } from './snakeSim';
import { areas, BST, creep, newSheet, packCells, PAINT, paintSim, PST, readPaint, splat, turnAt, unpackCells, type PaintView } from './paintSim';
import { cleanInput, type RtInput } from './types';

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
  const free = { basket: { x: 99, z: 99 }, trees: [] };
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
  it('Fünf Bahnen, jeder Korb ist zu treffen: mal braucht es einen Bogen, mal einen straffen Schuss', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const c = courseOf(seed * 7);
      expect(c).toHaveLength(DISC.lanes);
      expect(c[0].trees).toHaveLength(0);
      c.forEach((L, k) => {
        expect(Math.abs(L.basket.x)).toBeLessThan(3.2);
        if (k) expect(Math.abs(L.basket.x - c[k - 1].basket.x), 'Korb steht woanders').toBeGreaterThan(0.4);
        const p = L.best[0];
        expect(p.wide, `Spiel ${seed}, Bahn ${k + 1} (${L.kind})`).toBeGreaterThan(0.075);
        expect(discFly(L, p).hit).toBe(true);
        for (const t of L.trees) expect(Math.hypot(t.x - L.basket.x, t.z - L.basket.z)).toBeGreaterThan(1.7);
        const straight = L.best.some((q) => q.b === 0);
        // Allee und Nadelöhr: straff hindurch. Hinter Bäumen: nur im Bogen
        if (L.kind === 'schneise' || L.kind === 'nadel') expect(p.b).toBe(0);
        if (L.kind === 'baum' || L.kind === 'aussen' || L.kind === 'versteckt') expect(straight).toBe(false);
        if (L.kind === 'aussen') expect(new Set(L.best.map((q) => Math.sign(q.b))).size, 'nur eine Seite ist frei').toBe(1);
      });
    }
  });
  it('Ein Baum hält die Scheibe auf, außen herum geht es', () => {
    const L = { basket: { x: 0, z: -4 }, trees: [{ x: 0, z: 1.5 }] };
    const w = { a: 0, r: 11, b: 0, s: 0 };
    expect(discFly(L, w)).toMatchObject({ tree: true, hit: false });
    for (const b of [1.2, -1.2]) expect(discFly(L, { ...w, b })).toMatchObject({ tree: false, hit: true });
  });
  it('Bots werfen wirklich: erst nach einem Treffer kommt die nächste Bahn, bessere sind schneller', () => {
    const mean = (d: 'easy' | 'medium' | 'hard') => Array.from({ length: 60 }, (_, i) => discBot(d, i + 1, 'b').fin).reduce((a, x) => a + x, 0) / 60;
    const [e, m, h] = [mean('easy'), mean('medium'), mean('hard')];
    expect(h).toBeLessThan(m * 0.85);
    expect(m).toBeLessThan(e * 0.85);
    expect(h).toBeGreaterThan(18000);
    for (const seed of [3, 5, 8]) {
      const tr = discBot('medium', seed, 'x');
      expect(discBot('medium', seed, 'x')).toEqual(tr);
      let lane = 0;
      let before = 0;
      for (const q of tr.extra!) {
        expect(q[1]).toBe(lane);
        expect(q[0]).toBeGreaterThan(before);
        const f = discFly(courseOf(seed)[lane], throwOf(q));
        before = q[0] + f.ms;
        if (f.hit) lane++;
      }
      expect(lane).toBe(Math.min(DISC.lanes, tr.steps.length));
      expect(tr.steps.at(-1)![1]).toBe(tr.score);
    }
  });
  it('Wertung: Wer alle Körbe hat, liegt vorn, und schneller ist besser', () => {
    expect(discScore(5, 40000)).toBeGreaterThan(discScore(5, 41000));
    expect(discScore(5, DISC.duration)).toBeGreaterThan(discScore(4, 10));
    const def = MG_BY_ID.disc;
    expect(def.fmt!(discScore(5, 34200))).toBe('alle Körbe in 34,2 s');
    expect(def.fmt!(1)).toBe('1 Korb');
    expect(def.liveFmt!(3)).toBe('3/5');
  });
});

describe('Schleuderklecks', () => {
  type Way = (v: PaintView, t: number, held: number, me: { until: number; r: () => number }) => { b: boolean; x: number; y: number };
  /** Hält so lange (Sekunden) und wirft dann auf den ersten Nagel, sd daneben. lead = zielt vor den Nagel, sonst genau darauf */
  const thrower = (hold: number, sd: number, lead = true): Way => (v, t, held, me) => {
    if (t < me.until) return { b: false, x: 0, y: 0 };
    if (held < hold || !v.nails.length) return { b: true, x: 0, y: 0 };
    me.until = t + 700;
    const q = v.nails[Math.floor(Math.abs(me.r()) * 997) % v.nails.length];
    const a = lead ? 0 : turnAt(t) - turnAt(t + PAINT.fly);
    return { b: false, x: q.x * Math.cos(a) - q.y * Math.sin(a) + me.r() * sd, y: q.x * Math.sin(a) + q.y * Math.cos(a) + me.r() * sd };
  };
  const duel = (ways: Way[], seed = 1) => {
    const ids = ['a', 'b', 'c', 'd'].slice(0, ways.length);
    const sim = paintSim(ids.map((i) => [i]), makeRng(seed), {}, PAINT.duration);
    const g = makeRng(seed + 99);
    const me = ids.map(() => ({ until: 0, r: () => g.gauss(0, 1) }));
    while (!sim.done()) {
      const s = sim.snap();
      const v = readPaint(s.w);
      sim.step(1 / 30, Object.fromEntries(ids.map((id, i) => [id, cleanInput(ways[i](v, s.t, s.p[id][4], me[i]))])), new Set());
    }
    return sim.scores();
  };
  const mean = (ways: Way[], games = 6) => {
    const out: Record<string, number> = {};
    for (let k = 1; k <= games; k++) for (const [id, v] of Object.entries(duel(ways, k * 11))) out[id] = (out[id] ?? 0) + v / games;
    return out;
  };
  it('Blatt packen und auspacken, Nägel und Ballons mitschicken', () => {
    const r = makeRng(3);
    const c = Uint8Array.from({ length: PAINT.rings * PAINT.spokes }, () => r.int(0, 4));
    const d = new Uint8Array(c.length);
    const p = JSON.parse(JSON.stringify(packCells(c))) as number[];
    unpackCells(p, 0, d);
    expect([...d]).toEqual([...c]);
    expect(JSON.stringify(p).length).toBeLessThan(2700);
    const v = readPaint([1, 2, 3, 4, 1, 7, 0.5, -0.25, 900, 1, 2, 0.1, 0.2, 0.75, 1200, 1, 42]);
    expect(v).toEqual({ pct: [1, 2, 3, 4], nails: [{ id: 7, x: 0.5, y: -0.25, at: 900 }], balls: [{ who: 2, x: 0.1, y: 0.2, size: 0.75, at: 1200, st: 1 }], cells: 16 });
    expect(readPaint([0, 0, 0, 0, 0, 0]).cells).toBe(-1);
  });
  it('die Scheibe dreht sich, kehrt zweimal weich um und rollt am Ende aus', () => {
    const v = (t: number) => (turnAt(t + 10) - turnAt(t)) / 0.01;
    for (const [at, w] of PAINT.turns) expect(v(at + 2000)).toBeCloseTo(w, 2);
    for (let t = 0; t < PAINT.duration; t += 50) expect(Math.abs(v(t + 50) - v(t))).toBeLessThan(0.2);
    expect(v(PAINT.duration - 200)).toBeCloseTo(0, 5);
  });
  it('ein Ballon platzt nur auf einem Nagel: Dann gibt es Farbe, der Nagel versinkt, und woanders kommt ein neuer', () => {
    for (const miss of [false, true]) {
      const sim = paintSim([['a'], ['b']], makeRng(5), {}, PAINT.duration);
      const run = (sec: number, i: { b: boolean; x: number; y: number }) => {
        for (let k = 0; k < sec * 30; k++) sim.step(1 / 30, { a: cleanInput(i) }, new Set());
        return readPaint(sim.snap().w);
      };
      const all = run(0.6, { b: true, x: 0, y: 0 }).nails;
      expect(all).toHaveLength(PAINT.nails + 2);
      // Daneben: die Stelle, die am weitesten von allen Nägeln weg ist
      let spot = { ...all[0] };
      if (miss) {
        let far = 0;
        for (let x = -0.9; x < 1; x += 0.1) for (let y = -0.4; y < 0.4; y += 0.1) {
          const d = Math.min(...all.map((q) => Math.hypot(q.x - x, q.y - y)));
          if (d > far) [far, spot] = [d, { ...spot, x, y }];
        }
        expect(far).toBeGreaterThan(0.2);
      }
      const v = run(PAINT.fly / 1000 + 0.15, { b: false, x: spot.x, y: spot.y });
      expect(v.balls).toHaveLength(1);
      expect(v.balls[0].st).toBe(miss ? BST.boing : BST.splat);
      expect(v.pct[0] > 2).toBe(!miss);
      expect(v.nails.some((q) => q.id === all[0].id)).toBe(miss);
      const later = run(1, { b: false, x: 0, y: 0 });
      expect(later.nails).toHaveLength(PAINT.nails + 2);
      expect(later.balls).toHaveLength(0);
    }
  });
  it('ein voller Ballon gibt einen viel größeren Klecks, zu lange gehalten platzt er in der Hand', () => {
    const area = (size: number) => {
      const s = newSheet();
      splat(s, 0.5, 1, size, 1, 1, makeRng(2).next);
      const at = areas(s.c)[0];
      while (creep(s, 1));
      expect(areas(s.c)[0]).toBeGreaterThan(at * 1.02);
      return areas(s.c)[0];
    };
    expect(area(1)).toBeGreaterThan(area(0) * 2.5);
    expect(area(1)).toBeLessThan(16);
    const sim = paintSim([['a'], ['b']], makeRng(5), {}, PAINT.duration);
    const hold = (sec: number, b = true) => {
      for (let k = 0; k < sec * 30; k++) sim.step(1 / 30, { a: { x: 0, y: 0, b } }, new Set());
      return sim.snap().p.a[3];
    };
    expect(hold(PAINT.pop - 0.2)).toBe(PST.hold);
    expect(hold(0.4)).toBe(PST.mess);
    // Wer einfach weiter drückt, bekommt keinen neuen
    expect(hold(PAINT.mess / 1000 + 1)).toBe(PST.idle);
    hold(0.1, false);
    expect(hold(0.2)).toBe(PST.hold);
  });
  it('ein ganz kurzer Tipp kommt auch an', () => {
    const sim = paintSim([['a'], ['b']], makeRng(5), {}, PAINT.duration);
    sim.step(1 / 30, { a: { x: 0, y: 0, b: true } }, new Set());
    sim.step(1 / 30, { a: { x: 0.2, y: 0.1, b: false } }, new Set());
    expect(readPaint(sim.snap().w).balls).toMatchObject([{ who: 0, x: 0.2, y: 0.1 }]);
  });
  it('Vorhalten, gutes Zielen und volle Ballons lohnen sich', () => {
    let r = mean([thrower(1, 0.05), thrower(1, 0.05, false)]);
    expect(r.a).toBeGreaterThan(r.b * 1.8);
    r = mean([thrower(1, 0.05), thrower(1, 0.13)]);
    expect(r.a).toBeGreaterThan(r.b * 1.2);
    r = mean([thrower(1, 0.08), thrower(0.1, 0.08)]);
    expect(r.a).toBeGreaterThan(r.b * 1.1);
  });
  it('jeder Platz ist gleich gut: Wer dasselbe tut, bekommt ungefähr dasselbe', () => {
    for (const k of [2, 3, 4]) {
      const v = Object.values(mean(Array.from({ length: k }, () => thrower(0.8, 0.08)), 16));
      expect(Math.max(...v) - Math.min(...v), `zu ${k}`).toBeLessThan(9);
    }
  });
  it('Bots: beide Seiten gewinnen mal, stärkere öfter, und am Ende steht das Bild still', () => {
    const run = (n: number, seed: number, d: Difficulty[]) => {
      const ids = ['a', 'b', 'c', 'd'].slice(0, n);
      const sim = paintSim(ids.map((i) => [i]), makeRng(seed), Object.fromEntries(ids.map((i, k) => [i, d[k]])), PAINT.duration);
      const bots = new Set(ids);
      let held = '';
      while (!sim.done()) {
        sim.step(1 / 30, {}, bots);
        const s = sim.snap();
        expect(s.w[0] + s.w[1] + s.w[2] + s.w[3]).toBeLessThan(100.5);
        if (s.t < PAINT.play + 1700) held = JSON.stringify(sim.scores());
      }
      expect(JSON.stringify(sim.scores())).toBe(held);
      return sim.scores();
    };
    const wins = [0, 0];
    let strong = 0;
    for (let s = 1; s <= 24; s++) {
      const e = run(2, s * 13, ['medium', 'medium']);
      wins[e.a > e.b ? 0 : 1]++;
      const q = run(2, s * 7 + 1, ['hard', 'easy']);
      if (q.a > q.b) strong++;
    }
    expect(Math.min(...wins)).toBeGreaterThan(5);
    expect(strong).toBeGreaterThanOrEqual(17);
    const four = run(4, 5, ['hard', 'medium', 'medium', 'easy']);
    expect(Math.min(...Object.values(four))).toBeGreaterThan(4);
  });
});
