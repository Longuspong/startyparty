import { BOARD } from './board';
import { botBranch, botBuy, botItem } from './bots';
import { CHARS } from './chars';
import { makeRng, randomSeed, type Rng } from './rng';
import {
  MAX_ITEMS,
  START_CONFETTI,
  TROPHY_PRICE,
  type Action,
  type CharId,
  type FxKind,
  type GameState,
  type ItemId,
  type Phase,
  type Player,
  type Settings,
} from './types';
import { COUNTDOWN_MS, MG_BY_ID, catOfTeams, chooseMinigame, evaluate } from '../minigames/defs';

export interface Scheduler {
  set(ms: number, fn: () => void): unknown;
  clear(h: unknown): void;
}

export const realScheduler: Scheduler = {
  set: (ms, fn) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export const T = {
  roundIntro: 3200,
  rollSpin: 1500,
  rollShow: 1300,
  step: 650,
  landPause: 700,
  eventShort: 2200,
  eventAnnounce: 2600,
  eventLong: 3400,
  trophyInfo: 2600,
  botThink: 1500,
  afkTurn: 35000,
  afkChoice: 20000,
  mgIntroMax: 35000,
  mgGrace: 9000,
  mgResult: 7500,
  final: 8000,
  liveTick: 200,
};

const ITEM_IDS: ItemId[] = ['double', 'mini', 'magnet'];

export interface EngineOpts {
  code: string;
  display: 'tv' | 'player';
  seed?: number;
  scheduler?: Scheduler;
  /** Faktor für alle Wartezeiten (Tests: 0) */
  timeScale?: number;
}

export class Engine {
  s: GameState;
  private rng: Rng;
  private sched: Scheduler;
  private scale: number;
  private epoch = 0;
  private timers = new Set<unknown>();
  private listeners = new Set<(s: GameState) => void>();
  private botScores: Record<string, number> = {};
  private liveElapsed = 0;

  constructor(o: EngineOpts, restore?: GameState) {
    this.rng = makeRng(o.seed ?? randomSeed());
    this.sched = o.scheduler ?? realScheduler;
    this.scale = o.timeScale ?? 1;
    this.s = restore ?? {
      code: o.code,
      display: o.display,
      hostPid: null,
      settings: { mode: 'ffa', rounds: 10, total: 4, botDiff: 'medium' },
      round: 0,
      order: [],
      turnIdx: 0,
      players: {},
      trophyAt: 0,
      phase: { k: 'lobby' },
      fx: [],
      lastGames: [],
      rev: 0,
    };
    if (restore) this.resume();
  }

  // ---------- Infrastruktur ----------

  onChange(cb: (s: GameState) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit() {
    this.s.rev++;
    for (const l of this.listeners) l(this.s);
  }

  private after(ms: number, fn: () => void) {
    const ep = this.epoch;
    const h = this.sched.set(ms * this.scale, () => {
      this.timers.delete(h);
      if (ep === this.epoch) fn();
    });
    this.timers.add(h);
  }

  private setPhase(p: Phase) {
    this.epoch++;
    for (const h of this.timers) this.sched.clear(h);
    this.timers.clear();
    this.s.phase = p;
    this.emit();
    this.drive();
  }

  destroy() {
    this.epoch++;
    for (const h of this.timers) this.sched.clear(h);
    this.timers.clear();
    this.listeners.clear();
  }

  private fx(kind: FxKind, pid: string | null, amount: number, text: string) {
    const id = (this.s.fx.at(-1)?.id ?? 0) + 1;
    this.s.fx.push({ id, kind, pid, amount, text });
    if (this.s.fx.length > 12) this.s.fx.shift();
  }

  private botLike(pid: string) {
    const p = this.s.players[pid];
    return !p || p.bot || !p.connected;
  }

  private gain(p: Player, n: number) {
    if (n > 0) {
      p.confetti += n;
      p.stats.confettiEarned += n;
    } else if (n < 0) {
      n = -Math.min(p.confetti, -n);
      p.confetti += n;
    }
    if (n !== 0) this.fx('confetti', p.id, n, `${n > 0 ? '+' : ''}${n}`);
    return n;
  }

  get humans() {
    return Object.values(this.s.players).filter((p) => !p.bot);
  }

  // ---------- Eingaben ----------

  dispatch(from: string | null, a: Action, isHost = false) {
    const s = this.s;
    const ph = s.phase;
    const me = from ? s.players[from] : undefined;
    switch (a.t) {
      case 'join': {
        if (!from) return;
        if (me) {
          me.connected = true;
          if (ph.k === 'lobby') {
            me.name = cleanName(a.name);
            if (!this.charTaken(a.char, from)) me.char = a.char;
          }
          this.emit();
          return;
        }
        if (ph.k !== 'lobby' || this.humans.length >= 4) return;
        const humans = this.humans;
        const team: 0 | 1 = humans.filter((h) => h.team === 0).length < 2 ? 0 : 1;
        s.players[from] = newPlayer(from, cleanName(a.name), this.charTaken(a.char) ? this.freeChar() : a.char, false, team);
        s.settings.total = Math.max(s.settings.total, this.humans.length);
        this.emit();
        return;
      }
      case 'leave':
        if (from && me && ph.k === 'lobby') {
          delete s.players[from];
          this.emit();
        } else if (from) this.setConnected(from, false);
        return;
      case 'setChar':
        if (me && ph.k === 'lobby' && !this.charTaken(a.char, from!)) {
          me.char = a.char;
          this.emit();
        }
        return;
      case 'settings': {
        if (!isHost || ph.k !== 'lobby') return;
        const st: Settings = { ...s.settings, ...a.patch };
        st.rounds = clampInt(st.rounds, 3, 20);
        st.total = clampInt(st.total, Math.max(2, this.humans.length), 4);
        if (st.mode === 'teams') st.total = 4;
        if (!['easy', 'medium', 'hard'].includes(st.botDiff)) st.botDiff = 'medium';
        s.settings = st;
        this.emit();
        return;
      }
      case 'setTeam':
        if (isHost && ph.k === 'lobby' && s.players[a.pid]) {
          s.players[a.pid].team = a.team === 1 ? 1 : 0;
          this.emit();
        }
        return;
      case 'start':
        if (isHost && ph.k === 'lobby' && this.humans.length >= 1) this.startGame();
        return;
      case 'roll':
        if (ph.k === 'turn' && ph.pid === from) this.doRoll();
        return;
      case 'item':
        if (ph.k === 'turn' && ph.pid === from) this.useItem(a.item);
        return;
      case 'branch':
        if (ph.k === 'branch' && ph.pid === from && ph.options.includes(a.to)) this.advance(ph.pid, a.to, ph.left);
        return;
      case 'buy':
        if (ph.k === 'trophy' && ph.pid === from) this.resolveTrophy(a.yes);
        return;
      case 'ready':
        if (ph.k === 'mgIntro' && from && !ph.ready.includes(from)) {
          ph.ready.push(from);
          this.emit();
          this.checkReady();
        } else if (ph.k === 'mgIntro' && isHost && !from) this.startMg();
        return;
      case 'score':
        if (ph.k === 'mgPlay' && from && ph.teams.flat().includes(from) && !(from in ph.scores)) {
          const v = Number(a.value);
          ph.scores[from] = Number.isFinite(v) ? Math.max(0, Math.min(1e6, v)) : MG_BY_ID[ph.game].worst;
          this.emit();
          this.checkMgDone();
        }
        return;
      case 'live':
        if (ph.k === 'mgPlay' && from && ph.teams.flat().includes(from)) {
          const v = Number(a.value);
          if (Number.isFinite(v)) ph.live[from] = Math.max(0, Math.min(1000, v));
        }
        return;
      case 'skip':
        if (!isHost) return;
        if (ph.k === 'mgResult') this.nextRound();
        else if (ph.k === 'mgIntro') this.startMg();
        else if (ph.k === 'final') this.finishGame();
        return;
      case 'lobby':
        if (isHost && (ph.k === 'over' || ph.k === 'final')) this.backToLobby();
        return;
    }
  }

  setConnected(pid: string, c: boolean) {
    const p = this.s.players[pid];
    if (!p || p.bot || p.connected === c) return;
    p.connected = c;
    this.emit();
    if (c) return;
    const ph = this.s.phase;
    // Ein Bot übernimmt, bis der Spieler zurück ist
    if ((ph.k === 'turn' || ph.k === 'branch' || ph.k === 'trophy') && ph.pid === pid) this.drive();
    if (ph.k === 'mgIntro') this.checkReady();
    if (ph.k === 'mgPlay') {
      const def = MG_BY_ID[ph.game];
      if (!def.live && !(pid in this.botScores)) this.botScores[pid] = def.bot('medium', this.rng);
      this.checkMgDone();
    }
  }

  // ---------- Lobby ----------

  addLocalPlayer(pid: string, name: string, char: CharId) {
    this.s.hostPid = pid;
    this.dispatch(pid, { t: 'join', name, char });
  }

  private charTaken(c: CharId, except?: string) {
    return Object.values(this.s.players).some((p) => p.char === c && p.id !== except);
  }

  private freeChar(): CharId {
    return CHARS.find((c) => !this.charTaken(c.id))?.id ?? 'fox';
  }

  private startGame() {
    const s = this.s;
    for (const p of Object.values(s.players)) if (p.bot) delete s.players[p.id];
    const total = Math.max(s.settings.total, this.humans.length);
    if (s.settings.mode === 'teams') {
      // Teams ausgleichen: höchstens 2 pro Team
      for (const p of this.humans) {
        const same = this.humans.filter((h) => h.team === p.team);
        if (same.length > 2) p.team = p.team === 0 ? 1 : 0;
      }
    }
    let n = 0;
    while (Object.keys(s.players).length < total) {
      const ch = this.freeChar();
      const id = `bot${++n}`;
      const count0 = Object.values(s.players).filter((p) => p.team === 0).length;
      const count1 = Object.values(s.players).filter((p) => p.team === 1).length;
      const team: 0 | 1 = count0 <= count1 ? 0 : 1;
      const name = CHARS.find((c) => c.id === ch)!.name;
      const b = newPlayer(id, name, ch, true, team);
      b.diff = s.settings.botDiff;
      s.players[id] = b;
    }
    for (const p of Object.values(s.players)) {
      Object.assign(p, {
        pos: BOARD.start,
        confetti: START_CONFETTI,
        trophies: 0,
        items: [],
        color: null,
        stats: { mgWins: 0, confettiEarned: 0, events: 0 },
      });
    }
    s.order = this.rng.shuffle(Object.keys(s.players));
    s.round = 1;
    s.turnIdx = 0;
    s.fx = [];
    s.lastGames = [];
    s.trophyAt = this.rng.pick(BOARD.spaces.filter((sp) => sp.trophy && sp.id > 3 && sp.id < 13)).id;
    this.setPhase({ k: 'roundIntro' });
  }

  private backToLobby() {
    const s = this.s;
    for (const p of Object.values(s.players)) if (p.bot) delete s.players[p.id];
    s.order = [];
    s.round = 0;
    this.setPhase({ k: 'lobby' });
  }

  // ---------- Ablauf ----------

  /** Startet Timer / Bot-Entscheidungen für die aktuelle Phase. */
  private drive() {
    const ph = this.s.phase;
    switch (ph.k) {
      case 'roundIntro':
        this.after(T.roundIntro, () => {
          this.s.turnIdx = 0;
          this.startTurn();
        });
        break;
      case 'turn':
        if (this.botLike(ph.pid)) {
          this.after(T.botThink, () => {
            const it = botItem(this.s, ph.pid, this.rng);
            if (it && !ph.usedItem) {
              this.useItem(it);
              this.after(T.botThink, () => this.doRoll());
            } else this.doRoll();
          });
        } else this.after(T.afkTurn, () => this.doRoll());
        break;
      case 'move':
        if (ph.left <= 0) this.after(T.landPause, () => this.land(ph.pid));
        else this.after(T.step, () => this.step());
        break;
      case 'branch':
        if (this.botLike(ph.pid))
          this.after(T.botThink, () => this.advance(ph.pid, botBranch(this.s, ph.pid, ph.options, this.rng), ph.left));
        else this.after(T.afkChoice, () => this.advance(ph.pid, ph.options[0], ph.left));
        break;
      case 'trophy':
        if (!ph.canBuy) this.after(T.trophyInfo, () => this.resolveTrophy(false));
        else if (this.botLike(ph.pid)) this.after(T.botThink, () => this.resolveTrophy(botBuy(this.s, ph.pid, this.rng)));
        else this.after(T.afkChoice, () => this.resolveTrophy(true));
        break;
      case 'event':
        // Ankündigung: der Effekt folgt in land(); erst das Ergebnis beendet den Zug
        if (ph.stage !== 'announce') this.after(ph.tone === 'green' ? T.eventLong : T.eventShort, () => this.endTurn());
        break;
      case 'mgIntro':
        this.after(T.mgIntroMax, () => this.startMg());
        this.checkReady();
        break;
      case 'mgPlay':
        this.prepareMg();
        break;
      case 'mgResult':
        this.after(T.mgResult, () => this.nextRound());
        break;
      case 'final':
        this.after(T.final, () => this.finishGame());
        break;
    }
  }

  private resume() {
    // Nach einem Neuladen des Hosts: in einen sicheren Zustand zurückspringen
    const ph = this.s.phase;
    for (const p of Object.values(this.s.players)) if (!p.bot && p.id !== this.s.hostPid) p.connected = false;
    if (ph.k === 'turn' || ph.k === 'roll' || ph.k === 'move' || ph.k === 'branch' || ph.k === 'trophy' || ph.k === 'event') {
      const pid = this.s.order[this.s.turnIdx];
      if (ph.k === 'event') this.setPhase({ ...ph, stage: 'result' });
      else this.setPhase({ k: 'turn', pid, usedItem: false, dice: 1, max: 6 });
    } else if (ph.k === 'mgPlay') {
      this.setPhase({ k: 'mgIntro', game: ph.game, teams: ph.teams, ready: [] });
    } else if (ph.k !== 'lobby' && ph.k !== 'over') {
      this.setPhase(ph);
    }
  }

  private startTurn() {
    const pid = this.s.order[this.s.turnIdx];
    this.setPhase({ k: 'turn', pid, usedItem: false, dice: 1, max: 6 });
  }

  private useItem(item: ItemId) {
    const ph = this.s.phase;
    if (ph.k !== 'turn' || ph.usedItem) return;
    const p = this.s.players[ph.pid];
    const idx = p.items.indexOf(item);
    if (idx < 0) return;
    p.items.splice(idx, 1);
    ph.usedItem = true;
    if (item === 'double') ph.dice = 2;
    if (item === 'mini') ph.max = 3;
    if (item === 'magnet') {
      const victim = Object.values(this.s.players)
        .filter((o) => o.id !== p.id && (this.s.settings.mode === 'ffa' || o.team !== p.team))
        .sort((a, b) => b.confetti - a.confetti)[0];
      if (victim) {
        const got = -this.gain(victim, -5);
        this.gain(p, got);
        this.fx('info', p.id, 0, `Magnet: ${got} von ${victim.name}`);
      }
    } else this.fx('item', p.id, 0, item === 'double' ? 'Doppelwürfel!' : 'Mini-Würfel!');
    this.emit();
  }

  private doRoll() {
    const ph = this.s.phase;
    if (ph.k !== 'turn') return;
    const { pid, dice, max } = ph;
    this.setPhase({ k: 'roll', pid, value: null, dice, max });
    this.after(T.rollSpin, () => {
      let v = 0;
      for (let i = 0; i < dice; i++) v += this.rng.int(1, max);
      (this.s.phase as Extract<Phase, { k: 'roll' }>).value = v;
      this.emit();
      this.after(T.rollShow, () => this.setPhase({ k: 'move', pid, left: v }));
    });
  }

  private step() {
    const ph = this.s.phase;
    if (ph.k !== 'move' || ph.left <= 0) return;
    const p = this.s.players[ph.pid];
    const sp = BOARD.spaces[p.pos];
    if (sp.next.length > 1) this.setPhase({ k: 'branch', pid: ph.pid, left: ph.left, options: sp.next });
    else this.advance(ph.pid, sp.next[0], ph.left);
  }

  private advance(pid: string, to: number, left: number) {
    const p = this.s.players[pid];
    p.pos = to;
    left -= 1;
    if (to === this.s.trophyAt) this.setPhase({ k: 'trophy', pid, left, canBuy: p.confetti >= TROPHY_PRICE });
    else this.setPhase({ k: 'move', pid, left: Math.max(0, left) });
  }

  private moveTrophy() {
    const spots = BOARD.spaces.filter((sp) => sp.trophy && sp.id !== this.s.trophyAt);
    this.s.trophyAt = this.rng.pick(spots).id;
  }

  private resolveTrophy(yes: boolean) {
    const ph = this.s.phase;
    if (ph.k !== 'trophy') return;
    const p = this.s.players[ph.pid];
    let bought = false;
    if (yes && p.confetti >= TROPHY_PRICE) {
      p.confetti -= TROPHY_PRICE;
      p.trophies++;
      bought = true;
      this.fx('trophy', p.id, 1, 'Pokal!');
      this.moveTrophy();
    }
    if (ph.left <= 0) {
      p.color = 'green';
      this.setPhase({
        k: 'event',
        pid: p.id,
        text: bought ? `${p.name} schnappt sich den Pokal!` : 'Gelandet am Pokal.',
        tone: 'green',
      });
    } else this.setPhase({ k: 'move', pid: p.id, left: ph.left });
  }

  private get finale() {
    return this.s.round > this.s.settings.rounds - 3;
  }

  private land(pid: string) {
    const p = this.s.players[pid];
    const sp = BOARD.spaces[p.pos];
    const mult = this.finale ? 2 : 1;
    let text = '';
    let tone: 'blue' | 'red' | 'green' = 'green';
    switch (sp.type) {
      case 'start':
      case 'plus':
        this.gain(p, 3 * mult);
        text = `+${3 * mult} Konfetti`;
        tone = 'blue';
        break;
      case 'minus': {
        const lost = -this.gain(p, -3 * mult);
        text = `−${lost} Konfetti`;
        tone = 'red';
        break;
      }
      case 'item':
        if (p.items.length < MAX_ITEMS) {
          const it = this.rng.pick(ITEM_IDS);
          p.items.push(it);
          this.fx('item', p.id, 0, itemName(it));
          text = `Item gefunden: ${itemName(it)}`;
        } else {
          this.gain(p, 3);
          text = 'Tasche voll: +3 Konfetti';
        }
        break;
      case 'event': {
        p.stats.events++;
        p.color = 'green';
        const ev = this.randomEvent(p);
        this.setPhase({ k: 'event', pid, title: ev.title, text: ev.announce, tone: 'green', stage: 'announce' });
        this.after(T.eventAnnounce, () => {
          const result = ev.apply();
          this.setPhase({ k: 'event', pid, title: ev.title, text: result, tone: 'green', stage: 'result' });
        });
        return;
      }
    }
    p.color = tone;
    this.setPhase({ k: 'event', pid, text, tone });
  }

  /** Ereignis auswählen; der Effekt passiert erst in apply() (nach der Ankündigung). */
  private randomEvent(p: Player): { title: string; announce: string; apply: () => string } {
    const others = Object.values(this.s.players).filter((o) => o.id !== p.id);
    const roll = this.rng.int(0, 4);
    if (roll === 0)
      return {
        title: 'Konfetti-Regen!',
        announce: `Über ${p.name} ziehen bunte Wolken auf…`,
        apply: () => {
          this.gain(p, 6);
          return `+6 Konfetti für ${p.name}!`;
        },
      };
    if (roll === 1) {
      const o = this.rng.pick(others);
      return {
        title: 'Wirbelwind!',
        announce: `Ein Wirbelwind erfasst ${p.name}…`,
        apply: () => {
          [p.pos, o.pos] = [o.pos, p.pos];
          this.fx('info', p.id, 0, 'Platztausch!');
          return `${p.name} tauscht den Platz mit ${o.name}.`;
        },
      };
    }
    if (roll === 2)
      return {
        title: 'Pokal-Wanderung!',
        announce: 'Der Pokal wird unruhig…',
        apply: () => {
          this.moveTrophy();
          this.fx('info', null, 0, 'Der Pokal zieht um');
          return 'Der Pokal fliegt an einen neuen Ort.';
        },
      };
    if (roll === 3) {
      const poorest = [...others].sort((a, b) => a.confetti - b.confetti)[0];
      return {
        title: 'Spendierlaune!',
        announce: `${p.name} fühlt sich heute großzügig…`,
        apply: () => {
          const n = -this.gain(p, -4);
          this.gain(poorest, n);
          return `${p.name} schenkt ${poorest.name} ${n} Konfetti.`;
        },
      };
    }
    return {
      title: 'Konfetti-Kanone!',
      announce: `Eine Kanone zielt auf ${p.name}… 3… 2… 1…`,
      apply: () => {
        const spots = BOARD.spaces.filter((sp) => sp.id !== p.pos);
        p.pos = this.rng.pick(spots).id;
        this.fx('info', p.id, 0, 'BUMM!');
        return `BUMM! ${p.name} fliegt quer über die Insel.`;
      },
    };
  }

  private endTurn() {
    this.s.turnIdx++;
    if (this.s.turnIdx < this.s.order.length) this.startTurn();
    else this.startMgIntro();
  }

  // ---------- Minispiele ----------

  private startMgIntro() {
    const s = this.s;
    const ids = s.order;
    let teams: string[][];
    let cat: 'ffa' | '2v2' | '1v3' | 'any';
    if (s.settings.mode === 'teams') {
      teams = [ids.filter((i) => s.players[i].team === 0), ids.filter((i) => s.players[i].team === 1)];
      cat = 'any';
    } else {
      const blue: string[] = [];
      const red: string[] = [];
      for (const id of ids) {
        const c = s.players[id].color;
        if (c === 'blue') blue.push(id);
        else if (c === 'red') red.push(id);
        else (this.rng.chance(0.5) ? blue : red).push(id);
      }
      if (ids.length === 2 || !blue.length || !red.length) teams = ids.map((i) => [i]);
      else teams = blue.length <= red.length ? [blue, red] : [red, blue];
      cat = catOfTeams(teams, ids.length);
    }
    const def = chooseMinigame(cat, teams, s.lastGames, this.rng);
    // Teams mit nur einem Mitglied, aber "jeder gegen jeden"-Spiel: alle einzeln
    s.lastGames = [def.id, ...s.lastGames].slice(0, 3);
    const ready = ids.filter((i) => this.botLike(i));
    this.setPhase({ k: 'mgIntro', game: def.id, teams, ready });
  }

  private checkReady() {
    const ph = this.s.phase;
    if (ph.k !== 'mgIntro') return;
    const all = this.s.order.every((i) => ph.ready.includes(i) || this.botLike(i));
    if (all) this.after(600, () => this.startMg());
  }

  private startMg() {
    const ph = this.s.phase;
    if (ph.k !== 'mgIntro') return;
    this.setPhase({
      k: 'mgPlay',
      game: ph.game,
      teams: ph.teams,
      seed: this.rng.int(1, 2 ** 31),
      scores: {},
      live: {},
    });
  }

  private prepareMg() {
    const ph = this.s.phase;
    if (ph.k !== 'mgPlay') return;
    const def = MG_BY_ID[ph.game];
    this.botScores = {};
    this.liveElapsed = 0;
    for (const id of this.s.order) {
      const p = this.s.players[id];
      if (this.botLike(id) && !def.live) this.botScores[id] = def.bot(p.bot ? p.diff : 'medium', this.rng);
    }
    const total = COUNTDOWN_MS + def.duration;
    if (def.live) {
      const tick = () => {
        this.liveElapsed += T.liveTick;
        if (this.liveElapsed > COUNTDOWN_MS) {
          for (const id of this.s.order) {
            if (!this.botLike(id)) continue;
            const p = this.s.players[id];
            ph.live[id] = (ph.live[id] ?? 0) + def.botTick!(p.bot ? p.diff : 'medium', this.rng, T.liveTick);
          }
        }
        this.emit();
        if (this.liveElapsed < total) this.after(T.liveTick, tick);
      };
      this.after(T.liveTick, tick);
    }
    const noHumans = this.s.order.every((i) => this.botLike(i));
    this.after(noHumans ? total : total + T.mgGrace, () => this.finishMg());
  }

  private checkMgDone() {
    const ph = this.s.phase;
    if (ph.k !== 'mgPlay') return;
    if (this.s.order.every((i) => this.botLike(i) || i in ph.scores)) this.after(400, () => this.finishMg());
  }

  private finishMg() {
    const ph = this.s.phase;
    if (ph.k !== 'mgPlay') return;
    const def = MG_BY_ID[ph.game];
    const scores = { ...ph.scores };
    const total = COUNTDOWN_MS + def.duration;
    for (const id of this.s.order) {
      if (id in scores) continue;
      if (!this.botLike(id)) continue; // fehlt -> schlechteste Wertung
      if (def.live) {
        const p = this.s.players[id];
        const rest = Math.max(0, total - Math.max(COUNTDOWN_MS, this.liveElapsed));
        let v = ph.live[id] ?? 0;
        if (rest > 0) v += def.botTick!(p.bot ? p.diff : 'medium', this.rng, rest);
        scores[id] = Math.round(v);
      } else scores[id] = this.botScores[id] ?? def.worst;
    }
    const out = evaluate(def, ph.teams, scores);
    for (const [pid, n] of Object.entries(out.rewards)) if (n) this.gain(this.s.players[pid], n);
    for (const pid of out.winners) this.s.players[pid].stats.mgWins++;
    this.setPhase({
      k: 'mgResult',
      game: ph.game,
      teams: ph.teams,
      scores,
      winners: out.winners,
      rewards: out.rewards,
    });
  }

  private nextRound() {
    this.s.round++;
    if (this.s.round > this.s.settings.rounds) this.startFinal();
    else this.setPhase({ k: 'roundIntro' });
  }

  // ---------- Finale ----------

  private startFinal() {
    const ps = Object.values(this.s.players);
    const award = (title: string, text: string, key: (p: Player) => number) => {
      const best = Math.max(...ps.map(key));
      const pids = best > 0 ? ps.filter((p) => key(p) === best).map((p) => p.id) : [];
      for (const id of pids) {
        this.s.players[id].trophies++;
        this.fx('trophy', id, 1, 'Bonus-Pokal!');
      }
      return { title, text, pids };
    };
    const awards = [
      award('Minispiel-Ass', 'Die meisten Minispiel-Siege', (p) => p.stats.mgWins),
      award('Konfetti-Magnet', 'Das meiste Konfetti gesammelt', (p) => p.stats.confettiEarned),
    ];
    this.setPhase({ k: 'final', awards });
  }

  private finishGame() {
    this.setPhase({ k: 'over', ranking: ranking(this.s) });
  }
}

export function ranking(s: GameState): string[] {
  const ps = Object.values(s.players);
  const key = (p: Player) => p.trophies * 10000 + p.confetti;
  if (s.settings.mode === 'teams') {
    const team = [0, 1].map((t) => ps.filter((p) => p.team === t).reduce((a, p) => a + key(p), 0));
    return ps.sort((a, b) => team[b.team] - team[a.team] || key(b) - key(a)).map((p) => p.id);
  }
  return ps.sort((a, b) => key(b) - key(a)).map((p) => p.id);
}

function newPlayer(id: string, name: string, char: CharId, bot: boolean, team: 0 | 1): Player {
  return {
    id,
    name,
    char,
    bot,
    diff: 'medium',
    connected: true,
    team,
    pos: BOARD.start,
    confetti: START_CONFETTI,
    trophies: 0,
    items: [],
    color: null,
    stats: { mgWins: 0, confettiEarned: 0, events: 0 },
  };
}

function cleanName(n: string) {
  const t = String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return t || 'Spieler';
}

function clampInt(v: number, lo: number, hi: number) {
  v = Math.round(Number(v));
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
}

function itemName(i: ItemId) {
  return i === 'double' ? 'Doppelwürfel' : i === 'mini' ? 'Mini-Würfel' : 'Konfetti-Magnet';
}

export { TROPHY_PRICE };
