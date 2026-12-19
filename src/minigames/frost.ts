import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { joystick } from './joystick';
import { sampleSnap } from './rt/interp';
import { FROST, frostTrees } from './rt/frostSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Frostjagd: Darstellung der Host-Simulation (siehe rt/frostSim.ts) */
export const frost: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#c9e6f7', fog: [45, 95], shadow: 9 });
  const sc = st.scene;
  // Schneefeld mit Schneewall
  const ground = mesh(new THREE.CylinderGeometry(FROST.arena + 0.4, FROST.arena + 0.8, 0.6, 28), '#f4fbff');
  ground.position.y = -0.3;
  sc.add(ground);
  const outer = mesh(new THREE.CylinderGeometry(30, 30, 0.4, 20), '#dcecf6', false);
  outer.position.y = -0.8;
  sc.add(outer);
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const m = mesh(new THREE.IcosahedronGeometry(0.55 + (i % 3) * 0.12, 0), i % 2 ? '#ffffff' : '#e3f1fa');
    m.position.set(Math.sin(a) * (FROST.arena + 0.45), 0.1, Math.cos(a) * (FROST.arena + 0.45));
    m.scale.y = 0.7;
    sc.add(m);
  }
  // Bäume: gleiche Lage wie in der Simulation (gleicher Seed)
  for (const tr of frostTrees(makeRng(ctx.seed))) {
    const g = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 5), '#7a5234');
    trunk.position.y = 0.25;
    g.add(trunk);
    for (let k = 0; k < 3; k++) {
      const c = mesh(new THREE.ConeGeometry(0.75 - k * 0.18, 0.8, 7), k % 2 ? '#2f7d5a' : '#3a9468');
      c.position.y = 0.75 + k * 0.45;
      const snow = mesh(new THREE.ConeGeometry(0.42 - k * 0.1, 0.3, 7), '#ffffff', false);
      snow.position.y = 1.0 + k * 0.45;
      g.add(c, snow);
    }
    g.position.set(tr.x, 0, tr.z);
    sc.add(g);
  }
  const fx = new Particles();
  sc.add(fx.group);

  const hunters = new Set(ctx.teams[0]);
  const ids = ctx.teams.flat();
  const iceMat = new THREE.MeshLambertMaterial({ color: '#bfeaff', transparent: true, opacity: 0.55, flatShading: true });
  const auraMat = new THREE.MeshLambertMaterial({ color: '#dff6ff', transparent: true, opacity: 0.35, flatShading: true, emissive: '#3a7aa0' });
  const figs = new Map<string, { g: THREE.Group; body: THREE.Group; block: THREE.Mesh; thaw: THREE.Mesh; state: number; step: number; thawQ: number }>();
  for (const id of ids) {
    const p = ctx.players[id];
    const g = new THREE.Group();
    const body = buildChar(p.char);
    body.scale.setScalar(0.72);
    g.add(body);
    const hunter = hunters.has(id);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 20), new THREE.MeshBasicMaterial({ color: hunter ? '#3a86ff' : '#ff9f1c', side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);
    if (hunter) {
      // Fänger: eisige Hülle und Krone aus Eiszapfen
      const aura = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), auraMat);
      aura.position.y = 0.5;
      aura.scale.set(1, 1.15, 1);
      g.add(aura);
      for (let k = 0; k < 5; k++) {
        const sp = mesh(new THREE.ConeGeometry(0.06, 0.28, 4), '#9fe3ff', false, { emissive: '#2a6a90' });
        const a = (k / 5) * Math.PI * 2;
        sp.position.set(Math.sin(a) * 0.2, 1.08, Math.cos(a) * 0.2);
        g.add(sp);
      }
      if (id !== ctx.me) {
        const tag = textSprite('Fänger', { bg: '#bfeaff', size: 48, scale: 0.45 });
        tag.position.y = 1.7;
        g.add(tag);
      }
    }
    if (id === ctx.me) {
      const tag = textSprite(hunter ? 'DU · Fänger' : 'DU', { bg: '#ffd166', size: 56, scale: 0.5 });
      tag.position.y = hunter ? 1.75 : 1.5;
      g.add(tag);
    }
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.95), iceMat);
    block.position.y = 0.6;
    block.visible = false;
    g.add(block);
    const thaw = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 24, 1, 0, Math.PI * 2), new THREE.MeshBasicMaterial({ color: '#2bb673', side: THREE.DoubleSide }));
    thaw.rotation.x = -Math.PI / 2;
    thaw.position.y = 0.03;
    thaw.visible = false;
    g.add(thaw);
    // etwas größer darstellen (die Spielregeln/Berührungen bleiben gleich)
    g.scale.setScalar(1.7);
    sc.add(g);
    figs.set(id, { g, body, block, thaw, state: 0, step: 0, thawQ: -1 });
  }

  const dir = new THREE.Vector3();
  st.fit((aspect) => {
    dir.set(0, aspect < 0.8 ? 2.4 : 1.35, 1).normalize();
    const d = st.fitDistance(FROST.arena * 2 + 1, FROST.arena * 2 * 0.72 + 1.5);
    st.camera.position.copy(dir).multiplyScalar(d);
    st.camera.lookAt(0, -0.8, 0.5);
  });

  const amHunter = hunters.has(ctx.me);
  const playing = !!ctx.me && ids.includes(ctx.me);
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>35</span><span class="hudpill" data-frozen></span></div>
    <div class="hudmsg">${playing ? (amHunter ? 'Du bist der Fänger! Friere alle gleichzeitig ein.' : 'Lauf vor dem Fänger weg! Stell dich zu eingefrorenen Freunden, um sie aufzutauen.') : 'Fänger gegen den Rest'}</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const frozenEl = st.hud.querySelector<HTMLElement>('[data-frozen]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  setTimeout(() => (msgEl.hidden = true), 6500);
  const joy = playing ? joystick(ctx.root, 'Sprint', ctx.rt.input) : null;

  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    for (const [id, f] of figs) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, face, state, aux] = e;
      const moved = Math.hypot(x - f.g.position.x, z - f.g.position.z);
      f.g.position.set(x, 0, z);
      f.g.rotation.y = face;
      if (state === 2 && f.state !== 2) {
        fx.burst(new THREE.Vector3(x, 0.8, z), ['#ffffff', '#bfeaff', '#7fd0ff'], 20, 3, 6);
        sfx.minus();
        if (id === ctx.me) vibrate([60, 30, 60]);
      }
      if (f.state === 2 && state !== 2) {
        fx.burst(new THREE.Vector3(x, 0.8, z), ['#2bd46f', '#ffd166', '#ffffff'], 16, 3, 6);
        sfx.good();
      }
      f.state = state;
      f.block.visible = state === 2;
      f.thaw.visible = state === 2 && aux > 0.02;
      // Auftau-Ring nur in Stufen neu bauen, nicht in jedem Bild
      const q = Math.round(aux * 24);
      if (f.thaw.visible && q !== f.thawQ) {
        f.thawQ = q;
        f.thaw.geometry.dispose();
        f.thaw.geometry = new THREE.RingGeometry(0.55, 0.7, 24, 1, Math.PI / 2, (Math.PI * 2 * q) / 24);
      }
      // Laufen: kleine Hüpfer; eingefroren: starr
      if (state !== 2) {
        f.step += moved * 3;
        f.body.position.y = Math.abs(Math.sin(f.step)) * 0.12;
        f.body.rotation.x = state === 1 ? 0.35 : 0;
      }
      f.g.visible = state !== 3 || Math.sin(t * 25) > 0;
      if (id === ctx.me) joy?.charge(state === 2 ? 0 : aux);
    }
    timeEl.textContent = String(Math.max(0, Math.ceil(35 - snap.t / 1000)));
    frozenEl.textContent = `Eingefroren: ${Math.round(snap.w[0])}/${Math.round(snap.w[1])}`;
  });

  return {
    stop() {
      joy?.destroy();
      st.stop();
    },
    score: () => 0,
  };
};
