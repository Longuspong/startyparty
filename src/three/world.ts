import * as THREE from 'three';
import { BOARD } from '../core/board';
import { makeRng } from '../core/rng';

/** Brett-Koordinaten (0–1000) in Weltkoordinaten (etwa −10…10) */
export const S = 1 / 50;
export const wx = (x: number) => (x - 500) * S;
export const wz = (y: number) => (y - 500) * S;
export const PLATEAU = 0.4;

const matCache = new Map<string, THREE.Material>();
export function mat(color: string, opts: THREE.MeshLambertMaterialParameters = {}) {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
    matCache.set(key, m);
  }
  return m;
}

export function mesh(geo: THREE.BufferGeometry, color: string, shadow = true, opts?: THREE.MeshLambertMaterialParameters) {
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---------- Wege ----------

/** Wege, See und Hügel des aktuellen Bretts (werden beim Brettwechsel neu berechnet) */
let geoFor = '';
let EDGES: [number, number, number, number][] = [];
let POND = { x: 0, z: 0, rx: 1, rz: 1 };
function geo() {
  if (geoFor === BOARD.id) return;
  geoFor = BOARD.id;
  EDGES = [];
  for (const s of BOARD.spaces) for (const n of s.next) EDGES.push([wx(s.x), wz(s.y), wx(BOARD.spaces[n].x), wz(BOARD.spaces[n].y)]);
  POND = { x: wx(BOARD.pond.x), z: wz(BOARD.pond.y), rx: BOARD.pond.rx * S, rz: BOARD.pond.ry * S };
}

export function distToPath(x: number, z: number) {
  geo();
  let best = Infinity;
  for (const [ax, az, bx, bz] of EDGES) {
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

// ---------- Gelände ----------

export function heightAt(x: number, z: number): number {
  const d = Math.hypot(x / 9.6, z / 9.4) + Math.sin(x * 0.9) * 0.025 + Math.cos(z * 1.1) * 0.025;
  let h: number;
  if (d > 1.06) h = -0.6;
  else if (d > 0.93) h = PLATEAU - ((d - 0.93) / 0.13) * (PLATEAU + 0.6);
  else h = PLATEAU + Math.sin(x * 1.7 + z) * 0.05;
  const pd = distToPath(x, z);
  geo();
  if (d < 0.95) {
    for (const [hx, hz, r, hh] of BOARD.hills) {
      const k = 1 - Math.hypot(x - hx, z - hz) / r;
      if (k > 0) h += hh * k * k * Math.min(1, Math.max(0, (pd - 0.9) / 1.2));
    }
  }
  const pk = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  if (pk < 1.25) h = Math.min(h, PLATEAU - 0.25 * (1 - Math.max(0, pk - 1) * 4));
  if (pd < 0.7 && d < 0.95) h = PLATEAU;
  return h;
}

export function buildTerrain(): THREE.Mesh {
  const size = 24;
  const seg = 48;
  const rng = makeRng(4);
  const base = new THREE.PlaneGeometry(size, size, seg, seg);
  base.rotateX(-Math.PI / 2);
  const pos = base.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (rng.next() - 0.5) * 0.18;
    const z = pos.getZ(i) + (rng.next() - 0.5) * 0.18;
    pos.setXYZ(i, x, heightAt(x, z), z);
  }
  const geo = base.toNonIndexed();
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const col = (l: string[]) => l.map((c) => new THREE.Color(c));
  const grass = col(['#7cc464', '#72bb5a', '#86cc6b', '#6cb355', '#8fd172']);
  const hill = col(['#5fa84f', '#69b257', '#57994a']);
  const sand = col(['#f2dc9b', '#e9d08a', '#f6e4ad']);
  const wet = new THREE.Color('#c9b46f');
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const c = y < -0.05 ? wet : y < PLATEAU - 0.08 ? rng.pick(sand) : y > PLATEAU + 0.3 ? rng.pick(hill) : rng.pick(grass);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.receiveShadow = true;
  return m;
}

export class Water {
  mesh: THREE.Mesh;
  private base: Float32Array;
  constructor(size = 90, seg = 40, color = '#3d9fcf', y = 0) {
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    this.base = (g.attributes.position.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, flatShading: true, transparent: true, opacity: 0.92 }));
    this.mesh.position.y = y;
    this.mesh.receiveShadow = true;
  }
  update(t: number) {
    const a = this.mesh.geometry.attributes.position;
    const arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i++) {
      const x = this.base[i * 3];
      const z = this.base[i * 3 + 2];
      arr[i * 3 + 1] = Math.sin(x * 0.7 + t * 1.1) * 0.08 + Math.cos(z * 0.9 + t * 0.8) * 0.08;
    }
    a.needsUpdate = true;
  }
}

