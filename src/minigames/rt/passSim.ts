import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Rüber damit!: Jeder hat eine offene Kiste, in die ständig Teile fallen, und sammelt genau eine Form.
 * Eigene Form nach vorn herausziehen = Punkt, alles andere nach links/rechts in die Kiste des Nachbarn.
 * Die Teile stapeln sich wirklich: An verschüttete kommt man nicht heran, und was über den Rand rollt, ist weg.
 * Gegen „alle auf einen“: Nur die beiden Nachbarn können werfen (die Spieler sitzen im Kreis).
 *
 * Physik: Jedes Teil ist eine Kugel (die Form ist nur Optik), das ist stabil und auch für Handys billig.
 */
export const PASS = {
  /** Halbe Breite, halbe Tiefe und Randhöhe der Kiste */
  W: 1.7,
  D: 1.15,
  H: 1.3,
  r: 0.45,
  /** Abstand zwischen zwei neuen Teilen (s): am Anfang und am Ende */
  every: [1.3, 0.8] as const,
  /** So lange muss ein Teil bedeckt sein, bevor der Host es sperrt (Nachsicht beim Ziehen) */
  coverGrace: 0.5,
  g: 16,
  /** mehr Teile kann keine Kiste gleichzeitig haben (Sicherheitsnetz für die Paketgröße) */
  max: 34,
  duration: 60000,
};

/** Richtung: 0 = links, 1 = rechts, 2 = einsammeln */
export type PassDir = 0 | 1 | 2;
const IDS = 64;

/** Eine Aktion mit laufender Nummer (1..15): Das Handy wiederholt sie, bis der Host sie bestätigt */
export const passInput = (id: number, dir: PassDir, seq: number): RtInput => ({ x: (id * 3 + dir + 1) / 256, y: seq / 32, b: true });

export interface PassItem {
  /** 0..63, innerhalb einer Kiste eindeutig */
  id: number;
  shape: number;
  /** 0 = von oben gefallen, 1 = vom linken Nachbarn, 2 = vom rechten */
  from: number;
  /** über den Rand gerollt, fällt gerade herunter */
  out: boolean;
  x: number;
  y: number;
  z: number;
}

// Ein Teil im Schnappschuss ist eine einzige Zahl: Position in 1/100, dazu id, Form, Herkunft, Zustand
const Q = 1024;
const q = (v: number) => Math.max(0, Math.min(Q - 1, Math.round((v + 5) * 100)));
const pack = (i: PassItem) => (((q(i.x) * Q + q(i.y)) * Q + q(i.z)) * IDS + i.id) * 32 + i.shape * 8 + i.from * 2 + (i.out ? 1 : 0);
function unpack(v: number): PassItem {
  const low = v % 32;
  let n = Math.floor(v / 32);
  const id = n % IDS;
  n = Math.floor(n / IDS);
  const z = (n % Q) / 100 - 5;
  n = Math.floor(n / Q);
  const y = (n % Q) / 100 - 5;
  return { id, shape: low >> 3, from: (low >> 1) & 3, out: (low & 1) === 1, x: Math.floor(n / Q) / 100 - 5, y, z };
}
/** Alle Kisten aus dem Schnappschuss: je Spieler erst die Anzahl, dann die Teile */
export function passBoxes(w: number[], n: number): PassItem[][] {
  const out: PassItem[][] = [];
  for (let i = 0, k = 0; i < n; i++) {
    const c = w[k++] ?? 0;
    out.push(w.slice(k, k + c).map(unpack));
    k += c;
  }
  return out;
}

/** Liegt etwas auf diesem Teil? Dann kommt man nicht heran. */
export const isCovered = (i: PassItem, all: PassItem[]) =>
  all.some((o) => o !== i && !o.out && o.y - i.y > PASS.r * 0.7 && o.y - i.y < PASS.r * 3 && Math.hypot(o.x - i.x, o.z - i.z) < PASS.r * 1.3);

