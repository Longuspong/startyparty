import * as THREE from 'three';
import { makeRng } from '../core/rng';
import type { CharId } from '../core/types';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { CRANK, START, W, buildTrack, cellPos, crankCourse, finished, place, trackAt, turn, type Card, type Dir, type End, type Piece } from './rt/crankSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TEAM_COL = ['#3a86ff', '#ef476f'];
const TEAM_NAME = ['Blau', 'Rot'];
/** Volle Fahrt bei so vielen Umdrehungen pro Sekunde */
const FULL_RPS = 1.7;

/** Kartensymbol: Schienenstück so, wie es auf dem Bildschirm liegen wird (oben = vorwärts) */
function cardSvg(h: Dir, c: Card) {
  const out = turn(h, c);
  // Eintritt: von der Seite, aus der der Wagen kommt
  const side = (d: number) => (d === 0 ? [50, 0] : d === 1 ? [100, 50] : [0, 50]);
  const from = h === 0 ? [50, 100] : h === 1 ? [0, 50] : [100, 50];
  if (out < 0) return '<svg viewBox="0 0 100 100"><path d="M30 30 L70 70 M70 30 L30 70" stroke="#c33" stroke-width="12" stroke-linecap="round"/></svg>';
  const to = side(out);
  const d = `M${from[0]} ${from[1]} Q50 50 ${to[0]} ${to[1]}`;
  return `<svg viewBox="0 0 100 100"><path d="${d}" stroke="#8a5a33" stroke-width="34" fill="none"/><path d="${d}" stroke="#6c6f80" stroke-width="22" fill="none"/><path d="${d}" stroke="#d9dce6" stroke-width="10" fill="none"/></svg>`;
}

