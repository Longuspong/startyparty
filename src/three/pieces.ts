import * as THREE from 'three';
import { SPACE_COLORS } from '../art/boardArt';
import type { CharId, SpaceType } from '../core/types';
import { mesh } from './world';

// ---------- Felder ----------

const decalTex = new Map<string, THREE.CanvasTexture>();
/** Flaches weißes Zeichen, das oben auf dem Feld liegt */
function decal(ch: string, y: number, size = 0.62) {
  let tex = decalTex.get(ch);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${ch.length > 1 ? 70 : 110}px "Lilita One", "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 64, 70);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    decalTex.set(ch, tex);
  }
  // liegt sichtbar ÜBER der Feldoberfläche (Oberkante bei 0.29), sonst flackert es (Z-Fighting)
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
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
  const ic = new THREE.Group();
  const W = '#ffffff';
  const y = 0.31;
  if (type === 'plus') {
    const a = mesh(new THREE.BoxGeometry(0.46, 0.06, 0.14), W, false);
    const b = mesh(new THREE.BoxGeometry(0.14, 0.06, 0.46), W, false);
    a.position.y = b.position.y = y;
    ic.add(a, b);
  } else if (type === 'minus') {
    const a = mesh(new THREE.BoxGeometry(0.46, 0.06, 0.14), W, false);
    a.position.y = y;
    ic.add(a);
  } else if (type === 'event') {
    ic.add(decal('?', y));
  } else if (type === 'duel') {
    ic.add(decal('VS', y, 0.8));
  } else if (type === 'item') {
    const box = mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), W, false);
    box.position.y = 0.38;
    const r1 = mesh(new THREE.BoxGeometry(0.32, 0.21, 0.08), '#ff5d8f', false);
    const r2 = mesh(new THREE.BoxGeometry(0.08, 0.21, 0.32), '#ff5d8f', false);
    r1.position.y = r2.position.y = 0.38;
    const bow = mesh(new THREE.OctahedronGeometry(0.1), '#ff5d8f', false);
    bow.position.y = 0.52;
    bow.scale.set(1.6, 0.7, 0.8);
    ic.add(box, r1, r2, bow);
  } else if (type === 'bee') {
    // Schummelhummel-Feld: schwarze Streifen
    for (const x of [-0.24, 0, 0.24]) {
      const st = mesh(new THREE.BoxGeometry(0.1, 0.05, 0.6 - Math.abs(x) * 0.9), '#2b2340', false);
      st.position.set(x, y, 0);
      ic.add(st);
    }
  } else if (type === 'cream') {
    // Sahnetupfer: ein weißer Tupfer mit Spitze
    const t1 = mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.1, 10), W, false);
    t1.position.y = 0.34;
    const t2 = mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.1, 10), W, false);
    t2.position.y = 0.43;
    const tip = mesh(new THREE.ConeGeometry(0.17, 0.2, 10), W, false);
    tip.position.y = 0.57;
    tip.rotation.z = 0.25;
    ic.add(t1, t2, tip);
  } else if (type === 'ferry') {
    // Steg: kleines Boot mit Segel
    const hull = mesh(new THREE.BoxGeometry(0.42, 0.1, 0.2), W, false);
    hull.position.y = 0.34;
    const mast = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.36, 4), '#5a3d00', false);
    mast.position.set(0, 0.55, 0);
    const sail = mesh(new THREE.ConeGeometry(0.14, 0.3, 3), W, false);
    sail.scale.set(1, 1, 0.2);
    sail.position.set(0.08, 0.56, 0);
    ic.add(hull, mast, sail);
  } else if (type === 'start') {
    const pole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), '#5a3d00');
    pole.position.set(-0.2, 0.7, 0);
    const flag = mesh(new THREE.BoxGeometry(0.4, 0.26, 0.03), '#ef476f');
    flag.position.set(0.0, 1.0, 0);
    ic.add(pole, flag);
  }
  // Zeichen in eigener Gruppe: auf Brettern mit kreisender Kamera dreht es sich mit, damit es lesbar bleibt
  g.add(ic);
  g.userData.icon = ic;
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

// ---------- Requisiten für Ereignisse ----------

/** Konfetti-Kanone, die wie eine Röhre aus dem Feld fährt. Öffnung oben bei y = 1.4 */
export function buildCannon() {
  const g = new THREE.Group();
  const tube = mesh(new THREE.CylinderGeometry(0.46, 0.5, 1.4, 10, 1, true), '#ff5d8f');
  tube.position.y = 0.7;
  (tube.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
  const inner = mesh(new THREE.CircleGeometry(0.44, 10), '#2b1630', false);
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 1.0;
  g.add(tube, inner);
  for (const [y, c] of [[0.35, '#ffd166'], [0.9, '#3a86ff']] as const) {
    const band = mesh(new THREE.CylinderGeometry(0.515, 0.52, 0.14, 10), c);
    band.position.y = y;
    g.add(band);
  }
  const lip = mesh(new THREE.TorusGeometry(0.5, 0.1, 5, 10), '#ffd166');
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 1.4;
  g.add(lip);
  // Sterne als Deko
  for (let i = 0; i < 4; i++) {
    const st = mesh(new THREE.OctahedronGeometry(0.08), '#ffffff', false);
    const a = (i / 4) * Math.PI * 2 + 0.4;
    st.position.set(Math.sin(a) * 0.5, 0.62, Math.cos(a) * 0.5);
    g.add(st);
  }
  return g;
}

/** Wirbelwind aus drehenden, durchscheinenden Ringen */
export function buildTornado() {
  const g = new THREE.Group();
  const matA = new THREE.MeshLambertMaterial({ color: '#f2f6ff', transparent: true, opacity: 0.55, flatShading: true, side: THREE.DoubleSide, depthWrite: false });
  const matB = new THREE.MeshLambertMaterial({ color: '#c9d6ea', transparent: true, opacity: 0.5, flatShading: true, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 7; i++) {
    const r0 = 0.18 + i * 0.16;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r0 + 0.16, r0, 0.42, 9, 1, true), i % 2 ? matA : matB);
    ring.position.y = 0.21 + i * 0.4;
    ring.userData.spin = (i % 2 ? 1 : 1.4) * (5 + i * 0.6);
    ring.userData.wob = i * 0.9;
    g.add(ring);
  }
  // herumwirbelnde Blätter
  for (let i = 0; i < 10; i++) {
    const leaf = mesh(new THREE.BoxGeometry(0.12, 0.03, 0.08), i % 2 ? '#7cc35a' : '#e9b84a', false);
    leaf.userData.leaf = { a: (i / 10) * Math.PI * 2, y: 0.3 + (i % 5) * 0.5, r: 0.5 + (i % 3) * 0.3 };
    g.add(leaf);
  }
  return g;
}

