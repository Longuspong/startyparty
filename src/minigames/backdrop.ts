import * as THREE from 'three';
import { bake, BLUE, box, CONF, cone, cyl, duck, GREEN, hotAirBalloon, ico, INK, lit, m, ORANGE, PINK, rnd, sailBoat, shape, softCloud, starGeo, SUN, VIOLET } from '../three/kit';
import type { Stage3D } from './stage3d';
import type { World } from './worlds';

/**
 * Kulissen der sechs Welten. `side` baut den Hintergrund für Spiele mit Blick von vorn,
 * `around` legt Boden und Deko rund um ein Spielfeld, auf das man von oben schaut.
 * Alles nur Zierde: feste Startwerte, keine Schatten in der Ferne, zu wenigen Meshes verschmolzen.
 */

type Item = [make: () => THREE.Object3D, radius: number, weight: number];
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, s = 1, ry = 0) => {
  o.position.set(x, y, z);
  o.scale.multiplyScalar(s);
  o.rotation.y += ry;
  return o;
};
const group = (...o: THREE.Object3D[]) => {
  const g = new THREE.Group();
  g.add(...o);
  return g;
};
const far = { shadow: false };

/** Himmel als Farbverlauf */
export function sky(st: Stage3D, stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 256;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  for (const [a, b] of stops) g.addColorStop(a, b);
  x.fillStyle = g;
  x.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  st.scene.background = t;
}

const LIGHT: Record<World, [sky: string, ground: string, hemi: number, sun: string, power: number]> = {
  wiese: ['#e8f6ff', '#8fb57a', 1.8, '#fff3dc', 2.3],
  zelt: ['#fff4ec', '#cf9a9c', 1.85, '#fff0d0', 2.4],
  hafen: ['#ffeedd', '#7fa7c9', 1.7, '#ffe2b0', 2.4],
  winter: ['#e8f7ff', '#8fc4dc', 1.75, '#fff3da', 2.2],
  back: ['#fff4e4', '#d99a66', 1.8, '#fff1da', 2.0],
  neon: ['#d6c8ff', '#5a3a9a', 1.35, '#ffe9ff', 1.9],
};
export function light(st: Stage3D, w: World) {
  const [a, b, h, c, p] = LIGHT[w];
  st.hemi.color.set(a);
  st.hemi.groundColor.set(b);
  st.hemi.intensity = h;
  st.sun.color.set(c);
  st.sun.intensity = p;
}

// ---------- Einzelteile ----------

export const tree = (c = '#4fae4f') =>
  group(m(cyl(0.09, 0.14, 0.6, 6), '#8a5a34', 0, 0.3, 0), m(ico(0.52), c, 0, 0.95, 0, { sy: 1.05, ...lit(c, 0.12) }), m(ico(0.36), c, 0.3, 0.72, 0.1, lit(c, 0.12)), m(ico(0.32), c, -0.3, 0.78, 0.08, lit(c, 0.12)));

export function pine(snow = false, c = '#2f7f63') {
  const g = group(m(cyl(0.08, 0.12, 0.35, 6), '#7a4f31', 0, 0.17, 0));
  for (const [r, h, y] of [[0.55, 0.62, 0.55], [0.43, 0.56, 0.95], [0.3, 0.5, 1.32]]) {
    g.add(m(cone(r, h, 7), c, 0, y, 0));
    if (snow) g.add(m(cone(r * 0.72, h * 0.62, 7), '#ffffff', 0, y + h * 0.21, 0, lit('#ffffff', 0.2)));
  }
  return g;
}

/** Gestreiftes Festzelt mit Wimpel */
export function tent(a = PINK, b = '#fff3dc') {
  const g = new THREE.Group();
  const n = 10;
  const t = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const [p, q] = i % 2 ? [a, b] : [b, a];
    g.add(m(new THREE.CylinderGeometry(1, 1, 0.8, 1, 1, false, i * t, t), p, 0, 0.4, 0, lit(p, 0.1)), m(new THREE.CylinderGeometry(0.02, 1.16, 0.9, 1, 1, false, i * t, t), q, 0, 1.22, 0, lit(q, 0.1)));
  }
  g.add(m(cyl(0.025, 0.025, 0.5, 5), INK, 0, 1.85, 0), m(shape([[0, 0], [0.42, 0.11], [0, 0.24]], 0.02), SUN, 0, 1.85, 0));
  return g;
}

