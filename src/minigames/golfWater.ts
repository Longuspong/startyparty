import * as THREE from 'three';
import { mesh } from '../three/world';

type Rect = [number, number, number, number];
/** So tief liegt der Wasserspiegel unter dem Rasen */
export const WATER_Y = -0.18;
/** Kleine Pfützen sind flacher, sonst verschwinden sie hinter ihrem Ufer */
const levelOf = (r: Rect) => (Math.min(r[2] - r[0], r[3] - r[1]) < 0.5 ? -0.08 : WATER_Y);
const BED = -0.5;
const inside = (rs: Rect[], x: number, z: number) => rs.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
const cuts = (v: number[]) => [...new Set(v)].sort((a, b) => a - b);

/** Fläche ohne die Wasserbecken, in Rechtecke zerlegt (alle Kanten liegen gerade) */
export function around(water: Rect[], xs: number[], zs: number[], keep: (x: number, z: number) => boolean): Rect[] {
  const X = cuts([...xs, ...water.flatMap((r) => [r[0], r[2]])]);
  const Z = cuts([...zs, ...water.flatMap((r) => [r[1], r[3]])]);
  const out: Rect[] = [];
  for (let j = 0; j < Z.length - 1; j++) {
    let run: Rect | null = null;
    for (let i = 0; i < X.length - 1; i++) {
      const [mx, mz] = [(X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2];
      if (!keep(mx, mz) || inside(water, mx, mz)) run = null;
      else if (run) run[2] = X[i + 1];
      else out.push((run = [X[i], Z[j], X[i + 1], Z[j + 1]]));
    }
  }
  return out;
}

/** Quader mit der Oberkante bei `top` */
export function slab([x0, z0, x1, z1]: Rect, top: number, bottom: number, color: string) {
  const m = mesh(new THREE.BoxGeometry(x1 - x0, top - bottom, z1 - z0), color, false);
  m.position.set((x0 + x1) / 2, (top + bottom) / 2, (z0 + z1) / 2);
  m.receiveShadow = true;
  return m;
}

/** Uferstücke: Beckenränder, hinter denen kein Wasser mehr kommt */
export function banks(water: Rect[]): Rect[] {
  const X = cuts(water.flatMap((r) => [r[0], r[2]]));
  const Z = cuts(water.flatMap((r) => [r[1], r[3]]));
  const out: Rect[] = [];
  const e = 0.01;
  for (const [x0, z0, x1, z1] of water) {
    for (const x of [x0, x1])
      for (let j = 0; j < Z.length - 1; j++) {
        const m = (Z[j] + Z[j + 1]) / 2;
        if (m > z0 && m < z1 && !inside(water, x === x0 ? x - e : x + e, m)) out.push([x, Z[j], x, Z[j + 1]]);
      }
    for (const z of [z0, z1])
      for (let i = 0; i < X.length - 1; i++) {
        const m = (X[i] + X[i + 1]) / 2;
        if (m > x0 && m < x1 && !inside(water, m, z === z0 ? z - e : z + e)) out.push([X[i], z, X[i + 1], z]);
      }
  }
  return out;
}

const VERT = `
attribute float shore;
uniform float t;
varying vec2 p;
varying float d;
void main() {
  p = position.xz;
  d = shore;
  vec3 q = position;
  q.y += (sin(p.x * 4.0 + t * 1.6) + sin(p.y * 5.0 - t * 1.3)) * 0.018;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0);
}`;
const FRAG = `
uniform float t;
uniform vec3 drop;
varying vec2 p;
varying float d;
void main() {
  // Zwei ineinander verschobene Wellenzüge
  float a = sin(p.x * 4.5 + t * 1.2 + sin(p.y * 4.0 - t * 0.9) * 1.3);
  float b = sin(p.y * 6.0 - t * 1.0 + sin(p.x * 3.5 + t * 0.7) * 1.5);
  float w = a + b;
  vec3 col = mix(vec3(0.20, 0.68, 0.84), vec3(0.06, 0.36, 0.70), smoothstep(0.0, 0.5, d));
  col += w * 0.035;
  // helle Kämme, die mitwandern
  col = mix(col, vec3(0.72, 0.93, 1.0), smoothstep(0.16, 0.02, abs(w - 0.55)) * 0.6);
  // Ringe, wo ein Ball hineingefallen ist
  float r = distance(p, drop.xy);
  float ring = smoothstep(0.07, 0.0, abs(r - drop.z * 0.9)) + smoothstep(0.05, 0.0, abs(r - drop.z * 0.9 + 0.22));
  col = mix(col, vec3(1.0), clamp(ring, 0.0, 1.0) * clamp(1.0 - drop.z / 1.6, 0.0, 1.0) * step(0.0, drop.z));
  // Schaum am Ufer
  float foam = 0.05 + 0.025 * sin(t * 1.8 + (p.x + p.y) * 7.0);
  col = mix(col, vec3(0.94, 0.99, 1.0), smoothstep(foam + 0.02, foam - 0.02, d) * 0.9);
  gl_FragColor = vec4(col, 1.0);
}`;

/** Alle Wasserbecken einer Bahn: Ufer und bewegtes Wasser. Koordinaten wie auf der Bahn. */
export function golfWater(water: Rect[]) {
  const g = new THREE.Group();
  const edge = banks(water);
  const T = 0.05;
  for (const [x0, z0, x1, z1] of edge) {
    // Erdkante, knapp unter dem Rasen
    g.add(slab([x0 - T / 2, z0 - T / 2, x1 + T / 2, z1 + T / 2], -0.03, BED, '#a5713f'));
  }
  const pos: number[] = [];
  const shore: number[] = [];
  const idx: number[] = [];
  for (const [x0, z0, x1, z1] of water) {
    const nx = Math.ceil((x1 - x0) / 0.09);
    const nz = Math.ceil((z1 - z0) / 0.09);
    const at = pos.length / 3;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = x0 + ((x1 - x0) * i) / nx;
        const z = z0 + ((z1 - z0) * j) / nz;
        pos.push(x, levelOf([x0, z0, x1, z1]), z);
        shore.push(Math.min(...edge.map((e) => Math.hypot(x - Math.max(e[0], Math.min(e[2], x)), z - Math.max(e[1], Math.min(e[3], z))))) - T / 2);
        if (i < nx && j < nz) {
          const k = at + j * (nx + 1) + i;
          idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
        }
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  geo.setIndex(idx);
  const u = { t: { value: 0 }, drop: { value: new THREE.Vector3(0, 0, -1) } };
  g.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG })));
  // In ganz kleinen Pfützen würde die Ente das Wasser verdecken
  const ducks = water.filter((r) => Math.min(r[2] - r[0], r[3] - r[1]) >= 0.5).map(([x0, z0, x1, z1]) => {
    const duck = new THREE.Group();
    const body = mesh(new THREE.SphereGeometry(0.16, 8, 6), '#ffd166');
    body.scale.set(1.3, 0.8, 1);
    const head = mesh(new THREE.SphereGeometry(0.09, 8, 6), '#ffd166');
    head.position.set(0.15, 0.13, 0);
    const beak = mesh(new THREE.ConeGeometry(0.035, 0.08, 5), '#ff9f1c', false);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.25, 0.12, 0);
    duck.add(body, head, beak);
    duck.position.set((x0 + x1) / 2, WATER_Y + 0.08, (z0 + z1) / 2);
    g.add(duck);
    return duck;
  });
  return {
    g,
    /** Ball fällt bei x/z hinein */
    splash: (x: number, z: number) => u.drop.value.set(x, z, 0),
    update(dt: number, t: number) {
      u.t.value = t;
      if (u.drop.value.z >= 0) u.drop.value.z = u.drop.value.z > 1.6 ? -1 : u.drop.value.z + dt;
      ducks.forEach((d, i) => {
        d.position.y = WATER_Y + 0.08 + Math.sin(t * 1.7 + i * 2) * 0.025;
        d.rotation.set(Math.sin(t * 1.4 + i) * 0.08, Math.sin(t * 0.5 + i * 2) * 0.5, Math.sin(t * 1.9 + i) * 0.06);
      });
    },
  };
}
