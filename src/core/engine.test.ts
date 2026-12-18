import { describe, expect, it } from 'vitest';
import { Engine, type Scheduler } from './engine';
import { BOARD, distance } from './board';
import { MG_BY_ID, evaluate } from '../minigames/defs';
import type { GameState } from './types';
import { makeRng } from './rng';

/** Virtuelle Uhr: führt Timer der Reihe nach aus, ohne zu warten. */
function fakeClock() {
  let now = 0;
  let seq = 0;
  const q: { at: number; seq: number; fn: () => void; dead?: boolean }[] = [];
  const sched: Scheduler = {
    set(ms, fn) {
      const t = { at: now + ms, seq: seq++, fn };
      q.push(t);
      return t;
    },
    clear(h) {
      (h as { dead?: boolean }).dead = true;
    },
  };
  const run = (until: () => boolean, max = 200000) => {
    for (let i = 0; i < max && !until(); i++) {
      q.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const t = q.shift();
      if (!t) return;
      now = t.at;
      if (!t.dead) t.fn();
    }
  };
  return { sched, run, now: () => now };
}

function setup(seed: number, mode: 'ffa' | 'teams', humans: string[], total: number) {
  const clock = fakeClock();
  const e = new Engine({ code: 'TEST', display: 'tv', seed, scheduler: clock.sched });
  humans.forEach((h, i) => e.dispatch(h, { t: 'join', name: h, char: (['fox', 'frog', 'bear', 'bunny'] as const)[i] }));
  e.dispatch(null, { t: 'settings', patch: { mode, total, rounds: 6, botDiff: 'hard' } }, true);
  return { e, clock };
}

describe('Brett', () => {
  it('ist zusammenhängend und jedes Feld führt zurück zum Start', () => {
    for (const sp of BOARD.spaces) expect(distance(BOARD, sp.id, BOARD.start)).toBeLessThan(Infinity);
    expect(BOARD.spaces[5].next).toHaveLength(2);
  });
});

describe('Bogen-Duell', () => {
  it('Ringe: Mitte 10, Rand 1, daneben 0 (Radius 0,75)', async () => {
    const { ringPoints } = await import('../minigames/archery');
    expect(ringPoints(0)).toBe(10);
    expect(ringPoints(0.05)).toBe(10);
    expect(ringPoints(-0.4)).toBe(5);
    expect(ringPoints(0.72)).toBe(1);
    expect(ringPoints(0.8)).toBe(0);
  });
  it('Seitenansicht: jede Entfernung ist bei jedem Wind mit einer 10 treffbar', async () => {
    const { simulate, DISTS } = await import('../minigames/archery');
    for (const d of DISTS)
      for (const w of [-1.6, 0, 1.6]) {
        let best = 0;
        for (let a = 0; a < 1.3 && best < 10; a += 0.01) for (let v = 5; v <= 17 && best < 10; v += 0.02) best = Math.max(best, simulate(a, v, d, w).pts);
        expect(best).toBe(10);
      }
    // zu schwach landet im Gras, sehr steil fliegt drüber
    expect(simulate(0.1, 5, 8, 0).end).toBe('ground');
    expect(simulate(0.9, 17, 8, 0).end).toBe('ground');
  });
  it('Bots treffen genau ihre geplante Punktzahl', async () => {
    const { aimFor, DISTS } = await import('../minigames/archery');
    const r = makeRng(3);
    let bad = 0;
    for (let k = 0; k < 300; k++) {
      const pts = r.int(0, 10);
      const s = aimFor(pts, r.next() < 0.5 ? -1 : 1, r.next(), 0.25 + r.next() * 0.38, DISTS[k % 3], (r.next() - 0.5) * 3.2);
      if (s.f.pts !== pts) bad++;
    }
    expect(bad).toBe(0);
  });
});

describe('Minispiel-Wertung', () => {
  it('jeder gegen jeden: 10/5/2/0', () => {
    const r = evaluate(MG_BY_ID.catcher, [['a'], ['b'], ['c'], ['d']], { a: 30, b: 20, c: 10, d: 5 });
    expect(r.rewards).toEqual({ a: 10, b: 5, c: 2, d: 0 });
    expect(r.winners).toEqual(['a']);
  });
  it('1 gegen 3 vergleicht den Durchschnitt', () => {
    const r = evaluate(MG_BY_ID.reaction, [['a'], ['b', 'c', 'd']], { a: 900, b: 800, c: 1000, d: 1200 });
    expect(r.winners).toEqual(['a']);
  });
  it('fehlende Ergebnisse zählen als schlechtester Wert', () => {
    const r = evaluate(MG_BY_ID.tower, [['a'], ['b']], { a: 1 });
    expect(r.winners).toEqual(['a']);
  });
});

