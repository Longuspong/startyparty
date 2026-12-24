import qrcode from 'qrcode-generator';
import { artUrl, charFig, charHead } from '../art/img';
import { CHARS, DIFF_NAMES } from '../core/chars';
import { BOARDS, BOARD_LIST, DEFAULT_BOARD, setBoard } from '../core/board';
import { Engine } from '../core/engine';
import { ROUNDS, fitRounds, minRounds, recRounds, roundsAfter } from '../core/rounds';
import type { Action, CharId, Difficulty, GameState, Settings } from '../core/types';
import { NetClient, NetHost, newCode } from '../net/peer';
import { MINIGAMES, MG_BY_ID, SLOT_LABEL, fitsPlayers, slotsOf, type Slot } from '../minigames/defs';
import { GameLogger, cleanRemote, type RemoteLog } from '../log/gameLog';
import { clearLogs, findOpenLog, loadLogs, logsSize, saveLog, shareOrDownload } from '../log/logStore';
import { PerfTracker, deviceInfo } from '../log/perf';
import { noteSheet } from './notes';
import { $, esc, store } from './dom';
import { GameView } from './gameView';
import { ICON } from './icons';
import type { Mood, Pose } from '../three/konfetti';
import { LinePicker, TALK_NAMES, getTalk, setTalk, type Talk } from './lines';
import { mister } from './mister';
import { musicState, onMusic, playMusic, setSoundLevel, soundLevel, trackFor } from './music';
import { canScan, scanRoom } from './scan';
import { sfx, unlockAudio } from './sfx';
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
    d.className = 'overlay modal';
    d.innerHTML = `<div class="banner"><h2 style="font-size:26px">${esc(text)}</h2><div class="duo" style="margin-top:14px"><button class="btn white" data-n>Nein</button><button class="btn pink" data-y>Ja</button></div></div>`;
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

/** Zurück links, Überschrift, Zahnrad rechts */
const head = (title: string, back = 'data-back', label = 'Zurück') =>
  `<header class="mhead"><button class="iconbtn" ${back} aria-label="${label}">${ICON.back}</button><h1>${title}</h1><button class="iconbtn" data-gear aria-label="Einstellungen">${ICON.gear}</button></header>`;

// ---------- Blatt von unten: Einstellungen und Menü im Spiel ----------

function closeSheet() {
  $('.sheetov')?.remove();
}

function sheet(html: string) {
  closeSheet();
  const d = document.createElement('div');
  d.className = 'sheetov';
  d.innerHTML = `<div class="sheetbox" role="dialog">${html}</div>`;
  d.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t === d || t.closest('[data-close]')) closeSheet();
  });
  document.body.append(d);
  return d;
}

const seg = (key: string, items: [string, string][], cur: string) =>
  `<div class="opts" role="group">${items.map(([v, l]) => `<button class="opt" data-${key}="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
const talkSeg = () => seg('talk', Object.entries(TALK_NAMES), getTalk());
const soundSeg = () => seg('sound', [['2', 'An'], ['1', 'Ohne Musik'], ['0', 'Aus']], String(soundLevel()));

/** Zahnrad in den Menüs, Menü-Knopf im Spiel: überall derselbe Platz oben rechts */
function openMenu() {
  const inGame = screen === 'game' && !!state;
  const paused = !!(state?.paused || state?.pauseNext);
  const logs = loadLogs().length;
  const d = sheet(`<div class="shh"><h2>${inGame ? 'Menü' : 'Einstellungen'}</h2><button class="btn small white" data-close>${inGame ? 'Weiterspielen' : 'Fertig'}</button></div>
    ${inGame && sess?.engine ? `<button class="btn ${paused ? 'green' : 'sun'}" data-pause data-close>${paused ? 'Pause beenden' : 'Pause für alle'}</button>` : ''}
    <h3>Ton</h3>${soundSeg()}
    <h3>Mister Konfetti</h3>${talkSeg()}
    <div class="duo">
      ${inGame ? '<button class="btn small white" data-note data-close>Notiz</button>' : `<button class="btn small white" data-logs data-close>Spiel-Logs${logs ? ` (${logs})` : ''}</button>`}
      ${updateButton('btn small white')}
    </div>
    ${inGame ? '<button class="btn white" data-exit data-close>Spiel verlassen</button>' : ''}`);
  void markUpdates(d);
}

