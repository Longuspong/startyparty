import { charSvg } from '../art/chars';
import { BOARD } from '../core/board';
import { CHAR_BY_ID, ITEMS } from '../core/chars';
import { TROPHY_PRICE, type Action, type GameState, type ItemId, type Player } from '../core/types';
import { COUNTDOWN_MS, MG_BY_ID, catOfTeams } from '../minigames/defs';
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
  send: (a: Action) => void;
  toast: (t: string) => void;
}

const CAT_LABEL = { ffa: 'Jeder gegen jeden', '2v2': '2 gegen 2', '1v3': 'Einer gegen alle' } as const;

export class GameView {
  root: HTMLElement;
  private board: BoardView3D;
  private players: HTMLElement;
  private panel: HTMLElement;
  private overlay: HTMLElement;
  private full: HTMLElement;
  private pill: HTMLElement;
  private keys = { panel: '', overlay: '', full: '' };
  private lastFx = -1;
  private lastPhase = '';
  private lastPos: Record<string, number> = {};
  private run: { seed: number; stop: () => void } | null = null;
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

  destroy() {
    this.stopRun();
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
    else if (act === 'ready') this.v.send({ t: 'ready' });
    else if (act === 'skip') this.v.send({ t: 'skip' });
    else if (act === 'lobby') this.v.send({ t: 'lobby' });
    else if (act === 'menu') dispatchEvent(new CustomEvent('sp-menu'));
  }

