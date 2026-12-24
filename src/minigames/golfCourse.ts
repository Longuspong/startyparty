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
  /**
   * Klassische Windmühle: Häuschen quer über der Bahn (Mitte x/z, Breite w, Tiefe d) mit Tunnel (Breite gap).
   * Vier Flügel drehen sich vor dem Tunnel (speed rad/s) und versperren ihn immer wieder.
   */
  mill?: { x: number; z: number; w: number; d: number; gap: number; speed: number };
  /** Schnellband: Feld, das den Ball in Pfeilrichtung (Einheitsvektor) mitnimmt */
  belt?: { r: Rect; dir: P };
  /** Rohr: Rollt der Ball in den Eingang, kommt er am Ausgang in Richtung dir wieder heraus */
  pipe?: { a: P; b: P; dir: P };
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
    par: 3,
    poly: rect(-1.6, -5, 1.6, 5),
    walls: [],
    bumpers: [
      [-0.95, 2.1, 0.3],
      [0.95, 2.1, 0.3],
      [-0.75, 0.2, 0.33],
      [0.75, 0.2, 0.33],
      [0, -1.9, 0.3],
    ],
    sand: [
      [-1.6, -3.15, -0.38, -2.6],
      [0.38, -3.15, 1.6, -2.6],
    ],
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
    bumpers: [
      [0.4, -3.0, 0.35],
      [-2.6, -1.9, 0.26],
    ],
    sand: [[-1.5, -4, 0.2, -3.25]],
    water: [[-4.6, -1.45, -4.0, -1]],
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
      [-1.6, 0, -0.62, 0],
      [0.62, 0, 1.6, 0],
    ],
    bumpers: [],
    sand: [[-1.6, -2.7, -0.25, -2.0]],
    water: [],
    spinner: { x: 0, z: 0, len: 0.54, speed: 2.3 },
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
    sand: [
      [-1.2, -3.4, 1.2, -2.2],
      [0.6, 1.4, 2, 2.6],
    ],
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
      [-2, -1.2, -0.45, 0.6],
      [0.45, -1.2, 2, 0.6],
      [0.6, -3.1, 2, -2.6],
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
    bumpers: [
      [-0.3, 1.6, 0.35],
      [0.3, -2.7, 0.26],
    ],
    sand: [[0.9, 0.9, 2, 2.0]],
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
  {
    name: 'Windmühle',
    par: 3,
    poly: rect(-1.6, -5, 1.6, 5),
    walls: [],
    bumpers: [],
    sand: [[-1.6, -3.0, -0.5, -2.2]],
    water: [],
    mill: { x: 0, z: 0, w: 3.2, d: 0.9, gap: 0.56, speed: 1.15 },
    tee: [0, 4],
    cup: [0.4, -3.9],
    route: [
      [0, 4],
      [0, 0.8],
      [0, -0.8],
      [0.4, -3.9],
    ],
  },
  {
    name: 'Schlangenweg',
    par: 4,
    poly: rect(-1.8, -5, 1.8, 5),
    walls: [
      [-1.8, 2.2, 0.75, 2.2],
      [-0.75, -0.3, 1.8, -0.3],
      [-1.8, -2.8, 0.75, -2.8],
    ],
    bumpers: [],
    sand: [[-1.8, -1.6, -0.6, -0.3]],
    water: [],
    tee: [-1, 4],
    cup: [-1, -4.2],
    route: [
      [-1, 4],
      [1.3, 2.2],
      [1.0, 1.0],
      [-1.3, -0.3],
      [-1.0, -1.6],
      [1.3, -2.8],
      [-1, -4.2],
    ],
  },
  {
    name: 'Inselgrün',
    par: 3,
    poly: rect(-2, -5, 2, 5),
    walls: [],
    bumpers: [[0, 0.9, 0.28]],
    sand: [[-0.9, -4.4, 0.9, -3.7]],
    water: [
      [-2, -1.6, -0.36, -1.0],
      [0.36, -1.6, 2, -1.0],
      [-2, -4.4, -1.2, -1.6],
      [1.2, -4.4, 2, -1.6],
    ],
    tee: [0, 4],
    cup: [0, -3.1],
    route: [
      [0, 4],
      [-0.7, 1.6],
      [0, -0.4],
      [0, -3.1],
    ],
  },
  {
    name: 'Trichter',
    par: 3,
    poly: rect(-2, -5, 2, 5),
    walls: [
      [-2, -0.8, -0.42, -2.1],
      [2, -0.8, 0.42, -2.1],
    ],
    bumpers: [
      [-0.95, 1.2, 0.3],
      [0.95, 1.2, 0.3],
      [0, 2.5, 0.3],
    ],
    sand: [
      [-2, -5, -0.7, -3.2],
      [0.7, -5, 2, -3.2],
    ],
    water: [],
    tee: [0, 4.2],
    cup: [0, -3.9],
    route: [
      [0, 4.2],
      [-0.6, 2.4],
      [0, 0],
      [0, -3.9],
    ],
  },
  {
    name: 'Rohrpost',
    par: 3,
    poly: rect(-2, -5, 2, 5),
    walls: [
      [-2, 0.4, 0.9, 0.4],
      [-0.9, -1.7, 2, -1.7],
    ],
    bumpers: [
      [-0.1, 2.1, 0.28],
      [0.1, -3.5, 0.26],
    ],
    sand: [[0.9, -1.0, 2, 0]],
    water: [],
    // Wer das Rohr trifft, spart sich den ganzen Umweg
    pipe: { a: [-1.35, 1.1], b: [-1.2, -2.3], dir: [0, -1] },
    tee: [0.7, 4.1],
    cup: [1.2, -3.7],
    route: [
      [0.7, 4.1],
      [-1.35, 1.1],
      [-1.2, -2.3],
      [1.2, -3.7],
    ],
  },
  {
    name: 'Schnellband',
    par: 2,
    poly: rect(-1.8, -5, 1.8, 5),
    walls: [],
    bumpers: [
      [-1.0, 2.2, 0.28],
      [-0.3, -3.6, 0.3],
    ],
    // Neben dem Band liegt tiefer Sand
    sand: [
      [-1.8, -1.6, -0.45, 1.2],
      [0.45, -1.6, 1.8, 1.2],
    ],
    water: [],
    belt: { r: [-0.45, -1.6, 0.45, 1.2], dir: [0, -1] },
    tee: [-1, 4.1],
    cup: [1.15, -2.7],
    route: [
      [-1, 4.1],
      [0, 1.3],
      [0.1, -1.6],
      [1.15, -2.7],
    ],
  },
];

