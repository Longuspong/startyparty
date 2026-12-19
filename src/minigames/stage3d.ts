import * as THREE from 'three';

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
  hud: HTMLElement;
  canvas: HTMLCanvasElement;
  private raf = 0;
  private ro: ResizeObserver;
  private onResize: ((aspect: number) => void) | null = null;

  constructor(
    private root: HTMLElement,
    o: { bg?: string; fov?: number; fog?: [number, number]; shadow?: number } = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!this.stopped) dispatchEvent(new Event('sp-gl-lost'));
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'mg3d';
    this.camera = new THREE.PerspectiveCamera(o.fov ?? 45, 1, 0.1, 200);
    const bg = o.bg ?? '#9fd8f5';
    this.scene.background = new THREE.Color(bg);
    if (o.fog) this.scene.fog = new THREE.Fog(bg, o.fog[0], o.fog[1]);
    this.scene.add(new THREE.HemisphereLight('#e8f6ff', '#7a9a6a', 1.7));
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
    this.resize();
  }

  /** Wird bei jeder Größenänderung mit dem Seitenverhältnis aufgerufen (Kamera anpassen) */
  fit(fn: (aspect: number) => void) {
    this.onResize = fn;
    this.resize();
  }

  private resize() {
    const w = this.root.clientWidth || 1;
    const h = this.root.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.onResize?.(w / h);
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
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.renderer.dispose();
    this.stopped = true;
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.hud.remove();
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
