import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from './world';

/** Kleiner Baukasten für Figuren und Kulissen: ein Aufruf pro Teil statt fünf Zeilen */

export const INK = '#1d1b26';
export const PINK = '#ef476f';
export const BLUE = '#3a86ff';
export const SUN = '#ffd166';
export const GREEN = '#2bb673';
export const VIOLET = '#9b5de5';
export const ORANGE = '#ff8a3d';
export const CONF = [PINK, BLUE, SUN, GREEN, VIOLET, ORANGE];

interface Opts extends THREE.MeshLambertMaterialParameters {
  shadow?: boolean;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** Teil mit Farbe, Ort, Drehung und Streckung */
export function m(geo: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, o: Opts = {}) {
  const { shadow = true, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, ...rest } = o;
  const k = mesh(geo, color, shadow, Object.keys(rest).length ? rest : undefined);
  k.position.set(x, y, z);
  k.rotation.set(rx, ry, rz);
  k.scale.set(sx, sy, sz);
  return k;
}

/** Eigene Helligkeit, damit helle Flächen im Schatten nicht grau werden */
export const lit = (c: string, k = 0.25) => ({ emissive: '#' + new THREE.Color(c).multiplyScalar(k).getHexString() });

export const ico = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
export const box = (a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c);
export const cyl = (a: number, b: number, h: number, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
export const cone = (r: number, h: number, n = 6) => new THREE.ConeGeometry(r, h, n);

/** Flache Form mit etwas Dicke */
export function shape(pts: [number, number][], depth = 0.04) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false });
}

/** Fünfzackiger Stern */
export function starGeo(r: number, inner = 0.46, depth = 0.05) {
  const p: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * inner : r;
    p.push([Math.cos(a) * q, Math.sin(a) * q]);
  }
  return shape(p, depth);
}

