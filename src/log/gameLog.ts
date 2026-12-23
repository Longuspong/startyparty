import { ranking } from '../core/engine';
import type { GameState, Phase, Settings } from '../core/types';

/**
 * Spiel-Log: Der Host (bzw. das Solo-Gerät) schreibt mit, was in einer Partie passiert.
 * Daraus lassen sich später Wartezeiten, Minispiel-Statistiken und Auffälligkeiten auswerten.
 * Reine Logik ohne DOM, damit sie testbar bleibt.
 */

export interface LogEntry {
  /** ms seit Beginn der Partie */
  t: number;
  /** Art des Eintrags */
  e: string;
  [k: string]: unknown;
}

export interface GameLogRec {
  v: 1;
  id: string;
  /** Spielversion (Commit bzw. Build-Zeit) */
  build: string;
  /** Startzeit (ms seit 1970) */
  start: number;
  code: string;
  role: 'solo' | 'host';
  display: 'tv' | 'player';
  /** Gerät, das mitschreibt */
  device: string;
  settings: Settings;
  players: { id: string; name: string; char: string; bot: boolean; diff: string; team: number }[];
  events: LogEntry[];
  /** Ende der Partie (ms seit 1970), fehlt bei abgebrochenen Partien */
  end?: number;
}

/** Was ein Mitspieler-Gerät an den Host melden darf */
export type RemoteLog =
  | { e: 'note'; tags: string[]; text: string }
  | { e: 'perf'; game: string; frames: number; ms: number; worst: number; hitches: number; device: string; net?: { via: string; rtt: number; gap: number } }
  | { e: 'err'; msg: string };

const MAX_EVENTS = 6000;

/** Prüft, ob eine Meldung von einem Mitspieler-Gerät plausibel ist, und säubert sie */
export function cleanRemote(d: unknown): RemoteLog | null {
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1e7, Math.round(v))) : 0);
  if (o.e === 'note') {
    const tags = Array.isArray(o.tags) ? o.tags.filter((x): x is string => typeof x === 'string').slice(0, 8).map((x) => x.slice(0, 24)) : [];
    const text = str(o.text, 300);
    return tags.length || text ? { e: 'note', tags, text } : null;
  }
  if (o.e === 'perf') {
    const n = o.net as Record<string, unknown> | undefined;
    const net = n && typeof n === 'object' ? { net: { via: str(n.via, 12), rtt: num(n.rtt), gap: num(n.gap) } } : {};
    return { e: 'perf', game: str(o.game, 24), frames: num(o.frames), ms: num(o.ms), worst: num(o.worst), hitches: num(o.hitches), device: str(o.device, 200), ...net };
  }
  if (o.e === 'err') return { e: 'err', msg: str(o.msg, 300) };
  return null;
}

/** Schlüssel einer Phase: neue Einträge nur, wenn sich daran etwas ändert */
function phaseKey(ph: Phase) {
  switch (ph.k) {
    case 'turn':
    case 'branch':
    case 'trophy':
    case 'shop':
    case 'bee':
    case 'duel':
      return `${ph.k}:${ph.pid}`;
    case 'plant':
      return `plant:${ph.pid}:${ph.left}`;
    case 'ferry':
      return `ferry:${ph.pid}:${ph.ride ? 1 : 0}`;
    case 'roll':
      return `roll:${ph.pid}:${ph.value === null ? 0 : 1}`;
    case 'move':
      return `move:${ph.pid}`;
    case 'event':
      return `event:${ph.pid}:${ph.stage ?? ''}:${ph.text}`;
    case 'order':
      return `order:${ph.ranking ? 1 : 0}:${ph.tie ? 1 : 0}`;
    case 'mgIntro':
    case 'mgPlay':
      return `${ph.k}:${ph.game}`;
    case 'mgResult':
      return `mgResult:${ph.game}:${ph.step ?? ''}`;
    default:
      return ph.k;
  }
}

export class GameLogger {
  rec: GameLogRec;
  private lastKey = '';
  private conn: Record<string, boolean> = {};
  private trophies: Record<string, number> = {};
  private practiced = new Set<string>();
  private mgStart = 0;
  /** Letztes Minispiel, damit Notizen danach noch zugeordnet werden können */
  lastGame = '';
  /** Wird nach jeder Änderung aufgerufen (zum Speichern) */
  onDirty: () => void = () => {};

  constructor(
    s: GameState,
    meta: { role: 'solo' | 'host'; device: string; build: string },
    private now: () => number = () => Date.now(),
    resume?: GameLogRec,
  ) {
    this.rec = resume ?? {
      v: 1,
      id: `${s.code}-${now().toString(36)}`,
      build: meta.build,
      start: now(),
      code: s.code,
      role: meta.role,
      display: s.display,
      device: meta.device,
      settings: { ...s.settings },
      players: [],
      events: [],
    };
    for (const p of Object.values(s.players)) {
      this.conn[p.id] = p.connected;
      this.trophies[p.id] = p.trophies;
    }
    if (resume) {
      this.add('reload', {});
      // Damit der aktuelle Stand nicht doppelt erscheint, Phase merken
      this.lastKey = phaseKey(s.phase);
    }
    this.syncPlayers(s);
  }

  get ended() {
    return this.rec.end !== undefined;
  }

  add(e: string, data: Record<string, unknown>) {
    if (this.rec.events.length >= MAX_EVENTS) return;
    this.rec.events.push({ t: this.now() - this.rec.start, e, ...data });
    this.onDirty();
  }

