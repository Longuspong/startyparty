import * as THREE from 'three';
import { BOARD } from '../core/board';
import { makeRng } from '../core/rng';
import type { AreaTheme } from '../core/types';

/** Brett-Koordinaten (0–1000) in Weltkoordinaten (etwa −10…10) */
export const S = 1 / 50;
export const wx = (x: number) => (x - 500) * S;
export const wz = (y: number) => (y - 500) * S;
export const PLATEAU = 0.4;

// ---------- Stimmung je Brett ----------

export interface BoardLook {
  sky: string;
  /** Licht vom Himmel und vom Boden zurück */
  hemi: [string, string, number];
  sun: [string, number];
  water: string;
  /** Flachwasser am Ufer und Meeresgrund weit draußen */
  shallow: string;
  deep: string;
}
const LOOKS: Record<string, BoardLook> = {
  // Konfetti-Inseln: heller Urlaubstag über türkisem Wasser
  konfetti: { sky: '#a8e2fb', hemi: ['#e6f6ff', '#8fb57a', 1.75], sun: ['#fff3dc', 2.4], water: '#38b3da', shallow: '#8ff0df', deep: '#1f87bd' },
  // Small Lake Island: goldener Nachmittag
  insel: { sky: '#ffe3b8', hemi: ['#fff4e2', '#86ab66', 1.7], sun: ['#ffe6b8', 2.6], water: '#2fa9cf', shallow: '#b4f3d8', deep: '#1f7fb4' },
  // Riesentorte: schwimmt in Himbeerlimonade
  torte: { sky: '#ffe1ec', hemi: ['#fff3f8', '#c9a7c4', 1.8], sun: ['#fff1e0', 2.2], water: '#f490b4', shallow: '#ffd9e4', deep: '#dd5f92' },
};
export const boardLook = () => LOOKS[BOARD.id] ?? LOOKS.konfetti;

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
function geo() {
  if (geoFor === BOARD.id) return;
  geoFor = BOARD.id;
  EDGES = [];
  for (const s of BOARD.spaces)
    s.next.forEach((_, k) => {
      const pts = edgePoints(s.id, k);
      for (let i = 1; i < pts.length; i++) EDGES.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
    });
}

/** Weg von Feld id zum k-ten Nachfolger als Weltpunkte [x, z], inklusive Start, Zwischenpunkten und Ziel */
export function edgePoints(id: number, k: number): [number, number][] {
  const s = BOARD.spaces[id];
  const t = BOARD.spaces[s.next[k]];
  return [[wx(s.x), wz(s.y)], ...(s.via?.[k] ?? []).map(([x, y]) => [wx(x), wz(y)] as [number, number]), [wx(t.x), wz(t.y)]];
}

/** Wie tief im See liegt (x, z)? < 1 ist Wasser (kleinster Ellipsen-Abstand über alle Teiche) */
export function pondK(x: number, z: number) {
  let k = Infinity;
  for (const p of BOARD.ponds ?? []) k = Math.min(k, Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz));
  return k;
}

/** Wie weit innen im Sandstrand liegt (x, z)? < 1 ist Strand */
export function sandK(x: number, z: number) {
  let k = Infinity;
  for (const [sx, sz, r] of BOARD.sands ?? []) k = Math.min(k, Math.hypot(x - sx, z - sz) / r);
  return k + Math.sin(x * 2.3 + z) * 0.06;
}

/** Wie weit innen liegt (x, z) im Land? d < 0.93 ist festes Land, > 1.06 Meer. area = nächstgelegene Insel. */
export function landAt(x: number, z: number): { d: number; area: number } {
  let d = Infinity;
  let area = 0;
  for (const l of BOARD.lands) {
    const k = Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz);
    if (k < d) {
      d = k;
      area = l.area;
    }
  }
  return { d: d + Math.sin(x * 0.9) * 0.025 + Math.cos(z * 1.1) * 0.025, area };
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
  const { d } = landAt(x, z);
  let h: number;
  if (d > 1.06) h = -0.6;
  else if (d > 0.93) h = PLATEAU - ((d - 0.93) / 0.13) * (PLATEAU + 0.6);
  else h = PLATEAU + Math.sin(x * 1.7 + z) * 0.05;
  const pd = distToPath(x, z);
  geo();
  if (d < 0.95) {
    for (const [hx, hz, r, hh] of BOARD.hills) {
      // Oben flach, damit Wahrzeichen nicht auf einer Spitze balancieren
      const k = Math.min(1, 1.4 * (1 - Math.hypot(x - hx, z - hz) / r));
      if (k > 0) h += hh * k * k * Math.min(1, Math.max(0, (pd - 0.9) / 1.2));
    }
  }
  const pk = pondK(x, z) + Math.sin(x * 1.9 + z * 1.3) * 0.04;
  if (pk < 1.25) h = Math.min(h, PLATEAU - 0.4 * Math.min(1, (1.25 - pk) * 4));
  // Wege sind eben, außer wo sie als Brücke übers Wasser führen
  if (pd < 0.7 && d < 0.95 && pk > 1.2) h = PLATEAU;
  return h;
}

