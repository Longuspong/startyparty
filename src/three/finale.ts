import * as THREE from 'three';
import { BOARD, spaceLevel } from '../core/board';
import { makeRng } from '../core/rng';
import type { Particles } from '../minigames/stage3d';
import { BLUE, CONF, GREEN, ORANGE, PINK, SUN, VIOLET, cyl, cone, ico, lit, m } from './kit';
import { PLATEAU, distToPath, heightAt, landAt, pondK, wx, wz, type Water } from './world';

/** Licht der letzten drei Runden */
interface Night {
  sky: string;
  hemi: [string, string, number];
  sun: [string, number];
  water: string;
}
const NIGHTS: Record<string, Night> = {
  // Konfetti-Inseln: Laternenfest in der Abenddämmerung, draußen Feuerwerk
  konfetti: { sky: '#6a4aa8', hemi: ['#d0b0f4', '#7060b0', 1.7], sun: ['#ffa46b', 1.75], water: '#3a4fa8' },
  // Small Lake Island: Sternennacht mit Glühwürmchen und Kerzen auf dem See
  insel: { sky: '#1c2c63', hemi: ['#94adf0', '#3f5c93', 1.6], sun: ['#cfe0ff', 1.35], water: '#1f3f86' },
  // Riesentorte: Geburtstag, alle Kerzen brennen
  torte: { sky: '#8a2f7c', hemi: ['#f0a6dc', '#8558a8', 1.45], sun: ['#ffd9a8', 1.6], water: '#a83a8c' },
};

type Spot = { x: number; z: number; y: number };
/** Leuchtpunkt: Ort im Modell, Größe des Scheins, Farbe, Lichtfleck am Boden (Radius, 0 = keiner) */
type Glow = { o: THREE.Object3D; y: number; size: number; color: string; pool: number; flicker?: boolean };

/** Freie Plätze neben dem Weg, gleichmäßig verteilt; taken = was dort schon steht */
function roadside(n: number, gap: number, taken: THREE.Vector3[]): Spot[] {
  const rng = makeRng(31);
  const ext = BOARD.extent ?? 10;
  const out: Spot[] = [];
  for (let i = 0; i < 9000 && out.length < n; i++) {
    const x = (rng.next() - 0.5) * ext * 2.1;
    const z = (rng.next() - 0.5) * ext * 2.1;
    const d = distToPath(x, z);
    if (landAt(x, z).d > 0.9 || d < 1.0 || d > 1.9 || pondK(x, z) < 1.4) continue;
    if (BOARD.cake && Math.hypot(x - BOARD.cake.x, z - BOARD.cake.z) < BOARD.cake.r + 1.1) continue;
    if (BOARD.spaces.some((s) => Math.hypot(wx(s.x) - x, wz(s.y) - z) < 1.15)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < gap) || taken.some((o) => Math.hypot(o.x - x, o.z - z) < 0.75)) continue;
    if ([BOARD.shop, BOARD.bee].some((s) => s && Math.hypot(s.x - x, s.z - z) < 1.6)) continue;
    out.push({ x, z, y: heightAt(x, z) });
  }
  return out;
}

/** Lampion am Stab */
function lantern(color: string) {
  const g = new THREE.Group();
  g.add(m(cyl(0.035, 0.05, 1.35, 6), '#6b4a3a', 0, 0.67, 0), m(cyl(0.025, 0.025, 0.42, 5), '#6b4a3a', 0.17, 1.33, 0, { rz: Math.PI / 2 }));
  g.add(m(ico(0.22, 1), color, 0.34, 1.05, 0, { sy: 0.86, shadow: false, emissive: color, emissiveIntensity: 0.85 }));
  for (const y of [0.88, 1.23]) g.add(m(cyl(0.1, 0.1, 0.045, 8), '#2b2340', 0.34, y, 0, { shadow: false }));
  return g;
}

