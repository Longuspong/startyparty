/** Vorspieler für die Godot-Regeln, siehe partien.mjs. Zufällige Partien, aber jedes Mal dieselben. */
import { createHash } from 'node:crypto';
import { BOARDS } from '../../src/core/board';
import { Engine, type Scheduler } from '../../src/core/engine';
import { makeRng, type Rng } from '../../src/core/rng';
import { visibleTo } from '../../src/core/secret';
import type { Action, GameState, ItemId, Settings } from '../../src/core/types';
import { STEPS } from '../../src/ui/rules';
import { GAME_QUIPS, LINES, RARE } from '../../src/ui/lines';
import { COUNTDOWN_MS, MINIGAMES, slotsOf, type MinigameDef } from '../../src/minigames/defs';

const lines = (v: object[]) => '[\n' + v.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';
export const bretter = () => lines(Object.values(BOARDS));
/** Nur die Angaben, nicht die Rechnung: Die zieht mit jedem Spiel einzeln um */
export const spiele = () =>
  lines(MINIGAMES.map((m) => ({ ...Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v !== 'function')), rt: !!m.rt, slots: slotsOf(m) })));

/** Was Mister Konfetti sagt, und die Regeln in drei Zeilen */
export const texte = () => {
  const list = (o: object) => '{\n' + Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}';
  return `{"rare": ${JSON.stringify(RARE)},\n"lines": ${list(LINES)},\n"quips": ${list(GAME_QUIPS)},\n"steps": ${list(STEPS)}}\n`;
};

// ---------- Minispiele zum Schein ----------

/** Damit sich nur die Regeln vergleichen: Ergebnisse kommen aus dem Startwert, in test/regeln.gd genauso */
let rtDone: (scores: Record<string, number>) => void = () => {};
const sum = (id: string) => [...id].reduce((h, c) => h + c.charCodeAt(0), 0);
function pretend(m: MinigameDef) {
  delete m.botRun;
  delete m.botLive;
  delete m.settle;
  delete m.botTrace;
  if (m.live) return;
  if (m.rt)
    m.rt = (teams, rng) => {
      const n = rng.int(40, 160);
      const scores = Object.fromEntries(teams.flat().map((id) => [id, rng.int(0, 12)]));
      let k = 0;
      let told = false;
      return {
        step: () => void k++,
        snap: () => ({ t: 0, p: {}, w: [] }),
        done: () => {
          if (k >= n && !told) rtDone(scores);
          told ||= k >= n;
          return told;
        },
        scores: () => ({ ...scores }),
      };
    };
  else
    m.botTrace = (diff, seed, id) => {
      const r = makeRng(seed + sum(id) * 7919 + diff.length);
      const score = r.int(0, 40);
      const fin = r.int(4000, m.duration);
      return { score, fin, steps: [1, 2, 3, 4].map((i) => [Math.floor((fin * i) / 5), Math.floor((score * i) / 5)] as [number, number]) };
    };
}

// ---------- Spielstand als Text ----------