document.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('[data-gear]')) {
    sfx.tap();
    openMenu();
  }
  const snd = t.closest<HTMLElement>('[data-sound]');
  if (snd) setSoundLevel(Number(snd.dataset.sound));
  if (t.closest('[data-music]')) {
    sfx.tap();
    // Der Tipp, der den Ton erst freigibt, soll die Musik nicht gleich wieder ausschalten
    setSoundLevel(musicBefore === 'on' ? 1 : 2);
  }
  const tk = t.closest<HTMLElement>('[data-talk]');
  if (tk) setTalk(tk.dataset.talk as Talk);
  // Umschalter sofort umfärben
  for (const b of [snd, tk]) b?.parentElement?.querySelectorAll('.opt').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  if (snd || tk) sfx.tap();
  if (t.closest('[data-logs]')) go('logs');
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

// ---------- Musik ----------

/** Stand beim Aufsetzen des Fingers */
let musicBefore = musicState();
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => (musicBefore = musicState()), { capture: true });
// Beim Tippen zählt für den Browser erst das Loslassen als Erlaubnis, Ton abzuspielen
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, unlockAudio, { capture: true });

const musicBtn = () => `<button class="iconbtn musicbtn" data-music="${musicState()}" aria-label="Musik" aria-pressed="${musicState() !== 'off'}">${ICON.music}</button>`;
onMusic(() => {
  const b = $('.musicbtn');
  if (!b) return;
  b.dataset.music = musicState();
  b.setAttribute('aria-pressed', String(musicState() !== 'off'));
});
const syncMusic = () => playMusic(trackFor(screen, !!sess?.engine));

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
  // Nur im Entwicklungsserver: Engine für automatische Browser-Tests erreichbar
  if (import.meta.env.DEV) (window as unknown as { __engine: Engine }).__engine = e;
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
      closeSheet();
      app.innerHTML = `<div class="topbar"><button class="iconbtn" data-gear aria-label="Menü: Pause, Ton, Notiz, Verlassen">${ICON.menu}</button></div>`;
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
  }
  renderPause();
  renderWarn();
  syncMusic();
}

function charPicker(selected: CharId, taken: CharId[] = []) {
  const c = CHARS.find((x) => x.id === selected);
  return `<div class="chars">${CHARS.map(
    (x) =>
      `<button class="charbtn" data-char="${x.id}" aria-pressed="${x.id === selected}" aria-label="${x.name}" ${taken.includes(x.id) && x.id !== selected ? 'disabled' : ''}>${charHead(x.id)}</button>`,
  ).join('')}</div><div class="charname">${esc(c?.name)}, ${c?.animal === 'Küken' ? 'das' : 'der'} ${esc(c?.animal)}</div>`;
}

function opts<T extends string | number>(name: string, items: [T, string][], cur: T, disabled: (v: T) => boolean = () => false) {
  return `<div class="opts" role="group">${items
    .map(([v, l]) => `<button class="opt" data-opt="${name}" data-v="${v}" aria-pressed="${v === cur}" ${disabled(v) ? 'disabled' : ''}>${l}</button>`)
    .join('')}</div>`;
}

const BOARD_SUB: Record<string, string> = { konfetti: 'Vier Inseln, eine Fähre', insel: 'Klein und schnell', torte: 'Rundherum und hinauf' };
/** Bretter als Bilder zum Durchwischen */
function boardPicker(cur: string) {
  return `<div class="boards" role="group" aria-label="Spielbrett">${BOARD_LIST.map(
    ([id, name]) =>
      `<button class="boardcard" data-opt="board" data-v="${id}" aria-pressed="${id === cur}"><img src="${artUrl('board_' + id)}" alt=""><span><b>${esc(name)}</b>${BOARD_SUB[id] ?? ''}</span></button>`,
  ).join('')}</div>`;
}
/** Gewähltes Brett in die Mitte rücken */
function centerBoard(root: ParentNode, smooth = false) {
  const box = $<HTMLElement>('.boards', root);
  const c = box && $<HTMLElement>('[aria-pressed="true"]', box);
  if (box && c) box.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - box.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
}