export function buildTerrain(): THREE.Mesh {
  const ext = BOARD.extent ?? 10;
  const size = ext * 2.4;
  const seg = Math.round(ext * 4.8 * (BOARD.lands.length > 1 ? 1.25 : 1));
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
  const look = boardLook();
  const wet = new THREE.Color('#dcc07a');
  const foam = new THREE.Color('#ffffff');
  const shallow = new THREE.Color(look.shallow);
  const deep = new THREE.Color(look.deep);
  const lakeBed = new THREE.Color('#5aa9a0');
  const SAND: Patch = { a: '#f8e6b4', b: '#fbf0cf', at: 0.62 };
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const { d, area } = landAt(cx, cz);
    const G = GROUND[BOARD.areas[area]?.theme ?? 'classic'];
    const beach = BOARD.sands && sandK(cx, cz) < 1;
    const lake = BOARD.ponds && y < PLATEAU - 0.05 && pondK(cx, cz) < 1.3;
    if (y < -0.42) {
      // Unter Wasser: am Ufer hell, nach draußen tief; am Rand des Geländes genau die Farbe des Meeresbodens
      const edge = Math.max(0, (Math.max(Math.abs(cx), Math.abs(cz)) / (size / 2) - 0.8) / 0.2);
      c.copy(shallow).lerp(deep, Math.min(1, Math.max(edge, (d - 1.04) / 0.42)));
    } else if (y < -0.12) c.copy(foam);
    else if (y < 0.06) c.copy(wet);
    else if (lake && y < PLATEAU - 0.2) c.copy(lakeBed);
    else patchColor(c, lake || y < PLATEAU - 0.08 ? G.sand : beach && y < PLATEAU + 0.2 ? SAND : y > PLATEAU + 0.3 ? G.hill : G.grass, cx, cz);
    // Nur ein Hauch Unterschied von Dreieck zu Dreieck: Der Boden bleibt ruhig, die Felder stechen heraus
    if (y >= 0.06) c.multiplyScalar(0.975 + rng.next() * 0.05);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.receiveShadow = true;
  return m;
}

/** Großer Meeresboden unter allem */
export function buildSeaFloor() {
  const g = new THREE.PlaneGeometry(120, 120);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: boardLook().deep }));
  m.position.y = -0.64;
  return m;
}

/** Zwei Farben in großen, weichen Flecken: b kommt dort, wo das Muster über `at` liegt (0–1) */
interface Patch {
  a: string;
  b: string;
  at: number;
}
/** Bodenfarben je Inseltyp */
const GROUND: Record<AreaTheme, { grass: Patch; hill: Patch; sand: Patch }> = {
  classic: { grass: { a: '#8bd06c', b: '#79c25c', at: 0.55 }, hill: { a: '#64ae52', b: '#58a148', at: 0.5 }, sand: { a: '#f5e2a4', b: '#eed793', at: 0.6 } },
  // Startbucht: heller Sand mit ein paar Grasinseln
  beach: { grass: { a: '#f8e5ae', b: '#b8df80', at: 0.68 }, hill: { a: '#b9dd7f', b: '#a9d36f', at: 0.5 }, sand: { a: '#fbeec4', b: '#f3dd9c', at: 0.6 } },
  // Palmenhain: sattes, dunkles Grün
  jungle: { grass: { a: '#4fb052', b: '#419f48', at: 0.52 }, hill: { a: '#38883f', b: '#2f7d39', at: 0.5 }, sand: { a: '#ead592', b: '#dcc47c', at: 0.6 } },
  // Konfetti-Markt: Frühlingswiese mit rosa Blütenteppichen
  market: { grass: { a: '#c6e8a2', b: '#f8cfde', at: 0.6 }, hill: { a: '#b2db8f', b: '#f0bdd0', at: 0.6 }, sand: { a: '#f6e4ad', b: '#f2dc9b', at: 0.6 } },
  // Hummelhügel: goldene Blumenwiese
  bee: { grass: { a: '#f0d465', b: '#c4d162', at: 0.62 }, hill: { a: '#dfb945', b: '#cfa63a', at: 0.5 }, sand: { a: '#f2dc9b', b: '#e9d08a', at: 0.6 } },
  // Riesentorte: Festwiese mit Zuckerguss-Flecken
  cake: { grass: { a: '#b5e59a', b: '#fcdfe9', at: 0.66 }, hill: { a: '#a3d189', b: '#93c878', at: 0.5 }, sand: { a: '#fbf0cf', b: '#f6e4ad', at: 0.6 } },
};
/** Muster aus ein paar Wellen, 0–1, ohne harte Sprünge */
const blotch = (x: number, z: number) => 0.5 + (Math.sin(x * 0.62 + 1.3) * Math.cos(z * 0.7 - 0.4) + 0.6 * Math.sin(x * 1.15 + z * 0.95) + 0.35 * Math.cos(z * 1.7 - x * 0.8)) / 3.4;
const patchCache = new Map<string, THREE.Color>();
const asColor = (h: string) => patchCache.get(h) ?? (patchCache.set(h, new THREE.Color(h)), patchCache.get(h)!);
function patchColor(out: THREE.Color, p: Patch, x: number, z: number) {
  out.copy(asColor(blotch(x, z) > p.at ? p.b : p.a));
}

