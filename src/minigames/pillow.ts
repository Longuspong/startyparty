import * as THREE from 'three';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { figure } from './kit3d';
import { sampleSnap } from './rt/interp';
import { PILLOW, cannonInput, dodgeInput } from './rt/pillowSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Höhe der Kissen (Mitte): tief = drüberspringen, hoch = ducken */
const LOW_Y = 0.3;
const HIGH_Y = 1.0;

/**
 * Kissen-Kanone: Darstellung der Host-Simulation (siehe rt/pillowSim.ts).
 * Bewusst schlicht: Seitenansicht wie ein 2D-Spiel, oben tippen = hoch, unten tippen = tief.
 */
export const pillow: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#ffe3ef', fov: 30, shadow: 9 });
  const sc = st.scene;
  const floor = mesh(new THREE.BoxGeometry(14, 1, 3), '#f7c873');
  floor.position.y = -0.5;
  sc.add(floor);
  // Teppich-Streifen
  for (let i = 0; i < 7; i++) {
    const s = mesh(new THREE.BoxGeometry(0.8, 0.02, 2.4), i % 2 ? '#ef476f' : '#ffd166', false);
    s.position.set(-4.8 + i * 1.6, 0.01, 0);
    sc.add(s);
  }
  const fx = new Particles();
  sc.add(fx.group);

  const cannonId = ctx.teams[0][0];
  const dodgers = ctx.teams.slice(1).flat();
  const amCannon = ctx.me === cannonId;
  const playing = !!ctx.me && ctx.teams.flat().includes(ctx.me);

  // Kanone mit Figur dahinter
  const cannon = new THREE.Group();
  const barrel = mesh(new THREE.CylinderGeometry(0.42, 0.5, 1.5, 12), '#3a86ff');
  barrel.rotation.z = Math.PI / 2;
  barrel.position.y = 0.75;
  const mouth = mesh(new THREE.TorusGeometry(0.42, 0.1, 6, 14), '#ffd166', false);
  mouth.rotation.y = Math.PI / 2;
  mouth.position.set(-0.76, 0.75, 0);
  const wheel = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.2, 12), '#7a5234');
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(0.1, 0.38, 0.55);
  const wheel2 = wheel.clone();
  wheel2.position.z = -0.55;
  cannon.add(barrel, mouth, wheel, wheel2);
  cannon.position.set(PILLOW.cannonX, 0, 0);
  sc.add(cannon);
  const gunner = figure(ctx.players[cannonId].char, 0.85);
  // sitzt oben auf der Kanone
  gunner.g.position.set(PILLOW.cannonX + 0.3, 1.1, 0);
  gunner.g.rotation.y = -Math.PI / 2 + 0.7;
  sc.add(gunner.g);
  const gTag = textSprite(amCannon ? 'DU · Kanone' : ctx.players[cannonId].name, { bg: amCannon ? '#ffd166' : '#ffffff', size: 48, scale: 0.42 });
  gTag.position.set(PILLOW.cannonX + 0.3, 2.45, 0);
  sc.add(gTag);

  const hc = document.createElement('canvas');
  hc.width = hc.height = 64;
  const hx = hc.getContext('2d')!;
  hx.fillStyle = '#ef476f';
  hx.strokeStyle = '#1d1b26';
  hx.lineWidth = 5;
  hx.beginPath();
  hx.moveTo(32, 56);
  hx.bezierCurveTo(4, 36, 4, 8, 20, 8);
  hx.bezierCurveTo(28, 8, 32, 16, 32, 20);
  hx.bezierCurveTo(32, 16, 36, 8, 44, 8);
  hx.bezierCurveTo(60, 8, 60, 36, 32, 56);
  hx.closePath();
  hx.fill();
  hx.stroke();
  const heartMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hc), depthTest: false });
  type Fig = { g: THREE.Group; body: THREE.Group; hearts: THREE.Sprite[]; st: number; hp: number };
  const figs = new Map<string, Fig>();
  dodgers.forEach((id, i) => {
    const f = figure(ctx.players[id].char, 0.9);
    f.g.position.x = PILLOW.slots[i % PILLOW.slots.length];
    f.g.rotation.y = Math.PI / 2 - 0.7;
    const tag = textSprite(id === ctx.me ? 'DU' : ctx.players[id].name, { bg: id === ctx.me ? '#ffd166' : '#ffffff', size: 44, scale: id === ctx.me ? 0.36 : 0.3 });
    tag.position.y = 1.75;
    const hearts: THREE.Sprite[] = [];
    for (let k = 0; k < PILLOW.hearts; k++) {
      const h = new THREE.Sprite(heartMat);
      h.scale.setScalar(0.26);
      h.position.set((k - (PILLOW.hearts - 1) / 2) * 0.32, 2.1, 0);
      hearts.push(h);
    }
    // Namen und Herzen sollen nicht mitdrehen: eigene Gruppe ohne Drehung
    const labels = new THREE.Group();
    labels.add(tag, ...hearts);
    labels.rotation.y = -Math.PI / 2 + 0.7;
    f.g.add(labels);
    sc.add(f.g);
    figs.set(id, { g: f.g, body: f.body, hearts, st: 0, hp: PILLOW.hearts });
  });

  // Kissen: Vorrat an Meshes, je nach Bedarf sichtbar
  const pillowGeo = new THREE.BoxGeometry(0.7, 0.42, 0.7);
  const pool: THREE.Group[] = [];
  const getPillow = (i: number) => {
    while (pool.length <= i) {
      const g = new THREE.Group();
      const b = mesh(pillowGeo, '#ffffff');
      b.scale.set(1, 1, 1);
      const stripe = mesh(new THREE.BoxGeometry(0.72, 0.1, 0.72), '#ff8fb7', false);
      g.add(b, stripe);
      g.visible = false;
      sc.add(g);
      pool.push(g);
    }
    return pool[i];
  };
  for (let i = 0; i < 8; i++) getPillow(i);

  // Kamera von der Seite (wie 2D)
  st.fit(() => {
    const d = st.fitDistance(9.6, 4.5);
    st.camera.position.set(0, 1.9, d);
    st.camera.lookAt(0, 1.0, 0);
  });

  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>${PILLOW.duration / 1000}</span><span class="hudpill" data-left></span></div>
    <div class="hudmsg">${
      !playing
        ? 'Kanone gegen den Rest'
        : amCannon
          ? 'Du bist die Kanone! Rechts = hohes Kissen, links = tiefes Kissen. Triff alle!'
          : 'Tiefes Kissen: rechts = springen. Hohes Kissen: links gedrückt halten = ducken.'
    }</div>
    ${playing ? `<div class="pillowpad"><button data-down><b>▼</b>${amCannon ? 'tief schießen' : 'ducken (halten)'}</button><button data-up><b>▲</b>${amCannon ? 'hoch schießen' : 'springen'}</button></div>` : ''}`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const leftEl = st.hud.querySelector<HTMLElement>('[data-left]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  const upEl = st.hud.querySelector<HTMLElement>('[data-up]');
  const downEl = st.hud.querySelector<HTMLElement>('[data-down]');
  setTimeout(() => (msgEl.hidden = true), 7000);

  // ---------- Steuerung: zwei Knöpfe unten (links = unten/ducken, rechts = oben/springen) ----------
  let seq = 0;
  let duckPtr: number | null = null;
  let duckKey = false;
  let started = false;
  const send = () => {
    if (!playing) return;
    if (amCannon) {
      if (started) ctx.rt.input(cannonInput(lastHigh, seq));
    } else ctx.rt.input(dodgeInput(seq, duckPtr !== null || duckKey));
  };
  let lastHigh = false;
  const press = (up: boolean) => {
    if (amCannon) {
      lastHigh = up;
      started = true;
      seq++;
      sfx.tap();
    } else if (up) {
      seq++;
      sfx.step();
    }
    vibrate(12);
    (up ? upEl : downEl)?.classList.add('on');
    setTimeout(() => (up ? upEl : downEl)?.classList.remove('on'), 120);
    send();
  };
  const onDown = (e: PointerEvent) => {
    if (!playing) return;
    const b = (e.target as Element).closest('.pillowpad > button') as HTMLElement | null;
    if (!b) return;
    e.preventDefault();
    const up = b.hasAttribute('data-up');
    if (!up && !amCannon) {
      duckPtr = e.pointerId;
      downEl?.classList.add('hold');
    }
    press(up);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== duckPtr) return;
    duckPtr = null;
    downEl?.classList.remove('hold');
    send();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!playing) return;
    const k = e.key.toLowerCase();
    const up = k === 'arrowup' || k === 'w' || k === ' ';
    const down = k === 'arrowdown' || k === 's';
    if (!up && !down) return;
    e.preventDefault();
    if (e.type === 'keydown') {
      if (e.repeat) return;
      if (down && !amCannon) duckKey = true;
      press(up);
    } else if (down) {
      duckKey = false;
      send();
    }
  };
  const prevTouch = ctx.root.style.touchAction;
  if (playing) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);
  }
  const iv = setInterval(send, 100);

  let lastShots = 0;
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const raw = buf[buf.length - 1].s;
    const s = snap.t / 1000;
    // Kanone: Rückstoß beim Schuss
    const ce = snap.p[cannonId];
    if (ce) {
      const shots = raw.p[cannonId]?.[2] ?? 0;
      if (shots > lastShots) {
        cannon.position.x = PILLOW.cannonX + 0.35;
        fx.burst(new THREE.Vector3(PILLOW.cannonX - 0.8, 0.75, 0), ['#ffffff', '#ffd1e3'], 8, 2, 3);
        sfx.count();
      }
      lastShots = shots;
      cannon.position.x += (PILLOW.cannonX - cannon.position.x) * Math.min(1, dt * 8);
      gunner.g.position.x = cannon.position.x + 0.3;
    }
    // Kissen (aus dem neuesten Schnappschuss, Position aus der Spielzeit)
    const n = raw.w[3] ?? 0;
    for (let i = 0; i < Math.max(n, pool.length); i++) {
      const g = getPillow(i);
      if (i >= n) {
        g.visible = false;
        continue;
      }
      const t0 = raw.w[4 + i * 3] / 1000;
      const high = raw.w[5 + i * 3] === 1;
      const v = raw.w[6 + i * 3];
      const x = PILLOW.spawnX - v * Math.max(0, s - t0);
      g.visible = x < PILLOW.spawnX + 0.01;
      g.position.set(x, high ? HIGH_Y : LOW_Y, 0);
      g.rotation.z = Math.sin((s - t0) * 14) * 0.15;
    }
    // Ausweicher
    for (const [id, f] of figs) {
      const e = snap.p[id];
      if (!e) continue;
      const [, h, hp, fst] = e;
      if (hp < f.hp) {
        fx.burst(new THREE.Vector3(f.g.position.x, 0.8, 0), ['#ffffff', '#ffd1e3', '#ffd166'], 22, 3, 5);
        sfx.bad();
        if (id === ctx.me) vibrate([60, 30, 60]);
        else if (amCannon) vibrate(30);
      }
      f.hp = hp;
      f.st = fst;
      f.hearts.forEach((m, k) => (m.visible = k < hp));
      f.g.position.y = h;
      const duck = fst === 1;
      f.body.scale.y += ((duck ? 0.5 : 1) - f.body.scale.y) * Math.min(1, dt * 25);
      f.body.rotation.z = fst === 2 ? -1.3 : 0;
      f.g.visible = fst !== 3 || Math.sin(t * 25) > 0;
    }
    leftEl.textContent = `Noch dabei: ${Math.round(raw.w[0])}/${Math.round(raw.w[1])}`;
    timeEl.textContent = String(Math.max(0, Math.ceil(PILLOW.duration / 1000 - s)));
  });

  return {
    stop() {
      clearInterval(iv);
      ctx.root.removeEventListener('pointerdown', onDown);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
  };
};
