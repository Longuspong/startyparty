import * as THREE from 'three';
import { CONF, INK, PINK, SUN, VIOLET, bake, bow, box, cyl, ico, lit, m, rnd, shape } from './kit';

export type Mood = 'happy' | 'talk' | 'wink' | 'wow' | 'sad' | 'sly' | 'laugh' | 'sleepy';
export type Pose = 'hello' | 'show' | 'point' | 'mic' | 'shrug' | 'cheer' | 'rest';

/** Handform: geschlossen, Zeigefinger oder Daumen hoch (nie mehr Finger auf einmal, das wirkt künstlich) */
type Grip = 'fist' | 'index' | 'thumb';
const GRIPS: Grip[] = ['fist', 'index', 'thumb'];
/** Handschuh: x, y, z, Drehung und Handform */
type Hand = [number, number, number, number, Grip];
const POSE: Record<Pose, { l: Hand; r: Hand; lean?: number }> = {
  hello: { l: [-0.96, 0.56, 0.3, 0.3, 'fist'], r: [1.04, 1.3, 0.3, -0.05, 'thumb'] },
  show: { l: [-1.02, 1.12, 0.35, 0.75, 'index'], r: [0.92, 0.52, 0.35, -0.3, 'fist'], lean: 0.08 },
  point: { l: [-0.92, 0.5, 0.4, 0.2, 'fist'], r: [0.98, 1.02, 0.4, -1.1, 'index'], lean: -0.06 },
  mic: { l: [-1.02, 0.92, 0.3, 0.2, 'index'], r: [0.56, 0.36, 0.95, -0.15, 'fist'] },
  shrug: { l: [-1.08, 0.8, 0.25, 1.1, 'fist'], r: [1.08, 0.8, 0.25, -1.1, 'fist'] },
  cheer: { l: [-1.0, 1.5, 0.2, 0.05, 'thumb'], r: [1.0, 1.5, 0.2, -0.05, 'thumb'] },
  rest: { l: [-0.9, 0.38, 0.3, 0.15, 'fist'], r: [0.9, 0.38, 0.3, -0.15, 'fist'] },
};
const MOODS: Mood[] = ['happy', 'talk', 'wink', 'wow', 'sad', 'sly', 'laugh', 'sleepy'];

/** Körper: Ellipsoid um (0, CY, 0) */
const [RX, RY, RZ, CY] = [0.7, 0.68, 0.62, 0.86];
/** Tiefe der Vorderseite an der Stelle (x, y) */
const front = (x: number, y: number) => RZ * Math.sqrt(Math.max(0, 1 - (x / RX) ** 2 - ((y - CY) / RY) ** 2));

