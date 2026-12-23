import { botDiff, botTraceOf, traceAt } from '../minigames/botTrace';
import { cookieBot, cookieShape, cookieSvg, decodeLines, type Pt } from '../minigames/cookieShapes';
import { charSvg } from '../art/chars';
import { BOARD } from '../core/board';
import { BONUS } from '../core/bonus';
import { CHAR_BY_ID, ITEMS } from '../core/chars';
import { BEE_PRICE, CHERRY_FINE, CHERRY_MAX, CHERRY_PRICE, FERRY_PRICE, MAX_ITEMS, RUSH_MS, SHOP, SHOPKEEPER, TROPHY_PRICE, type Action, type GameState, type ItemId, type Player } from '../core/types';
import { COUNTDOWN_MS, MG_BY_ID, catOfTeams, fmtScore } from '../minigames/defs';
import { RtDelay } from '../net/delay';
import { RT_HZ, cleanInput, type RtInput, type RtSnap } from '../minigames/rt/types';
import { makeRng } from '../core/rng';
import { MG_UI } from '../minigames';
import type { MgRun } from '../minigames/types';
import { BoardView3D } from '../three/boardView3d';
import { $, el, esc, vibrate } from './dom';
import { ICON } from './icons';
import { sfx } from './sfx';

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
  private diceTimer: ReturnType<typeof setInterval> | null = null;
  private s!: GameState;

  constructor(
    parent: HTMLElement,
    private v: ViewCtx,
  ) {
    this.root = el('div', 'game' + (v.controller ? ' controller' : ''));
    this.root.innerHTML = `<div class="players"></div><div class="boardwrap"><div class="roundpill"></div></div><div class="panel"></div>`;
    parent.append(this.root);
    this.overlay = el('div', 'overlay');
    this.full = el('div', 'full');
    this.full.hidden = true;
    parent.append(this.overlay, this.full);
    this.players = $('.players', this.root)!;
    this.panel = $('.panel', this.root)!;
    this.pill = $('.roundpill', this.root)!;
    this.board = new BoardView3D($('.boardwrap', this.root)!);
    this.board.onChoose = (to) => {
      const ph = this.s.phase;
      if (ph.k === 'branch' && ph.pid === v.me) v.send({ t: 'branch', to });
    };
    this.panel.addEventListener('click', (e) => this.onClick(e));
    this.overlay.addEventListener('click', (e) => this.onClick(e));
    this.full.addEventListener('click', (e) => this.onClick(e));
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
    document.body.classList.remove('fullon');
    this.stopRun();
    if (this.wheelTimer) clearTimeout(this.wheelTimer);
    if (this.diceTimer) clearInterval(this.diceTimer);
    this.board.destroy();
    this.root.remove();
    this.overlay.remove();
    this.full.remove();
  }

  private onClick(e: Event) {
    const b = (e.target as Element).closest('[data-act]') as HTMLElement | null;
    if (!b) return;
    const act = b.dataset.act!;
    sfx.tap();
    if (act === 'roll') this.v.send({ t: 'roll' });
    else if (act === 'item') this.v.send({ t: 'item', item: b.dataset.item as ItemId });
    else if (act === 'branch') this.v.send({ t: 'branch', to: Number(b.dataset.to) });
    else if (act === 'buy') this.v.send({ t: 'buy', yes: b.dataset.yes === '1' });
    else if (act === 'duel') this.v.send({ t: 'duel', pid: b.dataset.pid! });
    else if (act === 'shop') this.v.send({ t: 'shop', item: (b.dataset.item || null) as ItemId | null });
    else if (act === 'hurry') this.v.send({ t: 'hurry' });
    else if (act === 'ferry') this.v.send({ t: 'ferry', yes: b.dataset.yes === '1' });
    else if (act === 'plant') this.v.send({ t: 'plant', yes: b.dataset.yes === '1' });
    else if (act === 'map') this.toggleMap();
    else if (act === 'bee') this.v.send({ t: 'bee', pid: b.dataset.pid || null });
    else if (act === 'ready') this.v.send({ t: 'ready' });
    else if (act === 'practice') this.startPractice();
    else if (act === 'skip') this.v.send({ t: 'skip' });
    else if (act === 'ok') this.v.send({ t: 'ok' });
    else if (act === 'lobby') this.v.send({ t: 'lobby' });
    else if (act === 'menu') dispatchEvent(new CustomEvent('sp-menu'));
  }

  update(s: GameState) {
    this.s = s;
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
    this.pill.textContent = `Runde ${Math.min(s.round, s.settings.rounds)}/${s.settings.rounds}${fin ? ' · Finale' : ''}`;
    this.pill.classList.toggle('final', fin);

    this.sounds(s);
    this.renderPanel(s);
    this.renderOverlay(s);
    this.renderFull(s);
  }

  private pcard(s: GameState, p: Player, active: boolean) {
    const team = s.settings.mode === 'teams' ? ` t${p.team}` : '';
    return `<div class="pcard${active ? ' active' : ''}${team}">
      ${p.id === this.v.me ? '<span class="me">DU</span>' : ''}
      ${charSvg(p.char)}
      <div class="nm">${esc(p.name)}${p.bot ? ' 🤖' : ''}</div>
      <div class="nums"><span>${ICON.trophy}${p.trophies}</span><span>${ICON.confetti}${p.confetti}</span></div>
      ${!p.bot && !p.connected ? '<span class="off">offline</span>' : ''}
      <div class="items">${p.items.map((i) => `<i title="${ITEMS[i].name}"></i>`).join('')}</div>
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
          this.v.toast('Du bist dran!');
        } else this.v.toast(`${s.players[ph.pid].name} ist dran`);
      }
      if (ph.k === 'roll') sfx.dice();
      if (ph.k === 'order' && ph.ranking) sfx.win();
      if (ph.k === 'bee' || (ph.k === 'event' && ph.kind === 'bee')) sfx.buzz();
      else if (ph.k === 'shop') sfx.item();
      else if (ph.k === 'ferry') sfx.go();
      else if (ph.k === 'plant') sfx.item();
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
    const key = JSON.stringify([ph.k, 'pid' in ph ? ph.pid : '', ph.k === 'turn' ? [ph.usedItem, ph.dice, ph.max] : 0, p?.items, p?.confetti, p?.trophies, ph.k === 'move' ? ph.left : 0, ph.k === 'trophy' ? ph.canBuy : 0, ph.k === 'event' ? ph.text + ph.stage : '', ph.k === 'mgResult' ? ph.step : '', s.round, ph.k === 'duel' ? [ph.options, ph.spun] : 0, ph.k === 'ferry' ? ph.ride : 0, ph.k === 'order' ? [ph.need, ph.ranking, me ? ph.rolls[me] : 0] : 0, 'hurry' in ph ? ph.hurry : 0, this.mapOn]);
    if (key === this.keys.panel) return;
    this.keys.panel = key;
    const my = p
      ? `<div class="mycard">${charSvg(p.char)}<b>${esc(p.name)}</b><div class="nums"><span>${ICON.trophy}${p.trophies}</span><span>${ICON.confetti}${p.confetti}</span></div></div>`
      : this.v.guest
        ? '<div class="muted" style="text-align:center">Du schaust zu</div>'
        : '';
    let html = '';
    const status = (t: string, sub = '') => `<div class="status">${t}${sub ? `<small>${sub}</small>` : ''}</div>`;
    switch (ph.k) {
      case 'order': {
        const myTurn = !!me && ph.need.includes(me) && !this.v.isTv;
        const mine2 = me ? ph.rolls[me]?.at(-1) : undefined;
        html = myTurn
          ? status(ph.tie ? 'Gleichstand! Nochmal würfeln' : 'Wer fängt an?', 'Die höchste Zahl beginnt') + `<button class="btn big pink" data-act="roll">Würfeln</button>`
          : ph.ranking
            ? status('Reihenfolge steht!')
            : status(mine2 ? `Du hast eine ${mine2}` : 'Startwürfeln…', ph.need.length ? `Warte auf ${ph.need.map((id) => esc(this.name(id))).join(', ')}` : '');
        break;
      }
      case 'roundIntro':
        html = status(`Runde ${s.round} von ${s.settings.rounds}`);
        break;
      case 'turn':
        if (mine) {
          const items =
            !ph.usedItem && p!.items.length
              ? `<div class="row">${p!.items
                  .map((i) => `<button class="btn white" data-act="item" data-item="${i}" title="${esc(ITEMS[i].text)}">${ITEMS[i].name}</button>`)
                  .join('')}</div>`
              : '';
          const extra = ph.dice > 1 ? 'Doppelwürfel aktiv: 2–12' : ph.max < 6 ? 'Mini-Würfel aktiv: 1–3' : 'Optional: erst ein Item benutzen';
          html = status('Du bist dran!', p!.items.length || ph.usedItem ? extra : `Pokal: ${this.trophyHint(s, me!)}`) + items + `<button class="btn big pink" data-act="roll">Würfeln</button>`;
        } else html = status(`${esc(this.name(ph.pid))} ist dran`, 'überlegt…');
        break;
      case 'roll':
        html = status(ph.pid === this.v.me ? 'Du würfelst…' : `${esc(this.name(ph.pid))} würfelt…`);
        break;
      case 'move':
        html = ph.left > 0 ? status(ph.pid === this.v.me ? 'Du läufst' : `${esc(this.name(ph.pid))} läuft`, `noch ${ph.left} ${ph.left === 1 ? 'Feld' : 'Felder'}`) : status(`${esc(this.name(ph.pid))} ${ph.pid === this.v.me ? 'landest' : 'landet'}…`);
        break;
      case 'branch':
        html = mine
          ? status('Wähle deinen Weg') +
            `<div class="row">${ph.options
              .map((o, i) => `<button class="btn ${i ? 'pink' : 'blue'}" data-act="branch" data-to="${o}">${esc(BOARD.spaces[o].label ?? 'Weg ' + (i + 1))}</button>`)
              .join('')}</div>${BOARD.hint ? `<div class="muted" style="text-align:center">${esc(BOARD.hint)}</div>` : ''}`
          : status(`${esc(this.name(ph.pid))} wählt einen Weg…`);
        break;
      case 'trophy':
        if (mine && ph.canBuy)
          html =
            status('Pokal kaufen?', `Kostet ${TROPHY_PRICE} Konfetti, du hast ${p!.confetti}`) +
            `<div class="row"><button class="btn big green" data-act="buy" data-yes="1">Kaufen!</button><button class="btn white" data-act="buy" data-yes="0">Nein danke</button></div>`;
        else if (mine) html = status('Zu wenig Konfetti', `Ein Pokal kostet ${TROPHY_PRICE}`) + OK_BTN;
        else html = status(`${esc(this.name(ph.pid))} ist am Pokal`, ph.canBuy ? 'überlegt…' : `hat zu wenig Konfetti`) + (!ph.canBuy && this.mayOk(s, ph.pid) ? OK_BTN : '');
        break;
      case 'shop':
        if (mine) {
          const full = p!.items.length >= MAX_ITEMS;
          html =
            status('„Möchtest du was kaufen?“', `${SHOPKEEPER} vom Geschenkeladen · Du hast ${p!.confetti} Konfetti`) +
            `<div class="row">${SHOP.map(
              (o) =>
                `<button class="btn shopbtn ${o.item === 'double' ? 'pink' : 'blue'}" data-act="shop" data-item="${o.item}" title="${esc(ITEMS[o.item].text)}"${p!.confetti < o.price || full ? ' disabled' : ''}>${ITEMS[o.item].name}<small>${o.price} Konfetti · ${o.item === 'double' ? '2–12' : '1–3'}</small></button>`,
            ).join('')}</div><button class="btn white" data-act="shop" data-item="">Nichts kaufen</button>`;
        } else
          html =
            status(`${esc(this.name(ph.pid))} stöbert im Geschenkeladen…`, ph.hurry === 'on' ? 'muss sich gleich entscheiden' : 'lässt sich in Ruhe beraten');
        break;
      case 'ferry': {
        const where = esc(BOARD.areas[BOARD.spaces[ph.to].area ?? 0]?.to ?? 'hinüber');
        if (ph.ride) html = status(`${ph.pid === me ? 'Du fährst' : `${esc(this.name(ph.pid))} fährt`} mit der Fähre`, where);
        else if (mine)
          html =
            status(`Fähre ${where}?`, `Kostet ${FERRY_PRICE} Konfetti, du hast ${p!.confetti}${ph.left > 0 ? ` · danach noch ${ph.left} ${ph.left === 1 ? 'Feld' : 'Felder'}` : ''}`) +
            `<div class="row"><button class="btn big blue" data-act="ferry" data-yes="1">Übersetzen!</button><button class="btn white" data-act="ferry" data-yes="0">${ph.left > 0 ? 'Weiterlaufen' : 'Nein danke'}</button></div>`;
        else html = status(`${esc(this.name(ph.pid))} steht am Steg…`, `Fähre ${where}?`);
        break;
      }
      case 'plant': {
        const n = Object.values(s.cherries ?? {}).filter((o) => o === ph.pid).length;
        html = mine
          ? status('Schnapp-Kirsche pflanzen?', `Kostet ${CHERRY_PRICE} Konfetti, du hast ${p!.confetti} · Wer genau darauf landet, gibt dir einen Pokal${n ? ` · deine ${n + 1}. von ${CHERRY_MAX}` : ''}`) +
            `<div class="row"><button class="btn big pink" data-act="plant" data-yes="1">Pflanzen!</button><button class="btn white" data-act="plant" data-yes="0">${ph.left > 0 ? 'Weiterlaufen' : 'Nein danke'}</button></div>`
          : status(`${esc(this.name(ph.pid))} steht am Sahnetupfer…`, 'Pflanzt sie eine Schnapp-Kirsche?');
        break;
      }
      case 'bee':
        html = mine
          ? status('„Pssst … brauchst du einen Pokal?“', `Die Schummelhummel klaut für ${BEE_PRICE} Konfetti einen Pokal`) +
            `<div class="row">${ph.options
              .map(
                (o) =>
                  `<button class="btn pink" data-act="bee" data-pid="${o}">${esc(s.players[o].name)} <small>(${s.players[o].trophies} Pokale)</small></button>`,
              )
              .join('')}</div><button class="btn white" data-act="bee" data-pid="">Nein danke</button>`
          : status(`${esc(this.name(ph.pid))} verhandelt mit der Schummelhummel…`);
        break;
      case 'event':
        html = status(esc(ph.text)) + (ph.stage !== 'announce' && this.mayOk(s, ph.pid) ? OK_BTN : '');
        break;
      case 'duel':
        if (!ph.spun) html = status('Duell!', 'Das Rad bestimmt den Einsatz…');
        else
          html = mine
            ? status('Duell! Wen forderst du heraus?', stakeText(ph)) +
              `<div class="row">${ph.options
                .map(
                  (o) =>
                    `<button class="btn pink" data-act="duel" data-pid="${o}">${esc(s.players[o].name)} <small>(${ph.trophy ? `${s.players[o].trophies} ${s.players[o].trophies === 1 ? 'Pokal' : 'Pokale'}` : s.players[o].confetti})</small></button>`,
                )
                .join('')}</div>`
            : status(`${esc(this.name(ph.pid))} fordert jemanden zum Duell…`, stakeText(ph));
        break;
      case 'mgIntro':
      case 'mgPlay':
        html = status('Minispiel!');
        break;
      case 'mgResult':
        html = status(ph.step === 'stand' ? 'Zwischenstand' : 'Auswertung');
        break;
      default:
        html = status('Finale');
    }
    // Entscheidungen ohne Zeitlimit: Wer dran ist, sieht den Countdown, sobald der Host drängelt; der Host den Knopf dazu
    if ('hurry' in ph) {
      const deciding = ph.k === 'order' ? !!me && ph.need.includes(me) : mine;
      if (deciding) html = this.rushBar(ph.hurry === 'on', 'Der Host drängelt!') + html;
      else html += this.rushBar(ph.hurry === 'on') + (this.v.isHost && ph.hurry === 'can' && me ? HURRY_BTN : '');
    }
    // Controller-Handy: Karte zum Selbst-Umschauen ein- und ausblenden
    if (this.v.guest && !this.v.controller) html = my + html;
    if (this.v.controller) html = my + html + `<button class="btn white mapToggle" data-act="map">${this.mapOn ? 'Karte zu' : 'Karte ansehen'}</button>`;
    // Die Knopfleiste (Verlassen, Notiz, Ton) wohnt am Controller-Handy im Steuerfeld: beim Neuzeichnen behalten
    const tb = $('.topbar', this.panel);
    this.panel.innerHTML = html;
    if (tb) this.panel.append(tb);
  }

  /** Controller-Handy zeigt die Karte (wie im Handy-Modus, mit Selbst-Umschauen) */
  private mapOn = false;
  private toggleMap() {
    this.mapOn = !this.mapOn;
    this.root.classList.toggle('mapon', this.mapOn);
    // Knopfleiste mitnehmen: mit Karte oben aufs Brett, sonst ins Steuerfeld
    const tb = $('.topbar', this.root);
    if (tb) (this.mapOn ? $('.boardwrap', this.root)! : this.panel).append(tb);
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

  private trophyHint(s: GameState, me: string) {
    const p = s.players[me];
    if (s.trophyBack) return `weg, ein neuer kommt in Runde ${s.trophyBack}`;
    return p.confetti >= TROPHY_PRICE ? 'du hast genug Konfetti!' : `noch ${TROPHY_PRICE - p.confetti} Konfetti nötig`;
  }

  // ---------- Overlay über dem Brett ----------

  private renderOverlay(s: GameState) {
    const ph = s.phase;
    const key = JSON.stringify([ph.k, ph.k === 'roll' ? ph.value : 0, ph.k === 'event' ? ph.text : '', ph.k === 'trophy' ? ph.pid : '', s.round, ph.k === 'order' ? [ph.tie, ph.ranking] : 0, ph.k === 'duel' ? ph.spun : 0, ph.k === 'ferry' ? ph.ride : 0, 'hurry' in ph ? ph.hurry : 0]);
    if (key === this.keys.overlay) return;
    this.keys.overlay = key;
    if (this.diceTimer) {
      clearInterval(this.diceTimer);
      this.diceTimer = null;
    }
    let html = '';
    if (ph.k === 'order') {
      html = ph.ranking
        ? `<div class="banner sun slim"><h2>${esc(this.name(ph.ranking[0]))} ${ph.ranking[0] === this.v.me ? 'fängst' : 'fängt'} an!</h2><p>Reihenfolge: ${ph.ranking.map((id) => esc(this.name(id))).join(' → ')}</p></div>`
        : ph.tie
          ? `<div class="banner red slim"><h2>Gleichstand!</h2><p>Wer dieselbe Zahl hat, würfelt nochmal.</p></div>`
          : `<div class="banner sun slim"><h2>Wer fängt an?</h2><p>Alle würfeln. Die höchste Zahl beginnt.</p></div>`;
    } else if (ph.k === 'roundIntro') {
      const fin = s.round > s.settings.rounds - 3;
      const bonus = s.round === 1 && s.bonus ? BONUS[s.bonus] : null;
      html = `<div class="banner sun"><h2>Runde ${s.round}</h2><p>von ${s.settings.rounds}</p>${
        fin ? '<p>Finale! Blaue und rote Felder zählen jetzt doppelt.</p>' : ''
      }${
        BOARD.fixedTrophy === undefined
          ? ''
          : s.trophyBack
            ? `<p>Kein Pokal auf der Torte, ein neuer kommt in Runde ${s.trophyBack}.</p>`
            : '<p>Oben auf der Torte wartet ein Pokal!</p>'
      }${bonus ? `<p class="bonus"><b>Bonus-Pokal: ${esc(bonus.title)}</b>Am Ende gibt es einen Extra-Pokal für ${esc(bonus.text)}.</p>` : ''}</div>`;
    } else if (ph.k === 'event') {
      const cls = ph.kind === 'bee' ? 'bee' : ph.kind === 'cherry' ? 'cherry' : ph.tone === 'blue' ? 'blue' : ph.tone === 'red' ? 'red' : 'green';
      // Ereignisse mit Animation: Banner oben, damit man das Brett sieht
      html = ph.title
        ? `<div class="banner ${cls} slim"><h2>${esc(ph.title)}</h2><p>${esc(ph.text)}</p></div>`
        : `<div class="banner ${cls}"><h2 style="font-size:clamp(24px,6vw,40px)">${esc(ph.text)}</h2><p>${esc(this.name(ph.pid))}</p></div>`;
    } else if (ph.k === 'duel') {
      const label = ph.trophy ? 'Pokal' : `${ph.stake} Konfetti`;
      html = ph.spun
        ? `<div class="banner red slim"><h2>Duell um ${esc(ph.trophy ? 'einen Pokal' : label)}!</h2><p>${esc(this.name(ph.pid))} ${ph.pid === this.v.me ? 'darfst' : 'darf'} jemanden herausfordern.</p></div>`
        : `<div class="banner red slim duelwheel"><h2>Duell!</h2><p>Worum wird gespielt?</p><div class="slots">${this.slotHtml('Einsatz', ph.stakes, label, true)}</div></div>`;
    } else if (ph.k === 'shop') {
      html = `<div class="banner teal slim"><h2>Geschenkeladen</h2><p>${SHOP.map((o) => `${ITEMS[o.item].name}: ${o.price} Konfetti`).join(' · ')}</p></div>`;
    } else if (ph.k === 'ferry') {
      const where = esc(BOARD.areas[BOARD.spaces[ph.to].area ?? 0]?.to ?? 'hinüber');
      html = ph.ride
        ? `<div class="banner blue slim"><h2>Leinen los!</h2><p>Die Fähre fährt ${where}.</p></div>`
        : `<div class="banner blue slim"><h2>Fähre</h2><p>${where[0].toUpperCase() + where.slice(1)} für ${FERRY_PRICE} Konfetti</p></div>`;
    } else if (ph.k === 'plant') {
      html = `<div class="banner cherry slim"><h2>Sahnetupfer</h2><p>Schnapp-Kirsche für ${CHERRY_PRICE} Konfetti: Wer genau darauf landet, gibt dem Besitzer einen Pokal (ohne Pokal ${CHERRY_FINE} Konfetti).</p></div>`;
    } else if (ph.k === 'bee') {
      html = `<div class="banner bee slim"><h2>Schummelhummel</h2><p>„Pssst … brauchst du einen Pokal?“</p></div>`;
    } else if (ph.k === 'trophy') {
      html = `<div class="banner sun"><h2>Pokal!</h2><p>${ph.canBuy ? `${esc(this.name(ph.pid))} ${ph.pid === this.v.me ? 'kannst' : 'kann'} ihn für ${TROPHY_PRICE} Konfetti kaufen` : 'Leider zu wenig Konfetti'}</p></div>`;
    }
    const tvOk = !this.v.me && this.v.isHost && ((ph.k === 'event' && ph.stage !== 'announce') || (ph.k === 'trophy' && !ph.canBuy));
    if (tvOk) html = html.replace(/<\/div>$/, `${OK_BTN}</div>`);
    // Fernseher als Host: Drängeln-Knopf, wenn jemand lange überlegt
    else if (!this.v.me && this.v.isHost && 'hurry' in ph && ph.hurry === 'can')
      html = html ? html.replace(/<\/div>$/, `${HURRY_BTN}</div>`) : `<div class="banner sun slim">${HURRY_BTN}</div>`;
    this.overlay.innerHTML = html;
    this.overlay.classList.toggle('top', !!$('.slim', this.overlay));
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
    const show = ['mgIntro', 'mgPlay', 'mgResult', 'final', 'over'].includes(ph.k);
    this.full.hidden = !show;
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
    if (!show) {
      this.keys.full = '';
      this.full.innerHTML = '';
      return;
    }
    const me = this.v.me;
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
    this.full.className = 'full scroll';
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
  }

  private teamsHtml(s: GameState, teams: string[][], ready?: string[], practicing?: string[]) {
    const ffa = teams.every((t) => t.length === 1);
    const cls = (i: number) => (ffa ? '' : i === 0 ? 'a' : 'b');
    return `<div class="teams">${teams
      .map(
        (t, i) =>
          `<div class="team ${cls(i)}">${t
            .map((id) => `<span class="rd ${ready?.includes(id) ? 'ok' : ''} ${practicing?.includes(id) ? 'pr' : ''}" title="${esc(s.players[id].name)}">${charSvg(s.players[id].char)}</span>`)
            .join('')}</div>`,
      )
      .join('<span class="vs">VS</span>')}</div>`;
  }

  /** Minispiel-Ankündigung mit Glücksrad. Das Rad wird nur einmal aufgebaut, damit es nicht neu startet. */
  private renderIntro(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgIntro' }>;
    const def = MG_BY_ID[ph.game];
    const me = this.v.me;
    const key = JSON.stringify([ph.game, ph.teams, ph.duel, ph.trophy, ph.pool]);
    if (key !== this.introKey) {
      this.introKey = key;
      if (this.wheelTimer) clearTimeout(this.wheelTimer);
      const sub = ph.duel
        ? `${esc(this.name(ph.teams[0][0]))} gegen ${esc(this.name(ph.teams[1][0]))} · Einsatz ${ph.trophy ? 'ein Pokal' : `${ph.duel} Konfetti`}`
        : 'Erst der Modus, dann das Spiel';
      const modes = ph.modes?.length ? ph.modes : [CAT_LABEL[catOfTeams(ph.teams, ph.teams.flat().length)]];
      const mode = ph.mode ?? modes[0];
      const spinMode = modes.length > 1;
      // Steht der Modus noch nicht fest, bleibt auch das Spiel offen (sonst wäre es schon verraten)
      const spinGame = ph.pool.length > 1 || spinMode;
      this.full.className = 'full scroll';
      this.full.innerHTML = `<div class="mgintro">
        <div class="banner ${ph.duel ? 'red' : 'sun'} slim" style="justify-self:center"><h2>${ph.duel ? 'Duell!' : 'Minispiel!'}</h2><p>${sub}</p></div>
        <div class="slots">
          ${this.slotHtml('Modus', modes, mode, spinMode)}
          ${this.slotHtml('Spiel', ph.pool.map((id) => MG_BY_ID[id].name), def.name, spinGame)}
        </div>
        <div class="introteams" ${spinMode ? 'hidden' : ''}></div>
        <div class="reveal" ${spinMode || spinGame ? 'hidden' : ''}>
          <div class="card" style="text-align:center">
            <h2 style="font-size:clamp(32px,9vw,54px);margin:0 0 4px">${esc(def.name)}</h2>
            <p style="font-weight:700;margin:6px 0">${esc(def.rules)}</p>
            <p class="muted">Steuerung: ${esc(def.controls)}</p>
          </div>
        </div>
        <div class="introbtns" ${spinMode || spinGame ? 'hidden' : ''}></div>
      </div>`;
      const slots = [...this.full.querySelectorAll<HTMLElement>('.slot')];
      const later = (ms: number, fn: () => void) => setTimeout(() => this.introKey === key && fn(), ms);
      // Erstes Rad: Modus
      const tMode = spinMode ? 3000 : 0;
      if (spinMode) {
        this.spinSlot(slots[0], 2800, () => this.introKey === key, 150);
        later(tMode, () => {
          slots[0].classList.add('done');
          sfx.go();
          const t = $<HTMLElement>('.introteams', this.full);
          if (t) t.hidden = false;
        });
      }
      // Zweites Rad: Spiel
      if (spinGame) {
        this.spinSlot(slots[1], 3000, () => this.introKey === key, tMode + 400);
        later(tMode + 3400, () => {
          slots[1].classList.add('done');
          sfx.go();
        });
      }
      if (spinMode || spinGame)
        this.wheelTimer = setTimeout(
          () => {
            if (this.introKey !== key) return;
            const r = $<HTMLElement>('.reveal', this.full);
            if (r) r.hidden = false;
            const b = $<HTMLElement>('.introbtns', this.full);
            if (b) b.hidden = false;
          },
          spinGame ? tMode + 3700 : tMode + 400,
        );
    }
    // Bereit-Anzeige und Knöpfe aktualisieren, ohne das Rad anzufassen
    const inGame = me && ph.teams.flat().includes(me);
    const ready = me && ph.ready.includes(me);
    const btn = inGame
      ? ready
        ? '<div class="status" style="color:#fff">Warte auf die anderen…</div>'
        : '<button class="btn big green" data-act="ready">Bereit!</button>'
      : '';
    const practiceBtn = inGame ? '<button class="btn white" data-act="practice">Üben</button>' : '';
    const hostBtn =
      (this.v.isHost && (!inGame || ready) ? '<button class="btn white" data-act="skip">Sofort starten</button>' : '') + practiceBtn;
    const teams = $('.introteams', this.full);
    if (teams) teams.innerHTML = this.teamsHtml(s, ph.teams, ph.ready, ph.practicing);
    const btns = $('.introbtns', this.full);
    if (btns && btns.dataset.k !== btn + hostBtn) {
      btns.dataset.k = btn + hostBtn;
      btns.innerHTML = btn + hostBtn;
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
        return `<div class="res ${ph.winners.includes(id) ? 'win' : ''}"><span class="pl">${i + 1}</span>${charSvg(p.char)}<div>${esc(p.name)}<div class="muted">${esc(fmtScore(def, ph.scores[id]))}</div></div><span class="gain ${r < 0 || tm?.from === id ? 'neg' : ''}">${gain}</span></div>`;
      })
      .join('');
    const meWon = this.v.me && ph.winners.includes(this.v.me);
    const title = !ph.winners.length ? 'Unentschieden!' : meWon ? 'Gewonnen!' : `${ph.winners.map((w) => esc(s.players[w].name)).join(' & ')} ${ph.winners.length > 1 ? 'gewinnen' : 'gewinnt'}!`;
    return `<div class="mgintro">
      <div class="card" style="text-align:center"><span class="cat">${esc(def.name)}</span><h2 style="font-size:clamp(32px,8vw,52px);margin-top:10px">${title}</h2></div>
      <div class="results">${rows}</div>
      ${def.id === 'cookie' ? this.cookieGallery(s, order) : ''}
      <p class="muted" style="text-align:center;color:#fff">${ph.trophyMove ? 'Der Duell-Sieger nimmt dem Verlierer einen Pokal ab!' : ph.trophy ? 'Pokal-Duell: Der Verlierer hatte keinen Pokal, also gibt es 20 Konfetti.' : ph.duel ? 'Der Duell-Sieger bekommt den Einsatz vom Verlierer.' : 'Belohnung in Konfetti.'}</p>
    </div>`;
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
        return `<div class="res stand ${places[i] === 1 ? 'win' : ''} ${p.id === this.v.me ? 'meRow' : ''}" data-pid="${p.id}" style="animation-delay:${i * 0.18}s"><span class="pl">${places[i]}</span>${charSvg(p.char)}<div>${esc(p.name)}${
          teams ? ` <span class="tag">Team ${p.team === 0 ? 'Blau' : 'Rot'}</span>` : ''
        }<div class="nums">${ICON.trophy}${p.trophies}<span style="width:10px"></span>${ICON.confetti}<b class="cf">${before(p)}</b></div></div>${gain}</div>`;
      })
      .join('');
    let head = '';
    if (teams) {
      const sum = (t: number, k: 'trophies' | 'confetti') => Object.values(s.players).filter((p) => p.team === t).reduce((a, p) => a + p[k], 0);
      head = `<p class="muted" style="text-align:center;color:#fff">Team Blau: ${sum(0, 'trophies')} Pokale, ${sum(0, 'confetti')} Konfetti · Team Rot: ${sum(1, 'trophies')} Pokale, ${sum(1, 'confetti')} Konfetti</p>`;
    }
    const left = s.settings.rounds - s.round;
    const sub = s.settings.mgOnly
      ? 'Testmodus: nur Minispiele'
      : left > 0
        ? `Noch ${left} ${left === 1 ? 'Runde' : 'Runden'}`
        : 'Gleich kommt das Finale';
    return `<div class="mgintro">
      <div class="card" style="text-align:center"><span class="cat">Zwischenstand</span><h2 class="leadh" style="font-size:clamp(28px,7vw,44px);margin-top:10px">Vor dem Minispiel…</h2><p class="muted">${sub}</p></div>
      ${head}
      <div class="results">${rows}</div>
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
      setTimeout(() => {
        if (!alive()) return;
        const top = byPid.get(rank[0].id);
        if (top) confettiBurst(top.querySelector('svg') ?? top, 26);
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
    if ((me && !ok.includes(me)) || (!me && this.v.isHost)) html += `<button class="btn big green pop" data-act="ok">${label} ▸</button>`;
    if (humans.length > 1 || !me) {
      if (wait.length && (!me || ok.includes(me) || humans.length > 1))
        html += `<p class="okwait">${me && ok.includes(me) ? 'Warte auf ' : 'Noch nicht fertig: '}${wait.map((p) => esc(p.name)).join(', ')}</p>`;
    }
    bar.innerHTML = html;
  }

  private finalView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'final' }>;
    const aw = ph.awards
      .map(
        (a) => `<div class="card" style="text-align:center"><h2>${esc(a.title)}</h2><p class="muted">${esc(a.text)}</p>
        <div class="teams">${a.pids.length ? a.pids.map((id) => `<span class="team">${charSvg(s.players[id].char)}</span>`).join('') : '<p>Niemand</p>'}</div>
        <p style="font-weight:800">${a.pids.map((id) => esc(s.players[id].name)).join(', ')} ${a.pids.length ? '+1 Pokal' : ''}</p></div>`,
      )
      .join('');
    return `<div class="mgintro"><div class="banner sun" style="justify-self:center"><h2>Bonus-Pokal!</h2></div>${aw}${this.v.isHost ? '<button class="btn white" data-act="skip">Zur Siegerehrung</button>' : ''}</div>`;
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
    } else headline = `${esc(rank[0].name)} gewinnt!`;
    const podium = [1, 0, 2]
      .filter((i) => rank[i])
      .map((i) => {
        const p = rank[i];
        const h = [150, 105, 75][i];
        const col = ['#ffd166', '#d8d2c4', '#e0a274'][i];
        return `<div class="col">${charSvg(p.char)}<b>${esc(p.name)}</b><div class="blk" style="height:${h}px;background:${col}">${i + 1}</div></div>`;
      })
      .join('');
    const list = rank
      .map(
        (p, i) =>
          `<div class="res ${i === 0 ? 'win' : ''}"><span class="pl">${i + 1}</span>${charSvg(p.char)}<div>${esc(p.name)}${teams ? ` <span class="tag">Team ${p.team === 0 ? 'Blau' : 'Rot'}</span>` : ''}<div class="muted">${p.stats.mgWins} Minispiel-Siege</div></div><span class="gain">${p.trophies}× ${ICON.trophy.replace('<svg', '<svg width="22" height="22"')} ${p.confetti}</span></div>`,
      )
      .join('');
    return `<div class="mgintro">
      <div class="banner sun" style="justify-self:center"><h2>${headline}</h2></div>
      <div class="podium">${podium}</div>
      <div class="results">${list}</div>
      <div class="row">${this.v.isHost ? '<button class="btn big green" data-act="lobby">Nochmal spielen</button>' : ''}<button class="btn white" data-act="menu">Hauptmenü</button></div>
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
    const strip = !def.rt;
    const wrap = el(
      'div',
      `full practice ${strip ? 'play' : ''}`,
      `<div class="mghead"><span>Üben: ${esc(def.name)}</span><span>${esc(def.controls)}</span></div>${
        strip ? '<div class="pracbar"><span>Übung – zählt nicht</span><button class="btn white small" data-pr="quit">Beenden</button></div>' : ''
      }<div class="mgstage"></div><div>${strip ? '' : '<div class="pracbar"><span>Übung – zählt nicht</span><button class="btn white small" data-pr="quit">Beenden</button></div>'}</div>`,
    );
    this.root.append(wrap);
    const stage = $('.mgstage', wrap)!;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const intervals: ReturnType<typeof setInterval>[] = [];
    let game: MgRun | null = null;
    let done = false;
    const finish = (score: number) => {
      if (done) return;
      done = true;
      const w = el(
        'div',
        'waiting',
        `<div class="banner"><h2>Übung vorbei!</h2><p>${esc(fmtScore(def, score))}</p><div class="row" style="justify-content:center;gap:10px;margin-top:8px"><button class="btn green" data-pr="again">Nochmal</button><button class="btn white" data-pr="quit">Zurück</button></div></div>`,
      );
      // Rundenbasiert: kurz weiterschauen lassen, dann die Karte
      timers.push(setTimeout(() => stage.append(w), def.turnBased ? 1200 : 300));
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
    const cd = el('div', 'countdown', '3');
    stage.append(cd);
    sfx.count();
    for (const [i, t] of [[1, '2'], [2, '1']] as const)
      timers.push(
        setTimeout(() => {
          cd.textContent = t;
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
      if (!b) return;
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
    if (!p) return;
    p.stop();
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
    const strip = !def.rt;
    this.full.className = strip ? 'full play' : 'full';
    this.full.innerHTML = `<div class="mghead"><span>${esc(def.name)}</span><span>${spectator ? 'Live dabei' : esc(def.controls)}</span></div>${
      strip ? '<div class="livestrip"></div>' : ''
    }<div class="mgstage"></div><div></div>`;
    const stage = $('.mgstage', this.full)!;
    const cd = el('div', 'countdown', '3');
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
          cd.textContent = t;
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
    const iv = stripEl ? setInterval(() => (stripEl.innerHTML = this.liveChips(game ? [game] : [])), 250) : undefined;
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
    this.full.className = 'full';
    this.full.innerHTML = `<div class="mghead"><span>${esc(def.name)}</span><span>${exclude ? 'Die anderen spielen noch' : 'Du schaust zu'}</span></div><div class="watch n${Math.min(4, cells.length)}">${cells
      .map((id) => `<div class="wcell"><div class="wname">${charSvg(s.players[id].char)}${esc(s.players[id].name)}</div><div class="mgstage mini"></div></div>`)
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
      const cd = el('div', 'countdown', '3');
      $('.watch', this.full)!.append(cd);
      timers.push(setTimeout(() => (cd.textContent = '2'), 1000));
      timers.push(setTimeout(() => (cd.textContent = '1'), 2000));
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
            return `<span class="wchip ${id === this.v.me ? 'me' : ''} ${done ? 'done' : ''} ${team}">${charSvg(p.char)}<b>${id === this.v.me ? 'Du' : esc(p.name)}</b><small>${
              v === null ? (p.bot ? 'Bot' : 'spielt…') : fmt(v)
            }</small></span>`;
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

const HURRY_BTN = `<div class="row"><button class="btn white" data-act="hurry">Drängeln: noch ${RUSH_MS / 1000} s</button></div>`;
const OK_BTN = '<div class="row okrow"><button class="btn big green" data-act="ok">Weiter ▸</button></div>';
