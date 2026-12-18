import type { Rng } from '../core/rng';

/*
 * Minigolf: Bahnen und Ballphysik (rein, ohne Grafik, damit testbar).
 * Koordinaten: x nach rechts, z nach unten auf dem Bildschirm (Abschlag unten, Loch oben).
 */

export const GOLF = { holes: 3, duration: 100000, maxStrokes: 6, giveUp: 7, step: 4200 };
export const BALL_R = 0.11;
export const CUP_R = 0.16;
const WALL_T = 0.06;
export const V_MAX = 8.5;

export type P = [number, number];
export type Rect = [number, number, number, number]; // x0, z0, x1, z1
export type Hole = {
  name: string;
  par: number;
  poly: P[];
  walls: [number, number, number, number][];
  bumpers: [number, number, number][];
  sand: Rect[];
  water: Rect[];
  spinner?: { x: number; z: number; len: number; speed: number };
  tee: P;
  cup: P;
  /** Weg für Bots (vom Abschlag zum Loch) */
  route: P[];
};

const rect = (x0: number, z0: number, x1: number, z1: number): P[] => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];

export const HOLES: Hole[] = [
  {
    name: 'Pilzwald',
    par: 2,
    poly: rect(-1.6, -5, 1.6, 5),
    walls: [],
    bumpers: [
      [-0.75, 0.2, 0.33],
      [0.75, 0.2, 0.33],
      [0, -1.9, 0.3],
    ],
    sand: [],
    water: [],
    tee: [0, 4],
    cup: [0, -4],
    route: [
      [0, 4],
      [0, 0.2],
      [-0.7, -1.9],
      [0, -4],
    ],
  },
  {
    name: 'Knick',
    par: 3,
    poly: [
      [-1.5, 5],
      [1.5, 5],
      [1.5, -4],
      [-4.6, -4],
      [-4.6, -1],
      [-1.5, -1],
    ],
    walls: [],
    bumpers: [[0.4, -3.0, 0.35]],
    sand: [],
    water: [],
    tee: [0, 4],
    cup: [-3.7, -2.5],
    route: [
      [0, 4],
      [0, -2.4],
      [-3.7, -2.5],
    ],
  },
  {
    name: 'Drehmühle',
    par: 2,
    poly: rect(-1.6, -5, 1.6, 5),
    walls: [
      [-1.6, 0, -0.72, 0],
      [0.72, 0, 1.6, 0],
    ],
    bumpers: [],
    sand: [],
    water: [],
    spinner: { x: 0, z: 0, len: 0.62, speed: 1.7 },
    tee: [0, 4],
    cup: [0, -3.8],
    route: [
      [0, 4],
      [0, -3.8],
    ],
  },
  {
    name: 'Sandbank',
    par: 3,
    poly: rect(-2, -5, 2, 5),
    walls: [[-2, 0.6, 0.4, -0.5]],
    bumpers: [[1.2, -1.9, 0.33]],
    sand: [[-0.9, -3.3, 0.9, -2.4]],
    water: [],
    tee: [0, 4],
    cup: [0, -4],
    route: [
      [0, 4],
      [1.2, 0.6],
      [0.3, -2],
      [0, -4],
    ],
  },
  {
    name: 'Ententeich',
    par: 3,
    poly: rect(-2, -5, 2, 5),
    walls: [],
    bumpers: [],
    sand: [],
    water: [
      [-2, -1.2, -0.55, 0.6],
      [0.55, -1.2, 2, 0.6],
    ],
    tee: [-1.2, 4],
    cup: [1.2, -3.8],
    route: [
      [-1.2, 4],
      [0, 1.4],
      [0, -2],
      [1.2, -3.8],
    ],
  },
  {
    name: 'Bande',
    par: 3,
    poly: rect(-2, -5, 2, 5),
    walls: [[-2, -1.5, 0.9, -1.5]],
    bumpers: [[-0.3, 1.6, 0.35]],
    sand: [],
    water: [],
    tee: [-1.2, 4],
    cup: [-1.2, -3.6],
    route: [
      [-1.2, 4],
      [1.45, 0],
      [1.45, -2.6],
      [-1.2, -3.6],
    ],
  },
];

