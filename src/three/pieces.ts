import * as THREE from 'three';
import { SPACE_COLORS } from '../art/boardArt';
import type { CharId, SpaceType } from '../core/types';
import { mesh } from './world';

// ---------- Felder ----------

let qTex: THREE.CanvasTexture | null = null;
/** Flaches weißes Zeichen, das oben auf dem Feld liegt */
function decal(ch: string, y: number) {
  if (!qTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 110px "Lilita One", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 64, 70);
    qTex = new THREE.CanvasTexture(c);
    qTex.colorSpace = THREE.SRGBColorSpace;
  }
  // liegt sichtbar ÜBER der Feldoberfläche (Oberkante bei 0.29), sonst flackert es (Z-Fighting)
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62),
    new THREE.MeshLambertMaterial({ map: qTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

export function buildSpace(type: SpaceType) {
  const [top, side] = SPACE_COLORS[type];
  const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.22, 6), side, false);
  base.position.y = 0.11;
  const cap = mesh(new THREE.CylinderGeometry(0.6, 0.64, 0.08, 6), top, false);
  cap.position.y = 0.25;
  g.add(base, cap);
  const W = '#ffffff';
  const y = 0.31;
  if (type === 'plus') {
    const a = mesh(new THREE.BoxGeometry(0.46, 0.06, 0.14), W, false);
    const b = mesh(new THREE.BoxGeometry(0.14, 0.06, 0.46), W, false);
    a.position.y = b.position.y = y;
    g.add(a, b);
  } else if (type === 'minus') {
    const a = mesh(new THREE.BoxGeometry(0.46, 0.06, 0.14), W, false);
    a.position.y = y;
    g.add(a);
  } else if (type === 'event') {
    g.add(decal('?', y));
  } else if (type === 'item') {
    const box = mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), W, false);
    box.position.y = 0.38;
    const r1 = mesh(new THREE.BoxGeometry(0.32, 0.21, 0.08), '#ff5d8f', false);
    const r2 = mesh(new THREE.BoxGeometry(0.08, 0.21, 0.32), '#ff5d8f', false);
    r1.position.y = r2.position.y = 0.38;
    const bow = mesh(new THREE.OctahedronGeometry(0.1), '#ff5d8f', false);
    bow.position.y = 0.52;
    bow.scale.set(1.6, 0.7, 0.8);
    g.add(box, r1, r2, bow);
  } else if (type === 'start') {
    const pole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), '#5a3d00');
    pole.position.set(-0.2, 0.7, 0);
    const flag = mesh(new THREE.BoxGeometry(0.4, 0.26, 0.03), '#ef476f');
    flag.position.set(0.0, 1.0, 0);
    g.add(pole, flag);
  }
  return g;
}

export function buildStone() {
  const s = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.08, 6), '#f3e3bd', false);
  s.position.y = 0.04;
  return s;
}

// ---------- Pokal ----------

export function buildTrophy() {
  const g = new THREE.Group();
  const gold = { emissive: '#5a3c00' };
  const cupPts = [
    [0.0, 0.0],
    [0.3, 0.0],
    [0.24, 0.08],
    [0.08, 0.12],
    [0.07, 0.34],
    [0.18, 0.42],
    [0.34, 0.62],
    [0.38, 0.9],
    [0.0, 0.9],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const cup = mesh(new THREE.LatheGeometry(cupPts, 7), '#ffcf3d', true, gold);
  g.add(cup);
  for (const s of [-1, 1]) {
    const h = mesh(new THREE.TorusGeometry(0.16, 0.04, 4, 6, Math.PI), '#f0b72f', true, gold);
    h.position.set(s * 0.38, 0.68, 0);
    h.rotation.z = (s * Math.PI) / 2;
    g.add(h);
  }
  const star = mesh(new THREE.OctahedronGeometry(0.12), '#fff3b0', false, { emissive: '#806000' });
  star.position.y = 1.12;
  g.add(star);
  return g;
}

// ---------- Figuren ----------

const EYE = '#1d1b26';

function eyePair(g: THREE.Group, y: number, z: number, dx: number, size = 0.07) {
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.BoxGeometry(size, size * 1.4, 0.04), EYE, false);
    e.position.set(s * dx, y, z);
    const shine = mesh(new THREE.BoxGeometry(size * 0.35, size * 0.35, 0.02), '#ffffff', false);
    shine.position.set(s * dx + size * 0.18, y + size * 0.3, z + 0.025);
    g.add(e, shine);
  }
}

