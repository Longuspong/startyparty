import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { LEVER, leverInput, leverSide } from './rt/leverSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TEAM_COL = ['#3a86ff', '#ef476f'];
const TEAM_NAME = ['Blau', 'Rot'];
const LANE_Z = [1.3, -1.3];
const ARM = 1.25;
const PIVOT_Y = 1.45;
const TILT = 0.32;

/** Wipp-Express: Darstellung der Host-Simulation (siehe rt/leverSim.ts), seitlich wie in 2D */
export const lever: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', fog: [25, 60], shadow: 12 });
  const sc = st.scene;
  const L = LEVER.len;
  const myTeam = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const playing = myTeam >= 0;
  const mySide = playing ? leverSide(ctx.teams, ctx.me) : -1;

  // ---------- Landschaft ----------
  const ground = mesh(new THREE.BoxGeometry(L + 60, 0.4, 14), '#7cc464', false);
  ground.position.set(L / 2, -0.2, 0);
  ground.receiveShadow = true;
  sc.add(ground);
  for (const z of LANE_Z) {
    const bed = mesh(new THREE.BoxGeometry(L + 60, 0.06, 1.5), '#b9a58a', false);
    bed.position.set(L / 2, 0.02, z);
    sc.add(bed);
    for (const dz of [-0.45, 0.45]) {
      const rail = mesh(new THREE.BoxGeometry(L + 60, 0.08, 0.08), '#8d8a99', false);
      rail.position.set(L / 2, 0.12, z + dz);
      sc.add(rail);
    }
    for (let x = -28; x < L + 30; x += 1.2) {
      const s = mesh(new THREE.BoxGeometry(0.22, 0.06, 1.3), '#7a5234', false);
      s.position.set(x, 0.07, z);
      sc.add(s);
    }
  }
  // Hügel und Bäume hinten (Tiefe), Kilometersteine
  for (let x = -20; x < L + 30; x += 7) {
    const h = mesh(new THREE.SphereGeometry(3 + ((x * 7) % 3), 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), x % 2 ? '#6dbb57' : '#5aa84a', false);
    h.position.set(x, -0.2, -7.5);
    h.scale.y = 0.6;
    sc.add(h);
    if ((x / 7) % 2 === 0) {
      const tr = new THREE.Group();
      const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 5), '#7a5234');
      trunk.position.y = 0.3;
      const top = mesh(new THREE.ConeGeometry(0.6, 1.4, 6), '#2f7d5a');
      top.position.y = 1.2;
      tr.add(trunk, top);
      tr.position.set(x + 3, 0, -4);
      sc.add(tr);
    }
  }
  for (let m = 25; m < L; m += 25) {
    const sign = textSprite(`${m} m`, { size: 40, bg: '#ffffff', scale: 0.45 });
    sign.position.set(m, 0.6, 3);
    sc.add(sign);
  }
  for (const [x, txt, col] of [
    [0, 'START', '#ffffff'],
    [L, 'ZIEL', '#ef476f'],
  ] as const) {
    for (const z of [-2.4, 2.4]) {
      const p = mesh(new THREE.BoxGeometry(0.18, 3.2, 0.18), '#ffffff');
      p.position.set(x, 1.6, z);
      sc.add(p);
    }
    const b = textSprite(txt, { size: 70, bg: col, color: col === '#ffffff' ? '#1d1b26' : '#ffffff', scale: 0.8 });
    b.position.set(x, 3.3, 0);
    sc.add(b);
  }
  const fx = new Particles();
  sc.add(fx.group);

  // ---------- Draisinen ----------
  type Cart = { g: THREE.Group; plank: THREE.Group; wheels: THREE.Mesh[]; riders: { g: THREE.Group; side: number; hop: number; air: number }[]; roll: number; lastA: number };
  const carts: Cart[] = ctx.teams.map((ids, tm) => {
    const g = new THREE.Group();
    const deck = mesh(new THREE.BoxGeometry(3.0, 0.22, 1.3), TEAM_COL[tm]);
    deck.position.y = 0.55;
    const trim = mesh(new THREE.BoxGeometry(3.1, 0.08, 1.35), '#ffffff', false);
    trim.position.y = 0.68;
    g.add(deck, trim);
    const wheels: THREE.Mesh[] = [];
    for (const x of [-1, 1])
      for (const z of [-0.45, 0.45]) {
        const w = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 12), '#2b2340');
        w.rotation.x = Math.PI / 2;
        w.position.set(x, 0.32, z);
        const hub = mesh(new THREE.BoxGeometry(0.5, 0.06, 0.13), '#ffd166', false);
        w.add(hub);
        hub.rotation.x = Math.PI / 2;
        g.add(w);
        wheels.push(w);
      }
    const post = mesh(new THREE.BoxGeometry(0.2, PIVOT_Y - 0.6, 0.2), '#7a5234');
    post.position.y = 0.6 + (PIVOT_Y - 0.6) / 2;
    g.add(post);
    const plank = new THREE.Group();
    plank.position.y = PIVOT_Y;
    const board = mesh(new THREE.BoxGeometry(ARM * 2 + 0.5, 0.14, 0.6), '#c98b4f');
    plank.add(board);
    for (const sx of [-1, 1]) {
      const pad = mesh(new THREE.BoxGeometry(0.5, 0.05, 0.62), '#ffd166', false);
      pad.position.set(sx * ARM, 0.09, 0);
      plank.add(pad);
    }
    g.add(plank);
    const flag = mesh(new THREE.BoxGeometry(0.5, 0.3, 0.02), TEAM_COL[tm], false);
    flag.position.set(0.25, PIVOT_Y + 0.55, 0);
    const pole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5), '#ffffff', false);
    pole.position.set(0, PIVOT_Y + 0.35, 0);
    g.add(flag, pole);
    // Figuren: im Team jeder auf seiner Seite, allein springt man hin und her
    const riders = ids.map((id, k) => {
      const rg = new THREE.Group();
      const body = buildChar(ctx.players[id].char);
      body.scale.setScalar(0.6);
      body.rotation.y = 0;
      rg.add(body);
      if (id === ctx.me) {
        const tag = textSprite(ids.length > 1 ? `DU · ${k % 2 ? 'rechts' : 'links'}` : 'DU', { bg: '#ffd166', size: 48, scale: 0.4 });
        tag.position.y = 1.5;
        rg.add(tag);
      }
      g.add(rg);
      return { g: rg, side: ids.length === 1 ? -1 : k % 2, hop: 0, air: 0 };
    });
    g.position.z = LANE_Z[tm];
    sc.add(g);
    return { g, plank, wheels, riders, roll: 0, lastA: 1 };
  });

  // Kamera: von der Seite, folgt dem eigenen Wagen (Zuschauer: dem vorderen)
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
    const w = ctx.root.clientWidth || 1;
    const h = ctx.root.clientHeight || 1;
    if (playing) st.camera.setViewOffset(w, h, 0, h * 0.17, w, h);
  });
  let camX = 0;

  // ---------- HUD und Knöpfe ----------
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time></span><span class="hudpill" data-prog></span></div>
    <div class="levbar"><span class="levflag">🏁</span>${ctx.teams.map((_, tm) => `<i data-team="${tm}" style="background:${TEAM_COL[tm]}"></i>`).join('')}</div>
    <div class="hudmsg" data-msg>${
      !playing
        ? 'Welches Team wippt schneller?'
        : mySide < 0
          ? 'Spring abwechselnd links und rechts auf das hochstehende Ende der Wippe!'
          : 'Springt abwechselnd: Du nur auf deiner Seite, wenn sie oben ist. Findet euren Takt!'
    }</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const progEl = st.hud.querySelector<HTMLElement>('[data-prog]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  setTimeout(() => (msgEl.hidden = true), 6000);
  const barDots = [...st.hud.querySelectorAll<HTMLElement>('.levbar i')];

  const counts = [0, 0];
  const zones: HTMLElement[] = [];
  let ui: HTMLElement | null = null;
  const cleanup: (() => void)[] = [];
  const send = () => {
    if (!playing) return;
    if (mySide < 0) ctx.rt.input(leverInput(counts[0], counts[1]));
    else ctx.rt.input(leverInput(counts[mySide], 0));
  };
  const hop = (side: number) => {
    counts[side]++;
    sfx.step();
    vibrate(12);
    send();
    const z = zones.find((e) => Number(e.dataset.side) === side);
    z?.classList.remove('pulse');
    void z?.offsetWidth;
    z?.classList.add('pulse');
  };
  if (playing) {
    ui = document.createElement('div');
    ui.className = 'rowui';
    const zone = (s: number) => `<div class="rowzone levzone" data-side="${s}"><b>${s === 0 ? 'Links' : 'Rechts'}</b><span>Tippen = springen</span></div>`;
    ui.innerHTML = mySide < 0 ? zone(0) + zone(1) : mySide === 0 ? zone(0) + '<div class="rowgap"></div>' : '<div class="rowgap"></div>' + zone(1);
    ctx.root.append(ui);
    ui.querySelectorAll<HTMLElement>('.rowzone').forEach((z) => {
      zones.push(z);
      z.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        hop(Number(z.dataset.side));
      });
      z.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      const side = k === 'a' || k === 'arrowleft' ? 0 : k === 'd' || k === 'arrowright' ? 1 : null;
      if (side === null || (mySide >= 0 && side !== mySide)) return;
      e.preventDefault();
      hop(side);
    };
    addEventListener('keydown', onKey);
    cleanup.push(() => removeEventListener('keydown', onKey));
    const iv = setInterval(send, 100);
    cleanup.push(() => clearInterval(iv));
  }

  let shownFin = false;
  const lastTrip = carts.map(() => 0);
  const lastTop = carts.map(() => 0);
  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    const buf = ctx.rt.snaps();
    const raw = buf[buf.length - 1].s;
    let lead = 0;
    carts.forEach((c, tm) => {
      const b = tm * 6;
      const s = snap.w[b];
      const v = snap.w[b + 1];
      const a = snap.w[b + 2];
      c.g.position.x = s;
      c.roll += v * dt;
      for (const w of c.wheels) w.rotation.y = -c.roll / 0.32;
      c.plank.rotation.z = a * TILT;
      lead = Math.max(lead, s);
      // Figuren auf den Enden; wer springt, hüpft hoch
      for (const r of c.riders) {
        const airSide = r.side < 0 ? Math.max(raw.w[b + 4], raw.w[b + 5]) : raw.w[b + 4 + r.side];
        if (airSide > 0 && r.air <= 0) r.hop = 0;
        r.air = airSide;
        r.hop = Math.min(1, r.hop + dt / LEVER.air);
        // allein: steht auf dem Ende, das gerade runtergeht
        const side = r.side < 0 ? (raw.w[b + 4] > 0 ? 0 : raw.w[b + 5] > 0 ? 1 : a > 0 ? 0 : 1) : r.side;
        const sx = side === 0 ? -ARM : ARM;
        const endY = PIVOT_Y + Math.sin(c.plank.rotation.z) * sx + 0.1;
        const up = r.hop < 1 ? Math.sin(r.hop * Math.PI) * 0.55 : 0;
        r.g.position.x += (sx - r.g.position.x) * Math.min(1, dt * 16);
        r.g.position.y = endY + up;
        r.g.rotation.y = side === 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      // Stolpern: Team-Figur wackelt
      const tripping = ctx.teams[tm].some((id) => raw.p[id]?.[3] === 2);
      if (tripping && !lastTrip[tm]) {
        if (tm === myTeam) {
          sfx.minus();
          vibrate(60);
        }
        fx.burst(new THREE.Vector3(s, 1.6, LANE_Z[tm]), ['#ffffff', '#c9c4d6'], 8, 2, 6);
      }
      lastTrip[tm] = tripping ? 1 : 0;
      // Voller Hebel erwischt: goldener Funkenregen, damit man merkt, dass Abwarten lohnt
      const full = ctx.teams[tm].some((id) => raw.p[id]?.[3] === 3);
      if (full && !lastTop[tm]) {
        if (tm === myTeam) sfx.plus();
        fx.burst(new THREE.Vector3(s, 2.2, LANE_Z[tm]), ['#ffd166', '#fff3b0', '#ffb703'], 12, 3, 6);
      }
      lastTop[tm] = full ? 1 : 0;
      if (Math.sign(a - c.lastA) !== 0 && Math.abs(a) > 0.98 && Math.abs(c.lastA) <= 0.98 && tm === myTeam) sfx.tap();
      c.lastA = a;
      const k = s / L;
      barDots[tm].style.left = `${Math.min(1, k) * 100}%`;
    });
    // Knöpfe: Seite leuchtet erst, wenn ihr Ende ganz oben ist (dann gibt es den vollen Hebel)
    if (playing) {
      const a = raw.w[myTeam * 6 + 2];
      const full = 2 * LEVER.top - 1;
      for (const z of zones) {
        const side = Number(z.dataset.side);
        const upNow = side === 0 ? a < -full : a > full;
        z.classList.toggle('ready', upNow);
      }
    }
    // Kamera
    const focus = playing ? snap.w[myTeam * 6] : lead;
    camX += (focus + 1.2 - camX) * Math.min(1, dt * 4);
    const d = st.fitDistance(aspect < 0.8 ? 7 : 13, 5);
    st.camera.position.set(camX, 3.2, Math.max(8, d));
    st.camera.lookAt(camX, 1.1, 0);
    timeEl.textContent = `${Math.max(0, Math.ceil(LEVER.duration / 1000 - snap.t / 1000))} s`;
    progEl.textContent = ctx.teams
      .map((_, tm) => {
        const nm = tm === myTeam ? (ctx.teams[tm].length > 1 ? 'Ihr' : 'Du') : ctx.teams[tm].length > 1 ? TEAM_NAME[tm] : (ctx.players[ctx.teams[tm][0]]?.name ?? '?');
        return `${nm} ${raw.w[tm * 6 + 3] ? 'im Ziel!' : `${Math.floor(snap.w[tm * 6])} m`}`;
      })
      .join(' · ');
    if (playing && raw.w[myTeam * 6 + 3] && !shownFin) {
      shownFin = true;
      sfx.win();
      fx.burst(new THREE.Vector3(L, 2, LANE_Z[myTeam]), ['#ffd166', '#ef476f', '#3a86ff'], 40, 5, 6);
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
