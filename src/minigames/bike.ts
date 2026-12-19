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

/** Tandem-Tour (Trial-Rennen): Darstellung der Host-Simulation (siehe rt/bikeSim.ts), seitlich wie in 2D */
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
  const seg = Math.round((X1 - X0) * 4);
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
  const SX = 0.25;
  for (let x = X0; x < X1; x += SX) {
    const a = hills.h(x);
    const b = hills.h(x + SX);
    fv.push(x, a, 2.6, x + SX, b, 2.6, x, -6, 2.6, x + SX, b, 2.6, x + SX, -6, 2.6, x, -6, 2.6);
  }
  front.setAttribute('position', new THREE.Float32BufferAttribute(fv, 3));
  front.computeVertexNormals();
  sc.add(new THREE.Mesh(front, new THREE.MeshLambertMaterial({ color: '#9a6a3d', side: THREE.DoubleSide })));
  const grassTop = new THREE.BufferGeometry();
  const gv: number[] = [];
  for (let x = X0; x < X1; x += SX) {
    const a = hills.h(x);
    const b = hills.h(x + SX);
    gv.push(x, a + 0.02, 2.6, x + SX, b + 0.02, 2.6, x, a + 0.02, 3.2, x + SX, b + 0.02, 2.6, x + SX, b + 0.02, 3.2, x, a + 0.02, 3.2);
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
  // Kontrollpunkte (hier geht es nach einem Sturz weiter)
  for (let m = BIKE.checkpoint; m < L; m += BIKE.checkpoint) {
    const pole = mesh(new THREE.BoxGeometry(0.08, 1.4, 0.08), '#ffffff');
    pole.position.set(m, hills.h(m) + 0.7, -2.8);
    const flag = mesh(new THREE.BoxGeometry(0.5, 0.32, 0.03), '#ffd166', false);
    flag.position.set(m + 0.27, hills.h(m) + 1.24, -2.8);
    sc.add(pole, flag);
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
  type BikeV = { g: THREE.Group; wheels: THREE.Group[]; crank: THREE.Group; riders: THREE.Group[]; crankA: number; st: number; lastX: number };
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
    return { g, wheels, crank, riders, crankA: 0, st: 0, lastX: 0 };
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
          ? ctx.teams[myTeam][0] === ctx.me
            ? 'Ihr fahrt Tandem: Du gibst Gas (hebt die Nase), dein Partner bremst (senkt die Nase). Sprecht euch ab!'
            : 'Ihr fahrt Tandem: Du bremst (senkt die Nase), dein Partner gibt Gas. In der Luft rettest du schiefe Sprünge!'
          : 'Gas hebt das Vorderrad, Bremse senkt es. In der Luft: Gas kippt nach hinten, Bremse nach vorne. Gerade landen!'
    }</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const progEl = st.hud.querySelector<HTMLElement>('[data-prog]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  const bigEl = st.hud.querySelector<HTMLElement>('[data-big]')!;
  setTimeout(() => (msgEl.hidden = true), 6000);
  const barDots = [...st.hud.querySelectorAll<HTMLElement>('.levbar i')];

  // Rollen: allein beide Knöpfe, im Tandem nur der eigene
  const solo = playing && ctx.teams[myTeam].length === 1;
  const myRole = playing ? ctx.teams[myTeam].indexOf(ctx.me) : -1;
  const sides = solo ? [1, 0] : myRole === 0 ? [0] : myRole === 1 ? [1] : [];
  const held = [false, false];
  const zones: HTMLElement[] = [];
  let ui: HTMLElement | null = null;
  const cleanup: (() => void)[] = [];
  const send = () => playing && ctx.rt.input(bikeInput(held[0], held[1]));
  const set = (k: number, on: boolean) => {
    if (held[k] === on) return;
    held[k] = on;
    if (on) vibrate(10);
    zones.forEach((z) => z.classList.toggle('ready', held[Number(z.dataset.k)]));
    send();
  };
  if (playing) {
    ui = document.createElement('div');
    ui.className = 'rowui';
    // links Bremse, rechts Gas (wie beim Auto)
    ui.innerHTML = sides
      .map((k) => `<div class="rowzone levzone" data-k="${k}"><b>${k === 0 ? 'Gas' : 'Bremse'}</b><span>${k === 0 ? 'halten · Nase hoch' : 'halten · Nase runter'}</span></div>`)
      .join('');
    ctx.root.append(ui);
    ui.querySelectorAll<HTMLElement>('.rowzone').forEach((z) => {
      zones.push(z);
      const k = Number(z.dataset.k);
      z.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        z.setPointerCapture(e.pointerId);
        set(k, true);
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) z.addEventListener(ev, () => set(k, false));
      z.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    });
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const k = key === 'd' || key === 'arrowright' || key === 'arrowup' ? 0 : key === 'a' || key === 'arrowleft' || key === 'arrowdown' ? 1 : null;
      if (k === null || !sides.includes(k)) return;
      e.preventDefault();
      set(k, e.type === 'keydown');
    };
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);
    cleanup.push(() => {
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
    });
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
    const W = 6;
    bikesV.forEach((b, i) => {
      const x = snap.w[i * W];
      const y = snap.w[i * W + 1];
      const a = snap.w[i * W + 2];
      const bst = raw.w[i * W + 3];
      const ctl = raw.w[i * W + 5];
      b.g.position.set(x, y, laneZ(i));
      b.g.rotation.z = a;
      const dx = x - b.lastX;
      b.lastX = x;
      if (Math.abs(dx) < 2) for (const w of b.wheels) w.rotation.z -= dx / 0.46;
      // Pedale drehen bei Gas
      if (ctl & 1 && bst !== 2) b.crankA += dt * 9;
      b.crank.rotation.z = -b.crankA;
      b.riders.forEach((r, k) => {
        r.position.y = 1.0 + Math.abs(Math.sin(b.crankA + k)) * 0.05;
        // nach vorne/hinten lehnen je nach Knopf
        r.rotation.z = ctl & 2 ? -0.25 : ctl & 1 ? 0.12 : 0;
      });
      // Sturz: blinken, Staub
      if (bst === 2 && b.st !== 2) {
        fx.burst(new THREE.Vector3(x, y + 0.6, laneZ(i)), ['#9a6a3d', '#d9c4a0', '#ffffff'], 18, 3, 7);
        if (i === myTeam) {
          sfx.bad();
          vibrate([80, 40, 80]);
          bigEl.hidden = false;
          bigEl.textContent = 'Sturz!';
          bigUntil = t + 1.2;
        }
      }
      b.st = bst;
      b.g.visible = bst !== 2 || Math.sin(t * 22) > 0;
      lead = Math.max(lead, x);
      barDots[i].style.left = `${Math.min(1, x / L) * 100}%`;
    });
    if (bigUntil && t > bigUntil) {
      bigUntil = 0;
      bigEl.hidden = true;
    }
    // Kamera seitlich, folgt dem eigenen Rad
    const focus = playing ? snap.w[myTeam * W] : lead;
    camX += (focus + 1.5 - camX) * Math.min(1, dt * 4);
    camY += (hills.h(focus) + 0.4 - camY) * Math.min(1, dt * 3);
    const d = st.fitDistance(aspect < 0.8 ? 7.5 : 13, 5);
    st.camera.position.set(camX, camY + 3.0, Math.max(8.5, d));
    st.camera.lookAt(camX, camY + 0.9, 0);
    timeEl.textContent = `${Math.max(0, Math.ceil(BIKE.duration / 1000 - snap.t / 1000))} s`;
    if (playing) {
      const mine = snap.w[myTeam * W];
      const place = 1 + ctx.teams.filter((_, i) => i !== myTeam && snap.w[i * W] > mine).length;
      progEl.textContent = raw.w[myTeam * W + 4] ? 'Im Ziel!' : `Platz ${place} · ${Math.floor(mine)} m`;
    } else {
      const bi = ctx.teams.findIndex((_, i) => snap.w[i * W] >= lead);
      progEl.textContent = `Vorne: ${ffa ? (ctx.players[ctx.teams[bi][0]]?.name ?? '?') : TEAM_NAME[bi]} · ${Math.floor(lead)} m`;
    }
    if (playing && raw.w[myTeam * W + 4] && !shownFin) {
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
