import qrcode from 'qrcode-generator';
import { charSvg } from '../art/chars';
import { CHARS, DIFF_NAMES } from '../core/chars';
import { BOARDS, BOARD_LIST, DEFAULT_BOARD, setBoard } from '../core/board';
import { Engine } from '../core/engine';
import { ROUNDS, fitRounds, minRounds, recRounds, roundsAfter } from '../core/rounds';
import type { Action, CharId, Difficulty, GameState, Settings } from '../core/types';
import { NetClient, NetHost, newCode } from '../net/peer';
import { MINIGAMES, MG_BY_ID, SLOT_LABEL, slotsOf, type Slot } from '../minigames/defs';
import { GameLogger, cleanRemote, type RemoteLog } from '../log/gameLog';
import { clearLogs, findOpenLog, loadLogs, logsSize, saveLog, shareOrDownload } from '../log/logStore';
import { PerfTracker, deviceInfo } from '../log/perf';
import { noteSheet } from './notes';
import { $, esc, store } from './dom';
import { GameView } from './gameView';
import { ICON } from './icons';
import { canScan, scanRoom } from './scan';
import { isMuted, sfx, toggleMute, unlockAudio } from './sfx';
import { cleanReloadParam, hardReload, markUpdates, updateButton } from './update';

type Role = 'solo' | 'host' | 'client';

interface Session {
  role: Role;
  me: string | null;
  engine?: Engine;
  host?: NetHost;
  client?: NetClient;
}

interface Save {
  s: GameState;
  me: string | null;
  ts: number;
}

const app = $('#app')!;
let sess: Session | null = null;
let state: GameState | null = null;
let view: GameView | null = null;
let screen = '';
let netWarn = '';
let lastLobbyKey = '';

const profile = store.get<{ name: string; char: CharId }>('profile', { name: '', char: 'fox' });
let myId = store.get('pid', '');
if (!myId) {
  myId = 'p' + Math.random().toString(36).slice(2, 10);
  store.set('pid', myId);
}
const saveProfile = () => store.set('profile', profile);

// ---------- Hilfen ----------

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(t: string) {
  let e = $('.toast');
  if (!e) {
    e = document.createElement('div');
    e.className = 'toast';
    document.body.append(e);
  }
  e.textContent = t;
  e.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (e!.hidden = true), 1600);
}

function confirmBox(text: string): Promise<boolean> {
  return new Promise((res) => {
    const d = document.createElement('div');
    d.className = 'overlay';
    d.style.zIndex = '90';
    d.style.background = 'rgba(0,0,0,.45)';
    d.innerHTML = `<div class="banner"><h2 style="font-size:28px">${esc(text)}</h2><div class="row" style="margin-top:14px"><button class="btn pink" data-y>Ja</button><button class="btn white" data-n>Nein</button></div></div>`;
    d.addEventListener('click', (e) => {
      const t = e.target as Element;
      if (t.closest('[data-y]')) (d.remove(), res(true));
      else if (t.closest('[data-n]')) (d.remove(), res(false));
    });
    document.body.append(d);
  });
}

let wakeLock: { release(): Promise<void> } | null = null;
async function keepAwake() {
  try {
    wakeLock = await (navigator as unknown as { wakeLock: { request(t: string): Promise<typeof wakeLock> } }).wakeLock.request('screen');
  } catch {
    /* nicht unterstützt */
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (sess) void keepAwake();
    sess?.client?.poke();
  }
});

function send(a: Action) {
  if (!sess) return;
  if (sess.engine) {
    sess.engine.dispatch(sess.me, a, true);
    // Solo: "Nochmal spielen" startet direkt neu, ohne Lobby
    if (sess.role === 'solo' && a.t === 'lobby') sess.engine.dispatch(sess.me, { t: 'start' }, true);
  } else sess.client?.send(a);
}

function joinUrl(code: string) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  const peer = new URLSearchParams(location.search).get('peer');
  if (peer) u.searchParams.set('peer', peer);
  u.searchParams.set('join', code);
  return u.toString();
}

function qrSvg(text: string) {
  // Wenig Fehlerkorrektur = größere Kästchen; der Rand von 4 ist vorgeschrieben, sonst zicken manche Kameras
  const q = qrcode(0, 'L');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
}

function topbar(extra = '') {
  return `<div class="topbar">${extra}<button class="iconbtn" data-mute aria-label="Ton an/aus">${isMuted() ? ICON.mute : ICON.sound}</button></div>`;
}

document.addEventListener('click', (e) => {
  const t = e.target as Element;
  const m = t.closest('[data-mute]');
  if (m) {
    toggleMute();
    m.innerHTML = isMuted() ? ICON.mute : ICON.sound;
  }
  if (t.closest('[data-exit]')) void leave(true);
  if (t.closest('[data-note]')) openNote();
  if (t.closest('[data-pause]') && state) send({ t: 'pause', on: !(state.paused || state.pauseNext) });
  if (t.closest('[data-update]')) void askUpdate();
});