/** Wimpelkette zwischen zwei Punkten */
export function bunting(a: THREE.Vector3, b: THREE.Vector3, sag = 0.6, n = 9, s = 1) {
  const g = new THREE.Group();
  const mid = a.clone().lerp(b, 0.5);
  mid.y -= sag * 2;
  const c = new THREE.QuadraticBezierCurve3(a, mid, b);
  g.add(m(new THREE.TubeGeometry(c, 16, 0.02 * s, 4), '#ffffff', 0, 0, 0, { ...far, ...lit('#ffffff', 0.3) }));
  for (let i = 0; i < n; i++) {
    const p = c.getPoint((i + 0.5) / n);
    const k = CONF[i % 6];
    g.add(m(shape([[-0.17 * s, 0], [0.17 * s, 0], [0, -0.36 * s]], 0.02), k, p.x, p.y, p.z, { ...far, ...lit(k, 0.22) }));
  }
  return g;
}

export function flower(c: string) {
  return group(m(ico(0.09, 0), c, 0, 0.16, 0, { sy: 0.6, ...far, ...lit(c, 0.25) }), m(cyl(0.016, 0.016, 0.16, 4), '#3f9a45', 0, 0.08, 0, far));
}
const tuft = () => group(...[-1, 0, 1].map((k) => m(cone(0.05, 0.28, 4), '#5fb44d', k * 0.06, 0.12, 0, { rz: -k * 0.35, ...far, ...lit('#5fb44d', 0.1) })));

/** Blumen und Grasbüschel in einem Rechteck */
export function meadow(n: number, [x0, x1, z0, z1]: [number, number, number, number], seed = 4, s = 1) {
  const g = new THREE.Group();
  const r = rnd(seed);
  for (let i = 0; i < n; i++) {
    const o = i % 2 ? tuft() : flower(['#ffffff', SUN, '#ff9ec4', '#c9a6ff'][Math.floor(r() * 4)]);
    g.add(at(o, x0 + r() * (x1 - x0), 0, z0 + r() * (z1 - z0), s));
  }
  return g;
}

function hills(z: number, y: number, c: string, seed: number, w: number, h: number, n: number) {
  const g = new THREE.Group();
  const r = rnd(seed);
  for (let i = 0; i < n; i++)
    g.add(m(ico(1, 2), c, -w / 2 + (w * (i + 0.5)) / n + (r() - 0.5) * 2, y, z + (r() - 0.5) * 2, { ...far, sx: (w / n) * (0.85 + r() * 0.5), sy: h * (0.7 + r() * 0.6), sz: 2, ...lit(c, 0.12) }));
  return g;
}

function lighthouse() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const c = i % 2 ? '#ffffff' : PINK;
    g.add(m(cyl(0.62 - i * 0.07, 0.69 - i * 0.07, 0.85, 12), c, 0, 0.42 + i * 0.85, 0, { ...far, ...lit(c, 0.1) }));
  }
  g.add(m(cyl(0.45, 0.45, 0.1, 12), INK, 0, 4.3, 0, far), m(cyl(0.26, 0.26, 0.5, 10), '#fff2a8', 0, 4.6, 0, { ...far, ...lit('#fff2a8', 0.7) }), m(cone(0.42, 0.45, 12), PINK, 0, 5.05, 0, far), m(ico(1.7), '#8f8aa3', 0, -0.8, 0, { ...far, sy: 0.6 }));
  return g;
}