export function animTornado(g: THREE.Group, t: number) {
  for (const c of g.children) {
    if (c.userData.spin) {
      c.rotation.y = t * c.userData.spin;
      c.position.x = Math.sin(t * 3 + c.userData.wob) * 0.06 * c.userData.wob;
    } else if (c.userData.leaf) {
      const l = c.userData.leaf;
      const a = l.a + t * 6;
      c.position.set(Math.sin(a) * l.r, l.y + Math.sin(t * 2 + l.a) * 0.2, Math.cos(a) * l.r);
      c.rotation.set(t * 5, a, t * 3);
    }
  }
}

/** Kleines Geschenk (Spendierlaune) */
export function buildGift(color = '#3a86ff', ribbon = '#ffd166') {
  const g = new THREE.Group();
  const box = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.4), color);
  const r1 = mesh(new THREE.BoxGeometry(0.42, 0.31, 0.1), ribbon);
  const r2 = mesh(new THREE.BoxGeometry(0.1, 0.31, 0.42), ribbon);
  const bow = mesh(new THREE.OctahedronGeometry(0.12), ribbon);
  bow.position.y = 0.2;
  bow.scale.set(1.6, 0.7, 0.8);
  g.add(box, r1, r2, bow);
  return g;
}

/** Bunte Regenwolke (Konfetti-Regen) */
export function buildRainCloud() {
  const g = new THREE.Group();
  const parts: [number, number, number, number][] = [
    [0, 0, 0, 0.55],
    [0.5, -0.05, 0.1, 0.42],
    [-0.5, -0.05, -0.05, 0.45],
    [0.15, 0.25, -0.1, 0.4],
  ];
  const cols = ['#f3eefc', '#ffd1e4', '#d6e8ff', '#fff1b8'];
  for (const [i, [x, y, z, r]] of parts.entries()) {
    const m = mesh(new THREE.IcosahedronGeometry(r, 0), cols[i], false);
    m.position.set(x, y, z);
    g.add(m);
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

// ---------- Schummelhummel und Wahrzeichen ----------

/** Die Schummelhummel: gelb-schwarz gestreift, Augenmaske, Beutel für Pokale. Schaut Richtung +z. */
export function buildBee(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const yel = '#ffc23d';
  const blk = '#2b2340';
  const torso = mesh(new THREE.IcosahedronGeometry(0.3, 1), yel);
  torso.scale.set(0.9, 0.85, 1.15);
  body.add(torso);
  for (const z of [-0.12, 0.08]) {
    const band = mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.09, 10), blk, false);
    band.rotation.x = Math.PI / 2;
    band.position.z = z;
    band.scale.set(0.95, 1, 0.86);
    body.add(band);
  }
  const sting = mesh(new THREE.ConeGeometry(0.06, 0.18, 5), blk, false);
  sting.rotation.x = -Math.PI / 2;
  sting.position.z = -0.38;
  body.add(sting);
  const head = mesh(new THREE.IcosahedronGeometry(0.2, 1), yel);
  head.position.set(0, 0.08, 0.38);
  body.add(head);
  // Gaunermaske
  const mask = mesh(new THREE.BoxGeometry(0.34, 0.09, 0.08), blk, false);
  mask.position.set(0, 0.12, 0.54);
  body.add(mask);
  for (const s of [-1, 1]) {
    const eye = mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), '#ffffff', false);
    eye.position.set(s * 0.08, 0.12, 0.59);
    const ant = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 4), blk, false);
    ant.position.set(s * 0.08, 0.32, 0.42);
    ant.rotation.z = -s * 0.35;
    const tip = mesh(new THREE.IcosahedronGeometry(0.035, 0), blk, false);
    tip.position.set(s * 0.12, 0.43, 0.42);
    body.add(eye, ant, tip);
  }
  // Beutel für ergaunerte Pokale
  const bag = mesh(new THREE.IcosahedronGeometry(0.13, 0), '#8a5a2b');
  bag.position.set(0.24, -0.25, 0.05);
  const knot = mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.06, 5), '#6b4320', false);
  knot.position.set(0.24, -0.13, 0.05);
  body.add(bag, knot);
  // beidseitig, sonst verschwinden die Flügel, wenn die Hummel wegfliegt
  const wingMat = { transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, emissive: '#8aa4b8' };
  const wings: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const w = mesh(new THREE.CircleGeometry(0.24, 8), '#f4fbff', false, wingMat);
    w.geometry.translate(0, 0.24, 0);
    w.rotation.set(-0.3, s * 0.5, s * 0.9);
    w.position.set(s * 0.1, 0.22, 0);
    w.userData.side = s;
    wings.push(w);
    body.add(w);
  }
  g.userData.wings = wings;
  g.userData.body = body;
  g.add(body);
  return g;
}

/** Flügelschlag und Schweben der Hummel */
export function animBee(g: THREE.Group, t: number) {
  for (const w of g.userData.wings as THREE.Mesh[]) w.rotation.z = w.userData.side * (0.6 + Math.sin(t * 46) * 0.55);
  (g.userData.body as THREE.Group).position.y = Math.sin(t * 3) * 0.06;
}