export class Water {
  mesh: THREE.Mesh;
  private base: Float32Array;
  constructor(size = 90, seg = 40, color = '#3d9fcf', y = 0, opacity = 0.92) {
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    this.base = (g.attributes.position.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, flatShading: true, transparent: true, opacity }));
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

/** Wasserfläche des Sees: je Teich eine Ellipse, etwas größer als die Mulde (das Ufer verdeckt den Rand) */
export function buildPond(): THREE.Object3D {
  const g = new THREE.Group();
  for (const p of BOARD.ponds ?? []) {
    const c = new THREE.CircleGeometry(1, 18);
    c.rotateX(-Math.PI / 2);
    const m = mesh(c, '#4cbfe0', false);
    m.scale.set(p.rx * 1.25, 1, p.rz * 1.25);
    m.position.set(p.x, PLATEAU - 0.12, p.z);
    g.add(m);
  }
  return g;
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

/** Sonnenschirm (Startbucht) */
export function umbrella(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5), '#f4f1ea');
  pole.position.y = 0.55;
  const col = rng.pick(['#ef476f', '#3a86ff', '#ffd166', '#2bb673']);
  const top = mesh(new THREE.ConeGeometry(0.6, 0.3, 8), col);
  top.position.y = 1.15;
  const stripe = mesh(new THREE.ConeGeometry(0.62, 0.12, 8), '#ffffff');
  stripe.position.y = 1.03;
  const towel = mesh(new THREE.BoxGeometry(0.4, 0.02, 0.75), rng.pick(['#3a86ff', '#ff9f1c', '#9b5de5']), false);
  towel.position.set(0.45, 0.02, 0.1);
  g.add(pole, top, stripe, towel);
  g.scale.setScalar(s);
  return g;
}

/** Muschel bzw. Seestern am Strand */
function starfish(s: number) {
  const g = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const arm = mesh(new THREE.BoxGeometry(0.06, 0.04, 0.22), '#ff7b54', false);
    arm.geometry.translate(0, 0, 0.11);
    arm.rotation.y = (k / 5) * Math.PI * 2;
    arm.position.y = 0.03;
    g.add(arm);
  }
  g.scale.setScalar(s * 1.6);
  return g;
}

/** Großblättrige Dschungelpflanze */
function fern(s: number) {
  const g = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const leaf = mesh(new THREE.BoxGeometry(0.55, 0.03, 0.22), k % 2 ? '#2f8f4e' : '#3aa35b');
    leaf.geometry.translate(0.27, 0, 0);
    leaf.rotation.set(0, (k / 6) * Math.PI * 2, -0.6);
    leaf.position.y = 0.12;
    g.add(leaf);
  }
  g.scale.setScalar(s);
  return g;
}

/** Bunter Wimpel-Mast mit Fähnchen (Konfetti-Markt) */
function bunting(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 5), '#7a4a2a');
  pole.position.y = 0.8;
  g.add(pole);
  const cols = ['#ef476f', '#ffd166', '#3a86ff', '#2bb673', '#9b5de5'];
  for (let k = 0; k < 5; k++) {
    const f = mesh(new THREE.ConeGeometry(0.1, 0.22, 3), cols[(k + rng.int(0, 4)) % 5], false);
    f.rotation.z = Math.PI;
    f.position.set(0.12 + k * 0.17, 1.5 - k * 0.12, 0);
    g.add(f);
  }
  g.scale.setScalar(s);
  return g;
}