export function buildPond() {
  geo();
  const g = new THREE.CircleGeometry(1, 9);
  g.rotateX(-Math.PI / 2);
  const m = mesh(g, '#58bde6', false, { transparent: true, opacity: 0.9 });
  m.scale.set(POND.rx, 1, POND.rz);
  m.position.set(POND.x, PLATEAU - 0.08, POND.z);
  return m;
}

// ---------- Deko ----------

function pine(s: number) {
  const g = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 5), '#7a4a2a');
  trunk.position.y = 0.2;
  g.add(trunk);
  [
    [0.55, 0.8, 0.65, '#2f8f4e'],
    [0.42, 0.65, 1.05, '#3aa35b'],
    [0.28, 0.5, 1.4, '#45b066'],
  ].forEach(([r, h, y, c]) => {
    const cone = mesh(new THREE.ConeGeometry(r as number, h as number, 6), c as string);
    cone.position.y = y as number;
    g.add(cone);
  });
  g.scale.setScalar(s);
  return g;
}

function tree(s: number) {
  const g = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.55, 5), '#7a4a2a');
  trunk.position.y = 0.27;
  const crown = mesh(new THREE.IcosahedronGeometry(0.42, 0), '#58b04a');
  crown.position.y = 0.95;
  crown.scale.set(1, 1.1, 1);
  g.add(trunk, crown);
  g.scale.setScalar(s);
  return g;
}

function rock(s: number, rng: ReturnType<typeof makeRng>) {
  const r = mesh(new THREE.DodecahedronGeometry(0.32, 0), '#a7a9b4');
  r.scale.set(1.2, 0.7, 1);
  r.rotation.y = rng.next() * 6;
  r.position.y = 0.12;
  const g = new THREE.Group();
  g.add(r);
  g.scale.setScalar(s);
  return g;
}

function bush(s: number) {
  const g = new THREE.Group();
  const b = mesh(new THREE.IcosahedronGeometry(0.3, 0), '#4fa844');
  b.position.y = 0.2;
  b.scale.set(1.3, 0.8, 1.1);
  const f1 = mesh(new THREE.OctahedronGeometry(0.07), '#ff6b8b', false);
  f1.position.set(0.15, 0.42, 0.1);
  const f2 = mesh(new THREE.OctahedronGeometry(0.07), '#ffd166', false);
  f2.position.set(-0.12, 0.4, -0.05);
  g.add(b, f1, f2);
  g.scale.setScalar(s);
  return g;
}

/** Palme für den Palmenhain */
function buildPalm(s: number, lean = 0): THREE.Group {
  const g = new THREE.Group();
  const seg = 5;
  let x = 0;
  for (let i = 0; i < seg; i++) {
    const part = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 5), i % 2 ? '#9a6a3a' : '#8a5a2b');
    x = Math.sin(lean) * i * 0.3 * 0.4;
    part.position.set(x, 0.15 + i * 0.28, 0);
    part.rotation.z = -lean * 0.4;
    g.add(part);
  }
  const top = 0.15 + seg * 0.28;
  for (let k = 0; k < 6; k++) {
    const leaf = mesh(new THREE.BoxGeometry(0.7, 0.03, 0.18), k % 2 ? '#3aa35b' : '#2f8f4e');
    leaf.geometry.translate(0.35, 0, 0);
    leaf.position.set(x, top, 0);
    leaf.rotation.set(0, (k / 6) * Math.PI * 2, -0.45);
    g.add(leaf);
  }
  const nut = mesh(new THREE.IcosahedronGeometry(0.07, 0), '#6b4320');
  nut.position.set(x + 0.06, top - 0.08, 0.05);
  g.add(nut);
  g.scale.setScalar(s);
  return g;
}

