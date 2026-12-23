import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { joystick } from './joystick';
import { sampleSnap } from './rt/interp';
import { ICE } from './rt/iceSim';
import { around } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Eisscholle: Darstellung der Host-Simulation (siehe rt/iceSim.ts) */
export const ice: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#8fd3f4', fog: [45, 95], shadow: 8 });
  const sc = st.scene;
  around(st, 'winter', ICE.startRadius, ICE.startRadius, { y: -0.7, round: true, seed: 12, gap: 1, reach: 12 });

  // Die Scholle: wird mit dem Radius aus dem Schnappschuss skaliert
  const floe = new THREE.Group();
  const top = mesh(new THREE.CylinderGeometry(1, 0.94, 0.5, 14), '#eaf7ff');
  top.position.y = -0.25;
  const under = mesh(new THREE.CylinderGeometry(0.94, 0.6, 0.7, 14), '#9fd4ef', false);
  under.position.y = -0.85;
  floe.add(top, under);
  // Kleine Eisbuckel als Deko
  for (let i = 0; i < 7; i++) {
    const b = mesh(new THREE.IcosahedronGeometry(0.06, 0), '#ffffff');
    const a = i * 2.3;
    b.position.set(Math.sin(a) * 0.55 * ((i % 3) / 3 + 0.4), 0.02, Math.cos(a) * 0.5 * ((i % 2) / 2 + 0.4));
    floe.add(b);
  }
  sc.add(floe);
  // Warnung: hier bricht gleich etwas ab
  const crack = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 40), new THREE.MeshBasicMaterial({ color: '#ff3b5c', transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  crack.rotation.x = -Math.PI / 2;
  crack.position.y = 0.015;
  sc.add(crack);
  const chunks: { m: THREE.Mesh; v: THREE.Vector3; life: number }[] = [];
  const fx = new Particles();
  sc.add(fx.group);

  // Figuren
  const ids = ctx.teams.flat();
  const teamOf = (id: string) => ctx.teams.findIndex((t) => t.includes(id));
  const ffa = ctx.teams.every((t) => t.length === 1);
  // Druckwellen des Stoß-Impulses
  const waves: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  const waveGeo = new THREE.RingGeometry(0.82, 1, 40);
  const spawnWave = (x: number, z: number, col: string) => {
    for (const [delay, c] of [[0, col], [0.07, '#ffffff']] as const) {
      const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(waveGeo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.12 + delay, z);
      m.scale.setScalar(0.3);
      sc.add(m);
      waves.push({ m, mat, t: -delay });
    }
  };
  const figs = new Map<string, { g: THREE.Group; body: THREE.Group; fallT: number; state: number; shove: number; col: string; trail: THREE.Mesh; tag?: THREE.Sprite }>();
  for (const id of ids) {
    const p = ctx.players[id];
    const g = new THREE.Group();
    const body = buildChar(p.char);
    body.scale.setScalar(0.75);
    const col = ffa ? (CHAR_BY_ID[p.char]?.color ?? '#fff') : teamOf(id) === 0 ? '#3a86ff' : '#ef476f';
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 20), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    const trail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 6, 1, true), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 }));
    trail.rotation.x = -Math.PI / 2;
    trail.position.set(0, 0.45, -0.75);
    trail.visible = false;
    g.add(ring, body, trail);
    let tag: THREE.Sprite | undefined;
    if (id === ctx.me) {
      tag = textSprite('DU', { bg: '#ffd166', size: 56, scale: 0.55 });
      tag.position.y = 1.55;
      g.add(tag);
    }
    sc.add(g);
    figs.set(id, { g, body, fallT: -1, state: 0, shove: 1, col, trail, tag });
  }

  // Kamera von vorne oben; "oben" auf dem Bildschirm ist hinten auf der Scholle
  const dir = new THREE.Vector3();
  st.fit((aspect) => {
    // Hochkant steiler von oben, damit die Scholle groß ins Bild passt
    dir.set(0, aspect < 0.8 ? 2.4 : 1.25, 1).normalize();
    const d = st.fitDistance(ICE.startRadius * 2 + 1.2, ICE.startRadius * 2 * (aspect < 0.8 ? 0.75 : 0.88) + 1.6);
    st.camera.position.copy(dir).multiplyScalar(d);
    st.camera.lookAt(0, -0.6, 0.4);
  });

  // HUD
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>45</span><span class="hudpill" data-alive></span></div><div class="hudmsg" hidden></div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const aliveEl = st.hud.querySelector<HTMLElement>('[data-alive]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  const playing = !!ctx.me && ids.includes(ctx.me);
  const joy = playing ? joystick(ctx.root, 'Stoß', ctx.rt.input) : null;

  let lastR = ICE.startRadius;
  let shownOut = false;
  let lastWarn = 0;
  st.start((dt, t) => {
    fx.update(dt);
    for (const w of waves) {
      w.t += dt;
      const k = Math.max(0, w.t) / 0.35;
      w.m.scale.setScalar(0.3 + (ICE.shove.reach + 0.2 - 0.3) * Math.min(1, Math.sqrt(k)));
      w.mat.opacity = 0.85 * Math.max(0, 1 - k);
      if (k >= 1) {
        sc.remove(w.m);
        w.mat.dispose();
      }
    }
    waves.splice(0, waves.length, ...waves.filter((w) => w.t < 0.35));
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    const R = snap ? snap.w[0] : ICE.startRadius;
    const warn = snap ? snap.w[1] > 0.5 : false;
    floe.scale.set(R, 1, R);
    floe.position.y = Math.sin(t * 1.3) * 0.03;
    // Abgebrochene Eisstücke treiben davon
    if (R < lastR - 0.05) {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const m = mesh(new THREE.CylinderGeometry(0.35, 0.3, 0.3, 5), '#dff2ff');
        m.position.set(Math.sin(a) * (lastR - 0.2), -0.2, Math.cos(a) * (lastR - 0.2));
        m.rotation.y = a;
        sc.add(m);
        chunks.push({ m, v: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.8 + Math.random()), life: 4 });
      }
      sfx.bad();
      lastR = R;
    }
    for (const c of chunks) {
      c.life -= dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.position.y = -0.2 - (c.life < 1.5 ? (1.5 - c.life) * 0.4 : 0) + Math.sin(t * 2 + c.life) * 0.03;
      if (c.life <= 0) sc.remove(c.m);
    }
    chunks.splice(0, chunks.length, ...chunks.filter((c) => c.life > 0));
    // Warnring am künftigen Rand
    crack.visible = warn && Math.sin(t * 14) > -0.3;
    const nextR = Math.max(ICE.minRadius, R - ICE.shrinkBy);
    crack.scale.set(nextR, nextR, 1);
    if (warn && t - lastWarn > 0.6) {
      lastWarn = t;
      sfx.count();
    }
    if (!snap) return;
    let alive = 0;
    for (const [id, f] of figs) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, face, state, aux] = e;
      if (state !== 2) alive++;
      if (state === 2 && f.state !== 2) {
        // Platsch!
        f.fallT = 0;
        fx.burst(new THREE.Vector3(x, -0.2, z), ['#ffffff', '#bfe8ff', '#8fd3f4'], 26, 4.5, 10);
        sfx.minus();
        if (id === ctx.me) vibrate([80, 40, 120]);
      }
      if (state === 1 && f.state !== 1) {
        // Stoß-Impuls: kreisrunde Druckwelle um die Figur
        f.shove = 0;
        spawnWave(x, z, f.col);
        fx.burst(new THREE.Vector3(x, 0.4, z), ['#ffffff', '#dff2ff'], 10, 3, 2);
        if (id === ctx.me) {
          sfx.tap();
          vibrate(30);
        }
      }
      if (state === 3 && f.state !== 3) {
        // Rumms! Getroffen
        fx.burst(new THREE.Vector3(x, 0.6, z), ['#ffffff', '#ffd166'], 12, 3, 6);
        sfx.bad();
        if (id === ctx.me) vibrate(60);
      }
      f.state = state;
      f.g.position.set(x, 0, z);
      if (state === 2) {
        f.fallT += dt;
        f.g.position.y = -Math.min(2.5, f.fallT * f.fallT * 3);
        f.body.rotation.z = Math.min(1.2, f.fallT * 3);
        if (f.tag) f.tag.visible = f.fallT < 1.2;
      } else {
        // Leichtes Wackeln beim Rutschen; beim Impuls kurz zusammenducken und aufspringen
        f.shove = Math.min(1, f.shove + dt / 0.35);
        const pop = Math.sin(f.shove * Math.PI);
        f.body.position.y = pop * 0.18;
        f.body.scale.set(0.75 * (1 + pop * 0.15), 0.75 * (1 - pop * 0.12), 0.75 * (1 + pop * 0.15));
        f.body.rotation.x = state === 3 ? -0.45 : Math.sin(t * 8 + x) * 0.05;
        f.body.rotation.z = state === 3 ? Math.sin(t * 30) * 0.35 : Math.sin(t * 6 + z) * 0.06;
      }
      f.trail.visible = false;
      f.g.rotation.y = face;
      if (id === ctx.me) joy?.charge(aux);
    }
    const left = Math.max(0, Math.ceil(45 - snap.t / 1000));
    timeEl.textContent = String(left);
    aliveEl.textContent = `Noch ${alive} auf dem Eis`;
    if (playing && snap.p[ctx.me]?.[3] === 2 && !shownOut) {
      shownOut = true;
      msgEl.hidden = false;
      msgEl.textContent = 'Platsch! Du bist im Wasser. Schau zu, wer gewinnt.';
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
