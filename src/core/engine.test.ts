import { describe, expect, it } from 'vitest';
import { Engine, type Scheduler } from './engine';
import { BOARD, BOARDS, distance, setBoard } from './board';
import { BONUS, BONUS_IDS, bonusPool, bonusValue, bonusWinner } from './bonus';
import { MG_BY_ID, evaluate } from '../minigames/defs';
import type { GameState } from './types';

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

/** Ohne Zeitlimit wartet das Spiel auf Menschen: h1 würfelt am Start mit und nimmt an Abzweigungen den ersten Weg */
function h1Acts(e: Engine) {
  const ph = e.s.phase;
  if (ph.k === 'order' && ph.need.includes('h1')) e.dispatch('h1', { t: 'roll' });
  if (ph.k === 'branch' && ph.pid === 'h1') e.dispatch('h1', { t: 'branch', to: ph.options[0] });
  return false;
}

/** Startwürfeln: der Mensch wirft mit, sobald er dran ist */
function rollIn(e: Engine) {
  const ph = e.s.phase;
  if (ph.k === 'order') for (const h of ['h1', 'h2']) if (ph.need.includes(h)) e.dispatch(h, { t: 'roll' });
  return false;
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
    expect(BOARD.spaces.filter((sp) => sp.next.length === 2).length).toBeGreaterThan(0);
  });
});

describe('Rundenzahl', () => {
  it('5er-Schritte ab 10 (Testmodus ab 5), mit Empfehlung pro Brett', async () => {
    const { ROUNDS, fitRounds, minRounds, recRounds, roundsAfter } = await import('./rounds');
    const { BOARDS } = await import('./board');
    for (const b of Object.values(BOARDS)) expect(fitRounds(b.rounds, false)).toBe(b.rounds);
    expect(new Set(Object.values(BOARDS).map((b) => b.rounds)).size).toBeGreaterThan(1);
    expect(minRounds(false)).toBe(10);
    expect(fitRounds(5, false)).toBe(10);
    expect(fitRounds(5, true)).toBe(5);
    expect(fitRounds(999, false)).toBe(ROUNDS.max);
    // Empfehlung wandert beim Brettwechsel mit, eine eigene Zahl bleibt
    const cur = { rounds: recRounds('konfetti'), board: 'konfetti', mgOnly: false };
    expect(roundsAfter(cur, { board: 'torte' })).toBe(recRounds('torte'));
    expect(roundsAfter({ ...cur, rounds: 30 }, { board: 'torte' })).toBe(30);
    expect(roundsAfter(cur, { rounds: 25 })).toBe(25);
    // Zurück aus dem Testmodus mit 5 Minispielen
    expect(roundsAfter({ ...cur, rounds: 5, mgOnly: true }, { mgOnly: false })).toBe(10);
    // Die Engine nimmt auch lange Partien an
    const { e } = setup(1, 'ffa', ['h1'], 4);
    e.dispatch(null, { t: 'settings', patch: { rounds: 50 } }, true);
    expect(e.s.settings.rounds).toBe(50);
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
  it('Modus-Rad zu viert: Hälfte jeder gegen jeden, je ein Viertel 2 gegen 2 und 1 gegen 3', () => {
    const { e } = setup(11, 'ffa', ['h1'], 4);
    e.dispatch(null, { t: 'start' }, true);
    const count: Record<string, number> = {};
    const spins = 2000;
    for (let i = 0; i < spins; i++) {
      (e as unknown as { startMgIntro(): void }).startMgIntro();
      const ph = e.s.phase;
      if (ph.k !== 'mgIntro') throw new Error(ph.k);
      expect([...ph.modes!].sort()).toEqual(['1 gegen 3', '2 gegen 2', 'Jeder gegen jeden', 'Jeder gegen jeden']);
      const shape = ph.teams.map((t) => t.length).join();
      count[shape] = (count[shape] ?? 0) + 1;
    }
    expect(count['1,1,1,1'] / spins).toBeCloseTo(0.5, 1);
    expect(count['2,2'] / spins).toBeCloseTo(0.25, 1);
    expect(count['1,3'] / spins).toBeCloseTo(0.25, 1);
  });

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
            expect(p.items.length).toBeLessThanOrEqual(6);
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
    clock.run(() => h1Acts(e) || (e.s.phase.k === 'turn' && e.s.phase.pid === 'h1'));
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

  it('schlichte Feld-Meldungen gehen von selbst weiter, Ereignisse warten aufs Antippen', () => {
    for (const [space, quick, seed] of [['plus', true, 4], ['minus', true, 5], ['event', false, 6], ['event', false, 7]] as const) {
      const clock = fakeClock();
      const e = new Engine({ code: 'TEST', display: 'tv', seed, scheduler: clock.sched, debug: { space } });
      e.dispatch('h1', { t: 'join', name: 'h1', char: 'fox' });
      e.dispatch(null, { t: 'settings', patch: { mode: 'ffa', total: 2, rounds: 6 } }, true);
      e.dispatch(null, { t: 'start' }, true);
      clock.run(() => h1Acts(e) || (e.s.phase.k === 'turn' && e.s.phase.pid === 'h1'));
      e.dispatch('h1', { t: 'roll' });
      const isMsg = () => {
        const ph = e.s.phase;
        // Pokalfeld ausnehmen: dort kommt keine Feld-Meldung
        return ph.k === 'event' && ph.pid === 'h1' && ph.stage !== 'announce' && e.s.players.h1.pos !== e.s.trophyAt;
      };
      clock.run(() => h1Acts(e) || isMsg());
      expect(isMsg()).toBe(true);
      const t0 = clock.now();
      clock.run(() => !isMsg());
      const shown = clock.now() - t0;
      if (quick) expect(shown).toBeLessThan(3000);
      else expect(shown).toBeGreaterThan(30000);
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
      // Bei allen anderen Entscheidungen (Shop, Fähre, Kirsche, Hummel) trödeln alle, bis der Host drängelt
      else if ('hurry' in ph && ph.hurry === 'can') e.dispatch(null, { t: 'hurry' }, true);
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

  it('Konfetti-Inseln: vier Inseln, Brücken, Stege mit Fähre', async () => {
    const { BOARDS } = await import('./board');
    const b = BOARDS.konfetti;
    expect(b.areas.map((a) => a.name)).toEqual(['Startbucht', 'Palmenhain', 'Konfetti-Markt', 'Hummelhügel']);
    // Rundgang 0–31 (sieben Felder je Insel plus Brücke), dann je Insel: hin, Steg, zurück
    for (let i = 0; i < 32; i++) expect(b.spaces[i].next).toContain((i + 1) % 32);
    expect(b.spaces.filter((sp) => sp.id < 32 && sp.area === 0)).toHaveLength(7);
    const piers = b.spaces.filter((sp) => sp.type === 'ferry');
    expect(piers.map((sp) => sp.id)).toEqual([33, 36, 39, 42]);
    // kein perfekter Kreis
    const radii = b.spaces.slice(0, 32).map((sp) => Math.hypot(sp.x - 500, sp.y - 500));
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(30);
    for (const p of piers) {
      // Fähre fährt zur gegenüberliegenden Insel und wieder zurück
      const o = b.spaces[p.ferry!];
      expect(o.type).toBe('ferry');
      expect(o.ferry).toBe(p.id);
      expect((o.area! - p.area! + 4) % 4).toBe(2);
      // Der Weg zum Steg: drei Felder (hin, Steg, zurück), zwei mehr als der Inselweg
      const fork = b.spaces.find((sp) => sp.next.length === 2 && sp.area === p.area)!;
      const back = b.spaces[p.next[0]].next[0];
      expect(distance(b, fork.id, back)).toBe(2);
      expect(fork.next[1]).toBe(p.id - 1);
      expect(b.spaces[p.id - 1].next).toEqual([p.id]);
    }
    expect(b.spaces.filter((sp) => sp.next.length === 2)).toHaveLength(4);
    // Mit Fähre ist die gegenüberliegende Insel viel näher
    expect(distance(b, 31, 18, true)).toBe(5);
    expect(distance(b, 31, 18)).toBe(19);
    // Souvenirladen: Halt zwischen zwei blauen Feldern auf dem Konfetti-Markt, der Stand steht neben dem Weg
    for (const bd of Object.values(BOARDS)) {
      const sh = bd.shop!;
      expect(bd.spaces[sh.from].next).toEqual([sh.to]);
      expect([bd.spaces[sh.from].type, bd.spaces[sh.to].type]).toEqual(['plus', 'plus']);
      expect(bd.marks.filter((m) => m.kind === 'market')).toHaveLength(1);
      // Auf der Riesentorte klauen schon die Schnapp-Kirschen, dort steht keine Hummel
      const bee = bd.bee;
      expect(!bee).toBe(bd.id === 'torte');
      expect(bd.marks.filter((m) => m.kind === 'hive')).toHaveLength(bee ? 1 : 0);
      if (bee) expect(bd.spaces[bee.from].next[0]).toBe(bee.to);
      for (const st of bee ? [sh, bee] : [sh]) for (const sp of bd.spaces) expect(Math.hypot((sp.x - 500) / 50 - st.x, (sp.y - 500) / 50 - st.z)).toBeGreaterThan(1.4);
    }
    expect(b.spaces[b.shop!.from].area).toBe(2);
    expect(b.spaces[b.bee!.from].area).toBe(3);
    for (const sp of b.spaces) {
      expect(distance(b, sp.id, b.start)).toBeLessThan(Infinity);
      if (sp.trophy) expect(sp.type).not.toBe('ferry');
    }
    for (const a of b.spaces) for (const c of b.spaces) if (a !== c) expect(Math.hypot(a.x - c.x, a.y - c.y)).toBeGreaterThan(90);
    // Small Lake Island: eine Insel mit Hummelgang und Souvenirladen, ohne Fähre
    const lake = BOARDS.insel;
    expect(lake.name).toBe('Small Lake Island');
    expect(lake.spaces[20].label).toBe('Hummelgang');
    expect(lake.spaces.slice(20).map((sp) => sp.type)).toEqual(['minus', 'item', 'plus', 'event', 'minus']);
    expect(lake.shop).toMatchObject({ from: 6, to: 7 });
    // Wege: jeder Hüpfer (Feld → Zwischenpunkte → Feld) ist weder zu kurz noch zu lang, keine Felder im See
    let multi = 0;
    for (const sp of lake.spaces) {
      expect(sp.via).toHaveLength(sp.next.length);
      sp.next.forEach((n, k) => {
        const pts = [[sp.x, sp.y], ...sp.via![k], [lake.spaces[n].x, lake.spaces[n].y]];
        if (pts.length > 2) multi++;
        for (let i = 1; i < pts.length; i++) {
          const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          expect(d).toBeGreaterThan(70);
          expect(d).toBeLessThan(135);
        }
      });
      for (const p of lake.ponds!) expect(Math.hypot(((sp.x - 500) / 50 - p.x) / p.rx, ((sp.y - 500) / 50 - p.z) / p.rz)).toBeGreaterThan(1.3);
    }
    expect(multi).toBeGreaterThan(3);
    expect(lake.spaces[24].next).toEqual([15]);
    expect(lake.spaces.some((sp) => sp.type === 'ferry')).toBe(false);
  });

  it('Small Lake Island: ganze Partie läuft durch', async () => {
    const { setBoard } = await import('./board');
    const { e, clock } = setup(8, 'ffa', ['h1'], 4);
    e.dispatch(null, { t: 'settings', patch: { board: 'insel' } }, true);
    e.dispatch(null, { t: 'start' }, true);
    e.setConnected('h1', false);
    clock.run(() => e.s.phase.k === 'over');
    expect(e.s.phase.k).toBe('over');
    setBoard('konfetti');
  });

  it('Ganze Partien laufen mit Shop, Fähre und Hummel durch (Bots)', () => {
    let shops = 0;
    let bees = 0;
    let rides = 0;
    for (const seed of [11, 12, 13, 14]) {
      const { e, clock } = setup(seed, seed % 2 ? 'ffa' : 'teams', ['h1'], 4);
      e.dispatch(null, { t: 'settings', patch: { rounds: 12 } }, true);
      e.onChange((s: GameState) => {
        if (s.phase.k === 'shop') shops++;
        if (s.phase.k === 'bee') bees++;
        if (s.phase.k === 'ferry' && s.phase.ride) rides++;
        for (const p of Object.values(s.players)) {
          expect(p.confetti).toBeGreaterThanOrEqual(0);
          expect(p.trophies).toBeGreaterThanOrEqual(0);
          expect(p.items.length).toBeLessThanOrEqual(6);
        }
      });
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      clock.run(() => e.s.phase.k === 'over');
      expect(e.s.phase.k).toBe('over');
    }
    expect(shops).toBeGreaterThan(0);
    expect(rides).toBeGreaterThan(0);
    expect(bees).toBeGreaterThan(3);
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

  it('Testmodus zu zweit: Schatztruhen und Rüber damit! kommen nicht vor und lassen sich nicht wählen', () => {
    for (const mgCat of ['', 'ffa', 'duel'] as const) {
      const { e, clock } = setup(5, 'ffa', ['h1'], 2);
      e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgCat, rounds: 25 } }, true);
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      const seen = new Set<string>();
      e.onChange((s: GameState) => s.phase.k === 'mgIntro' && [s.phase.game, ...s.phase.pool].forEach((g) => seen.add(g)));
      clock.run(() => e.s.phase.k === 'over');
      expect(seen.size).toBeGreaterThan(10);
      for (const g of ['chests', 'pass']) expect([...seen]).not.toContain(g);
    }
    const { e } = setup(5, 'ffa', ['h1'], 3);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'chests' } }, true);
    expect(e.s.settings.mgPick).toBe('chests');
    e.dispatch(null, { t: 'settings', patch: { total: 2 } }, true);
    expect(e.s.settings.mgPick).toBe('');
  });

  it('Testmodus mit Kategorie: nur Spiele aus deren Pool, in deren Aufstellung', async () => {
    const { slotsOf } = await import('../minigames/defs');
    const shape = { ffa: '1,1,1,1', duel: '1,1', '2v2': '2,2', '1v3': '1,3' } as const;
    for (const cat of ['duel', '2v2', '1v3', 'ffa'] as const) {
      const { e, clock } = setup(3, 'ffa', ['h1'], 4);
      e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgCat: cat, rounds: 4 } }, true);
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      const seen: string[] = [];
      e.onChange((s: GameState) => {
        if (s.phase.k !== 'mgIntro' || seen.at(-1) === s.phase.game) return;
        seen.push(s.phase.game);
        expect(slotsOf(MG_BY_ID[s.phase.game])).toContain(cat);
        expect(s.phase.teams.map((t) => t.length).sort().join(',')).toBe(shape[cat]);
      });
      clock.run(() => e.s.phase.k === 'over');
      expect(seen.length).toBeGreaterThan(1);
    }
    // Ein Spiel, das nicht zur Kategorie passt, wird abgewählt
    const { e } = setup(3, 'ffa', ['h1'], 4);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'rps' } }, true);
    e.dispatch(null, { t: 'settings', patch: { mgCat: '1v3' } }, true);
    expect(e.s.settings.mgPick).toBe('');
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

  it('Wer während eines Minispiels zurückkommt, behält den Wert des Ersatz-Bots', () => {
    const { e, clock } = setup(21, 'ffa', ['h1', 'h2'], 2);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'cross', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'mgIntro');
    e.setConnected('h2', false);
    e.dispatch('h1', { t: 'ready' });
    clock.run(() => e.s.phase.k === 'mgPlay');
    expect(e.s.phase.k).toBe('mgPlay');
    // h2 kommt mitten im Spiel zurück, sein Ergebnis schafft es aber nicht mehr rechtzeitig
    e.setConnected('h2', true);
    e.dispatch('h1', { t: 'score', value: 3 });
    const bot = (e.s.phase as { bots?: Record<string, number> }).bots?.h2;
    expect(bot).toBeDefined();
    clock.run(() => e.s.phase.k === 'mgResult');
    const ph = e.s.phase as { k: string; scores: Record<string, number> };
    expect(ph.k).toBe('mgResult');
    expect(ph.scores.h2).toBe(bot);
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

  it('Duell: erst das Einsatz-Rad, dann die Gegnerwahl; beim Pokal-Duell wandert ein Pokal', () => {
    let wheels = 0;
    let trophyDuels = 0;
    for (let seed = 1; seed <= 60 && trophyDuels < 1; seed++) {
      const { e, clock } = setup(seed, 'ffa', ['h1'], 3);
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      // alle haben schon Pokale, damit der Pokal aufs Rad kommt
      for (const p of Object.values(e.s.players)) p.trophies = 2;
      let before: Record<string, number> = {};
      e.onChange((s: GameState) => {
        const ph = s.phase;
        if (ph.k === 'mgPlay') before = Object.fromEntries(Object.values(s.players).map((p) => [p.id, p.trophies]));
        if (ph.k === 'duel' && !ph.spun) {
          wheels++;
          expect(ph.stakes).toContain('Pokal');
          expect([10, 20]).toContain(ph.stake);
          // vor dem Ende des Rads wird noch niemand herausgefordert
          e.dispatch(ph.pid, { t: 'duel', pid: ph.options[0] });
          expect(e.s.phase.k).toBe('duel');
        }
        if (ph.k === 'mgResult' && !ph.step && ph.trophy && ph.trophyMove) {
          trophyDuels++;
          expect(s.players[ph.trophyMove.to].trophies).toBe(before[ph.trophyMove.to] + 1);
          expect(s.players[ph.trophyMove.from].trophies).toBe(before[ph.trophyMove.from] - 1);
        }
      });
      clock.run(() => e.s.phase.k === 'final' || e.s.phase.k === 'over');
    }
    expect(wheels).toBeGreaterThan(0);
    expect(trophyDuels).toBeGreaterThan(0);
  });
});

