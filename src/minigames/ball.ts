import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { joystick } from './joystick';
import { sampleSnap } from './rt/interp';
import { BALL } from './rt/ballSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Gestreifte Kugel als Textur (bunte Segmente) */
function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#ff9f1c', '#ffffff'];
  for (let i = 0; i < 12; i++) {
    g.fillStyle = cols[i % cols.length];
    g.fillRect((i * 256) / 12, 0, 256 / 12 + 1, 128);
  }
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(128, 0, 22, 0, Math.PI * 2);
  g.arc(128, 128, 22, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Riesenkugel: Darstellung der Host-Simulation (siehe rt/ballSim.ts) */
export const ball: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#ffe7b8', fog: [45, 95], shadow: 9 });
  const sc = st.scene;
  const A = BALL.arena;
  // Manege: Sandkreis mit rot-weißem Rand
  const ground = mesh(new THREE.CylinderGeometry(A + 0.3, A + 0.6, 0.6, 36), '#f2d29b');
  ground.position.y = -0.3;
  sc.add(ground);
  const inner = new THREE.Mesh(new THREE.RingGeometry(A * 0.45, A * 0.47, 48), new THREE.MeshBasicMaterial({ color: '#e7bd7a' }));
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.01;
  sc.add(inner);
  const outer = mesh(new THREE.CylinderGeometry(30, 30, 0.4, 20), '#7cc464', false);
  outer.position.y = -0.8;
  sc.add(outer);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const m = mesh(new THREE.BoxGeometry(1.35, 0.5, 0.3), i % 2 ? '#ef476f' : '#ffffff');
    m.position.set(Math.sin(a) * (A + 0.15), 0.2, Math.cos(a) * (A + 0.15));
    m.rotation.y = a;
    sc.add(m);
  }
  const fx = new Particles();
  sc.add(fx.group);

  const rollerId = ctx.teams[0][0];
  const ids = ctx.teams.flat();
  // Die Kugel mit dem Roller obendrauf
  const ballG = new THREE.Group();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(BALL.ballR, 20, 14), new THREE.MeshLambertMaterial({ map: ballTexture() }));
  sphere.castShadow = true;
  sphere.position.y = BALL.ballR;
  ballG.add(sphere);
  const rider = buildChar(ctx.players[rollerId].char);
  rider.scale.setScalar(0.75);
  rider.position.y = BALL.ballR * 2 - 0.05;
  ballG.add(rider);
  const rTag = textSprite(rollerId === ctx.me ? 'DU · Kugel' : 'Kugel', { bg: rollerId === ctx.me ? '#ffd166' : '#ffffff', size: 52, scale: 0.5 });
  rTag.position.y = BALL.ballR * 2 + 1.4;
  ballG.add(rTag);
  const shadowRing = new THREE.Mesh(new THREE.RingGeometry(BALL.ballR + 0.05, BALL.ballR + 0.2, 32), new THREE.MeshBasicMaterial({ color: '#ef476f', side: THREE.DoubleSide }));
  shadowRing.rotation.x = -Math.PI / 2;
  shadowRing.position.y = 0.02;
  ballG.add(shadowRing);
  sc.add(ballG);
  const spin = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  let lastBx = 0;
  let lastBz = 0;
  let ballState = 0;

  const figs = new Map<string, { g: THREE.Group; body: THREE.Group; state: number; step: number; flatT: number }>();
  for (const id of ids) {
    if (id === rollerId) continue;
    const g = new THREE.Group();
    const body = buildChar(ctx.players[id].char);
    body.scale.setScalar(0.72);
    g.add(body);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 20), new THREE.MeshBasicMaterial({ color: '#3a86ff', side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);
    if (id === ctx.me) {
      const tag = textSprite('DU', { bg: '#ffd166', size: 56, scale: 0.5 });
      tag.position.y = 1.5;
      g.add(tag);
    }
    g.scale.setScalar(1.5);
    sc.add(g);
    figs.set(id, { g, body, state: 0, step: 0, flatT: 0 });
  }

  const dir = new THREE.Vector3();
  st.fit((aspect) => {
    // fast von oben (Pseudo-2D)
    dir.set(0, aspect < 0.8 ? 3.4 : 2, 1).normalize();
    const d = st.fitDistance(A * 2 + 1, A * 2 * 0.85 + 2);
    st.camera.position.copy(dir).multiplyScalar(d);
    st.camera.lookAt(0, -0.8, 0.5);
  });

  const amRoller = rollerId === ctx.me;
  const playing = !!ctx.me && ids.includes(ctx.me);
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>30</span><span class="hudpill" data-flat></span></div>
    <div class="hudmsg">${playing ? (amRoller ? 'Du rollst die Riesenkugel! Walz alle platt. Die Kugel ist schwer: früh lenken!' : 'Weich der Riesenkugel aus! Wer überrollt wird, ist raus.') : 'Riesenkugel gegen den Rest'}</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const flatEl = st.hud.querySelector<HTMLElement>('[data-flat]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  setTimeout(() => (msgEl.hidden = true), 6500);
  const joy = playing ? joystick(ctx.root, amRoller ? 'Schwung' : 'Sprint', ctx.rt.input) : null;

  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    const be = snap.p[rollerId];
    if (be) {
      const [bx, bz, face, bst, aux] = be;
      ballG.position.set(bx, 0, bz);
      // Kugel rollt passend zur Bewegung
      const dx = bx - lastBx;
      const dz = bz - lastBz;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.0005 && dist < 1) {
        axis.set(dz, 0, -dx).normalize();
        spin.setFromAxisAngle(axis, dist / BALL.ballR);
        sphere.quaternion.premultiply(spin);
      }
      lastBx = bx;
      lastBz = bz;
      const sp = Math.hypot(snap.w[0], snap.w[1]);
      if (sp > 0.3) rider.rotation.y = face;
      // Roller balanciert: läuft auf der Stelle
      rider.position.y = BALL.ballR * 2 - 0.05 + Math.abs(Math.sin(t * (4 + sp * 2))) * 0.08;
      rider.rotation.z = Math.sin(t * 5) * 0.12;
      if (bst === 1 && ballState !== 1) {
        fx.burst(new THREE.Vector3(bx, 0.3, bz), ['#ffffff', '#f2d29b'], 14, 3, 5);
        if (amRoller) {
          sfx.tap();
          vibrate(30);
        }
      }
      ballState = bst;
      if (amRoller) joy?.charge(aux);
    }
    for (const [id, f] of figs) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, face, state, aux] = e;
      const moved = Math.hypot(x - f.g.position.x, z - f.g.position.z);
      f.g.position.set(x, 0, z);
      if (state === 2 && f.state !== 2) {
        fx.burst(new THREE.Vector3(x, 0.4, z), ['#ffd166', '#ef476f', '#ffffff'], 22, 3.5, 7);
        sfx.bad();
        if (id === ctx.me) vibrate([80, 40, 120]);
      }
      f.state = state;
      if (state === 2) {
        // platt wie ein Pfannkuchen
        f.flatT = Math.min(1, f.flatT + dt * 8);
        f.body.scale.set(0.72 * (1 + f.flatT * 0.5), 0.72 * (1 - f.flatT * 0.85), 0.72 * (1 + f.flatT * 0.5));
        f.body.position.y = 0;
      } else {
        f.g.rotation.y = face;
        f.step += moved * 3;
        f.body.position.y = Math.abs(Math.sin(f.step)) * 0.12;
        f.body.rotation.x = state === 1 ? 0.35 : 0;
      }
      if (id === ctx.me) joy?.charge(state === 2 ? 0 : aux);
    }
    timeEl.textContent = String(Math.max(0, Math.ceil(BALL.duration / 1000 - snap.t / 1000)));
    flatEl.textContent = `Platt: ${Math.round(snap.w[2])}/${Math.round(snap.w[3])}`;
    if (playing && !amRoller && snap.p[ctx.me]?.[3] === 2 && msgEl.hidden) {
      msgEl.hidden = false;
      msgEl.textContent = 'Platt! Du bist raus. Feuere die anderen an!';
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