describe('Engine', () => {
  for (const [label, mode, humans, total] of [
    ['1 gegen 1 Bot', 'ffa', ['h1'], 2],
    ['3 Menschen + 1 Bot', 'ffa', ['h1', 'h2', 'h3'], 4],
    ['2 Menschen gegen 2 Bots (Team)', 'teams', ['h1', 'h2'], 4],
    ['1 gegen 1 gegen 1', 'ffa', ['h1'], 3],
  ] as const) {
    it(`spielt eine komplette Partie: ${label}`, () => {
      for (let seed = 1; seed <= 15; seed++) {
        const { e, clock } = setup(seed, mode, [...humans], total);
        // Menschen trennen sich -> Bots übernehmen, so läuft das Spiel allein durch
        e.dispatch(null, { t: 'start' }, true);
        for (const h of humans) e.setConnected(h, false);
        const seenGames = new Set<string>();
        e.onChange((s: GameState) => {
          if (s.phase.k === 'mgIntro') seenGames.add(s.phase.game);
          // Invarianten
          for (const p of Object.values(s.players)) {
            expect(p.confetti).toBeGreaterThanOrEqual(0);
            expect(p.items.length).toBeLessThanOrEqual(3);
            expect(BOARD.spaces[p.pos]).toBeDefined();
          }
        });
        clock.run(() => e.s.phase.k === 'over');
        expect(e.s.phase.k).toBe('over');
        expect(Object.keys(e.s.players)).toHaveLength(total);
        if (mode === 'teams') {
          expect(Object.values(e.s.players).filter((p) => p.team === 0)).toHaveLength(2);
        }
        expect(seenGames.size).toBeGreaterThan(0);
      }
    });
  }

  it('Startwürfeln: höchste Zahl beginnt, Gleichstand wird nachgewürfelt', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { e, clock } = setup(seed, 'ffa', ['h1'], 4);
      e.dispatch(null, { t: 'start' }, true);
      expect(e.s.phase.k).toBe('order');
      let last: Extract<GameState['phase'], { k: 'order' }> | null = null;
      e.onChange((s: GameState) => {
        if (s.phase.k === 'order') last = JSON.parse(JSON.stringify(s.phase));
      });
      e.dispatch('h1', { t: 'roll' });
      e.dispatch('h1', { t: 'roll' }); // doppelt zählt nicht
      clock.run(() => e.s.phase.k === 'roundIntro' || (e.s.phase.k === 'order' && e.s.phase.need.includes('h1')));
      while (e.s.phase.k === 'order') {
        if (e.s.phase.need.includes('h1')) e.dispatch('h1', { t: 'roll' });
        clock.run(() => e.s.phase.k === 'roundIntro' || (e.s.phase.k === 'order' && e.s.phase.need.includes('h1')));
      }
      const ph = last!;
      expect(ph.ranking).toEqual(e.s.order);
      expect(ph.rolls.h1[0]).toBeGreaterThan(0);
      const r = e.s.order.map((id) => ph.rolls[id]);
      for (let i = 1; i < r.length; i++) expect(r[i - 1].join(',') > r[i].join(',') || r[i - 1][0] > r[i][0]).toBe(true);
    }
  });

  it('wartet auf menschliche Eingaben und akzeptiert Würfeln/Kaufen', () => {
    const { e, clock } = setup(7, 'ffa', ['h1'], 2);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'turn' && e.s.phase.pid === 'h1');
    expect(e.s.phase.k).toBe('turn');
    e.dispatch('h1', { t: 'roll' });
    expect(e.s.phase.k).toBe('roll');
    clock.run(() => e.s.phase.k === 'mgIntro' || (e.s.phase.k === 'turn' && e.s.phase.pid === 'h1'));
    // Fremde dürfen nicht für jemand anderen würfeln
    if (e.s.phase.k === 'turn') {
      e.dispatch('bot1', { t: 'roll' });
      expect(e.s.phase.k).toBe('turn');
    }
  });

  it('menschliche Spieler spielen eine ganze Partie mit Eingaben', () => {
    const { e, clock } = setup(3, 'ffa', ['h1', 'h2', 'h3', 'h4'], 4);
    e.dispatch(null, { t: 'start' }, true);
    const played = new Set<number>();
    let bought = 0;
    let duels = 0;
    for (let guard = 0; guard < 5000 && e.s.phase.k !== 'over'; guard++) {
      const ph = e.s.phase;
      if (ph.k === 'turn') e.dispatch(ph.pid, { t: 'roll' });
      else if (ph.k === 'order') for (const h of ph.need) e.dispatch(h, { t: 'roll' });
      else if (ph.k === 'branch') e.dispatch(ph.pid, { t: 'branch', to: ph.options[1] });
      else if (ph.k === 'duel') {
        e.dispatch(ph.pid, { t: 'duel', pid: ph.options[0] });
        duels++;
      }
      else if (ph.k === 'trophy' && ph.canBuy) {
        e.dispatch(ph.pid, { t: 'buy', yes: true });
        bought++;
      } else if (ph.k === 'mgIntro') for (const h of ['h1', 'h2', 'h3', 'h4']) e.dispatch(h, { t: 'ready' });
      else if (ph.k === 'mgPlay') {
        for (const h of ['h1', 'h2', 'h3', 'h4']) e.dispatch(h, { t: 'score', value: h.charCodeAt(1) * 3 });
        if (!ph.duel) played.add(ph.seed);
      }
      const before = e.s.rev;
      clock.run(() => e.s.rev !== before);
    }
    expect(e.s.phase.k).toBe('over');
    expect(played.size).toBe(6);
    expect(duels).toBeGreaterThanOrEqual(0);
    const trophies = Object.values(e.s.players).reduce((a, p) => a + p.trophies, 0);
    expect(trophies).toBeGreaterThanOrEqual(bought);
  });

  it('Nur-Minispiele-Modus spielt jede Runde ein Minispiel, ohne Brett', () => {
    const { e, clock } = setup(5, 'ffa', ['h1'], 4);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, rounds: 8 } }, true);
    const games: string[] = [];
    e.onChange((s: GameState) => {
      expect(['turn', 'roll', 'move', 'roundIntro']).not.toContain(s.phase.k);
      if (s.phase.k === 'mgIntro' && games.at(-1) !== s.phase.game) games.push(s.phase.game);
    });
    e.dispatch(null, { t: 'start' }, true);
    e.setConnected('h1', false);
    clock.run(() => e.s.phase.k === 'over');
    expect(e.s.phase.k).toBe('over');
    expect(new Set(games).size).toBe(8);
  });

  it('Testmodus mit gewähltem Spiel spielt nur dieses', () => {
    for (const pick of ['ice', 'frost', 'tug']) {
      const { e, clock } = setup(9, 'ffa', ['h1'], 3);
      e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: pick, rounds: 3 } }, true);
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      const seen = new Set<string>();
      e.onChange((s: GameState) => s.phase.k === 'mgResult' && seen.add(s.phase.game));
      clock.run(() => e.s.phase.k === 'over');
      expect([...seen]).toEqual([pick]);
    }
  });

  it('Auswertung wartet, bis alle Menschen weiter tippen', () => {
    const { e, clock } = setup(5, 'ffa', ['h1', 'h2'], 3);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'tower', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'mgIntro');
    e.dispatch('h1', { t: 'ready' });
    e.dispatch('h2', { t: 'ready' });
    clock.run(() => e.s.phase.k === 'mgPlay');
    e.dispatch('h1', { t: 'score', value: 5 });
    e.dispatch('h2', { t: 'score', value: 3 });
    clock.run(() => e.s.phase.k === 'mgResult');
    // Ohne Tippen passiert lange nichts (erst die Notbremse nach 90 s)
    const t0 = clock.now();
    let stepAt = 0;
    e.onChange((st: GameState) => {
      if (!stepAt && st.phase.k === 'mgResult' && st.phase.step) stepAt = clock.now() - t0;
    });
    const probe = e.s.phase;
    expect(probe.k === 'mgResult' && !probe.step).toBe(true);
    let ph = e.s.phase;
    expect(ph.k === 'mgResult' && !ph.step).toBe(true);
    e.dispatch('h1', { t: 'ok' });
    ph = e.s.phase;
    expect(ph.k === 'mgResult' && !ph.step).toBe(true);
    e.dispatch('h2', { t: 'ok' });
    ph = e.s.phase;
    expect(ph.k === 'mgResult' && ph.step).toBe('stand');
    e.dispatch('h1', { t: 'ok' });
    e.dispatch('h2', { t: 'ok' });
    expect(e.s.phase.k).not.toBe('mgResult');
    expect(stepAt).toBe(0);
  });

  it('Auswertung: Notbremse nach 90 s, falls niemand tippt', () => {
    const { e, clock } = setup(5, 'ffa', ['h1'], 2);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'tower', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'mgIntro');
    e.dispatch('h1', { t: 'ready' });
    clock.run(() => e.s.phase.k === 'mgPlay');
    e.dispatch('h1', { t: 'score', value: 5 });
    clock.run(() => e.s.phase.k === 'mgResult');
    const t0 = clock.now();
    clock.run(() => e.s.phase.k === 'mgResult' && e.s.phase.step === 'stand');
    expect(clock.now() - t0).toBeGreaterThanOrEqual(90000);
  });

  it('Duell: Sieger nimmt dem Verlierer den Einsatz ab', () => {
    let found = false;
    for (let seed = 1; seed <= 30 && !found; seed++) {
      const { e, clock } = setup(seed, 'ffa', ['h1'], 3);
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      e.onChange((s: GameState) => {
        if (s.phase.k === 'mgResult' && s.phase.duel) {
          found = true;
          const sum = Object.values(s.phase.rewards).reduce((a, b) => a + b, 0);
          expect(sum).toBe(0);
          expect(s.phase.teams).toHaveLength(2);
        }
      });
      clock.run(() => e.s.phase.k === 'over');
    }
    expect(found).toBe(true);
  });
});