function canon(v: unknown, key = ''): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map((x) => canon(x)).join(',')}]`;
  const o = v as Record<string, unknown>;
  const ks = Object.keys(o).filter((k) => o[k] !== undefined && k !== 'power');
  if (!ks.length || !/^\d/.test(ks[0])) ks.sort();
  // Zwischenstände haben Nachkommastellen: auf Hundertstel
  const cent = key === 'live' || key === 'scores' || key === 'bots';
  return `{${ks.map((k) => `${JSON.stringify(k)}:${cent ? Math.round((o[k] as number) * 100) : canon(o[k], k)}`).join(',')}}`;
}
const md5 = (t: string) => createHash('md5').update(t).digest('hex');

// ---------- Vorspielen ----------

type Act = Action | { t: 'rt'; scores: Record<string, number> } | { t: 'reload'; seed: number } | { t: 'local'; name: string; char: string };
interface Plan {
  seed: number;
  humans: number;
  st: Partial<Settings>;
  /** 'player' = das Handy des Gastgebers spielt selbst mit */
  display: 'tv' | 'player';
  /** Pausen, Verbindungsabbrüche, Neuladen */
  wild?: boolean;
  /** Nach der Partie noch eine */
  again?: boolean;
}

const CHARS = ['fox', 'frog', 'penguin', 'bunny', 'bear', 'chick'] as const;
const ITEMS: ItemId[] = ['double', 'mini', 'magnet', 'whoopee', 'gum', 'itch', 'umbrella'];

function play(p: Plan, keep: boolean) {
  let now = 0;
  let seq = 0;
  const q: { at: number; seq: number; fn: () => void; dead?: boolean }[] = [];
  const sched: Scheduler = {
    set: (ms, fn) => {
      const t = { at: now + ms, seq: seq++, fn };
      q.push(t);
      return t;
    },
    clear: (h) => void ((h as { dead?: boolean }).dead = true),
    now: () => now,
  };
  const r: Rng = makeRng(p.seed * 31 + 5);
  const acts: [number, string | null, Act, 0 | 1][] = [];
  const full: string[] = [];
  const checks: string[] = [];
  let hash = '';
  let emits = 0;
  const seen = (s: GameState) => {
    let text = canon(s);
    if (++emits % 7 === 0) text += canon(visibleTo(s, 'h1')) + canon(visibleTo(s, null));
    if (keep) full.push(text);
    hash = md5(hash + text);
    if (emits % 25 === 0) checks.push(hash.slice(0, 6));
  };
  let e = new Engine({ code: 'TEST', display: p.display, seed: p.seed, scheduler: sched });
  e.onChange(seen);
  const act = (from: string | null, a: Act, host = false) => {
    // Spiele, die der Gastgeber rechnet: Sind beim 3-2-1 alle Menschen weg oder angeblich schon fertig, bricht die Web-Version
    // mit halben Ergebnissen ab. Godot spielt zu Ende, das ist Absicht und wird hier nicht verglichen
    const ph = e.s.phase;
    if (ph.k === 'mgPlay' && (a.t === 'leave' || a.t === 'score') && MINIGAMES.find((m) => m.id === ph.game)!.rt) return;
    acts.push([now, from, a, host ? 1 : 0]);
    if (a.t === 'local') e.addLocalPlayer(from!, a.name, a.char as (typeof CHARS)[number]);
    else if (a.t === 'reload') {
      const s = JSON.parse(JSON.stringify(e.s)) as GameState;
      e.destroy();
      e = new Engine({ code: 'TEST', display: p.display, seed: a.seed, scheduler: sched }, s);
      e.onChange(seen);
    } else if (a.t !== 'rt') e.dispatch(from, a, host);
  };
  rtDone = (scores) => acts.push([now, null, { t: 'rt', scores }, 0]);

  // Was die Menschen vorhaben: eigene Uhrzeiten mit ,375, damit nie zwei Dinge gleichzeitig passieren
  let todo: { at: number; run: () => void }[] = [];
  const plan = (ms: number, run: () => void) => todo.push({ at: Math.floor(now) + Math.round(ms) + 0.375, run });
  const hs = Array.from({ length: p.humans }, (_, i) => `h${i + 1}`);
  const boss = p.display === 'player' && p.humans ? 'h1' : null;
  const think = () => (r.chance(0.08) ? r.int(16000, 30000) : r.int(150, 6000));

  const react = () => {
    const ph = e.s.phase;
    const s = e.s;
    const everyone = [...hs, ...Object.keys(s.players).filter((i) => !hs.includes(i))];
    const mine = 'pid' in ph && ph.pid && hs.includes(ph.pid) ? ph.pid : null;
    // Manchmal trödelt jemand, und der Gastgeber drängelt
    const slow = r.chance(0.12);
    const wait = slow ? r.int(27000, 40000) : think();
    if (slow) plan(r.int(9000, 24000), () => act(boss, { t: 'hurry' }, true));
    const go = (from: string | null, a: Act, ms = wait, host = false) => plan(ms, () => act(from, a, host));
    switch (ph.k) {
      case 'order':
        for (const h of ph.need) if (hs.includes(h)) go(h, { t: 'roll' }, slow ? wait : think());
        break;
      case 'show':
        for (const h of hs) go(h, { t: 'ok' }, r.int(2000, 20000));
        if (r.chance(0.3)) go(boss, { t: 'skip' }, 5000, true);
        break;
      case 'turn': {
        if (!mine) break;
        const bag = s.players[mine].items;
        if (bag.length && r.chance(0.7)) go(mine, { t: 'item', item: r.pick(bag), pid: r.pick(everyone) }, wait / 2);
        else if (r.chance(0.1)) go(mine, { t: 'item', item: r.pick(ITEMS), pid: r.pick(everyone) }, wait / 2);
        go(mine, { t: 'shake', on: true }, wait - 100);
        go(mine, { t: 'roll', power: 0.5 });
        break;
      }
      case 'branch':
        if (mine) go(mine, { t: 'branch', to: r.chance(0.1) ? 999 : r.pick(ph.options) });
        if (mine) go(mine, { t: 'branch', to: r.pick(ph.options) }, wait + 700);
        break;
      case 'trophy':
        if (mine) go(mine, ph.canBuy ? { t: 'buy', yes: r.chance(0.8) } : { t: 'ok' });
        break;
      case 'shop':
        if (mine) go(mine, { t: 'shop', items: ITEMS.filter(() => r.chance(0.4)) });
        break;
      case 'ferry':
        if (mine) go(mine, { t: 'ferry', yes: r.chance(0.6) });
        break;
      case 'plant':
        if (mine) go(mine, { t: 'plant', yes: r.chance(0.7) });
        break;
      case 'bee':
        if (mine) go(mine, { t: 'bee', pid: r.chance(0.15) ? null : r.pick([...ph.options, ...ph.loot, ...everyone]), what: r.pick(['trophy', 'confetti']) });
        break;
      case 'duel':
        if (mine && ph.spun) go(mine, { t: 'duel', pid: r.pick(ph.options) });
        break;
      case 'event':
        if (ph.stage !== 'announce') go(mine ?? r.pick([...hs, null]), { t: 'ok' }, wait, r.chance(0.5));
        break;
      case 'mgIntro':
        for (const h of hs) {
          const t = slow ? r.int(20000, 60000) : r.int(500, 15000);
          if (r.chance(0.25)) {
            go(h, { t: 'practice', on: true }, t);
            go(h, { t: 'practice', on: false }, t + 4000);
            go(h, { t: 'ready' }, t + 6000);
          } else go(h, { t: 'ready' }, t);
        }
        break;
      case 'mgPlay': {
        const d = MINIGAMES.find((m) => m.id === ph.game)!;
        for (const h of hs) {
          if (d.live) for (let i = 1; i < 8; i++) go(h, { t: 'live', value: i * r.int(3, 9) }, COUNTDOWN_MS + i * 1100);
          if (!r.chance(0.08)) go(h, { t: 'score', value: r.int(0, 40) }, COUNTDOWN_MS + r.int(3000, d.duration + 3000));
        }
        break;
      }
      case 'mgResult':
        for (const h of hs) {
          const t = r.int(800, 9000);
          go(h, { t: 'ok' }, t);
          go(h, { t: 'ok' }, t + r.int(9000, 12000));
        }
        if (r.chance(0.1)) go(boss, { t: 'skip' }, 3000, true);
        break;
    }
    // Unsinn dazwischen: Die Regeln müssen ihn ablehnen
    if (hs.length && r.chance(0.12))
      go(r.pick(hs), r.pick<Act>([{ t: 'roll' }, { t: 'buy', yes: true }, { t: 'branch', to: 3 }, { t: 'ok' }, { t: 'hurry' }, { t: 'skip' }, { t: 'score', value: 5 }, { t: 'ferry', yes: true }, { t: 'duel', pid: 'h1' }, { t: 'pause', on: true }, { t: 'setChar', char: 'bear' }, { t: 'start' }]), r.int(100, 5000));
    if (p.wild && r.chance(0.04)) {
      const t = r.int(300, 6000);
      go(boss, { t: 'pause', on: true }, t, true);
      go(boss, { t: 'pause', on: false }, t + r.int(2000, 40000), true);
    }
    if (p.wild && hs.length > 1 && r.chance(0.05)) {
      const h = r.pick(hs.slice(1));
      const t = r.int(300, 6000);
      go(h, { t: 'leave' }, t);
      go(h, { t: 'join', name: h, char: 'fox' }, t + r.pick([1500, 9000, 30000]));
    }
    if (p.wild && r.chance(0.02))
      plan(r.int(300, 6000), () => {
        act(null, { t: 'reload', seed: r.int(1, 1e6) });
        hs.forEach((h, i) => h !== boss && plan(1000 + i * 700, () => act(h, { t: 'join', name: h, char: 'fox' })));
        // Was gerade geplant war, ist mit der alten Ansicht weg
        last = null;
      });
  };

  hs.forEach((h, i) => (h === boss ? act(h, { t: 'local', name: '  Ronny  am   Handy ', char: 'fox' }) : act(h, { t: 'join', name: h, char: r.chance(0.5) ? CHARS[i] : 'fox' })));
  act(boss, { t: 'settings', patch: p.st }, true);
  hs.forEach((h, i) => act(boss, { t: 'setTeam', pid: h, team: (p.seed + i) % 2 === 0 ? 1 : 0 }, true));
  // Nur Bots: Einer eröffnet und geht gleich wieder
  if (!hs.length) act('h1', { t: 'join', name: '', char: 'chick' });
  act(boss, { t: 'start' }, true);
  if (!hs.length) act('h1', { t: 'leave' });
  let last: unknown = null;
  let games = 0;
  for (let i = 0; i < 400000; i++) {
    if (e.s.phase !== last) {
      last = e.s.phase;
      if (e.s.phase.k === 'over') {
        if (!p.again || games++) break;
        plan(3000, () => act(boss, { t: 'lobby' }, true));
        plan(5000, () => act(boss, { t: 'start' }, true));
      } else react();
    }
    q.sort((a, b) => a.at - b.at || a.seq - b.seq);
    todo.sort((a, b) => a.at - b.at);
    while (q.length && q[0].dead) q.shift();
    if (todo.length && (!q.length || todo[0].at < q[0].at)) {
      const t = todo.shift()!;
      now = t.at;
      t.run();
    } else if (q.length) {
      const t = q.shift()!;
      now = t.at;
      t.fn();
    } else {
      // Eingabe fiel in eine Pause oder Funkstille: noch einmal tippen
      act(boss, { t: 'pause', on: false }, true);
      last = null;
    }
  }
  todo = [];
  if (e.s.phase.k !== 'over') throw new Error(`Partie ${p.seed} hängt in ${e.s.phase.k}`);
  return { seed: p.seed, display: p.display, acts, checks, emits, hash, minutes: Math.round(now / 60000), ranking: (e.s.phase as { ranking: string[] }).ranking, full };
}

export function partien(keep: boolean, more?: number[]) {
  MINIGAMES.forEach(pretend);
  const list: Plan[] = [];
  if (more) {
    const r = makeRng(more[1]);
    for (let i = 0; i < more[0]; i++) {
      const humans = r.int(0, 4);
      const st = { board: r.pick(Object.keys(BOARDS)), rounds: r.int(5, 25), total: r.int(2, 4), mode: r.pick(['ffa', 'ffa', 'teams'] as const), botDiff: r.pick(['easy', 'medium', 'hard'] as const), mgOnly: r.chance(0.1) };
      list.push({ seed: more[1] * 1000 + i, humans, display: r.pick(['tv', 'player']), st, wild: humans > 1 && r.chance(0.7), again: r.chance(0.1) });
    }
    return list.map((p) => play(p, keep));
  }
  let seed = 100;
  for (const board of Object.keys(BOARDS)) {
    list.push({ seed: seed++, humans: 0, display: 'tv', st: { board, rounds: 20, total: 4, botDiff: 'hard' } });
    list.push({ seed: seed++, humans: 0, display: 'tv', st: { board, rounds: 12, total: 4, botDiff: 'easy', mode: 'teams' } });
    list.push({ seed: seed++, humans: 1, display: 'player', st: { board, rounds: 10, total: 4, botDiff: 'medium' } });
    list.push({ seed: seed++, humans: 2, display: 'player', st: { board, rounds: 10, total: 2 }, wild: true });
    list.push({ seed: seed++, humans: 3, display: 'tv', st: { board, rounds: 10, total: 3 }, wild: true });
    list.push({ seed: seed++, humans: 3, display: 'player', st: { board, rounds: 8, total: 4, mode: 'teams' }, wild: true });
    list.push({ seed: seed++, humans: 4, display: 'tv', st: { board, rounds: 12, total: 4 }, wild: true });
  }
  for (const mgCat of ['', 'ffa', 'duel', '2v2', '1v3'] as const) list.push({ seed: seed++, humans: 2, display: 'tv', st: { mgOnly: true, mgCat, rounds: 12, total: 4 }, wild: true });
  list.push({ seed: seed++, humans: 1, display: 'player', st: { mgOnly: true, mgPick: 'cookie', rounds: 6, total: 3 }, again: true });
  list.push({ seed: seed++, humans: 2, display: 'player', st: { mgOnly: true, mgPick: 'tug', rounds: 5, total: 4, mode: 'teams' }, wild: true });
  list.push({ seed: seed++, humans: 3, display: 'player', st: { mgOnly: true, mgPick: 'golf', rounds: 200, total: 9 as never, botDiff: 'x' as never, board: 'gibtsnicht' }, wild: true });
  return list.map((p) => play(p, keep));
}