/** Neueste Version laden (ohne Browserdaten zu löschen). Mitten im Spiel erst nachfragen. */
async function askUpdate() {
  const inGame = !!state && screen === 'game' && state.phase.k !== 'over';
  const host = !!sess?.engine;
  if (
    inGame &&
    !(await confirmBox(host ? 'Neu laden? Danach geht es mit „Letzte Party fortsetzen“ weiter.' : 'Neu laden? Du kommst danach von selbst zurück in die Party.'))
  )
    return;
  // Mitspieler kehren nach dem Neuladen von selbst in den Raum zurück
  void hardReload(sess?.client && state ? state.code : undefined);
}
document.addEventListener('pointerdown', unlockAudio, { capture: true });
addEventListener('sp-menu', () => void leave(false));

// ---------- Spiel-Log ----------

/** Der Host (bzw. Solo) schreibt mit; Mitspieler schicken Notizen, Bildrate und Fehler an ihn */
let logger: GameLogger | null = null;
/** Beim Fortsetzen nach einem Reload: altes Log weiterschreiben */
let resumeLog = false;
let logSaveTimer: ReturnType<typeof setTimeout> | undefined;
/** Meldungen, die gerade nicht an den Host geschickt werden konnten */
let pendingLogs: RemoteLog[] = [];
let errCount = 0;
const perf = new PerfTracker();

function flushLog() {
  clearTimeout(logSaveTimer);
  logSaveTimer = undefined;
  if (logger) saveLog(logger.rec);
}

function observeLog(e: Engine, s: GameState) {
  if (sess?.engine !== e || s.code === '') return;
  if (s.phase.k === 'lobby') {
    if (logger) {
      logger.observe(s);
      flushLog();
      logger = null;
    }
    resumeLog = false;
    return;
  }
  if (!logger) {
    const old = resumeLog ? findOpenLog(s.code) : null;
    resumeLog = false;
    logger = new GameLogger(s, { role: sess.role === 'solo' ? 'solo' : 'host', device: deviceInfo(), build: __BUILD__ }, undefined, old ?? undefined);
    logger.onDirty = () => {
      if (!logSaveTimer) logSaveTimer = setTimeout(flushLog, 2500);
    };
  }
  logger.observe(s);
}

/** Notiz, Bildrate oder Fehler dieses Geräts ins Log bringen */
function logLocal(d: RemoteLog) {
  if (sess?.engine) logger?.remote(sess.me, d, state);
  else if (sess?.client) {
    if (!sess.client.log(d)) pendingLogs.push(d);
  }
}

function flushPending() {
  if (!sess?.client || !pendingLogs.length) return;
  const rest: RemoteLog[] = [];
  for (const d of pendingLogs) if (!sess.client.log(d)) rest.push(d);
  pendingLogs = rest.slice(-30);
}

/** Bildrate pro Minispiel messen (auf jedem Gerät) */
function trackPerf(s: GameState) {
  const game = s.phase.k === 'mgPlay' ? s.phase.game : '';
  if (game === perf.running) return;
  const r = perf.end();
  if (r) logLocal({ e: 'perf', ...r, device: deviceInfo(), ...(sess?.client ? { net: sess.client.netStats() } : {}) });
  if (game) perf.begin(game);
}