/** Drei Bahnen für eine Partie (abhängig vom Seed, für alle gleich) */
export const golfCourse = (rng: Rng): Hole[] => {
  const idx = HOLES.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, GOLF.holes).map((i) => HOLES[i]);
};

/** Alle Wandstücke einer Bahn (Rand + innere Wände) */
export const holeWalls = (h: Hole) => {
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < h.poly.length; i++) {
    const a = h.poly[i];
    const b = h.poly[(i + 1) % h.poly.length];
    out.push([a[0], a[1], b[0], b[1]]);
  }
  return out.concat(h.walls);
};

export const inPoly = (poly: P[], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const inRect = (r: Rect, x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

export const spinnerEnds = (s: NonNullable<Hole['spinner']>, t: number) => {
  const a = t * s.speed;
  const c = Math.cos(a) * s.len;
  const d = Math.sin(a) * s.len;
  return [s.x - c, s.z - d, s.x + c, s.z + d] as const;
};

export type Ball = { x: number; z: number; vx: number; vz: number };
export type BallEvent = 'sink' | 'water' | 'wall' | 'bump' | null;

/** Abstand Punkt–Strecke; liefert nächsten Punkt */
const closest = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1e-9;
  const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return [ax + dx * u, az + dz * u] as const;
};

const DT = 1 / 240;

/**
 * Ball um dt weiterbewegen (intern in kleinen Schritten). t = Spielzeit in s (für die Mühle).
 * Gibt das wichtigste Ereignis zurück.
 */
export const stepBall = (h: Hole, walls: [number, number, number, number][], b: Ball, dt: number, t: number): BallEvent => {
  let ev: BallEvent = null;
  let tt = t;
  for (let left = dt; left > 1e-9; left -= DT) {
    const d = Math.min(DT, left);
    tt += d;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp < 1e-6) continue;
    const lx = b.x;
    const lz = b.z;
    b.x += b.vx * d;
    b.z += b.vz * d;
    // Reibung: fester Teil + mit Tempo wachsend, im Sand viel stärker
    const sand = h.sand.some((r) => inRect(r, b.x, b.z));
    const dec = (0.75 + 0.5 * sp) * (sand ? 4.5 : 1) * d;
    const ns = Math.max(0, sp - dec);
    b.vx *= ns / sp;
    b.vz *= ns / sp;
    // Wände
    for (const w of walls) {
      const [cx, cz] = closest(b.x, b.z, w[0], w[1], w[2], w[3]);
      const dx = b.x - cx;
      const dz = b.z - cz;
      const dd = Math.hypot(dx, dz);
      if (dd < BALL_R + WALL_T && dd > 1e-9) {
        const nx = dx / dd;
        const nz = dz / dd;
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.75 * vn * nx;
          b.vz -= 1.75 * vn * nz;
          if (-vn > 0.6) ev ??= 'wall';
        }
        b.x = cx + nx * (BALL_R + WALL_T);
        b.z = cz + nz * (BALL_R + WALL_T);
      }
    }
    // Pilze (Bumper): federn kräftig zurück
    for (const [bx, bz, r] of h.bumpers) {
      const dx = b.x - bx;
      const dz = b.z - bz;
      const dd = Math.hypot(dx, dz);
      if (dd < r + BALL_R && dd > 1e-9) {
        const nx = dx / dd;
        const nz = dz / dd;
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          b.vx -= 2.05 * vn * nx;
          b.vz -= 2.05 * vn * nz;
          ev = 'bump';
        }
        b.x = bx + nx * (r + BALL_R);
        b.z = bz + nz * (r + BALL_R);
      }
    }
    // Drehmühle: wie eine Wand, die sich bewegt
    if (h.spinner) {
      const s = h.spinner;
      const [ax, az, bx2, bz2] = spinnerEnds(s, tt);
      const [cx, cz] = closest(b.x, b.z, ax, az, bx2, bz2);
      const dx = b.x - cx;
      const dz = b.z - cz;
      const dd = Math.hypot(dx, dz);
      if (dd < BALL_R + 0.07 && dd > 1e-9) {
        const nx = dx / dd;
        const nz = dz / dd;
        // Geschwindigkeit der Latte am Berührpunkt (ω × r)
        const wx = -(cz - s.z) * s.speed;
        const wz = (cx - s.x) * s.speed;
        const rvx = b.vx - wx;
        const rvz = b.vz - wz;
        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          b.vx = rvx - 1.8 * vn * nx + wx;
          b.vz = rvz - 1.8 * vn * nz + wz;
          ev ??= 'wall';
        }
        b.x = cx + nx * (BALL_R + 0.07);
        b.z = cz + nz * (BALL_R + 0.07);
      }
    }
    // Sicherheitsnetz: nie aus der Bahn fallen
    if (!inPoly(h.poly, b.x, b.z)) {
      b.x = lx;
      b.z = lz;
      b.vx *= -0.6;
      b.vz *= -0.6;
    }
    // Wasser
    if (h.water.some((r) => inRect(r, b.x, b.z))) {
      b.vx = b.vz = 0;
      return 'water';
    }
    // Loch: langsam genug = drin, zu schnell = drüber hinweg
    const cdx = h.cup[0] - b.x;
    const cdz = h.cup[1] - b.z;
    const cd = Math.hypot(cdx, cdz);
    const s2 = Math.hypot(b.vx, b.vz);
    if (cd < CUP_R) {
      if (s2 < 3.6) {
        b.x = h.cup[0];
        b.z = h.cup[1];
        b.vx = b.vz = 0;
        return 'sink';
      }
      b.vx *= 0.985;
      b.vz *= 0.985;
    } else if (cd < 0.4 && s2 < 1.4) {
      // leichte Mulde ums Loch
      b.vx += (cdx / cd) * 1.6 * d;
      b.vz += (cdz / cd) * 1.6 * d;
    }
    if (Math.hypot(b.vx, b.vz) < 0.05) b.vx = b.vz = 0;
  }
  return ev;
};