/** Papierschnipsel in vier Formen */
function flakeGeo(kind: number, s: number) {
  if (kind === 0) return box(s, s, 0.022);
  if (kind === 1) return box(s * 0.62, s * 1.25, 0.022);
  const g = cyl(s * (kind === 2 ? 0.56 : 0.66), s * (kind === 2 ? 0.56 : 0.66), 0.022, kind === 2 ? 7 : 3);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Rechter Handschuh (der linke ist gespiegelt); der Körper liegt links davon */
function glove(grip: Grip) {
  const g = new THREE.Group();
  const e = lit('#ffffff', 0.22);
  const finger = (r: number, len: number, x: number, y: number, z: number, rz: number) => g.add(m(new THREE.CapsuleGeometry(r, len, 3, 8), '#ffffff', x, y, z, { rz, ...e }));
  if (grip === 'thumb') {
    // Faust von der Seite: Manschette zum Körper hin, vier eingerollte Finger übereinander, Daumen nach oben
    g.add(m(ico(0.165, 2), '#ffffff', 0, 0, 0, { sx: 1.06, sz: 0.8, ...e }), m(cyl(0.12, 0.135, 0.09, 8), VIOLET, -0.185, -0.03, 0, { rz: Math.PI / 2 }));
    for (let i = 0; i < 4; i++) finger(0.041, 0.1, 0.045 - i * 0.006, 0.09 - i * 0.068, 0.125 - Math.abs(i - 1.3) * 0.012, Math.PI / 2);
    finger(0.062, 0.14, -0.035, 0.225, 0.02, 0.1);
    return g;
  }
  g.add(m(ico(0.165, 2), '#ffffff', 0, 0, 0, { sy: 1.04, sz: 0.8, ...e }), m(cyl(0.115, 0.135, 0.09, 8), VIOLET, 0, -0.18, 0));
  // Eingerollte Finger, der Daumen liegt darüber
  for (let i = grip === 'index' ? 1 : 0; i < 4; i++) finger(0.04, 0.09, -0.075 + i * 0.066, 0.045 - Math.abs(i - 1.2) * 0.014, 0.125 - Math.abs(i - 1.5) * 0.012, 0);
  finger(0.044, 0.09, -0.06, -0.045, 0.16, 1.15);
  if (grip === 'index') finger(0.055, 0.17, -0.03, 0.24, 0.02, 0);
  return g;
}

/** Bogenförmiger Mund */
function lips(w: number, up: number, down: number) {
  const p: [number, number][] = [];
  for (let i = 0; i <= 10; i++) p.push([-w + (2 * w * i) / 10, (up * 4 * i * (10 - i)) / 100]);
  for (let i = 9; i > 0; i--) p.push([-w + (2 * w * i) / 10, -down * Math.pow((4 * i * (10 - i)) / 100, 0.6)]);
  return p;
}

interface Face {
  g: THREE.Group;
  /** Offene Augen (beim Blinzeln weg) und zugekniffene */
  open: THREE.Group;
  shut: THREE.Group;
  pupils: THREE.Group;
  mouth: THREE.Group;
}

const [EY, MY, DX] = [1.0, 0.68, 0.2];

function buildFace(mood: Mood): Face {
  const g = new THREE.Group();
  const open = new THREE.Group();
  const shut = new THREE.Group();
  const pupils = new THREE.Group();
  const mouth = new THREE.Group();
  const flat = { shadow: false };
  const arcEye = (to: THREE.Group, x: number, up: boolean) => {
    const t = m(new THREE.TorusGeometry(0.1, 0.03, 5, 9, Math.PI), INK, x, EY - (up ? 0.03 : 0), front(x, EY) + 0.09, { ...flat, rz: up ? 0 : Math.PI });
    to.add(t);
  };
  for (const s of [-1, 1]) {
    const x = s * DX;
    if (mood === 'laugh' || (mood === 'wink' && s === 1)) {
      arcEye(g, x, true);
      continue;
    }
    arcEye(shut, x, false);
    const big = mood === 'wow' ? 1.2 : 1;
    const z = front(x, EY);
    open.add(m(ico(0.16 * big, 2), '#ffffff', x, EY, z + 0.02, { ...flat, sz: 0.62, sy: 1.16, ...lit('#ffffff', 0.35) }));
    const lx = mood === 'sly' ? 0.05 : mood === 'sad' ? 0 : -0.012 * s;
    const ly = mood === 'sad' ? 0.05 : mood === 'sly' ? -0.01 : mood === 'sleepy' ? -0.05 : 0.01;
    pupils.add(
      m(ico(mood === 'wow' ? 0.06 : 0.082), INK, x + lx, EY + ly, z + 0.105 * big, { ...flat, sz: 0.5, sy: 1.15 }),
      m(box(0.036, 0.036, 0.02), '#ffffff', x + lx + 0.03, EY + ly + 0.045, z + 0.15 * big, { ...flat, ...lit('#ffffff', 0.6) }),
    );
    if (mood === 'sleepy' || mood === 'sly') open.add(m(ico(0.172, 2), PINK, x, EY + (mood === 'sleepy' ? 0.1 : 0.14), z + 0.025, { ...flat, sz: 0.7, sy: 0.72 }));
  }
  open.add(pupils);
  // Augenbrauen
  const by = EY + (mood === 'wow' ? 0.31 : mood === 'laugh' ? 0.2 : 0.245);
  const tilt: Record<Mood, [number, number]> = { happy: [0.16, 0.16], talk: [0.05, 0.3], wink: [0.25, 0], wow: [0.22, 0.22], sad: [0.42, 0.42], sly: [-0.38, 0.25], laugh: [0.2, 0.2], sleepy: [0.08, 0.08] };
  [-1, 1].forEach((s, i) => {
    const y = by + (s === 1 && mood === 'sly' ? 0.06 : 0) + (s === 1 && mood === 'talk' ? 0.05 : 0);
    g.add(m(box(0.2, 0.05, 0.05), INK, s * DX * 1.08, y, front(s * DX, Math.min(y, CY + 0.42)) + 0.1, { ...flat, rz: -s * tilt[mood][i] }));
  });
  // Mund: eigener Ursprung in der Mitte, damit er beim Reden auf und zu gehen kann
  const mz = front(0, MY) + 0.035;
  mouth.position.set(0, MY, mz);
  const put = (pts: [number, number][], c: string, dz = 0, y = 0) => mouth.add(m(shape(pts, 0.03), c, 0, y, dz, flat));
  if (mood === 'happy' || mood === 'wink' || mood === 'talk') {
    const w = mood === 'talk' ? 0.17 : 0.24;
    put(lips(w, -0.03, mood === 'talk' ? 0.2 : 0.19), '#5a1230');
    put(lips(w * 0.62, 0, 0.07), '#ff7f9f', 0.012, mood === 'talk' ? -0.125 : -0.115);
    put([[-w * 0.72, -0.02], [w * 0.72, -0.02], [w * 0.6, -0.065], [-w * 0.6, -0.065]], '#ffffff', 0.016, -0.008);
  } else if (mood === 'laugh') {
    put(lips(0.29, -0.02, 0.29), '#5a1230', 0, 0.05);
    put(lips(0.18, 0.02, 0.09), '#ff7f9f', 0.012, -0.13);
    put([[-0.22, -0.02], [0.22, -0.02], [0.19, -0.075], [-0.19, -0.075]], '#ffffff', 0.016, 0.045);
  } else if (mood === 'wow') put(lips(0.1, 0.12, 0.13), '#5a1230', 0, -0.02);
  else if (mood === 'sad') mouth.add(m(new THREE.TorusGeometry(0.13, 0.028, 5, 10, Math.PI), INK, 0, -0.1, 0.03, flat));
  else if (mood === 'sly') {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.16, -0.03, 0), new THREE.Vector3(0, -0.05, 0.02), new THREE.Vector3(0.2, 0.07, -0.03)]);
    mouth.add(m(new THREE.TubeGeometry(c, 10, 0.028, 5), INK, 0, 0, 0.04, flat));
  } else mouth.add(m(new THREE.CapsuleGeometry(0.026, 0.12, 2, 5), INK, 0, 0, 0.03, { ...flat, rz: Math.PI / 2 }));
  g.add(open, shut, mouth);
  return { g, open, shut, pupils, mouth };
}