/** Bienenkorb (Hummelnest) auf dem Hummelhügel, mit Eingang des Hummelgangs */
export function buildHive(): THREE.Group {
  const g = new THREE.Group();
  const cols = ['#e0a542', '#d39432', '#e8b456', '#cc8a2a'];
  for (let i = 0; i < 4; i++) {
    const r = 0.62 - i * 0.12;
    const ring = mesh(new THREE.TorusGeometry(r, 0.13, 5, 10), cols[i]);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12 + i * 0.22;
    g.add(ring);
  }
  const top = mesh(new THREE.IcosahedronGeometry(0.2, 0), cols[0]);
  top.position.y = 0.95;
  const hole = mesh(new THREE.CircleGeometry(0.15, 8), '#2b2340', false);
  hole.position.set(0, 0.3, 0.66);
  g.add(top, hole);
  return g;
}

/** Geschenkeladen: Marktstand mit Geschenken als Ladenschild, auf der Theke Geschenke und Würfel */
export function buildMarket(): THREE.Group {
  const g = new THREE.Group();
  const counter = mesh(new THREE.BoxGeometry(1.3, 0.45, 0.55), '#b9773f');
  counter.position.y = 0.23;
  const front = mesh(new THREE.BoxGeometry(1.32, 0.12, 0.57), '#14b8a6', false);
  front.position.y = 0.4;
  g.add(counter, front);
  for (const x of [-0.6, 0.6]) {
    const pole = mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 5), '#7a4a2a');
    pole.position.set(x, 0.65, -0.2);
    g.add(pole);
  }
  // gestreiftes Dach
  for (let i = 0; i < 5; i++) {
    const st = mesh(new THREE.BoxGeometry(0.29, 0.06, 0.8), i % 2 ? '#ffffff' : '#ef476f');
    st.position.set(-0.58 + i * 0.29, 1.33, 0.0);
    st.rotation.x = 0.25;
    g.add(st);
  }
  // Ladenschild: ein großes Geschenk, daneben ein kleineres
  const sign = buildGift('#ef476f', '#ffd166');
  sign.scale.setScalar(1.5);
  sign.position.set(-0.15, 1.62, -0.1);
  sign.rotation.set(0.15, 0.4, 0.1);
  const sign2 = buildGift('#9b5de5', '#ffffff');
  sign2.scale.setScalar(1.05);
  sign2.position.set(0.38, 1.55, -0.05);
  sign2.rotation.set(-0.1, -0.3, -0.15);
  g.add(sign, sign2);
  // Auf der Theke: zwei kleine Geschenke und ein Würfel (was es gerade gibt)
  for (const [x, c] of [[-0.38, '#3a86ff'], [0.36, '#2bb673']] as [number, string][]) {
    const gift = buildGift(c, '#ffd166');
    gift.scale.setScalar(0.42);
    gift.position.set(x, 0.53, 0.1);
    gift.rotation.y = x * 2;
    g.add(gift);
  }
  const d = buildDie(6);
  d.scale.setScalar(0.18);
  d.position.set(0, 0.56, 0.12);
  d.rotation.set(0.3, 0.6, 0);
  g.add(d);
  return g;
}

/** Händler am Geschenkeladen: ein bunter Papagei, schaut Richtung +z (etwa 1.2 hoch wie die Spielfiguren) */
export function buildShopkeeper(): THREE.Group {
  const g = new THREE.Group();
  const red = '#e63946';
  const yellow = '#ffd166';
  const blue = '#3a86ff';
  // Füße auf einer kleinen Kiste, damit er über die Theke schaut
  const crate = mesh(new THREE.BoxGeometry(0.5, 0.3, 0.5), '#b9773f');
  crate.position.y = 0.15;
  g.add(crate);
  for (const sd of [-1, 1]) {
    const foot = mesh(new THREE.BoxGeometry(0.1, 0.06, 0.16), '#7a7f8c');
    foot.position.set(sd * 0.1, 0.33, 0.05);
    g.add(foot);
  }
  const body = mesh(new THREE.IcosahedronGeometry(0.3, 1), red);
  body.scale.set(0.95, 1.25, 0.9);
  body.position.y = 0.68;
  const belly = mesh(new THREE.IcosahedronGeometry(0.2, 1), yellow);
  belly.scale.set(1, 1.3, 0.6);
  belly.position.set(0, 0.62, 0.16);
  const head = mesh(new THREE.IcosahedronGeometry(0.25, 1), red);
  head.position.y = 1.1;
  // Weißes Gesicht und großer, gebogener Schnabel
  const face = mesh(new THREE.IcosahedronGeometry(0.13, 0), '#fffaf0');
  face.scale.set(1.6, 0.9, 0.6);
  face.position.set(0, 1.12, 0.17);
  const beakTop = mesh(new THREE.ConeGeometry(0.09, 0.24, 5), '#f4f1e8');
  beakTop.rotation.x = Math.PI / 2 + 0.6;
  beakTop.position.set(0, 1.04, 0.29);
  const beakLow = mesh(new THREE.ConeGeometry(0.06, 0.12, 5), '#3a3640');
  beakLow.rotation.x = Math.PI / 2 - 0.4;
  beakLow.position.set(0, 0.98, 0.24);
  g.add(body, belly, head, face, beakTop, beakLow);
  eyePair(g, 1.16, 0.24, 0.11, 0.06);
  // Federschopf
  for (const [x, rz] of [[-0.05, 0.3], [0.05, -0.3], [0, 0]] as [number, number][]) {
    const f = mesh(new THREE.ConeGeometry(0.05, 0.22, 4), yellow);
    f.position.set(x, 1.38, -0.04);
    f.rotation.set(-0.4, 0, rz);
    g.add(f);
  }
  // Langer Schwanz: rot, blau, gelb
  [red, blue, yellow].forEach((c, i) => {
    const t = mesh(new THREE.BoxGeometry(0.1, 0.55 - i * 0.08, 0.04), c);
    t.position.set((i - 1) * 0.07, 0.38, -0.3);
    t.rotation.set(-0.5, 0, (i - 1) * 0.15);
    g.add(t);
  });
  // Flügel: links ruhig, rechts zum Winken (Drehpunkt an der Schulter)
  for (const sd of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sd * 0.27, 0.86, 0);
    const wing = new THREE.Group();
    const upper = mesh(new THREE.BoxGeometry(0.08, 0.32, 0.3), blue);
    upper.position.y = -0.16;
    const tip = mesh(new THREE.BoxGeometry(0.07, 0.14, 0.22), yellow);
    tip.position.y = -0.36;
    wing.add(upper, tip);
    wing.rotation.z = sd * 0.12;
    pivot.add(wing);
    if (sd > 0) pivot.name = 'wave';
    g.add(pivot);
  }
  return g;
}