/** Eisscholle mit Schneedecke; ragt aus dem Wasser */
export function floe(R: number, seed: number, n = 9) {
  const r = rnd(seed);
  const p = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = R * (0.88 + r() * 0.18);
    return [Math.cos(a) * k, Math.sin(a) * k] as [number, number];
  });
  const f = (k: number, d: number, c: string, y: number, e: number) => m(shape(p.map(([a, b]) => [a * k, b * k]), d), c, 0, y, 0, { rx: -Math.PI / 2, ...lit(c, e) });
  return group(f(1, 0.6, '#7cc9e6', -0.7, 0.15), f(0.98, 0.14, '#f4fcff', -0.1, 0.12), f(1.06, 0.02, '#d6f4fc', -0.5, 0.2));
}

const igloo = () => group(m(new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#f4fcff', 0, 0, 0, lit('#e0f4ff', 0.12)), m(cyl(0.42, 0.42, 0.75, 9), '#dcf1fb', 0, 0.1, 0.9, { rx: Math.PI / 2 }), m(cyl(0.3, 0.3, 0.78, 9), '#24506e', 0, 0.1, 0.92, { rx: Math.PI / 2 }));
const snowman = () =>
  group(m(ico(0.5), '#ffffff', 0, 0.4, 0, lit('#e6f5ff', 0.15)), m(ico(0.36), '#ffffff', 0, 1.0, 0, lit('#e6f5ff', 0.15)), m(cone(0.07, 0.3, 5), ORANGE, 0, 1.0, 0.42, { rx: Math.PI / 2 }), m(cyl(0.38, 0.38, 0.06, 10), INK, 0, 1.28, 0), m(cyl(0.24, 0.26, 0.34, 10), INK, 0, 1.46, 0), m(new THREE.TorusGeometry(0.34, 0.08, 5, 12), PINK, 0, 0.76, 0, { rx: Math.PI / 2 }));

export function palm() {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) g.add(m(cyl(0.11 - i * 0.012, 0.14 - i * 0.012, 0.5, 6), i % 2 ? '#a9713f' : '#b98250', i * i * 0.045, 0.25 + i * 0.47, 0, { rz: -i * 0.09 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(m(shape([[0, 0.05], [0.5, 0.2], [1.15, 0], [0.5, -0.2], [0, -0.05]], 0.03), i % 2 ? '#3fae5b' : '#57bf62', 0.42, 2.0, 0, { rx: -Math.PI / 2 + 0.25 * Math.sin(a), ry: 0.25 * Math.cos(a), rz: a }));
  }
  return g;
}
const starfish = () => m(starGeo(0.4, 0.45, 0.09), '#ff8a5c', 0, 0.02, 0, { rx: -Math.PI / 2, ...far, ...lit('#ff8a5c', 0.12) });
const shell = () => group(...[-2, -1, 0, 1, 2].map((k) => m(ico(0.12), k % 2 ? '#ffe3ea' : '#ffb3c5', k * 0.1, 0.05, -Math.abs(k) * 0.05, { ...far, sz: 1.7, sy: 0.5, ry: -k * 0.3 })));
const coil = () => group(...[0.42, 0.33, 0.24].map((r, i) => m(new THREE.TorusGeometry(r, 0.07, 5, 16), i % 2 ? '#e8cd97' : '#d9b77e', 0, 0.07 + i * 0.07, 0, { rx: Math.PI / 2 })));
export const barrel = () => group(m(cyl(0.38, 0.38, 0.9, 10), '#b0743f', 0, 0.45, 0), ...[0.15, 0.75].map((y) => m(cyl(0.41, 0.41, 0.08, 10), '#6b7080', 0, y, 0)), m(cyl(0.32, 0.32, 0.02, 10), '#c98b4f', 0, 0.91, 0));

/** Rettungsring am Pfosten */
export const buoy = () => group(m(cyl(0.09, 0.11, 1, 6), '#8a5a34', 0, 0.5, 0), ...[0, 1, 2, 3].map((i) => m(new THREE.TorusGeometry(0.34, 0.11, 6, 5, Math.PI / 2), i % 2 ? '#ffffff' : PINK, 0, 0.72, 0.14, { rz: (i * Math.PI) / 2 })));

/** Schüssel mit Streuseln */
function bowl(c: string, seed: number) {
  const g = group(m(cyl(1, 0.7, 0.7, 16), c, 0, 0.35, 0, lit(c, 0.08)), m(cyl(0.88, 0.88, 0.06, 16), '#fff3dc', 0, 0.7, 0, far));
  const r = rnd(seed);
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.28;
    const d = Math.sqrt(r()) * 0.76;
    const k = CONF[i % 6];
    g.add(m(box(0.19, 0.08, 0.09), k, Math.cos(a) * d, 0.77, Math.sin(a) * d, { ry: r() * 6, ...far, ...lit(k, 0.18) }));
  }
  return g;
}
/** Ausstechform aus buntem Blech */
function cutter(c: string, n: number, R: number) {
  const p = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2;
    const d = R * (1 + 0.25 * Math.cos(n * a));
    return new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
  });
  const t = new THREE.CatmullRomCurve3(p, true);
  return group(...[0.12, 0.3].map((y) => m(new THREE.TubeGeometry(t, 45, 0.09, 4, true), c, 0, y, 0, lit(c, 0.12))));
}
const rollingPin = () => group(m(cyl(0.46, 0.46, 3.4, 12), '#f0c58d', 0, 0.46, 0, { rz: Math.PI / 2, ...lit('#f0c58d', 0.08) }), ...[-1, 1].map((d) => m(cyl(0.16, 0.22, 0.8, 8), PINK, d * 2.05, 0.46, 0, { rz: Math.PI / 2 })));
const egg = () => m(ico(0.42, 2), '#fff3dc', 0, 0.36, 0, { sx: 1.25, ...lit('#fff3dc', 0.08) });
const flour = (seed: number) => {
  const r = rnd(seed);
  return group(...Array.from({ length: 7 }, (_, i) => m(cyl(0.12 + r() * 0.32, 0.14 + r() * 0.3, 0.02, 9), '#fff6e6', (r() - 0.5) * 1.5, 0.012 + i * 0.001, (r() - 0.5) * 1.5, { ...far, ...lit('#fff6e6', 0.1) })));
};