addEventListener('pagehide', flushLog);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushLog());
const logErr = (msg: string) => {
  if (sess && errCount++ < 20) logLocal({ e: 'err', msg: msg.slice(0, 300) });
};
addEventListener('error', (e) => logErr(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => logErr(String((e.reason as Error)?.message ?? e.reason)));

function openNote() {
  noteSheet((tags, text) => {
    logLocal({ e: 'note', tags, text });
    toast(sess?.client && pendingLogs.length ? 'Notiz wird gesendet, sobald die Verbindung steht' : 'Notiz gespeichert');
  });
}

// ---------- Sitzung ----------

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function attachEngine(e: Engine) {
  e.onRt((snap) => {
    sess?.host?.broadcastRt(snap);
    view?.onRt(snap);
  });
  e.onChange((s) => {
    state = s;
    observeLog(e, s);
    sess?.host?.broadcast(s);
    if (!saveTimer)
      saveTimer = setTimeout(() => {
        saveTimer = undefined;
        if (sess?.engine === e) store.set('save', { s: e.s, me: sess.me, ts: Date.now() } satisfies Save);
      }, 800);
    render();
  });
}

function teardown() {
  flushLog();
  logger = null;
  perf.end();
  pendingLogs = [];
  sess?.engine?.destroy();
  sess?.host?.destroy();
  sess?.client?.destroy();
  view?.destroy();
  view = null;
  sess = null;
  state = null;
  netWarn = '';
  void wakeLock?.release().catch(() => {});
  wakeLock = null;
}

async function leave(ask: boolean) {
  if (ask && state && state.phase.k !== 'over' && !(await confirmBox('Spiel wirklich verlassen?'))) return;
  if (sess?.engine && state && (state.phase.k === 'over' || state.phase.k === 'lobby')) store.del('save');
  if (sess?.client) sess.client.send({ t: 'leave' });
  $('.pauseov')?.remove();
  teardown();
  history.replaceState(null, '', location.pathname + (new URLSearchParams(location.search).get('peer') ? `?peer=${new URLSearchParams(location.search).get('peer')}` : ''));
  go('menu');
}

function startSolo(settings: Partial<Settings>) {
  // Zum Ausprobieren: ?feld=event&ereignis=cannon
  const q = new URLSearchParams(location.search);
  const debug = q.has('feld') || q.has('ereignis') ? { space: q.get('feld') ?? undefined, event: q.get('ereignis') ?? undefined } : undefined;
  const e = new Engine({ code: 'SOLO', display: 'player', debug });
  // Nur im Entwicklungsserver: Engine für automatische Browser-Tests erreichbar
  if (import.meta.env.DEV) (window as unknown as { __engine: Engine }).__engine = e;
  sess = { role: 'solo', me: myId, engine: e };
  attachEngine(e);
  e.addLocalPlayer(myId, profile.name, profile.char);
  e.dispatch(myId, { t: 'settings', patch: settings }, true);
  void keepAwake();
  e.dispatch(myId, { t: 'start' }, true);
}

async function startHost(tv: boolean, restore?: Save) {
  const e = restore
    ? new Engine({ code: restore.s.code, display: restore.s.display }, restore.s)
    : new Engine({ code: newCode(), display: tv ? 'tv' : 'player' });
  const me = restore ? restore.me : tv ? null : myId;
  resumeLog = !!restore;
  sess = { role: e.s.code === 'SOLO' ? 'solo' : 'host', me, engine: e };
  attachEngine(e);
  if (!restore && me) e.addLocalPlayer(me, profile.name, profile.char);
  if (sess.role === 'host') {
    const h = new NetHost(
      (pid, a) => (a.t === 'hello' ? e.dispatch(pid, { t: 'join', name: a.name, char: a.char }) : e.dispatch(pid, a)),
      (pid) => e.setConnected(pid, false),
      (ok, msg) => {
        netWarn = ok ? '' : msg;
        renderWarn();
      },
    );
    h.onMirror = (pid, d) => view?.onMirror(pid, d);
    h.onLog = (pid, d) => {
      const r = cleanRemote(d);
      if (r) logger?.remote(pid, r, e.s);
    };
    sess.host = h;
    go('wait', 'Raum wird geöffnet…');
    try {
      const code = await h.start(e.s.code, !!restore);
      e.s.code = code;
    } catch (err) {
      // schon wieder verlassen, während der Raum noch aufging
      if (sess?.host !== h) return;
      teardown();
      go('create', `Raum konnte nicht geöffnet werden (${esc((err as { type?: string }).type ?? 'Fehler')}). Bist du online?`);
      return;
    }
  }
  void keepAwake();
  state = e.s;
  render(true);
}

/** Verbunden, aber ohne eigenen Platz (Raum voll oder Spiel läuft schon): Man schaut nur zu */
function isGuest(s: GameState) {
  return sess?.role === 'client' && !s.players[myId];
}

function startClient(code: string) {
  code = code.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) return go('join', 'Der Code hat 4 Buchstaben.');
  store.set('lastCode', code);
  const c = new NetClient(
    code,
    () => ({ pid: myId, name: profile.name, char: profile.char }),
    (s) => {
      state = s;
      flushPending();
      // Zuschauer rücken nach, sobald in der Lobby ein Platz frei ist
      if (s.phase.k === 'lobby' && isGuest(s) && Object.keys(s.players).length < 4) c.send({ t: 'join', name: profile.name, char: profile.char });
      if (screen === 'wait') screen = '';
      render();
    },
    (st, msg) => {
      netWarn = st === 'online' ? '' : (msg ?? (st === 'connecting' ? 'Verbinde…' : 'Verbindung wird wiederhergestellt…'));
      if (st === 'failed' && !state) {
        teardown();
        go('join', msg ?? 'Verbindung fehlgeschlagen.');
        return;
      }
      if (!state) go('wait', netWarn || 'Verbinde…');
      else renderWarn();
    },
    (snap) => view?.onRt(snap),
  );
  c.onMirror = (pid, d) => view?.onMirror(pid, d);
  sess = { role: 'client', me: myId, client: c };
  void keepAwake();
  go('wait', 'Verbinde mit Raum ' + code + '…');
  void c.start();
}

// ---------- Darstellung ----------

/** Pause-Bildschirm für alle; der Host hat dort den Weiter-Knopf. Im Minispiel: Hinweis, dass die Pause danach kommt. */
function renderPause() {
  const s = state;
  const on = !!s && screen === 'game' && s.phase.k !== 'lobby';
  const btn = $('[data-pause]', app);
  if (btn) {
    btn.innerHTML = s?.paused || s?.pauseNext ? ICON.play : ICON.pause;
    btn.setAttribute('aria-label', s?.paused || s?.pauseNext ? 'Weiter' : 'Pause');
  }
  let ov = $('.pauseov');
  if (!on || !(s!.paused || s!.pauseNext)) {
    ov?.remove();
    return;
  }
  const host = !!sess?.engine;
  const key = `${s!.paused ? 1 : 0}${host ? 1 : 0}`;
  if (ov?.dataset.key === key) return;
  if (!ov) {
    ov = document.createElement('div');
    document.body.append(ov);
  }
  ov.dataset.key = key;
  if (s!.paused) {
    ov.className = 'pauseov';
    ov.innerHTML = `<div class="pausecard"><h2>Pause</h2><p>${host ? 'Das Spiel ist für alle angehalten.' : 'Der Host hat das Spiel angehalten.'}</p>${
      host ? `<button class="btn big green" data-pause>Weiter</button>` : '<p class="muted">Gleich geht es weiter…</p>'
    }${updateButton('btn white pauseleave')}<button class="btn white pauseleave" data-exit>Spiel verlassen</button></div>`;
    void markUpdates(ov);
  } else {
    ov.className = 'pauseov soon';
    ov.innerHTML = `<div class="pausecard"><p>Pause nach dem Minispiel</p>${host ? '<button class="btn white" data-pause>Doch nicht</button>' : ''}</div>`;
  }
}