describe('Echtzeit-Spiele', () => {
  it('Kurbel-Express: Bot-Teams kommen ins Ziel, schwere sind schneller, Team bekommt gleiche Wertung', async () => {
    const { crankSim } = await import('../minigames/rt/crankSim');
    const { makeRng } = await import('./rng');
    const sim = crankSim([['a', 'b'], ['c', 'd']], makeRng(3), { a: 'easy', b: 'easy', c: 'hard', d: 'hard' }, 60000);
    const bots = new Set(['a', 'b', 'c', 'd']);
    for (let n = 0; n < 60 * 30 + 5 && !sim.done(); n++) sim.step(1 / 30, {}, bots);
    const sc = sim.scores();
    expect(sc.a).toBe(sc.b);
    expect(sc.c).toBe(sc.d);
    expect(sc.c).toBeGreaterThan(1000);
    expect(sc.c).toBeGreaterThan(sc.a);
  });
  it('Kurbel-Express: Einzelspieler bekommt einen Helfer', async () => {
    const { crankSim } = await import('../minigames/rt/crankSim');
    const { makeRng } = await import('./rng');
    const sim = crankSim([['a'], ['c']], makeRng(5), { a: 'medium', c: 'medium' }, 60000);
    const bots = new Set(['a', 'c']);
    for (let n = 0; n < 60 * 30 + 5 && !sim.done(); n++) sim.step(1 / 30, {}, bots);
    expect(Object.keys(sim.snap().p)).toContain('_h0');
    expect(sim.scores().a).toBeGreaterThan(1000);
  });
  it('Eisscholle endet und vergibt Überlebenszeiten', async () => {
    const { iceSim } = await import('../minigames/rt/iceSim');
    const { makeRng } = await import('./rng');
    const ids = ['a', 'b', 'c', 'd'];
    const sim = iceSim(ids.map((i) => [i]), makeRng(4), { a: 'hard', b: 'hard', c: 'easy', d: 'medium' }, 45000);
    let n = 0;
    while (!sim.done() && n < 45 * 30 + 5) {
      sim.step(1 / 30, {}, new Set(ids));
      n++;
    }
    const sc = sim.scores();
    expect(Object.keys(sc)).toHaveLength(4);
    // Die Bots sollen sich tatsächlich gegenseitig herunterschubsen
    expect(Object.values(sc).filter((v) => v < 45).length).toBeGreaterThan(0);
  });

  it('Frostjagd: Ergebnis ist eindeutig (Jäger gegen Läufer)', async () => {
    const { frostSim } = await import('../minigames/rt/frostSim');
    const { makeRng } = await import('./rng');
    let hunterWins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sim = frostSim([['h'], ['a', 'b', 'c']], makeRng(seed), { h: 'medium', a: 'medium', b: 'medium', c: 'medium' }, 35000);
      while (!sim.done()) sim.step(1 / 30, {}, new Set(['h', 'a', 'b', 'c']));
      const sc = sim.scores();
      // Entweder der Fänger gewinnt (3, alle anderen 0) oder er bekommt 0 und die anderen 1 oder 2
      if (sc.h === 3) expect([sc.a, sc.b, sc.c]).toEqual([0, 0, 0]);
      else {
        expect(sc.h).toBe(0);
        expect([sc.a, sc.b, sc.c].every((v) => v === 1 || v === 2)).toBe(true);
        expect([sc.a, sc.b, sc.c].some((v) => v === 2)).toBe(true);
        const ev = evaluate(MG_BY_ID.frost, [['h'], ['a', 'b', 'c']], sc);
        expect(ev.rewards.h).toBe(0);
        for (const id of ['a', 'b', 'c']) expect(ev.rewards[id]).toBe(sc[id] === 2 ? 10 : 4);
        expect(ev.winners.sort()).toEqual(['a', 'b', 'c'].filter((id) => sc[id] === 2));
      }
      if (sc.h === 3) hunterWins++;
    }
    // ausgeglichen: weder Jäger noch Läufer gewinnen immer
    expect(hunterWins).toBeGreaterThan(0);
    expect(hunterWins).toBeLessThan(12);
  });
});