const spark = (c: string, s = 1) => m(new THREE.OctahedronGeometry(0.13 * s, 0), c, 0, 0.05, 0, { ...far, ...lit(c, 0.9) });
const planet = (c: string, ring: string) => group(m(ico(0.75, 2), c, 0, 0.1, 0, { ...far, ...lit(c, 0.25) }), m(new THREE.TorusGeometry(1.15, 0.1, 5, 28), ring, 0, 0.1, 0, { ...far, rx: Math.PI / 2 - 0.5, ry: 0.4, ...lit(ring, 0.4) }));
/** Sternbild: Punkte mit Linien dazwischen */
function constellation(ps: [number, number][]) {
  const g = new THREE.Group();
  ps.forEach(([x, z], i) => {
    g.add(at(spark('#fff3c9', 1.2), x, 0, z));
    if (!i) return;
    const [a, b] = ps[i - 1];
    g.add(m(box(Math.hypot(x - a, z - b), 0.02, 0.05), '#8f7bea', (x + a) / 2, 0.02, (z + b) / 2, { ry: -Math.atan2(z - b, x - a), ...far, ...lit('#8f7bea', 0.5) }));
  });
  return g;
}

// ---------- Blick von vorn ----------

interface SideOpts {
  /** Höhe des Bodens und Größe der Kulisse */
  y?: number;
  s?: number;
  /** Wie weit hinten die Kulisse steht (0 = gleich hinter der Spielfläche) */
  back?: number;
  /** Höhe des Vorhangs (Showzelt) */
  tall?: number;
  /** Vorderkante des Bühnenbodens (Showzelt) */
  front?: number;
  /** Boden weglassen, wenn das Spiel einen eigenen hat */
  floor?: boolean;
}