/** Nachbar im Kreis: links = vorheriger, rechts = nächster */
export const passNeighbor = (i: number, dir: 0 | 1, n: number) => (i + (dir ? 1 : n - 1)) % n;

/** Tempo und wie oft ein Bot aufpasst, dem Nachbarn nicht dessen Form zu schenken */
const BOT: Record<Difficulty, { every: number; care: number }> = {
  easy: { every: 1.7, care: 0.5 },
  medium: { every: 1.15, care: 0.8 },
  hard: { every: 0.8, care: 0.97 },
};

interface Body extends PassItem {
  vx: number;
  vy: number;
  vz: number;
  cov: number;
}

/** Bewegt sich ein aufliegendes Teil weniger als das pro Teilschritt, bleibt es liegen */
const REST = 0.008;
const GRIP = 0.7;

/** Ein Schritt für eine Kiste: Positionen vorhersagen, Überschneidungen auflösen, Tempo daraus ableiten */
export function stepBox(items: Body[], dt: number) {
  const SUB = 2;
  const h = dt / SUB;
  const { W, D, H, r } = PASS;
  for (let s = 0; s < SUB; s++) {
    const prev = items.map((b) => [b.x, b.y, b.z]);
    const touch = new Set<Body>();
    for (const b of items) {
      b.vy -= PASS.g * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
    }
    const inside = items.filter((b) => !b.out);
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < inside.length; i++)
        for (let j = i + 1; j < inside.length; j++) {
          const a = inside[i];
          const b = inside[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= 4 * r * r) continue;
          const d = Math.sqrt(d2) || 0.001;
          const k = (2 * r - d) / d / 2;
          a.x -= dx * k;
          a.y -= dy * k;
          a.z -= dz * k;
          b.x += dx * k;
          b.y += dy * k;
          b.z += dz * k;
          touch.add(a).add(b);
        }
      for (const b of inside) {
        // Unterhalb des Rands halten die Wände, darüber kann ein Teil hinausrollen
        if (b.y < H) {
          const lx = W - r;
          const lz = D - r;
          if (Math.abs(b.x) > lx) b.x += (Math.sign(b.x) * lx - b.x) * 0.5;
          if (Math.abs(b.z) > lz) b.z += (Math.sign(b.z) * lz - b.z) * 0.5;
        }
        if (b.y < r) {
          b.y = r;
          touch.add(b);
        }
      }
    }
    items.forEach((b, i) => {
      const on = touch.has(b);
      if (on && Math.hypot(b.x - prev[i][0], b.y - prev[i][1], b.z - prev[i][2]) < REST) {
        // Fast in Ruhe: liegen lassen, sonst zittert der Stapel
        [b.x, b.y, b.z] = prev[i];
        b.vx = b.vy = b.vz = 0;
        return;
      }
      const f = on ? GRIP : 1;
      // Beim Auseinanderdrücken darf kein Schwung nach oben entstehen
      b.vx = Math.max(-4, Math.min(4, (b.x - prev[i][0]) / h)) * f;
      b.vy = Math.min(on ? 0.4 : 3, (b.y - prev[i][1]) / h);
      b.vz = Math.max(-4, Math.min(4, (b.z - prev[i][2]) / h)) * f;
      if (!b.out && b.y > H * 0.8 && (Math.abs(b.x) > W || Math.abs(b.z) > D)) {
        // Über den Rand: verloren
        b.out = true;
        b.vx += Math.abs(b.x) > W ? Math.sign(b.x) * 1.6 : 0;
        b.vz += Math.abs(b.z) > D ? Math.sign(b.z) * 1.6 : 0;
      }
    });
  }
}