/** Kleiner Stapel bunter Geschenke / Kisten */
function crates(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  const cols = ['#ef476f', '#ffd166', '#3a86ff', '#2bb673', '#9b5de5'];
  for (let k = 0; k < 3; k++) {
    const sz = 0.26 - k * 0.05;
    const b = mesh(new THREE.BoxGeometry(sz, sz, sz), rng.pick(cols));
    b.position.set((k - 1) * 0.12, sz / 2 + (k === 2 ? 0.2 : 0), k === 2 ? 0 : (k - 0.5) * 0.15);
    b.rotation.y = k;
    g.add(b);
  }
  g.scale.setScalar(s * 1.3);
  return g;
}

/** Blumenbeet (Hummelhügel) */
function flowers(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const stem = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 4), '#3d9035', false);
    const x = (rng.next() - 0.5) * 0.5;
    const z = (rng.next() - 0.5) * 0.5;
    stem.position.set(x, 0.15, z);
    const head = mesh(new THREE.OctahedronGeometry(0.08), rng.pick(['#ffffff', '#ff6b8b', '#ffd166', '#c9a2ff']), false);
    head.position.set(x, 0.32, z);
    g.add(stem, head);
  }
  g.scale.setScalar(s * 1.2);
  return g;
}

/** Sonnenblume */
function sunflower(s: number) {
  const g = new THREE.Group();
  const stem = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.9, 5), '#3d9035');
  stem.position.y = 0.45;
  const head = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10), '#ffc23d', false);
  head.rotation.x = Math.PI / 2 - 0.3;
  head.position.set(0, 0.95, 0.04);
  const mid = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 8), '#6b4320', false);
  mid.rotation.x = Math.PI / 2 - 0.3;
  mid.position.set(0, 0.96, 0.07);
  const leaf = mesh(new THREE.BoxGeometry(0.25, 0.02, 0.1), '#3d9035', false);
  leaf.position.set(0.1, 0.45, 0);
  leaf.rotation.z = 0.4;
  g.add(stem, head, mid, leaf);
  g.scale.setScalar(s);
  return g;
}

/** Riesen-Lutscher (Riesentorte) */
function lollipop(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  const stick = mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5), '#ffffff');
  stick.position.y = 0.55;
  const cols = rng.pick([
    ['#ff5d8f', '#ffd1e0'],
    ['#3a86ff', '#cfe0ff'],
    ['#ffb703', '#fff1b8'],
    ['#2bb673', '#c9f2dc'],
  ]);
  const disc = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 12), cols[0]);
  disc.rotation.x = Math.PI / 2;
  disc.position.y = 1.2;
  const ring = mesh(new THREE.TorusGeometry(0.2, 0.05, 4, 12), cols[1], false);
  ring.position.set(0, 1.2, 0.07);
  g.add(stick, disc, ring);
  g.scale.setScalar(s);
  return g;
}

/** Kleiner Cupcake mit Sahnehaube und Kirsche (Riesentorte) */
function cupcake(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  const cup = mesh(new THREE.CylinderGeometry(0.26, 0.19, 0.28, 8), rng.pick(['#9b5de5', '#3a86ff', '#ff9f1c', '#2bb673']));
  cup.position.y = 0.14;
  const cream = mesh(new THREE.ConeGeometry(0.3, 0.34, 8), rng.pick(['#fff5f8', '#ffd1e0', '#fff1b8']));
  cream.position.y = 0.44;
  const cherry = mesh(new THREE.IcosahedronGeometry(0.08, 0), '#d81e5b', false);
  cherry.position.y = 0.64;
  g.add(cup, cream, cherry);
  g.scale.setScalar(s * 1.15);
  return g;
}

/** Deko-Mischung je Inseltyp */
const DECOR: Record<AreaTheme, string[]> = {
  classic: ['tree', 'bush', 'fern', 'flowers', 'palm', 'bush', 'fern'],
  beach: ['palm', 'palm', 'starfish', 'rock', 'bush', 'starfish', 'umbrella'],
  jungle: ['palm', 'palm', 'palm', 'fern', 'fern', 'tree', 'bush'],
  market: ['bunting', 'crates', 'tree', 'bush', 'crates'],
  bee: ['flowers', 'flowers', 'sunflower', 'sunflower', 'bush', 'tree'],
  cake: ['lollipop', 'cupcake', 'flowers', 'bunting', 'lollipop', 'tree', 'crates', 'bush'],
};

