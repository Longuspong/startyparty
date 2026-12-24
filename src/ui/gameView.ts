import { unitHtml } from '../minigames/rtChips';
import { botDiff, botTraceOf, traceAt } from '../minigames/botTrace';
import { cookieBot, cookieShape, cookieSvg, decodeLines, type Pt } from '../minigames/cookieShapes';
import { artImg, artUrl, charFig, charHead } from '../art/img';
import { BOARD, distance, reach } from '../core/board';
import { BONUS, bonusValue } from '../core/bonus';
import { foes, trapOk } from '../core/bots';
import { CHAR_BY_ID, ITEMS } from '../core/chars';
import { visibleTo } from '../core/secret';
import { BEE_LOOT, BEE_PRICE, BEE_SNACK, CHERRY_FINE, CHERRY_MAX, CHERRY_PRICE, FERRY_PRICE, MAX_ITEMS, RUSH_MS, SECRET_ITEMS, SHOP, SHOPKEEPER, TROPHY_PRICE, type Action, type GameState, type ItemId, type Player } from '../core/types';
import { COUNTDOWN_MS, MG_BY_ID, catOfTeams, fmtScore } from '../minigames/defs';
import { RtDelay } from '../net/delay';
import { RT_HZ, cleanInput, type RtInput, type RtSnap } from '../minigames/rt/types';
import { makeRng } from '../core/rng';
import { MG_UI } from '../minigames';
import { worldOf } from '../minigames/worlds';
import type { MgRun } from '../minigames/types';
import { BoardView3D } from '../three/boardView3d';
import { $, el, esc, vibrate } from './dom';
import { ICON } from './icons';
import { LINES, gameQuip, type Occasion } from './lines';
import { mister } from './mister';
import { hash } from './hash';
import { Moderator, type Fact } from './moderator';
import { stepsHtml } from './rules';
import { sfx } from './sfx';
import { Show, rain, showOnTv, stageHtml } from './show';

export interface ViewCtx {
  me: string | null;
  /** Dieses Gerät hält das Spiel (Host oder Solo) */
  isHost: boolean;
  /** Dieses Gerät ist nur Spielbrett (TV) */
  isTv: boolean;
  /** Handy als reiner Controller (TV-Modus beim Mitspieler) */
  controller: boolean;
  /** Verbunden, aber ohne eigenen Platz: schaut nur zu */
  guest: boolean;
  send: (a: Action) => void;
  /** Eigenen Minispiel-Stand an Zuschauer schicken */
  mirror: (d: unknown) => void;
  toast: (t: string) => void;
}

const CAT_LABEL = { ffa: 'Jeder gegen jeden', '2v2': '2 gegen 2', '1v3': 'Einer gegen alle' } as const;

/** Einsatz eines Duells in Worten */
function stakeText(ph: { stake: number; trophy?: boolean }) {
  return ph.trophy ? 'Wer gewinnt, nimmt dem anderen einen Pokal ab (hat er keinen: 20 Konfetti)' : `Wer gewinnt, bekommt bis zu ${ph.stake} Konfetti vom anderen`;
}

export class GameView {
  root: HTMLElement;
  private board: BoardView3D;
  private players: HTMLElement;
  private panel: HTMLElement;
  private overlay: HTMLElement;
  private full: HTMLElement;
  private pill: HTMLElement;
  private bonusPill: HTMLElement;
  private mk = new Moderator();
  private show: Show | null = null;
  private ro: ResizeObserver;
  private keys = { panel: '', overlay: '', full: '' };
  /** Seit wann (Uhr dieses Geräts) der Countdown nach dem Drängeln läuft */
  private rushAt = 0;
  private lastFx = -1;
  private lastPhase = '';
  private lastPos: Record<string, number> = {};
  private run: { seed: number; stop: () => void } | null = null;
  /** Wann das aktuelle Minispiel für alle losging (performance.now) */
  private playStart = 0;
  private rtBuf: { at: number; s: RtSnap }[] = [];
  private rtDelay = new RtDelay();
  private introKey = '';
  private wheelTimer: ReturnType<typeof setTimeout> | null = null;
  private s!: GameState;

  constructor(
    parent: HTMLElement,
    private v: ViewCtx,
  ) {
    this.root = el('div', 'game' + (v.controller ? ' controller' : ''));
    this.root.innerHTML = `<div class="boardwrap"></div><div class="hud"><div class="players"></div><div class="pills"><span class="pill roundpill"></span><button class="pill bonuspill" data-act="bonus" hidden></button></div></div><div class="panel"></div>`;
    this.root.append(this.mk.el);
    parent.append(this.root);
    this.overlay = el('div', 'overlay');
    this.full = el('div', 'full');
    this.full.hidden = true;
    parent.append(this.overlay, this.full);
    this.players = $('.players', this.root)!;
    this.panel = $('.panel', this.root)!;
    this.pill = $('.roundpill', this.root)!;
    this.bonusPill = $('.bonuspill', this.root)!;
    this.board = new BoardView3D($('.boardwrap', this.root)!);
    this.board.onChoose = (to) => {
      const ph = this.s.phase;
      if (ph.k === 'branch' && ph.pid === v.me) v.send({ t: 'branch', to });
    };
    // Die Kamera richtet sich nach dem Stück Brett, das zwischen Spielermarken und Bedienfeld frei bleibt
    const hud = $('.hud', this.root)!;
    const fit = () => {
      const side = getComputedStyle(this.root).getPropertyValue('--side').trim() === '1';
      this.root.style.setProperty('--pb', `${side ? 0 : this.panel.offsetHeight}px`);
      // Mister Konfetti steht unter dem Bedienfeld: Ist es hoch, macht er sich klein
      const below = this.root.clientHeight - this.panel.offsetTop - this.panel.offsetHeight;
      this.root.classList.toggle('mkslim', side && below < 330);
      this.root.classList.toggle('mknone', side && below < 132);
      if (side) this.board.setInsets(0, 0, hud.offsetWidth, this.panel.offsetWidth + 26);
      else this.board.setInsets(hud.offsetHeight, this.panel.offsetHeight);
    };
    this.ro = new ResizeObserver(fit);
    this.ro.observe(hud);
    this.ro.observe(this.panel);
    this.ro.observe(this.root);
    hud.addEventListener('click', (e) => this.onClick(e));
    this.panel.addEventListener('click', (e) => this.onClick(e));
    this.holdToShake();
    this.overlay.addEventListener('click', (e) => this.onClick(e));
    this.full.addEventListener('click', (e) => this.onClick(e));
  }

  private shaking: { at: number; id: number; timer: ReturnType<typeof setInterval> } | null = null;
  private thrown = 0;
  private onLift: (e: PointerEvent) => void = () => {};