export function passSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.flat();
  const n = ids.length;
  const ps = ids.map((id) => ({ id, items: [] as Body[], bag: [] as number[], next: 0.2, uid: 0, count: 0, seq: 0, think: 1 + rng.next() }));
  let t = 0;

  const add = (i: number, shape: number, from: number) => {
    const p = ps[i];
    if (p.items.length >= PASS.max) return;
    do p.uid = (p.uid + 1) % IDS;
    while (p.items.some((o) => o.id === p.uid));
    const side = from === 1 ? -1 : 1;
    const spread = (h: number) => (rng.next() - 0.5) * 2 * (h - PASS.r - 0.1);
    p.items.push({
      id: p.uid,
      shape,
      from,
      out: false,
      x: from ? side * (PASS.W - PASS.r) : spread(PASS.W),
      y: from ? 3 : 4.4,
      z: spread(PASS.D),
      vx: from ? -side * (1 + rng.next() * 2) : 0,
      vy: 0,
      vz: 0,
      cov: 0,
    });
  };
  /** Beutel statt reinem Zufall: Alle bekommen gleich oft die eigene Form */
  const draw = (i: number) => {
    const p = ps[i];
    if (!p.bag.length) {
      const others = ids.map((_, k) => k).filter((k) => k !== i);
      p.bag = rng.shuffle([i, i, i, ...Array.from({ length: 6 }, (_, k) => others[k % others.length])]);
    }
    return p.bag.pop()!;
  };

  const act = (i: number, id: number, dir: PassDir) => {
    const p = ps[i];
    const b = p.items.find((o) => o.id === id);
    if (!b || b.out || b.cov > PASS.coverGrace) return;
    if (dir === 2) {
      if (b.shape !== i) return;
      p.count++;
    } else add(passNeighbor(i, dir, n), b.shape, dir === 1 ? 1 : 2);
    p.items.splice(p.items.indexOf(b), 1);
  };

  const bot = (i: number) => {
    const p = ps[i];
    const b = BOT[diffs[p.id] ?? 'medium'];
    p.think = b.every * (0.6 + rng.next() * 0.8);
    const free = p.items.filter((o) => !o.out && o.y < PASS.H + 0.8 && !isCovered(o, p.items));
    if (!free.length) return;
    const own = free.find((o) => o.shape === i);
    if (own) return act(i, own.id, 2);
    const o = rng.pick(free);
    const safe = ([0, 1] as const).filter((d) => passNeighbor(i, d, n) !== o.shape);
    act(i, o.id, safe.length && rng.chance(b.care) ? rng.pick(safe) : rng.pick([0, 1] as const));
  };

  return {
    step(dt, inputs: Record<string, RtInput>, bots) {
      t += dt * 1000;
      const every = PASS.every[0] + (PASS.every[1] - PASS.every[0]) * Math.min(1, t / duration);
      ps.forEach((p, i) => {
        p.next -= dt;
        if (p.next <= 0) {
          p.next += every;
          add(i, draw(i), 0);
        }
        stepBox(p.items, dt);
        p.items = p.items.filter((b) => b.y > -3);
        for (const b of p.items) b.cov = isCovered(b, p.items) ? b.cov + dt : 0;
      });
      // Reihenfolge wechselt, damit bei gleichzeitigen Aktionen niemand immer zuerst drankommt
      const first = Math.floor(t / 33) % n;
      for (let k = 0; k < n; k++) {
        const i = (first + k) % n;
        const p = ps[i];
        if (bots.has(p.id)) {
          p.think -= dt;
          if (p.think <= 0) bot(i);
          continue;
        }
        const inp = inputs[p.id];
        const seq = inp?.b ? Math.round(inp.y * 32) : 0;
        if (!inp || seq < 1 || seq > 15 || seq === p.seq) continue;
        p.seq = seq;
        const code = Math.round(inp.x * 256) - 1;
        if (code >= 0 && code < IDS * 3) act(i, Math.floor(code / 3), (code % 3) as PassDir);
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      for (const o of ps) p[o.id] = [o.count, o.seq, 0, 0, 0];
      return { t: Math.round(t), p, w: ps.flatMap((o) => [o.items.length, ...o.items.map(pack)]) };
    },
    done: () => t >= duration,
    scores: () => Object.fromEntries(ps.map((p) => [p.id, p.count])),
  };
}