/** Holzsteg in +z-Richtung, len lang (für den Fähranleger) */
export function buildJetty(len: number): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(2, Math.round(len / 0.34));
  for (let i = 0; i < n; i++) {
    const plank = mesh(new THREE.BoxGeometry(0.9, 0.06, 0.3), i % 2 ? '#c08a55' : '#b07a48');
    plank.position.set(0, 0, (i + 0.5) * (len / n));
    g.add(plank);
  }
  for (let z = 0.6; z < len; z += 1.1)
    for (const x of [-0.42, 0.42]) {
      const post = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 5), '#7a4a2a');
      post.position.set(x, -0.35, z);
      g.add(post);
    }
  // Poller am Ende
  for (const x of [-0.38, 0.38]) {
    const b = mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 6), '#2b2340');
    b.position.set(x, 0.12, len - 0.15);
    g.add(b);
  }
  return g;
}

/** Fähre: flaches Boot mit Kabine und Wimpel. Fahrtrichtung +z. */
export function buildFerry(color: string): THREE.Group {
  const g = new THREE.Group();
  const hull = mesh(new THREE.BoxGeometry(0.85, 0.26, 1.4), color);
  hull.position.y = 0.0;
  const bow = mesh(new THREE.BoxGeometry(0.6, 0.26, 0.6), color);
  bow.rotation.y = Math.PI / 4;
  bow.position.z = 0.7;
  const deck = mesh(new THREE.BoxGeometry(0.75, 0.04, 1.3), '#c08a55', false);
  deck.position.y = 0.14;
  const cabin = mesh(new THREE.BoxGeometry(0.5, 0.36, 0.42), '#ffffff');
  cabin.position.set(0, 0.34, -0.42);
  const roof = mesh(new THREE.BoxGeometry(0.58, 0.06, 0.5), color);
  roof.position.set(0, 0.55, -0.42);
  const mast = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), '#5a3d00', false);
  mast.position.set(0, 0.82, -0.42);
  const flag = mesh(new THREE.BoxGeometry(0.02, 0.14, 0.24), '#ffd166', false);
  flag.position.set(0, 0.98, -0.3);
  g.add(hull, bow, deck, cabin, roof, mast, flag);
  return g;
}

/** Brücke von a nach b (Weltpunkte auf Wegehöhe): Bohlen, Geländer, Pfosten */
export function buildBridge(a: THREE.Vector3, b: THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  const len = a.distanceTo(b);
  const n = Math.max(2, Math.round(len / 0.3));
  for (let i = 0; i < n; i++) {
    const plank = mesh(new THREE.BoxGeometry(1.0, 0.07, 0.26), i % 2 ? '#c08a55' : '#a8743f');
    plank.position.set(0, 0, (i + 0.5) * (len / n) - len / 2);
    plank.rotation.y = (i % 3) * 0.02;
    g.add(plank);
  }
  for (const x of [-0.5, 0.5]) {
    const rail = mesh(new THREE.BoxGeometry(0.06, 0.06, len), '#7a4a2a');
    rail.position.set(x, 0.42, 0);
    g.add(rail);
    for (let z = -len / 2 + 0.2; z <= len / 2 - 0.1; z += 0.6) {
      const post = mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 5), '#7a4a2a');
      post.position.set(x, -0.1, z);
      g.add(post);
    }
  }
  g.position.lerpVectors(a, b, 0.5);
  g.lookAt(b.x, g.position.y, b.z);
  return g;
}

/** Runde Holzplattform unter einem Feld auf der Brücke */
export function buildPlatform(): THREE.Group {
  const g = new THREE.Group();
  const top = mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 10), '#b07a48');
  const ring = mesh(new THREE.TorusGeometry(0.95, 0.05, 4, 12), '#7a4a2a');
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.05;
  g.add(top, ring);
  for (let k = 0; k < 4; k++) {
    const post = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 5), '#7a4a2a');
    post.position.set(Math.cos((k * Math.PI) / 2 + 0.5) * 0.75, -0.55, Math.sin((k * Math.PI) / 2 + 0.5) * 0.75);
    g.add(post);
  }
  return g;
}

/** Kleines Marktzelt */
export function buildTent(): THREE.Group {
  const g = new THREE.Group();
  const cols = ['#ffd166', '#3a86ff', '#ffd166', '#3a86ff', '#ffd166', '#3a86ff'];
  for (let k = 0; k < 6; k++) {
    const side = mesh(new THREE.ConeGeometry(0.75, 1.0, 6, 1, true, (k * Math.PI) / 3, Math.PI / 3), cols[k], true, { side: THREE.DoubleSide });
    side.position.y = 0.5;
    g.add(side);
  }
  const tip = mesh(new THREE.OctahedronGeometry(0.08), '#ef476f', false);
  tip.position.y = 1.05;
  g.add(tip);
  return g;
}

