import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { Action, CharId, GameState } from '../core/types';
import { visibleTo } from '../core/secret';
import type { RtSnap } from '../minigames/rt/types';
import { FastLink, clogged } from './fast';
import { hasRelay, iceServers } from './ice';

/**
 * Netzwerk ohne eigenen Server: Die Geräte verbinden sich direkt per WebRTC.
 * Der öffentliche PeerJS-Dienst hilft nur beim "Händeschütteln".
 * Erreichen sich zwei Geräte nicht direkt (mobile Daten), läuft es über eine Vermittlung (siehe ice.ts).
 * Das Host-Gerät ist der Schiedsrichter (hält den Spielstand).
 */

export type ClientMsg =
  | { t: 'hello'; pid: string; name: string; char: CharId }
  | { t: 'act'; a: Action; n?: number }
  /** Spiegel des eigenen Minispiel-Stands für Zuschauer */
  | { t: 'mir'; d: unknown }
  /** Spiel-Log: Notiz, Bildrate oder Fehler dieses Geräts (der Host schreibt mit) */
  | { t: 'log'; d: unknown }
  | { t: 'ping' };

export type HostMsg =
  | { t: 'state'; s: GameState }
  | { t: 'rt'; s: RtSnap }
  | { t: 'mir'; p: string; d: unknown }
  | { t: 'pong' }
  | { t: 'err'; msg: string };

/** Spiegel-Nachrichten dürfen nicht riesig sein */
const mirOk = (d: unknown) => {
  try {
    return d !== null && typeof d === 'object' && JSON.stringify(d).length < 6000;
  } catch {
    return false;
  }
};

const PREFIX = 'startyparty-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** So lange versucht der Host nach einem Reload, seinen alten Code zurückzubekommen */
const KEEP_CODE_MS = 25000;
const KEEP_RETRY_MS = 2000;
/** So lange darf ein Mitspieler weg sein, bevor er als offline gilt (kurze Wackler fallen nicht auf) */
const GRACE_MS = 4000;
/** Ein Verbindungsversuch, der so lange nicht aufgeht, gilt als gescheitert */
const CONNECT_TIMEOUT_MS = 10000;

export function newCode() {
  return Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
}

async function peerOptions(): Promise<PeerOptions> {
  const o: PeerOptions = { debug: 1, config: { iceServers: await iceServers() } };
  // Für lokale Tests: ?peer=localhost:9000 nutzt einen eigenen PeerJS-Server
  const p = new URLSearchParams(location.search).get('peer');
  if (p) {
    const [host, port] = p.split(':');
    Object.assign(o, { host, port: Number(port || 9000), path: '/', secure: location.protocol === 'https:' && host !== 'localhost' });
  }
  return o;
}

export class NetHost {
  private peer: Peer | null = null;
  private conns = new Map<DataConnection, { pid: string | null; seen: number; fast?: FastLink<ClientMsg | HostMsg>; input: number }>();
  private hb: ReturnType<typeof setInterval> | null = null;
  private last: GameState | null = null;
  private closed = false;
  /** Wer gerade weg ist, aber noch in der Schonfrist steckt */
  private grace = new Map<string, ReturnType<typeof setTimeout>>();
  code = '';
  /** Log-Meldung eines Mitspielers (wird erst im Log geprüft) */
  onLog: (pid: string, d: unknown) => void = () => {};
  /** Spiegel-Stand eines Mitspielers ist angekommen */
  onMirror: (pid: string, d: unknown) => void = () => {};

  constructor(
    private onAction: (pid: string, a: Action | { t: 'hello'; name: string; char: CharId }) => void,
    private onDisconnect: (pid: string) => void,
    private onStatus: (ok: boolean, msg: string) => void,
  ) {}