function renderWarn() {
  let w = $('.netwarn');
  if (!netWarn) {
    w?.remove();
    return;
  }
  if (!w) {
    w = document.createElement('div');
    w.className = 'netwarn';
    document.body.append(w);
  }
  w.textContent = netWarn;
}

function render(force = false) {
  if (!sess || !state) return;
  trackPerf(state);
  // Brett der Partie (vor dem Aufbau der Ansicht)
  if (setBoard(state.settings.board) && view && state.phase.k !== 'lobby') {
    view.destroy();
    view = null;
  }
  if (state.phase.k === 'lobby') {
    if (view) {
      view.destroy();
      view = null;
    }
    renderLobby(force);
  } else {
    if (!view) {
      screen = 'game';
      // Pausieren darf nur der Host (bzw. allein: man selbst); die Pause gilt für alle
      const pauseBtn = sess.engine ? `<button class="iconbtn" data-pause aria-label="Pause">${ICON.pause}</button>` : '';
      app.innerHTML = topbar(`${pauseBtn}<button class="iconbtn" data-exit aria-label="Verlassen">${ICON.exit}</button><button class="iconbtn" data-note aria-label="Notiz">${ICON.note}</button>`);
      const isTv = sess.role === 'host' && state.display === 'tv';
      view = new GameView(app, {
        // Zuschauer haben keine eigene Figur und damit auch keine Knöpfe
        me: isGuest(state) ? null : sess.me,
        guest: isGuest(state),
        isHost: !!sess.engine,
        isTv,
        controller: sess.role === 'client' && state.display === 'tv',
        send,
        mirror: (d) => {
          if (sess?.client) sess.client.mirror(d);
          else if (sess?.host && sess.me) sess.host.broadcastMirror(sess.me, d);
        },
        toast,
      });
    }
    view.update(state);
    // Ton- und Verlassen-Knöpfe ins Brett (bzw. in die Steuerung) verschieben
    const tb = $('.topbar', app);
    const host = $('.game.controller:not(.mapon) .panel', app) ?? $('.boardwrap', app);
    if (tb && host && tb.parentElement !== host) host.append(tb);
    // Die Kopfleiste der Minispiele lässt genau so viel Platz frei, wie die Knöpfe oben rechts brauchen
    const tbw = tb?.getBoundingClientRect().width ?? 0;
    if (tbw > 0) document.body.style.setProperty('--tbw', `${Math.ceil(tbw)}px`);
  }
  renderPause();
  renderWarn();
}

function charPicker(selected: CharId, taken: CharId[] = []) {
  return `<div class="chars">${CHARS.map(
    (c) =>
      `<button class="charbtn" data-char="${c.id}" aria-pressed="${c.id === selected}" aria-label="${c.name}" ${taken.includes(c.id) && c.id !== selected ? 'disabled' : ''}>${charSvg(c.id)}</button>`,
  ).join('')}</div><div class="charname">${esc(CHARS.find((c) => c.id === selected)?.name)} der ${esc(CHARS.find((c) => c.id === selected)?.animal)}</div>`;
}

function opts<T extends string | number>(name: string, items: [T, string][], cur: T, disabled: (v: T) => boolean = () => false) {
  return `<div class="opts">${items
    .map(([v, l]) => `<button class="opt" data-opt="${name}" data-v="${v}" aria-pressed="${v === cur}" ${disabled(v) ? 'disabled' : ''}>${l}</button>`)
    .join('')}</div>`;
}

/** Rundenzahl mit − und + in 5er-Schritten, darunter die Empfehlung fürs gewählte Brett (antippen = übernehmen) */
function roundsPicker(rounds: number, board: string, mgOnly: boolean) {
  const step = (v: number, sign: string, label: string) =>
    `<button class="opt" data-opt="rounds" data-v="${v}" aria-label="${label}" ${v < minRounds(mgOnly) || v > ROUNDS.max ? 'disabled' : ''}>${sign}</button>`;
  const rec = recRounds(board);
  return `<h3>${mgOnly ? 'Anzahl Minispiele' : 'Runden'}</h3>
    <div class="stepper">${step(rounds - ROUNDS.step, '−', `${ROUNDS.step} weniger`)}<output>${rounds}</output>${step(rounds + ROUNDS.step, '+', `${ROUNDS.step} mehr`)}</div>
    ${mgOnly ? '' : `<div class="opts recrow"><button class="opt" data-opt="rounds" data-v="${rec}" aria-pressed="${rounds === rec}">Empfohlen für ${esc(BOARDS[board]?.name)}: ${rec}</button></div>`}`;
}

/** Baut einen Menü-Bildschirm neu auf. War er schon offen (z. B. Option angetippt), bleibt die Scrollposition erhalten. */
function setScreenHtml(html: string, keepScroll: boolean) {
  const top = keepScroll ? ($('.screen', app)?.scrollTop ?? 0) : 0;
  app.innerHTML = html;
  const el = $('.screen', app);
  if (el && top) el.scrollTop = top;
}

