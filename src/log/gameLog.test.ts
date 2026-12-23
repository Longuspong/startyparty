import { describe, expect, it } from 'vitest';
import { Engine, type Scheduler } from '../core/engine';
import { GameLogger, cleanRemote } from './gameLog';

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

/** Startwürfeln hat kein Zeitlimit mehr: h1 würfelt selbst mit */
function rollIn(e: Engine) {
  const ph = e.s.phase;
  if (ph.k === 'order' && ph.need.includes('h1')) e.dispatch('h1', { t: 'roll' });
  return false;
}

function play(seed: number) {
  const clock = fakeClock();
  const e = new Engine({ code: 'TEST', display: 'tv', seed, scheduler: clock.sched });
  e.dispatch('h1', { t: 'join', name: 'Ana', char: 'fox' });
  e.dispatch(null, { t: 'settings', patch: { mode: 'ffa', total: 4, rounds: 5 } }, true);
  let log: GameLogger | null = null;
  e.onChange((s) => {
    if (s.phase.k === 'lobby') return;
    log ??= new GameLogger(s, { role: 'host', device: 'test', build: 'test' }, () => 1_000_000 + clock.now());
    log.observe(s);
  });
  e.dispatch(null, { t: 'start' }, true);
  // Mensch geht, ein Bot übernimmt: so läuft die Partie allein durch
  clock.run(() => rollIn(e) || e.s.phase.k === 'turn');
  log!.remote('h1', { e: 'note', tags: ['Lustig'], text: 'Würfel!' }, e.s);
  e.setConnected('h1', false);
  clock.run(() => e.s.phase.k === 'over');
  return { e, log: log! };
}

describe('Spiel-Log', () => {
  it('schreibt eine ganze Partie mit: Runden, Minispiele, Finale, Ende', () => {
    const { log } = play(3);
    const ev = log.rec.events;
    const kinds = (k: string) => ev.filter((x) => x.e === k);
    expect(log.rec.players.map((p) => p.name)).toContain('Ana');
    expect(kinds('round')).toHaveLength(5);
    // Pro Runde ein Minispiel, dazu evtl. Duelle
    expect(kinds('mgResult').length).toBeGreaterThanOrEqual(5);
    expect(kinds('mgResult').length).toBe(kinds('mgPlay').length);
    for (const r of kinds('mgResult')) expect(r.ms).toBeGreaterThan(0);
    expect(kinds('gone')).toEqual([expect.objectContaining({ pid: 'h1' })]);
    expect(kinds('final')).toHaveLength(1);
    expect(typeof kinds('final')[0].bonusChangedWinner).toBe('boolean');
    expect(kinds('over')).toHaveLength(1);
    expect(log.ended).toBe(true);
    // Zeitstempel steigen
    for (let i = 1; i < ev.length; i++) expect(ev[i].t).toBeGreaterThanOrEqual(ev[i - 1].t);
    // Bewegung wird zusammengefasst, nicht pro Feld
    expect(kinds('move').length).toBeLessThanOrEqual(kinds('roll').length);
  });

  it('Notizen bekommen Runde und Phase dazu', () => {
    const { log } = play(4);
    const n = log.rec.events.find((x) => x.e === 'note')!;
    expect(n).toMatchObject({ pid: 'h1', tags: ['Lustig'], text: 'Würfel!', k: 'turn', round: 1 });
  });

  it('Bonus-Pokal-Auswertung: Stand vor und nach dem Bonus', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { log, e } = play(seed);
      const f = log.rec.events.find((x) => x.e === 'final')! as unknown as { before: string[]; after: string[]; bonusChangedWinner: boolean };
      expect(f.before).toHaveLength(4);
      expect(f.after[0]).toBe((e.s.phase as { ranking: string[] }).ranking[0]);
      expect(f.bonusChangedWinner).toBe(f.before[0] !== f.after[0]);
    }
  });

  it('nach einem Reload wird dasselbe Log weitergeschrieben', () => {
    const clock = fakeClock();
    const e = new Engine({ code: 'TEST', display: 'tv', seed: 2, scheduler: clock.sched });
    e.dispatch('h1', { t: 'join', name: 'Ana', char: 'fox' });
    e.dispatch(null, { t: 'settings', patch: { total: 2, rounds: 5 } }, true);
    e.dispatch(null, { t: 'start' }, true);
    clock.run(() => rollIn(e) || e.s.phase.k === 'roundIntro');
    const a = new GameLogger(e.s, { role: 'host', device: 'test', build: 'test' }, () => 1000 + clock.now());
    a.observe(e.s);
    const saved = JSON.parse(JSON.stringify(a.rec));
    const b = new GameLogger(e.s, { role: 'host', device: 'test', build: 'test' }, () => 1000 + clock.now(), saved);
    b.observe(e.s);
    expect(b.rec.id).toBe(a.rec.id);
    expect(b.rec.events.map((x) => x.e)).toEqual(['round', 'reload']);
  });

  it('Meldungen von Mitspielern werden geprüft und gekürzt', () => {
    expect(cleanRemote(null)).toBeNull();
    expect(cleanRemote({ e: 'hack' })).toBeNull();
    expect(cleanRemote({ e: 'note', tags: [], text: '' })).toBeNull();
    expect(cleanRemote({ e: 'note', tags: ['a', 5], text: 'x'.repeat(999) })).toEqual({ e: 'note', tags: ['a'], text: 'x'.repeat(300) });
    expect(cleanRemote({ e: 'perf', game: 'golf', frames: 100, ms: 'viel', worst: -5, hitches: 2.4, device: 'X' })).toEqual({
      e: 'perf',
      game: 'golf',
      frames: 100,
      ms: 0,
      worst: 0,
      hitches: 2,
      device: 'X',
    });
  });
});