describe('Hüpf-Parcours', () => {
  it('Strecke ist schaffbar: keine Wiese komplett zu, jede Fluss- und Straßenreihe hat Lücken bzw. Flöße', async () => {
    const { crossCourse, CROSS, platformAt } = await import('../minigames/crossCourse');
    const { makeRng } = await import('./rng');
    for (let seed = 1; seed < 30; seed++) {
      const rows = crossCourse(makeRng(seed));
      expect(rows.length).toBe(CROSS.rows + 1);
      expect(rows.at(-1)!.kind).toBe('goal');
      for (const r of rows) {
        if (r.kind === 'grass') expect(r.block.length).toBeLessThan(CROSS.cols * 2);
        if (r.kind === 'river') {
          // irgendwann innerhalb von 6 s liegt in der Mitte ein Floß
          let ok = false;
          for (let t = 0; t < 6 && !ok; t += 0.1) for (let x = -2; x <= 2 && !ok; x++) ok = !!platformAt(r, x, t);
          expect(ok).toBe(true);
        }
      }
    }
  });
});

describe('Übungsmodus', () => {
  const toIntro = (practice: boolean) => {
    const { e, clock } = setup(5, 'ffa', ['h1', 'h2'], 3);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'tower', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'mgIntro');
    if (practice) e.dispatch('h1', { t: 'practice', on: true });
    const t0 = clock.now();
    clock.run(() => e.s.phase.k === 'mgPlay');
    return { e, waited: clock.now() - t0 };
  };
  it('startet ohne Übende nach dem normalen Autostart', () => {
    const { waited } = toIntro(false);
    expect(waited).toBeLessThan(45000);
  });
  it('wartet auf Übende, aber höchstens 3 Minuten', () => {
    const { waited, e } = toIntro(true);
    expect(waited).toBeGreaterThanOrEqual(180000);
    expect(waited).toBeLessThan(190000);
    expect(e.s.phase.k).toBe('mgPlay');
  });
});

