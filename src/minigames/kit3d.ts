import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh } from '../three/world';
import type { CharId } from '../core/types';

/** Bausteine für die 3D-Minispiele */

/** Runde Grasinsel als Bühne */
export function islandStage(r = 4, top = '#7cc464', side = '#c9a26a') {
  const g = new THREE.Group();
  const grass = mesh(new THREE.CylinderGeometry(r, r * 1.02, 0.4, 18), top);
  grass.position.y = -0.2;
  const dirt = mesh(new THREE.CylinderGeometry(r * 1.02, r * 0.8, 1.2, 18), side, false);
  dirt.position.y = -1;
  g.add(grass, dirt);
  return g;
}

/** Leuchtender Low-Poly-Kristall; Farbe und Leuchten lassen sich ändern */
export class Crystal {
  group = new THREE.Group();
  mat: THREE.MeshLambertMaterial;
  gem: THREE.Mesh;
  constructor(r = 1, color = '#9aa0b5') {
    this.mat = new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: '#000000' });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), this.mat);
    this.gem.scale.set(1, 1.45, 1);
    this.gem.castShadow = true;
    this.group.add(this.gem);
  }
  set(color: string, glow = 0) {
    this.mat.color.set(color);
    this.mat.emissive.set(color).multiplyScalar(glow);
  }
}

export function pedestal(w = 1.1, h = 0.6) {
  const g = new THREE.Group();
  const a = mesh(new THREE.CylinderGeometry(w * 0.8, w, h, 8), '#d8d2c4');
  a.position.y = h / 2;
  const b = mesh(new THREE.CylinderGeometry(w * 0.9, w * 0.8, 0.12, 8), '#f3eee2');
  b.position.y = h + 0.06;
  g.add(a, b);
  return g;
}

export function figure(char: CharId, scale = 0.9) {
  const g = new THREE.Group();
  const body = buildChar(char);
  body.scale.setScalar(scale);
  g.add(body);
  return { g, body };
}

/** Wolken-Hintergrund für Himmelsszenen */
export function skyClouds(n = 5, spread = 14, y = 7, z = -8) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const m = mesh(new THREE.IcosahedronGeometry(0.7 + k * 0.15, 0), '#ffffff', false);
      m.position.set(k * 0.7 - 0.7, (k % 2) * 0.25, 0);
      c.add(m);
    }
    c.position.set(-spread / 2 + (i / Math.max(1, n - 1)) * spread, y + (i % 2) * 1.2, z - (i % 3));
    g.add(c);
  }
  return g;
}

/** Bildschirmpunkt auf eine Ebene (z = const) abbilden */
export function screenToPlaneX(cam: THREE.Camera, canvas: HTMLElement, cx: number, cy: number, planeZ = 0) {
  const r = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, cam);
  const p = new THREE.Vector3();
  ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ), p);
  return p;
}
