import { BOARD, BOARDS, DEFAULT_BOARD, setBoard } from './board';
import { BONUS, bonusPool, bonusWinner } from './bonus';
import { ROUNDS, recRounds } from './rounds';
import { botAvoidCherries, botBee, botBranch, botBuy, botDuel, botFerry, botItem, botPlant, botShop, foes, trapOk } from './bots';
import { CHARS, ITEMS } from './chars';
import { makeRng, randomSeed, type Rng } from './rng';
import {
  BEE_LOOT,
  BEE_PRICE,
  BEE_SNACK,
  CHERRY_FINE,
  CHERRY_MAX,
  CHERRY_PRICE,
  DUEL_STAKES,
  FERRY_PRICE,
  SHOP,
  HURRY_MS,
  RUSH_MS,
  MAX_ITEMS,
  SECRET_ITEMS,
  START_CONFETTI,
  TROPHY_PRICE,
  WHOOPEE_FINE,
  type Action,
  type CharId,
  type Difficulty,
  type EventKind,
  type FxKind,
  type GameState,
  type Hurry,
  type ItemId,
  type Phase,
  type Player,
  type PlayerStats,
  type MgCat,
  type Settings,
  type TrapKind,
} from './types';
import { COUNTDOWN_MS, MG_BY_ID, MINIGAMES, catOfTeams, chooseMinigame, evaluate, fitsPlayers, minigamePool, SLOT_LABEL, slotsOf, type MinigameDef, type Slot } from '../minigames/defs';
import { botTraceOf, traceAt } from '../minigames/botTrace';
import { RT_HZ, cleanInput, type RtInput, type RtSim, type RtSnap } from '../minigames/rt/types';

export interface Scheduler {
  set(ms: number, fn: () => void): unknown;
  clear(h: unknown): void;
  /** Echte Uhr (ms). Fehlt sie (Tests), läuft die Physik im festen Takt. */
  now?(): number;
}

export const realScheduler: Scheduler = {
  set: (ms, fn) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  now: () => performance.now(),
};

export const T = {
  roundIntro: 4200,
  /** Testmodus ohne Eröffnung: Runde 1 erklärt zusätzlich den Bonus-Pokal */
  firstIntro: 7500,
  /** Eröffnung: so lange höchstens, falls jemand das Handy weggelegt hat; ohne Menschen am Tisch nur kurz */
  showMax: 120000,
  showBots: 1500,
  /** Startwürfeln: Pause nach dem letzten Wurf, Anzeige der Reihenfolge */
  orderReveal: 1400,
  orderShow: 4600,
  /** Schütteln eines Bots, Wurf bis zum letzten Hüpfer, danach Kippeln und Ablesen */
  shake: 800,
  rollSpin: 1350,
  rollShow: 2000,
  step: 650,
  /** jeder weitere Hüpfer auf einem langen Weg zwischen zwei Feldern */
  hop: 470,
  landPause: 1000,
  eventShort: 3000,
  eventAnnounce: 2800,
  eventCannon: 5200,
  eventSwap: 3400,
  eventLong: 4200,
  trophyInfo: 3400,
  /** Schummelhummel fliegt zum Opfer und zurück */
  beeSteal: 2600,
  /** Überfahrt mit der Fähre (einsteigen, fahren, anlegen) */
  ferryRide: 4600,
  /** Schnapp-Kirsche schnappt zu, dann fliegt der Pokal zum Besitzer */
  cherrySnap: 2600,
  /** Pupskissen: draufsetzen, Pfffft, rot werden; Kaugummi: festkleben */
  whoopee: 2600,
  gum: 2800,
  /** Einfache Meldungen (blaues/rotes Feld, Pokal ohne genug Konfetti) schließen sich selbst */
  quickInfo: 2200,
  botThink: 2000,
  /** Menschen haben kein Zeitlimit: Erst danach darf der Host drängeln, dann bleibt noch der Countdown */
  hurry: HURRY_MS,
  rush: RUSH_MS,
  /** Notbremse, falls bei Textboxen/Auswertung niemand tippt */
  afkRead: 90000,
  /** So lange wartet der Minispiel-Start auf jemanden, dessen Verbindung gerade abgerissen ist */
  mgAway: 15000,
  /** Slot-Räder: nur das Spiel-Rad bzw. erst Modus, dann Spiel */
  wheel: 4400,
  wheel2: 7400,
  /** Einsatz-Rad beim Duell */
  duelWheel: 4000,
  mgGrace: 9000,
  /** Pause, nachdem der Letzte fertig ist, bevor die Auswertung kommt */
  mgDoneHold: 1600,
  /** Ergebnis (7 s), danach Zwischenstand */
  mgResult: 15000,
  final: 10000,
  liveTick: 200,
};

/** Was auf einem Item-Feld liegen kann */
const ITEM_IDS: ItemId[] = ['double', 'mini', 'magnet', 'whoopee', 'gum', 'itch', 'umbrella'];

export interface EngineOpts {
  code: string;
  display: 'tv' | 'player';
  seed?: number;
  scheduler?: Scheduler;
  /** Faktor für alle Wartezeiten (Tests: 0) */
  timeScale?: number;
  /** Nur zum Ausprobieren: jedes Feld wirkt wie dieses, Ereignis fest vorgegeben */
  debug?: { space?: string; event?: string };
}

export class Engine {
  s: GameState;
  private rng: Rng;
  private sched: Scheduler;
  private scale: number;
  private epoch = 0;
  private timers = new Set<unknown>();
  /** Laufende Timer mit Restzeit (für die Pause) und die während der Pause angehaltenen */
  private pending = new Map<unknown, { run: () => void; due?: number; ms: number }>();
  private frozen: { run: () => void; ms: number }[] = [];
  private listeners = new Set<(s: GameState) => void>();
  private botScores: Record<string, number> = {};
  private liveElapsed = 0;
  /** Wann das Minispiel (mit Countdown) losging, nach der echten Uhr */
  private mgStartAt: number | null = null;
  /** Wann (ms Spielzeit) die Ergebnisse der Menschen ankamen (für Wettlauf-Spiele, def.race) */
  private scoreAt: Record<string, number> = {};
  private wheelDone = false;
  /** Gerade erst weg (Handy kurz gesperrt, Funkloch): zählt vor einem Minispiel noch nicht als abwesend */
  private justLeft = new Set<string>();
  private rt: RtSim | null = null;
  private rtInputs: Record<string, RtInput> = {};
  private rtListeners = new Set<(s: RtSnap) => void>();
  private debug: EngineOpts['debug'];