  /** Meldung eines Mitspieler-Geräts (oder des eigenen) eintragen */
  remote(pid: string | null, d: RemoteLog, s: GameState | null) {
    const ctx = s ? this.ctx(s) : {};
    if (d.e === 'note') this.add('note', { pid, ...ctx, tags: d.tags, text: d.text });
    else if (d.e === 'perf') {
      const { e: _e, ...perf } = d;
      this.add('perf', { pid, ...perf });
    }
    else this.add('err', { pid, msg: d.msg, ...ctx });
  }

  private ctx(s: GameState) {
    const ph = s.phase;
    const game = 'game' in ph ? ph.game : this.lastGame;
    return { round: s.round, k: ph.k, game };
  }

  private syncPlayers(s: GameState) {
    const known = new Set(this.rec.players.map((p) => p.id));
    for (const p of Object.values(s.players))
      if (!known.has(p.id)) this.rec.players.push({ id: p.id, name: p.name, char: p.char, bot: p.bot, diff: p.diff, team: p.team });
  }

  /** Nach jeder Zustandsänderung aufrufen */
  observe(s: GameState) {
    if (this.ended) return;
    this.syncPlayers(s);
    // Verbindungen
    for (const p of Object.values(s.players)) {
      if (p.bot) continue;
      if (this.conn[p.id] !== undefined && this.conn[p.id] !== p.connected) this.add(p.connected ? 'back' : 'gone', { pid: p.id });
      this.conn[p.id] = p.connected;
    }
    const ph = s.phase;
    if (ph.k === 'mgIntro' && ph.practicing) for (const id of ph.practicing) this.practiced.add(id);
    // Pokalkäufe (der Bonus-Pokal steht im Finale-Eintrag)
    if (ph.k !== 'final' && ph.k !== 'over')
      for (const p of Object.values(s.players)) {
        if (this.trophies[p.id] !== undefined && p.trophies > this.trophies[p.id]) this.add('buy', { pid: p.id, round: s.round });
        this.trophies[p.id] = p.trophies;
      }
    const key = phaseKey(ph);
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.phase(s, ph);
  }

  private phase(s: GameState, ph: Phase) {
    switch (ph.k) {
      case 'order':
        this.add('order', ph.ranking ? { ranking: ph.ranking } : { tie: !!ph.tie });
        break;
      case 'roundIntro':
        this.add('round', { round: s.round });
        break;
      case 'turn':
        this.add('turn', { pid: ph.pid, round: s.round });
        break;
      case 'roll':
        this.add('roll', ph.value === null ? { pid: ph.pid } : { pid: ph.pid, value: ph.value });
        break;
      case 'move':
        this.add('move', { pid: ph.pid });
        break;
      case 'branch':
        this.add('branch', { pid: ph.pid });
        break;
      case 'trophy':
        this.add('trophy', { pid: ph.pid, canBuy: ph.canBuy });
        break;
      case 'event':
        this.add('event', { pid: ph.pid, stage: ph.stage, kind: ph.kind, text: ph.text, quick: ph.quick });
        break;
      case 'shop':
        this.add('shop', { pid: ph.pid });
        break;
      case 'ferry':
        this.add('ferry', { pid: ph.pid, from: ph.from, to: ph.to, ride: !!ph.ride });
        break;
      case 'bee':
        this.add('bee', { pid: ph.pid, options: ph.options });
        break;
      case 'plant':
        this.add('plant', { pid: ph.pid, at: s.players[ph.pid]?.pos, cherries: { ...(s.cherries ?? {}) } });
        break;
      case 'duel':
        this.add('duel', { pid: ph.pid, stake: ph.trophy ? 'trophy' : ph.stake });
        break;
      case 'mgIntro':
        this.practiced.clear();
        this.add('mgIntro', { game: ph.game, teams: ph.teams, mode: ph.mode, duel: ph.duel });
        break;
      case 'mgPlay':
        this.lastGame = ph.game;
        this.mgStart = this.now();
        this.add('mgPlay', { game: ph.game, seed: ph.seed, practiced: [...this.practiced] });
        break;
      case 'mgResult':
        if (ph.step === 'stand') {
          this.add('mgStand', { game: ph.game });
          break;
        }
        {
          const humans = ph.teams.flat().filter((id) => s.players[id] && !s.players[id].bot);
          this.add('mgResult', {
            game: ph.game,
            ms: this.mgStart ? this.now() - this.mgStart : null,
            scores: ph.scores,
            winners: ph.winners,
            rewards: ph.rewards,
            // Menschen ohne Ergebnis (nichts gemacht, Verbindung weg, …)
            missing: humans.filter((id) => !(id in ph.scores)),
            duel: ph.duel,
            trophyMove: ph.trophyMove,
          });
        }
        break;
      case 'final': {
        // Der Bonus-Pokal ist schon verteilt: Stand davor zurückrechnen
        const bonus: Record<string, number> = {};
        for (const a of ph.awards) for (const id of a.pids) bonus[id] = (bonus[id] ?? 0) + 1;
        const pre: GameState = {
          ...s,
          players: Object.fromEntries(Object.entries(s.players).map(([id, p]) => [id, { ...p, trophies: p.trophies - (bonus[id] ?? 0) }])),
        };
        const before = ranking(pre);
        const after = ranking(s);
        this.add('final', { awards: ph.awards.map((a) => ({ title: a.title, pids: a.pids })), before, after, bonusChangedWinner: before[0] !== after[0] });
        break;
      }
      case 'over':
        this.add('over', {
          ranking: ph.ranking,
          players: Object.values(s.players).map((p) => ({ id: p.id, trophies: p.trophies, confetti: p.confetti, ...p.stats })),
        });
        this.rec.end = this.now();
        this.onDirty();
        break;
      case 'lobby':
        this.add('lobby', {});
        break;
    }
  }
}
