import * as THREE from 'three';
import { BOARD } from '../core/board';
import { CHAR_BY_ID } from '../core/chars';
import type { GameState } from '../core/types';
import { buildChar, buildDie, buildSpace, buildStone, buildTrophy, dieFaceNormal } from './pieces';
import { PLATEAU, Water, buildDecor, buildPond, buildTerrain, mesh, textSprite, wx, wz } from './world';

const OFFS: [number, number][][] = [
  [[0, 0]],
  [[-0.32, 0], [0.32, 0]],
  [[-0.34, 0.15], [0.34, 0.15], [0, -0.3]],
  [[-0.34, 0.2], [0.34, 0.2], [-0.34, -0.3], [0.34, -0.3]],
];

interface Tok {
  obj: THREE.Group;
  body: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  start: number;
  dur: number;
  h: number;
  facing: number;
  key: string;
}

const spacePos = (id: number) => new THREE.Vector3(wx(BOARD.spaces[id].x), PLATEAU + 0.3, wz(BOARD.spaces[id].y));
const CAM_DIR = new THREE.Vector3(0, 1.3, 1).normalize();

export class BoardView3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private water: Water;
  private clouds: THREE.Object3D[] = [];
  private tokens = new Map<string, Tok>();
  private trophy: THREE.Group;
  private trophyTo = new THREE.Vector3();
  private ring: THREE.Mesh;
  private dice: THREE.Mesh[] = [];
  private diceMax = 6;
  private diceTarget: THREE.Quaternion[] | null = null;
  private stepSprite: THREE.Sprite | null = null;
  private stepVal = -1;
  private choices = new THREE.Group();
  private raf = 0;
  private ro: ResizeObserver;
  private paused = false;
  private overview = false;
  private camLook = new THREE.Vector3(0, 0, 0);
  private last = performance.now();
  private time = 0;
  private meId: string | null = null;
  private wrap: HTMLElement;
  private mapBtn: HTMLButtonElement;
  onChoose: ((to: number) => void) | null = null;

  constructor(parent: HTMLElement) {
    this.wrap = parent;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'board3d';
    parent.append(this.renderer.domElement);

    this.mapBtn = document.createElement('button');
    this.mapBtn.className = 'mapbtn';
    this.mapBtn.textContent = 'Übersicht';
    this.mapBtn.addEventListener('click', () => {
      this.overview = !this.overview;
      this.mapBtn.textContent = this.overview ? 'Nah ran' : 'Übersicht';
    });
    parent.append(this.mapBtn);

    const sc = this.scene;
    sc.background = new THREE.Color('#9fd8f5');
    sc.fog = new THREE.Fog('#9fd8f5', 30, 70);
    sc.add(new THREE.HemisphereLight('#dff3ff', '#6aa05a', 1.6));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
    sun.position.set(-8, 16, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
    sun.shadow.bias = -0.0015;
    sc.add(sun);

    this.water = new Water();
    sc.add(this.water.mesh, buildTerrain(), buildPond());
    const decor = buildDecor();
    decor.children.forEach((c) => c.userData.cloud && this.clouds.push(c));
    sc.add(decor);

    // Wegsteine und Felder
    for (const s of BOARD.spaces) {
      for (const n of s.next) {
        const a = spacePos(s.id);
        const b = spacePos(n);
        const len = a.distanceTo(b);
        const steps = Math.floor((len - 1.2) / 0.5);
        for (let i = 1; i <= steps; i++) {
          const st = buildStone();
          st.position.lerpVectors(a, b, 0.6 / len + ((len - 1.2) / len) * (i / (steps + 1)));
          st.position.y = PLATEAU;
          st.rotation.y = i;
          sc.add(st);
        }
      }
      const sp = buildSpace(s.type);
      sp.position.set(wx(s.x), PLATEAU - 0.05, wz(s.y));
      sc.add(sp);
    }

    this.trophy = buildTrophy();
    sc.add(this.trophy);
    this.ring = mesh(new THREE.TorusGeometry(0.62, 0.06, 4, 16), '#ffd166', false, { emissive: '#7a5a00' });
    this.ring.rotation.x = -Math.PI / 2;
    sc.add(this.ring, this.choices);

    this.renderer.domElement.addEventListener('pointerdown', (e) => this.pick(e));
    // Für automatische Tests: ?debug macht die Figurenhöhen auslesbar
    if (location.search.includes('debug')) (window as unknown as { __tok: () => unknown[] }).__tok = () => [...this.tokens.entries()].map(([id, t]) => ({ id, y: t.obj.position.y, ground: t.to.y, x: t.obj.position.x, z: t.obj.position.z, t: t.t, h: t.h, dur: t.dur }));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(parent);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.mapBtn.remove();
  }

  setPaused(p: boolean) {
    this.paused = p;
  }

  private resize() {
    const w = this.wrap.clientWidth || 1;
    const h = this.wrap.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.mapBtn.hidden = w / h >= 1.15 || w >= 700;
  }

  // ---------- Zustand übernehmen ----------

  update(s: GameState, me: string | null) {
    this.meId = me;
    const ph = s.phase;
    const active = 'pid' in ph ? ph.pid : null;

    this.trophyTo.copy(spacePos(s.trophyAt));
    if (this.trophy.position.lengthSq() === 0) this.trophy.position.copy(this.trophyTo);

    // Figuren
    const bySpace = new Map<number, string[]>();
    for (const id of s.order) {
      const p = s.players[id];
      if (!bySpace.has(p.pos)) bySpace.set(p.pos, []);
      bySpace.get(p.pos)!.push(id);
    }
    for (const [pos, ids] of bySpace) {
      const base = spacePos(pos);
      ids.forEach((id, i) => {
        const [ox, oz] = ids.length > 1 ? OFFS[Math.min(3, ids.length - 1)][i] : [0, 0];
        const target = base.clone().add(new THREE.Vector3(ox, 0, oz));
        const tok = this.token(id, s);
        if (tok.to.distanceTo(target) > 0.01) {
          const dist = Math.hypot(tok.obj.position.x - target.x, tok.obj.position.z - target.z);
          // Start immer am Boden, nie mitten in der Luft (sonst schrauben sich Sprünge hoch)
          tok.from.set(tok.obj.position.x, target.y, tok.obj.position.z);
          tok.to.copy(target);
          tok.t = 0;
          tok.start = performance.now();
          // Ein normaler Zug-Schritt ist immer ein kleiner Hüpfer, egal wie weit die Felder auseinander liegen.
          // Nur Sprünge außerhalb des Laufens (Kanone, Platztausch) werden ein Flugbogen.
          const walking = (ph.k === 'move' || ph.k === 'branch' || ph.k === 'trophy') && ph.pid === id;
          if (walking && dist > 0.8) {
            tok.dur = 0.42;
            tok.h = 0.4;
          } else if (dist < 1.6) {
            // Zusammenrücken auf einem Feld: nur rutschen
            tok.dur = 0.3;
            tok.h = 0.05;
          } else {
            tok.dur = Math.min(1.8, 0.8 + dist * 0.07);
            tok.h = Math.min(2.2, 0.6 + dist * 0.12);
          }
          if (dist > 0.05) tok.facing = Math.atan2(target.x - tok.from.x, target.z - tok.from.z);
        }
      });
    }
    for (const [id, t] of this.tokens)
      if (!s.players[id]) {
        this.scene.remove(t.obj);
        this.tokens.delete(id);
      }
    this.ring.visible = !!active && ['turn', 'roll', 'move', 'branch', 'trophy', 'event'].includes(ph.k);
    this.ring.userData.pid = active;

    // Würfel
    if (ph.k === 'roll') {
      if (!this.dice.length || this.diceMax !== ph.max || this.dice.length !== ph.dice) this.makeDice(ph.dice, ph.max);
      if (ph.value != null && !this.diceTarget) {
        const vals = ph.dice === 2 ? [Math.ceil(ph.value / 2), ph.value - Math.ceil(ph.value / 2)] : [ph.value];
        this.diceTarget = this.dice.map((d, i) => {
          const toCam = this.camera.position.clone().sub(d.position).normalize();
          return new THREE.Quaternion().setFromUnitVectors(dieFaceNormal(vals[i], ph.max), toCam);
        });
      }
    } else if (this.dice.length) {
      this.dice.forEach((d) => this.scene.remove(d));
      this.dice = [];
      this.diceTarget = null;
    }

    // Schrittzähler über der Figur
    const left = ph.k === 'move' || ph.k === 'branch' || ph.k === 'trophy' ? ph.left : -1;
    if (left !== this.stepVal) {
      this.stepVal = left;
      if (this.stepSprite) this.scene.remove(this.stepSprite);
      this.stepSprite = left > 0 ? textSprite(String(left), { bg: '#ffd166', size: 72, scale: 0.8 }) : null;
      if (this.stepSprite) this.scene.add(this.stepSprite);
    }

    // Abzweigung
    const choiceKey = ph.k === 'branch' ? ph.options.join(',') + (ph.pid === me) : '';
    if (this.choices.userData.key !== choiceKey) {
      this.choices.userData.key = choiceKey;
      this.choices.clear();
      if (ph.k === 'branch') {
        for (const o of ph.options) {
          const g = new THREE.Group();
          g.userData.to = o;
          const arrow = mesh(new THREE.ConeGeometry(0.32, 0.6, 4), ph.pid === me ? '#ffd166' : '#ffffff', false, { emissive: '#554400' });
          arrow.rotation.x = Math.PI;
          arrow.position.y = 1.2;
          const label = textSprite(BOARD.spaces[o].label ?? '', { bg: '#ffffff', size: 56, scale: 0.6 });
          label.position.y = 2.0;
          const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2.6, 6), new THREE.MeshBasicMaterial({ visible: false }));
          hit.position.y = 1.2;
          g.add(arrow, label, hit);
          g.position.copy(spacePos(o));
          this.choices.add(g);
        }
      }
    }
  }

  private token(id: string, s: GameState): Tok {
    const p = s.players[id];
    const key = p.char + p.team + s.settings.mode;
    let t = this.tokens.get(id);
    if (t && t.key === key) return t;
    if (t) this.scene.remove(t.obj);
    const obj = new THREE.Group();
    const col = s.settings.mode === 'teams' ? (p.team === 0 ? '#3a86ff' : '#ef476f') : (CHAR_BY_ID[p.char]?.color ?? '#fff');
    const base = mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 8), col, false);
    base.position.y = 0.04;
    const body = buildChar(p.char);
    body.scale.setScalar(0.85);
    obj.add(base, body);
    const start = spacePos(p.pos);
    obj.position.copy(start);
    this.scene.add(obj);
    t = { obj, body, from: start.clone(), to: start.clone(), t: 1, start: 0, dur: 0.3, h: 0, facing: 0, key };
    this.tokens.set(id, t);
    return t;
  }

  private makeDice(n: number, max: number) {
    this.dice.forEach((d) => this.scene.remove(d));
    this.dice = Array.from({ length: n }, () => buildDie(max));
    this.diceMax = max;
    this.diceTarget = null;
    this.dice.forEach((d) => this.scene.add(d));
  }

  // ---------- Animation ----------

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    if (this.paused) return;
    const t = this.time;
    this.water.update(t);
    for (const c of this.clouds) {
      c.position.x += dt * c.userData.cloud;
      if (c.position.x > 24) c.position.x = -24;
    }
    // Pokal schwebt zum Ziel
    this.trophy.position.lerp(this.trophyTo, 1 - Math.exp(-dt * 3));
    this.trophy.position.y = this.trophyTo.y + 0.35 + Math.sin(t * 2) * 0.12;
    this.trophy.rotation.y += dt * 1.2;

    const activeId = this.ring.userData.pid as string | null;
    for (const [id, tk] of this.tokens) {
      if (tk.t < 1) {
        // Echtzeit statt Bild-Takt: auch auf langsamen Handys pünktlich fertig
        tk.t = Math.min(1, (now - tk.start) / 1000 / tk.dur);
        const e = tk.t;
        tk.obj.position.lerpVectors(tk.from, tk.to, e);
        tk.obj.position.y += Math.sin(Math.PI * e) * tk.h;
        tk.body.scale.set(0.85, 0.85 * (1 + Math.sin(Math.PI * e) * 0.15), 0.85);
      } else {
        const bob = id === activeId ? Math.abs(Math.sin(t * 4)) * 0.12 : 0;
        tk.obj.position.y = tk.to.y + bob;
        tk.body.scale.set(0.85, 0.85, 0.85);
      }
      // Blick: beim Laufen in Laufrichtung, sonst leicht zur Kamera
      const want = tk.t < 1 ? tk.facing : Math.atan2(this.camera.position.x - tk.obj.position.x, this.camera.position.z - tk.obj.position.z);
      let d = want - tk.obj.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      tk.obj.rotation.y += d * Math.min(1, dt * 10);
    }
    const act = activeId ? this.tokens.get(activeId) : undefined;
    if (act) {
      this.ring.position.set(act.obj.position.x, act.to.y + 0.02, act.obj.position.z);
      this.ring.scale.setScalar(1 + Math.sin(t * 5) * 0.06);
    }
    // Würfel über dem Kopf
    if (this.dice.length && act) {
      this.dice.forEach((d, i) => {
        const off = this.dice.length === 2 ? (i ? 0.5 : -0.5) : 0;
        d.position.set(act.obj.position.x + off, act.to.y + 2.6, act.obj.position.z);
        if (!this.diceTarget) {
          d.rotation.x += dt * (9 + i);
          d.rotation.y += dt * (7 - i);
          d.position.y += Math.abs(Math.sin(t * 9 + i)) * 0.3;
        } else d.quaternion.slerp(this.diceTarget[i], 1 - Math.exp(-dt * 14));
      });
    }
    if (this.stepSprite && act) this.stepSprite.position.set(act.obj.position.x, act.obj.position.y + 2.0, act.obj.position.z);
    this.choices.children.forEach((g, i) => (g.children[0].position.y = 1.2 + Math.sin(t * 5 + i) * 0.15));

    this.updateCamera(dt, act);
    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(dt: number, act?: Tok) {
    const aspect = this.camera.aspect;
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const wide = aspect >= 1.15 || this.wrap.clientWidth >= 700;
    let target: THREE.Vector3;
    let dist: number;
    const me = this.meId ? this.tokens.get(this.meId) : undefined;
    const focus = act ?? me;
    if (wide || this.overview || !focus) {
      target = new THREE.Vector3(0, 0, 0.8);
      if (focus) target.lerp(focus.obj.position, 0.25);
      dist = Math.max(10.8 / (tanH * Math.min(aspect, 1.6)), 9.8 / tanH) * 0.98;
    } else {
      target = focus.obj.position.clone();
      dist = 12.5 / Math.max(0.6, Math.min(1, aspect * 1.3));
    }
    target.y = PLATEAU;
    const moving = !!focus && focus.t < 1;
    const k = 1 - Math.exp(-dt * (moving ? 7 : 3));
    this.camLook.lerp(target, k);
    const want = this.camLook.clone().addScaledVector(CAM_DIR, dist);
    this.camera.position.lerp(want, k);
    this.camera.lookAt(this.camLook);
  }

  // ---------- Eingabe ----------

  private pick(e: PointerEvent) {
    if (!this.choices.children.length || !this.onChoose) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObjects(this.choices.children, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && o.userData.to === undefined) o = o.parent;
    if (o) this.onChoose(o.userData.to as number);
  }

  /** Schwebender Text (+3, Pokal!) über einer Figur, als HTML */
  floatText(pid: string | null, _s: GameState, text: string, color: string) {
    const tk = pid ? this.tokens.get(pid) : undefined;
    const p = tk ? tk.to.clone().add(new THREE.Vector3(0, 1.8, 0)) : new THREE.Vector3(0, 2, 0);
    p.project(this.camera);
    const el = document.createElement('div');
    el.className = 'float3d';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${((p.x + 1) / 2) * 100}%`;
    el.style.top = `${((1 - p.y) / 2) * 100}%`;
    this.wrap.append(el);
    setTimeout(() => el.remove(), 1700);
  }
}
