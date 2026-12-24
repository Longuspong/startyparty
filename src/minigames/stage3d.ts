import * as THREE from 'three';

/**
 * Ein WebGL-Renderer, den die Minispiele nacheinander wiederverwenden. Ein neuer Renderer heißt
 * neuer WebGL-Kontext und alle Shader neu übersetzen: Das ist der Ruckler beim Spielstart.
 * Mit dem geteilten Renderer bleiben einmal übersetzte Shader erhalten (auch vom Vorladen im Intro).
 * Laufen mehrere Bühnen gleichzeitig (Zuschauen mit mehreren Handys, Üben), bekommen die übrigen
 * einen eigenen Renderer wie früher.
 */
let shared: THREE.WebGLRenderer | null = null;
let sharedBusy = false;
let sharedOwner: Stage3D | null = null;

function newRenderer() {
  const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  r.shadowMap.type = THREE.PCFShadowMap;
  r.domElement.className = 'mg3d';
  return r;
}

function takeRenderer(): { r: THREE.WebGLRenderer; shared: boolean } {
  if (!sharedBusy) {
    if (!shared) {
      shared = newRenderer();
      const mine = shared;
      mine.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (shared === mine) {
          shared = null;
          sharedBusy = false;
        }
        if (sharedOwner) sharedOwner.lost();
      });
    }
    sharedBusy = true;
    return { r: shared, shared: true };
  }
  return { r: newRenderer(), shared: false };
}

/** Szene aufräumen: Geometrien und Texturen freigeben (Materialien bleiben, damit ihre Shader im Cache bleiben) */
function freeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    const mats = m.material as THREE.Material | THREE.Material[] | undefined;
    if (!mats) return;
    for (const x of Array.isArray(mats) ? mats : [mats]) {
      for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose();
    }
  });
  const bg = scene.background;
  if (bg instanceof THREE.Texture) bg.dispose();
}

/**
 * Gemeinsame 3D-Bühne für alle Minispiele: Renderer, Licht, Kamera und eine
 * HTML-Ebene (HUD) für Punkte, Zeit und Knöpfe.
 */
export class Stage3D {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  private stopped = false;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Kleine Bewegungen der Kulisse (Ballon, Boote, Wolken), laufen in jedem Bild mit */
  ticks: ((t: number) => void)[] = [];
  hud: HTMLElement;
  canvas: HTMLCanvasElement;
  private raf = 0;
  private bar: HTMLElement | null = null;
  private ro: ResizeObserver;
  private onResize: ((aspect: number) => void) | null = null;
  private isShared: boolean;