/** Platz auf dem Weg und auf den Feldern, der frei bleiben muss (halbe Breite samt etwas Luft) */
const WAY = 0.55;
const FIELD = 0.8;

const inBox = (b: THREE.Box3, x: number, z: number, r: number) => x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r;

/** Steht o frei, ohne in einen Weg, ein Feld oder ein Wahrzeichen (keep) zu ragen? */
function fits(o: THREE.Object3D, keep: THREE.Box3[]) {
  const { x, z } = o.position;
  const b = new THREE.Box3().setFromObject(o, true);
  // Hohes braucht mehr Abstand, sonst verdeckt es schräg von oben die Feldkante
  const r = Math.max(b.max.x - x, x - b.min.x, b.max.z - z, z - b.min.z) + (b.max.y - b.min.y) * 0.15;
  if (distToPath(x, z) < WAY + r) return false;
  if (BOARD.spaces.some((s) => Math.hypot(wx(s.x) - x, wz(s.y) - z) < FIELD + r)) return false;
  return !keep.some((k) => b.min.x < k.max.x && b.max.x > k.min.x && b.min.z < k.max.z && b.max.z > k.min.z);
}

/** Bäume, Büsche und Kleinkram; keep = Plätze, die frei bleiben (Wahrzeichen, Anleger, Ladenbesitzer) */
export function buildDecor(keep: THREE.Box3[] = []) {
  geo();
  const rng = makeRng(99);
  const g = new THREE.Group();
  const placed: [number, number][] = [];
  const many = BOARD.lands.length > 1;
  const ext = BOARD.extent ?? 10;
  for (let tries = 0; tries < 14000 && placed.length < (many ? 200 : 60); tries++) {
    const x = (rng.next() - 0.5) * ext * 2.1;
    const z = (rng.next() - 0.5) * ext * 2.1;
    const land = landAt(x, z);
    if (land.d > (many ? 0.86 : 0.9)) continue;
    if (distToPath(x, z) < (many ? 1.1 : 1.5)) continue;
    if (pondK(x, z) < 1.45) continue;
    if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.85)) continue;
    // Platz für die Wahrzeichen und die Torte
    if (keep.some((b) => inBox(b, x, z, 0.4))) continue;
    if (BOARD.cake && Math.hypot(x - BOARD.cake.x, z - BOARD.cake.z) < BOARD.cake.r + 1.0) continue;
    placed.push([x, z]);
    const s = 0.7 + rng.next() * 0.45;
    const theme = BOARD.areas[land.area]?.theme ?? 'classic';
    // Small Lake Island: Palmenhain im Nordwesten, Blumenwiese am Hummelhang, Seesterne am Strand
    const grove = theme === 'classic' && x < -2.5 && z < -1;
    const meadow = theme === 'classic' && x > 2.5 && z < -1.5;
    const k =
      BOARD.sands && sandK(x, z) < 1
        ? rng.pick(['starfish', 'palm', 'palm', 'rock', 'bush'])
        : grove
          ? rng.pick(['palm', 'palm', 'palm', 'fern', 'fern', 'bush'])
          : meadow
            ? rng.pick(['flowers', 'flowers', 'sunflower', 'bush', 'tree'])
            : rng.pick(DECOR[theme]);
    let o: THREE.Object3D =
      k === 'palm'
        ? buildPalm(s, (rng.next() - 0.5) * 0.8)
        : k === 'pine'
          ? pine(s)
          : k === 'tree'
            ? tree(s)
            : k === 'rock'
              ? rock(s, rng)
              : k === 'umbrella'
                ? umbrella(s, rng)
                : k === 'starfish'
                  ? starfish(s)
                  : k === 'fern'
                    ? fern(s * 1.2)
                    : k === 'bunting'
                      ? bunting(s, rng)
                      : k === 'crates'
                        ? crates(s, rng)
                        : k === 'flowers'
                          ? flowers(s, rng)
                          : k === 'sunflower'
                            ? sunflower(s)
                            : k === 'lollipop'
                              ? lollipop(s, rng)
                              : k === 'cupcake'
                                ? cupcake(s, rng)
                                : bush(s);
    const place = () => {
      o.position.set(x, heightAt(x, z) - 0.05, z);
      o.rotation.y = rng.next() * Math.PI * 2;
      return fits(o, keep);
    };
    // Zu ausladend für diese Stelle? Dann etwas Kleines
    if (!place()) {
      o = theme === 'classic' || theme === 'bee' || theme === 'cake' ? flowers(0.75, rng) : fern(0.8);
      if (!place()) continue;
    }
    g.add(o);
  }
  if (BOARD.ponds || BOARD.lands.length > 1) lakeDecor(g, rng, keep);
  return g;
}

