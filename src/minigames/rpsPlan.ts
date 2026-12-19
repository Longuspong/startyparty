import type { Rng } from '../core/rng';

/*
 * Schnick-Schnack: Ablauf und Wertung (rein, ohne Grafik).
 * Zeichen: 0 = Stein, 1 = Schere, 2 = Papier.
 */
export type Sign = 0 | 1 | 2;
export type RoundKind = 'think' | 'fast' | 'lose';
export const SIGN_NAMES = ['Stein', 'Schere', 'Papier'] as const;
export const SIGN_EMOJI = ['✊', '✌️', '✋'] as const;
/** Keine Wahl / zu früh getippt */
export const NONE = -1;
export const EARLY = -2;

export const RPS = { duration: 56000, intro: 1200, think: 3500, pump: 900, thinkShow: 2300, window: 1500, fastShow: 2000, quick: 650 };

/** a schlägt b? */
export const beats = (a: number, b: number) => (b - a + 3) % 3 === 1;
export const winnerOver = (b: Sign) => ((b + 2) % 3) as Sign;
export const loserTo = (b: Sign) => ((b + 1) % 3) as Sign;

export type Round = {
  kind: RoundKind;
  /** Zeichen von Faustus */
  sign: Sign;
  /** Denk-Runde: das zweite Zeichen in der Denkblase (Reihenfolge links/rechts) */
  bubble: [Sign, Sign];
  /** Zeiten ab Spielbeginn (ms) */
  at: number;
  open: number;
  close: number;
  reveal: number;
  end: number;
};

export const rpsPlan = (rng: Rng): Round[] => {
  // erst eine Denk-Runde zum Reinkommen, dann gemischt
  const rest: RoundKind[] = ['think', 'think', 'fast', 'fast', 'lose', 'lose'];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const kinds: RoundKind[] = ['think', ...rest];
  const out: Round[] = [];
  let t = 400;
  for (const kind of kinds) {
    const sign = rng.int(0, 2) as Sign;
    const other = ((sign + rng.int(1, 2)) % 3) as Sign;
    const bubble: [Sign, Sign] = rng.next() < 0.5 ? [sign, other] : [other, sign];
    const at = t;
    if (kind === 'think') {
      const open = at + RPS.intro;
      const close = open + RPS.think;
      const reveal = close + RPS.pump;
      out.push({ kind, sign, bubble, at, open, close, reveal, end: reveal + RPS.thinkShow });
    } else {
      const open = at + RPS.intro + 900 + rng.next() * 1700;
      const close = open + RPS.window;
      out.push({ kind, sign, bubble, at, open, close, reveal: close, end: close + RPS.fastShow });
    }
    t = out[out.length - 1].end;
  }
  return out;
};

/** Punkte einer Runde: Denk-Runde Sieg 2 / Gleich 1; schnell richtig 2, sehr schnell 3 */
export const roundPoints = (r: Round, pick: number, ms: number) => {
  if (pick < 0) return 0;
  if (r.kind === 'think') return beats(pick, r.sign) ? 2 : pick === r.sign ? 1 : 0;
  const ok = r.kind === 'fast' ? beats(pick, r.sign) : beats(r.sign, pick);
  if (!ok) return 0;
  return ms <= RPS.quick ? 3 : 2;
};
export const maxPoints = (rounds: Round[]) => rounds.reduce((a, r) => a + (r.kind === 'think' ? 2 : 3), 0);

/**
 * Bots: Gesamtpunkte stehen vorab fest. Hier wird je Runde ein passendes Ergebnis ausgewählt
 * (Summe stimmt genau) und daraus Zeichen und Reaktionszeit.
 */
export const planBotRounds = (rounds: Round[], total: number, rng: Rng) => {
  const opts = rounds.map((r) => (r.kind === 'think' ? [0, 1, 2] : [0, 2, 3]));
  const max = maxPoints(rounds);
  const T = Math.max(0, Math.min(max, Math.round(total)));
  // erreichbar[k] = Summen, die die ersten k Runden ergeben können
  const reach: Set<number>[] = [new Set([0])];
  for (const o of opts) {
    const s = new Set<number>();
    for (const a of reach[reach.length - 1]) for (const b of o) s.add(a + b);
    reach.push(s);
  }
  const pts: number[] = new Array(rounds.length).fill(0);
  let left = T;
  for (let k = rounds.length - 1; k >= 0; k--) {
    const ok = opts[k].filter((o) => o <= left && reach[k].has(left - o));
    const o = ok.length ? ok[rng.int(0, ok.length - 1)] : 0;
    pts[k] = o;
    left -= o;
  }
  return rounds.map((r, k) => {
    const p = pts[k];
    if (r.kind === 'think') {
      const pick = p === 2 ? winnerOver(r.sign) : p === 1 ? r.sign : loserTo(r.sign);
      return { pick: pick as number, ms: 0, pts: p };
    }
    const right = r.kind === 'fast' ? winnerOver(r.sign) : loserTo(r.sign);
    if (p === 3) return { pick: right as number, ms: 380 + rng.next() * 250, pts: p };
    if (p === 2) return { pick: right as number, ms: 720 + rng.next() * 600, pts: p };
    // daneben: falsches Zeichen oder zu langsam
    if (rng.next() < 0.6) {
      const wrong = ((right + rng.int(1, 2)) % 3) as number;
      return { pick: wrong, ms: 450 + rng.next() * 500, pts: 0 };
    }
    return { pick: NONE, ms: 0, pts: 0 };
  });
};