function renderLobby(force: boolean) {
  const s = state!;
  const key = JSON.stringify([s.players, s.settings, s.code, netWarn]);
  if (!force && screen === 'lobby' && key === lastLobbyKey) return;
  lastLobbyKey = key;
  const again = screen === 'lobby';
  screen = 'lobby';
  const isHost = !!sess!.engine;
  const me = sess!.me;
  const humans = Object.values(s.players);
  const bots = Math.max(0, s.settings.total - humans.length);
  const teams = s.settings.mode === 'teams';
  const url = joinUrl(s.code);
  const codeCard = isHost
    ? `<div class="card"><h2>Raum-Code</h2>
        <div class="codebox"><div><div class="code">${esc(s.code)}</div><div class="muted">Mitspieler tippen auf „Party beitreten“ und scannen dort den QR-Code oder geben den Code ein.</div></div><div class="qr">${qrSvg(url)}</div></div>
        <p class="muted" style="word-break:break-all;margin:10px 0 0">${esc(url)}</p></div>`
    : isGuest(s)
      ? `<div class="card"><h2>Raum ${esc(s.code)} ist voll</h2><p class="muted" style="margin:0">Es spielen schon vier mit, du schaust zu. Wird vor dem Start ein Platz frei, bist du automatisch dabei.</p></div>`
      : `<div class="card"><h2>Raum ${esc(s.code)}</h2><p class="muted" style="margin:0">Du bist drin! Der Host startet das Spiel.</p></div>`;
  const plist = humans
    .map((p) => {
      const tag = [p.id === me ? 'Du' : '', p.id === s.hostPid ? 'Host' : '', !p.connected ? 'offline' : ''].filter(Boolean).join(' · ');
      const teamBtn =
        teams && isHost
          ? `<button class="opt" style="flex:0" data-team="${p.id}">${p.team === 0 ? 'Blau' : 'Rot'}</button>`
          : teams
            ? `<span class="tag">${p.team === 0 ? 'Blau' : 'Rot'}</span>`
            : tag
              ? `<span class="tag">${tag}</span>`
              : '';
      return `<div class="pitem ${teams ? 't' + p.team : ''}">${charSvg(p.char)}<span>${esc(p.name)}${teams && tag ? ` <span class="muted">(${tag})</span>` : ''}</span>${teamBtn}</div>`;
    })
    .join('');
  const botRows = Array.from({ length: bots }, (_, i) => `<div class="pitem bot"><span></span><span>Bot ${i + 1}</span><span class="tag">${DIFF_NAMES[s.settings.botDiff]}</span></div>`).join('');
  const meP = me ? s.players[me] : undefined;
  const taken = humans.filter((p) => p.id !== me).map((p) => p.char);
  const charCard = meP ? `<div class="card"><h2>Deine Figur</h2>${charPicker(meP.char, taken)}</div>` : '';
  const settings = isHost
    ? `<div class="card"><h2>Einstellungen</h2>
        <h3>Modus</h3>${opts('mode', [['ffa', 'Jeder gegen jeden'], ['teams', 'Team 2 gegen 2']], s.settings.mode)}
        ${teams ? '<p class="muted">Tippe bei einem Spieler auf Blau/Rot, um das Team zu wechseln. Bots füllen auf 2 gegen 2 auf.</p>' : `<h3>Spieler insgesamt (Rest sind Bots)</h3>${opts('total', [[2, '2'], [3, '3'], [4, '4']], s.settings.total, (v) => v < humans.length)}`}
        <h3>Bot-Stärke</h3>${opts('botDiff', [['easy', 'Leicht'], ['medium', 'Mittel'], ['hard', 'Schwer']], s.settings.botDiff)}
        ${s.settings.mgOnly || BOARD_LIST.length < 2 ? '' : `<h3>Spielbrett</h3>${opts('board', BOARD_LIST, s.settings.board)}`}
        ${roundsPicker(s.settings.rounds, s.settings.board, s.settings.mgOnly)}
        ${testSettings(s.settings.mgOnly, s.settings.mgPick, s.settings.mgCat ?? '', s.settings.total)}
      </div>`
    : `<div class="status" style="color:#fff">Warte auf den Host…</div>`;
  const startBar = isHost
    ? `<div class="startbar"><button class="btn big pink" data-start ${humans.length ? '' : 'disabled'}>Spiel starten</button>
      ${humans.length ? '' : '<p>Warte auf mindestens einen Mitspieler…</p>'}</div>`
    : '';
  setScreenHtml(`<div class="barscreen">${topbar(`<button class="iconbtn" data-exit aria-label="Verlassen">${ICON.exit}</button>`)}<div class="screen"><div class="wrap">
    <div class="logo"><h1>Starty<span>Party</span></h1></div>
    ${codeCard}
    <div class="card"><h2>Spieler (${humans.length}/4)</h2><div class="plist">${plist || '<p class="muted">Noch niemand da.</p>'}${botRows}</div></div>
    ${charCard}${settings}
  </div></div>${startBar}</div>`, again);
  const root = app;
  root.querySelectorAll<HTMLElement>('[data-char]').forEach((b) =>
    b.addEventListener('click', () => {
      profile.char = b.dataset.char as CharId;
      saveProfile();
      send({ t: 'setChar', char: profile.char });
    }),
  );
  root.querySelectorAll<HTMLElement>('[data-opt]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.opt as keyof Settings;
      const v = k === 'total' || k === 'rounds' ? Number(b.dataset.v) : k === 'mgOnly' ? b.dataset.v === '1' : b.dataset.v;
      const patch = { [k]: v } as Partial<Settings>;
      send({ t: 'settings', patch: { ...patch, rounds: roundsAfter(s.settings, patch) } });
    }),
  );
  root.querySelectorAll<HTMLElement>('[data-team]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = s.players[b.dataset.team!];
      send({ t: 'setTeam', pid: p.id, team: p.team === 0 ? 1 : 0 });
    }),
  );
  $('[data-start]', root)?.addEventListener('click', () => {
    sfx.go();
    send({ t: 'start' });
  });
}

