import * as THREE from 'three';
import { m, box, cone, cyl, ico, lit, BLUE, GREEN, INK, PINK, SUN, VIOLET } from './kit';

/** Souvenirs aus dem Laden, klein und rund um den Nullpunkt gebaut (etwa 1 hoch und breit) */

/** Pupskissen: dickes rosa Kissen mit Ventil. userData.body lässt sich plattdrücken. */
export function buildWhoopee(color = PINK): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.add(m(ico(0.4, 2), color, 0, 0.17, 0, { sy: 0.42, ...lit(color, 0.2) }));
  const rim = m(new THREE.TorusGeometry(0.39, 0.045, 5, 18), '#c42a52', 0, 0.17, 0, { rx: Math.PI / 2, shadow: false });
  body.add(rim);
  // Ventil vorne: flacher Hals mit zwei Lippen
  body.add(m(box(0.17, 0.07, 0.3), color, 0, 0.17, 0.5), m(box(0.24, 0.045, 0.1), '#c42a52', 0, 0.195, 0.66), m(box(0.24, 0.045, 0.1), '#c42a52', 0, 0.14, 0.66));
  // freches Gesicht obendrauf
  for (const x of [-0.12, 0.12]) body.add(m(ico(0.045, 1), INK, x, 0.33, -0.02, { shadow: false }));
  body.add(m(new THREE.TorusGeometry(0.1, 0.022, 4, 10, Math.PI), INK, 0, 0.325, 0.06, { rx: Math.PI / 2, shadow: false }));
  g.add(body);
  g.userData.body = body;
  return g;
}

/** Kaugummi: klebriger Klecks mit Blase */
export function buildGum(color = '#ff7ac0'): THREE.Group {
  const g = new THREE.Group();
  const o = lit(color, 0.22);
  g.add(m(ico(0.42, 2), color, 0, 0.05, 0, { sy: 0.16, ...o }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const r = 0.4 + (i % 2) * 0.1;
    g.add(m(ico(0.13 + (i % 3) * 0.025, 1), color, Math.cos(a) * r, 0.04, Math.sin(a) * r, { sy: 0.3, ...o }));
  }
  const bubble = m(ico(0.24, 2), color, 0.02, 0.25, 0, o);
  g.add(bubble, m(ico(0.05, 1), '#ffffff', -0.08, 0.38, 0.16, { shadow: false, ...lit('#ffffff', 0.6) }));
  g.userData.body = bubble;
  return g;
}

/** Juckpulver: Streudose mit rotem Deckel, aus der es rieselt */
export function buildItch(): THREE.Group {
  const g = new THREE.Group();
  const can = new THREE.Group();
  can.add(m(cyl(0.24, 0.24, 0.52, 14), SUN, 0, 0.3, 0), m(cyl(0.245, 0.245, 0.2, 14), '#fffaf0', 0, 0.3, 0, { shadow: false }));
  can.add(m(cyl(0.2, 0.26, 0.14, 14), PINK, 0, 0.63, 0));
  for (const [x, z] of [[0, 0], [0.09, 0.03], [-0.08, 0.05], [0.02, -0.09]]) can.add(m(cyl(0.022, 0.022, 0.02, 6), INK, x, 0.705, z, { shadow: false }));
  // Flöhe auf dem Etikett
  for (const x of [-0.09, 0.02, 0.12]) can.add(m(ico(0.035, 0), INK, x, 0.29 + Math.abs(x) * 0.4, 0.235, { shadow: false }));
  can.rotation.z = -0.9;
  can.position.set(-0.28, 0.36, 0);
  g.add(can);
  for (const [x, y, z, c] of [[0.36, 0.6, 0, SUN], [0.42, 0.44, 0.08, PINK], [0.3, 0.32, -0.05, GREEN], [0.46, 0.24, 0.02, SUN], [0.34, 0.12, 0.08, PINK], [0.5, 0.08, -0.06, GREEN]] as [number, number, number, string][])
    g.add(m(ico(0.045, 0), c, x, y, z, { shadow: false, ...lit(c) }));
  return g;
}

/** Regenschirm, aufgespannt */
export function buildBrolly(cols = [BLUE, SUN]): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const c = cols[i % 2];
    const geo = new THREE.ConeGeometry(0.62, 0.32, 1, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4);
    g.add(m(geo, c, 0, 0.78, 0, { side: THREE.DoubleSide, ...lit(c, 0.18) }));
  }
  g.add(m(cyl(0.022, 0.022, 0.86, 6), '#7a4a2a', 0, 0.42, 0), m(ico(0.045, 0), PINK, 0, 0.96, 0));
  const hook = m(new THREE.TorusGeometry(0.08, 0.026, 5, 10, Math.PI), '#7a4a2a', 0.08, 0, 0, { rx: Math.PI });
  g.add(hook);
  return g;
}

/** Hufeisenmagnet, an dem Konfetti hängt */
export function buildMagnet(): THREE.Group {
  const g = new THREE.Group();
  const arc = m(new THREE.TorusGeometry(0.3, 0.11, 8, 14, Math.PI), PINK, 0, 0.42, 0);
  g.add(arc);
  for (const s of [-1, 1]) {
    g.add(m(cyl(0.11, 0.11, 0.22, 10), PINK, s * 0.3, 0.32, 0), m(cyl(0.112, 0.112, 0.13, 10), '#e8ecf5', s * 0.3, 0.15, 0));
    [SUN, BLUE, GREEN, VIOLET].forEach((c, i) => g.add(m(box(0.1, 0.02, 0.07), c, s * 0.3 + (i - 1.5) * 0.07, 0.03 - (i % 2) * 0.05, 0.05 - i * 0.03, { rz: i * 0.8, ry: i, shadow: false, ...lit(c) })));
  }
  return g;
}

/** Grüne Wölkchen für das Pupskissen */
export function buildPuff(): THREE.Group {
  const g = new THREE.Group();
  for (const [x, y, z, r] of [[0, 0, 0, 0.24], [0.2, 0.08, 0.05, 0.17], [-0.19, 0.05, 0.02, 0.18], [0.02, 0.2, -0.03, 0.16]])
    g.add(m(ico(r, 1), '#b6e36a', x, y, z, { shadow: false, transparent: true, opacity: 0.85, ...lit('#b6e36a', 0.35) }));
  return g;
}

/** Beutel voll Konfetti (Beute der Hummel) */
export function buildLoot(): THREE.Group {
  const g = new THREE.Group();
  g.add(m(ico(0.2, 1), '#8a5a2b', 0, 0, 0, { sy: 0.9 }), m(cyl(0.12, 0.07, 0.12, 8), '#6b4320', 0, 0.2, 0));
  [PINK, SUN, BLUE, GREEN, VIOLET].forEach((c, i) => g.add(m(box(0.08, 0.02, 0.06), c, Math.cos(i * 1.3) * 0.09, 0.27 + (i % 2) * 0.04, Math.sin(i * 1.3) * 0.09, { rx: i, rz: i * 0.7, shadow: false, ...lit(c) })));
  return g;
}

/** Aushängeschild: kleiner Pfeil, der über der eigenen Falle schwebt */
export function buildTrapMark(): THREE.Group {
  const g = new THREE.Group();
  g.add(m(cone(0.11, 0.2, 4), SUN, 0, 0, 0, { rx: Math.PI, shadow: false, ...lit(SUN, 0.4) }));
  return g;
}