/** Rundenzahl mit − und + in 5er-Schritten, darunter die Empfehlung fürs gewählte Brett (antippen = übernehmen) */
function roundsPicker(rounds: number, board: string, mgOnly: boolean) {
  const step = (v: number, sign: string, label: string) =>
    `<button class="opt" data-opt="rounds" data-v="${v}" aria-label="${label}" ${v < minRounds(mgOnly) || v > ROUNDS.max ? 'disabled' : ''}>${sign}</button>`;
  const rec = recRounds(board);
  const tag = mgOnly ? '' : rounds === rec ? '<span class="rec">empfohlen</span>' : `<button class="rec" data-opt="rounds" data-v="${rec}">lieber ${rec}?</button>`;
  return `<h3>${mgOnly ? 'Anzahl Minispiele' : 'Runden'}</h3>
    <div class="stepper">${step(rounds - ROUNDS.step, '−', `${ROUNDS.step} weniger`)}<div><output>${rounds}</output>${tag}</div>${step(rounds + ROUNDS.step, '+', `${ROUNDS.step} mehr`)}</div>`;
}

/** Baut einen Menü-Bildschirm neu auf. War er schon offen (z. B. Option angetippt), bleibt die Scrollposition erhalten. */
function setScreenHtml(html: string, keepScroll: boolean) {
  const top = keepScroll ? ($('.screen', app)?.scrollTop ?? 0) : 0;
  const left = keepScroll ? $('.boards', app)?.scrollLeft : undefined;
  app.innerHTML = html;
  const el = $('.screen', app);
  if (el && top) el.scrollTop = top;
  const box = $('.boards', app);
  if (box && left !== undefined) box.scrollLeft = left;
  centerBoard(app, left !== undefined);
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
  const free = 4 - humans.length;
  const codeCard = isHost
    ? `<div class="card codecard"><div class="qr" role="img" aria-label="QR-Code zum Beitreten">${qrSvg(url)}</div><div><small>Scannen oder Code eingeben</small><div class="code">${esc(s.code)}</div><button class="btn small sun" data-share>Link teilen</button></div></div>`
    : isGuest(s)
      ? `<div class="card"><h2>Raum ${esc(s.code)} ist voll</h2><p class="muted" style="margin:0">Es spielen schon vier mit, du schaust zu. Wird vor dem Start ein Platz frei, bist du automatisch dabei.</p></div>`
      : `<div class="card"><h2>Du bist drin!</h2><p style="margin:0;font-weight:700">Raum ${esc(s.code)}. Der Gastgeber startet das Spiel.</p></div>`;
  const seats = humans
    .map((p) => {
      const sub = !p.connected ? 'ist kurz weg' : p.id === s.hostPid ? 'Gastgeber' : 'ist bereit';
      const team = !teams ? '' : isHost ? `<button class="teamtag tt${p.team}" data-team="${p.id}">${p.team === 0 ? 'Blau' : 'Rot'} ⇄</button>` : `<span class="teamtag tt${p.team}">${p.team === 0 ? 'Blau' : 'Rot'}</span>`;
      return `<div class="seat ${p.connected ? '' : 'off'}">${p.id === me ? '<span class="tag">Du</span>' : ''}${team}${charFig(p.char)}<div class="nmx h-${p.char}"><b>${esc(p.name)}</b>${sub}</div></div>`;
    })
    .join('');
  const empty = Array.from({ length: free }, (_, i) => `<div class="seat free"><span>${ICON.plus}</span><div class="nmx"><b>Platz frei</b>${i < bots ? `sonst mit Bot (${DIFF_NAMES[s.settings.botDiff].toLowerCase()})` : 'bleibt sonst leer'}</div></div>`).join('');
  const meP = me ? s.players[me] : undefined;
  const taken = humans.filter((p) => p.id !== me).map((p) => p.char);
  const charCard = meP ? `<div class="card"><h2>Deine Figur</h2>${charPicker(meP.char, taken)}</div>` : '';
  const settings = isHost
    ? `<div class="card">
        <h3 style="margin-top:0">Modus</h3>${opts('mode', [['ffa', 'Jeder für sich'], ['teams', '2 gegen 2']], s.settings.mode)}
        ${teams ? '<p class="muted">Tipp oben bei einer Figur auf Blau oder Rot, um das Team zu wechseln.</p>' : `<h3>Wie viele spielen mit?</h3>${opts('total', [[2, 'Zwei'], [3, 'Drei'], [4, 'Vier']], s.settings.total, (v) => v < humans.length)}`}
        <h3>Wie gut sind die Bots?</h3>${opts('botDiff', [['easy', 'Leicht'], ['medium', 'Mittel'], ['hard', 'Schwer']], s.settings.botDiff)}
        ${roundsPicker(s.settings.rounds, s.settings.board, s.settings.mgOnly)}
        ${testSettings(s.settings.mgOnly, s.settings.mgPick, s.settings.mgCat ?? '', s.settings.total)}
      </div>`
    : '';
  const count = ['Noch ist niemand da.', 'Einer ist da', 'Zwei sind da', 'Drei sind da', 'Alle vier sind da!'][humans.length] ?? '';
  const info = humans.length && free ? `${count}, ${free === 1 ? 'ein Platz ist' : `${free} Plätze sind`} noch frei.` : count;
  const startBar = `<div class="startbar"><p>${isHost ? info : 'Gleich geht es los, der Gastgeber drückt den Knopf.'}</p>${isHost ? `<button class="btn big pink" data-start ${humans.length ? '' : 'disabled'}>Spiel starten</button>` : ''}</div>`;
  setScreenHtml(`<div class="barscreen"><div class="screen lobbyscreen">${head('Deine Party', 'data-exit', 'Verlassen')}<div class="wrap">
    ${codeCard}
    <div class="seats">${seats}${empty}</div>
    ${isHost && !s.settings.mgOnly && BOARD_LIST.length > 1 ? boardPicker(s.settings.board) : `<div class="sumbtn"><span><b>${esc(BOARDS[s.settings.board]?.name)}</b>${s.settings.rounds} Runden</span></div>`}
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
  $('[data-share]', root)?.addEventListener('click', async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'StartyParty', text: `Komm in meine Party! Code ${s.code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Link kopiert');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast(url);
    }
  });
  $('[data-start]', root)?.addEventListener('click', () => {
    sfx.go();
    send({ t: 'start' });
  });
}

