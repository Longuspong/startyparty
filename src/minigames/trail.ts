import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { joystick } from './joystick';
import { sampleSnap } from './rt/interp';
import { TRAIL } from './rt/trailSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const COLORS = ['#ffd166', '#4cc9f0', '#f72585', '#80ed99'];
const MAX_SEG = 2600;

/** Lichtspur: Darstellung der Host-Simulation (siehe rt/trailSim.ts) */
export const trail: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#141a3a', shadow: 13 });
  const sc = st.scene;
  const { W, D } = TRAIL;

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
    { g: THREE.Group; body: THREE.Group; inst: THREE.InstancedMesh; n: number; lx: number; lz: number; has: boolean; state: number; col: string; flame: THREE.Mesh; fallT: number }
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
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0.2, -0.85);
    flame.visible = false;
    g.add(glow, sled, body, flame);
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
    riders.set(id, { g, body, inst, n: 0, lx: 0, lz: 0, has: false, state: 0, col, flame, fallT: 0 });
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
  st.fit((aspect) => {
    land = aspect > 1.05;
    const d = land ? st.fitDistance(D * 2 + 1.4, W * 2 + 1.4) : st.fitDistance(W * 2 + 1.2, D * 2 + 1.6);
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
  const joy = playing
    ? joystick(ctx.root, 'Turbo', (i) => ctx.rt.input(land ? { x: i.y, y: -i.x, b: i.b } : i))
    : null;

  let shownOut = false;
  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    let alive = 0;
    for (const [id, r] of riders) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, h, state, aux] = e;
      if (state !== 2) alive++;
      if (state === 2 && r.state !== 2) {
        fx.burst(new THREE.Vector3(x, 0.4, z), [r.col, '#ffffff', '#ff9f1c'], 30, 5, 6);
        sfx.bad();
        if (id === ctx.me) vibrate([80, 40, 120]);
      }
      if (state === 1 && r.state !== 1 && id === ctx.me) {
        sfx.tap();
        vibrate(25);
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
        r.flame.visible = state === 1;
        r.flame.scale.y = 0.8 + Math.sin(t * 40) * 0.25;
      } else {
        r.fallT += dt;
        r.g.scale.setScalar(Math.max(0.01, 1.35 * (1 - r.fallT * 1.5)));
        r.g.rotation.y += dt * 12;
      }
      if (id === ctx.me) joy?.charge(aux);
    }
    timeEl.textContent = String(Math.max(0, Math.ceil(TRAIL.duration / 1000 - snap.t / 1000)));
    aliveEl.textContent = `Noch ${alive} unterwegs`;
    if (playing && snap.p[ctx.me]?.[3] === 2 && !shownOut) {
      shownOut = true;
      msgEl.hidden = false;
      msgEl.textContent = 'Crash! Du bist raus. Schau zu, wer am längsten fährt.';
      joy?.hide();
    }
  });

  return {
    stop() {
      joy?.destroy();
      st.stop();
    },
    score: () => 0,
  };
};