/** Zufall mit festem Startwert (nur für Kulissen, nie fürs Spiel) */
export function rnd(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Bausteine, die in mehreren Welten vorkommen ----------

export function softCloud(s = 1, c = '#ffffff') {
  const g = new THREE.Group();
  for (const [x, y, r] of [[-1.1, 0, 0.62], [-0.3, 0.3, 0.92], [0.62, 0.12, 0.76], [1.35, -0.08, 0.5]]) g.add(m(ico(r), c, x, y, 0, { shadow: false, sy: 0.8, ...lit(c, 0.42) }));
  g.add(m(box(2.9, 0.4, 0.7), c, 0.1, -0.34, 0, { shadow: false, ...lit(c, 0.42) }));
  g.traverse((o) => (o.receiveShadow = false));
  g.scale.setScalar(s);
  return g;
}

/** Heißluftballon mit bunten Bahnen */
export function hotAirBalloon(s = 1, cols: string[] = CONF) {
  const g = new THREE.Group();
  const n = 12;
  for (let i = 0; i < n; i++) {
    const t = (Math.PI * 2) / n;
    const c = cols[i % cols.length];
    g.add(m(new THREE.SphereGeometry(1, 1, 8, i * t, t), c, 0, 0, 0, { shadow: false, sy: 1.08, ...lit(c, 0.2) }));
  }
  for (const a of [-1, 1]) g.add(m(cyl(0.02, 0.02, 0.75, 4), '#8a5a34', a * 0.24, -1.3, 0, { rz: a * 0.25, shadow: false }));
  g.add(m(cyl(0.26, 0.21, 0.32, 8), '#c98a4b', 0, -1.75, 0, { shadow: false }));
  g.scale.setScalar(s);
  return g;
}

/** Segelboot, fährt Richtung +z */
export function sailBoat(sail = PINK, s = 1) {
  const g = new THREE.Group();
  g.add(m(box(0.62, 0.26, 1.3), '#fffaf0', 0, 0.16, 0), m(cone(0.31, 0.5, 4), '#fffaf0', 0, 0.16, 0.88, { rx: Math.PI / 2, ry: Math.PI / 4, sy: 1, sz: 0.42 }), m(box(0.66, 0.08, 1.34), sail, 0, 0.3, 0));
  g.add(m(cyl(0.03, 0.03, 1.7, 5), '#8a5a34', 0, 1.1, 0.1));
  g.add(m(shape([[0, 0], [0.95, 0], [0, 1.35]], 0.03), sail, 0, 0.5, 0.04, { ry: Math.PI / 2, ...lit(sail, 0.2) }));
  g.add(m(shape([[0, 0], [0.55, 0], [0, 1.0]], 0.03), '#fffaf0', 0, 0.5, 0.17, { ry: -Math.PI / 2, ...lit('#ffffff', 0.2) }));
  g.scale.setScalar(s);
  return g;
}

/** Ente, schwimmt Richtung +z */
export function duck(s = 1, c = '#fff3dc') {
  const g = new THREE.Group();
  g.add(m(ico(0.26), c, 0, 0.12, 0, { sz: 1.35, sy: 0.75, ...lit(c, 0.2) }), m(cone(0.12, 0.26, 5), c, 0, 0.22, -0.36, { rx: -1.1 }), m(ico(0.17), c, 0, 0.42, 0.26, lit(c, 0.2)));
  g.add(m(cone(0.07, 0.17, 4), ORANGE, 0, 0.4, 0.46, { rx: Math.PI / 2 }));
  for (const k of [-1, 1]) g.add(m(ico(0.032, 0), INK, k * 0.1, 0.47, 0.37, { shadow: false }));
  g.scale.setScalar(s);
  return g;
}

/** Möwe: zwei Flügel, die schlagen (userData.wings) */
export function gull(s = 1) {
  const g = new THREE.Group();
  g.add(m(ico(0.12, 0), '#ffffff', 0, 0, 0, { sz: 2, sy: 0.7, ...lit('#ffffff', 0.35) }));
  g.userData.wings = [-1, 1].map((k) => {
    // Dreieck, vorn breit und nach außen spitz
    const w = m(shape([[0, 0.16], [k * 0.72, -0.12], [0, -0.14]], 0.02), '#ffffff', 0, 0.03, 0, lit('#ffffff', 0.3));
    w.geometry.rotateX(Math.PI / 2);
    w.userData.side = k;
    g.add(w);
    return w;
  });
  g.scale.setScalar(s);
  return g;
}

/**
 * Viele Einzelteile zu wenigen großen verschmelzen (eins pro Material): Eine Figur aus 40 Teilen
 * braucht dann nur noch rund zehn Zeichenaufrufe. Unter-Gruppen gehen mit auf.
 */
export function bake(g: THREE.Object3D): THREE.Group {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert();
  const by = new Map<string, { mat: THREE.Material; shadow: boolean; geos: THREE.BufferGeometry[] }>();
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const mt = o.material as THREE.Material;
    const key = mt.uuid + o.castShadow;
    let e = by.get(key);
    if (!e) by.set(key, (e = { mat: mt, shadow: o.castShadow, geos: [] }));
    const src = o.geometry as THREE.BufferGeometry;
    const geo = src.index ? src.toNonIndexed() : src.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const mx = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    geo.applyMatrix4(mx);
    // Gespiegelte Teile: Dreiecke umdrehen, sonst sieht man sie von innen
    if (mx.determinant() < 0) {
      const p = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) [p[i + k], p[i + 3 + k]] = [p[i + 3 + k], p[i + k]];
    }
    e.geos.push(geo);
  });
  const out = new THREE.Group();
  for (const { mat, shadow, geos } of by.values()) {
    const mm = new THREE.Mesh(mergeGeometries(geos)!, mat);
    mm.castShadow = shadow;
    mm.receiveShadow = true;
    out.add(mm);
  }
  return out;
}

/** Fliege */
export function bow(c = PINK, s = 1) {
  const g = new THREE.Group();
  for (const k of [-1, 1]) g.add(m(cone(0.15 * s, 0.26 * s, 4), c, k * 0.15 * s, 0, 0, { rz: (k * Math.PI) / 2, sz: 0.55 }));
  g.add(m(ico(0.075 * s, 0), SUN, 0, 0, 0.03));
  return g;
}