// ---------- Menüs ----------

const soloCfg = store.get<{ mode: string; diff: Difficulty; rounds: number; mgOnly?: boolean; mgPick?: string; mgCat?: Settings['mgCat']; board?: string }>('solo', { mode: '2', diff: 'medium', rounds: recRounds(DEFAULT_BOARD) });
// Früher gab es auch 5 Runden: gespeicherte Werte auf einen erlaubten Schritt bringen
soloCfg.rounds = fitRounds(soloCfg.rounds, !!soloCfg.mgOnly);
/** Nur ein Gegner: Spiele ab drei Spielern sind nicht (mehr) gewählt */
function fixSoloPick() {
  const m = soloCfg.mgPick ? MG_BY_ID[soloCfg.mgPick] : undefined;
  if (soloCfg.mode === '2' && m && !fitsPlayers(m, 2)) soloCfg.mgPick = '';
}
fixSoloPick();

/** Testmodus: nur Minispiele, optional eine Kategorie und ein bestimmtes Spiel daraus */
function testSettings(on: boolean, pick: string, cat: string, players: number) {
  const need: Record<string, number> = { '': 1, ffa: 1, duel: 2, '2v2': 4, '1v3': 3 };
  const all = MINIGAMES.filter((m) => fitsPlayers(m, players));
  const inCat = (c: string) => (c ? all.filter((m) => slotsOf(m).includes(c as Slot)) : all);
  const cats: [string, string][] = [['', `Alle (${all.length})`], ...(Object.keys(SLOT_LABEL) as Slot[]).map((c) => [c, `${SLOT_LABEL[c]} (${inCat(c).length})`] as [string, string])];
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

const meLabel = () => `${charHead(profile.char)}<span>Du bist <b>${esc(profile.name.trim() || CHARS.find((c) => c.id === profile.char)!.name)}</b></span><em>Ändern</em>`;

/** Die Bande auf der Startseite; die eigene Figur steht vorne */
function bandHtml() {
  const spots = ['left:-3%', 'right:-3%', 'left:20%;bottom:-9%;scale:.92', 'right:20%;bottom:-9%;scale:.92'];
  const ids = [profile.char, ...CHARS.map((c) => c.id).filter((c) => c !== profile.char)].slice(0, 4);
  return [2, 3, 0, 1].map((k, i) => charFig(ids[i], true, '').replace('<img', `<img style="${spots[k]};animation-delay:-${i * 0.37}s"`)).join('');
}

/** Name und Figur ändern */
function editMe(changed: () => void) {
  const d = sheet(`<div class="shh"><h2>Wer bist du?</h2><button class="btn small pink" data-close>Fertig</button></div>
    <label class="field">Dein Name<input class="txt" id="name" maxlength="14" autocomplete="nickname" placeholder="${esc(CHARS.find((c) => c.id === profile.char)!.name)}" value="${esc(profile.name)}"></label>
    <div id="chars">${charPicker(profile.char)}</div>`);
  const nameI = $<HTMLInputElement>('#name', d)!;
  nameI.addEventListener('input', () => {
    profile.name = nameI.value.slice(0, 14);
    saveProfile();
    changed();
  });
  $('#chars', d)!.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('[data-char]') as HTMLElement | null;
    if (!b) return;
    sfx.tap();
    profile.char = b.dataset.char as CharId;
    saveProfile();
    $('#chars', d)!.innerHTML = charPicker(profile.char);
    changed();
  });
}