  /**
   * Öffnet den Raum. Mit `keep` (Wiederherstellen nach Reload) wird der alte Code
   * eine Weile erneut versucht: Der PeerJS-Dienst gibt die alte ID oft erst nach
   * einigen Sekunden frei, und die Mitspieler suchen weiter nach genau diesem Code.
   */
  async start(code: string, keep = false): Promise<string> {
    const opts = await peerOptions();
    if (this.closed) throw new Error('beendet');
    const keepUntil = keep ? Date.now() + KEEP_CODE_MS : 0;
    return new Promise((resolve, reject) => {
      const tryCode = (c: string, attempt: number) => {
        const peer = new Peer(PREFIX + c, opts);
        this.peer = peer;
        let opened = false;
        peer.on('open', () => {
          opened = true;
          this.code = c;
          this.onStatus(true, 'online');
          resolve(c);
        });
        peer.on('connection', (conn) => this.accept(conn));
        peer.on('disconnected', () => {
          this.onStatus(false, 'Verbindung zum Vermittlungsdienst verloren, verbinde neu…');
          setTimeout(() => !peer.destroyed && peer.reconnect(), 1500);
        });
        peer.on('error', (err: { type?: string }) => {
          if (!opened && err.type === 'unavailable-id' && c === code && Date.now() < keepUntil) {
            peer.destroy();
            this.onStatus(false, `Raum ${code} wird wieder geöffnet…`);
            setTimeout(() => !this.closed && tryCode(code, attempt), KEEP_RETRY_MS);
          } else if (!opened && err.type === 'unavailable-id' && attempt < 5) {
            peer.destroy();
            tryCode(newCode(), attempt + 1);
          } else if (!opened) {
            reject(err);
          } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
            this.onStatus(false, 'Netzwerkproblem, versuche es weiter…');
          }
        });
      };
      tryCode(code, 0);
    }).then((c) => {
      this.hb = setInterval(() => this.heartbeat(), 2000);
      return c as string;
    });
  }

  private accept(conn: DataConnection) {
    this.conns.set(conn, { pid: null, seen: Date.now(), input: 0 });
    const onMsg = (raw: unknown) => {
      const info = this.conns.get(conn);
      if (!info) return;
      info.seen = Date.now();
      const m = raw as ClientMsg;
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello' && typeof m.pid === 'string' && m.pid.length < 64) {
        // Gleiche Person auf neuer Verbindung: alte schließen
        for (const [c, i] of this.conns) if (c !== conn && i.pid === m.pid) this.drop(c, false);
        info.pid = m.pid;
        const g = this.grace.get(m.pid);
        if (g) {
          clearTimeout(g);
          this.grace.delete(m.pid);
        }
        this.onAction(m.pid, { t: 'hello', name: m.name, char: m.char });
        if (this.last) this.send(conn, { t: 'state', s: visibleTo(this.last, m.pid) });
      } else if (m.t === 'act' && info.pid) {
        // Eingaben kommen doppelt (schneller und normaler Kanal): Nur die jeweils neueste zählt
        if (typeof m.n === 'number') {
          if (m.n <= info.input) return;
          info.input = m.n;
        }
        this.onAction(info.pid, m.a);
      } else if (m.t === 'mir' && info.pid) {
        if (!mirOk(m.d)) return;
        this.onMirror(info.pid, m.d);
        this.broadcastMirror(info.pid, m.d);
      } else if (m.t === 'log' && info.pid) {
        if (mirOk(m.d)) this.onLog(info.pid, m.d);
      } else if (m.t === 'ping') {
        this.send(conn, { t: 'pong' });
      }
    };
    conn.on('data', onMsg);
    conn.on('open', () => {
      const info = this.conns.get(conn);
      if (info) info.fast = new FastLink<ClientMsg | HostMsg>(conn, onMsg);
    });
    conn.on('close', () => this.drop(conn, true));
    conn.on('error', () => this.drop(conn, true));
  }

  private drop(conn: DataConnection, notify: boolean) {
    const info = this.conns.get(conn);
    this.conns.delete(conn);
    info?.fast?.close();
    try {
      conn.close();
    } catch {
      /* egal */
    }
    const pid = info?.pid;
    if (!notify || !pid || this.alive(pid) || this.grace.has(pid)) return;
    // Erst nach einer Schonfrist melden: Wer sich gleich neu verbindet, war nie weg
    this.grace.set(
      pid,
      setTimeout(() => {
        this.grace.delete(pid);
        if (!this.closed && !this.alive(pid)) this.onDisconnect(pid);
      }, GRACE_MS),
    );
  }

  private alive(pid: string) {
    return [...this.conns.values()].some((i) => i.pid === pid);
  }

  private heartbeat() {
    const now = Date.now();
    for (const [c, i] of this.conns) if (now - i.seen > 9000) this.drop(c, true);
  }

  private send(conn: DataConnection, m: HostMsg) {
    if (conn.open) {
      try {
        conn.send(m);
      } catch {
        /* Verbindung bricht gerade ab */
      }
    }
  }

  /** Jeder bekommt den Stand, wie er ihn sehen darf (geheime Fallen und Souvenirs der anderen fehlen) */
  broadcast(s: GameState) {
    this.last = s;
    for (const [c, i] of this.conns) if (i.pid) this.send(c, { t: 'state', s: visibleTo(s, i.pid) });
  }

  /** Echtzeit-Schnappschuss (nur Positionen, sehr klein) */
  broadcastRt(s: RtSnap) {
    for (const [c, i] of this.conns) if (i.pid && !i.fast?.send({ t: 'rt', s }) && !clogged(c)) this.send(c, { t: 'rt', s });
  }

  /** Spiegel an alle anderen weitergeben */
  broadcastMirror(pid: string, d: unknown) {
    for (const [c, i] of this.conns) if (i.pid && i.pid !== pid) this.send(c, { t: 'mir', p: pid, d });
  }

  get connectedPids() {
    return [...this.conns.values()].map((i) => i.pid).filter(Boolean) as string[];
  }

  destroy() {
    this.closed = true;
    if (this.hb) clearInterval(this.hb);
    for (const g of this.grace.values()) clearTimeout(g);
    for (const [c, i] of this.conns) {
      i.fast?.close();
      c.close();
    }
    this.peer?.destroy();
  }
}