/** Seerosen und Schilf im See, große Felsen rund um die Küste */
function lakeDecor(g: THREE.Group, rng: ReturnType<typeof makeRng>, keep: THREE.Box3[]) {
  const ext = BOARD.extent ?? 10;
  const used: [number, number][] = [];
  const free = (x: number, z: number, r: number) => !used.some(([px, pz]) => Math.hypot(px - x, pz - z) < r);
  for (let tries = 0; tries < 1500 && used.length < 34; tries++) {
    const x = (rng.next() - 0.5) * ext * 2;
    const z = (rng.next() - 0.5) * ext * 2;
    const pk = pondK(x, z);
    if (pk > 1.15 || distToPath(x, z) < 0.9 || !free(x, z, 0.7)) continue;
    if (keep.some((b) => inBox(b, x, z, 0.35))) continue;
    used.push([x, z]);
    if (pk < 0.85) {
      const o = lily(0.8 + rng.next() * 0.5, rng);
      o.position.set(x, PLATEAU - 0.1, z);
      o.rotation.y = rng.next() * 6.3;
      g.add(o);
    } else {
      const o = reeds(0.8 + rng.next() * 0.4, rng);
      o.position.set(x, heightAt(x, z) - 0.05, z);
      g.add(o);
    }
  }
  // Küstenfelsen: rund um jede Insel dort, wo das Land ins Meer abfällt
  for (let area = 0; area < BOARD.areas.length; area++) {
    const ls = BOARD.lands.filter((l) => l.area === area);
    const cx = ls.reduce((a, l) => a + l.x, 0) / ls.length;
    const cz = ls.reduce((a, l) => a + l.z, 0) / ls.length;
    const n = Math.round(46 / Math.sqrt(BOARD.areas.length));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.next() * 0.08;
      let r = 0.5;
      while (r < ext && landAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r).d < 0.97) r += 0.1;
      if (BOARD.sands && sandK(cx + Math.cos(a) * r, cz + Math.sin(a) * r) < 1.2 && rng.next() < 0.75) continue;
      if (rng.next() < 0.25) continue;
      const rr = r + (rng.next() - 0.3) * 0.7;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      if (landAt(x, z).area !== area && landAt(x, z).d < 1.1) continue;
      if (distToPath(x, z) < 1.2) continue;
      const o = rock(1.3 + rng.next() * 1.1, rng);
      o.position.set(x, Math.max(-0.45, heightAt(x, z) - 0.25), z);
      o.rotation.y = rng.next() * 6.3;
      if (fits(o, keep)) g.add(o);
    }
  }
}

function lily(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  const n = 1 + Math.floor(rng.next() * 3);
  for (let i = 0; i < n; i++) {
    const pad = mesh(new THREE.CircleGeometry(0.22 * s, 7, 0.4, Math.PI * 2 - 0.5), i % 2 ? '#4fa844' : '#5cb84d', false, { side: THREE.DoubleSide });
    pad.rotation.x = -Math.PI / 2;
    pad.position.set((rng.next() - 0.5) * 0.6 * s, 0.01 * i, (rng.next() - 0.5) * 0.6 * s);
    g.add(pad);
  }
  if (rng.next() < 0.6) {
    const fl = mesh(new THREE.ConeGeometry(0.09 * s, 0.12 * s, 6), rng.pick(['#ff8fb3', '#ffffff', '#ffb3c8']), false);
    fl.position.y = 0.06;
    g.add(fl);
  }
  return g;
}

function reeds(s: number, rng: ReturnType<typeof makeRng>) {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const h = (0.5 + rng.next() * 0.35) * s;
    const st = mesh(new THREE.CylinderGeometry(0.015, 0.02, h, 4), '#6aa84f', false);
    const x = (rng.next() - 0.5) * 0.35;
    const z = (rng.next() - 0.5) * 0.35;
    st.position.set(x, h / 2, z);
    g.add(st);
    if (i % 2 === 0) {
      const cob = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 5), '#8a5a2b', false);
      cob.position.set(x, h - 0.05, z);
      g.add(cob);
    }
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
