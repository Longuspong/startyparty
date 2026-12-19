import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { CHAR_BY_ID } from '../core/chars';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { BIKE, bikeHills, bikeInput } from './rt/bikeSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TEAM_COL = ['#3a86ff', '#ef476f'];
const TEAM_NAME = ['Blau', 'Rot'];

/** Tandem-Tour: Darstellung der Host-Simulation (siehe rt/bikeSim.ts), seitlich wie in 2D */
export const bike: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', fog: [25, 70], shadow: 12 });
  const sc = st.scene;
  // gleicher Seed wie die Simulation: erst das Rng der Simulation nachbauen
  const hills = bikeHills(makeRng(ctx.seed));
  const L = BIKE.len;
  const nB = ctx.teams.length;
  const laneZ = (i: number) => (nB <= 1 ? 0 : 1.6 - (3.2 * i) / (nB - 1));
  const myTeam = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const playing = myTeam >= 0;
  const ffa = ctx.teams.every((t) => t.length === 1);
  const colOf = (i: number) => (ffa ? (CHAR_BY_ID[ctx.players[ctx.teams[i][0]]?.char]?.color ?? '#ffffff') : TEAM_COL[i]);

  // ---------- Landschaft: Straße folgt den Hügeln ----------
  const X0 = -25;
  const X1 = L + 35;
  const seg = Math.round(X1 - X0);
  const road = new THREE.PlaneGeometry(X1 - X0, 5.2, seg, 1);
  road.rotateX(-Math.PI / 2);
  const pos = road.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (X0 + X1) / 2;
    pos.setX(i, x);
    pos.setY(i, hills.h(x));
  }
  road.computeVertexNormals();
  const roadM = new THREE.Mesh(road, new THREE.MeshLambertMaterial({ color: '#8d8a99' }));
  roadM.receiveShadow = true;
  sc.add(roadM);
  // Erde vorne (2D-Schnitt) und Wiese hinten
  const front = new THREE.BufferGeometry();
  const fv: number[] = [];
  for (let x = X0; x < X1; x += 1) {
    const a = hills.h(x);
    const b = hills.h(x + 1);
    fv.push(x, a, 2.6, x + 1, b, 2.6, x, -6, 2.6, x + 1, b, 2.6, x + 1, -6, 2.6, x, -6, 2.6);
  }
  front.setAttribute('position', new THREE.Float32BufferAttribute(fv, 3));
  front.computeVertexNormals();
  sc.add(new THREE.Mesh(front, new THREE.MeshLambertMaterial({ color: '#9a6a3d', side: THREE.DoubleSide })));
  const grassTop = new THREE.BufferGeometry();
  const gv: number[] = [];
  for (let x = X0; x < X1; x += 1) {
    const a = hills.h(x);
    const b = hills.h(x + 1);
    gv.push(x, a + 0.02, 2.6, x + 1, b + 0.02, 2.6, x, a + 0.02, 3.2, x + 1, b + 0.02, 2.6, x + 1, b + 0.02, 3.2, x, a + 0.02, 3.2);
  }
  grassTop.setAttribute('position', new THREE.Float32BufferAttribute(gv, 3));
  grassTop.computeVertexNormals();
  sc.add(new THREE.Mesh(grassTop, new THREE.MeshLambertMaterial({ color: '#7cc464', side: THREE.DoubleSide })));
  const back = mesh(new THREE.BoxGeometry(X1 - X0, 0.4, 30), '#7cc464', false);
  back.position.set((X0 + X1) / 2, -3, -17.6);
  sc.add(back);
  // Mittelstreifen je Spur
  for (let i = 0; i < nB - 1; i++) {
    const z = (laneZ(i) + laneZ(i + 1)) / 2;
    for (let x = X0; x < X1; x += 2.2) {
      const d = mesh(new THREE.BoxGeometry(1, 0.02, 0.08), '#ffffff', false);
      d.position.set(x, hills.h(x) + 0.02, z);
      d.rotation.z = Math.atan(hills.slope(x));
      sc.add(d);
    }
  }
  // Hügel, Bäume hinten
  for (let x = X0; x < X1; x += 6) {
    const hb = mesh(new THREE.SphereGeometry(4 + ((x * 13) % 3), 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), (x / 6) % 2 ? '#6dbb57' : '#5aa84a', false);
    hb.position.set(x, -1.5, -10);
    hb.scale.y = 0.8;
    sc.add(hb);
    if (Math.abs((x / 6) % 3) < 0.5) {
      const tr = new THREE.Group();
      const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 5), '#7a5234');
      trunk.position.y = 0.3;
      const top = mesh(new THREE.ConeGeometry(0.65, 1.5, 6), '#2f7d5a');
      top.position.y = 1.2;
      tr.add(trunk, top);
      tr.position.set(x + 2, hills.h(x + 2) - 0.1, -3.4);
      sc.add(tr);
    }
  }
  for (let m = 30; m < L; m += 30) {
    const sign = textSprite(`${m} m`, { size: 40, bg: '#ffffff', scale: 0.45 });
    sign.position.set(m, hills.h(m) + 0.6, 3);
    sc.add(sign);
  }
  for (const [x, txt, col] of [
    [0, 'START', '#ffffff'],
    [L, 'ZIEL', '#ef476f'],
  ] as const) {
    for (const z of [-2.7, 2.7]) {
      const p = mesh(new THREE.BoxGeometry(0.18, 3.4, 0.18), '#ffffff');
      p.position.set(x, hills.h(x) + 1.7, z);
      sc.add(p);
    }
    const b = textSprite(txt, { size: 70, bg: col, color: col === '#ffffff' ? '#1d1b26' : '#ffffff', scale: 0.8 });
    b.position.set(x, hills.h(x) + 3.5, 0);
    sc.add(b);
  }
  const fx = new Particles();
  sc.add(fx.group);

  // ---------- Räder ----------
  type BikeV = { g: THREE.Group; wheels: THREE.Group[]; crank: THREE.Group; riders: THREE.Group[]; crankA: number; syncs: number; y: number };
  const bikesV: BikeV[] = ctx.teams.map((ids, i) => {
    const g = new THREE.Group();
    const tandem = ids.length > 1;
    const wb = tandem ? 1.05 : 0.65;
    const col = colOf(i);
    const wheels = [-wb, wb].map((x) => {
      const w = new THREE.Group();
      const tire = mesh(new THREE.TorusGeometry(0.4, 0.06, 6, 18), '#2b2340');
      const spoke1 = mesh(new THREE.BoxGeometry(0.76, 0.03, 0.03), '#c9c4d6', false);
      const spoke2 = spoke1.clone();
      spoke2.rotation.z = Math.PI / 2;
      w.add(tire, spoke1, spoke2);
      w.position.set(x, 0.46, 0);
      g.add(w);
      return w;
    });
    const bar = mesh(new THREE.BoxGeometry(wb * 2, 0.08, 0.08), col);
    bar.position.set(0, 0.85, 0);
    g.add(bar);
    for (const x of [-wb, wb]) {
      const fork = mesh(new THREE.BoxGeometry(0.07, 0.45, 0.07), col);
      fork.position.set(x * 0.92, 0.65, 0);
      fork.rotation.z = x > 0 ? 0.25 : -0.25;
      g.add(fork);
    }
    const handle = mesh(new THREE.BoxGeometry(0.06, 0.06, 0.5), '#2b2340', false);
    handle.position.set(wb * 0.95, 1.12, 0);
    const stem = mesh(new THREE.BoxGeometry(0.06, 0.32, 0.06), col);
    stem.position.set(wb * 0.95, 0.97, 0);
    g.add(handle, stem);
    const crank = new THREE.Group();
    crank.position.set(0, 0.5, 0);
    const disc = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10), '#ffd166', false);
    disc.rotation.x = Math.PI / 2;
    crank.add(disc);
    for (const sz of [-1, 1]) {
      const arm = mesh(new THREE.BoxGeometry(0.05, 0.3, 0.04), '#5c5470', false);
      arm.position.set(0, sz * 0.15, sz * 0.1);
      const pedal = mesh(new THREE.BoxGeometry(0.16, 0.04, 0.12), '#2b2340', false);
      pedal.position.set(0, sz * 0.3, sz * 0.16);
      crank.add(arm, pedal);
    }
    g.add(crank);
    const seats = tandem ? [-0.5, 0.35] : [-0.15];
    const riders = ids.map((id, k) => {
      const rg = new THREE.Group();
      const seat = mesh(new THREE.BoxGeometry(0.3, 0.06, 0.18), '#2b2340', false);
      seat.position.y = -0.02;
      const body = buildChar(ctx.players[id].char);
      body.scale.setScalar(0.48);
      body.rotation.y = Math.PI / 2;
      rg.add(seat, body);
      if (id === ctx.me) {
        const tag = textSprite('DU', { bg: '#ffd166', size: 48, scale: 0.38 });
        tag.position.y = 1.35;
        rg.add(tag);
      }
      rg.position.set(seats[k % seats.length], 1.0, 0);
      g.add(rg);
      return rg;
    });
    g.position.z = laneZ(i);
    sc.add(g);
    return { g, wheels, crank, riders, crankA: 0, syncs: 0, y: 0 };
  });

  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
    const w = ctx.root.clientWidth || 1;
    const h = ctx.root.clientHeight || 1;
    if (playing) st.camera.setViewOffset(w, h, 0, h * 0.17, w, h);
  });
  let camX = 0;
  let camY = 1;

  // ---------- HUD und Pedale ----------
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time></span><span class="hudpill" data-prog></span></div>
    <div class="levbar"><span class="levflag">🏁</span>${ctx.teams.map((_, i) => `<i style="background:${colOf(i)}${i === myTeam ? ';border-color:#ffd166;z-index:2' : ''}"></i>`).join('')}</div>
    <div class="hudbig" data-big hidden></div>
    <div class="hudmsg" data-msg>${
      !playing
        ? 'Wer ist zuerst im Ziel?'
        : ctx.teams[myTeam].length > 1
          ? 'Tretet abwechselnd links und rechts – im gleichen Takt wie euer Partner gibt es Extra-Schwung!'
          : 'Tritt abwechselnd links und rechts. Nicht hämmern, sondern im Takt!'
    }</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const progEl = st.hud.querySelector<HTMLElement>('[data-prog]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  const bigEl = st.hud.querySelector<HTMLElement>('[data-big]')!;
  setTimeout(() => (msgEl.hidden = true), 6000);
  const barDots = [...st.hud.querySelectorAll<HTMLElement>('.levbar i')];

  const counts = [0, 0];
  let lastSide = -1;
  const zones: HTMLElement[] = [];
  let ui: HTMLElement | null = null;
  const cleanup: (() => void)[] = [];
  const send = () => playing && ctx.rt.input(bikeInput(counts[0], counts[1]));
  const pedal = (side: number) => {
    counts[side]++;
    if (side === lastSide) vibrate(40);
    else {
      sfx.step();
      vibrate(10);
    }
    lastSide = side;
    send();
    const z = zones[side];
    z?.classList.remove('pulse');
    void z?.offsetWidth;
    z?.classList.add('pulse');
  };
  if (playing) {
    ui = document.createElement('div');
    ui.className = 'rowui';
    ui.innerHTML = [0, 1].map((s) => `<div class="rowzone levzone" data-side="${s}"><b>${s === 0 ? 'Links' : 'Rechts'}</b><span>Pedal tippen</span></div>`).join('');
    ctx.root.append(ui);
    ui.querySelectorAll<HTMLElement>('.rowzone').forEach((z) => {
      zones.push(z);
      z.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pedal(Number(z.dataset.side));
      });
      z.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      const side = k === 'a' || k === 'arrowleft' ? 0 : k === 'd' || k === 'arrowright' ? 1 : null;
      if (side === null) return;
      e.preventDefault();
      pedal(side);
    };
    addEventListener('keydown', onKey);
    cleanup.push(() => removeEventListener('keydown', onKey));
    const iv = setInterval(send, 100);
    cleanup.push(() => clearInterval(iv));
  }

  let shownFin = false;
  let bigUntil = 0;
  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    const buf = ctx.rt.snaps();
    const raw = buf[buf.length - 1].s;
    let lead = 0;
    bikesV.forEach((b, i) => {
      const s = snap.w[i * 4];
      const v = snap.w[i * 4 + 1];
      const crank = snap.w[i * 4 + 3];
      const y = hills.h(s);
      b.g.position.set(s, y, laneZ(i));
      b.g.rotation.z = Math.atan(hills.slope(s));
      for (const w of b.wheels) w.rotation.z -= (v * dt) / 0.46;
      b.crankA += (crank - b.crankA) * Math.min(1, dt * 12);
      b.crank.rotation.z = -b.crankA;
      b.riders.forEach((r, k) => {
        r.position.y = 1.0 + Math.abs(Math.sin(b.crankA + k)) * 0.06;
        r.rotation.z = -Math.min(0.3, v * 0.02);
      });
      lead = Math.max(lead, s);
      barDots[i].style.left = `${Math.min(1, s / L) * 100}%`;
      // Gleichtakt-Bonus im Tandem
      const syncs = raw.p[ctx.teams[i][0]]?.[3] ?? 0;
      if (syncs > b.syncs && i === myTeam && ctx.teams[i].length > 1) {
        bigEl.hidden = false;
        bigEl.textContent = 'Gleichtakt!';
        bigUntil = t + 0.6;
        fx.burst(new THREE.Vector3(s, y + 1.2, laneZ(i)), ['#ffd166', '#ffffff'], 6, 2, 4);
      }
      b.syncs = syncs;
    });
    if (bigUntil && t > bigUntil) {
      bigUntil = 0;
      bigEl.hidden = true;
    }
    // Nächstes Pedal leuchtet
    if (playing) for (const z of zones) z.classList.toggle('ready', Number(z.dataset.side) !== lastSide);
    // Kamera seitlich, folgt dem eigenen Rad
    const focus = playing ? snap.w[myTeam * 4] : lead;
    camX += (focus + 1.5 - camX) * Math.min(1, dt * 4);
    camY += (hills.h(focus) - camY) * Math.min(1, dt * 3);
    const d = st.fitDistance(aspect < 0.8 ? 7.5 : 13, 5);
    st.camera.position.set(camX, camY + 3.0, Math.max(8.5, d));
    st.camera.lookAt(camX, camY + 0.9, 0);
    timeEl.textContent = `${Math.max(0, Math.ceil(BIKE.duration / 1000 - snap.t / 1000))} s`;
    if (playing) {
      const mine = snap.w[myTeam * 4];
      const place = 1 + ctx.teams.filter((_, i) => i !== myTeam && snap.w[i * 4] > mine).length;
      progEl.textContent = raw.w[myTeam * 4 + 2] ? 'Im Ziel!' : `Platz ${place} · ${Math.floor(mine)} m`;
    } else {
      const bi = ctx.teams.findIndex((_, i) => snap.w[i * 4] >= lead);
      progEl.textContent = `Vorne: ${ffa ? (ctx.players[ctx.teams[bi][0]]?.name ?? '?') : TEAM_NAME[bi]} · ${Math.floor(lead)} m`;
    }
    if (playing && raw.w[myTeam * 4 + 2] && !shownFin) {
      shownFin = true;
      sfx.win();
      fx.burst(new THREE.Vector3(L, hills.h(L) + 2, laneZ(myTeam)), ['#ffd166', '#ef476f', '#3a86ff'], 40, 5, 6);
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
