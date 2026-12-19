import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { MOLE, hammerInput, holePos, moleInput } from './rt/moleSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Maulwurf-Jagd: Darstellung der Host-Simulation (siehe rt/moleSim.ts) */
export const mole: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#bfe6ff', fog: [40, 90], shadow: 8 });
  const sc = st.scene;
  const G = MOLE.gap;
  const lawn = mesh(new THREE.BoxGeometry(G * 3 + 1.6, 0.6, G * 3 + 1.6), '#7cc464');
  lawn.position.y = -0.3;
  sc.add(lawn);
  const outer = mesh(new THREE.CylinderGeometry(30, 30, 0.4, 20), '#9bd47e', false);
  outer.position.y = -0.8;
  sc.add(outer);
  // Zaun
  for (let i = 0; i < 4; i++)
    for (let k = -4; k <= 4; k++) {
      const p = mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), '#fff3dc');
      const e = (G * 3 + 1.6) / 2;
      const a = (k / 4) * (e - 0.1);
      const [x, z] = i === 0 ? [a, -e] : i === 1 ? [a, e] : i === 2 ? [-e, a] : [e, a];
      p.position.set(x, 0.3, z);
      sc.add(p);
    }
  // Löcher mit Erdwall
  const holes: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const [x, z] = holePos(i);
    const g = new THREE.Group();
    const rim = mesh(new THREE.TorusGeometry(0.62, 0.17, 6, 14), '#8a5a33');
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), new THREE.MeshBasicMaterial({ color: '#2b1d12' }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.012;
    g.add(rim, hole);
    g.position.set(x, 0, z);
    sc.add(g);
    holes.push(g);
  }
  const fx = new Particles();
  sc.add(fx.group);

  const hammerId = ctx.teams[0][0];
  const moleIds = ctx.teams.slice(1).flat();
  const amHammer = ctx.me === hammerId;
  const playing = !!ctx.me && ctx.teams.flat().includes(ctx.me);

  // Hammer: großer Holzhammer und sein Schatten
  const hammer = new THREE.Group();
  const head = mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 12), '#c98b4f');
  head.rotation.z = Math.PI / 2;
  const band1 = mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.12, 12), '#ef476f', false);
  band1.rotation.z = Math.PI / 2;
  band1.position.x = 0.45;
  const band2 = band1.clone();
  band2.position.x = -0.45;
  const handle = mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 6), '#7a5234');
  handle.position.set(0, 1.1, 0.4);
  handle.rotation.x = -0.35;
  hammer.add(head, band1, band2, handle);
  sc.add(hammer);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), new THREE.MeshBasicMaterial({ color: '#1d1b26', transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  sc.add(shadow);
  const hTag = textSprite(amHammer ? 'DU · Hammer' : ctx.players[hammerId].name, { bg: amHammer ? '#ffd166' : '#ffffff', size: 48, scale: 0.42 });
  sc.add(hTag);

  type MoleFig = { g: THREE.Group; body: THREE.Group; y: number; st: number; mound: THREE.Mesh; stars: THREE.Group };
  const moles = new Map<string, MoleFig>();
  for (const id of moleIds) {
    const g = new THREE.Group();
    const body = buildChar(ctx.players[id].char);
    body.scale.setScalar(0.85);
    // kleiner Bauhelm, damit man sieht: Maulwurf
    const helmet = mesh(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#ffd166');
    helmet.position.y = 1.35;
    const lamp = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 8), '#ffffff', false, { emissive: '#ffe08a' });
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 1.55, 0.38);
    body.add(helmet, lamp);
    const tag = textSprite(id === ctx.me ? 'DU' : ctx.players[id].name, { bg: id === ctx.me ? '#ffd166' : '#ffffff', size: 44, scale: id === ctx.me ? 0.36 : 0.3 });
    tag.position.y = 1.9;
    g.add(body, tag);
    const mound = mesh(new THREE.SphereGeometry(0.35, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#8a5a33');
    mound.visible = false;
    sc.add(mound);
    const stars = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const s = textSprite('★', { size: 40, color: '#ffd166', bg: 'transparent', scale: 0.25 });
      s.position.set(Math.sin((k / 3) * Math.PI * 2) * 0.35, 1.25, Math.cos((k / 3) * Math.PI * 2) * 0.35);
      stars.add(s);
    }
    stars.visible = false;
    g.add(stars);
    g.position.y = -1.4;
    sc.add(g);
    moles.set(id, { g, body, y: -1.4, st: 0, mound, stars });
  }

  // Kamera schräg von vorne oben
  const camDir = new THREE.Vector3();
  st.fit((aspect) => {
    // fast von oben (Pseudo-2D), leicht schräg für die 3D-Optik
    camDir.set(0, aspect < 0.8 ? 2.3 : 1.5, 1).normalize();
    const d = st.fitDistance(G * 3 + 1.2, G * 3 * 0.75 + 1.8);
    st.camera.position.copy(camDir).multiplyScalar(d);
    st.camera.lookAt(0, 0, 0.3);
  });

  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>35</span><span class="hudpill" data-goal></span></div>
    <div class="molebar"><i></i></div>
    <div class="hudmsg">${
      !playing
        ? 'Hammer gegen Maulwürfe'
        : amHammer
          ? 'Tipp auf ein Loch, um draufzuhauen! Triff die Maulwürfe, bevor sie genug Konfetti sammeln.'
          : 'Tipp auf ein Loch: Dein Maulwurf taucht dort auf und sammelt Konfetti. Siehst du den Schatten vom Hammer? Tipp nochmal auf dein Loch zum Abtauchen!'
    }</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const goalEl = st.hud.querySelector<HTMLElement>('[data-goal]')!;
  const barEl = st.hud.querySelector<HTMLElement>('.molebar i')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  setTimeout(() => (msgEl.hidden = true), 7000);

  // ---------- Steuerung: Loch antippen ----------
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitP = new THREE.Vector3();
  const ndc = new THREE.Vector2();
  let wantHole = -1;
  let wantUp = false;
  let seq = 0;
  let myHole = -1;
  let myUp = false;
  const send = () => {
    if (!playing) return;
    if (amHammer) {
      if (wantHole >= 0) ctx.rt.input(hammerInput(wantHole, seq));
    } else if (wantHole >= 0) ctx.rt.input(moleInput(wantHole, wantUp));
  };
  const onDown = (e: PointerEvent) => {
    if (!playing) return;
    e.preventDefault();
    const r = st.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, st.camera);
    if (!ray.ray.intersectPlane(plane, hitP)) return;
    let best = -1;
    let bd = G * 0.75;
    for (let i = 0; i < 9; i++) {
      const [x, z] = holePos(i);
      const d = Math.hypot(hitP.x - x, hitP.z - z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best < 0) return;
    if (amHammer) {
      wantHole = best;
      seq++;
      sfx.tap();
    } else {
      if (best === myHole && wantHole === best) wantUp = !myUp;
      else wantUp = true;
      wantHole = best;
      sfx.step();
      vibrate(15);
    }
    holes[best].scale.setScalar(1.15);
    send();
  };
  const onKey = (e: KeyboardEvent) => {
    const n = Number(e.key);
    if (!playing || !(n >= 1 && n <= 9)) return;
    // Ziffernblock-Anordnung: 7 8 9 oben
    const h = [6, 7, 8, 3, 4, 5, 0, 1, 2][n - 1];
    if (amHammer) {
      wantHole = h;
      seq++;
    } else {
      wantUp = h === myHole && wantHole === h ? !myUp : true;
      wantHole = h;
    }
    send();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (playing) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    addEventListener('keydown', onKey);
  }
  const iv = setInterval(send, 100);

  let lastSlam = 0;
  let lastHits = 0;
  st.start((dt, t) => {
    fx.update(dt);
    for (const h of holes) h.scale.setScalar(1 + (h.scale.x - 1) * Math.exp(-dt * 10));
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const snap = buf[buf.length - 1].s;
    // Hammer
    const he = snap.p[hammerId];
    if (he) {
      const [hx, hz, , hst, k] = he;
      const tgtY = hst === 1 ? 2.6 + (1 - k) * 0.6 : hst === 2 && snap.w[4] ? 0.55 : 2.4;
      hammer.position.x += (hx - hammer.position.x) * Math.min(1, dt * 18);
      hammer.position.z += (hz - hammer.position.z) * Math.min(1, dt * 18);
      hammer.position.y += (tgtY - hammer.position.y) * Math.min(1, dt * (snap.w[4] ? 40 : 10));
      hammer.rotation.x = hst === 1 ? -0.5 * k : 0;
      shadow.position.x = hammer.position.x;
      shadow.position.z = hammer.position.z;
      shadow.visible = hst === 1;
      shadow.scale.setScalar(0.5 + k * 0.6);
      (shadow.material as THREE.MeshBasicMaterial).opacity = 0.2 + k * 0.4;
      hTag.position.set(hammer.position.x, hammer.position.y + 2.4, hammer.position.z);
      if (snap.w[4] && !lastSlam) {
        fx.burst(new THREE.Vector3(hx, 0.2, hz), ['#8a5a33', '#7cc464', '#ffffff'], 14, 3, 7);
        sfx.minus();
        if (amHammer) vibrate(30);
      }
      lastSlam = snap.w[4];
      if (snap.w[2] > lastHits) {
        sfx.bad();
        fx.burst(new THREE.Vector3(hx, 0.8, hz), ['#ffd166', '#ffffff'], 20, 4, 6);
        if (amHammer) vibrate([40, 30, 80]);
      }
      lastHits = snap.w[2];
    }
    // Maulwürfe
    for (const [id, m] of moles) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, hole, mst] = e;
      if (id === ctx.me) {
        myHole = mst === 3 ? -1 : hole;
        myUp = mst === 1;
        if (mst === 2 && m.st !== 2) vibrate([80, 40, 80]);
      }
      m.st = mst;
      const target = mst === 1 ? 0.15 : mst === 2 ? -0.55 : -1.4;
      m.y += (target - m.y) * Math.min(1, dt * (mst === 1 ? 18 : 12));
      if (mst !== 3) m.g.position.set(holePos(hole)[0], m.y, holePos(hole)[1]);
      else m.g.position.y = m.y;
      m.g.visible = m.y > -1.3;
      m.body.rotation.y = mst === 1 ? Math.sin(t * 3 + x) * 0.4 : 0;
      m.stars.visible = mst === 2;
      m.stars.rotation.y = t * 4;
      m.mound.visible = mst === 3;
      if (mst === 3) m.mound.position.set(x, 0, z);
    }
    const goal = snap.w[1] || 1;
    barEl.style.width = `${Math.min(100, (snap.w[0] / goal) * 100)}%`;
    goalEl.textContent = `Konfetti ${Math.floor(snap.w[0])} / ${goal}`;
    timeEl.textContent = String(Math.max(0, Math.ceil(MOLE.duration / 1000 - snap.t / 1000)));
  });

  return {
    stop() {
      clearInterval(iv);
      ctx.root.removeEventListener('pointerdown', onDown);
      removeEventListener('keydown', onKey);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
  };
};