export function side(st: Stage3D, w: World, o: SideOpts = {}) {
  const { y = 0, s = 1, back = 0, tall = 12, front = 3.3, floor = true } = o;
  light(st, w);
  const g = new THREE.Group();
  const live = new THREE.Group();
  const V = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z);
  if (w === 'zelt') {
    st.scene.background = new THREE.Color('#4a1838');
    for (let i = 0; i < 90; i++) {
      const c = i % 2 ? '#b6284f' : '#d23a63';
      g.add(m(cyl(0.42, 0.42, tall + 2, 7), c, -19 + i * 0.43, tall / 2 - 1, -4.2 - back + (i % 2) * 0.14, { ...far, ...lit(c, 0.1) }));
    }
    for (let i = -11; i <= 11; i++) {
      const c = i % 2 ? SUN : '#8a1f47';
      g.add(m(new THREE.TorusGeometry(0.95, 0.36, 5, 12, Math.PI), c, i * 1.7, tall - 1, -3.2 - back, { rz: Math.PI, ...far, ...lit(c, 0.15) }));
    }
    g.add(m(box(40, 1.6, 0.6), '#8a1f47', 0, tall + 0.3, -3.3 - back, far));
    if (floor) {
      const d = front + 4.4 + back;
      const cz = front - d / 2;
      g.add(m(box(40, 0.6, d), '#d99a5b', 0, -0.3, cz));
      for (let i = -19; i < 20; i++) g.add(m(box(0.04, 0.02, d), '#b87a40', i, 0.005, cz, far));
      g.add(m(box(40, 14, 0.2), '#5b2a85', 0, -7.4, front, far), m(box(40, 0.18, 0.34), SUN, 0, -0.24, front + 0.02, { ...far, ...lit(SUN, 0.15) }));
      for (let i = -18; i <= 18; i++) g.add(m(ico(0.13), '#fff6cf', i * 1.05, -0.78, front + 0.15, { ...far, ...lit('#ffe9a0', 0.8) }));
    }
    const beam = new THREE.MeshBasicMaterial({ color: '#fff0b8', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
    for (const k of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.ConeGeometry(1.7, tall + 1, 20, 1, true), beam);
      b.position.set(k * 2.4, tall / 2, -1.4 - back / 2);
      b.rotation.z = -k * 0.16;
      live.add(b);
      st.ticks.push((t) => (b.rotation.z = -k * (0.16 + Math.sin(t * 0.5 + k) * 0.05)));
    }
    const r = rnd(9);
    const air = new THREE.Group();
    for (let i = 0; i < 46; i++) air.add(m(box(0.16, 0.16, 0.03), CONF[i % 6], (r() - 0.5) * 18, tall * (0.35 + r() * 0.6), -2.6 - back - r(), { rx: r() * 6, ry: r() * 6, rz: r() * 6, ...far, ...lit(CONF[i % 6], 0.25) }));
    const a = bake(air);
    live.add(a);
    st.ticks.push((t) => (a.position.y = Math.sin(t * 0.4) * 0.35));
  } else {
    const wiese = w === 'wiese';
    if (wiese) sky(st, [[0, '#3fa9e3'], [0.45, '#8fd8f8'], [0.68, '#dff4ff'], [1, '#ffeccb']]);
    else sky(st, [[0, '#5aa7e8'], [0.3, '#ffc58f'], [0.52, '#ffe3a8'], [1, '#ffe3a8']]);
    const Z = -back;
    const sun = new THREE.Group();
    const col = wiese ? '#fff4c4' : '#fff0b8';
    const halo = new THREE.Mesh(new THREE.CircleGeometry(3.6, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, fog: false }));
    halo.position.z = -0.1;
    sun.add(new THREE.Mesh(new THREE.CircleGeometry(2.5, 32), new THREE.MeshBasicMaterial({ color: col, fog: false })), halo);
    sun.position.set(wiese ? -7 : -1.6, wiese ? 13 : 7.4, Z - 34);
    live.add(sun);
    if (wiese) {
      if (floor) g.add(m(box(120, 1, 80), '#7ecb62', 0, -0.5, Z + 9, { shadow: false, ...lit('#7ecb62', 0.1) }));
      g.add(hills(Z - 29, 0.4, '#a9dcc0', 5, 70, 4.6, 9), hills(Z - 22, 0, '#8fd27c', 8, 70, 2.8, 11));
      for (const [x, z, k, c] of [[-4.2, -8, 1.55, PINK], [4.7, -9.6, 1.3, BLUE], [-14, -10, 1.6, VIOLET], [15, -9, 1.6, ORANGE]] as const) g.add(at(tent(c), x, 0, Z + z, k));
      for (const [x, z, k] of [[-7, -6.6, 1.6], [7.2, -6.2, 1.7], [-1.8, -11, 1.3], [2, -12, 1.4], [-10.5, -8, 1.8], [11, -7.5, 1.9], [-18, -8, 1.7], [19, -8.5, 1.8]]) g.add(at(tree(Math.round(x) % 2 ? '#3f9d56' : '#5bb75b'), x, 0, Z + z, k));
      for (const k of [-2.5, -1.5, -0.5, 0.5, 1.5]) g.add(bunting(V(k * 11.2, 6.2, Z - 6), V((k + 1) * 11.2, 6.2, Z - 6), 0.55, 10, 1.25), m(cyl(0.06, 0.08, 6.4, 6), '#fffaf0', k * 11.2, 3.1, Z - 6, far));
      if (floor) g.add(meadow(110, [-14, 14, Z - 4.5, 13], 4, 1.25));
      const b = bake(hotAirBalloon(1.05));
      live.add(b);
      st.ticks.push((t) => b.position.set(3.4 + Math.sin(t * 0.13) * 0.8, 9.6 + Math.sin(t * 0.5) * 0.25, Z - 11));
    } else {
      if (floor) g.add(m(box(120, 0.4, 60), '#2f9ec4', 0, -1.4, Z - 4, { shadow: false, ...lit('#2f9ec4', 0.18) }));
      g.add(hills(Z - 27, -0.4, '#c99ab0', 5, 70, 3.9, 9), hills(Z - 22, -0.6, '#8b86b8', 8, 70, 2.4, 11), at(lighthouse(), 3.3, -0.6, Z - 8.5, 1.2), at(lighthouse(), -17, -0.6, Z - 12, 1.3));
      const r = rnd(6);
      for (let i = 0; i < 70; i++) g.add(m(box(0.5 + r() * 0.9, 0.03, 0.07), r() > 0.5 ? '#bfeaf2' : '#ffe7b0', -18 + r() * 36, -1.17, Z - 16 + r() * 26, { ...far, ...lit('#ffffff', 0.25) }));
      for (const k of [-2, -1, 0, 1]) g.add(bunting(V(k * 11.2 + 5.6, 7.4, Z - 3), V((k + 1) * 11.2 + 5.6, 7.4, Z - 3), 0.5, 10, 1.2));
      [[-3, -6.5, BLUE, 1.15], [0.8, -13, VIOLET, 1.1], [-11, -9, ORANGE, 1.3], [11, -10, PINK, 1.2]].forEach(([x, z, c, k], i) => {
        const b = bake(sailBoat(c as string, k as number));
        b.position.set(x as number, -1.15, Z + (z as number));
        live.add(b);
        st.ticks.push((t) => {
          b.rotation.set(0, i % 2 ? 1.9 : 1.2, Math.sin(t * 0.9 + i) * 0.05);
          b.position.x = (x as number) + Math.sin(t * 0.08 + i) * 1.2;
        });
      });
      const d = bake(duck(0.95, SUN));
      live.add(d);
      st.ticks.push((t) => {
        d.position.set(0.2 + Math.sin(t * 0.3) * 0.5, -1.2 + Math.sin(t * 1.7) * 0.03, 2.6);
        d.rotation.y = 1.3 + Math.sin(t * 0.3) * 0.4;
      });
    }
    const cl = new THREE.Group();
    for (const [x, yy, z, k] of [[-4.8, 9.2, -20, 1.05], [5.6, 8, -24, 1.15], [0.8, 14.5, -26, 0.8], [-13, 11, -22, 1.2], [14, 11.5, -23, 1.1], [-3, 21, -24, 1], [7, 26, -24, 1]]) cl.add(at(softCloud(k, wiese ? '#ffffff' : '#fff1e2'), x, yy, Z + z));
    const c = bake(cl);
    live.add(c);
    st.ticks.push((t) => (c.position.x = Math.sin(t * 0.03) * 2.5));
  }
  const all = new THREE.Group();
  all.add(bake(g), live);
  all.position.y = y;
  all.scale.setScalar(s);
  st.scene.add(all);
  return all;
}