const PICK_TV = '<svg viewBox="0 0 92 92" aria-hidden="true"><rect x="5" y="12" width="82" height="54" rx="9" fill="#1d1b26"/><rect x="11" y="18" width="70" height="42" rx="4" fill="#8fd3f4"/><path d="M11 60V46q35-14 70 0v14z" fill="#7cc464"/><circle cx="46" cy="38" r="9" fill="#ffd166" stroke="#1d1b26" stroke-width="3"/><rect x="28" y="74" width="16" height="16" rx="4" fill="#ef476f" stroke="#1d1b26" stroke-width="3"/><rect x="50" y="74" width="16" height="16" rx="4" fill="#3a86ff" stroke="#1d1b26" stroke-width="3"/></svg>';
const PICK_PHONE = '<svg viewBox="0 0 92 92" aria-hidden="true"><g stroke="#1d1b26" stroke-width="4"><rect x="8" y="16" width="36" height="62" rx="8" fill="#8fd3f4" transform="rotate(-8 26 47)"/><rect x="48" y="16" width="36" height="62" rx="8" fill="#ffd166" transform="rotate(8 66 47)"/></g><circle cx="26" cy="45" r="8" fill="#ef476f" stroke="#1d1b26" stroke-width="3"/><circle cx="66" cy="45" r="8" fill="#43d08a" stroke="#1d1b26" stroke-width="3"/></svg>';

const homeLines = new LinePicker();
const HOME_MOODS: [Mood, Pose][] = [['laugh', 'cheer'], ['sly', 'show'], ['happy', 'hello'], ['wink', 'point'], ['wow', 'shrug']];
let homeT: ReturnType<typeof setTimeout> | undefined;
/** Startbildschirm: Mister Konfetti angetippt */
function homeQuip() {
  const box = $('.homescene');
  if (!box || mister.finish()) return;
  const seed = Math.floor(Math.random() * 1e9);
  const l = homeLines.pick('home', seed)!;
  let b = $<HTMLElement>('.homesay', box);
  if (!b) {
    b = document.createElement('div');
    b.className = 'bub down homesay';
    b.innerHTML = '<p class="bubx"></p>';
    box.append(b);
  }
  sfx.tap();
  mister.set(...HOME_MOODS[seed % HOME_MOODS.length]);
  mister.hop();
  mister.say($<HTMLElement>('.bubx', b)!, l.text);
  clearTimeout(homeT);
  homeT = setTimeout(() => b.remove(), 2600 + l.text.length * 75);
}