  update(s: GameState) {
    this.s = s;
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

  private name(id: string) {
    return id === this.v.me ? 'Du' : (this.s.players[id]?.name ?? '?');
  }

  private sounds(s: GameState) {
    const ph = s.phase;
    const key = ph.k + ('pid' in ph ? ph.pid : '');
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
      if (ph.k === 'event' && ph.stage !== 'result') ph.tone === 'blue' ? sfx.plus() : ph.tone === 'red' ? sfx.minus() : sfx.item();
      if (ph.k === 'mgResult' && this.v.me && ph.winners.includes(this.v.me)) sfx.win();
      if (ph.k === 'over') sfx.win();
    }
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
    const key = JSON.stringify([ph.k, 'pid' in ph ? ph.pid : '', ph.k === 'turn' ? [ph.usedItem, ph.dice, ph.max] : 0, p?.items, p?.confetti, p?.trophies, ph.k === 'move' ? ph.left : 0, ph.k === 'trophy' ? ph.canBuy : 0, ph.k === 'event' ? ph.text : '', s.round]);
    if (key === this.keys.panel) return;
    this.keys.panel = key;
    const my = p
      ? `<div class="mycard">${charSvg(p.char)}<b>${esc(p.name)}</b><div class="nums"><span>${ICON.trophy}${p.trophies}</span><span>${ICON.confetti}${p.confetti}</span></div></div>`
      : '';
    let html = '';
    const status = (t: string, sub = '') => `<div class="status">${t}${sub ? `<small>${sub}</small>` : ''}</div>`;
    switch (ph.k) {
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
              .join('')}</div><div class="muted" style="text-align:center">Die Abkürzung ist kürzer, hat aber mehr rote Felder.</div>`
          : status(`${esc(this.name(ph.pid))} wählt einen Weg…`);
        break;
      case 'trophy':
        if (mine && ph.canBuy)
          html =
            status('Pokal kaufen?', `Kostet ${TROPHY_PRICE} Konfetti, du hast ${p!.confetti}`) +
            `<div class="row"><button class="btn big green" data-act="buy" data-yes="1">Kaufen!</button><button class="btn white" data-act="buy" data-yes="0">Nein danke</button></div>`;
        else if (mine) html = status('Zu wenig Konfetti', `Ein Pokal kostet ${TROPHY_PRICE}`);
        else html = status(`${esc(this.name(ph.pid))} ist am Pokal`, ph.canBuy ? 'überlegt…' : `hat zu wenig Konfetti`);
        break;
      case 'event':
        html = status(esc(ph.text));
        break;
      case 'mgIntro':
      case 'mgPlay':
        html = status('Minispiel!');
        break;
      case 'mgResult':
        html = status('Auswertung');
        break;
      default:
        html = status('Finale');
    }
    if (this.v.controller) html = my + html;
    this.panel.innerHTML = html;
  }

  private trophyHint(s: GameState, me: string) {
    const p = s.players[me];
    return p.confetti >= TROPHY_PRICE ? 'du hast genug Konfetti!' : `noch ${TROPHY_PRICE - p.confetti} Konfetti nötig`;
  }

  // ---------- Overlay über dem Brett ----------

  private renderOverlay(s: GameState) {
    const ph = s.phase;
    const key = JSON.stringify([ph.k, ph.k === 'roll' ? ph.value : 0, ph.k === 'event' ? ph.text : '', ph.k === 'trophy' ? ph.pid : '', s.round]);
    if (key === this.keys.overlay) return;
    this.keys.overlay = key;
    if (this.diceTimer) {
      clearInterval(this.diceTimer);
      this.diceTimer = null;
    }
    let html = '';
    if (ph.k === 'roundIntro') {
      const fin = s.round > s.settings.rounds - 3;
      html = `<div class="banner sun"><h2>Runde ${s.round}</h2><p>von ${s.settings.rounds}</p>${
        fin ? '<p>Finale! Blaue und rote Felder zählen jetzt doppelt.</p>' : ''
      }</div>`;
    } else if (ph.k === 'event') {
      const cls = ph.tone === 'blue' ? 'blue' : ph.tone === 'red' ? 'red' : 'green';
      html = ph.title
        ? `<div class="banner ${cls}"><h2 style="font-size:clamp(26px,7vw,44px)">${esc(ph.title)}</h2><p>${esc(ph.text)}</p></div>`
        : `<div class="banner ${cls}"><h2 style="font-size:clamp(24px,6vw,40px)">${esc(ph.text)}</h2><p>${esc(this.name(ph.pid))}</p></div>`;
    } else if (ph.k === 'trophy') {
      html = `<div class="banner sun"><h2>Pokal!</h2><p>${ph.canBuy ? `${esc(this.name(ph.pid))} ${ph.pid === this.v.me ? 'kannst' : 'kann'} ihn für ${TROPHY_PRICE} Konfetti kaufen` : 'Leider zu wenig Konfetti'}</p></div>`;
    }
    this.overlay.innerHTML = html;
  }

  // ---------- Vollbild: Minispiele und Ende ----------

  private renderFull(s: GameState) {
    const ph = s.phase;
    const show = ['mgIntro', 'mgPlay', 'mgResult', 'final', 'over'].includes(ph.k);
    this.full.hidden = !show;
    this.board.setPaused(show);
    if (ph.k !== 'mgPlay' || (this.run && this.run.seed !== ph.seed)) this.stopRun();
    if (!show) {
      this.keys.full = '';
      this.full.innerHTML = '';
      return;
    }
    const me = this.v.me;
    if (ph.k === 'mgPlay') {
      const playing = me && ph.teams.flat().includes(me) && !this.v.isTv;
      if (playing) {
        if (!this.run) this.startRun(s);
        return;
      }
      this.full.className = 'full scroll';
      this.full.innerHTML = this.liveView(s);
      return;
    }
    const key = JSON.stringify([ph.k, ph.k === 'mgIntro' ? ph.ready : 0, ph.k === 'mgIntro' ? ph.game : 0]);
    if (key === this.keys.full) return;
    this.keys.full = key;
    this.full.className = 'full scroll';
    if (ph.k === 'mgIntro') this.full.innerHTML = this.introView(s);
    else if (ph.k === 'mgResult') this.full.innerHTML = this.resultView(s);
    else if (ph.k === 'final') this.full.innerHTML = this.finalView(s);
    else if (ph.k === 'over') this.full.innerHTML = this.overView(s);
  }

  private teamsHtml(s: GameState, teams: string[][], ready?: string[]) {
    const ffa = teams.every((t) => t.length === 1);
    const cls = (i: number) => (ffa ? '' : i === 0 ? 'a' : 'b');
    return `<div class="teams">${teams
      .map(
        (t, i) =>
          `<div class="team ${cls(i)}">${t
            .map((id) => `<span class="rd ${ready?.includes(id) ? 'ok' : ''}" title="${esc(s.players[id].name)}">${charSvg(s.players[id].char)}</span>`)
            .join('')}</div>`,
      )
      .join('<span class="vs">VS</span>')}</div>`;
  }

  private introView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgIntro' }>;
    const def = MG_BY_ID[ph.game];
    const cat = s.settings.mode === 'teams' ? '2 gegen 2' : CAT_LABEL[catOfTeams(ph.teams, s.order.length)];
    const me = this.v.me;
    const inGame = me && ph.teams.flat().includes(me);
    const ready = me && ph.ready.includes(me);
    const btn = inGame
      ? ready
        ? '<div class="status">Warte auf die anderen…</div>'
        : '<button class="btn big green" data-act="ready">Bereit!</button>'
      : '';
    const hostBtn = this.v.isHost && (!inGame || ready) ? '<button class="btn white" data-act="skip">Sofort starten</button>' : '';
    return `<div class="mgintro">
      <div class="card" style="text-align:center">
        <span class="cat">${cat}</span>
        <h2 style="font-size:clamp(34px,9vw,56px);margin:10px 0 4px">${esc(def.name)}</h2>
        <p style="font-weight:700;margin:6px 0">${esc(def.rules)}</p>
        <p class="muted">Steuerung: ${esc(def.controls)}</p>
      </div>
      ${this.teamsHtml(s, ph.teams, ph.ready)}
      ${btn}${hostBtn}
    </div>`;
  }

  private liveView(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgPlay' }>;
    const def = MG_BY_ID[ph.game];
    const max = Math.max(10, ...Object.values(ph.live));
    const rows = s.order
      .map((id) => {
        const p = s.players[id];
        const done = id in ph.scores;
        const bar = def.live ? `<div class="livebar"><i style="width:${(((ph.live[id] ?? 0) / max) * 100).toFixed(0)}%"></i></div>` : '';
        return `<div class="res">${'<span></span>'}${charSvg(p.char)}<div>${esc(p.name)}${bar}</div><span class="tag">${done || p.bot ? (p.bot && !done ? 'Bot' : 'fertig') : 'spielt…'}</span></div>`;
      })
      .join('');
    return `<div class="mgintro"><div class="card" style="text-align:center"><h2>${esc(def.name)}</h2><p class="muted">Läuft gerade auf den Handys…</p></div>${this.teamsHtml(s, ph.teams)}<div class="results">${rows}</div></div>`;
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
        return `<div class="res ${ph.winners.includes(id) ? 'win' : ''}"><span class="pl">${i + 1}</span>${charSvg(p.char)}<div>${esc(p.name)}<div class="muted">${ph.scores[id] ?? '–'} ${esc(def.unit)}</div></div><span class="gain">${r ? '+' + r : ''}</span></div>`;
      })
      .join('');
    const meWon = this.v.me && ph.winners.includes(this.v.me);
    const title = !ph.winners.length ? 'Unentschieden!' : meWon ? 'Gewonnen!' : `${ph.winners.map((w) => esc(s.players[w].name)).join(' & ')} gewinnt!`;
    return `<div class="mgintro">
      <div class="card" style="text-align:center"><span class="cat">${esc(def.name)}</span><h2 style="font-size:clamp(32px,8vw,52px);margin-top:10px">${title}</h2></div>
      <div class="results">${rows}</div>
      <p class="muted" style="text-align:center;color:#fff">Belohnung in Konfetti. Weiter geht's gleich…</p>
      ${this.v.isHost ? '<button class="btn white" data-act="skip">Weiter</button>' : ''}
    </div>`;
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
    return `<div class="mgintro"><div class="banner sun" style="justify-self:center"><h2>Bonus-Pokale!</h2></div>${aw}${this.v.isHost ? '<button class="btn white" data-act="skip">Zur Siegerehrung</button>' : ''}</div>`;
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

  // ---------- Minispiel ausführen ----------

  private startRun(s: GameState) {
    const ph = s.phase as Extract<GameState['phase'], { k: 'mgPlay' }>;
    const def = MG_BY_ID[ph.game];
    const start = MG_UI[ph.game];
    const me = this.v.me!;
    this.full.className = 'full';
    this.full.innerHTML = `<div class="mghead"><span>${esc(def.name)}</span><span>${esc(def.controls)}</span></div><div class="mgstage"></div><div></div>`;
    const stage = $('.mgstage', this.full)!;
    const cd = el('div', 'countdown', '3');
    stage.append(cd);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let game: MgRun | null = null;
    let finished = false;
    const finish = (score: number) => {
      if (finished) return;
      finished = true;
      this.v.send({ t: 'score', value: score });
      const w = el('div', 'waiting', `<div class="banner"><h2>Fertig!</h2><p>${score} ${esc(def.unit)}</p><p class="muted">Warte auf die anderen…</p></div>`);
      stage.append(w);
      timers.push(setTimeout(() => game?.stop(), 1200));
    };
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
        game = start({
          root: stage,
          seed: ph.seed,
          me,
          teams: ph.teams,
          players: s.players,
          finish,
          sendLive: (v) => this.v.send({ t: 'live', value: v }),
          live: () => (this.s.phase.k === 'mgPlay' ? this.s.phase.live : {}),
        });
        // Sicherheitsnetz, falls ein Spiel nicht von selbst endet
        timers.push(setTimeout(() => game && finish(game.score()), def.duration + 1500));
      }, COUNTDOWN_MS),
    );
    this.run = {
      seed: ph.seed,
      stop: () => {
        timers.forEach(clearTimeout);
        game?.stop();
      },
    };
  }

  private stopRun() {
    if (!this.run) return;
    this.run.stop();
    this.run = null;
  }
}

export { CHAR_BY_ID };