describe('Bonus-Pokal', () => {
  it('pro Partie genau einer, in der zu Beginn ausgelosten Kategorie', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { e, clock } = setup(seed, 'ffa', ['h1'], 4);
      e.dispatch(null, { t: 'start' }, true);
      const id = e.s.bonus!;
      e.setConnected('h1', false);
      let before = 0;
      let want: string | null = null;
      const total = () => Object.values(e.s.players).reduce((a, p) => a + p.trophies, 0);
      clock.run(() => {
        if (e.s.phase.k !== 'final') {
          before = total();
          want = bonusWinner(e.s, id).pid;
        }
        return e.s.phase.k === 'final';
      });
      const ph = e.s.phase as Extract<GameState['phase'], { k: 'final' }>;
      expect(e.s.bonus).toBe(id);
      expect(ph.awards).toHaveLength(1);
      expect(ph.awards[0].title).toBe(BONUS[id].title);
      expect(ph.awards[0].pids).toEqual(want ? [want] : []);
      expect(total()).toBe(before + (want ? 1 : 0));
    }
  });

  it('jede Kategorie kommt mal dran, aber nur was es auf dem Brett gibt', () => {
    const drawn = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const { e } = setup(seed, 'ffa', ['h1'], 2);
      e.dispatch(null, { t: 'start' }, true);
      drawn.add(e.s.bonus!);
    }
    expect([...drawn].sort()).toEqual([...BONUS_IDS].sort());
    for (const b of Object.keys(BOARDS)) {
      setBoard(b);
      const has = (t: string) => BOARD.spaces.some((sp) => sp.type === t);
      expect(bonusPool().includes('duels')).toBe(has('duel'));
      expect(bonusPool().includes('events')).toBe(has('event'));
      expect(bonusPool()).toContain('mgWins');
    }
    setBoard('konfetti');
  });

  it('die Eröffnung geht weiter, sobald alle Menschen fertig sind (oder der Host überspringt)', () => {
    const { e, clock } = setup(3, 'ffa', ['h1', 'h2'], 5);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => rollIn(e) || e.s.phase.k === 'show');
    expect(e.s.phase.k).toBe('show');
    expect(e.s.bonus).toBeTruthy();
    e.dispatch('h1', { t: 'ok' });
    e.dispatch('h1', { t: 'ok' });
    e.dispatch('b_fremd', { t: 'ok' });
    expect(e.s.phase).toMatchObject({ k: 'show', ok: ['h1'] });
    // Wer rausfliegt, hält niemanden auf
    e.setConnected('h2', false);
    expect(e.s.phase.k).toBe('roundIntro');

    const b = setup(3, 'ffa', ['h1'], 5);
    b.e.dispatch(null, { t: 'start' }, true);
    b.clock.run(() => rollIn(b.e) || b.e.s.phase.k === 'show');
    b.e.dispatch('h1', { t: 'skip' });
    expect(b.e.s.phase.k).toBe('show');
    b.e.dispatch(null, { t: 'skip' }, true);
    expect(b.e.s.phase.k).toBe('roundIntro');
    expect(b.e.s.round).toBe(1);
  });

  it('zählt rote Felder, Ereignisse, Duellsiege und gelaufene Felder richtig mit', () => {
    let duels = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { e, clock } = setup(seed, 'ffa', ['h1'], 4);
      const n: Record<string, Record<string, number>> = {};
      const add = (pid: string, k: string) => ((n[pid] ??= {})[k] = (n[pid][k] ?? 0) + 1);
      let last = '';
      e.onChange((s) => {
        const ph = s.phase;
        const key = JSON.stringify([ph, s.round, s.turnIdx]);
        if (key === last) return;
        last = key;
        // Fallen und die Hummel sind keine Ereignisfelder
        if (ph.k === 'event' && ph.kind && ['whoopee', 'gum', 'bee'].includes(ph.kind)) return;
        if (ph.k === 'event' && ph.tone === 'red' && BOARD.spaces[s.players[ph.pid].pos].type === 'minus') add(ph.pid, 'reds');
        if (ph.k === 'event' && ph.stage === 'announce') add(ph.pid, 'events');
        if (ph.k === 'mgResult' && ph.duel && !ph.step && !ph.ok) for (const w of ph.winners) add(w, 'duels'), duels++;
      });
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      clock.run(() => e.s.phase.k === 'final');
      for (const p of Object.values(e.s.players)) {
        for (const k of ['reds', 'events', 'duels'] as const) expect(bonusValue(p, k), `${seed} ${p.id} ${k}`).toBe(n[p.id]?.[k] ?? 0);
        expect(bonusValue(p, 'steps')).toBeGreaterThan(5);
      }
    }
    expect(duels).toBeGreaterThan(0);
  });

  it('bei Gleichstand bekommt ihn, wer weiter hinten liegt; bei null Siegen niemand', () => {
    const { e } = setup(1, 'ffa', ['h1', 'h2', 'h3'], 3);
    e.dispatch(null, { t: 'start' }, true);
    const { h1, h2, h3 } = e.s.players;
    expect(bonusWinner(e.s, 'mgWins')).toEqual({ pid: null, tie: false });
    h1.stats.mgWins = h2.stats.mgWins = 3;
    h3.stats.mgWins = 1;
    h1.trophies = 2;
    h2.trophies = 1;
    expect(bonusWinner(e.s, 'mgWins')).toEqual({ pid: 'h2', tie: true });
    h2.trophies = 2;
    h1.confetti = 5;
    h2.confetti = 9;
    expect(bonusWinner(e.s, 'mgWins')).toEqual({ pid: 'h1', tie: true });
    h2.stats.mgWins = 4;
    expect(bonusWinner(e.s, 'mgWins')).toEqual({ pid: 'h2', tie: false });
  });
});