/** Schlag vom Punkt aus simulieren, bis der Ball liegt (für Tests und Hilfen) */
export const simShot = (h: Hole, x: number, z: number, ang: number, pw: number, t0 = 0) => {
  const walls = holeWalls(h);
  const b: Ball = { x, z, vx: Math.cos(ang) * pw * V_MAX, vz: Math.sin(ang) * pw * V_MAX };
  let t = t0;
  for (let k = 0; k < 60 * 20; k++) {
    const ev = stepBall(h, walls, b, 1 / 60, t);
    t += 1 / 60;
    if (ev === 'sink' || ev === 'water') return { b, ev, t: t - t0 };
    if (b.vx === 0 && b.vz === 0) break;
  }
  return { b, ev: null as BallEvent, t: t - t0 };
};

/** Punktzahl: Schläge gesamt, offene Löcher zählen 7 */
export const golfScore = (strokes: number[], done: number) =>
  strokes.slice(0, done).reduce((a, b) => a + b, 0) + (GOLF.holes - done) * GOLF.giveUp;

/** Bots: Schläge je Loch aus der Gesamtzahl (gleichmäßig, Rest vorne) */
export const splitStrokes = (total: number) => {
  const n = GOLF.holes;
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => Math.min(GOLF.giveUp, base + (i < total - base * n ? 1 : 0)));
};

/** Punkt auf dem Bot-Weg bei Bruchteil f (0..1) der Länge */
export const routeAt = (route: P[], f: number): P => {
  const lens = route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1]));
  let d = Math.max(0, Math.min(1, f)) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const u = lens[i] ? Math.min(1, d / lens[i]) : 1;
      return [route[i][0] + (route[i + 1][0] - route[i][0]) * u, route[i][1] + (route[i + 1][1] - route[i][1]) * u];
    }
    d -= lens[i];
  }
  return route[route.length - 1];
};
