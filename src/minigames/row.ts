import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { makeRng } from '../core/rng';
import type { CharId } from '../core/types';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { ROW, nearest, rowCourse, tangent } from './rt/rowSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TEAM_COL = ['#3a86ff', '#ef476f'];

/** Ruder-Rennen: Darstellung der Host-Simulation (siehe rt/rowSim.ts) */
export const row: MgStart = (ctx) => {
  const course = rowCourse(makeRng(ctx.seed));
  const { pts, rocks } = course;
  const nT = ctx.teams.length;
  const myTeam = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const playing = myTeam >= 0;
  const solo = ctx.teams.every((t) => t.length === 1);
  /** 0 = linkes Ruder, 1 = rechtes, -1 = beide (allein im Boot) */
  const mySide = !playing ? -1 : ctx.teams[myTeam].length === 1 ? -1 : ctx.teams[myTeam].indexOf(ctx.me) === 0 ? 0 : 1;
  const colOf = (tm: number) => (solo ? (CHAR_BY_ID[ctx.players[ctx.teams[tm][0]]?.char as CharId]?.color ?? TEAM_COL[tm]) : TEAM_COL[tm]);
  const nameOf = (tm: number) => (tm === myTeam ? (solo ? 'Du' : 'Ihr') : solo ? (ctx.players[ctx.teams[tm][0]]?.name ?? '?') : tm === 0 ? 'Blau' : 'Rot');

  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', fog: [22, 55], shadow: 10 });
  const sc = st.scene;
  const fx = new Particles();
  sc.add(fx.group);

  // ---------- Landschaft ----------
  const grass = mesh(new THREE.PlaneGeometry(200, ROW.len + 80), '#7cc464', false);
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(0, -0.02, -ROW.len / 2);
  grass.receiveShadow = true;
  sc.add(grass);
  const ribbon = (half: number, y: number, color: string) => {
    const pos: number[] = [];
    const idx: number[] = [];
    pts.forEach(([x, z], i) => {
      const [tx, tz] = tangent(pts, i);
      pos.push(x + tz * half, y, z - tx * half, x - tz * half, y, z + tx * half);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    sc.add(m);
    return m;
  };
  ribbon(ROW.width / 2 + 0.7, 0.0, '#e3c48f');
  ribbon(ROW.width / 2, 0.02, '#3f8fd0');
  // Wellen-Striche, die mit der Strömung treiben
  const streaks: { m: THREE.Mesh; s: number; off: number }[] = [];
  const streakMat = new THREE.MeshBasicMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.55 });
  const rr = makeRng(ctx.seed + 7);
  for (let k = 0; k < 70; k++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.6), streakMat);
    m.rotation.x = -Math.PI / 2;
    sc.add(m);
    streaks.push({ m, s: rr.next() * ROW.len, off: (rr.next() - 0.5) * (ROW.width - 0.6) });
  }
  // Bäume und Büsche am Ufer
  for (let s = 0; s < ROW.len + 10; s += 2.2) {
    const i = Math.min(pts.length - 1, Math.round(s / ROW.step));
    const [x, z] = pts[i];
    const [tx, tz] = tangent(pts, i);
    for (const side of [-1, 1]) {
      if (rr.chance(0.35)) continue;
      const d = ROW.width / 2 + 1.4 + rr.next() * 4;
      const tree = new THREE.Group();
      if (rr.chance(0.7)) {
        const trunk = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 5), '#7a5234');
        trunk.position.y = 0.25;
        const top = mesh(new THREE.ConeGeometry(0.6 + rr.next() * 0.3, 1.5, 7), rr.chance(0.5) ? '#2f7d5a' : '#3a9468');
        top.position.y = 1.1;
        tree.add(trunk, top);
      } else {
        const bush = mesh(new THREE.DodecahedronGeometry(0.45, 0), '#4caf50');
        bush.position.y = 0.25;
        tree.add(bush);
      }
      tree.position.set(x + tz * side * d, 0, z - tx * side * d);
      sc.add(tree);
    }
  }
  for (const r of rocks) {
    const m = mesh(new THREE.DodecahedronGeometry(r.r, 0), '#9a97a8');
    m.position.set(r.x, 0.1, r.z);
    m.rotation.set(r.x, r.z, 0);
    sc.add(m);
  }
  // Start- und Zielbogen
  const gate = (i: number, label: string, col: string) => {
    const [x, z] = pts[i];
    const [tx, tz] = tangent(pts, i);
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const p = mesh(new THREE.BoxGeometry(0.25, 3, 0.25), '#ffffff');
      p.position.set(side * (ROW.width / 2 + 0.4), 1.5, 0);
      g.add(p);
    }
    const b = textSprite(label, { size: 70, bg: col, scale: 1 });
    b.position.y = 3;
    g.add(b);
    g.position.set(x, 0, z);
    g.rotation.y = Math.atan2(tx, tz);
    sc.add(g);
  };
  gate(pts.length - 1, 'ZIEL', '#ffd166');

  // ---------- Boote ----------
  type BoatView = { g: THREE.Group; oars: THREE.Group[]; team: number; bump: number; lastT: [number, number]; solo: boolean; useSide: number };
  const boats: BoatView[] = [];
  for (let tm = 0; tm < nT; tm++) {
    const g = new THREE.Group();
    // Rumpf: spitz an beiden Enden (Sechseck, in die Länge gezogen)
    const hull = mesh(new THREE.CylinderGeometry(1, 0.75, 0.34, 6), colOf(tm));
    hull.scale.set(0.45, 1, 1.05);
    hull.position.y = 0.12;
    const rim = mesh(new THREE.CylinderGeometry(1, 1, 0.05, 6), '#ffffff', false);
    rim.scale.set(0.47, 1, 1.08);
    rim.position.y = 0.3;
    const inner = mesh(new THREE.CylinderGeometry(1, 1, 0.02, 6), '#8a5a33', false);
    inner.scale.set(0.36, 1, 0.85);
    inner.position.y = 0.33;
    g.add(hull, rim, inner);
    // Stechpaddel (wie im Kanu): fast senkrecht neben dem Boot, Griff oben, Blatt im Wasser.
    // Im 2 gegen 2 paddelt jeder auf seiner Seite, allein wechselt man mit dem einen Paddel die Seite.
    const crew = ctx.teams[tm];
    const solo = crew.length < 2;
    const oars: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      const z = solo ? 0 : side < 0 ? -0.35 : 0.35;
      pivot.position.set(side * 0.36, 0.9, z);
      const paddle = new THREE.Group();
      const shaft = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 5), '#b07a45', false);
      shaft.position.y = -0.42;
      const grip = mesh(new THREE.BoxGeometry(0.16, 0.05, 0.05), '#8a5a33', false);
      grip.position.y = 0.08;
      const blade = mesh(new THREE.BoxGeometry(0.035, 0.38, 0.2), '#f4e2bd', false);
      blade.position.y = -0.98;
      const tip = mesh(new THREE.BoxGeometry(0.036, 0.05, 0.12), '#e0c999', false);
      tip.position.y = -1.18;
      paddle.add(shaft, grip, blade, tip);
      // Blatt schaut nach außen vom Boot weg
      paddle.rotation.z = side * 0.32;
      pivot.add(paddle);
      g.add(pivot);
      oars.push(pivot);
    }
    if (solo) oars[0].visible = false;
    crew.forEach((id, k) => {
      const body = buildChar((ctx.players[id]?.char as CharId) ?? 'penguin');
      body.scale.setScalar(0.45);
      body.rotation.y = Math.PI;
      body.position.set(0, 0.25, crew.length > 1 ? (k === 0 ? -0.35 : 0.35) : 0);
      g.add(body);
      if (id === ctx.me) {
        const tag = textSprite(mySide < 0 ? 'DU' : `DU · ${mySide === 0 ? 'links' : 'rechts'}`, { size: 44, bg: '#ffd166', scale: 0.32 });
        tag.position.set(0, 1.5, body.position.z);
        g.add(tag);
      }
    });
    sc.add(g);
    boats.push({ g, oars, team: tm, bump: 0, lastT: [9, 9], solo, useSide: 1 });
  }

  // ---------- Steuerung: nach unten ziehen = Ruderschlag ----------
  const strokes = [0, 0];
  const lastLocal = [-9, -9];
  let lastSend = 0;
  let ui: HTMLElement | null = null;
  const zones: HTMLElement[] = [];
  const cleanup: (() => void)[] = [];
  const send = (force = false) => {
    const now = performance.now();
    if (!force && now - lastSend < 100) return;
    lastSend = now;
    if (mySide < 0) ctx.rt.input({ x: (strokes[0] % 64) / 100, y: (strokes[1] % 64) / 100, b: false });
    else ctx.rt.input({ x: (strokes[mySide] % 64) / 100, y: 0, b: false });
  };
  const pull = (side: number) => {
    strokes[side]++;
    lastLocal[side] = performance.now() / 1000;
    sfx.step();
    vibrate(10);
    send(true);
    zones[mySide < 0 ? side : 0]?.classList.remove('pulse');
    void zones[mySide < 0 ? side : 0]?.offsetWidth;
    zones[mySide < 0 ? side : 0]?.classList.add('pulse');
  };
  if (playing) {
    ui = document.createElement('div');
    ui.className = `rowui ${mySide < 0 ? 'both' : 'one'}`;
    const label = (s: number) => (s === 0 ? 'Links' : 'Rechts');
    ui.innerHTML =
      mySide < 0
        ? `<div class="rowzone" data-side="0"><b>${label(0)}</b><span>⇣ ziehen</span><i></i></div><div class="rowzone" data-side="1"><b>${label(1)}</b><span>⇣ ziehen</span><i></i></div>`
        : // nur auf der eigenen Seite, die andere Hälfte bleibt frei
          `${mySide === 1 ? '<div class="rowgap"></div>' : ''}<div class="rowzone" data-side="${mySide}"><b>Dein Ruder: ${label(mySide)}</b><span>⇣ ziehen – im Takt mit deinem Partner!</span><i></i></div>${mySide === 0 ? '<div class="rowgap"></div>' : ''}`;
    ctx.root.append(ui);
    ui.querySelectorAll<HTMLElement>('.rowzone').forEach((z) => {
      zones.push(z);
      const side = Number(z.dataset.side);
      const touches = new Map<number, { y: number; armed: boolean }>();
      z.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        z.setPointerCapture(e.pointerId);
        touches.set(e.pointerId, { y: e.clientY, armed: true });
      });
      z.addEventListener('pointermove', (e) => {
        const tch = touches.get(e.pointerId);
        if (!tch) return;
        const dy = e.clientY - tch.y;
        // nach unten gezogen = Schlag; wieder hochgehen macht den nächsten Schlag scharf
        if (tch.armed && dy > 34) {
          tch.armed = false;
          tch.y = e.clientY;
          pull(side);
        } else if (!tch.armed && dy < -22) {
          tch.armed = true;
          tch.y = e.clientY;
        } else if (tch.armed && dy < 0) tch.y = e.clientY;
        else if (!tch.armed && dy > 0) tch.y = e.clientY;
      });
      const up = (e: PointerEvent) => touches.delete(e.pointerId);
      z.addEventListener('pointerup', up);
      z.addEventListener('pointercancel', up);
      z.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    });
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      const s = k === 'a' || k === 'ArrowLeft' ? 0 : k === 'd' || k === 'ArrowRight' ? 1 : k === ' ' && mySide >= 0 ? mySide : -1;
      if (s < 0 || e.repeat) return;
      if (mySide >= 0 && s !== mySide) return;
      e.preventDefault();
      pull(s);
    };
    addEventListener('keydown', onKey);
    cleanup.push(() => removeEventListener('keydown', onKey));
  }

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>60</span><span class="hudpill" data-prog></span></div><div class="hudmsg" data-intro>${
    !playing ? 'Wer ist zuerst im Ziel?' : mySide < 0 ? 'Links und rechts nach unten ziehen! Beide zusammen = geradeaus, nur eine Seite = lenken.' : 'Zieh nach unten, um zu rudern. Rudert nur einer, dreht das Boot – sprecht euch ab!'
  }</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const progEl = st.hud.querySelector<HTMLElement>('[data-prog]')!;
  const introEl = st.hud.querySelector<HTMLElement>('[data-intro]')!;
  setTimeout(() => (introEl.hidden = true), 6500);

  // ---------- Kamera ----------
  let camIdx = 0;
  const cam = new THREE.Vector3(0, 6, 6);
  const look = new THREE.Vector3(0, 0, -4);
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
    if (playing) {
      const w = ctx.root.clientWidth || 1;
      const h = ctx.root.clientHeight || 1;
      st.camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    }
  });
  const lastFin = [0, 0];

  st.start((dt, t) => {
    fx.update(dt);
    if (playing) send();
    const now = performance.now() / 1000;
    zones.forEach((z) => {
      const side = mySide < 0 ? Number(z.dataset.side) : mySide;
      const ready = Math.min(1, (now - lastLocal[side]) / ROW.recover);
      z.querySelector<HTMLElement>('i')!.style.transform = `scaleX(${ready})`;
      z.classList.toggle('ready', ready >= 1);
    });
    // treibende Wellen
    for (const s of streaks) {
      s.s = (s.s + ROW.current * dt * 1.4) % ROW.len;
      const i = Math.min(pts.length - 1, Math.round(s.s / ROW.step));
      const [x, z] = pts[i];
      const [tx, tz] = tangent(pts, i);
      s.m.position.set(x + tz * s.off, 0.03, z - tx * s.off);
      s.m.rotation.z = -Math.atan2(tx, -tz);
    }
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    let leadIdx = 0;
    let leadPos: [number, number] = [0, 0];
    let myPos: [number, number] | null = null;
    for (const b of boats) {
      const id = ctx.teams[b.team][0];
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, h, bump, speed] = e;
      b.g.position.set(x, Math.sin(t * 2 + b.team) * 0.03, z);
      b.g.rotation.y = h + Math.PI;
      b.g.rotation.z = Math.sin(t * 1.7 + b.team) * 0.03 + (bump ? Math.sin(t * 40) * 0.08 : 0);
      // Ruder: frischer Schlag = nach hinten durchziehen
      const base = b.team * 4;
      for (const side of [0, 1]) {
        const since = snap.w[base + side] ?? 9;
        if (since < b.lastT[side] - 0.05) {
          // Spritzer am Ruderblatt
          const sgn = side === 0 ? -1 : 1;
          const off = new THREE.Vector3(sgn * 0.75, 0.1, b.oars[side].position.z).applyEuler(b.g.rotation).add(b.g.position);
          fx.burst(off, ['#ffffff', '#bfe6ff'], 5, 1.8, 6, 0.7);
          if (b.solo) b.useSide = side;
        }
        b.lastT[side] = since;
        const o = b.oars[side];
        if (b.solo) o.visible = side === b.useSide;
        // Zug: Blatt von vorn (Bug) nach hinten durchs Wasser, dann angehoben zurück nach vorn
        const stroke = 0.5;
        const back = 0.35;
        let a: number;
        let lift = 0;
        if (since < stroke) a = 0.6 - (since / stroke) * 1.15;
        else if (since < stroke + back) {
          const k = (since - stroke) / back;
          a = -0.55 + k * 1.15;
          lift = Math.sin(k * Math.PI) * 0.22;
        } else a = 0.6;
        o.rotation.x = a;
        o.position.y = 0.9 + lift;
      }
      if (bump && !b.bump) {
        sfx.bad();
        if (b.team === myTeam) vibrate(50);
        fx.burst(b.g.position.clone().setY(0.3), ['#ffffff', '#bfe6ff'], 10, 2.5, 6);
      }
      b.bump = bump;
      if (speed > 2.5 && Math.random() < dt * speed) fx.burst(b.g.position.clone().setY(0.05), ['#ffffff'], 1, 0.8, 1, 0.6);
      const prog = snap.w[base + 2] ?? 0;
      if (prog > leadIdx) {
        leadIdx = prog;
        leadPos = [x, z];
      }
      if (b.team === myTeam) myPos = [x, z];
      const fin = snap.w[base + 3] ?? 0;
      if (fin && !lastFin[b.team]) {
        fx.burst(new THREE.Vector3(x, 1.2, z), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 40, 5, 6);
        if (b.team === myTeam) sfx.win();
        else sfx.plus();
      }
      lastFin[b.team] = fin;
    }
    // HUD
    timeEl.textContent = String(Math.max(0, Math.ceil(60 - snap.t / 1000)));
    progEl.textContent = boats
      .map((b) => {
        const base = b.team * 4;
        return `${nameOf(b.team)} ${snap.w[base + 3] ? 'im Ziel!' : `${Math.round((snap.w[base + 2] ?? 0) * 100)} %`}`;
      })
      .join(' · ');
    // Kamera hinter dem eigenen Boot (Zuschauer: hinter dem führenden), Blick flussabwärts
    const [fxp, fzp] = myPos ?? leadPos;
    camIdx = nearest(pts, fxp, fzp, camIdx);
    const [tx, tz] = tangent(pts, Math.min(pts.length - 1, camIdx + 4));
    const back = playing ? (aspect < 0.8 ? 7 : 5.8) : 9;
    const up = playing ? (aspect < 0.8 ? 7.2 : 5) : 8;
    cam.lerp(new THREE.Vector3(fxp - tx * back, up, fzp - tz * back), 1 - Math.exp(-dt * 3));
    look.lerp(new THREE.Vector3(fxp + tx * 4, 0, fzp + tz * 4), 1 - Math.exp(-dt * 4));
    st.camera.position.copy(cam);
    st.camera.lookAt(look);
  });

  return {
    stop() {
      ui?.remove();
      for (const c of cleanup) c();
      st.stop();
    },
    score: () => 0,
  };
};