  /** Würfeln: Knopf halten schüttelt den Würfel, loslassen wirft ihn. Kurz antippen geht genauso. */
  private holdToShake() {
    const stop = (e: PointerEvent, roll: boolean) => {
      const h = this.shaking;
      if (!h || h.id !== e.pointerId) return;
      clearInterval(h.timer);
      this.shaking = null;
      this.panel.querySelector('.rollbtn')?.classList.remove('held');
      if (this.s.phase.k !== 'turn' || this.s.phase.pid !== this.v.me) return;
      if (!roll) return this.v.send({ t: 'shake', on: false });
      this.thrown = performance.now();
      vibrate(60);
      this.v.send({ t: 'roll', power: Math.min(1, (this.thrown - h.at) / 1300) });
    };
    this.panel.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.rollbtn');
      if (!b || this.shaking || e.button) return;
      b.setPointerCapture(e.pointerId);
      b.classList.add('held');
      const at = performance.now();
      this.shaking = { at, id: e.pointerId, timer: setInterval(() => vibrate(8 + Math.min(20, (performance.now() - at) / 60)), 110) };
      vibrate(12);
      this.v.send({ t: 'shake', on: true });
    });
    // Am Fenster statt am Knopf: Loslassen zählt auch neben dem Knopf
    this.onLift = (e) => stop(e, e.type === 'pointerup');
    addEventListener('pointerup', this.onLift);
    addEventListener('pointercancel', this.onLift);
    this.panel.addEventListener('contextmenu', (e) => (e.target as HTMLElement).closest('.rollbtn') && e.preventDefault());
  }

  /** Echtzeit-Schnappschuss vom Host */
  /** Spiegel-Stände der Mitspieler (zum Zuschauen) */
  private mirrors = new Map<string, { d: unknown; at: number }>();
  onMirror(pid: string, d: unknown) {
    this.mirrors.set(pid, { d, at: performance.now() });
  }

  onRt(snap: RtSnap) {
    const at = performance.now();
    this.rtDelay.push(at, snap.t);
    this.rtBuf.push({ at, s: snap });
    if (this.rtBuf.length > 40) this.rtBuf.shift();
  }

  destroy() {
    removeEventListener('pointerup', this.onLift);
    removeEventListener('pointercancel', this.onLift);
    if (this.shaking) clearInterval(this.shaking.timer);
    if (this.landT) clearTimeout(this.landT);
    document.body.classList.remove('fullon');
    this.stopRun();
    if (this.wheelTimer) clearTimeout(this.wheelTimer);
    if (this.idleT) clearTimeout(this.idleT);
    this.show?.destroy();
    this.mk.destroy();
    this.ro.disconnect();
    this.board.destroy();
    this.root.remove();
    this.overlay.remove();
    this.full.remove();
  }

  private onClick(e: Event) {
    const b = (e.target as Element).closest('[data-act]') as HTMLElement | null;
    if (!b) return;
    const act = b.dataset.act!;
    // Schnelles Tippen beim Üben oder auf „Zeig her!“ soll nicht versehentlich „Bereit“ treffen
    if (act === 'ready' && performance.now() < this.armAt) return;
    sfx.tap();
    // Nach dem Loslassen kommt noch ein Klick hinterher: Der zählt nicht doppelt (Tastatur und Startwürfeln schon)
    if (act === 'roll') {
      if (performance.now() - this.thrown > 700) this.v.send({ t: 'roll' });
    }
    else if (act === 'item') this.pickItem(b.dataset.item as ItemId);
    else if (act === 'itch') {
      this.aim = null;
      if (b.dataset.pid) this.v.send({ t: 'item', item: 'itch', pid: b.dataset.pid });
      else this.renderPanel(this.s);
    } else if (act === 'pack') this.pack(b.dataset.item as ItemId);
    else if (act === 'branch') this.v.send({ t: 'branch', to: Number(b.dataset.to) });
    else if (act === 'buy') this.v.send({ t: 'buy', yes: b.dataset.yes === '1' });
    else if (act === 'duel') this.v.send({ t: 'duel', pid: b.dataset.pid! });
    else if (act === 'shop') {
      this.v.send({ t: 'shop', items: [...this.bag] });
      this.bag.clear();
    }
    else if (act === 'hurry') this.v.send({ t: 'hurry' });
    else if (act === 'ferry') this.v.send({ t: 'ferry', yes: b.dataset.yes === '1' });
    else if (act === 'plant') this.v.send({ t: 'plant', yes: b.dataset.yes === '1' });
    else if (act === 'map') this.toggleMap();
    else if (act === 'job') {
      this.job = (b.dataset.what || null) as typeof this.job;
      this.renderPanel(this.s);
    } else if (act === 'bee') {
      this.v.send({ t: 'bee', pid: b.dataset.pid || null, what: this.job ?? undefined });
      this.job = null;
    }
    else if (act === 'ready') this.v.send({ t: 'ready' });
    else if (act === 'practice') this.startPractice();
    else if (act === 'skip') this.v.send({ t: 'skip' });
    else if (act === 'ok') this.v.send({ t: 'ok' });
    else if (act === 'lobby') this.v.send({ t: 'lobby' });
    else if (act === 'menu') dispatchEvent(new CustomEvent('sp-menu'));
    else if (act === 'reveal') this.revealRules();
    else if (act === 'bonus' && this.s.bonus) {
      const b = BONUS[this.s.bonus];
      this.mk.fact({ title: `Bonus-Pokal: ${b.title}`, text: b.rule, mood: 'talk', pose: 'point', tone: 'violet' });
      setTimeout(() => this.announce(this.s, true), 5000);
    }
  }

  /** Einkaufstüte im Souvenirladen (jedes Teil höchstens einmal) */
  private bag = new Set<ItemId>();
  /** Was die Schummelhummel klauen soll, solange das Opfer noch fehlt */
  private job: 'trophy' | 'confetti' | null = null;
  /** Juckpulver in der Hand: jetzt das Opfer antippen */
  private aim: 'itch' | null = null;

  private pack(item: ItemId) {
    if (!this.bag.delete(item)) this.bag.add(item);
    this.renderPanel(this.s);
  }

  private pickItem(item: ItemId) {
    if (item === 'itch') {
      this.aim = 'itch';
      this.renderPanel(this.s);
      return;
    }
    this.v.send({ t: 'item', item });
    if (item === 'whoopee' || item === 'gum') this.v.toast(`Psst: ${ITEMS[item].name} liegt. Nur du siehst es.`);
  }

  /** Neues Päckchen gefunden: Was drin ist, erfährt nur der Besitzer */
  private hadItems: ItemId[] | null = null;
  private peek(s: GameState) {
    const mine = this.v.me ? s.players[this.v.me]?.items : null;
    const had = this.hadItems;
    this.hadItems = mine ? [...mine] : null;
    if (!mine || !had || s.phase.k !== 'event' || mine.length <= had.length) return;
    const it = mine.at(-1)!;
    if (SECRET_ITEMS.includes(it)) this.v.toast(`Psst, nur für dich: ${ITEMS[it].name}!`);
  }

  update(full: GameState) {
    // Geheime Fallen und fremde Päckchen kommen gar nicht erst in die Anzeige
    const s = visibleTo(full, this.v.me);
    this.s = s;
    this.peek(s);
    this.landing(s);
    if (s.phase.k !== 'shop') this.bag.clear();
    if (s.phase.k !== 'bee') this.job = null;
    if (s.phase.k !== 'turn') this.aim = null;
    // Übung endet, sobald es wirklich losgeht
    if (this.practice && s.phase.k !== 'mgIntro') this.stopPractice();
    const ph = s.phase;
    const me = this.v.me;
    const n = s.order.length;
    this.players.style.setProperty('--n', String(n));
    // Spielerkarten
    const active = 'pid' in ph ? ph.pid : null;
    this.players.innerHTML = s.order.map((id) => this.pcard(s, s.players[id], id === active)).join('');
    this.board.update(s, me);
    const fin = s.round > s.settings.rounds - 3;
    this.pill.textContent = `${fin ? 'Endspurt:' : 'Runde'} ${Math.min(s.round, s.settings.rounds)} von ${s.settings.rounds}`;
    this.pill.classList.toggle('final', fin);
    // Bis zur Eröffnung weiß noch niemand, wofür es den Bonus-Pokal gibt
    const bonus = s.bonus && ph.k !== 'order' && ph.k !== 'show' ? BONUS[s.bonus].title : '';
    this.bonusPill.hidden = !bonus;
    if (bonus && this.bonusPill.dataset.b !== bonus) {
      this.bonusPill.dataset.b = bonus;
      this.bonusPill.innerHTML = `${artImg('cup_bonus')}<span>${esc(bonus)}</span>`;
      this.bonusPill.setAttribute('aria-label', `Bonus-Pokal: ${bonus}. Antippen für die Erklärung.`);
    }

    this.sounds(s);
    this.renderPanel(s);
    this.renderOverlay(s);
    this.renderFull(s);
    this.announce(s);
  }

  private pcard(s: GameState, p: Player, active: boolean) {
    const team = s.settings.mode === 'teams' ? ` t${p.team}` : '';
    return `<div class="pcard${active ? ' active' : ''}${team}" aria-label="${esc(p.name)}: ${p.trophies} Pokale, ${p.confetti} Konfetti">
      ${p.id === this.v.me ? '<span class="me">Du</span>' : ''}
      ${charHead(p.char)}
      <div class="nm">${esc(p.name)}</div>
      <div class="nums${p.confetti > 99 ? ' wide' : ''}"><span>${ICON.trophy}${p.trophies}</span><span>${ICON.confetti}${p.confetti}</span></div>
      ${!p.bot && !p.connected ? '<span class="off">weg</span>' : ''}
      <div class="items">${p.items.map((i) => `<i class="it-${i}"></i>`).join('')}${p.itch ? '<b>juckt</b>' : ''}</div>
    </div>`;
  }

  private orderRolls = 0;

  private name(id: string) {
    return id === this.v.me ? 'Du' : (this.s.players[id]?.name ?? '?');
  }

  private sounds(s: GameState) {
    const ph = s.phase;
    const key = ph.k + ('pid' in ph ? ph.pid : '') + (ph.k === 'order' && ph.ranking ? 'r' : '');
    const changed = key !== this.lastPhase;
    this.lastPhase = key;
    if (changed) {
      if (ph.k === 'turn') {
        if (ph.pid === this.v.me) {
          sfx.turn();
          vibrate([40, 60, 40]);
        }
      }
      if (ph.k === 'order' && ph.ranking) sfx.win();
      if (ph.k === 'bee' || (ph.k === 'event' && ph.kind === 'bee')) sfx.buzz();
      else if (ph.k === 'shop') sfx.item();
      else if (ph.k === 'ferry') sfx.go();
      else if (ph.k === 'plant') sfx.item();
      else if (ph.k === 'event' && ph.kind === 'whoopee') ph.stage === 'announce' ? setTimeout(sfx.whoopee, 700) : undefined;
      else if (ph.k === 'event' && ph.kind === 'gum') setTimeout(sfx.gum, 500);
      else if (ph.k === 'event' && ph.stage !== 'result') ph.tone === 'blue' ? sfx.plus() : ph.tone === 'red' ? sfx.minus() : sfx.item();
      if (ph.k === 'mgResult' && this.v.me && ph.winners.includes(this.v.me)) sfx.win();
      if (ph.k === 'over') sfx.win();
    }
    // Startwürfeln: jeder Wurf klappert
    const nRolls = ph.k === 'order' ? Object.values(ph.rolls).reduce((n, r) => n + r.length, 0) : 0;
    if (nRolls > this.orderRolls) sfx.dice();
    this.orderRolls = nRolls;
    for (const id of s.order) {
      const pos = s.players[id].pos;
      if (this.lastPos[id] !== undefined && this.lastPos[id] !== pos && ph.k === 'move') sfx.step();
      this.lastPos[id] = pos;
    }
    const maxFx = s.fx.at(-1)?.id ?? 0;
    if (this.lastFx < 0) this.lastFx = maxFx;
    for (const f of s.fx) {
      if (f.id <= this.lastFx) continue;
      const color = f.kind === 'trophy' ? '#ffd166' : f.kind === 'item' ? '#c9a2ff' : f.amount < 0 ? '#ff6b8b' : '#7dffb0';
      this.board.floatText(f.pid, s, f.text, color);
      if (f.kind === 'trophy') {
        sfx.trophy();
        if (f.pid === this.v.me) vibrate([60, 40, 120]);
      }
    }
    this.lastFx = maxFx;
  }

  // ---------- Aktionsleiste ----------

  private renderPanel(s: GameState) {
    const ph = s.phase;
    const me = this.v.me;
    const mine = 'pid' in ph && ph.pid === me;
    const p = me ? s.players[me] : undefined;
    const key = JSON.stringify([ph.k, 'pid' in ph ? ph.pid : '', ph.k === 'turn' ? [ph.usedItem, ph.dice, ph.max] : 0, p?.items, p?.confetti, p?.trophies, ph.k === 'move' ? ph.left : 0, ph.k === 'trophy' ? ph.canBuy : 0, ph.k === 'event' ? ph.text + ph.stage : '', ph.k === 'mgResult' ? ph.step : '', s.round, ph.k === 'duel' ? [ph.options, ph.spun] : 0, ph.k === 'ferry' ? ph.ride : 0, ph.k === 'order' ? [ph.need, ph.ranking, me ? ph.rolls[me] : 0] : 0, 'hurry' in ph ? ph.hurry : 0, this.mapOn, [...this.bag], this.job, this.aim, ph.k === 'turn' && !mine && ph.shake, this.landed]);
    if (key === this.keys.panel) return;
    this.keys.panel = key;
    let html = '';
    /** Nur Anzeige: kleine dunkle Marke, das Brett bleibt frei */
    const status = (t: string, sub = '') => `<div class="statuspill">${t}${sub ? `<small>${sub}</small>` : ''}</div>`;
    /** Überschrift über den Knöpfen */
    const ask = (t: string, sub = '') => `<div class="ask"><h3>${t}</h3>${sub ? `<p>${sub}</p>` : ''}</div>`;
    const btn = (label: string, act: string, data: string, cls: string) => `<button class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
    /** Konfetti jetzt und danach */
    const purse = (price: number) =>
      `<div class="purse"><span>${ICON.confetti}${p!.confetti}</span>${ICON.next}<span class="left">${ICON.confetti}${p!.confetti - price} bleiben dir</span></div>`;
    const who = (ids: string[], act: string, val: (q: Player) => string) =>
      `<div class="whos">${ids.map((o) => `<button class="who" data-act="${act}" data-pid="${o}">${charHead(s.players[o].char)}<b>${esc(s.players[o].name)}</b><span>${val(s.players[o])}</span></button>`).join('')}</div>`;
    const cups = (q: Player) => `${ICON.trophy}${q.trophies}`;
    const nm = 'pid' in ph ? esc(this.name(ph.pid)) : '';
    const you = 'pid' in ph && ph.pid === me;
    let ok = false;
    switch (ph.k) {
      case 'order': {
        const myTurn = !!me && ph.need.includes(me) && !this.v.isTv;
        const mine2 = me ? ph.rolls[me]?.at(-1) : undefined;
        html = myTurn
          ? ask(ph.tie ? 'Gleichstand! Nochmal würfeln' : 'Wer fängt an?', 'Die höchste Zahl beginnt.') + btn('Würfeln', 'roll', '', 'big pink huge')
          : ph.ranking
            ? status('Die Reihenfolge steht!')
            : status(mine2 ? `Du hast eine ${mine2}` : 'Startwürfeln …', ph.need.length ? `Warte auf ${ph.need.map((id) => esc(this.name(id))).join(', ')}` : '');
        break;
      }
      case 'show':
        html = status('Mister Konfetti hat das Wort');
        break;
      case 'roundIntro':
        html = '';
        break;
      case 'turn':
        if (mine) {
          const lay = trapOk(s, me!);
          const items =
            !ph.usedItem && p!.items.length
              ? `<div class="itemrow">${p!.items
                  .map((i) => {
                    // Der Regenschirm geht von allein auf, Fallen brauchen einen freien Platz
                    const off = i === 'umbrella' || ((i === 'whoopee' || i === 'gum') && !lay);
                    return this.itemCard(i, 'item', off && i !== 'umbrella' ? 'hier nicht' : ITEM_SHORT[i], off);
                  })
                  .join('')}</div>`
              : '';
          const extra = ph.dice > 1 ? 'Mit zwei Würfeln: 2 bis 12' : p!.itch ? 'Juckpulver! Dein Wurf zählt nur 1 bis 3.' : ph.max < 6 ? 'Mit dem Mini-Würfel: 1 bis 3' : ph.usedItem ? this.trophyHint(s, me!) : 'Erst ein Item?';
          if (this.aim === 'itch' && !ph.usedItem) html = ask('Wen soll es jucken?', 'Der nächste Wurf zählt dann nur 1 bis 3.') + who(foes(s, me!), 'itch', cups) + btn('Doch nicht', 'itch', 'data-pid=""', 'white');
          else html = ask('Du bist dran!', p!.items.length || ph.usedItem || p!.itch ? extra : this.trophyHint(s, me!)) + items + '<button class="btn big pink huge rollbtn" data-act="roll"><i></i><span>Würfeln</span><em>Halten zum Schütteln</em></button>';
        } else html = ph.shake ? status(`${nm} schüttelt …`, this.dream(s, ph)) : status(`${nm} ist dran`, this.dream(s, ph));
        break;
      case 'roll':
        html =
          ph.value === null || !this.landed
            ? status(you ? 'Du würfelst …' : `${nm} würfelt …`, this.dream(s, ph))
            : `<div class="rollplate"><b>${ph.value}</b><span>${ph.value === 1 ? 'Feld' : 'Felder'}<br>nach vorn</span></div>`;
        break;
      case 'move':
        html = ph.left > 0 ? status(you ? 'Du läufst' : `${nm} läuft`, `noch ${ph.left} ${ph.left === 1 ? 'Feld' : 'Felder'}`) : status(`${nm} ${you ? 'landest' : 'landet'} …`);
        break;
      case 'branch':
        html = mine
          ? ask('Welcher Weg?', BOARD.hint ? esc(BOARD.hint) : '') +
            `<div class="duo">${ph.options.map((o, i) => btn(esc(BOARD.spaces[o].label ?? 'Weg ' + (i + 1)), 'branch', `data-to="${o}"`, `big ${i ? 'pink' : 'blue'}`)).join('')}</div>`
          : status(`${nm} sucht sich einen Weg aus`);
        break;
      case 'trophy':
        if (mine && ph.canBuy)
          html = `<div class="ask mid"><h3 class="xl">Ein Pokal für dich?</h3></div>${purse(TROPHY_PRICE)}${btn(`Kaufen für ${TROPHY_PRICE}`, 'buy', 'data-yes="1"', 'big sun huge')}${btn('Lieber nicht', 'buy', 'data-yes="0"', 'white')}`;
        else if (mine) html = ask('Zu wenig Konfetti', `Ein Pokal kostet ${TROPHY_PRICE}, du hast ${p!.confetti}.`) + ((ok = true), OK_BTN);
        else html = status(`${nm} steht am Pokal`, ph.canBuy ? 'und überlegt' : 'hat aber zu wenig Konfetti') + (!ph.canBuy && this.mayOk(s, ph.pid) ? ((ok = true), OK_BTN) : '');
        break;
      case 'shop':
        if (mine) {
          const bag = SHOP.filter((o) => this.bag.has(o.item));
          const sum = bag.reduce((n, o) => n + o.price, 0);
          const room = MAX_ITEMS - p!.items.length - bag.length;
          html =
            ask('Was darf es sein?', 'Jedes Teil gibt es einmal. Souvenirs bleiben dein Geheimnis.') +
            `<div class="itemrow shoprow">${SHOP.map((o) => {
              const on = this.bag.has(o.item);
              return this.itemCard(o.item, 'pack', ITEM_SHORT[o.item], !on && (p!.confetti - sum < o.price || room <= 0), o.price, on);
            }).join('')}</div>` +
            (bag.length
              ? btn(`${bag.length === 1 ? 'Ein Teil' : `${bag.length} Teile`} kaufen<span class="cost">${ICON.confetti}${sum}</span>`, 'shop', '', 'big sun')
              : btn('Nichts kaufen, weiter', 'shop', '', 'white'));
        } else html = status(`${nm} stöbert im Souvenirladen`);
        break;
      case 'ferry': {
        const where = esc(BOARD.areas[BOARD.spaces[ph.to].area ?? 0]?.to ?? 'hinüber');
        if (ph.ride) html = status(`${you ? 'Du fährst' : `${nm} fährt`} mit der Fähre`, where);
        else if (mine)
          html =
            ask(`Mit der Fähre ${where}?`, ph.left > 0 ? `Danach läufst du noch ${ph.left} ${ph.left === 1 ? 'Feld' : 'Felder'}.` : '') +
            purse(FERRY_PRICE) +
            `<div class="duo">${btn(ph.left > 0 ? 'Weiterlaufen' : 'Nein danke', 'ferry', 'data-yes="0"', 'white')}${btn('Übersetzen!', 'ferry', 'data-yes="1"', 'blue')}</div>`;
        else html = status(`${nm} steht am Steg`, `Fähre ${where}?`);
        break;
      }
      case 'plant': {
        const n = Object.values(s.cherries ?? {}).filter((o) => o === ph.pid).length;
        html = mine
          ? ask('Schnapp-Kirsche pflanzen?', `Wer genau darauf landet, gibt dir einen Pokal${n ? ` (deine ${n + 1}. von ${CHERRY_MAX})` : ''}.`) +
            purse(CHERRY_PRICE) +
            `<div class="duo">${btn(ph.left > 0 ? 'Weiterlaufen' : 'Nein danke', 'plant', 'data-yes="0"', 'white')}${btn('Pflanzen!', 'plant', 'data-yes="1"', 'pink')}</div>`
          : status(`${nm} steht am Sahnetupfer`, 'und überlegt');
        break;
      }
      case 'bee': {
        const job = (what: 'trophy' | 'confetti', art: string, name: string, sub: string, price: number, off: boolean) =>
          `<button class="itemcard" data-act="job" data-what="${what}"${off ? ' disabled' : ''}>${art}<span><b>${name}</b>${sub}<em>${ICON.confetti}${price}</em></span></button>`;
        if (!mine) html = status(`${nm} flüstert mit der Schummelhummel`);
        else if (this.job === 'trophy') html = ask('Wem soll sie einen Pokal klauen?') + who(ph.options, 'bee', cups) + btn('Zurück', 'job', 'data-what=""', 'white');
        else if (this.job === 'confetti') html = ask('Wem soll sie Konfetti stibitzen?') + who(ph.loot, 'bee', (q) => `${ICON.confetti}${q.confetti}`) + btn('Zurück', 'job', 'data-what=""', 'white');
        else
          html =
            ask('„Pssst … was brauchst du?“', `Du hast ${p!.confetti} Konfetti.`) +
            `<div class="itemrow">${job('confetti', `<span class="mag">${ICON.confetti}</span>`, 'Konfetti stibitzen', `${BEE_LOOT[0]} bis ${BEE_LOOT[1]} Stück`, BEE_SNACK, !ph.loot.length || p!.confetti < BEE_SNACK)}${job('trophy', artImg('cup'), 'Pokal klauen', ph.options.length ? 'von jemandem mit mehr' : p!.confetti < BEE_PRICE ? 'zu wenig Konfetti' : 'gerade keiner zu holen', BEE_PRICE, !ph.options.length)}</div>` +
            btn('Nein danke, weiter', 'bee', 'data-pid=""', 'white');
        break;
      }
      case 'event':
        ok = ph.stage !== 'announce' && this.mayOk(s, ph.pid);
        html = (ph.quick || !ph.title ? status(esc(ph.text)) : '') + (ok ? OK_BTN : '');
        break;
      case 'duel':
        html = !ph.spun ? '' : mine ? ask('Wen forderst du heraus?', stakeText(ph)) + who(ph.options, 'duel', (q) => (ph.trophy ? cups(q) : `${ICON.confetti}${q.confetti}`)) : status(`${nm} sucht einen Gegner`);
        break;
      default:
        html = '';
    }
    // Entscheidungen ohne Zeitlimit: Wer dran ist, sieht den Countdown, sobald der Host drängelt; der Host den Knopf dazu
    if ('hurry' in ph && ph.k !== 'mgIntro') {
      const deciding = ph.k === 'order' ? !!me && ph.need.includes(me) : mine;
      if (deciding) html = this.rushBar(ph.hurry === 'on', 'Der Gastgeber drängelt!') + html;
      else html += this.rushBar(ph.hurry === 'on') + (this.v.isHost && ph.hurry === 'can' ? ((ok = true), HURRY_BTN) : '');
    }
    // Controller-Handy: Karte zum Selbst-Umschauen ein- und ausblenden
    if (this.v.guest) html = '<div class="statuspill ghosty">Du schaust zu</div>' + html;
    if (this.v.controller) html += `<button class="btn white mapToggle" data-act="map">${this.mapOn ? 'Karte zu' : 'Karte ansehen'}</button>`;
    this.panel.innerHTML = html;
    // Ohne etwas zum Entscheiden bleibt es eine kleine Marke statt eines ganzen Blatts
    this.panel.classList.toggle('sheet', /class="(ask|rush)/.test(html));
    this.panel.classList.toggle('oks', ok);
    this.root.classList.toggle('buying', ph.k === 'trophy' && ph.canBuy && mine);
  }

  /** Karte mit Bild, Name und Wirkung (price nur im Laden, on = liegt in der Tüte) */
  private itemCard(i: ItemId, act: string, sub: string, off = false, price?: number, on?: boolean) {
    return `<button class="itemcard${on ? ' on' : ''}" data-act="${act}" data-item="${i}"${off ? ' disabled' : ''}${on === undefined ? '' : ` aria-pressed="${on}"`} aria-label="${ITEMS[i].name}: ${ITEMS[i].text}">${artImg('item_' + i)}<span><b>${ITEMS[i].name}</b>${sub}${price ? `<em>${ICON.confetti}${price}</em>` : ''}</span></button>`;
  }

  /** Controller-Handy zeigt die Karte (wie im Handy-Modus, mit Selbst-Umschauen) */
  private mapOn = false;
  private toggleMap() {
    this.mapOn = !this.mapOn;
    this.root.classList.toggle('mapon', this.mapOn);
    this.renderPanel(this.s);
  }

  /** Countdown-Balken bei einer Entscheidung, wenn der Host drängelt (läuft auf jedem Gerät ab dem ersten Sehen) */
  private rushBar(on: boolean, label = '') {
    if (!on) {
      this.rushAt = 0;
      return '';
    }
    if (!this.rushAt) this.rushAt = performance.now();
    const gone = Math.min(RUSH_MS, performance.now() - this.rushAt);
    return `<div class="rush">${label ? `<b>${label}</b>` : ''}<div class="rushbar"><i style="animation-duration:${RUSH_MS}ms;animation-delay:-${Math.round(gone)}ms"></i></div></div>`;
  }

  /** Der Würfel kippelt noch: Die Zahl zeigen wir erst, wenn er liegt */
  private landed = false;
  private landing(s: GameState) {
    const up = s.phase.k === 'roll' && s.phase.value !== null;
    if (!up) this.landed = false;
    else if (!this.landed && !this.landT)
      this.landT = setTimeout(() => {
        this.landT = null;
        if (this.s.phase.k !== 'roll') return;
        this.landed = true;
        this.renderPanel(this.s);
        this.announce(this.s);
      }, 900);
  }
  private landT: ReturnType<typeof setTimeout> | null = null;

  /** Worum es bei diesem Wurf geht (für alle, die zuschauen) */
  private dream(s: GameState, ph: { pid: string; dice: number; max: number }) {
    const p = s.players[ph.pid];
    const hit = reach(BOARD, p.pos, ph.max * ph.dice).find((r) => r.id === s.trophyAt)?.n;
    if (hit && !s.trophyBack && p.confetti >= TROPHY_PRICE) return hit === ph.max * ph.dice ? `Nur mit einer ${hit} zum Pokal` : `Ab ${hit} geht es zum Pokal!`;
    const mine = Object.entries(s.traps ?? {}).find(([, t]) => t.by === this.v.me && t.by !== ph.pid);
    const trap = mine && reach(BOARD, p.pos, ph.max * ph.dice).find((r) => r.id === Number(mine[0]))?.n;
    if (trap) return mine[1].kind === 'gum' ? `Dein Kaugummi liegt ${trap} vor ${esc(p.name)}!` : `Mit ${trap} sitzt ${esc(p.name)} auf deinem Kissen!`;
    return '';
  }

  private trophyHint(s: GameState, me: string) {
    const p = s.players[me];
    if (s.trophyBack) return `Der nächste Pokal kommt in Runde ${s.trophyBack}.`;
    return p.confetti >= TROPHY_PRICE ? 'Für einen Pokal reicht es!' : `Noch ${TROPHY_PRICE - p.confetti} Konfetti bis zum Pokal.`;
  }

  // ---------- Mister Konfetti auf dem Brett ----------

  private said = '';

  /** Was gerade passiert, sagt Mister Konfetti an. Dazwischen macht er seine Sprüche. */
  private announce(s: GameState, again = false) {
    const ph = s.phase;
    if (this.v.controller || !this.full.hidden) {
      this.said = '';
      this.mk.fact(null);
      return;
    }
    const pid = 'pid' in ph ? ph.pid : '';
    const key = JSON.stringify([ph.k, pid, s.round, ph.k === 'event' ? [ph.text, ph.stage] : 0, ph.k === 'roll' && this.landed ? ph.value : 0, ph.k === 'order' ? [ph.tie, !!ph.ranking] : 0, ph.k === 'duel' ? ph.spun : 0, ph.k === 'ferry' ? ph.ride : 0]);
    if (key === this.said && !again) return;
    this.said = key;
    const nm = pid ? this.name(pid) : '';
    const you = pid === this.v.me;
    const mine = you && !!this.v.me;
    let f: Fact | null = null;
    let q: [Occasion, string?] | null = null;
    const seed = hash(`${s.code}${key}`);
    /** Zufälliger Satz für eine Ansage */
    const one = (o: Occasion) => LINES[o].t[Math.abs(seed) % LINES[o].t.length];
    // Gerade einen Pokal gekauft? (Die Phase selbst verrät es nicht)
    const cup = this.cupAt;
    this.cupAt = ph.k === 'trophy' ? { pid, n: s.players[pid].trophies } : null;
    if (cup && ph.k !== 'trophy' && s.players[cup.pid].trophies > cup.n) q = ['bought'];
    switch (ph.k) {
      case 'order':
        f = ph.ranking
          ? { title: `${this.name(ph.ranking[0])} ${ph.ranking[0] === this.v.me ? 'fängst' : 'fängt'} an!`, text: `Dann: ${ph.ranking.slice(1).map((id) => this.name(id)).join(', ')}.`, mood: 'laugh', pose: 'cheer' }
          : ph.tie
            ? { title: 'Gleichstand!', text: 'Wer dieselbe Zahl hat, würfelt nochmal.', mood: 'wow', pose: 'shrug', tone: 'red' }
            : { title: 'Wer fängt an?', text: 'Alle würfeln. Die höchste Zahl beginnt.', mood: 'happy', pose: 'hello' };
        break;
      case 'roundIntro':
        if (s.round > 1 && s.round === s.settings.rounds - 2) f = { title: 'Endspurt!', text: one('finale'), mood: 'wow', pose: 'cheer', tone: 'red' };
        else if (BOARD.fixedTrophy !== undefined)
          f = s.trophyBack
            ? { title: 'Kein Pokal auf der Torte', text: `Der nächste kommt in Runde ${s.trophyBack}.`, mood: 'sad', pose: 'shrug' }
            : { title: 'Oben wartet ein Pokal!', text: 'Mitten auf der Torte. Bitte nicht mit den Fingern rein.', mood: 'happy', pose: 'point' };
        else q = ['round'];
        break;
      case 'turn': {
        const p = s.players[pid];
        const far = s.trophyBack || s.trophyAt === undefined ? 99 : distance(BOARD, p.pos, s.trophyAt);
        const rank = Object.values(s.players).sort((a, b) => b.trophies - a.trophies || b.confetti - a.confetti);
        const clear = rank.length > 1 && rank[0].trophies > rank[1].trophies;
        if (far <= 5 && p.confetti >= TROPHY_PRICE) q = ['near'];
        else if (s.round > 2 && rank.at(-1)!.id === pid && seed % 3 === 0) q = ['last', nm];
        else if (s.round > 2 && clear && rank[0].id === pid && seed % 3 === 0) q = ['lead', nm];
        break;
      }
      case 'roll':
        if (!this.landed) break;
        if (ph.dice === 1 && ph.value === 1) q = ['one'];
        else if (ph.dice === 1 && ph.max === 6 && ph.value === 6) q = ['six'];
        break;
      case 'event':
        if (ph.title)
          f = {
            title: ph.title,
            text: ph.text,
            mood: ph.stage === 'announce' ? 'wow' : ph.tone === 'red' ? 'sad' : 'laugh',
            pose: ph.stage === 'announce' ? 'show' : ph.tone === 'red' ? 'shrug' : 'cheer',
            tone: ph.kind === 'bee' ? 'sun' : ph.tone === 'blue' ? 'blue' : ph.tone === 'red' ? 'red' : 'green',
          };
        else if (ph.text.startsWith('Schnapp-Kirsche')) q = ['cherry'];
        else if (ph.tone === 'red' && seed % 2) q = ['red'];
        else if (ph.tone === 'blue' && seed % 4 === 0) q = ['blue'];
        break;
      case 'duel':
        f = ph.spun ? { title: `Duell um ${ph.trophy ? 'einen Pokal' : `${ph.stake} Konfetti`}!`, text: `${nm} ${you ? 'darfst' : 'darf'} jemanden herausfordern.`, mood: 'sly', pose: 'point', tone: 'red' } : null;
        if (!f) q = ['duel'];
        break;
      case 'shop':
        // Beim eigenen Einkauf sagt das Fenster schon alles
        if (!mine) f = { title: `${SHOPKEEPER} packt ein`, text: one('shop'), mood: 'sly', pose: 'show', tone: 'green' };
        break;
      case 'ferry':
        f = ph.ride
          ? { title: 'Leinen los!', text: one('ferry'), mood: 'happy', pose: 'hello', tone: 'blue' }
          : { title: 'Die Fähre', text: `Für ${FERRY_PRICE} Konfetti geht es ${BOARD.areas[BOARD.spaces[ph.to].area ?? 0]?.to ?? 'hinüber'}.`, mood: 'talk', pose: 'point', tone: 'blue' };
        break;
      case 'plant':
        f = { title: 'Sahnetupfer', text: `Eine Schnapp-Kirsche kostet ${CHERRY_PRICE}. Wer genau darauf landet, gibt dem Besitzer einen Pokal, sonst ${CHERRY_FINE} Konfetti.`, mood: 'sly', pose: 'show', tone: 'red' };
        break;
      case 'bee':
        if (!mine) f = { title: 'Schummelhummel', text: one('bee'), mood: 'wow', pose: 'shrug' };
        break;
      case 'trophy':
        f = ph.canBuy
          ? mine
            ? { title: '', text: `${TROPHY_PRICE} Konfetti. ${one('price')}`, mood: 'talk', pose: 'show' }
            : { title: `${nm} ist am Pokal!`, text: one('buying'), mood: 'wow', pose: 'point' }
          : { title: 'Ein Pokal! Fast.', text: `Er kostet ${TROPHY_PRICE} Konfetti. Das reicht noch nicht.`, mood: 'sad', pose: 'shrug' };
        break;
    }
    this.mk.el.classList.toggle('low', ph.k === 'trophy' && ph.canBuy && mine);
    this.mk.fact(f, f ? key : '');
    if (f || again) return;
    if (q) this.mk.quip(q[0], seed, q[1]);
    // Ein Mensch grübelt lange: kleiner Schubser
    if (this.idleT) clearTimeout(this.idleT);
    const nudge = (ms: number, left: number) => {
      this.idleT = setTimeout(() => {
        if (this.s.phase !== ph && !(this.s.phase.k === 'turn' && this.s.phase.pid === pid)) return;
        this.mk.quip('wait', seed + left);
        if (left > 1) nudge(24000, left - 1);
      }, ms);
    };
    if (ph.k === 'turn' && mine) nudge(16000, 3);
  }
  private idleT: ReturnType<typeof setTimeout> | null = null;
  /** Wer steht am Pokal, und wie viele Pokale waren es vorher? */
  private cupAt: { pid: string; n: number } | null = null;

  // ---------- Overlay über dem Brett ----------

  private renderOverlay(s: GameState) {
    const ph = s.phase;
    const key = JSON.stringify([ph.k, ph.k === 'trophy' ? ph.pid : '', s.round, ph.k === 'duel' ? ph.spun : 0]);
    if (key === this.keys.overlay) return;
    this.keys.overlay = key;
    let html = '';
    if (ph.k === 'roundIntro') {
      // Im Testmodus gibt es keine Eröffnung, dann steht hier, wofür es den Bonus-Pokal gibt
      const bonus = s.round === 1 && s.settings.mgOnly && s.bonus ? BONUS[s.bonus] : null;
      html = `<div class="roundplate"><h2>Runde ${s.round}</h2><p>von ${s.settings.rounds}</p>${bonus ? `<p class="bonus"><b>Bonus-Pokal: ${esc(bonus.title)}</b>${esc(bonus.rule)}</p>` : ''}</div>`;
    } else if (ph.k === 'duel' && !ph.spun) {
      const label = ph.trophy ? 'Pokal' : `${ph.stake} Konfetti`;
      html = `<div class="banner red slim duelwheel"><h2>Duell!</h2><p>Worum wird gespielt?</p><div class="slots">${this.slotHtml('Einsatz', ph.stakes, label, true)}</div></div>`;
    } else if (ph.k === 'trophy' && ph.canBuy && ph.pid === this.v.me) {
      html = `<div class="cupglow">${artImg('cup')}</div>`;
    }
    this.overlay.innerHTML = html;
    this.overlay.classList.toggle('dim', ph.k === 'trophy' && !!html);
    if (ph.k === 'duel' && !ph.spun) {
      const slot = $<HTMLElement>('.duelwheel .slot', this.overlay);
      if (slot) {
        this.spinSlot(slot, 3000, () => slot.isConnected, 200);
        setTimeout(() => {
          if (!slot.isConnected) return;
          slot.classList.add('done');
          sfx.go();
        }, 3300);
      }
    }
  }

  // ---------- Vollbild: Minispiele und Ende ----------

  private renderFull(s: GameState) {
    const ph = s.phase;
    const show = ['show', 'mgIntro', 'mgPlay', 'mgResult', 'final', 'over'].includes(ph.k);
    const was = this.full.hidden;
    this.full.hidden = !show;
    // Brett weicht dem Vollbild: Mister Konfetti zieht mit um
    if (show && was) this.mk.fact(null, '-');
    document.body.classList.toggle('fullon', show);
    this.board.setPaused(show);
    if (ph.k !== 'mgPlay' || (this.run && this.run.seed !== ph.seed)) this.stopRun();
    if (ph.k === 'mgIntro') {
      this.mirrors.clear();
      this.preload(ph.game, ph.teams);
    }
    if (ph.k !== 'mgIntro') {
      this.introKey = '';
      if (this.wheelTimer) clearTimeout(this.wheelTimer);
    }
    if (ph.k !== 'show' && this.show) {
      this.show.destroy();
      this.show = null;
    }
    if (!show) {
      this.keys.full = '';
      this.full.innerHTML = '';
      return;
    }
    const me = this.v.me;
    if (ph.k === 'show') {
      if (this.show) this.show.waiting(s);
      else if (this.keys.full !== 'show') {
        this.keys.full = 'show';
        if (this.v.controller && me) showOnTv(this.full);
        else this.show = new Show(this.full, s, { me, auto: !me, done: () => (me || this.v.isHost) && this.v.send({ t: 'ok' }) });
      } else if (me && ph.ok?.includes(me)) $('.showbtn', this.full)?.replaceChildren();
      return;
    }
    if (ph.k === 'mgPlay') {
      this.keys.full = '';
      const def = MG_BY_ID[ph.game];
      const playing = !!me && ph.teams.flat().includes(me) && !this.v.isTv;
      // Wer nicht mitspielt (oder der Fernseher), schaut live zu
      if (!this.run) {
        if (playing) this.startRun(s);
        else if (def.rt) this.startRun(s, true);
        else this.startWatch(s, null, true);
      }
      return;
    }
    if (ph.k === 'mgIntro') {
      this.keys.full = '';
      this.renderIntro(s);
      return;
    }
    if (ph.k === 'mgResult') this.updateOkBar(s);
    const key = JSON.stringify([ph.k, ph.k === 'mgResult' ? ph.step : '']);
    if (key === this.keys.full) return;
    this.keys.full = key;
    this.full.className = `full scroll ${ph.k === 'mgResult' ? 'resscreen' : 'showscreen'}`;
    if (ph.k === 'mgResult') {
      // Erst Ergebnis, dann Zwischenstand; weiter geht es erst, wenn alle getippt haben
      this.okReadyAt = Infinity;
      if (ph.step === 'stand') {
        this.full.innerHTML = this.standingsView(s) + '<div class="okbar"></div>';
        this.okReadyAt = performance.now() + this.animStandings(s);
      } else {
        this.full.innerHTML = this.resultView(s) + '<div class="okbar"></div>';
        this.okReadyAt = performance.now() + this.animResult();
      }
      this.updateOkBar(s);
      const at = this.okReadyAt;
      setTimeout(() => this.okReadyAt === at && this.updateOkBar(this.s), Math.max(0, at - performance.now()) + 20);
    }
    else if (ph.k === 'final') this.full.innerHTML = this.finalView(s);
    else if (ph.k === 'over') this.full.innerHTML = this.overView(s);
    this.comment(s);
  }

  /** Mister Konfetti auf den Vollbild-Seiten: steht in .stfig und sagt etwas in .bubx */
  private comment(s: GameState) {
    const ph = s.phase;
    const fig = $<HTMLElement>('.stfig', this.full);
    if (!fig) return;
    const say = (o: Occasion, name = '') => {
      const l = this.mk.lines.pick(o, hash(`${s.code}${s.round}${o}`), name);
      mister.mount(fig, l?.mood ?? LINES[o].mood, l?.pose ?? LINES[o].pose);
      const b = $<HTMLElement>('.bubx', this.full);
      if (b && l) mister.say(b, l.text);
      else if (b) b.closest('.bub')?.remove();
    };
    if (ph.k === 'final') say('bonus');
    else if (ph.k === 'over') {
      say('over', s.players[ph.ranking[0]].name);
      if (!$('.rain', this.full)) this.full.prepend(rain());
    } else if (ph.k === 'mgResult') {
      if (ph.step === 'stand') return say('stand');
      if (!ph.winners.length) return say('tie');
      if (ph.duel) return say('duelWon');
      const def = MG_BY_ID[ph.game];
      // Teams vergleichen, nicht einzelne: Zwei aus demselben Team liegen immer gleichauf. Bei 1 gegen 3 sagen die Werte nichts über den Abstand.
      const v = ph.teams.map((t) => t.reduce((n, id) => n + (ph.scores[id] ?? def.worst), 0) / t.length).sort((a, b) => (def.higherBetter ? b - a : a - b));
      const close = v.length > 1 && ph.teams.every((t) => t.length === ph.teams[0].length) && v[0] !== 0 && Math.abs(v[0] - v[1]) <= Math.abs(v[0]) * 0.04;
      say(close ? 'close' : 'won', s.players[ph.winners[0]].name);
    }
  }

  private teamsHtml(s: GameState, teams: string[][], ready?: string[], practicing?: string[]) {
    const ffa = teams.every((t) => t.length === 1);
    const cls = (i: number) => (ffa ? '' : i === 0 ? 'a' : 'b');
    return `<div class="teams">${teams
      .map(
        (t, i) =>
          `<div class="team ${cls(i)}">${t
            .map((id) => `<span class="rd ${ready?.includes(id) ? 'ok' : ''} ${practicing?.includes(id) ? 'pr' : ''}" title="${esc(s.players[id].name)}">${charHead(s.players[id].char)}</span>`)
            .join('')}</div>`,
      )
      .join('<span class="vs">VS</span>')}</div>`;
  }

  /** Der Gastgeber drängelt: Countdown auf dem Regelbildschirm und in der Übung */
  private showRush() {
    const ph = this.s.phase;
    const html = this.rushBar(ph.k === 'mgIntro' && ph.hurry === 'on', 'Der Gastgeber drängelt!');
    for (const box of [$<HTMLElement>('.introrush', this.full), this.practiceRush]) if (box && !box.innerHTML !== !html) box.innerHTML = html;
  }

  /** Ab wann „Bereit“ zählt (kurz nachdem der Knopf unter dem Finger aufgetaucht ist) */
  private armAt = 0;

  /** Ziehung zu Ende (oder weggetippt): Regeln zeigen */
  private revealRules() {
    const d = $<HTMLElement>('.draw', this.full);
    const r = $<HTMLElement>('.rules', this.full);
    if (!r || !r.hidden) return;
    if (this.wheelTimer) clearTimeout(this.wheelTimer);
    if (d) d.remove();
    r.hidden = false;
    this.armAt = performance.now() + 600;
    this.full.classList.add('onrules');
    const fig = $<HTMLElement>('.stfig', r);
    const ph = this.s.phase;
    if (!fig || ph.k !== 'mgIntro') return;
    mister.mount(fig, 'talk', 'show');
    mister.say($<HTMLElement>('.bubx', r)!, gameQuip(ph.game, hash(`${this.s.code}${this.s.round}${ph.game}`)));
  }

  /**
   * Minispiel-Ankündigung: Mister Konfetti zieht eine Karte aus dem Hut (erst der Modus, dann das Spiel),
   * danach erklärt er die Regeln. Wird nur einmal aufgebaut, damit die Ziehung nicht neu startet.
   */
  private renderIntro(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgIntro' }>;
    const def = MG_BY_ID[ph.game];
    const me = this.v.me;
    const key = JSON.stringify([ph.game, ph.teams, ph.duel, ph.trophy, ph.pool]);
    if (key !== this.introKey) {
      this.introKey = key;
      if (this.wheelTimer) clearTimeout(this.wheelTimer);
      const modes = ph.modes?.length ? ph.modes : [CAT_LABEL[catOfTeams(ph.teams, ph.teams.flat().length)]];
      const mode = ph.mode ?? modes[0];
      const spinMode = modes.length > 1;
      // Steht der Modus noch nicht fest, bleibt auch das Spiel offen (sonst wäre es schon verraten)
      const spinGame = ph.pool.length > 1 || spinMode;
      const cat = ph.duel ? `Duell um ${ph.trophy ? 'einen Pokal' : `${ph.duel} Konfetti`}` : mode;
      const pic = artUrl('game_' + def.id);
      this.full.className = 'full introscreen';
      this.full.innerHTML = `${spinGame ? stageHtml() : ''}
        ${
          spinGame
            ? `<div class="draw">
          <h2 class="ttl">${ph.duel ? 'Duell!' : 'Was spielen wir?'}</h2>
          <div class="bub down"><p class="bubx"></p></div>
          <div class="hatrow"><div class="stfig"></div><div class="hatbox"><div class="gcard"><div class="gpic"><b>?</b></div>${this.slotHtml('Spiel', ph.pool.map((id) => MG_BY_ID[id].name), def.name, spinGame)}${this.slotHtml('Modus', modes, mode, spinMode)}</div>${HAT}</div></div>
          <div class="introteams" ${spinMode ? 'style="visibility:hidden"' : ''}></div>
          <div class="drawbtn"><button class="btn big sun" data-act="reveal" hidden>Zeig her!</button></div>
        </div>`
            : ''
        }
        <div class="rules" ${spinGame ? 'hidden' : ''}>
          <div class="rpic w-${worldOf(def.id)}" ${pic ? `style="background-image:url(${pic})"` : ''}><span class="cat">${esc(cat)}</span></div>
          <div class="rbody"><h1>${esc(def.name)}</h1>${stepsHtml(def.id)}<details class="more"><summary>Genauer erklärt</summary><p>${esc(def.rules)}</p><p><b>Steuerung:</b> ${esc(def.controls)}</p></details></div>
          <div class="rfoot"><div class="rsay"><div class="stfig"></div><div class="bub left"><p class="bubx"></p></div></div><div class="introteams"></div><div class="introrush"></div><div class="introbtns"></div></div>
        </div>`;
      const slots = [...this.full.querySelectorAll<HTMLElement>('.slot')];
      const alive = () => this.introKey === key && !!$('.draw', this.full);
      const later = (ms: number, fn: () => void) => setTimeout(() => alive() && fn(), ms);
      if (!spinGame) {
        const r = $<HTMLElement>('.rules', this.full)!;
        r.hidden = true;
        this.revealRules();
      } else {
        const line = this.mk.lines.pick(ph.duel ? 'duel' : 'draw', hash(`${s.code}${s.round}${ph.game}`));
        mister.mount($<HTMLElement>('.draw .stfig', this.full)!, 'sly', 'show');
        mister.say($<HTMLElement>('.draw .bubx', this.full)!, line?.text ?? 'Ich greife in den Hut …');
        // Erst der Modus (falls es mehrere gibt), dann das Spiel
        const tMode = spinMode ? 3000 : 0;
        if (spinMode) {
          this.spinSlot(slots[1], 2800, alive, 150);
          later(tMode, () => {
            slots[1].classList.add('done');
            sfx.go();
            const t = $<HTMLElement>('.draw .introteams', this.full);
            if (t) t.style.visibility = '';
          });
        }
        this.spinSlot(slots[0], 3000, alive, tMode + 400);
        later(tMode + 3400, () => {
          slots[0].classList.add('done');
          sfx.go();
          const g = $<HTMLElement>('.gpic', this.full)!;
          g.innerHTML = '';
          if (pic) g.style.backgroundImage = `url(${pic})`;
          g.classList.add(`w-${worldOf(def.id)}`);
          const card = $<HTMLElement>('.gcard', this.full)!;
          card.classList.add('done');
          confettiBurst(card, 24);
          mister.set('laugh', 'cheer');
          const b = $<HTMLElement>('.drawbtn .btn', this.full);
          if (b) b.hidden = !me;
        });
        this.wheelTimer = setTimeout(() => this.introKey === key && this.revealRules(), tMode + 5600);
      }
    }
    // Bereit-Anzeige und Knöpfe aktualisieren, ohne die Ziehung anzufassen
    const inGame = !!me && ph.teams.flat().includes(me);
    const ready = !!me && ph.ready.includes(me);
    const teams = this.teamsHtml(s, ph.teams, ph.ready, ph.practicing);
    const late = ph.teams.flat().filter((i) => !ph.ready.includes(i) && !s.players[i].bot);
    const missing = late.length > 2 ? 'die anderen' : late.map((i) => esc(s.players[i].name)).join(' und ');
    this.full.querySelectorAll('.introteams').forEach((t) => (t.innerHTML = teams));
    const html =
      (inGame ? `<button class="btn white" data-act="practice">Üben</button>` : '') +
      (inGame && !ready ? '<button class="btn big green" data-act="ready">Bereit!</button>' : '') +
      (inGame && !ready ? '' : this.v.isHost && ph.hurry === 'can' ? `<button class="btn white" data-act="hurry">Drängeln: noch ${RUSH_MS / 1000} s</button>` : missing ? `<div class="statuspill">Warte auf ${missing}</div>` : '');
    this.showRush();
    const btns = $<HTMLElement>('.introbtns', this.full);
    if (btns && btns.dataset.k !== html) {
      btns.dataset.k = html;
      btns.innerHTML = html;
    }
  }

  /** Slot-Rad mit einem Fenster: Namen rollen durch und bleiben beim gezogenen stehen */
  private slotHtml(label: string, items: string[], chosen: string, spin: boolean) {
    let list = [chosen];
    if (spin) {
      list = ['?'];
      for (let c = 0; c < 5; c++) list.push(...[...items].sort(() => Math.random() - 0.5));
      list.push(chosen);
    }
    // Nur drei kleine Felder, die beim Drehen neu beschriftet werden (ein langer Streifen
    // überfordert ältere Handys: dann bleibt der Bildschirm darunter leer)
    return `<div class="slot ${spin ? '' : 'done'}" data-items="${esc(JSON.stringify(list))}"><span class="slotlbl">${esc(label)}</span><div class="slotwin"><div class="strip">${[-1, 0, 1]
      .map((j) => `<div class="sitem" style="transform:translateY(${j * 100}%)">${j === 0 ? esc(list[0]) : ''}</div>`)
      .join('')}</div></div></div>`;
  }

  /** Rad anwerfen: die Einträge laufen durch, das Klackern wird immer langsamer */
  private spinSlot(slot: HTMLElement, ms: number, alive: () => boolean, delay: number) {
    const list = JSON.parse(slot.dataset.items ?? '[]') as string[];
    const cells = [...slot.querySelectorAll<HTMLElement>('.sitem')];
    const n = list.length;
    let shown = [-2, -2, -2];
    const draw = (pos: number) => {
      const base = Math.floor(pos);
      const frac = pos - base;
      cells.forEach((c, i) => {
        const idx = base + i - 1;
        if (shown[i] !== idx) {
          shown[i] = idx;
          c.textContent = list[idx] ?? '';
        }
        c.style.transform = `translateY(${(i - 1 - frac) * 100}%)`;
      });
    };
    setTimeout(() => {
      if (!alive()) return;
      slot.classList.add('spinning');
      const t0 = performance.now();
      let lastIdx = 0;
      let lastTick = 0;
      const step = (now: number) => {
        if (!alive() || !slot.isConnected) return;
        const k = Math.min(1, (now - t0) / ms);
        const e = 1 - Math.pow(1 - k, 3.2);
        const pos = e * (n - 1);
        draw(pos);
        const idx = Math.floor(pos);
        if (idx !== lastIdx && now - lastTick > 45) {
          lastTick = now;
          sfx.tap();
        }
        lastIdx = idx;
        if (k < 1) requestAnimationFrame(step);
        else {
          draw(n - 1);
          slot.classList.remove('spinning');
        }
      };
      requestAnimationFrame(step);
    }, delay);
  }

  private resultView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgResult' }>;
    const def = MG_BY_ID[ph.game];
    const order = [...ph.teams.flat()].sort((a, b) =>
      (ph.winners.includes(b) ? 1 : 0) - (ph.winners.includes(a) ? 1 : 0) || (def.higherBetter ? ph.scores[b] - ph.scores[a] : ph.scores[a] - ph.scores[b]),
    );
    const rows = order
      .map((id, i) => {
        const p = s.players[id];
        const r = ph.rewards[id] ?? 0;
        const tm = ph.trophyMove;
        const gain = tm?.to === id ? `+${ICON.trophy}` : tm?.from === id ? `−${ICON.trophy}` : r > 0 ? '+' + r : r < 0 ? '−' + -r : '';
        return `<div class="res ${ph.winners.includes(id) ? 'win' : ''}"><span class="pl">${i + 1}</span>${charHead(p.char)}<div class="who2">${esc(p.name)}<small>${esc(fmtScore(def, ph.scores[id]))}</small></div><span class="gain ${r < 0 || tm?.from === id ? 'neg' : ''}">${gain}${r && !tm ? ICON.confetti : ''}</span></div>`;
      })
      .join('');
    const meWon = this.v.me && ph.winners.includes(this.v.me);
    const title = !ph.winners.length ? 'Unentschieden!' : meWon ? 'Gewonnen!' : `${ph.winners.map((w) => esc(s.players[w].name)).join(' & ')} ${ph.winners.length > 1 ? 'gewinnen' : 'gewinnt'}!`;
    const note = ph.trophyMove
      ? 'Der Sieger nimmt dem Verlierer einen Pokal ab!'
      : ph.trophy
        ? 'Der Verlierer hatte keinen Pokal, also gibt es 20 Konfetti.'
        : ph.duel
          ? 'Der Sieger bekommt den Einsatz vom Verlierer.'
          : '';
    // Zu zweit oder zu dritt ist viel Platz: alle Figuren groß auf die Bühne (der Keks-Vergleich füllt sie schon selbst)
    if (order.length <= 3 && def.id !== 'cookie')
      return `${this.resBg(def.id)}<div class="reswrap few">
      <div class="reshead"><h1 class="ttl">${title}</h1><small>${esc(def.name)}</small></div>
      <div class="restop"><div class="stfig"></div><div class="bub left"><p class="bubx"></p></div></div>
      ${this.cast(s, order, (id) => ph.winners.includes(id))}
      <div class="fewlist">${note ? `<p class="resnote">${note}</p>` : ''}<div class="results">${rows}</div></div>
    </div>`;
    return `${this.resBg(def.id)}<div class="reswrap">
      <div class="reshead"><h1 class="ttl">${title}</h1><small>${esc(def.name)}</small></div>
      <div class="restop">${ph.winners.length ? `<div class="winfigs n${Math.min(3, ph.winners.length)}">${ph.winners.slice(0, 3).map((w) => charFig(s.players[w].char, true)).join('')}</div>` : ''}
        <div class="ressay"><div class="bub down"><p class="bubx"></p></div><div class="stfig"></div></div></div>
      ${note ? `<p class="resnote">${note}</p>` : ''}
      <div class="results">${rows}</div>
      ${def.id === 'cookie' ? this.cookieGallery(s, order) : ''}
    </div>`;
  }

  /** Große Figuren nebeneinander: Wer vorn liegt, jubelt und steht größer da */
  private cast(s: GameState, ids: string[], front: (id: string) => boolean) {
    const some = ids.some(front);
    return `<div class="cast"><div>${ids
      .map((id) => {
        const on = front(id);
        return `<span data-pid="${id}" class="${on || !some ? 'front' : ''}">${charFig(s.players[id].char, true, 'yay')}${charFig(s.players[id].char, false, 'calm')}</span>`;
      })
      .join('')}</div></div>`;
  }

  /** Hintergrund der Auswertung: das Spiel von eben, unscharf */
  private resBg(game: string) {
    const pic = artUrl('game_' + game);
    return `<div class="resbg w-${worldOf(game)}" ${pic ? `style="background-image:url(${pic})"` : ''}></div>`;
  }

  /** Keks-Ausstecher: alle Kekse nebeneinander, mit der gezogenen Linie, damit man vergleichen kann */
  private cookieGallery(s: GameState, order: string[]) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgResult' }>;
    if (ph.seed === undefined) return '';
    const shape = cookieShape(makeRng(ph.seed));
    const tiles = order
      .map((id) => {
        const p = s.players[id];
        let lines: Pt[][] = [];
        if (p.bot) {
          const tr = botTraceOf('cookie', cookieBot, botDiff(p), ph.seed!, id);
          const line = tr.extra!;
          // Bei Abbruch (Zeit um) nur das, was bis dahin gezogen war
          const v = ph.scores[id];
          const until = v === tr.score ? Infinity : (tr.steps.find(([, x]) => x >= v)?.[0] ?? Infinity);
          lines = line.lines.map((l, k) => l.filter((_, i) => line.t[k][i] <= until));
        } else {
          const m = this.mirrors.get(id)?.d as { l?: string } | undefined;
          lines = decodeLines(m?.l ?? '');
        }
        return `<div class="cookietile ${id === this.v.me ? 'me' : ''}">${cookieSvg(shape, lines)}<b>${id === this.v.me ? 'Du' : esc(p.name)}</b><small>${Math.round(ph.scores[id] ?? 0)} %</small></div>`;
      })
      .join('');
    return `<div class="cookiegal">${tiles}</div>`;
  }

  /** Zwischenstand nach dem Minispiel: erst der alte Stand, dann zählt das Konfetti hoch und die Plätze rutschen */
  private standingsView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgResult' }>;
    const teams = s.settings.mode === 'teams';
    const before = (p: Player) => Math.max(0, p.confetti - (ph.rewards[p.id] ?? 0));
    const rank = Object.values(s.players).sort((a, b) => b.trophies - a.trophies || before(b) - before(a));
    const places = placesOf(rank.map((p) => [p.trophies, before(p)]));
    const rows = rank
      .map((p, i) => {
        const r = ph.rewards[p.id] ?? 0;
        const gain = r ? `<span class="gain ${r < 0 ? 'neg' : ''}">${r > 0 ? '+' + r : '−' + -r}</span>` : '<span></span>';
        return `<div class="res stand ${places[i] === 1 ? 'win' : ''} ${p.id === this.v.me ? 'meRow' : ''}" data-pid="${p.id}" style="animation-delay:${i * 0.18}s"><span class="pl">${places[i]}</span>${charHead(p.char)}<div class="who2">${esc(p.name)}${
          teams ? ` <span class="tag tt${p.team}">${p.team === 0 ? 'Blau' : 'Rot'}</span>` : ''
        }<div class="nums">${ICON.trophy}${p.trophies}<i></i>${ICON.confetti}<b class="cf">${before(p)}</b></div></div>${gain}</div>`;
      })
      .join('');
    let head = '';
    if (teams) {
      const sum = (t: number, k: 'trophies' | 'confetti') => Object.values(s.players).filter((p) => p.team === t).reduce((a, p) => a + p[k], 0);
      head = `<div class="teamsum">${[0, 1].map((t) => `<div class="tt${t}"><b>Team ${t ? 'Rot' : 'Blau'}</b><span>${ICON.trophy}${sum(t, 'trophies')}</span><span>${ICON.confetti}${sum(t, 'confetti')}</span></div>`).join('')}</div>`;
    }
    const left = s.settings.rounds - s.round;
    const sub = s.settings.mgOnly
      ? 'Testmodus: nur Minispiele'
      : left > 0
        ? `Noch ${left} ${left === 1 ? 'Runde' : 'Runden'}`
        : 'Gleich kommt das Finale';
    const few = rank.length <= 3;
    return `${this.resBg(ph.game)}<div class="reswrap stand${few ? ' few' : ''}">
      <div class="reshead"><h1 class="ttl leadh">Vor dem Minispiel …</h1><small>${sub}</small></div>
      <div class="restop"><div class="stfig"></div><div class="bub left"><p class="bubx"></p></div></div>
      ${few ? this.cast(s, rank.map((p) => p.id), () => false).replaceAll('class="front"', 'class=""') : ''}
      <div class="fewlist">${head}<div class="results">${rows}</div></div>
    </div>`;
  }

  /** Konfetti-Knall auf jedem Gewinn im Ergebnis */
  private animResult(): number {
    const gains = [...this.full.querySelectorAll<HTMLElement>('.res .gain')].filter((g) => g.textContent?.startsWith('+'));
    gains.forEach((g, i) => {
      g.style.opacity = '0';
      setTimeout(() => {
        if (!g.isConnected) return;
        g.style.opacity = '';
        g.classList.add('pop');
        confettiBurst(g, 22);
        sfx.plus();
      }, 900 + i * 350);
    });
    return 1300 + gains.length * 350;
  }

  private animStandings(s: GameState): number {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgResult' }>;
    const box = this.full.querySelector<HTMLElement>('.results');
    if (!box) return 0;
    const rows = [...box.querySelectorAll<HTMLElement>('.res')];
    const alive = () => box.isConnected;
    const T_COUNT = 1300;
    const COUNT_MS = 1400;
    const T_SORT = T_COUNT + COUNT_MS + rows.length * 120 + 500;
    // 1) Konfetti fliegt aus dem Gewinn in die Zahl, die Zahl zählt hoch
    setTimeout(() => {
      if (!alive()) return;
      let lastTick = 0;
      rows.forEach((row, i) => {
        const p = s.players[row.dataset.pid!];
        const r = ph.rewards[p.id] ?? 0;
        if (!r) return;
        const num = row.querySelector<HTMLElement>('.cf')!;
        const gain = row.querySelector<HTMLElement>('.gain')!;
        const from = Math.max(0, p.confetti - r);
        const to = p.confetti;
        setTimeout(() => {
          if (!alive()) return;
          if (r > 0) confettiBurst(gain, 16, num);
          gain.classList.add('pop');
          num.classList.add('counting');
          const t0 = performance.now();
          const step = (now: number) => {
            if (!alive()) return;
            const k = Math.min(1, (now - t0) / COUNT_MS);
            const e = 1 - Math.pow(1 - k, 3);
            const v = Math.round(from + (to - from) * e);
            if (num.textContent !== String(v)) {
              num.textContent = String(v);
              if (now - lastTick > 70) {
                lastTick = now;
                sfx.count();
              }
            }
            if (k < 1) requestAnimationFrame(step);
            else num.classList.remove('counting');
          };
          requestAnimationFrame(step);
        }, i * 120);
      });
    }, T_COUNT);
    // 2) Plätze neu sortieren: Reihen rutschen sichtbar an ihren neuen Platz
    setTimeout(() => {
      if (!alive()) return;
      const rank = Object.values(s.players).sort((a, b) => b.trophies - a.trophies || b.confetti - a.confetti);
      const places = placesOf(rank.map((p) => [p.trophies, p.confetti]));
      const first = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
      const byPid = new Map(rows.map((r) => [r.dataset.pid!, r]));
      let moved = false;
      rank.forEach((p, i) => {
        const row = byPid.get(p.id)!;
        if (rows.indexOf(row) !== i) moved = true;
        box.append(row);
        row.querySelector('.pl')!.textContent = String(places[i]);
        row.classList.toggle('win', places[i] === 1);
      });
      for (const row of rows) {
        const dy = first.get(row)! - row.getBoundingClientRect().top;
        row.style.animation = 'none';
        if (!dy) continue;
        row.style.transition = 'none';
        row.style.transform = `translateY(${dy}px)`;
        row.style.zIndex = dy > 0 ? '2' : '1';
        void row.offsetWidth;
        row.style.transition = 'transform 0.9s cubic-bezier(.3,1.3,.5,1)';
        row.style.transform = '';
        if (dy > 0) row.classList.add('climb');
      }
      if (moved) sfx.go();
      const h = this.full.querySelector<HTMLElement>('.leadh');
      if (h) {
        const lead = rank[0];
        h.textContent = lead.id === this.v.me ? 'Du führst!' : `${lead.name} führt!`;
        h.classList.add('pop');
      }
      for (const f of this.full.querySelectorAll<HTMLElement>('.cast [data-pid]')) f.classList.toggle('front', f.dataset.pid === rank[0].id);
      setTimeout(() => {
        if (!alive()) return;
        const top = byPid.get(rank[0].id);
        if (top) confettiBurst(top.querySelector('.head') ?? top, 26);
        sfx.win();
        for (const r of rows) r.classList.remove('climb');
      }, 950);
    }, T_SORT);
    return T_SORT + 1300;
  }

  private okReadyAt = Infinity;

  /** Darf ich diese Textbox wegtippen? (gleiche Regel wie im Spiel) */
  private mayOk(s: GameState, pid: string) {
    const me = this.v.me;
    if (!me) return this.v.isHost;
    if (me === pid) return true;
    const p = s.players[pid];
    return !p || p.bot || !p.connected;
  }

  /** Leiste unten bei der Auswertung: Weiter-Knopf und wer noch liest */
  private updateOkBar(s: GameState) {
    const bar = this.full.querySelector<HTMLElement>('.okbar');
    const ph = s.phase;
    if (!bar || ph.k !== 'mgResult') return;
    if (performance.now() < this.okReadyAt) {
      bar.innerHTML = '';
      return;
    }
    const ok = ph.ok ?? [];
    const humans = Object.values(s.players).filter((p) => !p.bot && p.connected);
    const wait = humans.filter((p) => !ok.includes(p.id));
    const me = this.v.me;
    const label = ph.step !== 'stand' ? 'Zum Zwischenstand' : s.settings.mgOnly ? 'Nächstes Minispiel' : 'Zurück zum Brett';
    let html = '';
    if ((me && !ok.includes(me)) || (!me && this.v.isHost)) html += `<button class="btn big pink pop" data-act="ok">${label}</button>`;
    if (humans.length > 1 || !me) {
      if (wait.length && (!me || ok.includes(me) || humans.length > 1))
        html += `<p class="okwait">${me && ok.includes(me) ? 'Warte auf ' : 'Noch nicht fertig: '}${wait.map((p) => esc(p.name)).join(', ')}</p>`;
    }
    bar.innerHTML = html;
  }

  /** Der Bonus-Pokal wird verliehen: Kategorie, Gewinner und die besten Drei als Balken */
  private finalView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'final' }>;
    const a = ph.awards[0];
    const id = s.bonus;
    const win = a?.pids ?? [];
    const top = id ? Object.values(s.players).sort((p, q) => +win.includes(q.id) - +win.includes(p.id) || bonusValue(q, id) - bonusValue(p, id)).slice(0, 4) : [];
    const max = Math.max(1, ...top.map((p) => (id ? bonusValue(p, id) : 0)));
    const bars = top
      .map((p) => `<div class="bar ${win.includes(p.id) ? 'win' : ''}">${charHead(p.char)}<span><i style="width:${(100 * bonusValue(p, id!)) / max}%"></i></span><b>${bonusValue(p, id!)}</b></div>`)
      .join('');
    return `${stageHtml()}<div class="finalwrap">
      <div class="finalhead"><small>Der Bonus-Pokal</small><h1 class="ttl">${esc(id ? BONUS[id].title : (a?.title ?? 'Bonus'))}</h1><p>${esc(id ? BONUS[id].rule : (a?.text ?? ''))}</p></div>
      <div class="finalfig">${artImg('cup_bonus', 'fcup')}${win.length ? win.map((w) => charFig(s.players[w].char, true)).join('') : ''}</div>
      <div class="finalname">${win.length ? `${win.map((w) => esc(s.players[w].name)).join(' und ')} ${win.length > 1 ? 'bekommen je einen' : 'bekommt den'} Pokal!` : 'Diesmal geht er an niemanden.'}</div>
      <div class="bars">${bars}</div>
      <div class="finalsay"><div class="stfig"></div><div class="bub left"><p class="bubx"></p></div></div>
      ${this.v.isHost ? '<button class="btn big sun" data-act="skip">Zur Siegerehrung</button>' : ''}
    </div>`;
  }

  private overView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'over' }>;
    const teams = s.settings.mode === 'teams';
    const rank = ph.ranking.map((id) => s.players[id]);
    let headline: string;
    if (teams) {
      const sum = (t: number) => rank.filter((p) => p.team === t).reduce((a, p) => a + p.trophies, 0);
      const win = rank[0].team;
      headline = `Team ${win === 0 ? 'Blau' : 'Rot'} gewinnt mit ${sum(win)} Pokalen!`;
    } else headline = `${rank[0].id === this.v.me ? 'Du gewinnst' : `${esc(rank[0].name)} gewinnt`}!`;
    // Im Team stehen beide Sieger oben, sonst das klassische Treppchen
    const places = teams ? rank.map((p) => (p.team === rank[0].team ? 1 : 2)) : rank.map((_, i) => i + 1);
    const podium = (teams ? [2, 0, 1, 3] : [1, 0, 2])
      .filter((i) => rank[i])
      .map((i) => {
        const p = rank[i];
        return `<div class="col p${places[i]}">${places[i] === 1 && (i === 0 || !teams) ? artImg('cup', 'pcup') : ''}${charFig(p.char, places[i] === 1)}<div class="blk">${places[i]}</div></div>`;
      })
      .join('');
    const list = rank
      .map(
        (p, i) =>
          `<div class="fin ${i === 0 ? 'win' : ''} ${teams ? 'tt' + p.team : ''}">${charHead(p.char)}<b>${esc(p.name)}</b><span>${ICON.trophy}${p.trophies}</span><span class="sm">${ICON.confetti}${p.confetti}</span></div>`,
      )
      .join('');
    return `${stageHtml()}<div class="overwrap">
      <h1 class="ttl">${headline}</h1>
      <div class="overstage"><div class="podium">${podium}</div><div class="oversay"><div class="stfig"></div><div class="bub left"><p class="bubx"></p></div></div></div>
      <div class="fins n${rank.length}">${list}</div>
      <div class="overbtns">${this.v.isHost ? '<button class="btn big pink" data-act="lobby">Nochmal!</button>' : ''}<button class="btn big white" data-act="menu">Menü</button></div>
    </div>`;
  }

  // ---------- Vorladen ----------

  private preloaded = '';
  private preloadTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Während der Erklärung die Szene des kommenden Spiels einmal unsichtbar aufbauen und zeichnen.
   * (Alle Minispiele rufen beim Aufbau Stage3D.start auf, das zeichnet sofort einmal alles.)
   * Dabei übersetzt das Handy die Shader; der Renderer wird danach wiederverwendet (siehe Stage3D),
   * so ruckelt der Start nicht mehr. Läuft als Zuschauer-Szene: keine Eingaben, keine Töne, nichts geht ans Netz.
   */
  private preload(game: string, teams: string[][]) {
    const key = `${game}|${this.s.round}|${teams.flat().join(',')}`;
    if (this.preloaded === key) return;
    this.preloaded = key;
    if (this.preloadTimer) clearTimeout(this.preloadTimer);
    // kurz warten, bis die Slot-Räder laufen (dann fällt ein kleiner Hänger nicht auf)
    this.preloadTimer = setTimeout(() => {
      this.preloadTimer = null;
      const ph = this.s.phase;
      if (ph.k !== 'mgIntro' || ph.game !== game || this.practice || this.run) return;
      const start = MG_UI[game];
      const def = MG_BY_ID[game];
      if (!start || !def) return;
      const box = el('div', 'mgpreload');
      document.body.append(box);
      let run: MgRun | null = null;
      const ids = teams.flat();
      try {
        run = start({
          root: box,
          seed: 1,
          me: '',
          watch: ids[0],
          teams,
          players: this.s.players,
          finish: () => undefined,
          start: performance.now(),
          sendLive: () => undefined,
          live: () => ({}),
          mirror: { send: () => undefined, get: () => undefined },
          rt: { snaps: () => [], input: () => undefined, delay: 100 },
        });
      } catch {
        /* Vorladen ist nur ein Bonus */
      }
      // Beim Start hat die Bühne die Szene schon einmal komplett gezeichnet (Stage3D.warm),
      // damit sind die Shader übersetzt. Gleich wieder abbauen, bevor ein Bild im Takt läuft.
      try {
        run?.stop();
      } catch {
        /* egal */
      }
      box.remove();
    }, 900);
  }

  // ---------- Üben (zählt nicht) ----------

  private practice: { stop(): void } | null = null;
  private practiceRush: HTMLElement | null = null;

  /**
   * Übungsrunde vor dem Minispiel: läuft nur auf diesem Gerät, die anderen spielen als Bots mit,
   * Echtzeit-Spiele rechnen ihre Physik dabei selbst. Nichts davon geht ans Netz.
   */
  private startPractice() {
    const ph = this.s.phase;
    const me = this.v.me;
    if (ph.k !== 'mgIntro' || !me) return;
    this.stopPractice();
    this.v.send({ t: 'practice', on: true });
    const def = MG_BY_ID[ph.game];
    const start = MG_UI[ph.game];
    const ids = ph.teams.flat();
    const rng = makeRng((Math.random() * 2 ** 31) >>> 0);
    const seed = rng.int(1, 2 ** 30);
    // Alle anderen sind in der Übung Bots
    const players = Object.fromEntries(Object.entries(this.s.players).map(([id, p]) => [id, id === me ? p : { ...p, bot: true, diff: 'medium' as const }]));
    const others = ids.filter((id) => id !== me);
    // Übung: alle anderen spielen als mittlere Bots (wirklich, wo das Spiel es kann)
    const bots =
      def.live || def.rt
        ? undefined
        : Object.fromEntries(
            others.map((id) => [
              id,
              def.botTrace ? botTraceOf(def.id, def.botTrace, 'medium', seed, id).score : def.botRun ? def.botRun('medium', seed, id, ph.teams, players) : def.bot('medium', rng),
            ]),
          );
    const liveVals: Record<string, number> = {};
    const wrap = el(
      'div',
      'full practice play',
      `<div class="mgstage w-${worldOf(ph.game)}"></div><div class="mgtop"><div class="pracbar"><span>Übung, zählt nicht</span><button class="btn white small" data-pr="quit">Beenden</button></div><div class="introrush"></div></div>`,
    );
    this.root.append(wrap);
    this.practiceRush = $<HTMLElement>('.introrush', wrap);
    this.showRush();
    const stage = $('.mgstage', wrap)!;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const intervals: ReturnType<typeof setInterval>[] = [];
    let game: MgRun | null = null;
    let done = false;
    /** Wann die Karte „Übung vorbei“ kam: Wer noch wild tippt, trifft ihre Knöpfe nicht aus Versehen */
    let cardAt = -1e9;
    const finish = (score: number) => {
      if (done) return;
      done = true;
      const w = el(
        'div',
        'waiting',
        `<div class="banner"><h2>Übung vorbei!</h2><p>${esc(fmtScore(def, score))}</p><div class="row" style="justify-content:center;gap:10px;margin-top:8px"><button class="btn green" data-pr="again">Nochmal</button><button class="btn white" data-pr="quit">Zurück</button></div></div>`,
      );
      // Rundenbasiert: kurz weiterschauen lassen, dann die Karte
      timers.push(
        setTimeout(() => {
          stage.append(w);
          cardAt = performance.now();
        }, def.turnBased ? 1200 : 300),
      );
    };
    // Echtzeit: Simulation läuft hier auf dem Handy
    const buf: { at: number; s: RtSnap }[] = [];
    const inputs: Record<string, RtInput> = {};
    const ctx = {
      root: stage,
      seed,
      me,
      teams: ph.teams,
      players,
      finish,
      bots,
      start: undefined as number | undefined,
      sendLive: (v: number) => (liveVals[me] = v),
      live: () => liveVals,
      mirror: { send: () => undefined, get: () => undefined },
      rt: { snaps: () => buf, input: (i: RtInput) => (inputs[me] = cleanInput(i)), delay: 45 },
    };
    if (def.rt) {
      const sim = def.rt(ph.teams, makeRng(seed), Object.fromEntries(ids.map((id) => [id, 'medium' as const])), def.duration);
      const botSet = new Set(others);
      buf.push({ at: performance.now(), s: { ...sim.snap(), t: -COUNTDOWN_MS } });
      game = start(ctx);
      timers.push(
        setTimeout(() => {
          let last = performance.now();
          let acc = 0;
          const dtMs = 1000 / RT_HZ;
          intervals.push(
            setInterval(() => {
              const now = performance.now();
              acc += Math.min(1000, now - last);
              last = now;
              while (acc >= dtMs && !sim.done()) {
                sim.step(dtMs / 1000, inputs, botSet);
                acc -= dtMs;
              }
              buf.push({ at: now, s: sim.snap() });
              if (buf.length > 40) buf.shift();
              if (sim.done()) {
                intervals.forEach(clearInterval);
                finish(sim.scores()[me] ?? 0);
              }
            }, dtMs),
          );
        }, COUNTDOWN_MS),
      );
      // Sicherheitsnetz, falls der Takt auf langsamen Geräten hinterherhinkt
      timers.push(setTimeout(() => game && finish(sim.scores()[me] ?? 0), COUNTDOWN_MS + def.duration + 2500));
    }
    // Klassische Spiele stehen schon während des Countdowns da (man sieht, wo man steht), die Uhr läuft ab „Los“
    if (!def.rt) {
      ctx.start = performance.now() + COUNTDOWN_MS;
      game = start(ctx);
    }
    const cd = cdEl(def);
    stage.append(cd);
    sfx.count();
    for (const [i, t] of [[1, '2'], [2, '1']] as const)
      timers.push(
        setTimeout(() => {
          cd.firstElementChild!.textContent = t;
          sfx.count();
        }, i * 1000),
      );
    timers.push(
      setTimeout(() => {
        cd.remove();
        sfx.go();
        if (def.rt) return;
        // Live-Spiele (z. B. Tauziehen): Bots legen hier selbst zu
        if (def.live && def.botTick)
          intervals.push(
            setInterval(() => {
              for (const id of others) liveVals[id] = (liveVals[id] ?? 0) + def.botTick!('medium', rng, 250);
            }, 250),
          );
        timers.push(setTimeout(() => game && finish(game.score()), def.duration + 1500));
      }, COUNTDOWN_MS),
    );
    const onClick = (e: Event) => {
      const b = (e.target as Element).closest('[data-pr]') as HTMLElement | null;
      if (!b || performance.now() - cardAt < 600) return;
      sfx.tap();
      if (b.dataset.pr === 'again') this.startPractice();
      else this.stopPractice();
    };
    wrap.addEventListener('click', onClick);
    this.practice = {
      stop: () => {
        timers.forEach(clearTimeout);
        intervals.forEach(clearInterval);
        game?.stop();
        wrap.remove();
      },
    };
  }

  private stopPractice() {
    const p = this.practice;
    this.practice = null;
    this.practiceRush = null;
    if (!p) return;
    p.stop();
    this.armAt = performance.now() + 600;
    if (this.s.phase.k === 'mgIntro') this.v.send({ t: 'practice', on: false });
  }

  // ---------- Minispiel ausführen ----------

  private startRun(s: GameState, spectator = false) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgPlay' }>;
    const def = MG_BY_ID[ph.game];
    const start = MG_UI[ph.game];
    const me = spectator ? '' : this.v.me!;
    this.rtBuf = [];
    // Klassische Spiele: oben eine Leiste mit den Zwischenständen aller
    this.full.className = 'full play';
    this.full.innerHTML = `<div class="mgstage w-${worldOf(ph.game)}"></div><div class="mgtop"><div class="livestrip"></div></div>`;
    const stage = $('.mgstage', this.full)!;
    const cd = cdEl(def, spectator);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let game: MgRun | null = null;
    let finished = false;
    const finish = (score: number) => {
      if (finished || spectator) return;
      finished = true;
      this.v.send({ t: 'score', value: score });
      // Rundenbasiert: weiter zuschauen, die anderen schießen ja noch
      if (!def.turnBased) {
        const w = el('div', 'waiting', `<div class="banner"><h2>Fertig!</h2><p>${esc(fmtScore(def, score))}</p><p class="muted">Warte auf die anderen…</p></div>`);
        stage.append(w);
      }
      // Rundenbasiert: das Spiel läuft weiter, bis alle geschossen haben
      if (def.turnBased) return;
      timers.push(
        setTimeout(() => {
          // Wer fertig ist, schaut den anderen zu, die noch spielen (sonst bleibt die eigene Szene stehen)
          const cur = this.s.phase;
          if (cur.k !== 'mgPlay' || cur.seed !== ph.seed || this.run !== run) return;
          const others = cur.teams.flat().filter((id) => id !== me && !this.s.players[id].bot && !(id in cur.scores));
          if (others.length && !def.shared) {
            game?.stop();
            game = null;
            this.run = null;
            this.startWatch(this.s, me, false);
          }
        }, 1500),
      );
    };
    let lastMir = 0;
    const self = this;
    const doneAt = this.doneAtFn();
    const ctx = {
      root: stage,
      seed: ph.seed,
      me,
      doneAt,
      teams: ph.teams,
      players: s.players,
      finish,
      // Bot-Ergebnisse kommen erst kurz nach dem Spielstart vom Host
      get bots() {
        return self.s.phase.k === 'mgPlay' ? self.s.phase.bots : undefined;
      },
      start: undefined as number | undefined,
      sendLive: (v: number) => this.v.send({ t: 'live', value: v }),
      live: () => (this.s.phase.k === 'mgPlay' ? this.s.phase.live : {}),
      mirror: {
        send: (d: object, force = false) => {
          const now = performance.now();
          if (!spectator) this.mirrors.set(me, { d, at: now });
          if (spectator || (!force && now - lastMir < 110)) return;
          lastMir = now;
          this.v.mirror(d);
        },
        get: (pid: string) => this.mirrors.get(pid) as { d: any; at: number } | undefined,
      },
      rt: {
        snaps: () => this.rtBuf,
        input: (i: { x: number; y: number; b: boolean }) => !spectator && this.v.send({ t: 'input', ...i }),
        // Auf dem Host kommen Schnappschüsse ohne Netz-Verzögerung an, sonst richtet es sich nach der Verbindung
        get delay() {
          return self.v.isHost ? 45 : self.rtDelay.value;
        },
      },
    };
    // Alle Spiele bauen ihre Szene schon während des Countdowns auf: so sieht man gleich, wo man steht.
    // Klassische Spiele bekommen den Startzeitpunkt mit und lassen ihre Uhr erst ab „Los“ laufen.
    if (!def.rt) {
      this.playStart = performance.now() + COUNTDOWN_MS;
      ctx.start = this.playStart;
    }
    game = start(ctx);
    stage.append(cd);
    sfx.count();
    for (const [i, t] of [[1, '2'], [2, '1']] as const)
      timers.push(
        setTimeout(() => {
          cd.firstElementChild!.textContent = t;
          sfx.count();
        }, i * 1000),
      );
    timers.push(
      setTimeout(() => {
        cd.remove();
        sfx.go();
        if (def.rt) return;
        // Sicherheitsnetz, falls ein Spiel nicht von selbst endet
        timers.push(setTimeout(() => game && finish(game.score()), def.duration + 1500));
      }, COUNTDOWN_MS),
    );
    const stripEl = $('.livestrip', this.full);
    const tick = timeRing(stage);
    const chips = () => {
      tick();
      const html = this.liveChips(game ? [game] : []);
      if (stripEl && stripEl.dataset.h !== html) stripEl.innerHTML = stripEl.dataset.h = html;
    };
    chips();
    const iv = setInterval(chips, 250);
    const run = {
      seed: ph.seed,
      stop: () => {
        timers.forEach(clearTimeout);
        clearInterval(iv);
        game?.stop();
      },
    };
    this.run = run;
  }

  /**
   * Zuschauen bei klassischen Minispielen: Jedes spielende Handy schickt seinen Stand,
   * hier wird für jeden Menschen dieselbe 3D-Szene nachgezeichnet. Bots stehen unten in der Liste.
   */
  private startWatch(s: GameState, exclude: string | null, countdown: boolean) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgPlay' }>;
    const def = MG_BY_ID[ph.game];
    const start = MG_UI[ph.game];
    const humans = ph.teams.flat().filter((id) => !s.players[id].bot && id !== exclude);
    // Beim Tauziehen und Blitzklatscher sieht man alle in einer Szene (auch wenn nur Bots spielen)
    const shared = !!def.shared;
    const cells = shared ? ph.teams.flat().slice(0, 1) : humans;
    if (!exclude) this.playStart = performance.now() + (countdown ? COUNTDOWN_MS : 0);
    this.full.className = 'full watching';
    this.full.innerHTML = `<div class="mghead"><span>${esc(def.name)}</span><span>${exclude ? 'Die anderen spielen noch' : 'Alle spielen auf ihrem Handy'}</span></div><div class="watch n${Math.min(4, cells.length)}">${cells
      .map((id) => `<div class="wcell"><div class="wname">${charHead(s.players[id].char)}${esc(s.players[id].name)}</div><div class="mgstage mini w-${worldOf(ph.game)}"></div></div>`)
      .join('')}</div><div class="watchbar"></div>`;
    const bar = $('.watchbar', this.full)!;
    const games: MgRun[] = [];
    bar.innerHTML = this.liveChips(games);
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!cells.length) {
      // Nur Bots: Liste reicht
      $('.watch', this.full)!.innerHTML = `<div class="banner"><h2>Die Bots spielen…</h2><p class="muted">Ergebnis kommt gleich</p></div>`;
    }
    const self = this;
    const doneAt = this.doneAtFn();
    [...this.full.querySelectorAll<HTMLElement>('.wcell .mgstage')].forEach((stage, i) => {
      const pid = cells[i];
      games.push(
        start({
          root: stage,
          seed: ph.seed,
          me: '',
          watch: pid,
          teams: ph.teams,
          players: s.players,
          finish: () => undefined,
          doneAt,
          get bots() {
            return self.s.phase.k === 'mgPlay' ? self.s.phase.bots : undefined;
          },
          start: this.playStart,
          sendLive: () => undefined,
          live: () => (this.s.phase.k === 'mgPlay' ? this.s.phase.live : {}),
          mirror: { send: () => undefined, get: (id: string) => this.mirrors.get(id) as { d: any; at: number } | undefined },
          rt: { snaps: () => [], input: () => undefined, delay: 0 },
        }),
      );
    });
    if (countdown) {
      const cd = cdEl(def, true);
      $('.watch', this.full)!.append(cd);
      timers.push(setTimeout(() => (cd.firstElementChild!.textContent = '2'), 1000));
      timers.push(setTimeout(() => (cd.firstElementChild!.textContent = '1'), 2000));
      timers.push(setTimeout(() => cd.remove(), COUNTDOWN_MS));
    }
    const iv = setInterval(() => (bar.innerHTML = this.liveChips(games)), 250);
    this.run = {
      seed: ph.seed,
      stop: () => {
        timers.forEach(clearTimeout);
        clearInterval(iv);
        games.forEach((g) => g.stop());
      },
    };
  }

  /**
   * Zwischenstände aller Teilnehmer als kleine Chips (eigener hervorgehoben).
   * Quelle: fertige Ergebnisse, Live-Werte, was das Spiel selbst weiß, die Spiegel der anderen
   * Handys, und bei Bots das feststehende Endergebnis, anteilig über die Spielzeit.
   */
  /** Für Wettlauf-Spiele: wann (performance.now) hier zum ersten Mal das Ergebnis eines Mitspielers ankam */
  private doneAtFn() {
    const seen: Record<string, number> = {};
    return () => {
      const cur = this.s.phase;
      if (cur.k === 'mgPlay') for (const id of Object.keys(cur.scores)) seen[id] ??= performance.now();
      return seen;
    };
  }

  private liveChips(games: MgRun[]) {
    const s = this.s;
    const ph = s.phase;
    if (ph.k !== 'mgPlay') return '';
    const def = MG_BY_ID[ph.game];
    const fromGame = games.map((g) => g.live?.()).find(Boolean) ?? {};
    const now = performance.now();
    const ms = def.unit.startsWith('ms');
    const fmt = (v: number) => (def.liveFmt ? def.liveFmt(v) : ms ? `${Math.round(v)} ms` : `${Math.round(v * 10) / 10}`);
    const val = (id: string): { v: number | null; done: boolean } => {
      if (id in ph.scores) return { v: ph.scores[id], done: true };
      if (def.live) return { v: ph.live[id] ?? 0, done: false };
      if (fromGame[id] !== undefined) return { v: fromGame[id], done: false };
      const m = (this.mirrors.get(id)?.d as { sc?: number } | undefined)?.sc;
      if (typeof m === 'number') return { v: m, done: false };
      const b = ph.bots?.[id];
      if (b !== undefined && this.playStart && def.botTrace) {
        const tr = botTraceOf(def.id, def.botTrace, botDiff(s.players[id]), ph.seed, id);
        const el = Math.max(0, now - this.playStart);
        return { v: traceAt(tr, el), done: el >= tr.fin };
      }
      if (b !== undefined && this.playStart) {
        const el = Math.max(0, now - this.playStart);
        const f = Math.min(1, el / def.duration);
        if (def.botLive) {
          const v = def.botLive(b, el);
          return { v, done: v === b };
        }
        return { v: b * f, done: f >= 1 };
      }
      return { v: null, done: false };
    };
    const ffa = ph.teams.every((t) => t.length === 1);
    return ph.teams
      .map((t, ti) =>
        t
          .map((id) => {
            const p = s.players[id];
            const { v, done } = val(id);
            const team = ffa ? '' : ti === 0 ? 'ta' : 'tb';
            const val2 = v === null ? '' : unitHtml(fmt(v));
            return `<span class="wchip ${id === this.v.me ? 'me' : ''} ${done ? 'done' : ''} ${team}">${charHead(p.char)}<b>${id === this.v.me ? 'Du' : esc(p.name)}</b>${val2 ? `<small>${val2}</small>` : ''}</span>`;
          })
          .join(''),
      )
      .join(ffa ? '' : '<span class="wvs">VS</span>');
  }


  private stopRun() {
    if (!this.run) return;
    this.run.stop();
    this.run = null;
  }
}

export { CHAR_BY_ID };

/** 3-2-1 mit dem Hinweis, was man gleich tun muss */
function cdEl(def: { id: string; name: string; controls: string }, watching = false) {
  return el('div', 'countdown', `<b>3</b><div class="cdhint"><strong>${esc(def.name)}</strong>${watching ? '' : esc(def.controls)}</div>`);
}

/** Restzeit als Ring: liest die Zeitanzeige des Spiels und färbt den Rand entsprechend */
function timeRing(stage: HTMLElement) {
  let max = 0;
  return () => {
    const t = stage.querySelector<HTMLElement>('[data-time]');
    if (!t) return;
    const v = parseFloat(t.textContent ?? '');
    if (!Number.isFinite(v)) return;
    max = Math.max(max, v);
    t.style.setProperty('--f', String(max ? v / max : 1));
    t.classList.toggle('soon', v <= 5);
  };
}

/** Zylinder, aus dem die Karte kommt */
const HAT = `<svg class="hat" viewBox="0 0 210 170" aria-hidden="true"><ellipse cx="105" cy="158" rx="86" ry="10" fill="rgba(60,25,10,.28)"/><path d="M40 34h130l-16 112q-1 10-11 10H67q-10 0-11-10z" fill="#8b46e0"/><path d="M40 34h38l-4 122h-7q-10 0-11-10z" fill="#a66cf0"/><path d="M132 34h38l-16 112q-1 10-11 10h-15z" fill="#6f30bf"/><path d="M43 56h124l-4 24H47z" fill="#ffd166" stroke="#1d1b26" stroke-width="4" stroke-linejoin="round"/><path d="M40 34h130l-16 112q-1 10-11 10H67q-10 0-11-10z" fill="none" stroke="#1d1b26" stroke-width="4" stroke-linejoin="round"/><ellipse cx="105" cy="30" rx="98" ry="20" fill="#8b46e0" stroke="#1d1b26" stroke-width="4"/><ellipse cx="105" cy="28" rx="62" ry="11" fill="#2a0f4a" stroke="#1d1b26" stroke-width="3"/></svg>`;

/** Plätze mit Gleichstand (gleiche Werte = gleicher Platz) */
function placesOf(vals: number[][]) {
  return vals.map((v, i) => {
    let k = i;
    while (k > 0 && vals[k - 1].every((x, j) => x === v[j])) k--;
    return k + 1;
  });
}

/** Bunte Konfetti-Schnipsel aus einem Element; mit target fliegen sie danach dort hinein */
function confettiBurst(from: Element, n = 18, target?: Element) {
  const r = from.getBoundingClientRect();
  const x0 = r.left + r.width / 2;
  const y0 = r.top + r.height / 2;
  const t = target?.getBoundingClientRect();
  const cols = ['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f', '#9b5de5', '#ffffff'];
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i');
    d.className = 'cfx';
    d.style.left = `${x0}px`;
    d.style.top = `${y0}px`;
    d.style.background = cols[i % cols.length];
    document.body.append(d);
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 70;
    const bx = Math.cos(a) * sp;
    const by = Math.sin(a) * sp - 40;
    const rot = (Math.random() - 0.5) * 900;
    const frames: Keyframe[] = [
      { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
      { transform: `translate(${bx}px,${by}px) rotate(${rot / 2}deg) scale(1)`, opacity: 1, offset: t ? 0.45 : 0.6 },
    ];
    if (t) frames.push({ transform: `translate(${t.left + t.width / 2 - x0}px,${t.top + t.height / 2 - y0}px) rotate(${rot}deg) scale(0.4)`, opacity: 0.2 });
    else frames.push({ transform: `translate(${bx * 1.3}px,${by + 90}px) rotate(${rot}deg) scale(0.8)`, opacity: 0 });
    const anim = d.animate(frames, { duration: 850 + Math.random() * 450, easing: 'cubic-bezier(.2,.7,.4,1)', delay: Math.random() * 80 });
    anim.onfinish = () => d.remove();
  }
}

/** Was ein Item tut, in drei Wörtern */
const ITEM_SHORT: Record<ItemId, string> = {
  double: 'zwei Würfel',
  mini: 'nur 1 bis 3',
  magnet: 'klaut 5 Konfetti',
  whoopee: 'wer landet, zahlt dir 10',
  gum: 'wer vorbeikommt, klebt fest',
  itch: 'einer würfelt nur bis 3',
  umbrella: 'schützt von allein',
  gift: 'geheim',
};

const HURRY_BTN = `<div class="okrow"><button class="btn white" data-act="hurry">Drängeln: noch ${RUSH_MS / 1000} s</button></div>`;
const OK_BTN = '<div class="okrow"><button class="btn green" data-act="ok">Weiter</button></div>';