/** Steg mit Boot in der Startbucht */
export function buildPier(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const plank = mesh(new THREE.BoxGeometry(0.9, 0.06, 0.32), i % 2 ? '#c08a55' : '#b07a48');
    plank.position.set(0, 0, i * 0.36);
    g.add(plank);
  }
  for (const z of [0.4, 1.6]) for (const x of [-0.42, 0.42]) {
    const post = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5), '#7a4a2a');
    post.position.set(x, -0.3, z);
    g.add(post);
  }
  const boat = new THREE.Group();
  const hull = mesh(new THREE.BoxGeometry(0.55, 0.24, 0.9), '#ef476f');
  // Bug: ein auf die Spitze gedrehter Quader
  const bow = mesh(new THREE.BoxGeometry(0.39, 0.24, 0.39), '#ef476f');
  bow.rotation.y = Math.PI / 4;
  bow.position.z = 0.45;
  const inner = mesh(new THREE.BoxGeometry(0.43, 0.04, 0.8), '#7a4a2a', false);
  inner.position.y = 0.11;
  const seat = mesh(new THREE.BoxGeometry(0.47, 0.05, 0.14), '#c08a55', false);
  seat.position.set(0, 0.16, -0.1);
  boat.add(hull, bow, inner, seat);
  boat.position.set(0.95, -0.2, 1.4);
  boat.rotation.y = 0.15;
  g.userData.boat = boat;
  g.add(boat);
  return g;
}

/** Flache Wegplatte (Small Lake Island); dirt: Trampelpfad mit Holzstufe */
export function buildSlab(dirt: boolean, rng: () => number, color?: string): THREE.Object3D {
  if (dirt) {
    const g = new THREE.Group();
    const patch = mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.05, 7), rng() < 0.5 ? '#a8764a' : '#9c6c42', false);
    patch.position.y = 0.02;
    patch.scale.set(1, 1, 0.8);
    g.add(patch);
    const step = mesh(new THREE.BoxGeometry(0.7, 0.08, 0.12), '#7a4a2a', false);
    step.position.set(0, 0.06, 0.18);
    g.add(step);
    return g;
  }
  const w = 0.72 + rng() * 0.08;
  const s = mesh(new THREE.BoxGeometry(w, 0.08, 0.34 + rng() * 0.04), color ?? (rng() < 0.5 ? '#e9d2a0' : '#dcc08a'), false);
  s.position.y = 0.035;
  return s;
}

/** Wasserfall: Felsstufe mit herabfallendem Wasser und Gischt; die Gruppe schaut mit +z zum See */
export function buildWaterfall(): THREE.Group {
  const g = new THREE.Group();
  const rocks: [number, number, number, number][] = [
    [-1.1, 0.35, -0.3, 0.75],
    [1.1, 0.35, -0.3, 0.8],
    [-0.75, 1.0, -0.55, 0.62],
    [0.8, 1.0, -0.5, 0.65],
    [0, 0.5, -0.75, 0.85],
    [0, 1.35, -0.85, 0.6],
    [-1.6, 0.15, 0.2, 0.5],
    [1.6, 0.15, 0.2, 0.55],
  ];
  rocks.forEach(([x, y, z, r], i) => {
    const m = mesh(new THREE.DodecahedronGeometry(r, 0), i % 2 ? '#9a9ca8' : '#b0b2bc');
    m.position.set(x, y, z);
    m.rotation.set(i, i * 2, 0);
    m.scale.y = 0.85;
    g.add(m);
  });
  for (const [x, z] of [[-1.3, -0.1], [1.2, 0.1], [-0.5, -0.9], [0.6, -1.0]]) {
    const moss = mesh(new THREE.IcosahedronGeometry(0.28, 0), '#5cb84d');
    moss.position.set(x, 1.25, z - 0.2);
    moss.scale.y = 0.5;
    g.add(moss);
  }
  const fall = new THREE.Group();
  for (let k = 0; k < 2; k++) {
    const sheet = mesh(new THREE.PlaneGeometry(0.62 - k * 0.2, 1.55, 1, 4), k ? '#e9fbff' : '#9fe3f5', false, { transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    sheet.position.set(0, 0.85, -0.18 + k * 0.03);
    fall.add(sheet);
  }
  g.add(fall);
  g.userData.fall = fall;
  const foam: THREE.Mesh[] = [];
  for (let k = 0; k < 5; k++) {
    const f = mesh(new THREE.IcosahedronGeometry(0.14 + (k % 2) * 0.06, 0), '#ffffff', false);
    f.position.set(-0.35 + k * 0.17, 0.05, 0.05 + (k % 2) * 0.12);
    foam.push(f);
    g.add(f);
  }
  g.userData.foam = foam;
  return g;
}

/** Wasser und Gischt bewegen sich */
export function animWaterfall(g: THREE.Group, t: number) {
  (g.userData.foam as THREE.Mesh[]).forEach((f, k) => {
    const s = 0.8 + Math.abs(Math.sin(t * 5 + k * 1.7)) * 0.5;
    f.scale.setScalar(s);
  });
  (g.userData.fall as THREE.Group).scale.x = 1 + Math.sin(t * 9) * 0.04;
}

/** Großer Blütenbaum (beim Hummelnest) */
export function buildBigTree(): THREE.Group {
  const g = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.22, 0.38, 1.6, 7), '#8a5a3a');
  trunk.position.y = 0.8;
  trunk.rotation.z = 0.08;
  g.add(trunk);
  for (const s of [-1, 1]) {
    const branch = mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.9, 5), '#8a5a3a');
    branch.position.set(s * 0.35, 1.55, 0);
    branch.rotation.z = -s * 0.8;
    g.add(branch);
  }
  const blobs: [number, number, number, number][] = [
    [0, 2.15, 0, 0.95],
    [-0.85, 1.85, 0.2, 0.7],
    [0.85, 1.9, -0.1, 0.72],
    [0.1, 1.95, 0.75, 0.65],
    [-0.2, 2.0, -0.7, 0.7],
  ];
  blobs.forEach(([x, y, z, r], i) => {
    const c = mesh(new THREE.IcosahedronGeometry(r, 0), i % 2 ? '#58b04a' : '#6cc45b');
    c.position.set(x, y, z);
    g.add(c);
  });
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4;
    const f = mesh(new THREE.IcosahedronGeometry(0.07, 0), k % 3 ? '#ffffff' : '#ffd1e0', false);
    const b = blobs[k % blobs.length];
    f.position.set(b[0] + Math.cos(a) * b[3] * 0.9, b[1] + Math.sin(k) * b[3] * 0.5, b[2] + Math.sin(a) * b[3] * 0.9);
    g.add(f);
  }
  return g;
}