/** Low-Poly-Figur, ca. 1.2 Einheiten hoch, schaut Richtung +z */
export function buildChar(id: CharId): THREE.Group {
  const g = new THREE.Group();
  const body = (color: string, belly?: string, sx = 1, sy = 1.05, feet = color) => {
    const b = mesh(new THREE.IcosahedronGeometry(0.36, 1), color);
    b.scale.set(sx, sy, 0.95);
    b.position.y = 0.42;
    g.add(b);
    if (belly) {
      const bl = mesh(new THREE.IcosahedronGeometry(0.26, 1), belly);
      bl.scale.set(sx * 0.95, sy, 0.6);
      bl.position.set(0, 0.4, 0.17);
      g.add(bl);
    }
    for (const s of [-1, 1]) {
      const foot = mesh(new THREE.BoxGeometry(0.16, 0.08, 0.22), feet);
      foot.position.set(s * 0.15, 0.04, 0.06);
      g.add(foot);
    }
  };
  const head = (color: string, y = 0.98, r = 0.34, sx = 1, sy = 1) => {
    const h = mesh(new THREE.IcosahedronGeometry(r, 1), color);
    h.scale.set(sx, sy, 0.95);
    h.position.y = y;
    g.add(h);
    return h;
  };
  switch (id) {
    case 'fox': {
      body('#f2762e', '#fff3e6');
      head('#f2762e', 0.98, 0.33, 1.1, 0.95);
      for (const s of [-1, 1]) {
        const ear = mesh(new THREE.ConeGeometry(0.12, 0.3, 4), '#d9611f');
        ear.position.set(s * 0.2, 1.3, -0.02);
        ear.rotation.z = -s * 0.25;
        g.add(ear);
      }
      const snout = mesh(new THREE.ConeGeometry(0.15, 0.32, 5), '#fff3e6');
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.9, 0.36);
      const nose = mesh(new THREE.BoxGeometry(0.07, 0.06, 0.06), EYE, false);
      nose.position.set(0, 0.92, 0.52);
      const tail = mesh(new THREE.ConeGeometry(0.14, 0.55, 5), '#f2762e');
      tail.position.set(0, 0.42, -0.42);
      tail.rotation.x = -1.1;
      const tip = mesh(new THREE.ConeGeometry(0.08, 0.18, 5), '#fff3e6');
      tip.position.set(0, 0.6, -0.64);
      tip.rotation.x = -1.1 + Math.PI;
      g.add(snout, nose, tail, tip);
      eyePair(g, 1.04, 0.3, 0.13);
      break;
    }
    case 'frog': {
      body('#43b649', '#c9f0a4', 1.15, 0.9);
      head('#43b649', 0.86, 0.36, 1.3, 0.75);
      for (const s of [-1, 1]) {
        const eb = mesh(new THREE.IcosahedronGeometry(0.13, 0), '#ffffff');
        eb.position.set(s * 0.2, 1.12, 0.12);
        const pupil = mesh(new THREE.BoxGeometry(0.07, 0.09, 0.04), EYE, false);
        pupil.position.set(s * 0.2, 1.13, 0.25);
        g.add(eb, pupil);
      }
      const mouth = mesh(new THREE.BoxGeometry(0.34, 0.03, 0.04), '#2c7d33', false);
      mouth.position.set(0, 0.8, 0.34);
      g.add(mouth);
      break;
    }
    case 'penguin': {
      body('#2f3e66', '#fffaf0', 1, 1.2, '#ffa51f');
      head('#2f3e66', 1.02, 0.31);
      const face = mesh(new THREE.IcosahedronGeometry(0.22, 1), '#fffaf0');
      face.scale.set(1.1, 0.9, 0.5);
      face.position.set(0, 1.0, 0.18);
      const beak = mesh(new THREE.ConeGeometry(0.09, 0.22, 4), '#ffa51f');
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.95, 0.38);
      g.add(face, beak);
      for (const s of [-1, 1]) {
        const fl = mesh(new THREE.BoxGeometry(0.08, 0.36, 0.2), '#24304f');
        fl.position.set(s * 0.38, 0.48, 0);
        fl.rotation.z = s * 0.3;
        g.add(fl);
      }
      eyePair(g, 1.07, 0.29, 0.1, 0.06);
      break;
    }
    case 'bunny': {
      body('#f394c1', '#fffaf0');
      head('#f394c1', 0.98, 0.32);
      for (const s of [-1, 1]) {
        const ear = mesh(new THREE.BoxGeometry(0.12, 0.5, 0.08), '#ef7fb3');
        ear.position.set(s * 0.13, 1.48, -0.04);
        ear.rotation.z = -s * 0.12;
        const inner = mesh(new THREE.BoxGeometry(0.06, 0.38, 0.02), '#ffd1e4', false);
        inner.position.set(s * 0.13, 1.48, 0.0);
        inner.rotation.z = -s * 0.12;
        g.add(ear, inner);
      }
      const muzzle = mesh(new THREE.IcosahedronGeometry(0.12, 0), '#fffaf0');
      muzzle.position.set(0, 0.9, 0.28);
      const nose = mesh(new THREE.BoxGeometry(0.06, 0.05, 0.04), '#d94d86', false);
      nose.position.set(0, 0.95, 0.39);
      const tail = mesh(new THREE.IcosahedronGeometry(0.12, 0), '#fffaf0');
      tail.position.set(0, 0.3, -0.36);
      g.add(muzzle, nose, tail);
      eyePair(g, 1.04, 0.3, 0.13);
      break;
    }
    case 'bear': {
      body('#9b6a42', '#d7a77c', 1.1, 1.05);
      head('#a8774c', 0.98, 0.35);
      for (const s of [-1, 1]) {
        const ear = mesh(new THREE.IcosahedronGeometry(0.11, 0), '#82552f');
        ear.position.set(s * 0.25, 1.26, 0);
        g.add(ear);
      }
      const muzzle = mesh(new THREE.IcosahedronGeometry(0.14, 0), '#e2bf98');
      muzzle.scale.set(1.2, 0.85, 1);
      muzzle.position.set(0, 0.9, 0.3);
      const nose = mesh(new THREE.BoxGeometry(0.1, 0.07, 0.05), EYE, false);
      nose.position.set(0, 0.95, 0.43);
      g.add(muzzle, nose);
      eyePair(g, 1.06, 0.31, 0.14);
      break;
    }
    case 'chick': {
      body('#f7cf34', undefined, 1.1, 1.0, '#ff8a1f');
      head('#f7cf34', 0.92, 0.33);
      const beak = mesh(new THREE.ConeGeometry(0.09, 0.2, 4), '#ff8a1f');
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.88, 0.4);
      const tuft = mesh(new THREE.ConeGeometry(0.06, 0.2, 4), '#e9b81c');
      tuft.position.set(0, 1.3, 0);
      g.add(beak, tuft);
      for (const s of [-1, 1]) {
        const w = mesh(new THREE.BoxGeometry(0.08, 0.28, 0.22), '#e9b81c');
        w.position.set(s * 0.4, 0.45, 0);
        w.rotation.z = s * 0.35;
        g.add(w);
      }
      eyePair(g, 1.0, 0.3, 0.12);
      break;
    }
  }
  return g;
}