describe('Echtzeit-Spiele', () => {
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

  it('Eisscholle: endet die Runde früh, steht beim Sieger die echte Zeit statt der vollen Dauer', async () => {
    const { iceSim } = await import('../minigames/rt/iceSim');
    const { makeRng } = await import('./rng');
    let early = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const ids = ['a', 'b'];
      const sim = iceSim(ids.map((i) => [i]), makeRng(seed), { a: 'hard', b: 'easy' }, 45000);
      let t = 0;
      while (!sim.done() && t < 46) {
        sim.step(1 / 30, {}, new Set(ids));
        t += 1 / 30;
      }
      const sc = sim.scores();
      const [lo, hi] = [Math.min(sc.a, sc.b), Math.max(sc.a, sc.b)];
      expect(hi).toBeGreaterThan(lo);
      if (lo < 44) {
        early++;
        expect(hi).toBeLessThanOrEqual(Math.round(t * 10) / 10 + 0.15);
      }
    }
    expect(early).toBeGreaterThan(0);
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
        if (r.kind === 'grass') expect(r.block.filter((c) => Math.abs(c) <= CROSS.cols).length).toBeLessThan(CROSS.cols);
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

describe('Hüpf-Parcours: Bots und freies Hüpfen', () => {
  it('mit gutem Timing kommt man ins Ziel (um Bäume herum)', async () => {
    const { crossCourse, newRunner, stepRunner, tryHop, canReachSafe, BOT_DT, CROSS } = await import('../minigames/crossCourse');
    const { makeRng } = await import('./rng');
    for (let seed = 1; seed <= 30; seed++) {
      const rows = crossCourse(makeRng(seed));
      const R = newRunner(0);
      let deaths = 0;
      for (let k = 0; k * BOT_DT < CROSS.duration / 1000 && R.fin === null; k++) {
        if (!R.hop && R.stun <= 0 && canReachSafe(rows, 0, R.row + 1, k + 5)) tryHop(rows, R, k * BOT_DT);
        const ev = stepRunner(rows, R, k * BOT_DT, BOT_DT);
        if (ev === 'car' || ev === 'water') deaths++;
      }
      expect(R.fin, `seed ${seed}`).not.toBeNull();
      expect(deaths).toBe(0);
    }
  }, 60000);
  it('auf dem Baumstamm ist der Seitsprung klein und nicht aufs Raster gerundet', async () => {
    const { tryMove, stepRunner, newRunner } = await import('../minigames/crossCourse');
    const rows = [
      { kind: 'grass' as const, v: 0, movers: [], block: [] },
      { kind: 'river' as const, v: 0, movers: [{ x0: 0, len: 6 }], block: [] },
      { kind: 'grass' as const, v: 0, movers: [], block: [] },
    ];
    const R = newRunner(0, true);
    R.row = 1;
    R.x = 0.4;
    expect(tryMove(rows, R, 'r', 0)).toBe(true);
    for (let i = 0; i < 10; i++) stepRunner(rows, R, i / 30, 1 / 30);
    expect(R.x).toBeCloseTo(1.4);
    expect(tryMove(rows, R, 'f', 1)).toBe(true);
    for (let i = 0; i < 10; i++) stepRunner(rows, R, 1 + i / 30, 1 / 30);
    expect(R.x).toBe(1);
  });
  it('Bots: Anzeige (in Häppchen gerechnet) und Wertung der Engine stimmen überein', async () => {
    const { crossCourse, newBot, advanceBot, runnerScore, botRng, crossBotScore } = await import('../minigames/crossCourse');
    const { makeRng } = await import('./rng');
    for (const seed of [3, 17, 99]) {
      const rows = crossCourse(makeRng(seed));
      const b = newBot(0, 'medium', botRng(seed, 'b2'));
      for (let t = 0; t < 41; t += 0.017 + (t % 0.05)) advanceBot(rows, b, t);
      expect(runnerScore(b.R)).toBe(crossBotScore('medium', seed, 'b2'));
    }
  });
});

describe('Bereit: Ein Minispiel startet nie von allein', () => {
  const HOUR = 3600000;
  const intro = (humans = ['h1', 'h2'], seed = 5) => {
    const { e, clock } = setup(seed, 'ffa', humans, 4);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'tower', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'mgIntro');
    /** Zeit vergehen lassen, bis etwas startet oder ms um sind */
    const wait = (ms: number) => {
      let over = false;
      clock.sched.set(ms, () => (over = true));
      clock.run(() => over || e.s.phase.k !== 'mgIntro');
      return e.s.phase.k;
    };
    return { e, clock, wait };
  };
  it('niemand tippt: Es wartet auch nach einer Stunde noch', () => {
    for (const humans of [['h1'], ['h1', 'h2']]) expect(intro(humans).wait(HOUR)).toBe('mgIntro');
  });
  it('einer fehlt noch: Es wartet; mit dem letzten „Bereit“ geht es gleich los', () => {
    const { e, wait } = intro();
    e.dispatch('h1', { t: 'ready' });
    expect(wait(HOUR)).toBe('mgIntro');
    e.dispatch('h2', { t: 'ready' });
    expect(wait(2000)).toBe('mgPlay');
  });
  it('Üben hebt „Bereit“ auf, und danach startet nichts ohne neues „Bereit“', () => {
    const { e, wait } = intro();
    e.dispatch('h1', { t: 'ready' });
    e.dispatch('h1', { t: 'practice', on: true });
    e.dispatch('h2', { t: 'ready' });
    expect(wait(HOUR)).toBe('mgIntro');
    e.dispatch('h1', { t: 'practice', on: false });
    expect(wait(HOUR)).toBe('mgIntro');
    e.dispatch('h1', { t: 'ready' });
    expect(wait(2000)).toBe('mgPlay');
  });
  it('Nur der Gastgeber kann drängeln, erst nach einer Weile und mit Countdown', () => {
    const { e, wait } = intro();
    e.dispatch('h1', { t: 'ready' });
    e.dispatch(null, { t: 'hurry' }, true);
    e.dispatch(null, { t: 'skip' }, true);
    e.dispatch(null, { t: 'ready' }, true);
    expect(wait(5000)).toBe('mgIntro');
    expect(wait(30000)).toBe('mgIntro');
    e.dispatch('h1', { t: 'hurry' });
    expect(wait(60000)).toBe('mgIntro');
    e.dispatch(null, { t: 'hurry' }, true);
    expect((e.s.phase as { hurry?: string }).hurry).toBe('on');
    expect(wait(9000)).toBe('mgIntro');
    expect(wait(2000)).toBe('mgPlay');
  });
  it('Kurz weg zählt nicht als bereit; wer zurückkommt, tippt selbst', () => {
    const { e, wait } = intro();
    e.dispatch('h1', { t: 'ready' });
    expect(wait(20000)).toBe('mgIntro');
    e.setConnected('h2', false);
    expect(wait(5000)).toBe('mgIntro');
    e.setConnected('h2', true);
    expect(wait(HOUR)).toBe('mgIntro');
    // Länger weg: Der Bot springt ein
    e.setConnected('h2', false);
    expect(wait(20000)).toBe('mgPlay');
  });
  it('War jemand schon vorher weg und kommt beim Erklären zurück, wartet das Spiel auf ihn', () => {
    const { e, clock } = setup(5, 'ffa', ['h1', 'h2'], 4);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'tower', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    e.setConnected('h2', false);
    clock.run(() => e.s.phase.k === 'mgIntro');
    e.setConnected('h2', true);
    e.dispatch('h1', { t: 'ready' });
    const t0 = clock.now();
    clock.run(() => e.s.phase.k !== 'mgIntro' || clock.now() - t0 > 60000);
    expect(e.s.phase.k).toBe('mgIntro');
  });
  it('Nach dem Neuladen des Gastgebers tippen alle noch einmal', () => {
    const { e } = intro();
    e.dispatch('h1', { t: 'ready' });
    e.dispatch('h2', { t: 'ready' });
    const c2 = fakeClock();
    const e2 = new Engine({ code: 'TEST', display: 'tv', scheduler: c2.sched }, JSON.parse(JSON.stringify(e.s)));
    e2.setConnected('h1', true);
    e2.setConnected('h2', true);
    c2.run(() => e2.s.phase.k !== 'mgIntro' || c2.now() > 60000);
    expect(e2.s.phase.k).toBe('mgIntro');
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
  }, 60000);
  it('Schnellband schiebt an, das Rohr führt zum Ausgang, zu schnell rollt der Ball übers Loch', async () => {
    const { HOLES, holeWalls, stepBall } = await import('../minigames/golfCourse');
    const roll = (name: string, x: number, z: number, vx: number, vz: number) => {
      const h = HOLES.find((q) => q.name === name)!;
      const b = { x, z, vx, vz };
      const seen: string[] = [];
      for (let i = 0; i < 900 && (b.vx || b.vz); i++) {
        const ev = stepBall(h, holeWalls(h), b, 1 / 60, i / 60);
        if (ev && seen.at(-1) !== ev) seen.push(ev);
        if (ev === 'sink' || ev === 'water' || ev === 'pipe') break;
      }
      return { b, seen, h };
    };
    // Sanft aufs Band gerollt: Ohne Band käme der Ball kaum zwei Einheiten weit
    const belt = roll('Schnellband', 0.1, 1.5, 0, -1.4);
    expect(belt.seen).toContain('belt');
    expect(belt.b.z).toBeLessThan(-1.5);
    expect(belt.b.vx || belt.b.vz).toBe(0);
    const pipe = roll('Rohrpost', -1.35, 2, 0, -2);
    expect(pipe.seen.at(-1)).toBe('pipe');
    expect([pipe.b.x, pipe.b.z]).toEqual(pipe.h.pipe!.b);
    expect(pipe.b.vz).toBeLessThan(-2);
    const cup = HOLES.find((q) => q.name === 'Drehmühle')!.cup;
    expect(roll('Drehmühle', cup[0], cup[1] + 1, 0, -7).seen).toContain('lip');
    expect(roll('Drehmühle', cup[0], cup[1] + 1, 0, -2.6).seen.at(-1)).toBe('sink');
  });
  it('auf jeder Bahn kommt jeder Schlag bald zur Ruhe', async () => {
    const { HOLES, simShot } = await import('../minigames/golfCourse');
    for (const h of HOLES)
      for (const [x, z] of [h.tee, ...h.route.slice(1, -1)])
        for (let a = 0; a < 40; a++)
          for (const pw of [0.35, 0.7, 1]) expect(simShot(h, x, z, (a / 40) * Math.PI * 2, pw, a * 0.3).t, `${h.name} ${x}/${z} ${a} ${pw}`).toBeLessThan(11);
  }, 30000);
  it('Zielhilfe zeigt den wirklichen Weg, aber nur bis kurz nach dem ersten Anstoß', async () => {
    const { HOLES, aimPath, holeWalls, simShot } = await import('../minigames/golfCourse');
    const h = HOLES.find((q) => q.name === 'Bande')!;
    const w = holeWalls(h);
    const up = -Math.PI / 2;
    // Freie Bahn: gleichmäßige Punkte bis zur Ruhelage
    const soft = aimPath(h, w, 1.4, 4, up, 0.2);
    const end = simShot(h, 1.4, 4, up, 0.2).b;
    expect(Math.abs(soft.at(-1)![1] - end.z)).toBeLessThan(0.35);
    // Volle Kraft: nach 4,6 Einheiten ist Schluss
    const far = aimPath(h, w, 1.4, 4, up, 1);
    expect(4 - far.at(-1)![1]).toBeLessThan(4.7);
    // Gegen die nahe Wand: höchstens drei Punkte nach dem Abprall
    const side = aimPath(h, w, 1.4, 4, 0, 1);
    expect(side.length).toBeLessThan(6);
    expect(Math.max(...side.map((p) => p[0]))).toBeLessThan(2);
  });
  it('Wertung: offene Löcher zählen 7, Bots verteilen ihre Schläge', async () => {
    const { golfScore, splitStrokes } = await import('../minigames/golfCourse');
    expect(golfScore([2, 3], 2)).toBe(12);
    expect(golfScore([], 0)).toBe(21);
    expect(splitStrokes(10)).toEqual([4, 3, 3]);
    expect(splitStrokes(21)).toEqual([7, 7, 7]);
  });
});

describe('Schnick-Schnack', () => {
  it('Regeln, Paarungen und Nullsumme gegen Bots', async () => {
    const { beats, roundResult, duelScore, pairsOf, botPicks, rpsBotRun, rpsSettle, FAUSTUS, rpsEnd, RPS } = await import('../minigames/rpsPlan');
    expect(beats(0, 1) && beats(1, 2) && beats(2, 0)).toBe(true);
    expect(beats(1, 0) || beats(0, 0)).toBe(false);
    expect(roundResult(-1, 2)).toBe(-1);
    expect(roundResult(-1, -1)).toBe(0);
    // Best of 3: nach 2 Siegen ist Schluss, Gleichstand-Runden zählen nicht
    expect(duelScore([0, 0, 0, 0, 0, 0], [1, 1, 2, 2, 0, 0])).toMatchObject({ w: 2, l: 0, last: 1, score: 2 });
    expect(duelScore([0, 0, 0, 0], [0, 2, 1, 2])).toMatchObject({ w: 1, l: 2, last: 3, score: 0 });
    expect(duelScore([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]).score).toBe(1);
    expect(rpsEnd()).toBeLessThan(RPS.duration);
    // Doppel-Duell: 1 gegen 3, 2 gegen 4
    expect(pairsOf([['p1', 'p2'], ['p3', 'p4']])).toEqual([['p1', 'p3'], ['p2', 'p4']]);
    expect(pairsOf([['a'], ['b', 'c']])).toEqual([['a', 'b'], [FAUSTUS, 'c']]);
    // Bot gegen Bot: beide Seiten passen zusammen
    const players = { h: { bot: false }, b1: { bot: true }, b2: { bot: true }, b3: { bot: true } };
    for (let seed = 1; seed < 50; seed++) {
      const x = rpsBotRun('medium', seed, 'b1', [['h', 'b1'], ['b3', 'b2']], players);
      const y = rpsBotRun('medium', seed, 'b2', [['h', 'b1'], ['b3', 'b2']], players);
      expect(x + y).toBe(2);
      expect(duelScore(botPicks(seed, 'b1'), botPicks(seed, 'b2')).score).toBe(x);
    }
    // Bot gegen Mensch: Bot bekommt das Gegenteil
    const s = rpsSettle({ h: 2, b3: 1 }, [['h', 'b1'], ['b3', 'b2']], (id) => id !== 'h');
    expect(s.b3).toBe(0);
  });
  it('kommt nur im 1 gegen 1 dran', async () => {
    const { minigamePool } = await import('../minigames/defs');
    const has = (t: string[][], c: 'ffa' | '2v2' | '1v3' | 'any') => minigamePool(c, t).some((m) => m.id === 'rps');
    expect(has([['a'], ['b']], 'ffa')).toBe(true);
    expect(has([['a', 'b'], ['c', 'd']], '2v2')).toBe(false);
    expect(has([['a'], ['b'], ['c'], ['d']], 'ffa')).toBe(false);
    expect(has([['a'], ['b', 'c', 'd']], '1v3')).toBe(false);
    expect(has([['a'], ['b'], ['c']], 'ffa')).toBe(false);
  });
});

describe('Luft-Hockey', () => {
  it('kommt im 1 gegen 1 und 2 gegen 2 dran, nicht jeder gegen jeden zu viert', async () => {
    const { minigamePool } = await import('../minigames/defs');
    const has = (t: string[][], c: 'ffa' | '2v2' | '1v3' | 'any') => minigamePool(c, t).some((m) => m.id === 'hockey');
    expect(has([['a'], ['b']], 'ffa')).toBe(true);
    expect(has([['a', 'b'], ['c', 'd']], '2v2')).toBe(true);
    expect(has([['a'], ['b'], ['c'], ['d']], 'ffa')).toBe(false);
    expect(has([['a'], ['b', 'c', 'd']], '1v3')).toBe(false);
  });
  it('Bots schießen Tore, leichte verlieren gegen schwere', async () => {
    const { hockeySim, HOCKEY } = await import('../minigames/rt/hockeySim');
    const { makeRng } = await import('./rng');
    let goals = 0;
    let hardWins = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const sim = hockeySim([['a'], ['b']], makeRng(seed), { a: 'easy', b: 'hard' }, HOCKEY.duration);
      const bots = new Set(['a', 'b']);
      for (let n = 0; n < 2000 && !sim.done(); n++) sim.step(1 / 30, {}, bots);
      const sc = sim.scores();
      goals += sc.a + sc.b;
      if (sc.b > sc.a) hardWins++;
      expect(Math.max(sc.a, sc.b)).toBeLessThanOrEqual(HOCKEY.winGoals);
    }
    expect(goals).toBeGreaterThan(10);
    expect(hardWins).toBeGreaterThanOrEqual(8);
  });
  it('Eingabe aus eigener Sicht landet in der eigenen Hälfte', async () => {
    const { inputToWorld, worldToInput } = await import('../minigames/rt/hockeySim');
    for (const team of [0, 1]) {
      const [x, z] = inputToWorld(team, 0.3, -0.5);
      expect(team === 0 ? z > 0 : z < 0).toBe(true);
      const [lx, ly] = worldToInput(team, x, z);
      expect(lx).toBeCloseTo(0.3);
      expect(ly).toBeCloseTo(-0.5);
    }
  });
});

describe('Kategorien', () => {
  it('Spiele nur dort, wo sie Sinn ergeben', async () => {
    const { minigamePool, MINIGAMES, SLOTS } = await import('../minigames/defs');
    const ids = (t: string[][]) => minigamePool('any', t).map((m) => m.id);
    const duel = ids([['a'], ['b']]);
    const ffa = ids([['a'], ['b'], ['c'], ['d']]);
    const two = ids([['a', 'b'], ['c', 'd']]);
    const one = ids([['a'], ['b', 'c', 'd']]);
    expect(duel).toContain('rps');
    expect(duel).toContain('hockey');
    // Reine Duelle: nur, wenn genau zwei gegeneinander spielen
    for (const g of ['memory', 'cups', 'dig', 'foam', 'volley', 'paint']) {
      expect(duel).toContain(g);
      expect([...ffa, ...two, ...one]).not.toContain(g);
    }
    expect(ffa).not.toContain('rps');
    expect(two).not.toContain('rps');
    expect(two).not.toContain('reaction');
    expect(one).not.toContain('reaction');
    expect([...one].sort()).toEqual(['decoy', 'frost', 'mole', 'pillow', 'pinball', 'statue']);
    expect(two).toEqual(expect.arrayContaining(['lift', 'lamp', 'seesaw']));
    for (const g of ['flap', 'snake', 'disc']) {
      expect(duel).toContain(g);
      expect(ffa).toContain(g);
      expect([...two, ...one]).not.toContain(g);
    }
    for (const g of ['lift', 'lamp', 'seesaw']) expect([...duel, ...ffa, ...one]).not.toContain(g);
    expect(ffa).toContain('trail');
    expect(two).not.toContain('trail');
    // Schatztruhen und Rüber damit! brauchen mindestens drei
    for (const g of ['chests', 'pass']) {
      expect(ffa).toContain(g);
      expect(ids([['a'], ['b'], ['c']])).toContain(g);
      expect(duel).not.toContain(g);
    }
    expect(two.length).toBeGreaterThanOrEqual(3);
    expect(duel.length).toBeGreaterThanOrEqual(3);
    // Jedes Spiel hat einen Eintrag in der Tabelle
    for (const m of MINIGAMES) expect(SLOTS[m.id]?.length).toBeGreaterThan(0);
  });
});

describe('Ruder-Rennen', () => {
  it('Bot-Boote kommen ins Ziel, schwere schneller als leichte', async () => {
    const { rowSim } = await import('../minigames/rt/rowSim');
    const { makeRng } = await import('./rng');
    let hardWins = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = rowSim([['a'], ['b']], makeRng(seed), { a: 'easy', b: 'hard' }, 60000);
      const bots = new Set(['a', 'b']);
      for (let n = 0; n < 2000 && !sim.done(); n++) sim.step(1 / 30, {}, bots);
      const sc = sim.scores();
      expect(sc.b).toBeGreaterThan(1000);
      if (sc.b > sc.a) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(6);
  });
  it('Schläge eines Menschen werden gezählt (auch wenn Pakete fehlen)', async () => {
    const { rowSim } = await import('../minigames/rt/rowSim');
    const { makeRng } = await import('./rng');
    const sim = rowSim([['h'], ['b']], makeRng(2), { b: 'medium' }, 60000);
    const bots = new Set(['b']);
    let l = 0;
    for (let n = 0; n < 300; n++) {
      if (n % 15 === 0) l++;
      // jeder zweite Stand kommt an
      const inp: Record<string, { x: number; y: number; b: boolean }> = n % 2 ? {} : { h: { x: (l % 64) / 100, y: (l % 64) / 100, b: false } };
      sim.step(1 / 30, inp, bots);
    }
    expect(sim.snap().w[2]).toBeGreaterThan(0.05);
  });
});

describe('Lichtspur', () => {
  it('Ergebnis ist die echte Fahrzeit, nicht die volle Rundenzeit', async () => {
    const { trailSim } = await import('../minigames/rt/trailSim');
    const { makeRng } = await import('./rng');
    for (let seed = 1; seed <= 8; seed++) {
      const sim = trailSim([['a'], ['b']], makeRng(seed), { a: 'easy', b: 'hard' }, 45000);
      let n = 0;
      for (; n < 45 * 30 + 10 && !sim.done(); n++) sim.step(1 / 30, {}, new Set(['a', 'b']));
      const v = Object.values(sim.scores());
      expect(Math.max(...v)).toBeLessThanOrEqual(n / 30 + 0.2);
      expect(Math.max(...v) - Math.min(...v)).toBeLessThan(4);
    }
  });
  it('Bots fahren eine Weile, Crash beendet das Spiel, schwer schlägt leicht meistens', async () => {
    const { trailSim } = await import('../minigames/rt/trailSim');
    const { makeRng } = await import('./rng');
    let hardWins = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const sim = trailSim([['a'], ['b']], makeRng(seed), { a: 'easy', b: 'hard' }, 45000);
      const bots = new Set(['a', 'b']);
      let n = 0;
      for (; n < 45 * 30 + 10 && !sim.done(); n++) sim.step(1 / 30, {}, bots);
      expect(n).toBeGreaterThan(30 * 3);
      const sc = sim.scores();
      if (sc.b > sc.a) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(10);
  });
  it('Knöpfe drehen stufenlos, ohne Lenken fährt man geradeaus gegen die Wand', async () => {
    const { trailSim } = await import('../minigames/rt/trailSim');
    const { makeRng } = await import('./rng');
    const sim = trailSim([['a'], ['b']], makeRng(1), {}, 45000);
    const h0 = sim.snap().p.a[2];
    // kurz rechts drehen: Winkel ändert sich nur ein Stück (kein 90°-Sprung)
    for (let n = 0; n < 6; n++) sim.step(1 / 30, { a: { x: 1, y: 0, b: false } }, new Set(['b']));
    const h1 = sim.snap().p.a[2];
    expect(h1).toBeLessThan(h0);
    expect(h0 - h1).toBeLessThan(1);
    for (let n = 0; n < 6; n++) sim.step(1 / 30, { a: { x: -1, y: 0, b: false } }, new Set(['b']));
    expect(sim.snap().p.a[2]).toBeCloseTo(h0, 1);
    for (let n = 0; n < 30 * 20 && sim.snap().p.a[3] !== 2; n++) sim.step(1 / 30, {}, new Set(['b']));
    expect(sim.snap().p.a[3]).toBe(2);
  });
});

describe('1 gegen 3: Maulwurf-Jagd und Kissen-Kanone', () => {
  const run = async (name: 'moleSim' | 'pillowSim', dur: number) => {
    const mod = await import(`../minigames/rt/${name}.ts`);
    const { makeRng } = await import('./rng');
    const wins = [0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const sim = mod[name]([['k'], ['a', 'b', 'c']], makeRng(seed), { k: 'medium', a: 'medium', b: 'medium', c: 'medium' }, dur);
      let n = 0;
      for (; n < (dur / 1000) * 30 + 60 && !sim.done(); n++) sim.step(1 / 30, {}, new Set(['k', 'a', 'b', 'c']));
      expect(sim.done()).toBe(true);
      const sc = sim.scores();
      const { evaluate, MG_BY_ID } = await import('../minigames/defs');
      const id = name === 'moleSim' ? 'mole' : 'pillow';
      const out = evaluate(MG_BY_ID[id], [['k'], ['a', 'b', 'c']], sc);
      expect(out.winners.length).toBeGreaterThan(0);
      wins[out.winners.includes('k') ? 0 : 1]++;
    }
    return wins;
  };
  it('Bots spielen zu Ende, beide Seiten gewinnen mal', async () => {
    const { MOLE } = await import('../minigames/rt/moleSim');
    const { PILLOW } = await import('../minigames/rt/pillowSim');
    for (const [n, d] of [
      ['moleSim', MOLE.duration],
      ['pillowSim', PILLOW.duration],
    ] as const) {
      const w = await run(n, d);
      expect(w[0] + w[1]).toBe(12);
      expect(w[0], n).toBeGreaterThan(0);
      expect(w[1], n).toBeGreaterThan(0);
    }
  }, 30000);
  it('Maulwurf: Hammer trifft nur, wer oben ist', async () => {
    const { moleSim, moleInput, hammerInput, MOLE } = await import('../minigames/rt/moleSim');
    const { makeRng } = await import('./rng');
    const sim = moleSim([['h'], ['m']], makeRng(1), {}, MOLE.duration);
    // Maulwurf taucht in Loch 4 auf, Hammer schlägt dorthin
    for (let i = 0; i < 30; i++) sim.step(1 / 30, { m: moleInput(4, true) }, new Set());
    for (let i = 0; i < 30; i++) sim.step(1 / 30, { m: moleInput(4, true), h: hammerInput(4, 1) }, new Set());
    expect(sim.snap().w[2]).toBe(1);
    expect(sim.snap().p.m[3]).toBe(2);
  });
});

describe('Kissen-Kanone', () => {
  it('Springen hilft gegen tief, Ducken gegen hoch', async () => {
    const { pillowSim, cannonInput, dodgeInput, PILLOW } = await import('../minigames/rt/pillowSim');
    const { makeRng } = await import('./rng');
    const play = (high: boolean, act: 'none' | 'jump' | 'duck') => {
      const sim = pillowSim([['k'], ['a']], makeRng(1), {}, PILLOW.duration);
      let fired = -1;
      for (let n = 0; n < 30 * 5; n++) {
        const s = n / 30;
        const k = s > PILLOW.wait + 0.1 ? cannonInput(high, 1) : cannonInput(high, 0);
        if (fired < 0 && sim.snap().p.k[2] > 0) fired = s;
        // Kissen erreicht a nach (spawnX - x) / Tempo
        const arrive = fired < 0 ? 99 : fired + (PILLOW.spawnX - PILLOW.slots[0]) / PILLOW.speed0;
        const a = dodgeInput(act === 'jump' && s > arrive - 0.3 ? 1 : 0, act === 'duck' && s > arrive - 0.3 && s < arrive + 0.3);
        sim.step(1 / 30, { k, a }, new Set());
      }
      return sim.snap().p.a[2];
    };
    expect(play(false, 'none')).toBe(PILLOW.hearts - 1);
    expect(play(false, 'jump')).toBe(PILLOW.hearts);
    expect(play(false, 'duck')).toBe(PILLOW.hearts - 1);
    expect(play(true, 'duck')).toBe(PILLOW.hearts);
    expect(play(true, 'jump')).toBe(PILLOW.hearts - 1);
  });
});

describe('Tandem-Tour', () => {
  it('Bots kommen ins Ziel; Dauergas ohne Gefühl führt zu Stürzen; Tandem teilt Gas und Bremse', async () => {
    const { bikeSim, bikeInput, BIKE } = await import('../minigames/rt/bikeSim');
    const { makeRng } = await import('./rng');
    const sim = bikeSim([['a'], ['b']], makeRng(4), { a: 'easy', b: 'hard' }, BIKE.duration);
    for (let n = 0; n < 2000 && !sim.done(); n++) sim.step(1 / 30, {}, new Set(['a', 'b']));
    expect(sim.scores().b).toBeGreaterThan(1000);
    // Mensch hält einfach nur Gas: stürzt
    const s2 = bikeSim([['h'], ['x']], makeRng(1), {}, BIKE.duration);
    for (let n = 0; n < 30 * 20; n++) s2.step(1 / 30, { h: bikeInput(true, false) }, new Set(['x']));
    expect(s2.snap().p.h[3]).toBeGreaterThan(0);
    // Tandem: der Zweite kann nur bremsen, nicht Gas geben
    const t2 = bikeSim([['g', 'k'], ['c', 'd']], makeRng(2), {}, BIKE.duration);
    for (let n = 0; n < 30; n++) t2.step(1 / 30, { g: bikeInput(false, false), k: bikeInput(true, false) }, new Set(['c', 'd']));
    expect(t2.snap().w[0]).toBeLessThan(0.1);
    for (let n = 0; n < 30; n++) t2.step(1 / 30, { g: bikeInput(true, false), k: bikeInput(false, false) }, new Set(['c', 'd']));
    expect(t2.snap().w[0]).toBeGreaterThan(1);
    // Bot-Tandem fährt ins Ziel, beide gleiche Wertung
    const t3 = bikeSim([['a', 'b'], ['c', 'd']], makeRng(2), { a: 'medium', b: 'medium', c: 'medium', d: 'medium' }, BIKE.duration);
    for (let n = 0; n < 2000 && !t3.done(); n++) t3.step(1 / 30, {}, new Set(['a', 'b', 'c', 'd']));
    const s3 = t3.scores();
    expect(s3.a).toBe(s3.b);
    expect(s3.a).toBeGreaterThan(150);
  });
});

describe('Schummelhummel und Souvenirladen', () => {
  type Priv = { land(pid: string): void; advance(pid: string, to: number, left: number): void; go(pid: string, to: number, left: number): void };
  /** Partie im Brett-Modus, Spieler stehen bereit; h1 ist Mensch und am Zug */
  function table(mode: 'ffa' | 'teams' = 'ffa') {
    const { e, clock } = setup(3, mode, ['h1'], 4);
    e.dispatch(null, { t: 'start' }, true);
    const s = e.s;
    const ids = Object.keys(s.players);
    const [h, a, b, c] = ['h1', ...ids.filter((i) => i !== 'h1')];
    return { e, clock, s, h, a, b, c, priv: e as unknown as Priv };
  }

  /** h hält am Stand der Hummel und hat danach noch zwei Schritte */
  const toBee = (t: ReturnType<typeof table>) => {
    const { from, to } = BOARD.bee!;
    t.s.players[t.h].pos = from;
    t.priv.go(t.h, to, 3);
    return to;
  };

  it('Stand der Hummel: Pokal klauen nur bei genug Konfetti und gültigen Zielen, danach geht der Zug weiter', () => {
    const t = table();
    const { e, clock, s, h, a, b, c } = t;
    Object.assign(s.players[h], { confetti: 30, trophies: 0 });
    s.players[a].trophies = 1; // letzter Pokal ist sicher
    s.players[b].trophies = 2;
    s.players[c].trophies = 3;
    let to = toBee(t);
    expect(s.phase.k).toBe('bee');
    if (s.phase.k !== 'bee') return;
    expect([...s.phase.options].sort()).toEqual([b, c].sort());
    // ungültiges Ziel: nichts passiert, weiter auf dem Weg
    e.dispatch(h, { t: 'bee', pid: a, what: 'trophy' });
    expect(s.phase).toMatchObject({ k: 'move', left: 2 });
    expect(s.players[h]).toMatchObject({ confetti: 30, trophies: 0, pos: to });
    expect(s.players[a].trophies).toBe(1);
    // nochmal, diesmal gültig
    to = toBee(t);
    e.dispatch('bot9', { t: 'bee', pid: c, what: 'trophy' }); // nur wer dran ist, darf wählen
    expect(s.phase.k).toBe('bee');
    e.dispatch(h, { t: 'bee', pid: c, what: 'trophy' });
    expect(s.players[h]).toMatchObject({ confetti: 10, trophies: 1 });
    expect(s.players[c].trophies).toBe(2);
    expect(s.phase).toMatchObject({ k: 'event', kind: 'bee', other: c, then: { to, left: 3 } });
    clock.run(() => s.phase.k === 'event' && s.phase.stage === 'result');
    e.dispatch(h, { t: 'ok' });
    expect(s.phase).toMatchObject({ k: 'move', pid: h, left: 2 });
    expect(s.players[h].pos).toBe(to);
  });

  it('Stand der Hummel: Konfetti stibitzen geht fast immer, ohne Konfetti hält man gar nicht an', () => {
    const t = table();
    const { e, s, h, a } = t;
    for (const p of Object.values(s.players)) Object.assign(p, { confetti: 3, trophies: 0 });
    Object.assign(s.players[h], { confetti: 5 });
    s.players[a].confetti = 40;
    toBee(t);
    expect(s.phase).toMatchObject({ k: 'bee', options: [], loot: [a] });
    e.dispatch(h, { t: 'bee', pid: a, what: 'confetti' });
    const got = 40 - s.players[a].confetti;
    expect(got).toBeGreaterThanOrEqual(6);
    expect(got).toBeLessThanOrEqual(14);
    expect(s.players[h].confetti).toBe(got);
    // Kein Konfetti: kein Halt
    s.players[h].confetti = 4;
    toBee(t);
    expect(s.phase.k).toBe('move');
    // Reicht für den Pokal, aber bei Gleichstand gibt es kein Ziel
    Object.assign(s.players[h], { confetti: 40, trophies: 3 });
    s.players[a].trophies = 3;
    toBee(t);
    expect(s.phase).toMatchObject({ k: 'bee', options: [], loot: [a] });
  });

  it('Teammodus: das eigene Team wird nicht bestohlen', () => {
    const t = table('teams');
    const { s, h } = t;
    const mate = Object.values(s.players).find((p) => p.id !== h && p.team === s.players[h].team)!;
    const foe = Object.values(s.players).find((p) => p.team !== s.players[h].team)!;
    Object.assign(s.players[h], { confetti: 30, trophies: 0 });
    mate.trophies = 4;
    mate.confetti = 50;
    foe.trophies = 2;
    toBee(t);
    expect(s.phase.k).toBe('bee');
    if (s.phase.k !== 'bee') return;
    expect(s.phase.options).toEqual([foe.id]);
    expect(s.phase.loot).not.toContain(mate.id);
  });

  it('Souvenirladen: jedes Teil höchstens einmal, so viele man will, geheim für die anderen', async () => {
    const { visibleTo } = await import('./secret');
    const { e, s, h, a, priv } = table();
    const { from, to } = BOARD.shop!;
    Object.assign(s.players[h], { pos: from, confetti: 40, items: [] });
    priv.go(h, to, 3);
    e.dispatch(h, { t: 'shop', items: ['whoopee', 'whoopee', 'gum', 'double', 'magnet'] });
    // Doppelt zählt einmal, Magnet gibt es hier nicht
    expect(s.players[h].items.sort()).toEqual(['double', 'gum', 'whoopee']);
    expect(s.players[h].confetti).toBe(40 - 8 - 6 - 15);
    // Den anderen verrät nichts, was gekauft wurde
    expect(JSON.stringify(s.fx)).not.toMatch(/Pups|Kaugummi/);
    expect(visibleTo(s, a).players[h].items.sort()).toEqual(['double', 'gift', 'gift']);
    expect(visibleTo(s, null).players[h].items.sort()).toEqual(['double', 'gift', 'gift']);
    expect(visibleTo(s, h).players[h].items.sort()).toEqual(['double', 'gum', 'whoopee']);
    // Reicht das Konfetti nicht für alles, gibt es nur, was bezahlt werden kann
    Object.assign(s.players[h], { pos: from, confetti: 12, items: [] });
    priv.go(h, to, 3);
    e.dispatch(h, { t: 'shop', items: ['mini', 'whoopee', 'gum'] });
    expect(s.players[h]).toMatchObject({ items: ['mini'], confetti: 2 });
  });

  describe('Fallen und Streiche', () => {
    /** h ist am Zug, steht auf einem blauen Feld und hat das Item */
    const myTurn = (t: ReturnType<typeof table>, items: string[]) => {
      const { s, h } = t;
      s.trophyAt = 0;
      s.order = [h, ...s.order.filter((i) => i !== h)];
      s.turnIdx = 0;
      Object.assign(s.players[h], { pos: 13, items });
      s.phase = { k: 'turn', pid: h, usedItem: false, dice: 1, max: 6 };
    };

    it('Pupskissen: nur der Besitzer sieht es, wer landet, zahlt', async () => {
      const { visibleTo } = await import('./secret');
      const t = table();
      const { e, clock, s, h, a, b, priv } = t;
      myTurn(t, ['whoopee']);
      e.dispatch(h, { t: 'item', item: 'whoopee' });
      expect(s.traps).toEqual({ 13: { kind: 'whoopee', by: h } });
      expect(visibleTo(s, h).traps).toEqual(s.traps);
      for (const o of [a, b, null]) expect(visibleTo(s, o).traps).toEqual({});
      // Die eigene Falle schnappt nicht zu
      priv.land(h);
      expect(s.traps![13]).toBeTruthy();
      Object.assign(s.players[a], { pos: 13, confetti: 25, items: [] });
      s.players[h].confetti = 0;
      priv.land(a);
      expect(s.phase).toMatchObject({ k: 'event', kind: 'whoopee', pid: a, other: h, stage: 'announce' });
      expect(s.players[a].confetti).toBe(15);
      expect(s.players[h].confetti).toBe(10);
      expect(s.traps).toEqual({});
      clock.run(() => s.phase.k === 'event' && s.phase.stage === 'result');
      expect(s.phase).toMatchObject({ kind: 'whoopee', stage: 'result' });
    });

    it('Kaugummi: Wer darüberläuft, bleibt stehen und landet dort', () => {
      const t = table();
      const { e, clock, s, h, a, priv } = t;
      myTurn(t, ['gum']);
      e.dispatch(h, { t: 'item', item: 'gum' });
      Object.assign(s.players[a], { pos: 12, items: [], confetti: 10 });
      priv.go(a, 13, 5);
      expect(s.phase).toMatchObject({ k: 'event', kind: 'gum', pid: a });
      expect(s.players[a].pos).toBe(13);
      clock.run(() => s.phase.k !== 'event');
      expect(s.phase).toMatchObject({ k: 'move', pid: a, left: 0 });
      expect(s.traps).toEqual({});
    });

    it('Regenschirm fängt Falle, Juckpulver und Magnet ab und ist dann verbraucht', () => {
      const t = table();
      const { e, s, h, a, priv } = t;
      myTurn(t, ['itch', 'itch', 'magnet']);
      s.players[a].items = ['umbrella'];
      s.players[a].confetti = 90;
      e.dispatch(h, { t: 'item', item: 'itch', pid: h }); // sich selbst nicht
      e.dispatch(h, { t: 'item', item: 'itch' }); // ohne Ziel passiert nichts
      expect(s.players[h].items).toHaveLength(3);
      e.dispatch(h, { t: 'item', item: 'itch', pid: a });
      expect(s.players[a]).toMatchObject({ items: [] });
      expect(s.players[a].itch).toBeFalsy();
      s.phase = { k: 'turn', pid: h, usedItem: false, dice: 1, max: 6 };
      e.dispatch(h, { t: 'item', item: 'itch', pid: a });
      expect(s.players[a].itch).toBe(true);
      s.players[a].items = ['umbrella'];
      s.phase = { k: 'turn', pid: h, usedItem: false, dice: 1, max: 6 };
      e.dispatch(h, { t: 'item', item: 'magnet' });
      expect(s.players[a]).toMatchObject({ confetti: 90, items: [] });
      // Kissen: Schirm weg, das Feld wirkt ganz normal
      s.traps = { 14: { kind: 'whoopee', by: h } };
      Object.assign(s.players[a], { pos: 14, items: ['umbrella'], confetti: 20 });
      priv.land(a);
      expect(s.players[a]).toMatchObject({ items: [], confetti: 23 });
      expect(s.traps).toEqual({});
    });

    it('Juckpulver: Der nächste Wurf zählt nur 1 bis 3, danach ist es vorbei', () => {
      const t = table();
      const { e, clock, s, h } = t;
      myTurn(t, []);
      s.players[h].itch = true;
      (e as unknown as { startTurn(): void }).startTurn();
      expect(s.phase).toMatchObject({ k: 'turn', max: 3 });
      e.dispatch(h, { t: 'roll' });
      clock.run(() => s.phase.k === 'roll' && s.phase.value !== null);
      expect(s.phase.k === 'roll' && s.phase.value).toBeLessThanOrEqual(3);
      expect(s.players[h].itch).toBe(false);
    });

    it('Fallen gehen nicht auf Start, Steg, Pokalfeld und auf die eigene Falle', () => {
      const t = table();
      const { e, s, h } = t;
      myTurn(t, ['gum']);
      for (const pos of [0, BOARD.spaces.find((x) => x.type === 'ferry')!.id]) {
        s.players[h].pos = pos;
        e.dispatch(h, { t: 'item', item: 'gum' });
        expect(s.players[h].items).toEqual(['gum']);
      }
      s.players[h].pos = 13;
      s.trophyAt = 13;
      e.dispatch(h, { t: 'item', item: 'gum' });
      expect(s.players[h].items).toEqual(['gum']);
    });
  });

  it('Souvenirladen: Halt zwischen zwei Feldern, Kauf wird geprüft und verbucht', () => {
    const { e, s, h, priv } = table();
    const { from, to } = BOARD.shop!;
    Object.assign(s.players[h], { pos: from, confetti: 18, items: [] });
    priv.go(h, to, 3);
    // Der Schritt zum nächsten Feld zählt erst nach dem Einkauf
    expect(s.phase).toMatchObject({ k: 'shop', pid: h, left: 3, to });
    expect(s.players[h].pos).toBe(from);
    e.dispatch(h, { t: 'shop', items: ['magnet'] }); // gibt es im Shop nicht
    expect(s.players[h]).toMatchObject({ confetti: 18, items: [], pos: to });
    expect(s.phase).toMatchObject({ k: 'move', left: 2 });
    Object.assign(s.players[h], { pos: from });
    priv.go(h, to, 3);
    e.dispatch(h, { t: 'shop', items: ['double'] });
    expect(s.players[h]).toMatchObject({ confetti: 3, items: ['double'], pos: to });
    expect(s.phase).toMatchObject({ k: 'move', left: 2 });
    // zu wenig Konfetti oder volle Tasche: einfach weiterlaufen
    Object.assign(s.players[h], { pos: from });
    priv.go(h, to, 3);
    expect(s.phase).toMatchObject({ k: 'move', left: 2 });
    Object.assign(s.players[h], { pos: from, confetti: 50, items: ['mini', 'mini', 'magnet', 'magnet', 'magnet', 'magnet'] });
    priv.go(h, to, 3);
    expect(s.phase.k).toBe('move');
    // Auf dem Feld vor oder hinter dem Shop landen: kein Halt
    Object.assign(s.players[h], { pos: from - 1, confetti: 50, items: [] });
    priv.go(h, from, 1);
    expect(s.phase.k).toBe('move');
    Object.assign(s.players[h], { pos: to });
    priv.go(h, BOARD.spaces[to].next[0], 1);
    expect(s.phase.k).toBe('move');
  });

  it('Souvenirladen: kein Zeitlimit für Menschen, erst der Host kann drängeln', () => {
    const { e, clock, s, h, priv } = table();
    const { from, to } = BOARD.shop!;
    Object.assign(s.players[h], { pos: from, confetti: 30, items: [] });
    priv.go(h, to, 2);
    e.dispatch(null, { t: 'hurry' }, true); // zu früh: noch nicht erlaubt
    expect(s.phase).toMatchObject({ k: 'shop' });
    expect(s.phase.k === 'shop' && s.phase.hurry).toBeFalsy();
    clock.run(() => s.phase.k === 'shop' && s.phase.hurry === 'can');
    expect(s.phase).toMatchObject({ k: 'shop', hurry: 'can' });
    // Danach läuft kein Timer mehr: Der Spieler darf so lange überlegen, wie er will
    clock.run(() => s.phase.k !== 'shop');
    expect(s.phase).toMatchObject({ k: 'shop', hurry: 'can' });
    e.dispatch(h, { t: 'hurry' }); // nur der Host
    expect(s.phase).toMatchObject({ hurry: 'can' });
    e.dispatch(null, { t: 'hurry' }, true);
    expect(s.phase).toMatchObject({ k: 'shop', hurry: 'on' });
    // Wer im Countdown noch kauft, bekommt das Item
    e.dispatch(h, { t: 'shop', items: ['mini'] });
    expect(s.players[h]).toMatchObject({ items: ['mini'], pos: to });
    // Countdown läuft ab: nichts gekauft, weiter geht's
    Object.assign(s.players[h], { pos: from });
    priv.go(h, to, 2);
    clock.run(() => s.phase.k === 'shop' && s.phase.hurry === 'can');
    e.dispatch(null, { t: 'hurry' }, true);
    clock.run(() => s.phase.k !== 'shop');
    expect(s.phase).toMatchObject({ k: 'move', left: 1 });
    expect(s.players[h]).toMatchObject({ items: ['mini'], pos: to });
    // Geht der Spieler offline, entscheidet der Bot sofort
    Object.assign(s.players[h], { pos: from });
    priv.go(h, to, 2);
    e.setConnected(h, false);
    clock.run(() => s.phase.k !== 'shop');
    expect(s.players[h].pos).toBe(to);
  });

  it('Kein Zeitlimit bei allen Entscheidungen: Startwürfeln und Wegwahl warten, bis der Host drängelt', () => {
    const { e, clock, s, h } = table();
    // Startwürfeln: Bots würfeln, h1 lässt sich Zeit
    clock.run(() => s.phase.k === 'order' && s.phase.hurry === 'can');
    expect(s.phase).toMatchObject({ k: 'order', need: [h], hurry: 'can' });
    clock.run(() => s.phase.k !== 'order');
    expect(s.phase.k).toBe('order');
    e.dispatch(null, { t: 'hurry' }, true);
    clock.run(() => s.phase.k !== 'order' || !s.phase.need.includes(h));
    expect(s.phase.k === 'order' ? s.phase.need : []).not.toContain(h);
    // Wegwahl: auch hier kein Zeitlimit, nach dem Drängeln nimmt das Spiel den ersten Weg
    const fork = BOARD.spaces.find((sp) => sp.next.length > 1)!;
    e.s.order = [h, ...e.s.order.filter((i) => i !== h)];
    e.s.turnIdx = 0;
    s.players[h].pos = fork.id;
    (e as unknown as { setPhase(p: unknown): void }).setPhase({ k: 'branch', pid: h, left: 2, options: fork.next });
    clock.run(() => s.phase.k !== 'branch' || s.phase.hurry === 'can');
    expect(s.phase).toMatchObject({ k: 'branch', hurry: 'can' });
    clock.run(() => s.phase.k !== 'branch');
    expect(s.phase.k).toBe('branch');
    e.dispatch(null, { t: 'hurry' }, true);
    clock.run(() => s.phase.k !== 'branch');
    expect(s.players[h].pos).toBe(fork.next[0]);
  });

  it('Mini- und Doppelwürfel aus dem Shop wirken auf den nächsten Wurf', () => {
    const { e, clock, s, h } = table();
    s.order = [h, ...s.order.filter((i) => i !== h)];
    s.turnIdx = 0;
    s.players[h].items = ['double', 'mini'];
    e.s.phase = { k: 'turn', pid: h, usedItem: false, dice: 1, max: 6 };
    e.dispatch(h, { t: 'item', item: 'mini' });
    expect(s.phase).toMatchObject({ k: 'turn', max: 3, usedItem: true });
    e.dispatch(h, { t: 'item', item: 'double' }); // nur ein Item pro Zug
    expect(s.players[h].items).toEqual(['double']);
    e.dispatch(h, { t: 'roll' });
    clock.run(() => s.phase.k === 'roll' && s.phase.value !== null);
    if (s.phase.k === 'roll') expect(s.phase.value).toBeLessThanOrEqual(3);
  });

  it('Fähre: bezahlen, übersetzen, danach weiterlaufen; ablehnen oder zu wenig Konfetti', () => {
    const { e, clock, s, h, priv } = table();
    // Steg der Startbucht (33) liegt gegenüber vom Konfetti-Markt (39)
    Object.assign(s.players[h], { pos: 32, confetti: 15 });
    priv.advance(h, 33, 4);
    expect(s.phase).toMatchObject({ k: 'ferry', pid: h, from: 33, to: 39, left: 3 });
    e.dispatch('bot1', { t: 'ferry', yes: true }); // nur wer dran ist
    expect(s.players[h].confetti).toBe(15);
    e.dispatch(h, { t: 'ferry', yes: true });
    expect(s.players[h]).toMatchObject({ confetti: 5, pos: 39 });
    expect(s.phase).toMatchObject({ k: 'ferry', ride: true });
    e.dispatch(h, { t: 'ferry', yes: true }); // während der Fahrt nichts doppelt
    expect(s.players[h].confetti).toBe(5);
    clock.run(() => s.phase.k === 'move');
    expect(s.phase).toMatchObject({ k: 'move', left: 3 });
    // Ablehnen: weiterlaufen, nichts bezahlt
    Object.assign(s.players[h], { pos: 32, confetti: 15 });
    priv.advance(h, 33, 4);
    e.dispatch(h, { t: 'ferry', yes: false });
    expect(s.players[h]).toMatchObject({ confetti: 15, pos: 33 });
    expect(s.phase).toMatchObject({ k: 'move', left: 3 });
    // Zu wenig Konfetti: gar nicht erst gefragt
    Object.assign(s.players[h], { pos: 32, confetti: 9 });
    priv.advance(h, 33, 4);
    expect(s.phase.k).toBe('move');
    // Auf dem Steg landen und übersetzen: Zug endet drüben
    Object.assign(s.players[h], { pos: 32, confetti: 10 });
    priv.advance(h, 33, 1);
    e.dispatch(h, { t: 'ferry', yes: true });
    clock.run(() => s.phase.k !== 'ferry');
    expect(s.players[h]).toMatchObject({ pos: 39, confetti: 0 });
    expect(s.phase).toMatchObject({ k: 'event', quick: true });
  });
});

describe('Pause', () => {
  it('Nur der Host hält an; in der Pause läuft nichts weiter, danach geht es normal weiter', () => {
    const { e, clock } = setup(31, 'ffa', ['h1', 'h2'], 4);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'turn');
    // Ein Mitspieler darf nicht pausieren
    e.dispatch('h2', { t: 'pause', on: true });
    expect(e.s.paused).toBeFalsy();
    e.dispatch('h1', { t: 'pause', on: true }, true);
    expect(e.s.paused).toBe(true);
    const ph = JSON.stringify(e.s.phase);
    const rev = e.s.round;
    // Uhr läuft weiter, aber nichts passiert; Würfeln wird ignoriert
    clock.run(() => false, 2000);
    const pid = (e.s.phase as { pid: string }).pid;
    e.dispatch(pid, { t: 'roll' });
    expect(JSON.stringify(e.s.phase)).toBe(ph);
    expect(e.s.round).toBe(rev);
    e.dispatch('h1', { t: 'pause', on: false }, true);
    expect(e.s.paused).toBe(false);
    e.setConnected('h1', false);
    e.setConnected('h2', false);
    clock.run(() => e.s.phase.k === 'over');
    expect(e.s.phase.k).toBe('over');
  });

  it('Im Minispiel greift die Pause erst danach', () => {
    const { e, clock } = setup(32, 'ffa', ['h1'], 4);
    e.dispatch(null, { t: 'settings', patch: { mgOnly: true, mgPick: 'cross', rounds: 3 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'mgIntro');
    e.dispatch('h1', { t: 'ready' });
    clock.run(() => e.s.phase.k === 'mgPlay');
    e.dispatch('h1', { t: 'pause', on: true }, true);
    expect(e.s.paused).toBeFalsy();
    expect(e.s.pauseNext).toBe(true);
    e.dispatch('h1', { t: 'score', value: 5 });
    clock.run(() => e.s.phase.k !== 'mgPlay');
    expect(e.s.phase.k).toBe('mgResult');
    expect(e.s.paused).toBe(true);
    const ph = JSON.stringify(e.s.phase);
    clock.run(() => false, 3000);
    expect(JSON.stringify(e.s.phase)).toBe(ph);
    e.dispatch('h1', { t: 'pause', on: false }, true);
    e.setConnected('h1', false);
    clock.run(() => e.s.phase.k === 'over');
    expect(e.s.phase.k).toBe('over');
  });
});

describe('Riesentorte', () => {
  /** Partie auf der Torte, mitten im Zug von a (Mensch), b ist Gegner */
  async function onCake(mode: 'ffa' | 'teams' = 'ffa') {
    const { setBoard } = await import('./board');
    const { e, clock } = setup(3, mode, ['a', 'b'], mode === 'teams' ? 4 : 2);
    e.dispatch(null, { t: 'settings', patch: { board: 'torte' } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => e.s.phase.k === 'turn');
    const priv = e as unknown as { land(pid: string): void; advance(pid: string, to: number, left: number): void; startTurn(): void };
    const done = () => setBoard('konfetti');
    return { e, clock, priv, done };
  }

  it('Aufbau: Rundweg, dreistöckige Torte mit Spiralweg, fester Pokal ganz oben, sieben Sahnetupfer', async () => {
    const { BOARDS, distance, spaceLevel } = await import('./board');
    const b = BOARDS.torte;
    const c = b.cake!;
    expect(c.tiers).toHaveLength(3);
    expect(b.spaces.filter((sp) => sp.type === 'cream')).toHaveLength(7);
    expect(b.spaces[4].next).toEqual([5, 18]);
    expect(b.spaces[28].next).toEqual([0]);
    expect(b.fixedTrophy).toBe(28);
    // Etage 1: 18–23, Etage 2: 24–27, ganz oben der Pokal
    for (let id = 18; id <= 23; id++) expect(spaceLevel(b, id)).toBeCloseTo(c.tiers[0].h);
    for (let id = 24; id <= 27; id++) expect(spaceLevel(b, id)).toBeCloseTo(c.tiers[1].h);
    expect(spaceLevel(b, 28)).toBeCloseTo(c.tiers[2].h);
    for (let id = 0; id < 18; id++) expect(spaceLevel(b, id)).toBeLessThan(0.02);
    // Jede Etage ganz rund herum: mit dem Schritt unter der Brücke durch schließt sich der Kreis
    const ang = (id: number) => Math.atan2((b.spaces[id].x - 500) / 50 - c.x, (b.spaces[id].y - 500) / 50 - c.z);
    const sweep = (ids: number[]) => ids.slice(1).reduce((sum, id, k) => sum + Math.abs(Math.atan2(Math.sin(ang(id) - ang(ids[k])), Math.cos(ang(id) - ang(ids[k])))), 0);
    expect(sweep([18, 19, 20, 21, 22, 23])).toBeGreaterThan(Math.PI * 1.55);
    expect(sweep([24, 25, 26, 27])).toBeGreaterThan(Math.PI * 1.45);
    // Unter der Brücke: der Schritt 22 → 23 und der Weg von 27 zum Gipfel bleiben unten (Brücke deutlich höher)
    const bridgeAt = (r: number) => {
      const pts = c.bridge.map(([x, z, h]) => [Math.hypot(x, z), h]);
      for (let i = 1; i < pts.length; i++) if (r <= pts[i][0]) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (r - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0]);
      return 0;
    };
    const rOf = (id: number) => Math.hypot((b.spaces[id].x - 500) / 50, (b.spaces[id].y - 500) / 50);
    expect(bridgeAt(rOf(22)) - c.tiers[0].h).toBeGreaterThan(1.1);
    expect(bridgeAt(rOf(27)) - c.tiers[1].h).toBeGreaterThan(1.1);
    expect(b.spaces[22].via![0]).toHaveLength(0);
    // Wendelrampe: die Wegpunkte steigen stetig bis kurz unter den Gipfel
    const hs = b.spaces[27].via![0].map((v) => v[2]!);
    for (let i = 1; i < hs.length; i++) expect(hs[i]).toBeGreaterThanOrEqual(hs[i - 1]);
    expect(hs.at(-1)!).toBeGreaterThan(c.tiers[1].h + 1);
    // Rutsche hinunter kurz vor die Abzweigung: beide Wege führen wieder zu Feld 4
    expect(distance(b, 18, 4)).toBeLessThan(distance(b, 5, 4));
    for (const sp of b.spaces)
      sp.next.forEach((n, k) => {
        const pts = [[sp.x, sp.y], ...sp.via![k], [b.spaces[n].x, b.spaces[n].y]];
        for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])).toBeLessThan(135);
      });
    // Felder überlappen sich nicht
    for (const p of b.spaces)
      for (const q of b.spaces) if (p.id < q.id) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(70);
  });

  it('Pokal: nach dem Kauf eine volle Runde weg, zu Beginn der übernächsten Runde wieder da', async () => {
    const { e, priv, done } = await onCake();
    const a = e.s.players.a;
    const r = e.s.round;
    a.confetti = 60;
    a.pos = 27;
    e.s.phase = { k: 'move', pid: 'a', left: 2 };
    priv.advance('a', 28, 2);
    expect(e.s.phase.k).toBe('trophy');
    e.dispatch('a', { t: 'buy', yes: true });
    expect(a.trophies).toBe(1);
    expect(e.s.trophyBack).toBe(r + 2);
    // Nächste Runde: am Pokalplatz steht nichts
    const next = e as unknown as { nextRound(): void };
    next.nextRound();
    expect(e.s.trophyBack).toBe(r + 2);
    a.pos = 27;
    e.s.phase = { k: 'move', pid: 'a', left: 2 };
    priv.advance('a', 28, 2);
    expect(e.s.phase.k).toBe('move');
    // Übernächste Runde: ein neuer Pokal
    next.nextRound();
    expect(e.s.trophyBack).toBeUndefined();
    a.pos = 27;
    e.s.phase = { k: 'move', pid: 'a', left: 2 };
    priv.advance('a', 28, 2);
    expect(e.s.phase.k).toBe('trophy');
    done();
  });

  it('Pflanzen beim Landen und Vorbeilaufen, höchstens eine pro Zug und zwei je Spieler', async () => {
    const { e, priv, done } = await onCake();
    const a = e.s.players.a;
    a.confetti = 50;
    e.s.phase = { k: 'move', pid: 'a', left: 0 };
    a.pos = 19;
    priv.land('a');
    expect(e.s.phase.k).toBe('plant');
    e.dispatch('a', { t: 'plant', yes: true });
    expect(e.s.cherries).toEqual({ 19: 'a' });
    expect(a.confetti).toBe(50 + 3 - 10);
    // Im selben Zug keine zweite
    a.pos = 18;
    priv.advance('a', 21, 3);
    expect(e.s.phase.k).toBe('move');
    // Nächster Zug: beim Vorbeilaufen fragen, danach geht es mit den restlichen Schritten weiter
    priv.startTurn();
    e.s.phase = { k: 'move', pid: 'a', left: 3 };
    priv.advance('a', 21, 3);
    expect(e.s.phase).toMatchObject({ k: 'plant', left: 2 });
    e.dispatch('a', { t: 'plant', yes: true });
    expect(e.s.phase).toMatchObject({ k: 'move', left: 2 });
    expect(Object.keys(e.s.cherries!)).toHaveLength(2);
    // Dritte gibt es nicht
    priv.startTurn();
    e.s.phase = { k: 'move', pid: 'a', left: 3 };
    priv.advance('a', 23, 3);
    expect(e.s.phase.k).toBe('move');
    done();
  });

  it('Fremde Kirsche schnappt beim Landen zu: Pokal zum Besitzer, ohne Pokal 10 Konfetti', async () => {
    const { e, clock, priv, done } = await onCake();
    const a = e.s.players.a;
    const b = e.s.players.b;
    e.s.cherries = { 19: 'b', 23: 'b' };
    a.trophies = 1;
    b.trophies = 0;
    a.pos = 19;
    e.s.phase = { k: 'move', pid: 'a', left: 0 };
    priv.land('a');
    expect(e.s.phase).toMatchObject({ k: 'event', kind: 'cherry', stage: 'announce', other: 'b', loot: 'trophy' });
    expect([a.trophies, b.trophies]).toEqual([0, 1]);
    expect(e.s.cherries).toEqual({ 23: 'b' });
    clock.run(() => e.s.phase.k === 'event' && e.s.phase.stage === 'result');
    // Ohne Pokal: Konfetti
    a.confetti = 14;
    const bc = b.confetti;
    a.pos = 23;
    e.s.phase = { k: 'move', pid: 'a', left: 0 };
    priv.land('a');
    expect(a.confetti).toBe(4);
    expect(b.confetti).toBe(bc + 10);
    expect(e.s.cherries).toEqual({});
    // Vorbeilaufen ist sicher
    e.s.cherries = { 21: 'b' };
    a.trophies = 1;
    a.pos = 19;
    e.s.phase = { k: 'move', pid: 'a', left: 2 };
    priv.advance('a', 21, 2);
    expect(a.trophies).toBe(1);
    expect(e.s.cherries).toEqual({ 21: 'b' });
    done();
  });

  it('Teammodus: die Kirsche des Partners schnappt nicht zu', async () => {
    const { e, priv, done } = await onCake('teams');
    const a = e.s.players.a;
    const mate = Object.values(e.s.players).find((p) => p.id !== 'a' && p.team === a.team)!;
    e.s.cherries = { 19: mate.id };
    a.trophies = 2;
    a.pos = 19;
    e.s.phase = { k: 'move', pid: 'a', left: 0 };
    priv.land('a');
    expect(a.trophies).toBe(2);
    expect(e.s.cherries).toEqual({ 19: mate.id });
    done();
  });

  it('Ganze Partien mit Bots: Kirschen werden gepflanzt und schnappen zu, der Pokal bleibt auf der Torte', async () => {
    const { setBoard } = await import('./board');
    let plants = 0;
    let snaps = 0;
    for (const seed of [21, 22, 23, 24]) {
      const { e, clock } = setup(seed, seed % 2 ? 'ffa' : 'teams', ['h1'], 4);
      e.dispatch(null, { t: 'settings', patch: { board: 'torte', rounds: 12 } }, true);
      let cherries = 0;
      e.onChange((s: GameState) => {
        const n = Object.keys(s.cherries ?? {}).length;
        if (n > cherries) plants++;
        cherries = n;
        if (s.phase.k === 'event' && s.phase.kind === 'cherry' && s.phase.stage === 'announce') snaps++;
        if (s.phase.k === 'event') expect(s.phase.kind).not.toBe('trophy');
        expect(s.trophyAt).toBe(28);
        for (const p of Object.values(s.players)) {
          expect(p.confetti).toBeGreaterThanOrEqual(0);
          expect(p.trophies).toBeGreaterThanOrEqual(0);
          expect(Object.values(s.cherries ?? {}).filter((o) => o === p.id).length).toBeLessThanOrEqual(2);
        }
      });
      e.dispatch(null, { t: 'start' }, true);
      e.setConnected('h1', false);
      clock.run(() => e.s.phase.k === 'over');
      expect(e.s.phase.k).toBe('over');
    }
    expect(plants).toBeGreaterThan(4);
    expect(snaps).toBeGreaterThan(0);
    setBoard('konfetti');
  });
});