/** Holzzaun mit Seil, entlang der lokalen x-Achse */
export function buildFence(len: number): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(2, Math.round(len / 0.7) + 1);
  for (let i = 0; i < n; i++) {
    const post = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.55, 5), '#8a5a3a');
    post.position.set(-len / 2 + (len * i) / (n - 1), 0.27, 0);
    g.add(post);
  }
  const rope = mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 4), '#d9b77a', false);
  rope.rotation.z = Math.PI / 2;
  rope.position.y = 0.42;
  g.add(rope);
  return g;
}

/** Strandhütte mit Strohdach (Startbucht) */
export function buildHut(): THREE.Group {
  const g = new THREE.Group();
  const floor = mesh(new THREE.BoxGeometry(1.5, 0.12, 1.2), '#b07a48');
  floor.position.y = 0.1;
  g.add(floor);
  for (const [x, z] of [[-0.65, -0.5], [0.65, -0.5], [-0.65, 0.5], [0.65, 0.5]]) {
    const post = mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 5), '#7a4a2a');
    post.position.set(x, 0.65, z);
    g.add(post);
  }
  const roof = mesh(new THREE.ConeGeometry(1.25, 0.75, 4), '#e3c16f');
  roof.position.y = 1.5;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.1, 1, 0.95);
  g.add(roof);
  const counter = mesh(new THREE.BoxGeometry(1.2, 0.4, 0.2), '#c08a55');
  counter.position.set(0, 0.4, 0.5);
  g.add(counter);
  const board = mesh(new THREE.BoxGeometry(0.22, 1.0, 0.06), '#ff8fb3');
  board.position.set(0.95, 0.55, 0.45);
  board.rotation.z = -0.15;
  g.add(board);
  return g;
}

/** Sandburg mit Fähnchen */
export function buildCastle(): THREE.Group {
  const g = new THREE.Group();
  const base = mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), '#e9cf8f');
  base.position.y = 0.15;
  g.add(base);
  for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
    const t = mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.5, 6), '#f0d9a0');
    t.position.set(x, 0.25, z);
    g.add(t);
  }
  const keep = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.65, 6), '#f0d9a0');
  keep.position.y = 0.45;
  const flag = mesh(new THREE.BoxGeometry(0.2, 0.12, 0.02), '#ef476f', false);
  flag.position.set(0.1, 0.95, 0);
  const pole = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 4), '#7a4a2a', false);
  pole.position.y = 0.88;
  g.add(keep, flag, pole);
  return g;
}

/** Bewachsene Tempelruine (Palmenhain) */
export function buildRuin(): THREE.Group {
  const g = new THREE.Group();
  const stone = ['#9a9ca8', '#a7a9b4', '#8d8f9a'];
  for (const x of [-0.55, 0.55]) {
    const col = mesh(new THREE.BoxGeometry(0.35, 1.3, 0.35), stone[0]);
    col.position.set(x, 0.65, 0);
    g.add(col);
  }
  const lintel = mesh(new THREE.BoxGeometry(1.55, 0.3, 0.45), stone[1]);
  lintel.position.y = 1.42;
  g.add(lintel);
  const top = mesh(new THREE.BoxGeometry(0.9, 0.3, 0.4), stone[2]);
  top.position.y = 1.72;
  g.add(top);
  const fallen = mesh(new THREE.BoxGeometry(0.35, 0.35, 0.9), stone[2]);
  fallen.position.set(1.1, 0.18, 0.4);
  fallen.rotation.y = 0.7;
  g.add(fallen);
  for (const [x, y, z] of [[-0.6, 1.3, 0.2], [0.4, 1.65, 0.15], [0.6, 0.4, 0.2]]) {
    const moss = mesh(new THREE.IcosahedronGeometry(0.2, 0), '#4aa64e');
    moss.position.set(x, y, z);
    moss.scale.y = 0.6;
    g.add(moss);
  }
  return g;
}

// ---------- Riesentorte ----------

/**
 * Die begehbare Torte: zwei Etagen (Biskuit, Creme, Zuckerguss mit Tropfen, Sahnetupfer am Rand) und ein
 * Schoko-Gipfel, um den sich eine Wendelrampe hinaufschraubt; unten ein Teller. Steht mit der Unterkante auf y = 0.
 * tiers: von unten nach oben, je Radius und Höhe der Oberseite (die letzte ist der Gipfel).
 * skip: Winkel (rad, atan2(x, z)), an denen Treppen oder die Brücke ankommen (dort keine Tupfer).
 * helix: Wendelrampe (Winkel wie ringAt auf dem Brett: x = −sin a · r, z = cos a · r)
 */
