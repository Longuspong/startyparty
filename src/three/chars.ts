import * as THREE from 'three';
import type { CharId } from '../core/types';
import { BLUE, GREEN, INK, PINK, SUN, VIOLET, bake, bow, box, cone, cyl, ico, lit, m } from './kit';

export type CharAct = 'idle' | 'cheer' | 'sad';

const PAL: Record<CharId, { c: string; d: string; belly: string; foot: string }> = {
  fox: { c: '#f5843c', d: '#d9611f', belly: '#fff3e6', foot: '#5b2d1a' },
  frog: { c: '#55c04f', d: '#38a03e', belly: '#dcf5b0', foot: '#38a03e' },
  penguin: { c: '#3f5490', d: '#2f3e66', belly: '#ffffff', foot: '#ffa51f' },
  bunny: { c: '#f79cc7', d: '#ef7fb3', belly: '#fff6fa', foot: '#ef7fb3' },
  bear: { c: '#b07b4c', d: '#82552f', belly: '#ecc99f', foot: '#82552f' },
  chick: { c: '#ffd740', d: '#f0b91c', belly: '#ffeb99', foot: '#ff8a1f' },
};

/** Arme je Haltung: x, y, z und Drehung */
const ARMS: Record<CharAct, [number, number, number, number]> = {
  idle: [0.33, 0.4, 0.1, 0.5],
  cheer: [0.42, 0.74, 0.06, 2.6],
  sad: [0.3, 0.32, 0.12, 0.15],
};

const cache = new Map<string, THREE.Group>();

/** Low-Poly-Tier: großer Kopf, sichtbarer Bauch, ein Erkennungszeichen. Rund 1,4 hoch, schaut Richtung +z. */
export function buildChar(id: CharId, act: CharAct = 'idle'): THREE.Group {
  const key = id + act;
  let g = cache.get(key);
  if (!g) cache.set(key, (g = bake(assemble(id, act))));
  return g.clone();
}