describe('Minigolf', () => {
  it('jede Bahn ist mit guten Schlägen in höchstens 2 Schlägen schaffbar', async () => {
    const { HOLES, simShot } = await import('../minigames/golfCourse');
    for (const h of HOLES) {
      const dist = (p: { x: number; z: number }) => Math.hypot(p.x - h.cup[0], p.z - h.cup[1]);
      let front = [{ x: h.tee[0], z: h.tee[1], t: 0 }];
      let best = 0;
      for (let s = 1; s <= 2 && !best; s++) {
        const next: { x: number; z: number; t: number }[] = [];
        for (const p of front)
          for (let a = 0; a < 90; a++)
            for (let k = 1; k <= 10; k++) {
              const r = simShot(h, p.x, p.z, (a / 90) * Math.PI * 2, k / 10, p.t);
              if (r.ev === 'sink') best = best || s;
              else if (r.ev !== 'water') next.push({ x: r.b.x, z: r.b.z, t: p.t + r.t + 2 });
            }
        front = next.sort((a, b) => dist(a) - dist(b)).slice(0, 5);
      }
      expect(best, h.name).toBeGreaterThan(0);
    }
  });
  it('Wertung: offene Löcher zählen 7, Bots verteilen ihre Schläge', async () => {
    const { golfScore, splitStrokes } = await import('../minigames/golfCourse');
    expect(golfScore([2, 3], 2)).toBe(12);
    expect(golfScore([], 0)).toBe(21);
    expect(splitStrokes(10)).toEqual([4, 3, 3]);
    expect(splitStrokes(21)).toEqual([7, 7, 7]);
  });
});