  constructor(o: EngineOpts, restore?: GameState) {
    this.rng = makeRng(o.seed ?? randomSeed());
    this.sched = o.scheduler ?? realScheduler;
    this.scale = o.timeScale ?? 1;
    this.debug = o.debug;
    this.s = restore ?? {
      code: o.code,
      display: o.display,
      hostPid: null,
      settings: { mode: 'ffa', rounds: recRounds(DEFAULT_BOARD), total: 4, botDiff: 'medium', mgOnly: false, mgPick: '', mgCat: '', board: DEFAULT_BOARD },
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
    // Ältere Spielstände kennen noch kein Brett
    if (!BOARDS[this.s.settings.board]) this.s.settings.board = DEFAULT_BOARD;
    setBoard(this.s.settings.board);
    if (restore) this.resume();
  }

  // ---------- Infrastruktur ----------

  onChange(cb: (s: GameState) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Schnappschüsse der Echtzeit-Minispiele (30 pro Sekunde) */
  onRt(cb: (s: RtSnap) => void) {
    this.rtListeners.add(cb);
    return () => this.rtListeners.delete(cb);
  }

  private emit() {
    this.s.rev++;
    for (const l of this.listeners) l(this.s);
  }

  private after(ms: number, fn: () => void) {
    const ep = this.epoch;
    this.schedule(ms * this.scale, () => {
      if (ep === this.epoch) fn();
    });
  }

  private schedule(ms: number, run: () => void) {
    if (this.s.paused) {
      this.frozen.push({ run, ms });
      return;
    }
    const now = this.sched.now?.();
    const h = this.sched.set(ms, () => {
      this.timers.delete(h);
      this.pending.delete(h);
      run();
    });
    this.timers.add(h);
    this.pending.set(h, { run, due: now === undefined ? undefined : now + ms, ms });
  }

  private clearTimers() {
    for (const h of this.timers) this.sched.clear(h);
    this.timers.clear();
    this.pending.clear();
    this.frozen = [];
  }

  private setPhase(p: Phase) {
    this.epoch++;
    this.clearTimers();
    this.s.phase = p;
    this.emit();
    this.drive();
    // Während des Minispiels gewünschte Pause greift jetzt
    if (this.s.pauseNext && p.k !== 'mgPlay') this.pauseNow();
  }

  /** Anhalten: alle Timer mit ihrer Restzeit einfrieren */
  private pauseNow() {
    const s = this.s;
    s.pauseNext = false;
    if (s.paused) return;
    const now = this.sched.now?.();
    for (const [h, t] of this.pending) {
      this.sched.clear(h);
      this.frozen.push({ run: t.run, ms: now === undefined || t.due === undefined ? t.ms : Math.max(0, t.due - now) });
    }
    this.timers.clear();
    this.pending.clear();
    s.paused = true;
    this.emit();
  }

  private unpause() {
    const s = this.s;
    s.pauseNext = false;
    if (!s.paused) {
      this.emit();
      return;
    }
    s.paused = false;
    const list = this.frozen;
    this.frozen = [];
    for (const f of list) this.schedule(f.ms, f.run);
    this.emit();
    // Wer in der Pause gegangen ist, wird jetzt vertreten
    const ph = s.phase;
    for (const p of this.humans) if (!p.connected) this.coverAbsent(p.id);
    if (ph.k === 'mgIntro') this.checkReady();
    if (ph.k === 'mgResult' && ph.ok?.length) this.mgCheckOk();
    if (ph.k === 'show' && ph.ok?.length) this.showCheckOk();
  }

  destroy() {
    this.epoch++;
    this.clearTimers();
    this.listeners.clear();
    this.rtListeners.clear();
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
    // In der Pause geht nur Weitermachen (und Kommen und Gehen)
    if (s.paused && a.t !== 'pause' && a.t !== 'join' && a.t !== 'leave') return;
    switch (a.t) {
      case 'pause':
        if (!isHost || ph.k === 'lobby' || ph.k === 'over') return;
        if (!a.on) this.unpause();
        else if (ph.k === 'mgPlay') {
          s.pauseNext = true;
          this.emit();
        } else this.pauseNow();
        return;
      case 'join': {
        if (!from) return;
        if (me) {
          me.connected = true;
          this.justLeft.delete(from);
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
        // Das Menü bietet 5er-Schritte an (siehe rounds.ts), hier zählen nur die Grenzen
        st.rounds = clampInt(st.rounds, 3, ROUNDS.max);
        st.total = clampInt(st.total, Math.max(2, this.humans.length), 4);
        if (st.mode === 'teams') st.total = 4;
        if (!['easy', 'medium', 'hard'].includes(st.botDiff)) st.botDiff = 'medium';
        st.mgOnly = !!st.mgOnly;
        if (!['', 'ffa', 'duel', '2v2', '1v3'].includes(st.mgCat ?? '')) st.mgCat = '';
        if (typeof st.mgPick !== 'string' || (st.mgPick && !MG_BY_ID[st.mgPick])) st.mgPick = '';
        // Gewähltes Spiel muss zur Kategorie passen
        if (st.mgPick && st.mgCat && !slotsOf(MG_BY_ID[st.mgPick]).includes(st.mgCat)) st.mgPick = '';
        // … und zur Zahl der Spieler
        if (st.mgPick && !fitsPlayers(MG_BY_ID[st.mgPick], st.total)) st.mgPick = '';
        if (!BOARDS[st.board]) st.board = DEFAULT_BOARD;
        s.settings = st;
        setBoard(st.board);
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
        if (ph.k === 'turn' && ph.pid === from) this.doRoll(a.power);
        else if (ph.k === 'order' && from) this.orderRoll(from);
        return;
      case 'shake':
        if (ph.k === 'turn' && ph.pid === from && !!ph.shake !== !!a.on) {
          ph.shake = !!a.on;
          this.emit();
        }
        return;
      case 'item':
        if (ph.k === 'turn' && ph.pid === from) this.useItem(a.item, a.pid);
        return;
      case 'branch':
        if (ph.k === 'branch' && ph.pid === from && ph.options.includes(a.to)) this.go(ph.pid, a.to, ph.left);
        return;
      case 'buy':
        if (ph.k === 'trophy' && ph.pid === from) this.resolveTrophy(a.yes);
        return;
      case 'shop':
        if (ph.k === 'shop' && ph.pid === from) this.resolveShop(Array.isArray(a.items) ? a.items : []);
        return;
      case 'hurry':
        if (isHost && 'hurry' in ph && ph.hurry === 'can' && this.rushFallback) {
          ph.hurry = 'on';
          this.emit();
          this.after(T.rush, this.rushFallback);
        }
        return;
      case 'bee':
        if (ph.k === 'bee' && ph.pid === from) this.resolveBee(a.pid, a.what === 'confetti' ? 'confetti' : 'trophy');
        return;
      case 'plant':
        if (ph.k === 'plant' && ph.pid === from) this.resolvePlant(a.yes);
        return;
      case 'ferry':
        if (ph.k === 'ferry' && !ph.ride && ph.pid === from) this.resolveFerry(a.yes);
        return;
      case 'duel':
        if (ph.k === 'duel' && ph.spun && ph.pid === from && ph.options.includes(a.pid)) this.startDuel(ph.pid, a.pid);
        return;
      case 'input':
        if (ph.k === 'mgPlay' && from && this.rt && ph.teams.flat().includes(from)) this.rtInputs[from] = cleanInput(a);
        return;
      case 'practice':
        if (ph.k === 'mgIntro' && from && ph.teams.flat().includes(from)) {
          const list = (ph.practicing ?? []).filter((i) => i !== from);
          if (a.on) {
            // Wer übt, ist nicht (mehr) bereit: Nach dem Üben tippt er selbst auf „Bereit“
            list.push(from);
            ph.ready = ph.ready.filter((i) => i !== from);
          }
          ph.practicing = list;
          this.emit();
        }
        return;
      case 'ready':
        if (ph.k === 'mgIntro' && from && !ph.ready.includes(from)) {
          ph.ready.push(from);
          this.emit();
          this.checkReady();
        }
        return;
      case 'score':
        if (ph.k === 'mgPlay' && from && ph.teams.flat().includes(from) && !(from in ph.scores)) {
          const v = Number(a.value);
          ph.scores[from] = Number.isFinite(v) ? Math.max(0, Math.min(1e6, v)) : MG_BY_ID[ph.game].worst;
          const n = this.sched.now?.();
          if (n !== undefined && this.mgStartAt !== null) this.scoreAt[from] = n - this.mgStartAt - COUNTDOWN_MS;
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
      case 'ok':
        this.ok(from, isHost);
        return;
      case 'skip':
        if (!isHost) return;
        if (ph.k === 'mgResult') this.afterMg(ph.duel);
        else if (ph.k === 'final') this.finishGame();
        else if (ph.k === 'show') this.setPhase({ k: 'roundIntro' });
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
    this.justLeft.delete(pid);
    if (c) return;
    this.justLeft.add(pid);
    if (this.s.phase.k === 'mgIntro') this.waitAway(pid);
    // In der Pause übernimmt der Bot erst danach (die eingefrorenen Timer laufen dann weiter)
    if (this.s.paused) return;
    const ph = this.s.phase;
    this.coverAbsent(pid);
    if (ph.k === 'mgIntro') this.checkReady();
    if (ph.k === 'mgResult' && ph.ok?.length) this.mgCheckOk();
    if (ph.k === 'show' && ph.ok?.length) this.showCheckOk();
    if (ph.k === 'mgPlay') {
      const def = MG_BY_ID[ph.game];
      if (!def.live && !def.rt && !(pid in this.botScores)) this.botScores[pid] = this.botResult(def, pid, ph);
      this.checkMgDone();
    }
  }

  /** Ein Bot übernimmt die Entscheidungen, bis der Spieler zurück ist (es gibt ja kein Zeitlimit mehr) */
  private coverAbsent(pid: string) {
    const ph = this.s.phase;
    if ((ph.k === 'turn' || ph.k === 'branch' || ph.k === 'trophy' || ph.k === 'shop' || ph.k === 'ferry' || ph.k === 'bee' || ph.k === 'plant' || ph.k === 'duel') && ph.pid === pid) this.drive();
    // Startwürfeln: Für Abwesende würfelt der Bot gleich
    if (ph.k === 'order' && !ph.ranking && ph.need.includes(pid)) this.after(900, () => this.orderRoll(pid));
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
    setBoard(s.settings.board);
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
        itch: false,
        color: null,
        stats: newStats(),
      });
    }
    s.order = this.rng.shuffle(Object.keys(s.players));
    s.round = 1;
    s.turnIdx = 0;
    s.fx = [];
    s.lastGames = [];
    s.trophyAt = BOARD.fixedTrophy ?? this.rng.pick(BOARD.spaces.filter((sp) => sp.trophy && sp.id > 3 && sp.id < 13)).id;
    s.trophyBack = undefined;
    s.cherries = {};
    s.traps = {};
    // Ohne Brett gibt es keine Rundenansage: dann zählen einfach die Minispiel-Siege
    s.bonus = s.settings.mgOnly ? 'mgWins' : this.rng.pick(bonusPool());
    if (s.settings.mgOnly) this.startMgIntro();
    else {
      const rolls: Record<string, number[]> = {};
      for (const id of s.order) rolls[id] = [];
      this.setPhase({ k: 'order', rolls, need: [...s.order] });
    }
  }

  private backToLobby() {
    const s = this.s;
    for (const p of Object.values(s.players)) if (p.bot) delete s.players[p.id];
    s.order = [];
    s.round = 0;
    this.setPhase({ k: 'lobby' });
  }

  // ---------- Ablauf ----------

  /** Was passiert, wenn der Countdown nach dem Drängeln abläuft (gehört zur aktuellen Phase) */
  private rushFallback: (() => void) | null = null;

  /**
   * Ein Mensch entscheidet: kein Zeitlimit. Nach einer Weile darf der Host drängeln, dann läuft ein Countdown,
   * und danach entscheidet fallback (wie früher nach dem Zeitlimit).
   */
  private waitHuman(ph: { hurry?: Hurry }, fallback: () => void) {
    this.rushFallback = fallback;
    if (ph.hurry === 'on') this.after(T.rush, fallback);
    else if (!ph.hurry)
      this.after(T.hurry, () => {
        ph.hurry = 'can';
        this.emit();
      });
  }

  /** Startet Timer / Bot-Entscheidungen für die aktuelle Phase. */
  private drive() {
    this.rushFallback = null;
    const ph = this.s.phase;
    switch (ph.k) {
      case 'order':
        if (ph.ranking) {
          const ranking = ph.ranking;
          this.after(T.orderShow, () => {
            this.s.order = ranking;
            this.setPhase({ k: this.s.settings.mgOnly ? 'roundIntro' : 'show' });
          });
        } else {
          ph.need.forEach((id, i) => {
            const wait = ph.tie ? 1800 : 900;
            if (this.botLike(id)) this.after(wait + i * 450 + this.rng.int(0, 500), () => this.orderRoll(id));
          });
          if (ph.need.some((id) => !this.botLike(id))) this.waitHuman(ph, () => [...ph.need].forEach((id) => this.orderRoll(id)));
        }
        break;
      case 'show':
        this.after(this.humansOn().length ? T.showMax : T.showBots, () => this.setPhase({ k: 'roundIntro' }));
        break;
      case 'roundIntro':
        this.after(this.s.round === 1 && this.s.settings.mgOnly ? T.firstIntro : T.roundIntro, () => {
          this.s.turnIdx = 0;
          this.startTurn();
        });
        break;
      case 'turn':
        if (this.botLike(ph.pid)) {
          this.after(T.botThink, () => {
            const it = botItem(this.s, ph.pid, this.rng);
            if (it && !ph.usedItem) {
              this.useItem(it.item, it.pid);
              this.after(T.botThink, () => this.botRoll());
            } else this.botRoll();
          });
        } else this.waitHuman(ph, () => this.doRoll());
        break;
      case 'move': {
        // Auf langen Wegen hüpft die Figur mehrmals: so lange warten
        const extra = (this.lastHops - 1) * T.hop;
        this.lastHops = 1;
        if (ph.left <= 0) this.after(T.landPause + extra, () => this.land(ph.pid));
        else this.after(T.step + extra, () => this.step());
        break;
      }
      case 'branch':
        if (this.botLike(ph.pid))
          this.after(T.botThink, () => this.go(ph.pid, botBranch(this.s, ph.pid, botAvoidCherries(this.s, ph.pid, ph.options, ph.left, this.rng), this.rng), ph.left));
        else this.waitHuman(ph, () => this.go(ph.pid, ph.options[0], ph.left));
        break;
      case 'trophy':
        if (!ph.canBuy) this.after(this.humansOn().length ? T.quickInfo : T.trophyInfo, () => this.resolveTrophy(false));
        else if (this.botLike(ph.pid)) this.after(T.botThink, () => this.resolveTrophy(botBuy(this.s, ph.pid, this.rng)));
        else this.waitHuman(ph, () => this.resolveTrophy(true));
        break;
      case 'shop':
        if (this.botLike(ph.pid)) this.after(T.botThink, () => this.resolveShop(botShop(this.s, ph.pid, this.rng)));
        else this.waitHuman(ph, () => this.resolveShop([]));
        break;
      case 'ferry':
        if (ph.ride) this.after(T.ferryRide, () => this.arriveFerry());
        else if (this.botLike(ph.pid)) this.after(T.botThink, () => this.resolveFerry(botFerry(this.s, ph.pid, ph.to, this.rng)));
        else this.waitHuman(ph, () => this.resolveFerry(false));
        break;
      case 'bee':
        if (this.botLike(ph.pid)) 
          this.after(T.botThink, () => {
            const c = botBee(this.s, ph.pid, ph.options, ph.loot, this.rng);
            this.resolveBee(c?.pid ?? null, c?.what);
          });
        else this.waitHuman(ph, () => this.resolveBee(null));
        break;
      case 'plant':
        if (this.botLike(ph.pid)) this.after(T.botThink, () => this.resolvePlant(botPlant(this.s, ph.pid, this.rng)));
        else this.waitHuman(ph, () => this.resolvePlant(false));
        break;
      case 'event':
        // Ankündigung: der Effekt folgt in land(); erst das Ergebnis beendet den Zug.
        // Mit Menschen am Tisch: weiter erst, wenn getippt wurde (Zeit zum Lesen)
        if (ph.stage !== 'announce') {
          if (ph.quick) this.after(T.quickInfo, () => this.afterEvent());
          else if (this.humansOn().length) this.after(T.afkRead, () => this.afterEvent());
          else this.after(ph.tone === 'green' ? T.eventLong : T.eventShort, () => this.afterEvent());
        }
        break;
      case 'duel':
        // Erst dreht das Einsatz-Rad, dann wird der Gegner gewählt
        if (!ph.spun) {
          this.after(T.duelWheel, () => {
            const cur = this.s.phase;
            if (cur.k === 'duel' && cur.pid === ph.pid) this.setPhase({ ...cur, spun: true });
          });
          break;
        }
        if (this.botLike(ph.pid)) this.after(T.botThink, () => this.startDuel(ph.pid, botDuel(this.s, ph.pid, ph.options, this.rng, ph.trophy)));
        else this.waitHuman(ph, () => this.startDuel(ph.pid, this.rng.pick(ph.options)));
        break;
      case 'mgIntro':
        // Erst dreht das Glücksrad, dann darf gestartet werden. Von allein geht es nie los:
        // Alle tippen auf „Bereit“, oder der Host drängelt (sichtbarer Countdown für alle).
        this.wheelDone = false;
        this.justLeft.forEach((id) => this.waitAway(id));
        this.after((ph.modes?.length ?? 0) > 1 ? T.wheel2 : ph.pool.length > 1 ? T.wheel : 0, () => {
          this.wheelDone = true;
          this.waitHuman(ph, () => this.startMg());
          this.checkReady();
        });
        break;
      case 'mgPlay':
        this.prepareMg();
        break;
      case 'mgResult':
        if (this.humansOn().length) this.mgFallback();
        else this.after(T.mgResult, () => this.afterMg(ph.duel));
        break;
      case 'final':
        this.after(T.final, () => this.finishGame());
        break;
    }
  }

  private resume() {
    // Nach einem Neuladen des Hosts: in einen sicheren Zustand zurückspringen (eine Pause endet dabei)
    this.s.paused = false;
    this.s.pauseNext = false;
    const ph = this.s.phase;
    for (const p of Object.values(this.s.players)) if (!p.bot && p.id !== this.s.hostPid) p.connected = false;
    if (ph.k === 'turn' || ph.k === 'roll' || ph.k === 'move' || ph.k === 'branch' || ph.k === 'trophy' || ph.k === 'shop' || ph.k === 'ferry' || ph.k === 'bee' || ph.k === 'plant' || ph.k === 'event') {
      if (ph.k === 'event') this.setPhase({ ...ph, stage: 'result' });
      else this.setPhase(this.turnPhase());
    } else if (ph.k === 'mgPlay') {
      this.setPhase({ k: 'mgIntro', game: ph.game, teams: ph.teams, ready: this.botsOf(ph.teams), pool: [ph.game], duel: ph.duel, trophy: ph.trophy });
    } else if (ph.k === 'mgIntro') {
      // Die anderen verbinden sich erst wieder: Alle tippen noch einmal auf „Bereit“
      this.setPhase({ ...ph, ready: this.botsOf(ph.teams), practicing: [], hurry: undefined });
    } else if (ph.k !== 'lobby' && ph.k !== 'over') {
      this.setPhase(ph);
    }
  }

  private startTurn() {
    this.plantedThisTurn = false;
    this.setPhase(this.turnPhase());
  }

  /** Zug von vorn: Mit Juckpulver im Fell zählt der Würfel nur bis 3 */
  private turnPhase(): Phase {
    const pid = this.s.order[this.s.turnIdx];
    return { k: 'turn', pid, usedItem: false, dice: 1, max: this.s.players[pid].itch ? 3 : 6 };
  }

  private useItem(item: ItemId, target?: string) {
    const ph = this.s.phase;
    if (ph.k !== 'turn' || ph.usedItem || ph.shake) return;
    const p = this.s.players[ph.pid];
    const idx = p.items.indexOf(item);
    // Der Regenschirm geht von allein auf, Fallen brauchen einen freien Platz, Juckpulver ein Opfer
    if (idx < 0 || item === 'umbrella' || item === 'gift') return;
    if ((item === 'whoopee' || item === 'gum') && !trapOk(this.s, p.id)) return;
    if (item === 'itch' && (!target || !foes(this.s, p.id).includes(target))) return;
    p.items.splice(idx, 1);
    ph.usedItem = true;
    if (item === 'double') ph.dice = 2;
    if (item === 'mini') ph.max = 3;
    if (item === 'double' || item === 'mini') this.fx('item', p.id, 0, item === 'double' ? 'Doppelwürfel!' : 'Mini-Würfel!');
    // Fallen liegen heimlich: keine Meldung an die anderen
    if (item === 'whoopee' || item === 'gum') this.traps[p.pos] = { kind: item, by: p.id };
    if (item === 'itch') {
      const o = this.s.players[target!];
      if (this.shielded(o)) this.fx('info', p.id, 0, `${o.name} hat einen Regenschirm. Nichts juckt!`);
      else {
        o.itch = true;
        this.fx('info', p.id, 0, `Juckpulver für ${o.name}!`);
      }
    }
    if (item === 'magnet') {
      const victim = foes(this.s, p.id)
        .map((id) => this.s.players[id])
        .sort((a, b) => b.confetti - a.confetti)[0];
      if (victim && this.shielded(victim)) this.fx('info', p.id, 0, `${victim.name} hat einen Regenschirm. Der Magnet greift ins Leere.`);
      else if (victim) {
        const got = -this.gain(victim, -5);
        this.gain(p, got);
        this.fx('info', p.id, 0, `Magnet: ${got} von ${victim.name}`);
      }
    }
    this.emit();
  }

  /** Regenschirm dabei? Dann fängt er den Streich ab und ist verbraucht. */
  private shielded(p: Player): boolean {
    const i = p.items.indexOf('umbrella');
    if (i < 0) return false;
    p.items.splice(i, 1);
    this.fx('info', p.id, 0, 'Regenschirm auf!');
    return true;
  }

  /** Startwürfeln: Wer die höchste Zahl hat, beginnt. Bei Gleichstand würfeln die Betroffenen nach. */
  private orderRoll(pid: string) {
    const ph = this.s.phase;
    if (ph.k !== 'order' || ph.ranking || !ph.need.includes(pid)) return;
    ph.rolls[pid].push(this.rng.int(1, 6));
    ph.need = ph.need.filter((id) => id !== pid);
    this.emit();
    if (ph.need.length) return;
    this.after(T.orderReveal, () => {
      const key = (id: string) => ph.rolls[id].join(',');
      const ids = Object.keys(ph.rolls);
      const tied = ids.filter((id) => ids.some((o) => o !== id && key(o) === key(id)));
      if (tied.length) {
        this.setPhase({ k: 'order', rolls: ph.rolls, need: tied, tie: true });
        return;
      }
      const cmp = (a: string, b: string) => {
        const ra = ph.rolls[a];
        const rb = ph.rolls[b];
        for (let i = 0; i < Math.max(ra.length, rb.length); i++) if ((ra[i] ?? 0) !== (rb[i] ?? 0)) return (rb[i] ?? 0) - (ra[i] ?? 0);
        return 0;
      };
      this.setPhase({ k: 'order', rolls: ph.rolls, need: [], ranking: [...ids].sort(cmp) });
    });
  }

  /** Auch Bots schütteln erst: So sieht man allen an, dass gleich gewürfelt wird */
  private botRoll() {
    const ph = this.s.phase;
    if (ph.k !== 'turn') return;
    ph.shake = true;
    this.emit();
    this.after(T.shake, () => this.doRoll(0.3 + Math.random() * 0.7));
  }

  private doRoll(power = 0.4) {
    const ph = this.s.phase;
    if (ph.k !== 'turn') return;
    const { pid, dice, max } = ph;
    this.s.players[pid].itch = false;
    this.setPhase({ k: 'roll', pid, value: null, dice, max, power: Math.max(0, Math.min(1, Number(power) || 0)) });
    this.after(T.rollSpin, () => {
      let v = 0;
      for (let i = 0; i < dice; i++) v += this.rng.int(1, max);
      (this.s.phase as Extract<Phase, { k: 'roll' }>).value = v;
      this.emit();
      this.after(T.rollShow, () => this.setPhase({ k: 'move', pid, left: v }));
    });
  }

  /** Hüpfer des letzten Schritts (für die Wartezeit bis zum nächsten) */
  private lastHops = 1;

  private step() {
    const ph = this.s.phase;
    if (ph.k !== 'move' || ph.left <= 0) return;
    const p = this.s.players[ph.pid];
    const sp = BOARD.spaces[p.pos];
    if (sp.next.length > 1) this.setPhase({ k: 'branch', pid: ph.pid, left: ph.left, options: sp.next });
    else this.go(ph.pid, sp.next[0], ph.left);
  }

  /** Ein Schritt zum Feld to; liegt auf dem Weg dorthin ein Stand, hält man vorher dort an. */
  private go(pid: string, to: number, left: number) {
    const p = this.s.players[pid];
    const { shop, bee } = BOARD;
    if (shop && p.pos === shop.from && to === shop.to && this.canShop(p)) this.setPhase({ k: 'shop', pid, left, to });
    else if (bee && p.pos === bee.from && to === bee.to && this.beeOpen(p)) this.setPhase({ k: 'bee', pid, left, to, options: p.confetti >= BEE_PRICE ? this.beeTargets(pid) : [], loot: this.beeLoot(pid) });
    else this.advance(pid, to, left);
  }

  private advance(pid: string, to: number, left: number) {
    const p = this.s.players[pid];
    const from = BOARD.spaces[p.pos];
    this.lastHops = (from.via?.[from.next.indexOf(to)]?.length ?? 0) + 1;
    p.pos = to;
    p.stats.steps++;
    left -= 1;
    const t = this.trapFor(p, 'gum');
    // Kaugummi: Wer darüberläuft, klebt fest und bleibt hier stehen
    if (t && left > 0) {
      delete this.traps[to];
      if (!this.shielded(p)) {
        this.setPhase({ k: 'event', pid, title: 'Kaugummi!', text: `${p.name} klebt fest! Schöne Grüße von ${t.name}.`, tone: 'red', kind: 'gum', other: t.id, stage: 'announce' });
        this.after(T.gum + (this.lastHops - 1) * T.hop, () => this.arrive(pid, to, 0));
        return;
      }
    }
    this.arrive(pid, to, left);
  }

  /** Auf einem Feld angekommen: Pokal, Fähre oder Sahnetupfer, sonst weiter */
  private arrive(pid: string, to: number, left: number) {
    const p = this.s.players[pid];
    if (to === this.s.trophyAt && !this.s.trophyBack) this.setPhase({ k: 'trophy', pid, left, canBuy: p.confetti >= TROPHY_PRICE });
    else if (BOARD.spaces[to].ferry !== undefined && p.confetti >= FERRY_PRICE)
      this.setPhase({ k: 'ferry', pid, left: Math.max(0, left), from: to, to: BOARD.spaces[to].ferry! });
    // Beim Vorbeilaufen an einem freien Sahnetupfer: Kirsche pflanzen? (Beim Landen fragt land())
    else if (left > 0 && this.canPlant(p, to)) this.setPhase({ k: 'plant', pid, left });
    else this.setPhase({ k: 'move', pid, left: Math.max(0, left) });
  }

  // ---------- Heimliche Fallen ----------

  private get traps() {
    return (this.s.traps ??= {});
  }

  /** Liegt hier eine fremde Falle dieser Art? Liefert den Besitzer (eigene und die vom Team schnappen nicht zu) */
  private trapFor(p: Player, kind: TrapKind): Player | null {
    const t = this.traps[p.pos];
    const o = t && t.kind === kind ? this.s.players[t.by] : undefined;
    if (!o || o.id === p.id || (this.s.settings.mode === 'teams' && o.team === p.team)) return null;
    return o;
  }

  /** Auf ein Pupskissen gesetzt: Schweigegeld an den Besitzer */
  private whoopee(p: Player, o: Player) {
    p.color = 'red';
    const n = -this.gain(p, -WHOOPEE_FINE);
    this.gain(o, n);
    const base = { k: 'event', pid: p.id, title: 'Pfffffft!', tone: 'red', kind: 'whoopee', other: o.id } as const;
    this.setPhase({ ...base, text: `${p.name} sitzt auf einem Pupskissen …`, stage: 'announce' });
    this.after(T.whoopee, () =>
      this.setPhase({ ...base, text: n > 0 ? `Wie peinlich! ${p.name} zahlt ${o.name} ${n} Konfetti Schweigegeld.` : `Wie peinlich! Aber ${p.name} hat kein Konfetti dabei.`, stage: 'result' }),
    );
  }

  // ---------- Schnapp-Kirschen ----------

  /** In diesem Zug schon gepflanzt (höchstens eine Kirsche pro Zug) */
  private plantedThisTurn = false;

  private get cherries() {
    return (this.s.cherries ??= {});
  }

  /** Kirschen eines Spielers auf dem Brett */
  cherryCount(pid: string) {
    return Object.values(this.cherries).filter((o) => o === pid).length;
  }

  private canPlant(p: Player, at: number) {
    return BOARD.spaces[at]?.type === 'cream' && !this.cherries[at] && p.confetti >= CHERRY_PRICE && this.cherryCount(p.id) < CHERRY_MAX && !this.plantedThisTurn;
  }

  /** Schnappt die Kirsche auf diesem Feld bei p zu? (fremde Kirsche, im Teammodus nur vom anderen Team) */
  private snapper(p: Player, at: number): Player | null {
    const o = this.s.players[this.cherries[at] ?? ''];
    if (!o || o.id === p.id) return null;
    if (this.s.settings.mode === 'teams' && o.team === p.team) return null;
    return o;
  }

  private resolvePlant(yes: boolean) {
    const ph = this.s.phase;
    if (ph.k !== 'plant') return;
    const p = this.s.players[ph.pid];
    let planted = false;
    // Der Host prüft noch einmal: Feld frei, genug Konfetti, Grenze nicht erreicht
    if (yes && this.canPlant(p, p.pos)) {
      p.confetti -= CHERRY_PRICE;
      this.cherries[p.pos] = p.id;
      this.plantedThisTurn = true;
      planted = true;
      this.fx('confetti', p.id, -CHERRY_PRICE, `-${CHERRY_PRICE}`);
    }
    if (ph.left > 0) {
      this.setPhase({ k: 'move', pid: p.id, left: ph.left });
      return;
    }
    // Gelandet: die +3 vom Sahnetupfer gab es schon
    p.color = 'blue';
    const n = 3 * (this.finale ? 2 : 1);
    this.setPhase({ k: 'event', pid: p.id, text: planted ? `Schnapp-Kirsche gepflanzt! (+${n} Konfetti)` : `+${n} Konfetti`, tone: 'blue', quick: true });
  }

  /** Gelandet auf der Kirsche eines anderen: Sie schnappt zu und der Pokal (oder Konfetti) geht an den Besitzer */
  private snap(p: Player, o: Player) {
    p.color = 'red';
    delete this.cherries[p.pos];
    // Alles wechselt sofort (sicher bei einem Neuladen des Hosts), die Anzeige folgt nach dem Zuschnappen
    let text: string;
    const trophy = p.trophies > 0;
    if (trophy) {
      p.trophies--;
      o.trophies++;
      text = `${p.name} gibt ${o.name} einen Pokal!`;
    } else {
      const n = -this.gain(p, -CHERRY_FINE);
      this.gain(o, n);
      text = n > 0 ? `${p.name} hat keinen Pokal und gibt ${o.name} ${n} Konfetti.` : `${p.name} hat nichts dabei. Die Kirsche welkt beleidigt.`;
    }
    const base = { k: 'event', pid: p.id, title: 'Schnapp-Kirsche!', tone: 'red', kind: 'cherry', other: o.id, loot: trophy ? 'trophy' : undefined } as const;
    this.setPhase({ ...base, text: `${o.name}s Kirsche schnappt zu …`, stage: 'announce' });
    this.after(T.cherrySnap, () => {
      if (trophy) {
        this.fx('trophy', p.id, -1, '−1 Pokal');
        this.fx('trophy', o.id, 1, '+1 Pokal');
      }
      this.setPhase({ ...base, text, stage: 'result' });
    });
  }

  // ---------- Fähre ----------

  private resolveFerry(yes: boolean) {
    const ph = this.s.phase;
    if (ph.k !== 'ferry' || ph.ride) return;
    const p = this.s.players[ph.pid];
    if (yes && p.confetti >= FERRY_PRICE) {
      // Bezahlen und übersetzen passieren sofort (sicher bei einem Neuladen), das Boot fährt danach sichtbar hinüber
      p.confetti -= FERRY_PRICE;
      this.fx('confetti', p.id, -FERRY_PRICE, `-${FERRY_PRICE}`);
      p.pos = ph.to;
      this.setPhase({ ...ph, ride: true });
      return;
    }
    if (ph.left > 0) this.setPhase({ k: 'move', pid: p.id, left: ph.left });
    else {
      p.color = 'green';
      this.setPhase({ k: 'event', pid: p.id, text: 'Am Steg: heute keine Überfahrt.', tone: 'green', quick: true });
    }
  }

  private arriveFerry() {
    const ph = this.s.phase;
    if (ph.k !== 'ferry' || !ph.ride) return;
    const p = this.s.players[ph.pid];
    const where = BOARD.areas[BOARD.spaces[ph.to].area ?? 0]?.name ?? 'drüben';
    if (ph.left > 0) this.setPhase({ k: 'move', pid: p.id, left: ph.left });
    else {
      p.color = 'green';
      this.setPhase({ k: 'event', pid: p.id, text: `Angekommen: ${where}`, tone: 'green', quick: true });
    }
  }

  // ---------- Souvenirladen ----------

  /** Lohnt sich der Halt am Laden? (Platz in der Tasche und genug für das billigste Teil) */
  private canShop(p: Player) {
    return p.items.length < MAX_ITEMS && SHOP.some((o) => p.confetti >= o.price);
  }

  /** Alles aus der Tüte bezahlen: jedes Teil höchstens einmal, solange Konfetti und Platz reichen */
  private resolveShop(items: ItemId[]) {
    const ph = this.s.phase;
    if (ph.k !== 'shop') return;
    const p = this.s.players[ph.pid];
    let gifts = 0;
    for (const offer of SHOP) {
      if (!items.includes(offer.item) || p.confetti < offer.price || p.items.length >= MAX_ITEMS) continue;
      p.confetti -= offer.price;
      p.items.push(offer.item);
      // Souvenirs bleiben geheim, Würfel darf jeder sehen
      if (SECRET_ITEMS.includes(offer.item)) gifts++;
      else this.fx('item', p.id, 0, ITEMS[offer.item].name);
    }
    if (gifts) this.fx('item', p.id, 0, gifts === 1 ? 'Ein Päckchen' : `${gifts} Päckchen`);
    // Weiter auf dem Weg: erst jetzt zählt der Schritt zum nächsten Feld
    this.advance(p.id, ph.to, ph.left);
  }

  // ---------- Schummelhummel ----------

  /** Wem darf die Hummel einen Pokal klauen? Nur wer mehr Pokale hat und mindestens zwei (der letzte ist sicher). */
  beeTargets(pid: string): string[] {
    const p = this.s.players[pid];
    return foes(this.s, pid).filter((id) => this.s.players[id].trophies >= 2 && this.s.players[id].trophies > p.trophies);
  }

  /** Wem kann sie Konfetti stibitzen? */
  beeLoot(pid: string): string[] {
    return foes(this.s, pid).filter((id) => this.s.players[id].confetti >= BEE_LOOT[0]);
  }

  /** Lohnt sich der Halt an ihrem Stand? */
  private beeOpen(p: Player) {
    return (p.confetti >= BEE_PRICE && this.beeTargets(p.id).length > 0) || (p.confetti >= BEE_SNACK && this.beeLoot(p.id).length > 0);
  }

  private resolveBee(victim: string | null, what: 'trophy' | 'confetti' = 'trophy') {
    const ph = this.s.phase;
    if (ph.k !== 'bee') return;
    const p = this.s.players[ph.pid];
    const cup = what === 'trophy';
    const price = cup ? BEE_PRICE : BEE_SNACK;
    // Der Host prüft alles noch einmal: Preis und Ziel müssen jetzt noch gelten
    const ok = !!victim && (cup ? this.beeTargets(p.id) : this.beeLoot(p.id)).includes(victim) && p.confetti >= price;
    if (!ok) {
      this.advance(p.id, ph.to, ph.left);
      return;
    }
    const o = this.s.players[victim!];
    const then = { to: ph.to, left: ph.left };
    // Bezahlung und Beute wechseln sofort (ein Neuladen des Hosts kann nichts halb erledigen), die Anzeige folgt nach dem Flug
    p.confetti -= price;
    this.fx('confetti', p.id, -price, `-${price}`);
    const base = { k: 'event', pid: p.id, title: 'Schummelhummel', tone: 'green', kind: 'bee', other: o.id, loot: cup ? 'trophy' : undefined, then } as const;
    let got = 0;
    if (cup) {
      o.trophies--;
      p.trophies++;
    } else got = Math.min(o.confetti, this.rng.int(...BEE_LOOT));
    this.setPhase({ ...base, text: `Die Hummel schwirrt zu ${o.name} …`, stage: 'announce' });
    if (!cup) {
      this.gain(o, -got);
      this.gain(p, got);
    }
    this.after(T.beeSteal, () => {
      if (cup) {
        this.fx('trophy', o.id, -1, '−1 Pokal');
        this.fx('trophy', p.id, 1, '+1 Pokal');
      }
      this.setPhase({ ...base, text: cup ? `Die Hummel klaut ${o.name} einen Pokal und bringt ihn ${p.name}!` : `Die Hummel stibitzt ${o.name} ${got} Konfetti für ${p.name}.`, stage: 'result' });
    });
  }

  private moveTrophy() {
    // Fester Pokal (Riesentorte): eine volle Runde ohne Pokal, zu Beginn der übernächsten Runde steht ein neuer da
    if (BOARD.fixedTrophy !== undefined) {
      this.s.trophyAt = BOARD.fixedTrophy;
      this.s.trophyBack = this.s.round + 2;
      return;
    }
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
        text: bought ? `${p.name} schnappt sich den Pokal!${this.s.trophyBack ? ` Ein neuer kommt in Runde ${this.s.trophyBack}.` : ''}` : 'Gelandet am Pokal.',
        tone: 'green',
        quick: !bought,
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
    // Heimliches Pupskissen? Dann passiert nur das (der Regenschirm fängt es ab)
    const prank = this.trapFor(p, 'whoopee');
    if (prank) {
      delete this.traps[p.pos];
      if (!this.shielded(p)) return this.whoopee(p, prank);
    }
    switch ((this.debug?.space as typeof sp.type | undefined) ?? sp.type) {
      case 'start':
      case 'plus':
        this.gain(p, 3 * mult);
        text = `+${3 * mult} Konfetti`;
        tone = 'blue';
        break;
      case 'minus': {
        const lost = -this.gain(p, -3 * mult);
        p.stats.reds++;
        text = `−${lost} Konfetti`;
        tone = 'red';
        break;
      }
      case 'item':
        if (p.items.length < MAX_ITEMS) {
          const it = this.rng.pick(ITEM_IDS);
          p.items.push(it);
          const secret = SECRET_ITEMS.includes(it);
          this.fx('item', p.id, 0, secret ? 'Ein Päckchen' : ITEMS[it].name);
          text = secret ? 'Ein Päckchen gefunden! Was drin ist, bleibt geheim.' : `Item gefunden: ${ITEMS[it].name}`;
        } else {
          this.gain(p, 3);
          text = 'Tasche voll: +3 Konfetti';
        }
        break;
      case 'event': {
        p.stats.events++;
        p.color = 'green';
        const ev = this.randomEvent(p);
        const base = { k: 'event', pid, title: ev.title, tone: 'green', kind: ev.kind, other: ev.other } as const;
        this.setPhase({ ...base, text: ev.announce, stage: 'announce' });
        const wait = ev.kind === 'cannon' ? T.eventCannon : ev.kind === 'swap' ? T.eventSwap : T.eventAnnounce;
        this.after(wait, () => {
          const result = ev.apply();
          this.setPhase({ ...base, text: result, stage: 'result' });
        });
        return;
      }
      case 'cream': {
        const o = this.snapper(p, sp.id);
        if (o && this.shielded(p)) delete this.cherries[sp.id];
        else if (o) {
          this.snap(p, o);
          return;
        }
        // Freier Sahnetupfer oder eigene Kirsche: wie ein blaues Feld, dazu darf man pflanzen
        this.gain(p, 3 * mult);
        if (this.canPlant(p, sp.id)) {
          p.color = 'blue';
          this.setPhase({ k: 'plant', pid, left: 0 });
          return;
        }
        text = this.cherries[sp.id] ? `+${3 * mult} Konfetti · hier wartet ${this.cherries[sp.id] === pid ? 'deine' : 'eine befreundete'} Kirsche` : `+${3 * mult} Konfetti`;
        tone = 'blue';
        break;
      }
      case 'ferry':
        if (sp.ferry !== undefined && p.confetti >= FERRY_PRICE) {
          this.setPhase({ k: 'ferry', pid, left: 0, from: sp.id, to: sp.ferry });
          return;
        }
        text = `Am Steg: Die Fähre kostet ${FERRY_PRICE} Konfetti.`;
        break;
      case 'duel': {
        const options = Object.values(this.s.players)
          .filter((o) => o.id !== pid && (this.s.settings.mode === 'ffa' || o.team !== p.team))
          .map((o) => o.id);
        p.color = 'green';
        if (options.length) {
          // Pokal kommt nur aufs Rad, wenn überhaupt jemand Beteiligtes einen hat
          const anyTrophy = [pid, ...options].some((id) => this.s.players[id].trophies > 0);
          const wheel = DUEL_STAKES.filter((d) => !d.trophy || anyTrophy);
          let r = this.rng.next() * wheel.reduce((a, d) => a + d.w, 0);
          const pick = wheel.find((d) => (r -= d.w) < 0) ?? wheel[0];
          this.setPhase({ k: 'duel', pid, options, stake: pick.stake, trophy: pick.trophy, stakes: wheel.map((d) => d.label) });
          return;
        }
        text = 'Niemand zum Duellieren da.';
        break;
      }
    }
    p.color = tone;
    // Nach diesem switch landen nur schlichte Feld-Meldungen (Konfetti, Item, kein Duell)
    this.setPhase({ k: 'event', pid, text, tone, quick: true });
  }

  /** Ereignis auswählen; der Effekt passiert erst in apply() (nach der Ankündigung). */
  private randomEvent(p: Player): { title: string; announce: string; kind: EventKind; other?: string; apply: () => string } {
    const others = Object.values(this.s.players).filter((o) => o.id !== p.id);
    const forced = ['rain', 'swap', 'trophy', 'donate', 'cannon'].indexOf(this.debug?.event ?? '');
    // Fester Pokal: keine Pokal-Wanderung
    const rolls = BOARD.fixedTrophy !== undefined ? [0, 1, 3, 4] : [0, 1, 2, 3, 4];
    const roll = forced >= 0 ? forced : this.rng.pick(rolls);
    if (roll === 0)
      return {
        title: 'Konfetti-Regen!',
        kind: 'rain',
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
        kind: 'swap',
        other: o.id,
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
        kind: 'trophy',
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
        kind: 'donate',
        other: poorest.id,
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
      kind: 'cannon',
      announce: `Eine Konfetti-Kanone fährt aus dem Boden. ${p.name} klettert hinein…`,
      apply: () => {
        const spots = BOARD.spaces.filter((sp) => sp.id !== p.pos);
        p.pos = this.rng.pick(spots).id;
        this.fx('info', p.id, 0, 'WUMMS!');
        return `WUMMS! ${p.name} fliegt quer über die Insel.`;
      },
    };
  }

  /** Meldung gelesen: Zug zu Ende, oder nach dem Stand der Hummel weiter auf dem Weg */
  private afterEvent() {
    const ph = this.s.phase;
    if (ph.k === 'event' && ph.then) this.advance(ph.pid, ph.then.to, ph.then.left);
    else this.endTurn();
  }

  private endTurn() {
    this.s.turnIdx++;
    if (this.s.turnIdx < this.s.order.length) this.startTurn();
    else this.startMgIntro();
  }

  // ---------- Minispiele ----------

  /** Teams für eine Kategorie bilden (Testmodus und Duell) */
  /** Testmodus: passende Aufstellung zum gewählten Spiel (nach seinen Kategorien) */
  private teamsFor(def: MinigameDef): string[][] {
    const ids = [...this.s.order];
    const n = ids.length;
    const sl = slotsOf(def);
    const sh = this.rng.shuffle(ids);
    if (n < 2) return sh.map((i) => [i]);
    if (n === 2) return [[sh[0]], [sh[1]]];
    if (this.s.settings.mode === 'teams' && (sl.includes('2v2') || sl.includes('1v3')))
      return [ids.filter((i) => this.s.players[i].team === 0), ids.filter((i) => this.s.players[i].team === 1)];
    if (sl.includes('ffa')) return sh.map((i) => [i]);
    if (sl.includes('2v2') && n === 4) return [sh.slice(0, 2), sh.slice(2)];
    if (sl.includes('1v3')) return [[sh[0]], sh.slice(1)];
    // Nur-Duell-Spiele (z. B. Schnick-Schnack): zwei spielen, die anderen schauen zu
    if (sl.includes('duel')) return [[sh[0]], [sh[1]]];
    return [sh.slice(0, Math.ceil(n / 2)), sh.slice(Math.ceil(n / 2))];
  }

  /** Aufstellung für eine fest gewählte Kategorie (Testmodus); null, wenn es dafür zu wenige Spieler gibt */
  private teamsForSlot(slot: Slot): string[][] | null {
    const sh = this.rng.shuffle([...this.s.order]);
    const n = sh.length;
    if (slot === 'ffa') return sh.map((i) => [i]);
    if (n < 2) return null;
    if (slot === 'duel') return [[sh[0]], [sh[1]]];
    if (slot === '2v2') {
      if (n < 4) return null;
      if (this.s.settings.mode === 'teams') return [0, 1].map((t) => this.s.order.filter((i) => this.s.players[i].team === t));
      return [sh.slice(0, 2), sh.slice(2, 4)];
    }
    if (n < 3) return null;
    return [[sh[0]], sh.slice(1)];
  }

  private startMgIntro() {
    const s = this.s;
    const ids = s.order;
    let teams: string[][];
    let def: MinigameDef;
    let pool: MinigameDef[];
    let modes: string[];
    let mode: string;
    if (s.settings.mgOnly) {
      // Testmodus: gewähltes Spiel oder alle (der gewählten Kategorie) der Reihe nach
      const cat = s.settings.mgCat || '';
      const all = MINIGAMES.filter((m) => (!m.needsTwoTeams || ids.length >= 2) && fitsPlayers(m, ids.length));
      const inCat = cat ? all.filter((m) => slotsOf(m).includes(cat)) : all;
      const list = inCat.length ? inCat : all;
      def = (s.settings.mgPick && MG_BY_ID[s.settings.mgPick]) || list[(s.round - 1) % list.length];
      const fixed = cat ? this.teamsForSlot(cat) : null;
      teams = fixed ?? this.teamsFor(def);
      pool = s.settings.mgPick ? [def] : list;
      modes = [
        fixed
          ? SLOT_LABEL[cat as Slot]
          : modeLabel(catOfTeams(teams, teams.flat().length), teams.flat().length, s.settings.mode === 'teams' && teams.length === 2 && ids.length > 2),
      ];
      mode = modes[0];
    } else if (s.settings.mode === 'teams') {
      // Team-Modus: immer Team gegen Team
      teams = [ids.filter((i) => s.players[i].team === 0), ids.filter((i) => s.players[i].team === 1)];
      def = chooseMinigame('any', teams, s.lastGames, this.rng);
      pool = minigamePool('any', teams);
      modes = ['Team gegen Team'];
      mode = modes[0];
    } else {
      // Erstes Slot-Rad: der Modus. Was öfter auf dem Rad steht, kommt auch öfter:
      // zu viert ist die Hälfte „Jeder gegen jeden“, zu dritt 60 %.
      const n = ids.length;
      const cats: MgCat[] = n >= 4 ? ['ffa', 'ffa', '2v2', '1v3'] : n === 3 ? ['ffa', 'ffa', 'ffa', '1v3', '1v3'] : ['ffa'];
      const cat = this.rng.pick(cats);
      teams = this.splitTeams(cat);
      def = chooseMinigame(cat, teams, s.lastGames, this.rng);
      pool = minigamePool(cat, teams);
      modes = cats.map((c) => modeLabel(c, n, false));
      mode = modeLabel(cat, n, false);
    }
    s.lastGames = [def.id, ...s.lastGames].slice(0, 3);
    const ready = this.botsOf(teams);
    this.setPhase({ k: 'mgIntro', game: def.id, teams, ready, pool: wheelPool(pool, def, this.rng), modes, mode });
  }

  /**
   * Teams zum gezogenen Modus. Die Feldfarben (blau/rot) entscheiden mit, wenn sie passen:
   * Bei 1 gegen 3 spielt bevorzugt allein, wer als Einziger auf seiner Farbe steht.
   */
  private splitTeams(cat: MgCat): string[][] {
    const s = this.s;
    const ids = [...s.order];
    if (cat === 'ffa') return ids.map((i) => [i]);
    const blue = ids.filter((i) => s.players[i].color === 'blue');
    const red = ids.filter((i) => s.players[i].color === 'red');
    const colored = blue.length + red.length === ids.length;
    if (cat === '2v2') {
      if (colored && blue.length === 2) return [blue, red];
      const sh = this.rng.shuffle(ids);
      return [sh.slice(0, 2), sh.slice(2)];
    }
    // 1 gegen den Rest
    if (colored && (blue.length === 1 || red.length === 1)) return blue.length === 1 ? [blue, red] : [red, blue];
    const solo = this.rng.pick(ids);
    return [[solo], ids.filter((i) => i !== solo)];
  }

  private startDuel(pid: string, opp: string) {
    const ph = this.s.phase;
    if (ph.k !== 'duel' || ph.pid !== pid || !this.s.players[opp]) return;
    const teams = [[pid], [opp]];
    const pool = minigamePool('ffa', teams);
    const fresh = pool.filter((m) => !this.s.lastGames.includes(m.id));
    const def = this.rng.pick(fresh.length ? fresh : pool);
    const ready = this.botsOf(teams);
    this.setPhase({ k: 'mgIntro', game: def.id, teams, ready, pool: wheelPool(pool, def, this.rng), modes: ['Duell'], mode: 'Duell', duel: ph.stake, trophy: ph.trophy });
  }

  private checkReady() {
    const ph = this.s.phase;
    if (ph.k !== 'mgIntro' || !this.wheelDone) return;
    const all = () => ph.teams.flat().every((i) => ph.ready.includes(i) || (this.botLike(i) && !this.justLeft.has(i)));
    // Kurz warten; wer in der Zwischenzeit doch noch üben will, hält den Start an
    if (all()) this.after(600, () => this.s.phase === ph && all() && this.startMg());
  }

  /** Wer gerade erst weg ist, bekommt etwas Zeit zum Zurückkommen, dann springt der Bot ein */
  private waitAway(pid: string) {
    this.after(T.mgAway, () => {
      if (this.justLeft.delete(pid)) this.checkReady();
    });
  }

  /** Bots sind immer bereit. Wer nur weg ist, tippt nach dem Zurückkommen selbst auf „Bereit“ */
  private botsOf(teams: string[][]) {
    return teams.flat().filter((i) => this.s.players[i]?.bot);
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
      duel: ph.duel,
      trophy: ph.trophy,
    });
  }

  private diffOf(id: string): Difficulty {
    const p = this.s.players[id];
    return p?.bot ? p.diff : 'medium';
  }

  private prepareMg() {
    const ph = this.s.phase;
    if (ph.k !== 'mgPlay') return;
    const def = MG_BY_ID[ph.game];
    const ids = ph.teams.flat();
    this.botScores = {};
    this.scoreAt = {};
    this.liveElapsed = 0;
    this.mgStartAt = this.sched.now?.() ?? null;
    this.rt = null;
    this.rtInputs = {};
    if (def.rt) {
      // Echtzeit: der Host rechnet die Physik und schickt Schnappschüsse
      const diffs = Object.fromEntries(ids.map((i) => [i, this.diffOf(i)]));
      const sim = def.rt(ph.teams, makeRng(ph.seed), diffs, def.duration);
      const dtMs = 1000 / RT_HZ;
      const clock = this.sched.now?.bind(this.sched);
      let acc = 0;
      let last = clock?.() ?? 0;
      const tick = () => {
        if (this.rt !== sim) return;
        const bots = new Set(ids.filter((i) => this.botLike(i)));
        // Auch wenn das Gerät mal hängt, läuft die Spielzeit richtig weiter (feste Physik-Schritte)
        let steps = 1;
        if (clock) {
          const now = clock();
          acc += Math.min(250, now - last);
          last = now;
          steps = Math.min(6, Math.floor(acc / dtMs));
          acc -= steps * dtMs;
        }
        for (let i = 0; i < steps && !sim.done(); i++) sim.step(dtMs / 1000, this.rtInputs, bots);
        const snap = sim.snap();
        for (const l of this.rtListeners) l(snap);
        if (sim.done()) this.after(1200, () => this.finishMg());
        else this.after(dtMs, tick);
      };
      // Schon während des Countdowns die Startaufstellung zeigen (mehrmals, falls ein Handy später zuhört).
      // Die Spielzeit dieser Bilder ist negativ, damit die Uhr-Abgleichung danach stimmt.
      const pre = sim.snap();
      for (let k = 0; k < COUNTDOWN_MS; k += 500)
        this.after(k, () => {
          if (this.s.phase !== ph || this.rt) return;
          for (const l of this.rtListeners) l({ ...pre, t: k - COUNTDOWN_MS });
        });
      this.after(COUNTDOWN_MS, () => {
        this.rt = sim;
        last = clock?.() ?? 0;
        for (const l of this.rtListeners) l(sim.snap());
        this.after(dtMs, tick);
      });
      return;
    }
    for (const id of ids) {
      if (this.botLike(id) && !def.live)
        this.botScores[id] = this.botResult(def, id, ph);
    }
    ph.bots = { ...this.botScores };
    this.emit();
    const total = COUNTDOWN_MS + def.duration;
    if (def.live) {
      const tick = () => {
        this.liveElapsed += T.liveTick;
        if (this.liveElapsed > COUNTDOWN_MS) {
          for (const id of ids) {
            if (!this.botLike(id)) continue;
            ph.live[id] = (ph.live[id] ?? 0) + def.botTick!(this.diffOf(id), this.rng, T.liveTick);
          }
        }
        this.emit();
        if (this.liveElapsed < total) this.after(T.liveTick, tick);
      };
      this.after(T.liveTick, tick);
    }
    const noHumans = ids.every((i) => this.botLike(i));
    this.after(noHumans ? total : total + T.mgGrace, () => this.finishMg());
  }

  private checkMgDone() {
    const ph = this.s.phase;
    if (ph.k !== 'mgPlay' || this.rt) return;
    if (!ph.teams.flat().every((i) => this.botLike(i) || i in ph.scores)) return;
    // Kurz durchatmen, und Bots, die laut Anzeige noch spielen, erst fertig werden lassen
    let wait = T.mgDoneHold;
    const def = MG_BY_ID[ph.game];
    const now = this.sched.now?.();
    if ((def.botLive || def.botTrace) && now !== undefined && this.mgStartAt !== null) {
      const el = now - this.mgStartAt - COUNTDOWN_MS;
      for (const id of ph.teams.flat()) {
        const b = ph.bots?.[id];
        if (b === undefined || !this.botLike(id)) continue;
        wait = Math.max(wait, this.botFin(def, ph, id) - el + 900);
      }
      // Wettlauf: nach der Frist ist für alle Schluss
      const cut = this.raceCut(ph, def);
      if (cut !== null) wait = Math.min(wait, Math.max(T.mgDoneHold, cut - el + 900));
    }
    this.after(Math.min(wait, def.duration), () => this.finishMg());
  }

  /** Ergebnis eines Bots: wirklich durchgespielt (Verlauf), sonst nach Seed oder zufällig nach Stufe */
  private botResult(def: MinigameDef, id: string, ph: Extract<Phase, { k: 'mgPlay' }>) {
    const tr = this.botTrace(def, id, ph.seed);
    if (tr) return tr.score;
    return def.botRun ? def.botRun(this.diffOf(id), ph.seed, id, ph.teams, this.s.players) : def.bot(this.diffOf(id), this.rng);
  }

  private botTrace(def: MinigameDef, id: string, seed: number) {
    return def.botTrace ? botTraceOf(def.id, def.botTrace, this.diffOf(id), seed, id) : null;
  }

  /** Bot-Stand nach ms Spielzeit */
  private botAt(def: MinigameDef, ph: Extract<Phase, { k: 'mgPlay' }>, id: string, ms: number) {
    const tr = this.botTrace(def, id, ph.seed);
    if (tr) return traceAt(tr, ms);
    return def.botLive ? def.botLive(this.botScores[id], ms) : this.botScores[id];
  }

  /** Wann (ms Spielzeit) ein Bot laut seinem Zwischenstand fertig ist */
  private botFin(def: MinigameDef, ph: Extract<Phase, { k: 'mgPlay' }>, id: string) {
    const tr = this.botTrace(def, id, ph.seed);
    if (tr) return Math.min(def.duration, tr.fin);
    const b = this.botScores[id] ?? ph.bots?.[id] ?? 0;
    if (!def.botLive) return def.duration;
    for (let ms = 0; ms <= def.duration; ms += 200) if (def.botLive(b, ms) === b) return ms;
    return def.duration;
  }

  /** Wettlauf-Spiele: Ende der Frist (ms Spielzeit) = erster Fertiger + def.race, sonst null */
  private raceCut(ph: Extract<Phase, { k: 'mgPlay' }>, def: MinigameDef): number | null {
    if (!def.race) return null;
    let first = Infinity;
    for (const id of ph.teams.flat()) {
      if (id in this.scoreAt) first = Math.min(first, this.scoreAt[id]);
      else if (this.botLike(id) && ph.bots?.[id] !== undefined) {
        const f = this.botFin(def, ph, id);
        if (f < def.duration) first = Math.min(first, f);
      }
    }
    return Number.isFinite(first) ? first + def.race : null;
  }

  private finishMg() {
    const ph = this.s.phase;
    if (ph.k !== 'mgPlay') return;
    const def = MG_BY_ID[ph.game];
    let scores = { ...ph.scores };
    const total = COUNTDOWN_MS + def.duration;
    if (def.rt) {
      scores = this.rt ? this.rt.scores() : {};
      this.rt = null;
    }
    for (const id of ph.teams.flat()) {
      if (id in scores) continue;
      // War zwischendurch weg und kam zurück: der Ersatz-Bot hat schon gespielt, sein Wert zählt
      if (!this.botLike(id) && !def.live && id in this.botScores) {
        scores[id] = this.botScores[id];
        continue;
      }
      if (!this.botLike(id)) continue; // fehlt -> schlechteste Wertung
      if (def.live) {
        const rest = Math.max(0, total - Math.max(COUNTDOWN_MS, this.liveElapsed));
        let v = ph.live[id] ?? 0;
        if (rest > 0) v += def.botTick!(this.diffOf(id), this.rng, rest);
        scores[id] = Math.round(v);
      } else {
        scores[id] = this.botScores[id] ?? def.worst;
        // Wettlauf: wer bis zum Ende der Frist nicht fertig war, bekommt seinen Zwischenstand
        const cut = this.raceCut(ph, def);
        if (cut !== null && (def.botLive || def.botTrace) && id in this.botScores && this.botFin(def, ph, id) > cut) scores[id] = this.botAt(def, ph, id, cut);
      }
    }
    if (def.settle) scores = def.settle(scores, ph.teams, (id) => this.botLike(id));
    const out = evaluate(def, ph.teams, scores);
    let rewards = out.rewards;
    let trophyMove: { from: string; to: string } | undefined;
    if (ph.duel) {
      // Duell: Der Sieger nimmt dem Verlierer den Einsatz ab (Pokal, sonst Konfetti)
      rewards = {};
      if (out.winners.length === 1) {
        const w = this.s.players[out.winners[0]];
        const l = this.s.players[ph.teams.flat().find((i) => i !== w.id)!];
        if (ph.trophy && l.trophies > 0) {
          l.trophies--;
          w.trophies++;
          trophyMove = { from: l.id, to: w.id };
          this.fx('trophy', w.id, 1, '+1 Pokal');
        } else {
          const n = -this.gain(l, -ph.duel);
          this.gain(w, n);
          rewards[w.id] = n;
          rewards[l.id] = -n;
        }
      }
    } else for (const [pid, n] of Object.entries(rewards)) if (n) this.gain(this.s.players[pid], n);
    for (const pid of out.winners) {
      this.s.players[pid].stats.mgWins++;
      if (ph.duel) this.s.players[pid].stats.duelWins++;
    }
    this.setPhase({
      k: 'mgResult',
      game: ph.game,
      seed: ph.seed,
      teams: ph.teams,
      scores,
      winners: out.winners,
      rewards,
      duel: ph.duel,
      trophy: ph.trophy,
      trophyMove,
    });
  }

  /** Verbundene menschliche Spieler */
  private humansOn() {
    return Object.values(this.s.players)
      .filter((p) => !p.bot && p.connected)
      .map((p) => p.id);
  }

  /** Darf `from` die Textbox von `pid` wegtippen? Der Spieler selbst; bei Bots jeder Mensch; der Fernseher immer */
  private mayOk(pid: string, from: string | null, isHost: boolean) {
    if (from === null) return isHost;
    if (from === pid) return true;
    return this.botLike(pid) && this.humansOn().includes(from);
  }

  private ok(from: string | null, isHost: boolean) {
    const ph = this.s.phase;
    if (ph.k === 'event' && ph.stage !== 'announce') {
      if (this.mayOk(ph.pid, from, isHost)) this.afterEvent();
    } else if (ph.k === 'trophy' && !ph.canBuy) {
      if (this.mayOk(ph.pid, from, isHost)) this.resolveTrophy(false);
    } else if (ph.k === 'show') {
      if (from === null) {
        // Der Fernseher führt die Eröffnung vor und meldet, wenn sie zu Ende ist
        if (isHost) this.setPhase({ k: 'roundIntro' });
        return;
      }
      const ok = (ph.ok ??= []);
      if (!this.humansOn().includes(from) || ok.includes(from)) return;
      ok.push(from);
      this.emit();
      this.showCheckOk();
    } else if (ph.k === 'mgResult') {
      if (from === null) {
        if (isHost) this.mgNext();
        return;
      }
      const ok = (ph.ok ??= []);
      if (!this.humansOn().includes(from) || ok.includes(from)) return;
      ok.push(from);
      this.emit();
      this.mgCheckOk();
    }
  }

  /** Eröffnung: weiter, sobald alle Menschen fertig geschaut (oder übersprungen) haben */
  private showCheckOk() {
    const ph = this.s.phase;
    if (ph.k !== 'show') return;
    if (this.humansOn().every((h) => ph.ok?.includes(h))) this.setPhase({ k: 'roundIntro' });
  }

  private mgCheckOk() {
    const ph = this.s.phase;
    if (ph.k !== 'mgResult') return;
    const ok = ph.ok ?? [];
    if (this.humansOn().every((h) => ok.includes(h))) this.mgNext();
  }

  private mgStepId = 0;
  /** Ergebnis -> Zwischenstand -> weiter */
  private mgNext() {
    const ph = this.s.phase;
    if (ph.k !== 'mgResult') return;
    if (ph.step === 'stand') {
      this.afterMg(ph.duel);
      return;
    }
    ph.step = 'stand';
    ph.ok = [];
    this.emit();
    this.mgFallback();
  }

  private mgFallback() {
    const id = ++this.mgStepId;
    this.after(T.afkRead, () => {
      if (id === this.mgStepId) this.mgNext();
    });
  }

  private afterMg(duel?: number) {
    if (duel) this.endTurn();
    else this.nextRound();
  }

  private nextRound() {
    this.s.round++;
    if (this.s.trophyBack && this.s.round >= this.s.trophyBack) {
      this.s.trophyBack = undefined;
      this.fx('info', null, 0, 'Ein neuer Pokal steht auf der Torte!');
    }
    if (this.s.round > this.s.settings.rounds) this.startFinal();
    else if (this.s.settings.mgOnly) this.startMgIntro();
    else this.setPhase({ k: 'roundIntro' });
  }

  // ---------- Finale ----------

  private startFinal() {
    const id = this.s.bonus ?? 'mgWins';
    const { pid, tie } = bonusWinner(this.s, id);
    if (pid) {
      this.s.players[pid].trophies++;
      this.fx('trophy', pid, 1, 'Bonus-Pokal!');
    }
    const text = `Für ${BONUS[id].text}.${tie ? ' Gleichstand: Der Pokal geht an die Figur, die weiter hinten liegt.' : ''}`;
    this.setPhase({ k: 'final', awards: [{ title: BONUS[id].title, text, pids: pid ? [pid] : [] }] });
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

/** Spiele fürs Glücksrad: das gewählte plus bis zu 5 weitere, gemischt */
function wheelPool(pool: MinigameDef[], def: MinigameDef, rng: Rng): string[] {
  const others = rng.shuffle(pool.filter((m) => m.id !== def.id)).slice(0, 5);
  return rng.shuffle([def, ...others]).map((m) => m.id);
}

const newStats = (): PlayerStats => ({ mgWins: 0, confettiEarned: 0, events: 0, reds: 0, duelWins: 0, steps: 0 });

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
    stats: newStats(),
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

export { TROPHY_PRICE };

/** Anzeige-Name eines Modus auf dem Slot-Rad */
export function modeLabel(cat: MgCat, players: number, teams: boolean) {
  if (teams) return 'Team gegen Team';
  if (cat === 'ffa') return players === 2 ? '1 gegen 1' : 'Jeder gegen jeden';
  if (cat === '2v2') return '2 gegen 2';
  return players === 3 ? '1 gegen 2' : '1 gegen 3';
}