function topHat() {
  const g = new THREE.Group();
  g.add(
    m(cyl(0.44, 0.46, 0.06), VIOLET),
    m(cyl(0.33, 0.27, 0.5), VIOLET, 0, 0.27, 0),
    m(cyl(0.287, 0.278, 0.11), SUN, 0, 0.09, 0, lit(SUN, 0.12)),
    m(new THREE.OctahedronGeometry(0.1), '#ffffff', 0.12, 0.1, 0.28, { sz: 0.4, ...lit('#ffffff', 0.3) }),
  );
  return bake(g);
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Mister Konfetti: eine Kugel aus rund 600 Papierschnipseln mit Zylinder, Fliege und Handschuhen.
 * Füße hat er keine: Er schwebt. Er atmet, blinzelt, schaut umher, bewegt beim Reden den Mund und verliert dabei Konfetti.
 */
export class Konfetti {
  group = new THREE.Group();
  mood: Mood = 'happy';
  pose: Pose = 'hello';
  /** Spricht gerade (Mund geht auf und zu) */
  talking = false;
  private body = new THREE.Group();
  private faces = {} as Record<Mood, Face>;
  private hat = topHat();
  private hands: Record<'l' | 'r', { g: THREE.Group; grips: Record<Grip, THREE.Object3D>; now: Grip; pop: number }>;
  private micro: THREE.Group;
  private bits: { o: THREE.Mesh; v: THREE.Vector3; spin: number; life: number }[] = [];
  private blinkAt = 2;
  private hopT = 1;
  private shed = 0;
  private hatY = 0;
  private r = rnd(7);

  constructor() {
    const { body, r } = this;
    this.group.add(body);
    body.position.y = 0.07;
    body.add(m(ico(1, 3), '#ffe2a6', 0, CY, 0, { sx: RX * 0.985, sy: RY * 0.985, sz: RZ * 0.985, ...lit('#ffd28a', 0.2) }));
    this.flakes();
    for (const k of MOODS) {
      const f = (this.faces[k] = buildFace(k));
      f.g.visible = k === this.mood;
      body.add(f.g);
    }
    for (const s of [-1, 1]) body.add(m(cyl(0.085, 0.085, 0.03, 8), '#ff8fab', s * 0.36, 0.79, front(s * 0.36, 0.79) + 0.015, { rx: Math.PI / 2, rz: -s * 0.75, shadow: false }));
    this.hat.position.set(0.12, CY + RY * 1.04, 0.02);
    this.hat.rotation.z = -0.2;
    body.add(this.hat);
    const b = bake(bow(PINK, 1.35));
    b.position.set(0, 0.36, front(0, 0.38) + 0.17);
    body.add(b);
    const hand = (k: 'l' | 'r') => {
      const w = new THREE.Group();
      const [x, y, z, a, now] = POSE[this.pose][k];
      const grips = {} as Record<Grip, THREE.Object3D>;
      for (const q of GRIPS) {
        const o = (grips[q] = bake(glove(q)));
        o.visible = q === now;
        w.add(o);
      }
      w.position.set(x, y, z);
      w.rotation.z = a;
      this.group.add(w);
      return { g: w, grips, now, pop: 1 };
    };
    this.hands = { l: hand('l'), r: hand('r') };
    this.micro = new THREE.Group();
    this.micro.add(m(cyl(0.05, 0.035, 0.42, 7), INK), m(ico(0.12), '#c9ccd8', 0, 0.27, 0), m(cyl(0.075, 0.075, 0.05, 8), SUN, 0, 0.17, 0));
    this.micro.rotation.set(-0.3, 0, 0.6);
    this.group.add(this.micro);
    // Vorrat an Schnipseln, die beim Lachen und Hüpfen herunterfallen
    const geos = [0, 1, 2].map((k) => flakeGeo(k, 0.13));
    for (let i = 0; i < 18; i++) {
      const c = CONF[i % CONF.length];
      const o = m(geos[i % 3], c, 0, -9, 0, { shadow: false, ...lit(c, 0.2) });
      o.visible = false;
      this.group.add(o);
      this.bits.push({ o, v: new THREE.Vector3(), spin: 3 + r() * 6, life: 0 });
    }
  }

  /** Schnipsel als vier Instanz-Netze: 600 Stück, aber nur vier Zeichenaufrufe */
  private flakes() {
    const { r } = this;
    const N = 640;
    const lists: { mx: THREE.Matrix4; c: THREE.Color }[][] = [[], [], [], []];
    const zAxis = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N;
      const a = i * 2.39996;
      const q = Math.sqrt(1 - y * y);
      const n = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      const px = n.x * RX;
      const py = CY + n.y * RY;
      // Gesicht und Fliege bleiben frei
      if (n.z > 0) {
        const f = Math.pow(Math.abs(px / 0.47), 2.4) + Math.pow(Math.abs((py - 0.87) / 0.385), 2.4) + (r() - 0.5) * 0.3;
        if (f < 1 || (Math.abs(px) < 0.36 && py < 0.5)) continue;
      }
      const nn = new THREE.Vector3(n.x / RX, n.y / RY, n.z / RZ).normalize();
      const at = new THREE.Vector3(px, py, n.z * RZ).addScaledVector(nn, 0.02 + r() * 0.15);
      const dir = new THREE.Vector3(nn.x + (r() - 0.5) * 1.5, nn.y + 0.1 + (r() - 0.5) * 1.5, nn.z + (r() - 0.5) * 1.1).normalize();
      const rot = new THREE.Quaternion().setFromUnitVectors(zAxis, dir).multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, r() * 6.3));
      const sc = 0.8 + r() * 0.5;
      lists[Math.floor(r() * 4)].push({ mx: new THREE.Matrix4().compose(at, rot, new THREE.Vector3(sc, sc, sc)), c: new THREE.Color(CONF[Math.floor(r() * 6)]).multiplyScalar(1.18) });
    }
    const mt = new THREE.MeshLambertMaterial({ flatShading: true });
    lists.forEach((l, k) => {
      const im = new THREE.InstancedMesh(flakeGeo(k, 0.165), mt, l.length);
      l.forEach((e, i) => {
        im.setMatrixAt(i, e.mx);
        im.setColorAt(i, e.c);
      });
      im.castShadow = im.receiveShadow = true;
      this.body.add(im);
    });
  }

  /** Kleiner Hüpfer, z. B. wenn ein neuer Spruch kommt */
  hop() {
    this.hopT = 0;
  }

  update(dt: number, t: number) {
    // Laune und Mund
    for (const k of MOODS) this.faces[k].g.visible = k === this.mood;
    const f = this.faces[this.mood];
    // Redet: Silben statt gleichmäßigem Auf und Zu
    const syl = Math.abs(Math.sin(t * 13)) * (0.55 + 0.45 * Math.sin(t * 5.3 + 1));
    const wide = this.mood === 'sad' || this.mood === 'sly' || this.mood === 'sleepy';
    f.mouth.scale.set(wide && this.talking ? 1 + syl * 0.15 : 1, this.talking ? (wide ? 1 + syl * 1.2 : 0.3 + syl * 0.95) : 1, 1);
    // Blinzeln und Blicke
    if (t > this.blinkAt + 0.14) this.blinkAt = t + 1.8 + this.r() * 3.2;
    const shut = t > this.blinkAt;
    f.open.visible = !shut;
    f.shut.visible = shut;
    f.pupils.position.set(Math.sin(t * 0.7) * 0.02, Math.sin(t * 0.43 + 2) * 0.012, 0);

    // Atmen, wippen, hüpfen (mit Quetschen beim Landen)
    this.hopT = Math.min(1, this.hopT + dt / 0.5);
    const h = this.hopT;
    const jump = h < 1 ? Math.sin(Math.min(1, h / 0.7) * Math.PI) * 0.28 : 0;
    const land = h > 0.7 && h < 1 ? Math.sin(((h - 0.7) / 0.3) * Math.PI) * 0.1 : 0;
    const laugh = this.mood === 'laugh' ? Math.abs(Math.sin(t * 9)) * 0.05 : 0;
    const breath = Math.sin(t * 2.2) * 0.012;
    // Keine Füße: Er schwebt und schaukelt dabei leicht
    const float = Math.sin(t * 1.7) * 0.045;
    this.group.position.y = jump + float;
    this.body.scale.set(1 - breath + land, 1 + breath - land + laugh * 0.4, 1 - breath + land);
    this.body.position.y = 0.07 + laugh;
    this.body.rotation.z = lerp(this.body.rotation.z, (POSE[this.pose].lean ?? 0) + Math.sin(t * 1.4) * 0.025 + (this.talking ? Math.sin(t * 6) * 0.03 : 0), Math.min(1, dt * 8));

    // Hut: springt hoch, wenn er erschrickt
    this.hatY = lerp(this.hatY, this.mood === 'wow' ? 0.32 + Math.sin(t * 7) * 0.03 : jump * 0.35, Math.min(1, dt * 12));
    this.hat.position.y = CY + RY * 1.04 + this.hatY;
    this.hat.rotation.z = -0.2 + (this.mood === 'wow' ? Math.sin(t * 6) * 0.08 : Math.sin(t * 1.4 + 0.5) * 0.02);

    // Handschuhe
    for (const k of ['l', 'r'] as const) {
      const [x, y, z, a, grip] = POSE[this.pose][k];
      const s = k === 'l' ? -1 : 1;
      const hd = this.hands[k];
      const o = hd.g;
      // Neue Handform: mit einem kleinen Plopp
      if (hd.now !== grip) {
        hd.grips[hd.now].visible = false;
        hd.grips[grip].visible = true;
        hd.now = grip;
        hd.pop = 0;
      }
      hd.pop = Math.min(1, hd.pop + dt * 5);
      const size = 1.12 * (1 + Math.sin(hd.pop * Math.PI) * 0.18);
      o.scale.set(size * s, size, size);
      const e = Math.min(1, dt * 9);
      const gest = this.talking ? 0.07 : 0.025;
      const wave = this.pose === 'hello' && k === 'r' ? Math.sin(t * 5) * 0.14 : this.pose === 'cheer' ? Math.sin(t * 8 + s) * 0.14 : 0;
      o.position.set(lerp(o.position.x, x + Math.sin(t * 3.1 + s) * gest * 0.6, e), lerp(o.position.y, y + jump * 0.4 + Math.sin(t * 3.7 + s * 1.3) * gest, e), lerp(o.position.z, z, e));
      o.rotation.z = lerp(o.rotation.z, a + wave, e);
    }
    this.micro.visible = this.pose === 'mic';
    const rh = this.hands.r.g.position;
    this.micro.position.set(rh.x - 0.03, rh.y + 0.12, rh.z + 0.12);

    // Er verliert beim Reden, Lachen und Hüpfen ein paar Schnipsel
    this.shed -= dt * (h < 1 ? 14 : this.mood === 'laugh' ? 5 : this.talking ? 2 : 0.35);
    if (this.shed < 0) {
      this.shed = 0.6 + this.r() * 0.5;
      const b = this.bits.find((q) => q.life <= 0);
      if (b) {
        const an = this.r() * Math.PI * 2;
        b.life = 1.5;
        b.o.visible = true;
        b.o.position.set(Math.cos(an) * 0.75, CY + 0.2 + this.r() * 0.6, Math.sin(an) * 0.5 + 0.2);
        b.v.set(Math.cos(an) * 0.5, 0.9 + this.r() * 0.6, 0.2);
      }
    }
    for (const b of this.bits) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.v.y -= dt * 3;
      b.v.multiplyScalar(Math.exp(-dt * 1.6));
      b.o.position.addScaledVector(b.v, dt);
      b.o.position.x += Math.sin(t * 5 + b.spin) * dt * 0.25;
      b.o.rotation.set(t * b.spin, t * b.spin * 0.7, 0);
      b.o.scale.setScalar(Math.min(1, b.life * 3));
      if (b.life <= 0) b.o.visible = false;
    }
  }
}