export function buildCakeModel(
  tiers: { r: number; h: number }[],
  skip: number[],
  helix: { r: number; w: number; a0: number; a1: number; h0: number; h1: number },
): THREE.Group {
  const g = new THREE.Group();
  const R = tiers[0].r;
  const plate = mesh(new THREE.CylinderGeometry(R + 0.75, R + 0.6, 0.12, 32), '#f7f3ee');
  plate.position.y = 0.06;
  const rimRing = mesh(new THREE.TorusGeometry(R + 0.72, 0.06, 4, 32), '#e8e0d6', false);
  rimRing.rotation.x = -Math.PI / 2;
  rimRing.position.y = 0.12;
  g.add(plate, rimRing);
  const skipped = (a: number, w: number) => skip.some((s) => Math.abs(Math.atan2(Math.sin(a - s), Math.cos(a - s))) < w);
  // Jede Etage mit eigener Füllung: Erdbeer, Pistazie, Schoko
  const fill = ['#f78fb3', '#9ad7a8', '#8a5a3a'];
  const sponge = ['#f6d29a', '#f6d29a', '#c98c5a'];
  const rng = mulberry(7);
  const cols = ['#ff5d8f', '#3a86ff', '#ffd166', '#2bb673', '#9b5de5'];
  tiers.forEach((t, i) => {
    const peak = i === tiers.length - 1;
    const y0 = i === 0 ? 0.1 : tiers[i - 1].h;
    const r = t.r;
    const seg = Math.max(16, Math.round(r * 7));
    const span = t.h - y0;
    const layers: [number, number, string, number][] = [
      [y0, y0 + span * 0.25, sponge[i], 0],
      [y0 + span * 0.25, y0 + span * 0.33, '#fffaf0', 0.02],
      [y0 + span * 0.33, t.h - 0.15, fill[i], 0],
      [t.h - 0.15, t.h - 0.02, '#fff4f8', 0.07],
    ];
    for (const [a, b, c, dr] of layers) {
      const m = mesh(new THREE.CylinderGeometry(r + dr, r + dr, b - a, seg), c);
      m.position.y = (a + b) / 2;
      g.add(m);
    }
    // Zuckerguss läuft in Tropfen über den Rand
    const drips = Math.round(r * 8);
    for (let k = 0; k < drips; k++) {
      const a = (k / drips) * Math.PI * 2 + rng() * 0.05;
      const len = 0.14 + rng() * 0.24;
      const d = mesh(new THREE.CylinderGeometry(0.1, 0.06, len, 5), '#fff4f8', false);
      d.position.set(Math.sin(a) * (r + 0.06), t.h - 0.15 - len / 2 + 0.02, Math.cos(a) * (r + 0.06));
      g.add(d);
    }
    if (peak) return;
    // Sahnetupfer am Rand, außer dort, wo eine Treppe oder die Brücke ankommt
    const dollops = Math.round(r * 5);
    for (let k = 0; k < dollops; k++) {
      const a = (k / dollops) * Math.PI * 2;
      if (skipped(a, 0.55 / r + 0.12)) continue;
      const dol = mesh(new THREE.ConeGeometry(0.16, 0.26, 7), '#ffffff', false);
      dol.position.set(Math.sin(a) * (r - 0.12), t.h + 0.11, Math.cos(a) * (r - 0.12));
      g.add(dol);
      if (k % 3 === 0) {
        const ch = mesh(new THREE.IcosahedronGeometry(0.09, 0), '#d81e5b', false);
        ch.position.set(dol.position.x, t.h + 0.28, dol.position.z);
        g.add(ch);
      }
    }
    // Streusel auf dem freien Rand zwischen Wegfeldern und Kante
    for (let k = 0; k < Math.round(r * 9); k++) {
      const a = rng() * Math.PI * 2;
      const rr = r - 0.22 - rng() * 0.12;
      const sp = mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), cols[k % cols.length], false);
      sp.position.set(Math.sin(a) * rr, t.h + 0.0, Math.cos(a) * rr);
      sp.rotation.y = rng() * 3;
      g.add(sp);
    }
  });
  // Wendelrampe: Stufe für Stufe um den Gipfel herum nach oben, außen ein Zuckerstangen-Geländer
  const base = tiers[tiers.length - 2].h;
  const n = Math.ceil((helix.a1 - helix.a0) / (Math.PI / 18));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const a = helix.a0 + (helix.a1 - helix.a0) * u;
    const top = helix.h0 + (helix.h1 - helix.h0) * ((i + 1) / n) - 0.02;
    const len = ((helix.a1 - helix.a0) / n) * helix.r + 0.03;
    const step = mesh(new THREE.BoxGeometry(helix.w, top - base, len), i % 2 ? '#ffd1e0' : '#fff4f8');
    step.position.set(-Math.sin(a) * helix.r, (top + base) / 2, Math.cos(a) * helix.r);
    step.rotation.y = -(a + Math.PI / 2);
    g.add(step);
    if (i % 3 === 1) {
      const ro = helix.r + helix.w / 2 - 0.04;
      const post = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 5), i % 2 ? '#ef476f' : '#ffffff');
      post.position.set(-Math.sin(a) * ro, top + 0.21, Math.cos(a) * ro);
      g.add(post);
    }
  }
  g.userData.flames = [];
  return g;
}

/** Flackernde Kerzenflammen auf der Torte */
export function animCake(g: THREE.Object3D, t: number) {
  (g.userData.flames as THREE.Mesh[] | undefined)?.forEach((f, i) => {
    const k = 1 + Math.sin(t * 13 + i * 2.1) * 0.12 + Math.sin(t * 7.3 + i) * 0.08;
    f.scale.set(1 / k, k, 1 / k);
  });
}

/**
 * Sahnetreppe von a (Höhe h0) bis b (Etagenrand, Höhe h1); Weltkoordinaten in der Ebene.
 * from: so weit hinter a fangen die Stufen an (Platz für das Feld).
 */
export function buildStairs(ax: number, az: number, bx: number, bz: number, h1: number, from = 0.5, h0 = 0): THREE.Group {
  const g = new THREE.Group();
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  const rot = Math.atan2(dx, dz);
  const t0 = Math.min(0.6, from / len);
  // Ein Stück in die Etage hinein, damit die oberste Stufe bündig ansetzt
  const t1 = 1 + 0.25 / len;
  const n = Math.max(3, Math.min(9, Math.round((h1 - h0) * 8)));
  for (let i = 0; i < n; i++) {
    const ta = t0 + ((t1 - t0) * i) / n;
    const tb = t0 + ((t1 - t0) * (i + 1)) / n;
    const top = h0 + (h1 - h0) * Math.min(1, (i + 1) / n);
    const base = h0 > 0 ? h0 - 0.05 : 0;
    const step = mesh(new THREE.BoxGeometry(1.2, top - base, (tb - ta) * len + 0.02), i % 2 ? '#ffd1e0' : '#fff4f8');
    step.position.set(ax + dx * ((ta + tb) / 2), (top + base) / 2, az + dz * ((ta + tb) / 2));
    step.rotation.y = rot;
    g.add(step);
  }
  // Geländer aus Zuckerstangen
  for (const side of [-1, 1]) {
    for (let i = 1; i <= 2; i++) {
      const t = t0 + ((1 - t0) * i) / 2.6;
      const post = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 5), i % 2 ? '#ef476f' : '#ffffff');
      const ox = Math.cos(rot) * 0.62 * side;
      const oz = -Math.sin(rot) * 0.62 * side;
      post.position.set(ax + dx * t + ox, h0 + (h1 - h0) * t + 0.28, az + dz * t + oz);
      g.add(post);
    }
  }
  return g;
}