function assemble(id: CharId, act: CharAct) {
  const g = new THREE.Group();
  const p = PAL[id];
  const L = (c: string) => lit(c, 0.12);
  const add = (...x: THREE.Object3D[]) => g.add(...x);
  const pair = (fn: (s: number) => void) => [-1, 1].forEach(fn);
  const HY = 0.93;
  const HR = 0.4;

  // Rumpf: kleiner als der Kopf, der Bauch steht vorn heraus
  add(m(ico(0.31, 2), p.c, 0, 0.36, 0, { sx: id === 'bear' || id === 'frog' ? 1.12 : 1.02, sy: 1.02, sz: 0.92, ...L(p.c) }));
  add(m(ico(0.25, 2), p.belly, 0, 0.34, 0.115, { sz: 0.82, ...L(p.belly) }));
  pair((s) => add(m(ico(0.11), p.foot, s * 0.15, 0.07, 0.1, { sy: 0.62, sz: 1.35, ...L(p.foot) })));
  const [ax, ay, az, ar] = ARMS[act];
  pair((s) => add(m(new THREE.CapsuleGeometry(0.075, 0.17, 2, 7), id === 'penguin' || id === 'chick' ? p.d : p.c, s * ax, ay, az, { rz: s * ar, ...L(p.c) })));

  // Kopf
  const sx = id === 'frog' ? 1.18 : 1.06;
  const sy = id === 'frog' ? 0.84 : 0.95;
  add(m(ico(HR, 2), p.c, 0, HY, 0, { sx, sy, sz: 0.94, ...L(p.c) }));
  /** Tiefe der Kopfoberfläche an der Stelle (x, y) */
  const fz = (x: number, y: number) => HR * 0.94 * Math.sqrt(Math.max(0.05, 1 - (x / (HR * sx)) ** 2 - ((y - HY) / (HR * sy)) ** 2));
  const eye = (x: number, y: number, z: number, r = 0.085) => {
    if (act === 'cheer') {
      add(m(new THREE.TorusGeometry(r * 0.85, r * 0.26, 5, 9, Math.PI), INK, x, y - 0.02, z + 0.02, { shadow: false }));
      return;
    }
    const w = { shadow: false, ...lit('#ffffff', 0.7) };
    add(m(ico(r, 2), INK, x, y, z, { sy: 1.25, sz: 0.5, shadow: false }), m(ico(r * 0.36), '#ffffff', x + r * 0.3, y + r * 0.5, z + r * 0.42, w), m(ico(r * 0.18, 0), '#ffffff', x - r * 0.3, y - r * 0.35, z + r * 0.46, w));
    if (act === 'sad') add(m(box(0.14, 0.035, 0.04), p.d, x, y + r * 1.75, z, { rz: x < 0 ? 0.45 : -0.45, shadow: false }));
  };
  const cheeks = (x: number, y: number) => pair((s) => add(m(ico(0.06), '#ff8fab', s * x, y, fz(x, y), { sz: 0.35, ry: s * 0.6, shadow: false })));
  const mouthTurn = act === 'sad' ? 0 : Math.PI;
  const ey = HY + 0.05;

  switch (id) {
    case 'fox':
      pair((s) =>
        add(
          m(cone(0.15, 0.34, 4), p.d, s * 0.27, HY + 0.42, -0.02, { rz: -s * 0.28, ry: 0.78, sz: 0.7 }),
          m(cone(0.085, 0.22, 4), '#ffd9bd', s * 0.262, HY + 0.4, 0.055, { rz: -s * 0.28, ry: 0.78, sz: 0.5, shadow: false }),
          m(ico(0.2), '#fff3e6', s * 0.17, HY - 0.15, 0.2, { sy: 0.72, sz: 0.75, ...L('#fff3e6') }),
        ),
      );
      add(m(cone(0.13, 0.24, 6), '#fff3e6', 0, HY - 0.09, 0.42, { rx: Math.PI / 2 }), m(ico(0.05), INK, 0, HY - 0.055, 0.54, { shadow: false }));
      add(m(ico(0.19), p.c, 0.3, 0.38, -0.36, { sx: 0.8, sy: 1.5, rz: -0.6 }), m(ico(0.12), '#fff3e6', 0.44, 0.6, -0.4, { sy: 1.4, rz: -0.6 }));
      pair((s) => eye(s * 0.165, ey, fz(0.165, ey)));
      // blauer Schal
      add(m(new THREE.TorusGeometry(0.235, 0.07, 6, 12), BLUE, 0, 0.6, 0.02, { rx: Math.PI / 2, ...L(BLUE) }), m(box(0.13, 0.27, 0.06), BLUE, 0.17, 0.45, 0.28, { rz: 0.15, rx: -0.12, ...L(BLUE) }));
      break;
    case 'frog': {
      pair((s) => {
        add(m(ico(0.17, 2), p.c, s * 0.23, HY + 0.3, 0.08, L(p.c)), m(ico(0.135, 2), '#ffffff', s * 0.23, HY + 0.32, 0.14, lit('#ffffff', 0.25)));
        eye(s * 0.225, HY + 0.32, 0.255, 0.07);
      });
      add(m(new THREE.TorusGeometry(0.17, 0.02, 5, 12, Math.PI), '#1f6b28', 0, HY - 0.03, fz(0, HY - 0.12) + 0.01, { rz: mouthTurn, sy: 0.75, shadow: false }));
      cheeks(0.32, HY - 0.05);
      const b = bow(PINK, 0.85);
      b.position.set(0, 0.58, 0.34);
      add(b);
      break;
    }
    case 'penguin':
      add(m(ico(0.3, 2), '#ffffff', 0, HY - 0.03, 0.13, { sx: 1.16, sy: 0.98, sz: 0.88, ...L('#ffffff') }), m(cone(0.085, 0.2, 5), '#ffa51f', 0, HY - 0.06, 0.45, { rx: Math.PI / 2, sx: 1.3 }));
      pair((s) => {
        eye(s * 0.145, ey, 0.355);
        add(m(ico(0.055), '#ff8fab', s * 0.225, HY - 0.08, 0.31, { sz: 0.35, ry: s * 0.6, shadow: false }));
      });
      // rote Bommelmütze
      add(
        m(cyl(0.35, 0.4, 0.13, 12), '#ffffff', 0, HY + 0.24, -0.02, L('#ffffff')),
        m(ico(0.35, 2), PINK, 0, HY + 0.27, -0.02, { sy: 0.8, ...L(PINK) }),
        m(ico(0.09), '#ffffff', 0, HY + 0.6, -0.02, L('#ffffff')),
      );
      break;
    case 'bunny': {
      pair((s) =>
        add(
          m(ico(0.12), p.c, s * 0.16, HY + 0.56, -0.03, { sy: 2.5, sz: 0.6, rz: -s * 0.14, ...L(p.c) }),
          m(ico(0.07), '#ffd6e8', s * 0.16, HY + 0.56, 0.03, { sy: 2.8, sz: 0.4, rz: -s * 0.14, shadow: false }),
          m(ico(0.095), '#fff6fa', s * 0.07, HY - 0.12, 0.34, { sy: 0.85, ...L('#ffffff') }),
        ),
      );
      add(m(ico(0.045), '#d94d86', 0, HY - 0.06, 0.43, { shadow: false }), m(box(0.09, 0.075, 0.03), '#ffffff', 0, HY - 0.21, 0.36, { shadow: false }), m(ico(0.12), '#fff6fa', 0, 0.3, -0.34));
      pair((s) => eye(s * 0.18, ey, fz(0.18, ey)));
      cheeks(0.28, HY - 0.06);
      const b = bow(VIOLET, 0.85);
      b.position.set(0.24, HY + 0.36, 0.18);
      b.rotation.z = -0.35;
      add(b);
      break;
    }
    case 'bear': {
      pair((s) => add(m(ico(0.14), p.c, s * 0.3, HY + 0.29, 0, { sz: 0.7, ...L(p.c) }), m(ico(0.085), '#ecc99f', s * 0.3, HY + 0.29, 0.065, { sz: 0.6, shadow: false })));
      add(m(ico(0.17, 2), p.belly, 0, HY - 0.11, 0.29, { sx: 1.2, sy: 0.85, sz: 0.85, ...L(p.belly) }), m(ico(0.06), INK, 0, HY - 0.05, 0.44, { sx: 1.35, shadow: false }));
      add(m(new THREE.TorusGeometry(0.055, 0.017, 5, 9, Math.PI), INK, 0, HY - 0.13, 0.435, { rz: mouthTurn, shadow: false }));
      pair((s) => eye(s * 0.175, ey + 0.01, fz(0.175, ey)));
      cheeks(0.29, HY - 0.07);
      // grüner Hut mit Feder
      const h = new THREE.Group();
      h.add(m(cyl(0.29, 0.31, 0.045), GREEN, 0, 0, 0, L(GREEN)), m(cyl(0.16, 0.21, 0.2, 8), GREEN, 0, 0.11, 0, L(GREEN)), m(cyl(0.205, 0.215, 0.06, 8), SUN, 0, 0.05, 0), m(cone(0.045, 0.26, 4), PINK, 0.2, 0.17, 0, { rz: -0.35, sz: 0.4 }));
      h.position.set(-0.03, HY + 0.38, 0.05);
      h.rotation.set(0.12, 0, 0.12);
      add(h);
      break;
    }
    case 'chick': {
      add(m(cone(0.095, 0.17, 4), '#ff8a1f', 0, HY - 0.07, 0.44, { rx: Math.PI / 2, sx: 1.35 }));
      for (const [x, r] of [[-0.09, 0.4], [0, 0], [0.09, -0.4]]) add(m(ico(0.06), p.d, x, HY + 0.43, 0, { sy: 2.1, rz: r }));
      pair((s) => eye(s * 0.165, ey, fz(0.165, ey)));
      cheeks(0.27, HY - 0.07);
      // Partyhütchen
      const hat = new THREE.Group();
      hat.add(m(cone(0.15, 0.36, 8), PINK, 0, 0.18, 0, L(PINK)), m(cyl(0.105, 0.125, 0.06, 8), SUN, 0, 0.1, 0), m(ico(0.055, 0), '#ffffff', 0, 0.38, 0));
      hat.position.set(0.2, HY + 0.3, 0.05);
      hat.rotation.z = -0.42;
      add(hat);
      break;
    }
  }
  return g;
}