export function buildDecor() {
  geo();
  const rng = makeRng(99);
  const g = new THREE.Group();
  const placed: [number, number][] = [];
  for (let tries = 0; tries < 2500 && placed.length < 60; tries++) {
    const x = (rng.next() - 0.5) * 19;
    const z = (rng.next() - 0.5) * 19;
    if (Math.hypot(x / 9.6, z / 9.4) > 0.9) continue;
    if (distToPath(x, z) < 1.5) continue;
    if (Math.hypot((x - POND.x) / (POND.rx + 0.6), (z - POND.z) / (POND.rz + 0.6)) < 1) continue;
    if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.95)) continue;
    // Platz für die Wahrzeichen (Hummelnest, Marktstand, Steg)
    if (Object.values(BOARD.marks).some(([mx, mz]) => Math.hypot(mx - x, mz - z) < 1.6)) continue;
    placed.push([x, z]);
    const s = 0.7 + rng.next() * 0.45;
    // Palmenhain im Westen (Außenweg), sonst gemischter Wald mit ein paar Palmen
    const grove = x < -3.2 && z < 1.5;
    const k = grove ? rng.pick(['palm', 'palm', 'palm', 'bush']) : rng.pick(['pine', 'pine', 'tree', 'tree', 'palm', 'rock', 'bush']);
    const o = k === 'palm' ? buildPalm(s, (rng.next() - 0.5) * 0.8) : k === 'pine' ? pine(s) : k === 'tree' ? tree(s) : k === 'rock' ? rock(s, rng) : bush(s);
    o.position.set(x, heightAt(x, z) - 0.05, z);
    o.rotation.y = rng.next() * Math.PI * 2;
    g.add(o);
  }
  // Wolken über dem Meer, außerhalb der Insel
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const puff = mesh(new THREE.IcosahedronGeometry(0.5 + rng.next() * 0.35, 0), '#ffffff', false);
      puff.position.set(k * 0.7 - 0.7, rng.next() * 0.25, rng.next() * 0.3);
      c.add(puff);
    }
    const a = rng.next() * Math.PI * 2;
    const r = 14 + rng.next() * 8;
    c.position.set(Math.cos(a) * r, 2.5 + rng.next() * 1.5, Math.sin(a) * r);
    c.userData.cloud = 0.2 + rng.next() * 0.3;
    g.add(c);
  }
  return g;
}

// ---------- Text als Textur ----------

export function textSprite(text: string, opts: { size?: number; color?: string; bg?: string; scale?: number } = {}) {
  const size = opts.size ?? 64;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = `${size}px "Lilita One", sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + size;
  c.width = w;
  c.height = Math.ceil(size * 1.5);
  ctx.font = `${size}px "Lilita One", sans-serif`;
  if (opts.bg) {
    ctx.fillStyle = '#1d1b26';
    roundRect(ctx, 0, 0, c.width, c.height, size * 0.4);
    ctx.fill();
    ctx.fillStyle = opts.bg;
    roundRect(ctx, 5, 5, c.width - 10, c.height - 10, size * 0.32);
    ctx.fill();
  }
  ctx.fillStyle = opts.color ?? '#1d1b26';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2 + size * 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  const sc = opts.scale ?? 0.7;
  sp.scale.set((c.width / c.height) * sc, sc, 1);
  sp.renderOrder = 10;
  return sp;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