export type ClientStatus = 'connecting' | 'online' | 'reconnecting' | 'failed';

export class NetClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  /** Wann der laufende Verbindungsversuch begann (0 = keiner offen) */
  private connecting = 0;
  private lastMsg = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private failures = 0;
  /** Verbindungsversuche in Folge, die nicht aufgingen */
  private tries = 0;
  private fast: FastLink<ClientMsg | HostMsg> | null = null;
  private inputs = 0;
  private via = '';
  private pingAt = 0;
  private lastRt = 0;
  private net = { rtt: 0, gap: 0 };
  onMirror: (pid: string, d: unknown) => void = () => {};

  constructor(
    private code: string,
    private hello: () => { pid: string; name: string; char: CharId },
    private onState: (s: GameState) => void,
    private onStatus: (st: ClientStatus, msg?: string) => void,
    private onRt: (s: RtSnap) => void = () => {},
  ) {}

  async start() {
    this.onStatus('connecting');
    const opts = await peerOptions();
    if (this.closed) return;
    this.peer = new Peer(opts);
    // 'open' kommt auch nach jedem Neuanmelden beim Vermittlungsdienst. Eine laufende
    // Verbindung zum Host bleibt dann bestehen (sonst flackert man ständig offline).
    this.peer.on('open', () => this.ensure());
    this.peer.on('error', (err: { type?: string }) => {
      if (err.type === 'peer-unavailable') {
        this.failures++;
        this.onStatus(this.failures > 4 ? 'failed' : 'reconnecting', 'Raum nicht gefunden. Ist der Code richtig und der Host online?');
        this.connecting = 0;
        setTimeout(() => this.ensure(), 2500);
      } else if (err.type === 'disconnected' || err.type === 'network' || err.type === 'socket-error') {
        this.onStatus('reconnecting', 'Netzwerkproblem…');
      }
    });
    this.peer.on('disconnected', () => {
      if (!this.closed) setTimeout(() => this.peer && !this.peer.destroyed && this.peer.reconnect(), 1500);
    });
    this.timer = setInterval(() => this.tick(), 2000);
  }

  /** Verbinden, außer es steht schon eine Verbindung oder ein Versuch läuft noch */
  private ensure() {
    if (this.conn?.open) return;
    if (this.connecting && Date.now() - this.connecting < CONNECT_TIMEOUT_MS) return;
    this.connect();
  }

  private connect() {
    if (this.closed || !this.peer || this.peer.destroyed || this.peer.disconnected) return;
    const old = this.conn;
    const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
    this.conn = conn;
    this.connecting = Date.now();
    this.fast?.close();
    this.fast = null;
    old?.close();
    if (++this.tries > 2)
      this.onStatus('reconnecting', hasRelay() ? 'Die Verbindung klappt gerade nicht, wir versuchen es weiter…' : 'Die Geräte erreichen sich nicht direkt. Am besten gehen alle ins selbe WLAN.');
    const onMsg = (raw: unknown) => {
      if (this.conn !== conn) return;
      this.lastMsg = Date.now();
      const m = raw as HostMsg;
      if (m?.t === 'state') this.onState(m.s);
      else if (m?.t === 'rt') {
        const now = performance.now();
        // Bilder kommen 30-mal pro Sekunde; über 2 s ist es eine Pause zwischen zwei Spielen
        if (this.lastRt && now - this.lastRt < 2000) this.net.gap = Math.max(this.net.gap, now - this.lastRt);
        this.lastRt = now;
        this.onRt(m.s);
      } else if (m?.t === 'mir' && typeof m.p === 'string') this.onMirror(m.p, m.d);
      else if (m?.t === 'pong' && this.pingAt) {
        this.net.rtt = Math.max(this.net.rtt, performance.now() - this.pingAt);
        this.pingAt = 0;
      }
    };
    conn.on('open', () => {
      if (this.conn !== conn) return conn.close();
      this.connecting = 0;
      this.failures = 0;
      this.tries = 0;
      this.inputs = 0;
      this.pingAt = 0;
      this.lastRt = 0;
      this.fast = new FastLink<ClientMsg | HostMsg>(conn, onMsg);
      setTimeout(() => void this.checkVia(conn), 3000);
      this.lastMsg = Date.now();
      conn.send({ t: 'hello', ...this.hello() } satisfies ClientMsg);
      this.onStatus('online');
    });
    conn.on('data', onMsg);
    conn.on('close', () => {
      if (this.conn === conn && !this.closed) {
        this.connecting = 0;
        this.onStatus('reconnecting', 'Verbindung unterbrochen, verbinde neu…');
        setTimeout(() => this.ensure(), 1200);
      }
    });
  }

  /** Läuft die Verbindung direkt oder über die Vermittlung? (fürs Spiel-Log) */
  private async checkVia(conn: DataConnection) {
    try {
      const st = await conn.peerConnection.getStats();
      const all = new Map<string, Record<string, unknown>>();
      st.forEach((r) => all.set(r.id, r));
      const pair = [...all.values()].find((r) => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded');
      const kind = (id: unknown) => all.get(String(id))?.candidateType;
      if (pair) this.via = [kind(pair.localCandidateId), kind(pair.remoteCandidateId)].includes('relay') ? 'relay' : 'direkt';
    } catch {
      /* nur fürs Log */
    }
  }

  /** Verbindungswerte seit dem letzten Aufruf: schlechteste Antwortzeit und längste Lücke zwischen zwei Bildern (ms) */
  netStats() {
    const n = { via: this.via, rtt: Math.round(this.net.rtt), gap: Math.round(this.net.gap) };
    this.net = { rtt: 0, gap: 0 };
    return n;
  }

  private tick() {
    if (!this.conn?.open) {
      // Hängender Versuch (kein open, kein close): nach Ablauf neu probieren
      if (!this.closed && this.connecting && Date.now() - this.connecting > CONNECT_TIMEOUT_MS) this.connect();
      return;
    }
    try {
      this.pingAt ||= performance.now();
      this.conn.send({ t: 'ping' } satisfies ClientMsg);
    } catch {
      /* egal */
    }
    if (Date.now() - this.lastMsg > 8000) {
      this.onStatus('reconnecting', 'Keine Antwort vom Host, verbinde neu…');
      this.lastMsg = Date.now();
      this.connect();
    }
  }

  send(a: Action) {
    if (this.conn?.open) {
      try {
        const m: ClientMsg = a.t === 'input' ? { t: 'act', a, n: ++this.inputs } : { t: 'act', a };
        if (a.t === 'input') this.fast?.send(m);
        this.conn.send(m);
      } catch {
        /* geht beim nächsten Mal */
      }
    }
  }

  mirror(d: unknown) {
    if (this.conn?.open) {
      try {
        this.conn.send({ t: 'mir', d } satisfies ClientMsg);
      } catch {
        /* nicht schlimm */
      }
    }
  }

  /** Log-Meldung an den Host; false, wenn gerade keine Verbindung besteht */
  log(d: unknown): boolean {
    if (!this.conn?.open) return false;
    try {
      this.conn.send({ t: 'log', d } satisfies ClientMsg);
      return true;
    } catch {
      return false;
    }
  }

  /** z.B. wenn das Handy aus dem Standby zurückkommt */
  poke() {
    if (this.peer?.disconnected && !this.peer.destroyed) this.peer.reconnect();
    else this.ensure();
  }

  destroy() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.fast?.close();
    this.conn?.close();
    this.peer?.destroy();
  }
}