// ---------- Blick von oben ----------

interface AroundOpts {
  /** Höhe des Bodens */
  y?: number;
  /** Größe der Deko */
  s?: number;
  seed?: number;
  /** Winter: Wasser mit Schollen oder ein Schneefeld */
  water?: boolean;
  /** Streifen rund ums Feld, der frei bleibt */
  gap?: number;
  /** Rundes Feld (Radius = w) */
  round?: boolean;
  /** Boden weglassen, wenn das Spiel einen eigenen hat */
  floor?: boolean;
  /** Wie weit die Deko hinausreicht */
  reach?: number;
  z?: number;
  /** Das Feld liegt auf dem quer gehaltenen Handy auf der Seite: auch diesen Platz frei lassen */
  turned?: boolean;
}

/** Boden und Deko rund um ein Feld mit halber Breite w und halber Tiefe d */
export function around(st: Stage3D, world: World, w: number, d: number, o: AroundOpts = {}) {
  const { y = 0, s = 1, seed = 5, water = true, gap = 0.4, round = false, floor = true, reach = 10, z: cz = 0, turned = false } = o;
  light(st, world);
  const r = rnd(seed);
  const g = new THREE.Group();
  const flat = (c: string, e = 0.1) => g.add(m(box(160, 0.4, 160), c, 0, -0.2, 0, { shadow: false, ...lit(c, e) }));
  let items: Item[] = [];
  let n = 60;
  if (world === 'wiese') {
    st.scene.background = new THREE.Color('#8fd472');
    if (floor) flat('#86cf6a');
    const f = () => meadow(8, [-0.9, 0.9, -0.9, 0.9], Math.floor(r() * 99), 1.2);
    items = [[() => tree(r() > 0.5 ? '#3f9d56' : '#5bb75b'), 0.95, 3], [() => at(tent([PINK, BLUE, VIOLET, ORANGE][Math.floor(r() * 4)]), 0, 0, 0, 1.25), 1.6, 1], [f, 0.7, 6]];
  } else if (world === 'winter' && water) {
    st.scene.background = new THREE.Color('#2387b3');
    if (floor) flat('#2387b3', 0.15);
    for (let i = 0; i < 90; i++) g.add(m(box(0.5 + r() * 0.8, 0.02, 0.07), '#8fd4ea', (r() - 0.5) * (w + reach) * 2, 0.02, (r() - 0.5) * (d + reach) * 2, { ...far, ...lit('#8fd4ea', 0.2) }));
    const f = (k: number, ...top: THREE.Object3D[]) => at(group(floe(k, Math.floor(r() * 99)), ...top), 0, 0.55, 0);
    items = [[() => f(1.7, at(igloo(), 0, 0.04, 0, 0.95)), 2, 1], [() => f(1.5, at(pine(true, '#2f7f83'), -0.4, 0.04, 0, 1.1), at(pine(true, '#2f7f83'), 0.5, 0.04, 0.4, 0.8)), 1.8, 2], [() => f(0.7), 0.9, 3], [() => f(1.1, at(snowman(), 0, 0.04, 0, 0.7)), 1.3, 1]];
    n = 34;
  } else if (world === 'winter') {
    st.scene.background = new THREE.Color('#dcf0fa');
    if (floor) flat('#dcf0fa', 0.06);
    const drift = () => m(ico(0.8), '#ffffff', 0, -0.12, 0, { sy: 0.4, sx: 1.4, ...lit('#eef8ff', 0.12) });
    items = [[() => pine(true, '#2f7f83'), 0.8, 5], [() => igloo(), 1.3, 1], [() => at(snowman(), 0, 0, 0, 0.8), 0.7, 1], [drift, 1.2, 3]];
  } else if (world === 'hafen') {
    st.scene.background = new THREE.Color('#f3dca2');
    if (floor) flat('#f3dca2', 0.08);
    for (let i = 0; i < 50; i++) g.add(m(ico(0.05 + r() * 0.05, 0), '#dcbf7d', (r() - 0.5) * (w + reach) * 2, 0, (r() - 0.5) * (d + reach) * 2, far));
    items = [[palm, 1.2, 3], [starfish, 0.5, 3], [shell, 0.4, 3], [coil, 0.6, 1], [barrel, 0.6, 1]];
    n = 46;
  } else if (world === 'back') {
    st.scene.background = new THREE.Color('#d98f56');
    if (floor) {
      const plank = w > 6 ? 3.4 : 2.52;
      for (let i = -12; i <= 12; i++) g.add(m(box(plank - 0.04, 0.3, 80), i % 2 ? '#dd9a62' : '#d58d52', i * plank, -0.15, 0, far));
      g.add(m(box(120, 0.1, 80), '#b87540', 0, -0.2, 0, far));
      for (let i = 0; i < 50; i++) g.add(m(box(0.03, 0.01, 0.8 + r() * 2), '#c27b43', (r() - 0.5) * (w + reach) * 2, 0.004, (r() - 0.5) * (d + reach) * 2, far));
    }
    const c = () => [BLUE, GREEN, PINK, VIOLET][Math.floor(r() * 4)];
    items = [[() => bowl(c(), Math.floor(r() * 99)), 1.15, 3], [() => cutter([VIOLET, SUN, GREEN, PINK][Math.floor(r() * 4)], 4 + Math.floor(r() * 3), 0.6), 0.9, 4], [rollingPin, 2.3, 1], [egg, 0.6, 2], [() => flour(Math.floor(r() * 99)), 0.9, 4]];
    n = 40;
  } else {
    st.scene.background = new THREE.Color('#2a1a63');
    if (floor) {
      const fl = new THREE.PlaneGeometry(120, 120, 60, 60);
      fl.rotateX(-Math.PI / 2);
      const p = fl.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + (r() - 0.5) * 1.1, -0.45 + (r() - 0.5) * 0.4, p.getZ(i) + (r() - 0.5) * 1.1);
      g.add(m(fl, '#3a2683', 0, 0, 0, far));
    }
    const c = () => constellation(Array.from({ length: 4 }, (_, i) => [-1.4 + i * 0.95, (r() - 0.5) * 1.5] as [number, number]));
    items = [[() => spark(r() > 0.35 ? '#ffffff' : '#ffe08a', 0.5 + r() * 0.5), 0.25, 14], [c, 1.7, 3], [() => at(planet([PINK, BLUE, ORANGE][Math.floor(r() * 3)], '#ffd9a8'), 0, 0, 0, 0.8), 1.2, 1]];
    n = 130;
  }
  // Deko streuen: nie aufs Feld, nie übereinander, große Teile zuerst
  const total = items.reduce((a, i) => a + i[2], 0);
  const list: Item[] = [];
  for (let i = 0; i < n; i++) {
    let k = r() * total;
    list.push(items.find((it) => (k -= it[2]) <= 0) ?? items[0]);
  }
  list.sort((a, b) => b[1] - a[1]);
  const used: [number, number, number][] = [];
  for (const [make, rad] of list) {
    const R = rad * s;
    for (let t = 0; t < 14; t++) {
      const x = (r() - 0.5) * 2 * (w + reach);
      const z = (r() - 0.5) * 2 * (d + reach);
      if (round ? Math.hypot(x, z) < w + R + gap : Math.abs(x) < w + R + gap && Math.abs(z) < d + R + gap) continue;
      if (turned && Math.abs(x) < d + R + gap && Math.abs(z) < w + R + gap) continue;
      if (used.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + R)) continue;
      used.push([x, z, R]);
      g.add(at(make(), x, 0, z, s, world === 'neon' ? 0 : (r() - 0.5) * 1.4));
      break;
    }
  }
  const all = bake(g);
  all.position.set(0, y, cz);
  st.scene.add(all);
  return all;
}