// ---------- Menüs ----------

const soloCfg = store.get<{ mode: string; diff: Difficulty; rounds: number; mgOnly?: boolean; mgPick?: string; mgCat?: Settings['mgCat']; board?: string }>('solo', { mode: '2', diff: 'medium', rounds: recRounds(DEFAULT_BOARD) });
// Früher gab es auch 5 Runden: gespeicherte Werte auf einen erlaubten Schritt bringen
soloCfg.rounds = fitRounds(soloCfg.rounds, !!soloCfg.mgOnly);

/** Testmodus: nur Minispiele, optional eine Kategorie und ein bestimmtes Spiel daraus */
function testSettings(on: boolean, pick: string, cat: string, players: number) {
  const need: Record<string, number> = { '': 1, ffa: 1, duel: 2, '2v2': 4, '1v3': 3 };
  const inCat = (c: string) => (c ? MINIGAMES.filter((m) => slotsOf(m).includes(c as Slot)) : MINIGAMES);
  const cats: [string, string][] = [['', `Alle (${MINIGAMES.length})`], ...(Object.keys(SLOT_LABEL) as Slot[]).map((c) => [c, `${SLOT_LABEL[c]} (${inCat(c).length})`] as [string, string])];
  const games: [string, string][] = [['', 'Alle der Reihe nach'], ...inCat(cat).map((m) => [m.id, m.name] as [string, string])];
  return `<h3>Spielart</h3>${opts('mgOnly', [['0', 'Normal mit Brett'], ['1', 'Nur Minispiele (Test)']], on ? '1' : '0')}
    ${
      on
        ? `<p class="muted">Kein Brett, direkt ein Minispiel nach dem anderen. Praktisch zum Ausprobieren.</p>
      <h3>Kategorie</h3>${opts('mgCat', cats, cat, (c) => need[c] > players)}
      ${need[cat] > players ? `<p class="muted">Für ${SLOT_LABEL[cat as Slot]} braucht es mehr Spieler, die Spiele laufen dann in einer kleineren Aufstellung.</p>` : ''}
      <h3>Welches Minispiel?</h3>${opts('mgPick', games, pick)}`
        : ''
    }`;
}