/** Kurbel-Express (Gleisleger): Darstellung der Host-Simulation (siehe rt/crankSim.ts) */
export const crank: MgStart = (ctx) => {
  const course = crankCourse(makeRng(ctx.seed), ctx.teams);
  const { grid } = course;
  const nT = ctx.teams.length;
  const myTeam = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const amDriver = myTeam >= 0 && course.drivers[myTeam] === ctx.me;
  const playing = myTeam >= 0;
  const builderOf = (tm: number) => ctx.teams[tm].find((id) => id !== course.drivers[tm]) ?? course.helpers[tm][0];
  const fieldX = (tm: number) => cellPos(tm, (CRANK.cols - 1) / 2, 0)[0];
  const LEN = CRANK.rows * CRANK.cell;

  const st = new Stage3D(ctx.root, { bg: '#bfe6ff', fog: [26, 60], shadow: 12 });
  const sc = st.scene;
  const fx = new Particles();
  sc.add(fx.group);

  // ---------- Gelände ----------
  const grass = mesh(new THREE.BoxGeometry(60, 0.4, LEN + 40), '#7cc464');
  grass.position.set(0, -0.35, -LEN / 2);
  grass.receiveShadow = true;
  sc.add(grass);
  const lineMat = new THREE.MeshBasicMaterial({ color: '#c99b62' });
  for (let tm = 0; tm < nT; tm++) {
    const fw = CRANK.cols * CRANK.cell;
    const field = mesh(new THREE.BoxGeometry(fw + 0.3, 0.3, LEN + 0.3), '#e3c48f', false);
    field.position.set(fieldX(tm), -0.15, -LEN / 2);
    field.receiveShadow = true;
    sc.add(field);
    // feine Gitterlinien
    for (let c = 1; c < CRANK.cols; c++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.03, LEN), lineMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set(fieldX(tm) - fw / 2 + c * CRANK.cell, 0.005, -LEN / 2);
      sc.add(l);
    }
    for (let r = 1; r < CRANK.rows; r++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(fw, 0.03), lineMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set(fieldX(tm), 0.005, -r * CRANK.cell);
      sc.add(l);
    }
    // Hindernisse: Felsen, Bäume, Teiche
    for (let r = 0; r < CRANK.rows; r++)
      for (let c = 0; c < CRANK.cols; c++) {
        const k = grid[r][c];
        if (!k) continue;
        const [x, z] = cellPos(tm, c, r);
        const g = new THREE.Group();
        if (k === 1) {
          for (let i = 0; i < 2; i++) {
            const m = mesh(new THREE.DodecahedronGeometry(0.5 - i * 0.15, 0), i ? '#8d8a99' : '#a3a0b0');
            m.position.set(i * 0.35 - 0.1, 0.35 - i * 0.1, i * 0.25);
            m.rotation.set(r + i, c, 0);
            g.add(m);
          }
        } else if (k === 2) {
          const trunk = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 5), '#7a5234');
          trunk.position.y = 0.25;
          const top = mesh(new THREE.ConeGeometry(0.6, 1.4, 7), (r + c) % 2 ? '#2f7d5a' : '#3a9468');
          top.position.y = 1.1;
          g.add(trunk, top);
        } else {
          const water = mesh(new THREE.BoxGeometry(CRANK.cell, 0.1, CRANK.cell), '#3f8fd0', false);
          water.position.y = 0.02;
          g.add(water);
          const lily = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 7), '#5bbf6a', false);
          lily.position.set(0.3, 0.09, -0.2);
          g.add(lily);
        }
        g.position.set(x, 0, z);
        sc.add(g);
      }
    // Startbahnhof und Ziel
    const [sx, sz] = cellPos(tm, START.c, 0);
    const pad = mesh(new THREE.BoxGeometry(1.5, 0.12, 1.2), '#ffffff', false);
    pad.position.set(sx, 0.02, sz + 1.3);
    sc.add(pad);
  }
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const tree = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 5), '#7a5234');
    trunk.position.y = 0.3;
    const top = mesh(new THREE.ConeGeometry(0.8, 1.8, 7), i % 3 ? '#2f7d5a' : '#3a9468');
    top.position.y = 1.4;
    tree.add(trunk, top);
    tree.position.set(side * (CRANK.lane / 2 + 5.5 + (i % 3) * 1.2), 0, 4 - i * 3.2);
    sc.add(tree);
  }
  const arch = new THREE.Group();
  const aw = CRANK.lane + CRANK.cols * CRANK.cell;
  for (const x of [-aw / 2, aw / 2]) {
    const p = mesh(new THREE.BoxGeometry(0.3, 3.2, 0.3), '#ffffff');
    p.position.set(x, 1.6, 0);
    arch.add(p);
  }
  const banner = textSprite('ZIEL', { size: 80, bg: '#ffd166', scale: 1.1 });
  banner.position.set(0, 3.2, 0);
  arch.add(banner);
  const fline = mesh(new THREE.BoxGeometry(aw, 0.05, 0.4), '#ffffff', false);
  fline.position.y = 0.05;
  arch.add(fline);
  arch.position.z = -LEN - 0.2;
  sc.add(arch);

  // ---------- Schienen ----------
  const railMat = new THREE.MeshLambertMaterial({ color: '#8c90a3' });
  const sleeperMat = new THREE.MeshLambertMaterial({ color: '#8a5a33' });
  const sleeperGeo = new THREE.BoxGeometry(0.9, 0.06, 0.16);
  const tracks: { cards: number; group: THREE.Group; pieces: Piece[] }[] = [];
  for (let tm = 0; tm < nT; tm++) {
    const group = new THREE.Group();
    sc.add(group);
    tracks.push({ cards: 0, group, pieces: [] });
  }
  const addPiece = (tm: number, pieces: Piece[], i: number) => {
    const g = new THREE.Group();
    const pts: THREE.Vector3[][] = [[], []];
    const N = 8;
    for (let k = 0; k <= N; k++) {
      const a = trackAt(tm, pieces, i + Math.min(0.999, k / N));
      const nx = Math.cos(a.face);
      const nz = -Math.sin(a.face);
      pts[0].push(new THREE.Vector3(a.x + nx * 0.3, 0.1, a.z + nz * 0.3));
      pts[1].push(new THREE.Vector3(a.x - nx * 0.3, 0.1, a.z - nz * 0.3));
      if (k % 3 === 1) {
        const s = new THREE.Mesh(sleeperGeo, sleeperMat);
        s.position.set(a.x, 0.03, a.z);
        s.rotation.y = a.face;
        g.add(s);
      }
    }
    for (const p of pts) {
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), N, 0.05, 4), railMat);
      g.add(tube);
    }
    g.scale.setScalar(0.01);
    g.userData.grow = 0;
    tracks[tm].group.add(g);
  };
  // Wo als Nächstes gelegt wird (leuchtendes Feld)
  const nextMarks = Array.from({ length: nT }, (_, tm) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(CRANK.cell * 0.9, 0.04, CRANK.cell * 0.9), new THREE.MeshBasicMaterial({ color: TEAM_COL[tm], transparent: true, opacity: 0.4 }));
    m.position.y = 0.04;
    sc.add(m);
    return m;
  });

  // ---------- Wagen und Bauer ----------
  const charOf = (id: string): CharId => (ctx.players[id]?.char as CharId) ?? 'penguin';
  const tag = (id: string, extra: string) => {
    const isMe = id === ctx.me;
    return textSprite(isMe ? `DU · ${extra}` : extra, { size: 42, bg: isMe ? '#ffd166' : '#ffffff', scale: 0.3 });
  };
  const carts = new Map<string, { g: THREE.Group; wheels: THREE.Mesh[]; rotor: THREE.Group; body: THREE.Group; team: number; bump: number; roll: number }>();
  course.drivers.forEach((id, tm) => {
    const g = new THREE.Group();
    const base = mesh(new THREE.BoxGeometry(0.95, 0.4, 1.3), TEAM_COL[tm]);
    base.position.y = 0.45;
    const rim = mesh(new THREE.BoxGeometry(1.02, 0.1, 1.38), '#ffffff', false);
    rim.position.y = 0.68;
    g.add(base, rim);
    const wheels: THREE.Mesh[] = [];
    for (const [x, z] of [[-0.5, -0.42], [0.5, -0.42], [-0.5, 0.42], [0.5, 0.42]]) {
      const w = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10), '#2b2340');
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.24, z);
      g.add(w);
      wheels.push(w);
    }
    const rotor = new THREE.Group();
    rotor.add(mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 16), '#ffd166', false));
    for (let k = 0; k < 3; k++) {
      const sp = mesh(new THREE.BoxGeometry(0.05, 0.64, 0.05), '#ffd166', false);
      sp.rotation.z = (k / 3) * Math.PI;
      rotor.add(sp);
    }
    rotor.rotation.y = Math.PI / 2;
    rotor.position.set(0, 1.15, -0.4);
    const axle = mesh(new THREE.BoxGeometry(0.1, 0.45, 0.1), '#8a5a33', false);
    axle.position.set(0, 0.9, -0.4);
    g.add(rotor, axle);
    const body = buildChar(charOf(id));
    body.scale.setScalar(0.5);
    body.position.set(0, 0.72, 0.2);
    body.rotation.y = Math.PI;
    g.add(body);
    const t = tag(id, ctx.players[id]?.name ?? 'Kurbler');
    t.position.set(0, 1.95, 0.2);
    g.add(t);
    sc.add(g);
    carts.set(id, { g, wheels, rotor, body, team: tm, bump: 0, roll: 0 });
  });
  const workers = new Map<string, { g: THREE.Group; body: THREE.Group; arm: THREE.Group; team: number; swing: number; act: number; lx: number; lz: number; hop: number }>();
  for (let tm = 0; tm < nT; tm++) {
    const id = builderOf(tm);
    const helper = id.startsWith('_h');
    const g = new THREE.Group();
    const body = buildChar(helper ? 'penguin' : charOf(id));
    body.scale.setScalar(helper ? 0.5 : 0.58);
    g.add(body);
    const arm = new THREE.Group();
    arm.position.set(0.3, 0.5, -0.1);
    const hs = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5), '#8a5a33', false);
    hs.position.y = 0.25;
    const hh = mesh(new THREE.BoxGeometry(0.24, 0.12, 0.12), '#6c6f80', false);
    hh.position.y = 0.52;
    arm.add(hs, hh);
    g.add(arm);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 18), new THREE.MeshBasicMaterial({ color: TEAM_COL[tm], side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    g.add(ring);
    const t = tag(id, helper ? 'Helfer' : (ctx.players[id]?.name ?? 'Bauer'));
    t.position.y = 1.45;
    g.add(t);
    sc.add(g);
    workers.set(id, { g, body, arm, team: tm, swing: 0, act: 0, lx: 0, lz: 0, hop: 0 });
  }

  // ---------- HUD ----------
  const roleTxt = !playing
    ? 'Zuschauen'
    : amDriver
      ? 'Du kurbelst! Kreise mit dem Finger auf dem Rad. In Kurven langsam, sonst springt der Wagen raus!'
      : 'Du legst die Schienen! Tippe eine Karte, um das nächste Stück zu legen. Weiche Felsen, Bäumen und Teichen aus.';
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>60</span><span class="hudpill" data-prog></span></div><div class="hudmsg" data-intro>${roleTxt}</div><div class="hudmsg gwarn" data-warn hidden></div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const progEl = st.hud.querySelector<HTMLElement>('[data-prog]')!;
  const introEl = st.hud.querySelector<HTMLElement>('[data-intro]')!;
  const warnEl = st.hud.querySelector<HTMLElement>('[data-warn]')!;
  setTimeout(() => (introEl.hidden = true), 7000);
  const warn = (txt: string, good = false) => {
    warnEl.hidden = !txt;
    if (txt) warnEl.textContent = txt;
    warnEl.classList.toggle('good', good);
  };

  // ---------- Bauer: drei Karten + Tauschen ----------
  const cleanup: (() => void)[] = [];
  let cardsUi: HTMLElement | null = null;
  let want: { x: number; y: number } | null = null;
  let wantUntil = 0;
  let lastSent = 0;
  let localEnd: End = { ...START };
  let localHand: Card[] = [0, 0, 0];
  let localLaid = 1;
  let localSwaps = 0;
  let uiKey = '';
  if (playing && !amDriver) {
    cardsUi = document.createElement('div');
    cardsUi.className = 'gcards';
    cardsUi.innerHTML = `${[0, 1, 2].map((i) => `<button class="gcard" data-slot="${i}"></button>`).join('')}<button class="gswap" data-swap>Neue<br>Karten</button>`;
    ctx.root.append(cardsUi);
    const onTap = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      e.preventDefault();
      if (b.dataset.swap !== undefined) {
        want = { x: localSwaps / 100, y: 0.8 };
        sfx.tap();
      } else {
        const i = Number(b.dataset.slot);
        if (!place(grid, localEnd, localHand[i])) {
          b.classList.remove('shake');
          void b.offsetWidth;
          b.classList.add('shake');
          sfx.bad();
          return;
        }
        want = { x: localLaid / 100, y: (i + 1) * 0.2 };
        b.classList.add('used');
        sfx.step();
        vibrate(15);
      }
      wantUntil = performance.now() + 1500;
      lastSent = 0;
    };
    cardsUi.addEventListener('pointerdown', onTap);
    cardsUi.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    // Tastatur: 1/2/3 und Leertaste
    const onKey = (e: KeyboardEvent) => {
      const i = ['1', '2', '3'].indexOf(e.key);
      const btn = i >= 0 ? cardsUi!.querySelector<HTMLElement>(`[data-slot="${i}"]`) : e.key === ' ' ? cardsUi!.querySelector<HTMLElement>('[data-swap]') : null;
      if (btn) btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    };
    addEventListener('keydown', onKey);
    cleanup.push(() => removeEventListener('keydown', onKey));
  }
  const renderCards = () => {
    if (!cardsUi) return;
    const done = finished(localEnd);
    const k = `${localLaid}|${localHand.join()}|${localEnd.h}|${done}`;
    if (k === uiKey) return;
    uiKey = k;
    cardsUi.querySelectorAll<HTMLButtonElement>('.gcard').forEach((b, i) => {
      const c = localHand[i];
      const ok = !done && !!place(grid, localEnd, c);
      b.innerHTML = cardSvg(localEnd.h, c);
      b.classList.toggle('off', !ok);
      b.classList.remove('used');
    });
    cardsUi.classList.toggle('done', done);
  };

  // ---------- Kurbler: Kurbelrad ----------
  let crankUi: HTMLElement | null = null;
  let rate = 0;
  let spin = 0;
  let acc = 0;
  let lastAng: number | null = null;
  let lastSend = 0;
  let sentRate = -1;
  if (playing && amDriver) {
    crankUi = document.createElement('div');
    crankUi.className = 'crankui';
    crankUi.innerHTML = '<div class="crankwheel"><i></i><b></b></div><span>Kreise hier!</span>';
    ctx.root.append(crankUi);
    const wheel = crankUi.querySelector<HTMLElement>('.crankwheel')!;
    const knob = wheel.querySelector('b')!;
    const angAt = (e: PointerEvent) => {
      const r = wheel.getBoundingClientRect();
      return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
    };
    let pid: number | null = null;
    wheel.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pid = e.pointerId;
      wheel.setPointerCapture(e.pointerId);
      lastAng = angAt(e);
    });
    wheel.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      const a = angAt(e);
      if (lastAng !== null) {
        let d = a - lastAng;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        acc += Math.min(1.5, Math.abs(d));
      }
      lastAng = a;
      knob.style.transform = `rotate(${a}rad)`;
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      lastAng = null;
    };
    wheel.addEventListener('pointerup', up);
    wheel.addEventListener('pointercancel', up);
    wheel.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    let lastKey = '';
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'a' && e.key !== 'd') return;
      e.preventDefault();
      const k = e.key === 'ArrowLeft' || e.key === 'a' ? 'l' : 'r';
      if (k !== lastKey) acc += Math.PI / 2;
      lastKey = k;
    };
    addEventListener('keydown', onKey);
    cleanup.push(() => removeEventListener('keydown', onKey));
  }

  // ---------- Kamera ----------
  let camZ = 0;
  let camX = playing ? fieldX(myTeam) : 0;
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
    if (playing) {
      const w = ctx.root.clientWidth || 1;
      const h = ctx.root.clientHeight || 1;
      // unten liegen Karten bzw. Kurbelrad: Bild etwas nach oben schieben
      st.camera.setViewOffset(w, h, 0, h * (amDriver ? 0.24 : 0.14), w, h);
    }
  });
  const lastFin = [0, 0];
  const sOf = (tm: number, x: number, z: number) => {
    // Position des Wagens -> Index des Stücks, auf dem er steht
    const pcs = tracks[tm].pieces;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < pcs.length; i++) {
      const [cx, cz] = cellPos(tm, pcs[i].c, pcs[i].r);
      const d = Math.hypot(cx - x, cz - z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };

  st.start((dt, t) => {
    fx.update(dt);
    const now = performance.now();
    if (crankUi) {
      const w = acc / Math.max(dt, 0.001);
      acc = 0;
      const target = Math.min(1, w / (FULL_RPS * Math.PI * 2));
      rate += (target - rate) * (1 - Math.exp(-dt * (target > rate ? 6 : 3)));
      if (rate < 0.02) rate = 0;
      spin += rate * dt * 12;
      crankUi.querySelector<HTMLElement>('i')!.style.transform = `rotate(${spin}rad)`;
      const r = Math.round(rate * 100) / 100;
      if (Math.abs(r - sentRate) > 0.04 || now - lastSend > 250) {
        sentRate = r;
        lastSend = now;
        ctx.rt.input({ x: r, y: 0, b: false });
      }
    }
    const buf = ctx.rt.snaps();
    const raw = buf.length ? buf[buf.length - 1].s : null;
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap || !raw) return;

    // Schienen aus dem neuesten Schnappschuss (diskrete Werte nicht weichzeichnen)
    for (let tm = 0; tm < nT; tm++) {
      const o = W.start(nT, tm);
      const n = Math.round(raw.w[o]);
      const tr = tracks[tm];
      if (n !== tr.cards) {
        const cards = Array.from({ length: n }, (_, i) => Math.round(raw.w[o + 5 + i]) as Card);
        const { pieces, end } = buildTrack(cards);
        for (let i = tr.cards; i < n; i++) addPiece(tm, pieces, i);
        if (n > tr.cards && tr.cards > 0) {
          const last = pieces[n - 1];
          const [x, z] = cellPos(tm, last.c, last.r);
          fx.burst(new THREE.Vector3(x, 0.3, z), ['#d9b77e', '#ffffff'], 6, 2, 5);
          if (tm === myTeam && !amDriver) sfx.plus();
        }
        tr.cards = n;
        tr.pieces = pieces;
        const nc = end.c + (end.h === 1 ? 1 : end.h === 2 ? -1 : 0);
        const nr = end.r + (end.h === 0 ? 1 : 0);
        const mk = nextMarks[tm];
        mk.visible = !finished(end) && nr < CRANK.rows;
        const [mx, mz] = cellPos(tm, nc, Math.min(nr, CRANK.rows - 1));
        mk.position.x = mx;
        mk.position.z = mz;
        if (tm === myTeam) {
          localEnd = end;
          localLaid = n;
        }
      }
      if (tm === myTeam) {
        localHand = [raw.w[o + 1], raw.w[o + 2], raw.w[o + 3]].map((v) => Math.round(v) as Card);
        localSwaps = Math.round(raw.w[o + 4]);
      }
      for (const g of tr.group.children) {
        if (g.userData.grow < 1) {
          g.userData.grow = Math.min(1, g.userData.grow + dt * 6);
          g.scale.setScalar(Math.max(0.01, g.userData.grow));
        }
      }
      nextMarks[tm].material.opacity = 0.25 + Math.abs(Math.sin(t * 4)) * 0.3;
      const fin = raw.w[tm] ?? 0;
      if (fin && !lastFin[tm]) {
        fx.burst(new THREE.Vector3(fieldX(tm), 1.5, -LEN), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 40, 5, 6);
        sfx.win();
      }
      lastFin[tm] = fin;
    }
    // Karten anzeigen; gewünschten Zug wiederholt schicken, bis der Host ihn übernommen hat
    if (cardsUi) {
      if (want && (localLaid > Math.round(want.x * 100) && want.y < 0.7)) want = null;
      if (want && want.y > 0.7 && localSwaps > Math.round(want.x * 100)) want = null;
      if (want && now > wantUntil) {
        want = null;
        uiKey = '';
      }
      if (want && now - lastSent > 120) {
        lastSent = now;
        ctx.rt.input({ x: want.x, y: want.y, b: false });
      }
      renderCards();
    }

    // Wagen
    let mineZ = 0;
    let mineV = 0;
    let mineS = 0;
    let mineX = 0;
    let lead = 0;
    for (const [id, c] of carts) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, face, bump, v] = e;
      c.g.position.set(x, 0, z);
      c.g.rotation.y = face + Math.PI;
      c.roll += v * dt * 7;
      for (const w of c.wheels) w.rotation.x = -c.roll;
      c.rotor.rotation.z = -t * v * 5;
      c.body.rotation.z = Math.sin(t * v * 5) * 0.1;
      if (bump && !c.bump) {
        fx.burst(new THREE.Vector3(x, 0.8, z), ['#ffffff', '#ffd166', '#8a5a33'], 18, 3, 6);
        sfx.bad();
        if (c.team === myTeam) vibrate([80, 40, 80]);
      }
      c.bump = bump;
      c.g.rotation.z = bump ? Math.sin(t * 40) * 0.12 : 0;
      c.g.position.y = bump ? Math.abs(Math.sin(t * 20)) * 0.15 : 0;
      lead = Math.min(lead, z);
      if (c.team === myTeam) {
        mineZ = z;
        mineX = x;
        mineV = v;
        mineS = sOf(c.team, x, z);
      }
    }
    // Bauer
    for (const [id, w] of workers) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, , , act] = e;
      const moved = Math.hypot(x - w.lx, z - w.lz);
      w.lx = x;
      w.lz = z;
      w.g.position.set(x, 0, z);
      if (moved > 0.002) w.hop += moved * 2.5;
      const hopY = moved > 0.002 ? Math.abs(Math.sin(w.hop)) * 0.4 : 0;
      w.body.position.y += (hopY - w.body.position.y) * Math.min(1, dt * 20);
      if (act > 0.5 && w.act <= 0.5) w.swing = 1;
      w.act = act;
      w.swing = Math.max(0, w.swing - dt * 3.5);
      w.arm.rotation.x = -Math.sin(w.swing * Math.PI) * 1.6;
    }
    // Hinweise
    if (playing) {
      const tr = tracks[myTeam];
      let dc = Infinity;
      for (let i = mineS; i < tr.pieces.length && i < mineS + 3; i++)
        if (tr.pieces[i].din !== tr.pieces[i].dout) {
          dc = i - mineS;
          break;
        }
      const ahead = tr.cards - mineS;
      if (lastFin[myTeam]) warn('');
      else if (amDriver && dc <= 1 && mineV > CRANK.curve * 0.92) warn('Langsam! Kurve!');
      else if (amDriver && ahead <= 1 && !finished(localEnd)) warn('Warte auf Schienen …');
      else if (!amDriver && ahead <= 1 && !finished(localEnd)) warn('Schnell! Der Wagen holt dich ein!');
      else if (!amDriver && ahead > CRANK.lead && !finished(localEnd)) warn('Super! Warte kurz, bis der Wagen aufholt.', true);
      else if (!amDriver && finished(localEnd)) warn('Strecke fertig! Jetzt kurbeln, kurbeln!', true);
      else warn('');
    }
    // HUD
    timeEl.textContent = String(Math.max(0, Math.ceil(60 - snap.t / 1000)));
    progEl.textContent = ctx.teams
      .map((_, tm) => {
        const c = carts.get(course.drivers[tm]);
        const m = c ? Math.max(0, Math.min(LEN, -c.g.position.z)) : 0;
        return `${TEAM_NAME[tm]} ${raw.w[tm] ? 'im Ziel!' : `${Math.round((m / LEN) * 100)} %`}`;
      })
      .join(' · ');
    // Kamera: Bauer schaut aufs Ende der Strecke, Kurbler auf den Wagen; Zuschauer auf beide Felder
    let fz = lead;
    let fxp = 0;
    if (playing) {
      fxp = fieldX(myTeam);
      if (amDriver) {
        // Wagen gut sichtbar über dem Kurbelrad, ganzes Feld in der Breite
        fz = mineZ - 1.6;
        fxp = fieldX(myTeam) * 0.5 + mineX * 0.5;
      }
      else {
        const me = workers.get(ctx.me);
        fz = me ? Math.min(mineZ - 1, me.g.position.z + 2.5) : mineZ;
      }
    }
    camZ += (fz - camZ) * (1 - Math.exp(-dt * 3));
    camX += (fxp - camX) * (1 - Math.exp(-dt * 3));
    const back = (playing ? (aspect < 0.8 ? 1 + (0.8 - aspect) * 1.3 : 1) : 1.9) * (amDriver ? 1.25 : 1);
    st.camera.position.set(camX, 8.2 * back, camZ + 5.4 * back);
    st.camera.lookAt(camX, 0, camZ - 3);
  });

  return {
    stop() {
      if (crankUi) {
        ctx.rt.input({ x: 0, y: 0, b: false });
        crankUi.remove();
      }
      cardsUi?.remove();
      for (const c of cleanup) c();
      st.stop();
    },
    score: () => 0,
  };
};
