import type { DataConnection } from 'peerjs';

/** Wartet noch so viel (Bytes), ist die Leitung gerade zu langsam: Bild überspringen statt anstellen, sonst läuft alles hinterher */
const MAX_FAST = 1500;
const MAX_NORMAL = 32_000;

/**
 * Schneller Zweitkanal für Bewegungen neben der normalen Verbindung.
 * Der normale Kanal liefert alles der Reihe nach: Geht ein Paket verloren, warten alle folgenden, das Bild steht.
 * Hier wird Verlorenes einfach übersprungen, das nächste Bild kommt ja gleich.
 * Kennt die Gegenseite den Kanal nicht, bleibt er ungenutzt.
 */
export class FastLink<T extends object> {
  private dc: RTCDataChannel | null = null;
  private iv: ReturnType<typeof setInterval> | undefined;
  private ready = false;
  private out = 0;
  private seen = 0;

  constructor(conn: DataConnection, onMsg: (m: T) => void) {
    try {
      const dc = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
      this.dc = dc;
      dc.onmessage = (e) => {
        let m: { hi?: number; n?: number; m?: T };
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!m || typeof m !== 'object') return;
        this.ready = true;
        if (m.hi === 1) this.raw({ hi: 2 });
        // Überholte Nachrichten weglassen
        if (typeof m.n !== 'number' || !m.m || m.n <= this.seen) return;
        this.seen = m.n;
        onMsg(m.m);
      };
      let tries = 0;
      this.iv = setInterval(() => {
        if (this.ready || ++tries > 40) clearInterval(this.iv);
        else this.raw({ hi: 1 });
      }, 250);
    } catch {
      /* dann eben nur der normale Kanal */
    }
  }

  private raw(d: object) {
    if (this.dc?.readyState !== 'open') return false;
    try {
      this.dc.send(JSON.stringify(d));
      return true;
    } catch {
      return false;
    }
  }

  /** false = Kanal steht (noch) nicht, bitte den normalen nehmen */
  send(m: T) {
    if (!this.ready || this.dc?.readyState !== 'open') return false;
    if (this.dc.bufferedAmount > MAX_FAST) return true;
    return this.raw({ n: ++this.out, m });
  }

  close() {
    clearInterval(this.iv);
  }
}

/** Ist der normale Kanal verstopft? */
export const clogged = (conn: DataConnection) => (conn.dataChannel?.bufferedAmount ?? 0) > MAX_NORMAL;