function go(to: string, msg = '') {
  const again = screen === to;
  screen = to;
  lastLobbyKey = '';
  const err = msg ? `<p class="${to === 'wait' ? 'muted' : 'err'}" style="${to === 'wait' ? 'color:#fff;text-align:center;font-weight:800' : ''}">${msg}</p>` : '';
  if (to === 'menu') {
    const save = store.get<Save | null>('save', null);
    const canResume = save && Date.now() - save.ts < 6 * 3600e3 && save.s.phase.k !== 'over' && save.s.phase.k !== 'lobby';
    app.innerHTML = `${topbar()}<div class="screen"><div class="wrap">
      <div class="logo"><h1>Starty<span>Party</span></h1><p>Würfeln, Minispiele, Pokale.</p></div>
      <div class="card">
        <label class="field">Dein Name<input class="txt" id="name" maxlength="14" autocomplete="nickname" placeholder="z.B. Ronny" value="${esc(profile.name)}"></label>
        <h3>Deine Figur</h3><div id="chars">${charPicker(profile.char)}</div>
      </div>
      ${canResume ? `<button class="btn big white" data-go="resume">Letzte Party fortsetzen${save!.s.code !== 'SOLO' ? ` (Raum ${esc(save!.s.code)})` : ''}</button>` : ''}
      <button class="btn big" data-go="solo">Allein gegen Bots</button>
      <button class="btn big blue" data-go="create">Party erstellen</button>
      <button class="btn big pink" data-go="join">Party beitreten</button>
      <button class="btn ghost" data-go="logs">Spiel-Logs${loadLogs().length ? ` (${loadLogs().length})` : ''}</button>
      ${updateButton('btn ghost')}
      ${err}
    </div></div>`;
    void markUpdates(app);
    const nameI = $<HTMLInputElement>('#name')!;
    nameI.addEventListener('input', () => {
      profile.name = nameI.value.slice(0, 14);
      saveProfile();
    });
    $('#chars')!.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('[data-char]') as HTMLElement | null;
      if (!b) return;
      profile.char = b.dataset.char as CharId;
      saveProfile();
      $('#chars')!.innerHTML = charPicker(profile.char);
    });
    app.querySelectorAll<HTMLElement>('[data-go]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!profile.name.trim()) {
          profile.name = CHARS.find((c) => c.id === profile.char)!.name;
          saveProfile();
        }
        const t = b.dataset.go!;
        if (t === 'resume' && save) void startHost(save.s.display === 'tv', save);
        else go(t);
      }),
    );
  } else if (to === 'solo') {
    const modes: [string, string][] = [
      ['2', '1 gegen 1'],
      ['3', 'Zu dritt'],
      ['4', 'Zu viert'],
      ['teams', 'Team 2 gegen 2'],
    ];
    setScreenHtml(`<div class="barscreen">${topbar()}<div class="screen"><div class="wrap">
      <div class="logo"><h1>Solo</h1><p>Du gegen Bots auf diesem Gerät</p></div>
      <div class="card">
        <h3>Modus</h3>${opts('mode', modes, soloCfg.mode)}
        <p class="muted">Bei „Team“ spielst du mit einem Bot gegen zwei Bots.</p>
        <h3>Bot-Stärke</h3>${opts('diff', [['easy', 'Leicht'], ['medium', 'Mittel'], ['hard', 'Schwer']], soloCfg.diff)}
        ${soloCfg.mgOnly || BOARD_LIST.length < 2 ? '' : `<h3>Spielbrett</h3>${opts('board', BOARD_LIST, soloCfg.board ?? DEFAULT_BOARD)}`}
        ${roundsPicker(soloCfg.rounds, soloCfg.board ?? DEFAULT_BOARD, !!soloCfg.mgOnly)}
        ${testSettings(!!soloCfg.mgOnly, soloCfg.mgPick ?? '', soloCfg.mgCat ?? '', soloCfg.mode === 'teams' ? 4 : Number(soloCfg.mode))}
      </div>
      <button class="btn ghost" data-back>Zurück</button>
    </div></div><div class="startbar"><button class="btn big pink" data-start>Los geht's!</button></div></div>`, again);
    app.querySelectorAll<HTMLElement>('[data-opt]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.opt as 'mode' | 'diff' | 'rounds' | 'mgOnly' | 'mgPick' | 'mgCat' | 'board';
        const v = k === 'rounds' ? Number(b.dataset.v) : k === 'mgOnly' ? b.dataset.v === '1' : b.dataset.v;
        const rounds = roundsAfter({ rounds: soloCfg.rounds, board: soloCfg.board ?? DEFAULT_BOARD, mgOnly: !!soloCfg.mgOnly }, { [k]: v });
        Object.assign(soloCfg, { [k]: v, rounds });
        // Neue Kategorie: ein Spiel, das nicht dazu gehört, ist nicht mehr gewählt
        if (k === 'mgCat' && soloCfg.mgCat && soloCfg.mgPick && !slotsOf(MG_BY_ID[soloCfg.mgPick]).includes(soloCfg.mgCat)) soloCfg.mgPick = '';
        store.set('solo', soloCfg);
        go('solo');
      }),
    );
    $('[data-start]')!.addEventListener('click', () => {
      const teams = soloCfg.mode === 'teams';
      startSolo({
        mode: teams ? 'teams' : 'ffa',
        total: teams ? 4 : Number(soloCfg.mode),
        botDiff: soloCfg.diff,
        rounds: soloCfg.rounds,
        mgOnly: !!soloCfg.mgOnly,
        mgPick: soloCfg.mgPick ?? '',
        mgCat: soloCfg.mgCat ?? '',
        board: soloCfg.board ?? DEFAULT_BOARD,
      });
    });
    $('[data-back]')!.addEventListener('click', () => go('menu'));
  } else if (to === 'create') {
    app.innerHTML = `${topbar()}<div class="screen"><div class="wrap">
      <div class="logo"><h1>Party</h1><p>Wie wollt ihr spielen?</p></div>
      <button class="card" style="text-align:left;cursor:pointer" data-mode="tv">
        <h2>Laptop/TV ist das Spielbrett</h2>
        <p style="margin:0">Dieses Gerät zeigt das Brett groß für alle. Jeder nimmt sein Handy als Controller. Ideal am Fernseher oder Laptop.</p>
      </button>
      <button class="card" style="text-align:left;cursor:pointer" data-mode="player">
        <h2>Jeder am eigenen Handy</h2>
        <p style="margin:0">Du spielst auf diesem Handy mit. Alle sehen das Brett auf ihrem eigenen Bildschirm.</p>
      </button>
      ${err}
      <p class="muted" style="color:#fff">Tipp: Am besten seid ihr im selben WLAN. Das Host-Gerät muss während des Spiels geöffnet bleiben.</p>
      <button class="btn ghost" data-back>Zurück</button>
    </div></div>`;
    app.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => void startHost(b.dataset.mode === 'tv')));
    $('[data-back]')!.addEventListener('click', () => go('menu'));
  } else if (to === 'join') {
    const pre = new URLSearchParams(location.search).get('join') ?? store.get('lastCode', '');
    app.innerHTML = `${topbar()}<div class="screen"><div class="wrap">
      <div class="logo"><h1>Beitreten</h1><p>Scanne den QR-Code oder gib den Code ein</p></div>
      <div class="card">
        <label class="field">Raum-Code<input class="txt code" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(pre)}"></label>
        <div style="height:12px"></div>
        ${canScan() ? '<button class="btn blue" style="width:100%" data-scan>QR-Code scannen</button><div style="height:12px"></div>' : ''}
        <label class="field">Dein Name<input class="txt" id="name" maxlength="14" autocomplete="nickname" value="${esc(profile.name)}"></label>
        <h3>Deine Figur</h3><div id="chars">${charPicker(profile.char)}</div>
        <div style="height:12px"></div>
        <button class="btn big pink" data-join>Beitreten</button>
        ${err}
      </div>
      <button class="btn ghost" data-back>Zurück</button>
    </div></div>`;
    const ci = $<HTMLInputElement>('#code')!;
    const nameI = $<HTMLInputElement>('#name')!;
    nameI.addEventListener('input', () => {
      profile.name = nameI.value.slice(0, 14);
      saveProfile();
    });
    $('#chars')!.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('[data-char]') as HTMLElement | null;
      if (!b) return;
      profile.char = b.dataset.char as CharId;
      saveProfile();
      $('#chars')!.innerHTML = charPicker(profile.char);
    });
    const doJoin = () => {
      if (!profile.name.trim()) {
        profile.name = CHARS.find((c) => c.id === profile.char)!.name;
        saveProfile();
      }
      startClient(ci.value);
    };
    $('[data-join]')!.addEventListener('click', doJoin);
    let scanning = false;
    $('[data-scan]')?.addEventListener('click', async () => {
      if (scanning) return;
      scanning = true;
      try {
        const code = await scanRoom();
        if (!code || !ci.isConnected) return;
        ci.value = code;
        if (profile.name.trim()) doJoin();
        else nameI.focus();
      } catch (e) {
        toast((e as Error).name === 'NotAllowedError' ? 'Die Kamera ist nicht erlaubt. Gib den Code ein oder erlaube sie in den Einstellungen.' : 'Die Kamera geht gerade nicht. Gib den Code bitte ein.');
      } finally {
        scanning = false;
      }
    });
    ci.addEventListener('keydown', (e) => e.key === 'Enter' && doJoin());
    $('[data-back]')!.addEventListener('click', () => go('menu'));
  } else if (to === 'logs') {
    const logs = loadLogs();
    const fmt = (ms: number) => new Date(ms).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const items = logs
      .slice()
      .reverse()
      .map((l) => {
        const names = l.players.map((p) => esc(p.name) + (p.bot ? ' (Bot)' : '')).join(', ');
        const mgs = l.events.filter((x) => x.e === 'mgResult').length;
        const notes = l.events.filter((x) => x.e === 'note').length;
        const dur = Math.round(((l.end ?? l.start + (l.events.at(-1)?.t ?? 0)) - l.start) / 60000);
        const one = l.settings.mgOnly && l.settings.mgPick ? ` · Test: ${esc(MG_BY_ID[l.settings.mgPick]?.name ?? l.settings.mgPick)}` : '';
        return `<li>${fmt(l.start)} · ${dur} Min.${l.end ? '' : ' · abgebrochen'}${one}<small>${names}</small><small>${mgs} ${mgs === 1 ? 'Minispiel' : 'Minispiele'} · ${notes} ${notes === 1 ? 'Notiz' : 'Notizen'}</small></li>`;
      })
      .join('');
    app.innerHTML = `${topbar()}<div class="screen"><div class="wrap">
      <div class="logo"><h1>Spiel-Logs</h1><p>Gesammelt auf diesem Gerät</p></div>
      <div class="card">
        ${logs.length ? `<ul class="loglist">${items}</ul><p class="muted">${logs.length} ${logs.length === 1 ? 'Partie' : 'Partien'}, ${Math.ceil(logsSize() / 1024)} KB</p>` : '<p>Noch keine Partien aufgezeichnet. Logs entstehen auf dem Gerät, das die Party erstellt (oder allein spielt).</p>'}
        <p class="muted">Mitgeschrieben werden Spielablauf, Minispiel-Ergebnisse, Wartezeiten, Verbindungsabbrüche, Bildrate, Fehler und eure Notizen (Stift-Knopf im Spiel). Die Logs bleiben hier, bis du sie löschst.</p>
      </div>
      ${logs.length ? '<button class="btn big blue" data-export>Exportieren</button><button class="btn white" data-clear>Alle löschen</button>' : ''}
      <button class="btn ghost" data-back>Zurück</button>
    </div></div>`;
    $('[data-export]')?.addEventListener('click', async () => {
      const r = await shareOrDownload();
      if (r !== 'cancelled') toast(r === 'shared' ? 'Geteilt' : 'Datei gespeichert');
    });
    $('[data-clear]')?.addEventListener('click', async () => {
      if (!(await confirmBox('Alle Logs löschen? Vorher exportieren!'))) return;
      clearLogs();
      go('logs');
    });
    $('[data-back]')!.addEventListener('click', () => go('menu'));
  } else if (to === 'wait') {
    app.innerHTML = `${topbar(`<button class="iconbtn" data-exit aria-label="Abbrechen">${ICON.exit}</button>`)}<div class="screen"><div class="wrap"><div class="logo"><h1>Starty<span>Party</span></h1></div>${err || '<p class="muted" style="color:#fff;text-align:center">Einen Moment…</p>'}</div></div>`;
  }
}

export function boot() {
  cleanReloadParam();
  const join = new URLSearchParams(location.search).get('join');
  // Nach dem Neuladen automatisch zurück in denselben Raum
  if (join && profile.name && store.get('lastCode', '') === join.toUpperCase()) startClient(join);
  else if (join) go('join');
  else go('menu');
}