export const PIPE_R = 0.26;
/** Das Band beschleunigt bis zu diesem Tempo */
const BELT_V = 6;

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
  return out.concat(h.walls, h.mill ? millWalls(h.mill) : []);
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

/** Windmühle: Winkel der Flügel; der Tunnel ist zu, wenn ein Flügel (fast) senkrecht nach unten zeigt */
export const MILL_BLOCK = 0.36;
export const millAngle = (m: NonNullable<Hole['mill']>, t: number) => t * m.speed;
export const millBlocked = (m: NonNullable<Hole['mill']>, t: number) => {
  const q = Math.PI / 2;
  const a = ((millAngle(m, t) % q) + q) % q;
  return Math.min(a, q - a) < MILL_BLOCK;
};
/** Wände des Mühlenhäuschens (links und rechts vom Tunnel) */
export const millWalls = (m: NonNullable<Hole['mill']>): [number, number, number, number][] => {
  const [x0, x1, g0, g1] = [m.x - m.w / 2, m.x + m.w / 2, m.x - m.gap / 2, m.x + m.gap / 2];
  const [zf, zb] = [m.z + m.d / 2, m.z - m.d / 2];
  return [
    [x0, zf, g0, zf],
    [g0, zf, g0, zb],
    [g0, zb, x0, zb],
    [g1, zf, x1, zf],
    [g1, zf, g1, zb],
    [x1, zb, g1, zb],
  ];
};

export type Ball = { x: number; z: number; vx: number; vz: number };
export type BallEvent = 'sink' | 'water' | 'wall' | 'bump' | 'pipe' | 'belt' | 'lip' | null;

/** Abstand Punkt–Strecke; liefert nächsten Punkt */
const closest = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1e-9;
  const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return [ax + dx * u, az + dz * u] as const;
};

const DT = 1 / 240;
/** So viel stärker bremst Sand als Filz */
export const SAND_DRAG = 5.5;

/**
 * Ball um dt weiterbewegen (intern in kleinen Schritten). t = Spielzeit in s (für die Mühle).
 * Gibt das wichtigste Ereignis zurück.
 */
