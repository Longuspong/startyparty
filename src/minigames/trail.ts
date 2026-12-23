import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { TRAIL } from './rt/trailSim';
import { around } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const COLORS = ['#ffd166', '#4cc9f0', '#f72585', '#80ed99'];
const MAX_SEG = 2600;

/** Lichtspur: Darstellung der Host-Simulation (siehe rt/trailSim.ts) */
export const trail: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { top: 42, bg: '#141a3a', shadow: 13 });
  const sc = st.scene;
  const { W, D } = TRAIL;

  around(st, 'neon', W + 0.4, D + 0.4, { y: -0.2, seed: 9, s: 1.6, gap: 0.6, reach: 22 });
  // Spielfeld: dunkler Boden mit Raster und leuchtendem Rand
  const floor = mesh(new THREE.BoxGeometry(W * 2, 0.2, D * 2), '#232b5c');
  floor.position.y = -0.1;
  sc.add(floor);
  const gridMat = new THREE.LineBasicMaterial({ color: '#3b4790', transparent: true, opacity: 0.7 });
  const gp: number[] = [];
  for (let x = -W + 2; x < W; x += 2) gp.push(x, 0.01, -D, x, 0.01, D);
  for (let z = -D + 2; z < D; z += 2) gp.push(-W, 0.01, z, W, 0.01, z);
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  sc.add(new THREE.LineSegments(gg, gridMat));
  const rimMat = new THREE.MeshBasicMaterial({ color: '#ff9f1c' });
  for (const [x, z, w, d] of [
    [0, -D - 0.15, W * 2 + 0.6, 0.3],
    [0, D + 0.15, W * 2 + 0.6, 0.3],
    [-W - 0.15, 0, 0.3, D * 2],
    [W + 0.15, 0, 0.3, D * 2],
  ]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), rimMat);
    m.position.set(x, 0.15, z);
    sc.add(m);
  }
  const fx = new Particles();
  sc.add(fx.group);

  // Fahrer: kleiner Schwebegleiter mit Figur, dahinter die Spur (instanziert)
  const ids = ctx.teams.flat();
  const segGeo = new THREE.BoxGeometry(1, 0.42, 0.16);
  segGeo.translate(0, 0.21, 0);
  const dummy = new THREE.Object3D();
  const riders = new Map<
    string,
    { g: THREE.Group; body: THREE.Group; inst: THREE.InstancedMesh; n: number; lx: number; lz: number; has: boolean; state: number; col: string; fallT: number }
  >();
  ids.forEach((id, i) => {
    const p = ctx.players[id];
    const col = COLORS[i % COLORS.length];
    const g = new THREE.Group();
    const sled = mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.18, 7), col);
    sled.scale.set(0.8, 1, 1.25);
    sled.position.y = 0.16;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35 }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.02;
    const body = buildChar(p.char);
    body.scale.setScalar(0.5);
    body.position.y = 0.25;
    g.add(glow, sled, body);
    g.scale.setScalar(1.35);
    if (id === ctx.me) {
      const tag = textSprite('DU', { bg: '#ffd166', size: 56, scale: 0.55 });
      tag.position.y = 1.3;
      g.add(tag);
    }
    sc.add(g);
    const inst = new THREE.InstancedMesh(segGeo, new THREE.MeshBasicMaterial({ color: col }), MAX_SEG);
    inst.count = 0;
    inst.frustumCulled = false;
    sc.add(inst);
    riders.set(id, { g, body, inst, n: 0, lx: 0, lz: 0, has: false, state: 0, col, fallT: 0 });
  });
  const addSeg = (r: { inst: THREE.InstancedMesh; n: number }, x0: number, z0: number, x1: number, z1: number) => {
    if (r.n >= MAX_SEG) return;
    const len = Math.hypot(x1 - x0, z1 - z0);
    dummy.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    dummy.rotation.set(0, Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2, 0);
    dummy.scale.set(len + 0.06, 1, 1);
    dummy.updateMatrix();
    r.inst.setMatrixAt(r.n++, dummy.matrix);
    r.inst.count = r.n;
    r.inst.instanceMatrix.needsUpdate = true;
  };

  // Kamera von oben; im Querformat liegt das Feld quer (Steuerung wird mitgedreht)
  let land = false;
  // unten liegen die beiden Knöpfe: Feld nach oben schieben und nur den freien Teil nutzen
  const FREE_H = 0.78;
  st.fit((aspect) => {
    land = aspect > 1.05;
    const w = ctx.root.clientWidth || 1;
    const h = ctx.root.clientHeight || 1;
    const free = Math.max(0.4, FREE_H - st.top / h);
    st.camera.setViewOffset(w, h, 0, (h * (1 - FREE_H) - st.top) * 0.5, w, h);
    const fd = (a: number, b: number) => Math.max(st.fitDistance(a, b), st.fitDistance(a, b / free));
    const d = land ? fd(D * 2 + 1.4, W * 2 + 1.4) : fd(W * 2 + 1.2, D * 2 + 1.6);
    if (land) {
      st.camera.up.set(1, 0, 0);
      st.camera.position.set(-d * 0.12, d, 0);
    } else {
      st.camera.up.set(0, 0, -1);
      st.camera.position.set(0, d, d * 0.12);
    }
    st.camera.lookAt(0, 0, 0);
  });

  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>45</span><span class="hudpill" data-alive></span></div><div class="hudmsg" hidden></div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const aliveEl = st.hud.querySelector<HTMLElement>('[data-alive]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  const playing = !!ctx.me && ids.includes(ctx.me);
  // Zwei Knöpfe: gedrückt halten = drehen (beide oder keiner = geradeaus)
  const held = { l: false, r: false };
  let ui: HTMLDivElement | null = null;
  const sendSteer = () => ctx.rt.input({ x: (held.r ? 1 : 0) - (held.l ? 1 : 0), y: 0, b: false });
  const cleanup: (() => void)[] = [];
  if (playing) {
    ui = document.createElement('div');
    ui.className = 'trailui';
    ui.innerHTML = `<button data-s="l" aria-label="links drehen">⟲<b>links</b></button><button data-s="r" aria-label="rechts drehen">⟳<b>rechts</b></button>`;
    ctx.root.append(ui);
    const pids = new Map<number, 'l' | 'r'>();
    for (const btn of ui.querySelectorAll<HTMLButtonElement>('button')) {
      const side = btn.dataset.s as 'l' | 'r';
      const set = (on: boolean) => {
        held[side] = on;
        btn.classList.toggle('on', on);
        sendSteer();
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        pids.set(e.pointerId, side);
        set(true);
      });
      const up = (e: PointerEvent) => {
        if (pids.get(e.pointerId) !== side) return;
        pids.delete(e.pointerId);
        set(false);
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const side = k === 'a' || k === 'arrowleft' ? 'l' : k === 'd' || k === 'arrowright' ? 'r' : null;
      if (!side) return;
      e.preventDefault();
      const on = e.type === 'keydown';
      if (held[side] === on) return;
      held[side] = on;
      ui!.querySelector(`[data-s="${side}"]`)!.classList.toggle('on', on);
      sendSteer();
    };
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);
    cleanup.push(() => {
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
    });
    // regelmäßig wiederholen, falls ein Paket verloren geht
    const iv = setInterval(sendSteer, 150);
    cleanup.push(() => clearInterval(iv));
  }

  let shownOut = false;
  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    let alive = 0;
    for (const [id, r] of riders) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, h, state] = e;
      if (state !== 2) alive++;
      if (state === 2 && r.state !== 2) {
        fx.burst(new THREE.Vector3(x, 0.4, z), [r.col, '#ffffff', '#ff9f1c'], 30, 5, 6);
        sfx.bad();
        if (id === ctx.me) vibrate([80, 40, 120]);
      }
      r.state = state;
      if (state !== 2) {
        if (!r.has) {
          r.has = true;
          r.lx = x;
          r.lz = z;
        } else if (Math.hypot(x - r.lx, z - r.lz) >= 0.25) {
          // Spur beginnt knapp hinter dem Gleiter
          addSeg(r, r.lx, r.lz, x, z);
          r.lx = x;
          r.lz = z;
        }
        r.g.position.set(x, Math.sin(t * 6 + x) * 0.03, z);
        r.g.rotation.y = h;
        r.body.rotation.z = Math.sin(t * 5 + z) * 0.05;
      } else {
        r.fallT += dt;
        r.g.scale.setScalar(Math.max(0.01, 1.35 * (1 - r.fallT * 1.5)));
        r.g.rotation.y += dt * 12;
      }
    }
    timeEl.textContent = String(Math.max(0, Math.ceil(TRAIL.duration / 1000 - snap.t / 1000)));
    aliveEl.textContent = `Noch ${alive} unterwegs`;
    if (playing && snap.p[ctx.me]?.[3] === 2 && !shownOut) {
      shownOut = true;
      msgEl.hidden = false;
      msgEl.textContent = 'Crash! Du bist raus. Schau zu, wer am längsten fährt.';
      if (ui) ui.hidden = true;
    }
  });

  return {
    stop() {
      for (const f of cleanup) f();
      ui?.remove();
      st.stop();
    },
    score: () => 0,
  };
};