/** Schwimmendes Licht: Papierboot (Meer) oder Seerose mit Kerze (See) */
function floater(color: string, lotus: boolean) {
  const g = new THREE.Group();
  if (lotus) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      g.add(m(cone(0.11, 0.24, 4), color, Math.cos(a) * 0.17, 0.09, Math.sin(a) * 0.17, { rz: -Math.cos(a) * 0.8, rx: Math.sin(a) * 0.8, shadow: false, ...lit(color, 0.4) }));
    }
    g.add(m(cyl(0.07, 0.07, 0.14, 8), '#fff6dc', 0, 0.14, 0, { shadow: false, ...lit('#fff6dc', 0.5) }));
  } else {
    g.add(m(cyl(0.34, 0.24, 0.12, 4), '#7a4a2a', 0, 0.05, 0, { ry: Math.PI / 4, shadow: false }));
    g.add(m(cyl(0.2, 0.2, 0.42, 4), color, 0, 0.32, 0, { ry: Math.PI / 4, shadow: false, emissive: color, emissiveIntensity: 0.9 }));
  }
  return g;
}

/** Geburtstagskerze */
function candle(color: string, s = 1) {
  const g = new THREE.Group();
  g.add(m(cyl(0.075, 0.075, 0.5, 8), color, 0, 0.25, 0, lit(color, 0.35)), m(cyl(0.079, 0.079, 0.1, 8), '#fffaf0', 0, 0.3, 0, { shadow: false, ...lit('#fffaf0', 0.35) }));
  g.add(m(cone(0.055, 0.19, 6), '#ffe08a', 0, 0.62, 0, { shadow: false, emissive: '#ffb340', emissiveIntensity: 1 }));
  g.scale.setScalar(s);
  return g;
}

/** Alles, was zum Finale neu auf dem Brett steht (nie auf Feldern oder Wegen, siehe path.test.ts) */
export function finaleProps(taken: THREE.Vector3[] = []) {
  const id = BOARD.id;
  const ext = BOARD.extent ?? 10;
  const land: THREE.Object3D[] = [];
  const glows: Glow[] = [];
  const float: { o: THREE.Object3D; x: number; z: number; y: number }[] = [];
  if (id === 'torte') {
    const c = BOARD.cake!;
    const cols = [PINK, BLUE, SUN, GREEN, VIOLET];
    c.tiers.slice(0, 2).forEach((t, i) => {
      const n = i ? 9 : 16;
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * Math.PI * 2;
        const [x, z] = [c.x + Math.sin(a) * (t.r - 0.14), c.z + Math.cos(a) * (t.r - 0.14)];
        if (distToPath(x, z) < 0.78) continue;
        const o = candle(cols[k % cols.length]);
        o.position.set(x, PLATEAU - 0.05 + t.h, z);
        land.push(o);
        glows.push({ o, y: 0.62, size: 1.25, color: '#ffb347', pool: 0.8, flicker: true });
      }
    });
    roadside(9, 3.6, taken).forEach((p, i) => {
      const o = candle(cols[i % cols.length], 1.9);
      o.position.set(p.x, p.y, p.z);
      land.push(o);
      glows.push({ o, y: 0.62, size: 2.1, color: '#ffb347', pool: 1.5, flicker: true });
    });
  } else {
    const cols = id === 'insel' ? [SUN, '#ffb35c', '#ffe08a'] : [PINK, SUN, BLUE, ORANGE, VIOLET, GREEN];
    roadside(id === 'insel' ? 10 : 20, id === 'insel' ? 3.2 : 3, taken).forEach((p, i) => {
      const col = cols[i % cols.length];
      const o = lantern(col);
      o.position.set(p.x, p.y, p.z);
      o.rotation.y = i * 2.4;
      land.push(o);
      glows.push({ o, y: 1.05, size: 1.9, color: col, pool: 1.5 });
    });
    // Seerosen mit Kerzen auf dem großen See, auf dem kleinen nur drei (dort schwimmen die Enten)
    if (id === 'insel')
      for (const pond of BOARD.ponds ?? []) {
        const n = pond.rx * pond.rz > 5 ? 7 : 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.6;
          const k = i % 2 || n === 3 ? 0.74 : 0.36;
          const [x, z] = [pond.x + Math.cos(a) * pond.rx * k, pond.z + Math.sin(a) * pond.rz * k];
          if (distToPath(x, z) < 1 || float.some((q) => Math.hypot(q.x - x, q.z - z) < 1.3)) continue;
          const o = floater(i % 2 ? '#ff9ecb' : '#fff0f6', true);
          float.push({ o, x, z, y: PLATEAU - 0.1 });
          glows.push({ o, y: 0.3, size: 1.1, color: '#ffc36b', pool: 0, flicker: true });
        }
      }
    // Laternenboote draußen auf dem Meer
    const rng = makeRng(8);
    for (let i = 0, tries = 0; i < (id === 'insel' ? 7 : 16) && tries < 800; tries++) {
      const [x, z] = [(rng.next() - 0.5) * ext * 2.5, (rng.next() - 0.5) * ext * 2.5];
      const { d } = landAt(x, z);
      if (d < 1.22 || d > 1.9 || distToPath(x, z) < 1.7 || float.some((f) => Math.hypot(f.x - x, f.z - z) < 2.6)) continue;
      const col = cols[i % cols.length];
      const o = floater(col, false);
      float.push({ o, x, z, y: 0.05 });
      glows.push({ o, y: 0.35, size: 2.2, color: col, pool: 1.3 });
      i++;
    }
  }
  for (const f of float) f.o.position.set(f.x, f.y, f.z);
  return { land, float, glows };
}