  constructor(
    private root: HTMLElement,
    /** low: rückt die Szene hochkant um diesen Anteil nach unten (mehr Himmel, weniger leerer Boden)
     *  top: Platz für eine zweite Anzeigezeile, den die Szene unter den Köpfen freilässt (Pixel)
     *  pad: So viele große Tasten gibt es (siehe pad.ts). Hochkant liegen sie unten, quer in den Ecken: Die Szene bleibt daneben. */
    private o: { bg?: string; fov?: number; fog?: [number, number]; shadow?: number; top?: number; low?: number; pad?: number } = {},
  ) {
    const got = takeRenderer();
    this.renderer = got.r;
    this.isShared = got.shared;
    if (got.shared) sharedOwner = this;
    else
      this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.lost();
      });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.canvas = this.renderer.domElement;
    this.camera = new THREE.PerspectiveCamera(o.fov ?? 45, 1, 0.1, 200);
    const bg = o.bg ?? '#9fd8f5';
    this.scene.background = new THREE.Color(bg);
    if (o.fog) this.scene.fog = new THREE.Fog(bg, o.fog[0], o.fog[1]);
    this.hemi = new THREE.HemisphereLight('#e8f6ff', '#7a9a6a', 1.7);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.3);
    this.sun.position.set(-6, 14, 8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sz = o.shadow ?? 10;
    Object.assign(this.sun.shadow.camera, { left: -sz, right: sz, top: sz, bottom: -sz, near: 1, far: 50 });
    this.sun.shadow.bias = -0.0015;
    this.scene.add(this.sun);
    this.hud = document.createElement('div');
    this.hud.className = 'mghud';
    root.append(this.canvas, this.hud);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(root);
    // Leiste mit den Köpfen: Die Szene rückt darunter
    this.bar = root.parentElement?.querySelector<HTMLElement>(':scope > .mgtop') ?? null;
    if (this.bar) this.ro.observe(this.bar);
    this.resize();
  }

  /** WebGL-Kontext verloren (z. B. Handy hatte zu wenig Speicher) */
  lost() {
    if (!this.stopped) dispatchEvent(new Event('sp-gl-lost'));
  }

  /** Wird bei jeder Größenänderung mit dem Seitenverhältnis aufgerufen (Kamera anpassen) */
  fit(fn: (aspect: number) => void) {
    this.onResize = fn;
    this.resize();
  }

  /** Höhe, die oben von den Köpfen verdeckt ist (Pixel) */
  get top() {
    const tall = this.root.clientHeight > this.root.clientWidth;
    return this.bar ? this.bar.offsetHeight + (tall ? (this.o.top ?? 0) : 0) : 0;
  }

  private resize() {
    const w = this.root.clientWidth || 1;
    const h = this.root.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    const foot = this.o.pad && h > w ? Math.min(h * 0.24, 150) + 26 : 0;
    const free = Math.max(h * 0.4, h - this.top - foot);
    // Quer: eine Taste links unten, die zweite rechts unten
    const wing = this.o.pad && h <= w ? Math.min(w * 0.24, 230) : 0;
    const wide = w - wing * Math.min(2, this.o.pad ?? 0);
    this.camera.aspect = wide / free;
    this.camera.setViewOffset(wide, free, -wing, free + foot - h - (w < free * 0.9 ? (this.o.low ?? 0) * free : 0), w, h);
    this.onResize?.(wide / free);
    this.camera.updateProjectionMatrix();
  }

  /** Abstand, damit ein Bereich der Breite w und Tiefe d ganz ins Bild passt */
  fitDistance(w: number, d: number) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return Math.max(w / 2 / (tanV * this.camera.aspect), d / 2 / tanV);
  }

  /**
   * Einmal alles (auch Verstecktes wie Eisblöcke) zeichnen, damit das Handy alle Shader vorab übersetzt.
   * Sonst ruckelt es in dem Moment, in dem so ein Teil zum ersten Mal auftaucht.
   */
  private warm() {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    const probe = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshLambertMaterial());
    probe.position.set(0, -50, 0);
    this.scene.add(probe);
    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      /* egal */
    }
    this.scene.remove(probe);
    for (const o of hidden) o.visible = false;
  }

  start(fn: (dt: number, t: number) => void) {
    this.warm();
    let last = performance.now();
    const t0 = last;
    // Automatische Qualität: Wenn das Handy länger ruckelt, Auflösung (und zuletzt Schatten) senken
    let slow = 0;
    let frames = 0;
    const f = (now: number) => {
      this.raf = requestAnimationFrame(f);
      const raw = (now - last) / 1000;
      const dt = Math.min(0.05, raw);
      last = now;
      if (++frames > 30 && raw < 0.5) {
        slow = slow * 0.97 + (raw > 0.024 ? 1 : 0) * 0.03;
        if (slow > 0.5) {
          slow = 0;
          frames = 0;
          this.degrade();
        }
      }
      fn(dt, (now - t0) / 1000);
      for (const f of this.ticks) f((now - t0) / 1000);
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(f);
  }

  private pr = Math.min(devicePixelRatio, 2);
  private degrade() {
    if (this.pr > 1) {
      this.pr = Math.max(1, this.pr - 0.35);
      this.renderer.setPixelRatio(this.pr);
      this.resize();
    } else if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
      });
    }
  }

  stop() {
    if (this.stopped) return;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.stopped = true;
    this.canvas.remove();
    this.hud.remove();
    if (this.isShared) {
      // Renderer behalten (mit seinen übersetzten Shadern), nur die Szene freigeben
      freeScene(this.scene);
      this.sun.shadow.map?.dispose();
      this.renderer.renderLists.dispose();
      if (sharedOwner === this) sharedOwner = null;
      if (shared === this.renderer) sharedBusy = false;
      return;
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Kleine Partikel (Konfetti, Spritzer, Eissplitter) */
export class Particles {
  group = new THREE.Group();
  private items: { m: THREE.Mesh; v: THREE.Vector3; life: number; spin: THREE.Vector3; g: number }[] = [];
  private geo = new THREE.BoxGeometry(0.12, 0.12, 0.03);
  /** Materialien je Farbe wiederverwenden: neu anlegen und wegwerfen zwingt das Handy, den Shader neu zu übersetzen (Ruckler) */
  private mats = new Map<string, THREE.MeshLambertMaterial>();
  private mat(c: string) {
    let m = this.mats.get(c);
    if (!m) this.mats.set(c, (m = new THREE.MeshLambertMaterial({ color: c })));
    return m;
  }

  burst(at: THREE.Vector3, colors: string[], n = 24, speed = 4, gravity = 9, size = 1) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.geo, this.mat(colors[i % colors.length]));
      m.scale.setScalar(size);
      m.position.copy(at);
      const a = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 0.9;
      const v = new THREE.Vector3(Math.cos(a) * (1 - up * 0.5), up, Math.sin(a) * (1 - up * 0.5)).multiplyScalar(speed * (0.5 + Math.random() * 0.7));
      this.items.push({ m, v, life: 1.2 + Math.random() * 0.8, spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, 0), g: gravity });
      this.group.add(m);
    }
  }

  update(dt: number) {
    for (const p of this.items) {
      p.life -= dt;
      p.v.y -= p.g * dt;
      p.v.multiplyScalar(Math.exp(-dt * 1.2));
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.spin.x * dt;
      p.m.rotation.y += p.spin.y * dt;
      if (p.life < 0.3) p.m.scale.multiplyScalar(0.9);
    }
    if (this.items.some((q) => q.life <= 0)) {
      for (const p of this.items) if (p.life <= 0) this.group.remove(p.m);
      this.items = this.items.filter((q) => q.life > 0);
    }
  }
}