function go(to: string, msg = '') {
  const again = screen === to;
  screen = to;
  syncMusic();
  lastLobbyKey = '';
  const err = msg ? `<p class="${to === 'wait' ? 'waitmsg' : 'err'}">${msg}</p>` : '';
  if (to === 'menu') {
    const save = store.get<Save | null>('save', null);
    const canResume = save && Date.now() - save.ts < 6 * 3600e3 && save.s.phase.k !== 'over' && save.s.phase.k !== 'lobby';
    app.innerHTML = `<div class="home">
      <div class="topbar">${musicBtn()}<button class="iconbtn" data-gear aria-label="Einstellungen: Ton, Mister Konfetti, Spiel-Logs">${ICON.gear}</button></div>
      <i class="cloud" style="left:58%;top:17%"></i><i class="cloud" style="left:-8%;top:30%;scale:.8;animation-duration:80s"></i>
      <svg class="flags" style="top:36%" viewBox="0 0 420 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 4q210 44 420 0" fill="none" stroke="#fffaf0" stroke-width="3"/>${['#ef476f', '#ffd166', '#43d08a', '#8b46e0', '#ff9a3c', '#3a86ff', '#ef476f', '#ffd166', '#43d08a']
        .map((c, i) => `<path d="M${14 + i * 44} ${[9, 17, 22, 25, 26, 25, 22, 17, 9][i]}h26l-13 26z" fill="${c}"/>`)
        .join('')}</svg>
      <i class="hill" style="bottom:0;height:52%;background:#9fdc7c"></i><i class="hill" style="bottom:0;height:43%;background:#7cc464;left:-40%"></i>
      <div class="logo"><h1 aria-label="StartyParty">Starty<span>Party</span></h1></div>
      <div class="homescene"><div class="stfig"></div>${bandHtml()}</div>
      <div class="homebtns">
        ${err}
        <button class="mebtn" data-me>${meLabel()}</button>
        ${canResume ? `<button class="btn green" data-go="resume">Letzte Party fortsetzen${save!.s.code !== 'SOLO' ? ` (${esc(save!.s.code)})` : ''}</button>` : ''}
        <button class="btn big huge pink" data-go="create">Party starten</button>
        <div class="duo"><button class="btn white" data-go="join">Beitreten</button><button class="btn white" data-go="solo">Allein üben</button></div>
      </div>
    </div>`;
    mister.mount($('.homescene .stfig')!, 'laugh', 'cheer');
    // Antippen: Er erzählt etwas
    $('.homescene .stfig')!.addEventListener('click', homeQuip);
    $('[data-me]')!.addEventListener('click', () => {
      sfx.tap();
      editMe(() => {
        const b = $('[data-me]');
        if (b) b.innerHTML = meLabel();
        app.querySelectorAll('.homescene .fig').forEach((f) => f.remove());
        $('.homescene')?.insertAdjacentHTML('beforeend', bandHtml());
      });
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
      ['2', 'Einer'],
      ['3', 'Zwei'],
      ['4', 'Drei'],
      ['teams', 'Im Team'],
    ];
    setScreenHtml(`<div class="barscreen"><div class="screen">${head('Allein üben')}
      ${soloCfg.mgOnly || BOARD_LIST.length < 2 ? '' : boardPicker(soloCfg.board ?? DEFAULT_BOARD)}
      <div class="settings">
        <h3>Gegner</h3>${opts('mode', modes, soloCfg.mode)}
        <h3>Wie gut sind sie?</h3>${opts('diff', [['easy', 'Leicht'], ['medium', 'Mittel'], ['hard', 'Schwer']], soloCfg.diff)}
        ${roundsPicker(soloCfg.rounds, soloCfg.board ?? DEFAULT_BOARD, !!soloCfg.mgOnly)}
        <h3>Mister Konfetti</h3>${talkSeg()}
        ${testSettings(!!soloCfg.mgOnly, soloCfg.mgPick ?? '', soloCfg.mgCat ?? '', soloCfg.mode === 'teams' ? 4 : Number(soloCfg.mode))}
      </div></div><div class="startbar"><button class="btn big pink" data-start>Los geht’s!</button></div></div>`, again);
    app.querySelectorAll<HTMLElement>('[data-opt]').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.opt as 'mode' | 'diff' | 'rounds' | 'mgOnly' | 'mgPick' | 'mgCat' | 'board';
        const v = k === 'rounds' ? Number(b.dataset.v) : k === 'mgOnly' ? b.dataset.v === '1' : b.dataset.v;
        const rounds = roundsAfter({ rounds: soloCfg.rounds, board: soloCfg.board ?? DEFAULT_BOARD, mgOnly: !!soloCfg.mgOnly }, { [k]: v });
        Object.assign(soloCfg, { [k]: v, rounds });
        // Neue Kategorie: ein Spiel, das nicht dazu gehört, ist nicht mehr gewählt
        if (k === 'mgCat' && soloCfg.mgCat && soloCfg.mgPick && !slotsOf(MG_BY_ID[soloCfg.mgPick]).includes(soloCfg.mgCat)) soloCfg.mgPick = '';
        fixSoloPick();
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
    app.innerHTML = `<div class="screen">${head('Party starten')}<div class="wrap">
      ${err}
      <button class="card pick" data-mode="tv">${PICK_TV}<span><h2>Großer Bildschirm</h2><p>Fernseher oder Laptop zeigt das Brett, alle spielen mit ihrem Handy.</p></span></button>
      <button class="card pick" data-mode="player">${PICK_PHONE}<span><h2>Nur Handys</h2><p>Jeder sieht alles auf dem eigenen Handy. Du spielst auf diesem hier mit.</p></span></button>
      <p style="margin:4px 6px;font-weight:800;color:#0f3650">Am besten seid ihr im selben WLAN. Dieses Gerät muss während des Spiels offen bleiben.</p>
    </div></div>`;
    app.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => void startHost(b.dataset.mode === 'tv')));
    $('[data-back]')!.addEventListener('click', () => go('menu'));
  } else if (to === 'join') {
    const pre = new URLSearchParams(location.search).get('join') ?? store.get('lastCode', '');
    app.innerHTML = `<div class="screen">${head('Beitreten')}<div class="wrap">
      <div class="card">
        <label class="field">Raum-Code<input class="txt code" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(pre)}"></label>
        <div style="height:12px"></div>
        ${canScan() ? '<button class="btn white" style="width:100%" data-scan>QR-Code scannen</button><div style="height:12px"></div>' : ''}
        <label class="field">Dein Name<input class="txt" id="name" maxlength="14" autocomplete="nickname" value="${esc(profile.name)}"></label>
        <h3>Deine Figur</h3><div id="chars">${charPicker(profile.char)}</div>
        <div style="height:12px"></div>
        <button class="btn big pink" data-join>Beitreten</button>
        ${err}
      </div>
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
    app.innerHTML = `<div class="screen">${head('Spiel-Logs')}<div class="wrap">
      <div class="card">
        ${logs.length ? `<ul class="loglist">${items}</ul><p class="muted">${logs.length} ${logs.length === 1 ? 'Partie' : 'Partien'}, ${Math.ceil(logsSize() / 1024)} KB</p>` : '<p>Noch keine Partien aufgezeichnet. Logs entstehen auf dem Gerät, das die Party erstellt (oder allein spielt).</p>'}
        <p class="muted">Mitgeschrieben werden Spielablauf, Minispiel-Ergebnisse, Wartezeiten, Verbindungsabbrüche, Bildrate, Fehler und eure Notizen (im Menü des Spiels). Die Logs bleiben hier, bis du sie löschst.</p>
      </div>
      ${logs.length ? '<button class="btn big pink" data-export>Exportieren</button><button class="btn white" data-clear>Alle löschen</button>' : ''}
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
    app.innerHTML = `<div class="home"><header class="mhead" style="z-index:3"><button class="iconbtn" data-exit aria-label="Abbrechen">${ICON.back}</button></header><i class="hill" style="bottom:0;height:43%;background:#7cc464"></i>
      <div class="homescene"><div class="stfig"></div></div><div class="homebtns" style="padding-bottom:16vh">${err || '<p class="waitmsg">Einen Moment …</p>'}</div></div>`;
    mister.mount($('.homescene .stfig')!, 'talk', 'point');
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