// ---------- Würfel ----------

function faceTexture(n: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#d8d2c4';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 118);
  const P: Record<number, [number, number][]> = {
    1: [[64, 64]],
    2: [[36, 36], [92, 92]],
    3: [[34, 34], [64, 64], [94, 94]],
    4: [[38, 38], [90, 38], [38, 90], [90, 90]],
    5: [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]],
    6: [[38, 32], [90, 32], [38, 64], [90, 64], [38, 96], [90, 96]],
  };
  ctx.fillStyle = n === 1 ? '#ef476f' : '#1d1b26';
  for (const [x, y] of P[n]) {
    ctx.beginPath();
    ctx.arc(x, y, n === 1 ? 16 : 11, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Reihenfolge der BoxGeometry-Seiten: +x, -x, +y, -y, +z, -z */
const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];
const FACE_VALUES = [3, 4, 1, 6, 2, 5];

export function buildDie(maxFace = 6) {
  const mats = FACE_VALUES.map((v) => new THREE.MeshLambertMaterial({ map: faceTexture(maxFace === 3 ? ((v - 1) % 3) + 1 : v) }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), mats);
  m.castShadow = true;
  return m;
}

/** Lokale Normale der Seite, auf der die Zahl v steht */
export function dieFaceNormal(v: number, maxFace = 6) {
  const idx = FACE_VALUES.findIndex((f) => (maxFace === 3 ? ((f - 1) % 3) + 1 : f) === v);
  return FACE_NORMALS[Math.max(0, idx)];
}