/**
 * Brücke nach unten vom Tortengipfel: Linienzug [x, z, Höhe]. Das erste Stück ist eine sanft abfallende
 * Zuckerbrücke mit Geländer (die Etagenwege laufen darunter durch), das letzte eine gelbe Rutsche auf die Wiese.
 * base(x, z): Bodenhöhe darunter, für die Stützen.
 */
export function buildCakeBridge(pts: [number, number, number][], base: (x: number, z: number) => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 1; i < pts.length; i++) {
    const [ax, az, ha] = pts[i - 1];
    const [bx, bz, hb] = pts[i];
    const slide = i === pts.length - 1;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const long = Math.hypot(len, ha - hb);
    const rot = Math.atan2(dx, dz);
    const seg = new THREE.Group();
    seg.position.set((ax + bx) / 2, (ha + hb) / 2 - 0.02, (az + bz) / 2);
    seg.rotation.order = 'YXZ';
    seg.rotation.y = rot;
    seg.rotation.x = Math.atan2(ha - hb, len);
    const bed = mesh(new THREE.BoxGeometry(1.15, 0.12, long + 0.1), slide ? '#ffd166' : '#ffb3cf');
    seg.add(bed);
    const parts = Math.round(long / 0.45);
    for (const side of [-1, 1])
      for (let k = 0; k < parts; k++) {
        const w = mesh(new THREE.BoxGeometry(0.1, slide ? 0.32 : 0.22, long / parts + 0.01), k % 2 ? '#ef476f' : '#ffffff', false);
        w.position.set(side * 0.6, slide ? 0.14 : 0.1, -long / 2 + (k + 0.5) * (long / parts));
        seg.add(w);
        if (!slide && k % 2 === 0) {
          const post = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.45, 5), '#ffffff', false);
          post.position.set(side * 0.6, 0.32, -long / 2 + (k + 0.5) * (long / parts));
          seg.add(post);
        }
      }
    g.add(seg);
  }
  // Stützen dort, wo kein Weg unter der Brücke durchläuft (zwischen den Etagenwegen und auf der Wiese)
  const along = (r: number) => {
    const rs = pts.map(([x, z]) => Math.hypot(x, z));
    for (let i = 1; i < pts.length; i++)
      if (r <= rs[i]) {
        const t = (r - rs[i - 1]) / (rs[i] - rs[i - 1]);
        const [ax, az, ha] = pts[i - 1];
        const [bx, bz, hb] = pts[i];
        return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, h: ha + (hb - ha) * t, rot: Math.atan2(bx - ax, bz - az) };
      }
    return null;
  };
  for (const r of [2.77, 4.6]) {
    const p = along(r);
    if (!p) continue;
    const y0 = base(p.x, p.z);
    for (const side of [-1, 1]) {
      const ox = Math.cos(p.rot) * 0.45 * side;
      const oz = -Math.sin(p.rot) * 0.45 * side;
      const post = mesh(new THREE.CylinderGeometry(0.07, 0.07, p.h - y0, 6), '#fff4f8');
      post.position.set(p.x + ox, (p.h + y0) / 2, p.z + oz);
      g.add(post);
    }
  }
  return g;
}

/** Schnapp-Kirsche in der Farbe ihres Besitzers, mit Ring am Boden und frechem Mund */
export function buildCherry(color: string): THREE.Group {
  const g = new THREE.Group();
  const ring = mesh(new THREE.TorusGeometry(0.34, 0.06, 4, 14), color, false, { emissive: color, emissiveIntensity: 0.25 });
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  const body = new THREE.Group();
  const ball = mesh(new THREE.IcosahedronGeometry(0.3, 1), color);
  ball.position.y = 0.36;
  const shine = mesh(new THREE.IcosahedronGeometry(0.07, 0), '#ffffff', false);
  shine.position.set(-0.12, 0.5, 0.2);
  const stem = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.38, 4), '#5a3d1e', false);
  stem.position.set(0.05, 0.78, 0);
  stem.rotation.z = -0.35;
  const leaf = mesh(new THREE.BoxGeometry(0.24, 0.03, 0.12), '#3aa35b', false);
  leaf.position.set(0.2, 0.9, 0);
  leaf.rotation.z = 0.3;
  // Mund: dunkle Lücke mit zwei Zähnen; beim Zuschnappen geht er auf
  const mouth = new THREE.Group();
  mouth.position.set(0, 0.3, 0.27);
  const gap = mesh(new THREE.BoxGeometry(0.26, 0.07, 0.04), '#2b1020', false);
  mouth.add(gap);
  for (const x of [-0.06, 0.06]) {
    const tooth = mesh(new THREE.ConeGeometry(0.035, 0.07, 3), '#ffffff', false);
    tooth.rotation.x = Math.PI;
    tooth.position.set(x, 0.02, 0.02);
    mouth.add(tooth);
  }
  for (const x of [-0.09, 0.09]) {
    const eye = mesh(new THREE.BoxGeometry(0.05, 0.07, 0.03), '#1d1b26', false);
    eye.position.set(x, 0.46, 0.27);
    body.add(eye);
  }
  body.add(ball, shine, stem, leaf, mouth);
  g.add(ring, body);
  g.userData.body = body;
  g.userData.mouth = mouth;
  return g;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