export const stepBall = (h: Hole, walls: [number, number, number, number][], b: Ball, dt: number, t: number, sub = DT): BallEvent => {
  let ev: BallEvent = null;
  let tt = t;
  for (let left = dt; left > 1e-9; left -= sub) {
    const d = Math.min(sub, left);
    tt += d;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp < 1e-6) continue;
    const lx = b.x;
    const lz = b.z;
    b.x += b.vx * d;
    b.z += b.vz * d;
    // Reibung: fester Teil + mit Tempo wachsend, im Sand viel stärker
    const sand = h.sand.some((r) => inRect(r, b.x, b.z));
    const dec = (0.75 + 0.5 * sp) * (sand ? SAND_DRAG : 1) * d;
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
    // Windmühle: ein Flügel vor dem Tunnel wirkt wie eine Bande (nur von vorn)
    if (h.mill && millBlocked(h.mill, tt)) {
      const m = h.mill;
      const gz = m.z + m.d / 2 + 0.04;
      if (Math.abs(b.x - m.x) < m.gap / 2 + BALL_R && b.z > gz - 0.02 && b.z < gz + BALL_R) {
        if (b.vz < 0) {
          b.vz = -b.vz * 0.75;
          ev ??= 'wall';
        }
        b.z = gz + BALL_R;
      }
    }
    // Schnellband: nimmt den Ball in Pfeilrichtung mit
    if (h.belt && inRect(h.belt.r, b.x, b.z)) {
      const [ax, az] = h.belt.dir;
      if (b.vx * ax + b.vz * az < BELT_V) {
        b.vx += ax * 13 * d;
        b.vz += az * 13 * d;
      }
      // und zieht ihn zur Mitte, damit er nicht gleich wieder herunterkullert
      const mx = (h.belt.r[0] + h.belt.r[2]) / 2 - b.x;
      const mz = (h.belt.r[1] + h.belt.r[3]) / 2 - b.z;
      const side = mx * -az + mz * ax;
      b.vx += -az * side * 5 * d;
      b.vz += ax * side * 5 * d;
      ev ??= 'belt';
    }
    // Rohr: hinein und am anderen Ende heraus
    if (h.pipe && Math.hypot(b.x - h.pipe.a[0], b.z - h.pipe.a[1]) < PIPE_R) {
      const v = Math.max(2.4, Math.min(4.4, Math.hypot(b.vx, b.vz)));
      [b.x, b.z] = h.pipe.b;
      b.vx = h.pipe.dir[0] * v;
      b.vz = h.pipe.dir[1] * v;
      return 'pipe';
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
      ev ??= 'lip';
    } else if (cd < 0.4 && s2 < 1.4) {
      // leichte Mulde ums Loch
      b.vx += (cdx / cd) * 1.6 * d;
      b.vz += (cdz / cd) * 1.6 * d;
    }
    if (Math.hypot(b.vx, b.vz) < 0.05) b.vx = b.vz = 0;
  }
  return ev;
};

/**
 * Schlag vom Punkt aus simulieren, bis der Ball liegt (für Tests und die Bots).
 * rough: gröber und kürzer rechnen (Bots überlegen „im Kopf“, das muss schnell gehen)
 */
export const simShot = (h: Hole, x: number, z: number, ang: number, pw: number, t0 = 0, rough?: { walls: [number, number, number, number][] }) => {
  const walls = rough?.walls ?? holeWalls(h);
  const b: Ball = { x, z, vx: Math.cos(ang) * pw * V_MAX, vz: Math.sin(ang) * pw * V_MAX };
  let t = t0;
  for (let k = 0; k < 60 * (rough ? 9 : 20); k++) {
    const ev = stepBall(h, walls, b, 1 / 60, t, rough ? 1 / 120 : DT);
    t += 1 / 60;
    if (ev === 'sink' || ev === 'water') return { b, ev, t: t - t0 };
    if (b.vx === 0 && b.vz === 0) break;
  }
  return { b, ev: null as BallEvent, t: t - t0 };
};

/**
 * Zielhilfe: der Weg des Balls bis zum ersten Anstoß und ein kleines Stück danach, höchstens max Einheiten lang.
 * Mühlen bewegen sich weiter und zählen nicht mit. Punkte in gleichen Abständen.
 */
export const aimPath = (h: Hole, walls: [number, number, number, number][], x: number, z: number, ang: number, pw: number, max = 4.6, every = 0.3): P[] => {
  const still: Hole = { ...h, spinner: undefined, mill: undefined };
  const b: Ball = { x, z, vx: Math.cos(ang) * pw * V_MAX, vz: Math.sin(ang) * pw * V_MAX };
  const out: P[] = [];
  let len = 0;
  let next = every;
  let end = max;
  for (let k = 0; k < 480 && len < end && (b.vx || b.vz); k++) {
    const [px, pz] = [b.x, b.z];
    const ev = stepBall(still, walls, b, 1 / 60, 0, 1 / 120);
    if (ev === 'pipe' || ev === 'water') break;
    len += Math.hypot(b.x - px, b.z - pz);
    if ((ev === 'wall' || ev === 'bump') && end === max) end = Math.min(max, len + 0.75);
    while (len >= next && next <= end) {
      out.push([b.x, b.z]);
      next += every;
    }
    if (ev === 'sink') break;
  }
  return out;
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