let tex: THREE.CanvasTexture | null = null;
/** Weicher runder Lichtschein */
function glowTex() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (tex = new THREE.CanvasTexture(c));
}

/**
 * Finale: In den letzten drei Runden wird es Abend. Lichter gehen an, blaue und rote Felder leuchten,
 * weil sie jetzt doppelt zählen. Jedes Brett feiert auf seine Art.
 */
export class Finale {
  private group = new THREE.Group();
  private built = false;
  private on = false;
  /** 0 = Tag, 1 = Finale */
  k = 0;
  private mats: { mat: THREE.SpriteMaterial | THREE.MeshBasicMaterial | THREE.PointsMaterial; max: number; f: number }[] = [];
  private moves: ((t: number, dt: number, cam: THREE.Camera) => void)[] = [];
  private day: { sky: THREE.Color; hemi: THREE.Color; ground: THREE.Color; hi: number; sun: THREE.Color; si: number; at: THREE.Vector3; water: THREE.Color };
  private night: Night;

  constructor(
    private scene: THREE.Scene,
    private o: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; fog: THREE.Fog; water: Water; fx: Particles; taken: () => THREE.Vector3[]; spaceAt: (id: number) => THREE.Vector3 },
  ) {
    this.night = NIGHTS[BOARD.id] ?? NIGHTS.konfetti;
    this.day = {
      sky: (scene.background as THREE.Color).clone(),
      hemi: o.hemi.color.clone(),
      ground: o.hemi.groundColor.clone(),
      hi: o.hemi.intensity,
      sun: o.sun.color.clone(),
      si: o.sun.intensity,
      at: o.sun.position.clone(),
      water: this.waterMat.color.clone(),
    };
  }

  private get waterMat() {
    return this.o.water.mesh.material as THREE.MeshLambertMaterial;
  }

  /** Beim Beitreten mitten im Finale sofort, sonst dämmert es langsam */
  set(on: boolean, now = false) {
    this.on = on;
    if (on && !this.built) this.build();
    if (now) {
      this.k = on ? 1 : 0;
      this.apply(0);
    }
  }

  private glowMat(color: string, max: number, f = 0) {
    const mat = new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.mats.push({ mat, max, f });
    return mat;
  }

  private build() {
    this.built = true;
    const { land, float, glows } = finaleProps(this.o.taken());
    this.group.add(...land, ...float.map((f) => f.o));
    const shared = new Map<string, THREE.SpriteMaterial>();
    const pools = new Map<string, THREE.MeshBasicMaterial>();
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    glows.forEach((g, i) => {
      const key = `${g.color}${g.flicker ? i % 3 : ''}`;
      if (!shared.has(key)) shared.set(key, this.glowMat(g.color, 0.85, g.flicker ? 1 + (i % 3) : 0));
      const s = new THREE.Sprite(shared.get(key)!);
      s.scale.setScalar(g.size / g.o.scale.x);
      s.position.y = g.y;
      if (g.o.children.length === 5 && g.y > 1) s.position.x = 0.34;
      g.o.add(s);
      if (!g.pool) return;
      if (!pools.has(g.color)) {
        const mat = new THREE.MeshBasicMaterial({ map: glowTex(), color: g.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        this.mats.push({ mat, max: 0.42, f: 0 });
        pools.set(g.color, mat);
      }
      const p = new THREE.Mesh(disc, pools.get(g.color)!);
      p.scale.setScalar(g.pool / g.o.scale.x);
      p.position.y = 0.09 / g.o.scale.x;
      g.o.add(p);
    });
    float.forEach((f, i) => this.moves.push((t) => {
      f.o.position.y = f.y + Math.sin(t * 1.3 + i) * 0.04;
      f.o.rotation.set(Math.sin(t * 1.1 + i) * 0.05, i + t * 0.05, Math.cos(t * 0.9 + i) * 0.05);
    }));
    this.fieldLights();
    if (BOARD.id === 'insel') this.stars();
    else if (BOARD.id === 'torte') this.balloons();
    if (BOARD.id === 'insel') this.fireflies();
    else this.fireworks();
    this.scene.add(this.group);
  }

  /** Blaue und rote Felder zählen doppelt: Ihr Rand leuchtet und pulsiert */
  private fieldLights() {
    const ring = new THREE.RingGeometry(0.66, 0.8, 24).rotateX(-Math.PI / 2);
    for (const [type, color] of [['plus', '#6fb0ff'], ['minus', '#ff6f8f']] as const) {
      const list = BOARD.spaces.filter((s) => s.type === type);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const glow = new THREE.MeshBasicMaterial({ map: glowTex(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const a = new THREE.InstancedMesh(ring, mat, list.length);
      const b = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), glow, list.length);
      const mx = new THREE.Matrix4();
      list.forEach((s, i) => {
        const p = this.o.spaceAt(s.id);
        a.setMatrixAt(i, mx.makeTranslation(p.x, p.y + 0.015, p.z));
        b.setMatrixAt(i, mx.makeTranslation(p.x, PLATEAU + spaceLevel(BOARD, s.id) + 0.1, p.z));
      });
      a.frustumCulled = b.frustumCulled = false;
      this.mats.push({ mat, max: 0.9, f: -1 }, { mat: glow, max: 0.6, f: -1 });
      this.group.add(b, a);
    }
  }

  private points(n: number, color: string, size: number, at: (i: number) => [number, number, number]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => at(i)).flat()), 3));
    const mat = new THREE.PointsMaterial({ map: glowTex(), color, size, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const p = new THREE.Points(g, mat);
    p.frustumCulled = false;
    this.group.add(p);
    return { p, mat };
  }

  /** Sterne spiegeln sich im Wasser, ab und zu zieht eine Sternschnuppe darüber */
  private stars() {
    const rng = makeRng(5);
    const ext = BOARD.extent ?? 10;
    for (let k = 0; k < 3; k++) {
      const { mat } = this.points(70, k ? '#ffffff' : '#ffe9b0', 0.34 + k * 0.12, () => {
        for (;;) {
          const a = rng.next() * Math.PI * 2;
          const r = ext * (0.8 + rng.next() * 1.6);
          if (landAt(Math.cos(a) * r, Math.sin(a) * r).d > 1.15) return [Math.cos(a) * r, 0.2, Math.sin(a) * r];
        }
      });
      this.mats.push({ mat, max: 0.95, f: 4 + k });
    }
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: '#fff3c4', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.group.add(streak);
    this.moves.push((t) => {
      const c = Math.floor(t / 3.6);
      const u = (t / 3.6 - c) * 3.6;
      const a = c * 2.4;
      const r = ext * 1.55;
      streak.rotation.y = -a - 0.4;
      streak.position.set(Math.cos(a) * r - Math.cos(a + 0.4) * (u - 0.4) * 9, 0.6, Math.sin(a) * r - Math.sin(a + 0.4) * (u - 0.4) * 9);
      if (landAt(streak.position.x, streak.position.z).d < 1.2) streak.position.y = -5;
      (streak.material as THREE.MeshBasicMaterial).opacity = this.k * Math.max(0, 1 - Math.abs(u - 0.4) / 0.4);
    });
  }

  /** Glühwürmchen tanzen über der Wiese */
  private fireflies() {
    const rng = makeRng(17);
    const ext = BOARD.extent ?? 10;
    const n = 60;
    const home: [number, number, number][] = [];
    while (home.length < n) {
      const [x, z] = [(rng.next() - 0.5) * ext * 2, (rng.next() - 0.5) * ext * 2];
      if (landAt(x, z).d < 0.9) home.push([x, Math.max(PLATEAU, heightAt(x, z)) + 0.5 + rng.next() * 0.9, z]);
    }
    const { p, mat } = this.points(n, '#e6ff7a', 0.42, (i) => home[i]);
    this.mats.push({ mat, max: 1, f: 0 });
    this.moves.push((t) => {
      const a = p.geometry.attributes.position as THREE.BufferAttribute;
      home.forEach(([x, y, z], i) => a.setXYZ(i, x + Math.sin(t * 0.6 + i * 1.7) * 0.7, y + Math.sin(t * 1.1 + i * 2.3) * 0.3, z + Math.cos(t * 0.5 + i * 1.1) * 0.7));
      a.needsUpdate = true;
    });
  }

  /** Luftballons steigen rund um die Festwiese auf und platzen */
  private balloons() {
    const ext = BOARD.extent ?? 10;
    const rng = makeRng(41);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rng.next() * 0.3;
      let r = ext * 1.5;
      while (r > ext * 0.8 && landAt(Math.cos(a) * r, Math.sin(a) * r).d > 1.12) r -= 0.2;
      const c = CONF[i % CONF.length];
      const o = new THREE.Group();
      o.add(m(ico(0.32, 2), c, 0, 0, 0, { sy: 1.18, shadow: false, ...lit(c, 0.45) }), m(cone(0.06, 0.09, 5), c, 0, -0.4, 0, { shadow: false }), m(cyl(0.008, 0.008, 0.7, 3), '#fffaf0', 0, -0.78, 0, { shadow: false }));
      this.group.add(o);
      const off = rng.next() * 9;
      this.moves.push((t, _dt, cam) => {
        const u = ((t + off) % 9) / 9;
        // Auf der Kameraseite keine: Sie flögen vor den Feldern vorbei
        const near = (Math.cos(a) * cam.position.x + Math.sin(a) * cam.position.z) / (Math.hypot(cam.position.x, cam.position.z) || 1);
        o.position.set(Math.cos(a) * r + Math.sin(t * 0.8 + i) * 0.25, -0.6 + u * 5.6, Math.sin(a) * r + Math.cos(t * 0.7 + i) * 0.25);
        o.scale.setScalar(Math.max(0.001, (u > 0.97 ? 1 + (u - 0.97) * 14 : Math.min(1, u * 8)) * Math.max(0, Math.min(1, (0.45 - near) * 4))));
        o.visible = u < 0.985;
      });
    }
  }

  /** Feuerwerk über dem Meer, immer dort, wo die Kamera gerade hinschaut (nie vor den Feldern) */
  private fireworks() {
    const rng = makeRng(77);
    const shots: { s: THREE.Sprite; mat: THREE.SpriteMaterial; from: THREE.Vector3; at: number }[] = [];
    const sparks: { p: THREE.Points; v: Float32Array; at: number }[] = [];
    let next = 0;
    const N = 46;
    const pool = CONF.map((c) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex(), color: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.25), size: 0.85, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      p.frustumCulled = false;
      this.group.add(p);
      return p;
    });
    const dir = new THREE.Vector3();
    this.moves.push((t, _dt, cam) => {
      if (this.k > 0.7 && t > next) {
        next = t + 0.75 + rng.next() * 0.9;
        cam.getWorldDirection(dir).setY(0).normalize();
        // Schnittpunkt mit dem Meer oben im Bild suchen: weit genug vom Land
        for (let i = 0; i < 24; i++) {
          const far = 15 + rng.next() * 16;
          const side = (rng.next() - 0.5) * 22;
          const x = cam.position.x + dir.x * far - dir.z * side;
          const z = cam.position.z + dir.z * far + dir.x * side;
          // Von der Kamera aus darf hinter der Explosion nur Wasser liegen
          const k = cam.position.y / Math.max(1, cam.position.y - 3.4);
          const sea = (r: number, a: number) => landAt(cam.position.x + (x - cam.position.x) * k + Math.cos(a) * r, cam.position.z + (z - cam.position.z) * k + Math.sin(a) * r).d > 1.1;
          if (landAt(x, z).d < 1.25 || !sea(0, 0) || ![0, 1, 2, 3, 4, 5].every((q) => sea(2.8, (q / 6) * Math.PI * 2))) continue;
          const mat = new THREE.SpriteMaterial({ map: glowTex(), color: '#fff0c0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
          const s = new THREE.Sprite(mat);
          s.scale.setScalar(0.6);
          this.group.add(s);
          shots.push({ s, mat, from: new THREE.Vector3(x, 0, z), at: t });
          break;
        }
      }
      for (const q of [...shots]) {
        const u = (t - q.at) / 0.7;
        q.s.position.copy(q.from).setY(3.4 * (1 - (1 - Math.min(1, u)) ** 2));
        if (u < 1) continue;
        this.group.remove(q.s);
        q.mat.dispose();
        shots.splice(shots.indexOf(q), 1);
        const p = pool.find((o) => !sparks.some((k) => k.p === o));
        if (!p) continue;
        const v = new Float32Array(N * 3);
        const a = p.geometry.attributes.position as THREE.BufferAttribute;
        const speed = 2.6 + rng.next() * 1.4;
        for (let i = 0; i < N; i++) {
          // gleichmäßig auf einer Kugel
          const y = 1 - (2 * (i + 0.5)) / N;
          const r = Math.sqrt(1 - y * y);
          const w = i * 2.399963;
          v.set([Math.cos(w) * r * speed, y * speed, Math.sin(w) * r * speed], i * 3);
          a.setXYZ(i, q.s.position.x, q.s.position.y, q.s.position.z);
        }
        sparks.push({ p, v, at: t });
      }
      for (const q of [...sparks]) {
        const u = t - q.at;
        const a = q.p.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < N; i++) {
          a.setXYZ(i, a.getX(i) + q.v[i * 3] * _dt, a.getY(i) + q.v[i * 3 + 1] * _dt - u * 0.9 * _dt, a.getZ(i) + q.v[i * 3 + 2] * _dt);
          for (let c = 0; c < 3; c++) q.v[i * 3 + c] *= Math.exp(-_dt * 1.5);
        }
        a.needsUpdate = true;
        (q.p.material as THREE.PointsMaterial).opacity = this.k * Math.max(0, Math.min(1, 2.2 - u * 1.25));
        if (u > 1.8) sparks.splice(sparks.indexOf(q), 1);
      }
    });
  }

  private apply(t: number) {
    const { hemi, sun, fog, water } = this.o;
    const k = this.k * this.k * (3 - 2 * this.k);
    const d = this.day;
    const n = this.night;
    const c = new THREE.Color();
    (this.scene.background as THREE.Color).copy(d.sky).lerp(c.set(n.sky), k);
    fog.color.copy(d.sky).lerp(c.set(n.sky), k);
    hemi.color.copy(d.hemi).lerp(c.set(n.hemi[0]), k);
    hemi.groundColor.copy(d.ground).lerp(c.set(n.hemi[1]), k);
    hemi.intensity = d.hi + (n.hemi[2] - d.hi) * k;
    sun.color.copy(d.sun).lerp(c.set(n.sun[0]), k);
    sun.intensity = d.si + (n.sun[1] - d.si) * k;
    // Tiefe Sonne: lange Schatten
    sun.position.copy(d.at).setY(d.at.y - 5 * k);
    (water.mesh.material as THREE.MeshLambertMaterial).color.copy(d.water).lerp(c.set(n.water), k);
    this.group.visible = this.k > 0.01;
    for (const { mat, max, f } of this.mats) {
      const pulse = f === 0 ? 1 : f < 0 ? 0.72 + Math.sin(t * 3.2) * 0.28 : f > 3 ? 0.6 + Math.sin(t * (1.1 + f * 0.23) + f * 2) * 0.4 : 0.86 + Math.sin(t * 11 + f * 2) * 0.09 + Math.sin(t * 17 + f) * 0.06;
      mat.opacity = max * k * pulse;
    }
  }

  update(t: number, dt: number, cam: THREE.Camera) {
    const want = this.on ? 1 : 0;
    if (this.k === want && !want) return;
    this.k += Math.sign(want - this.k) * Math.min(Math.abs(want - this.k), dt / 3.2);
    this.apply(t);
    for (const f of this.moves) f(t, dt, cam);
  }
}
