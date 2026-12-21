import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh } from '../three/world';
import { figure, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const DURATION = 30000;
const H = 28;
const PALETTE = ['#3a86ff', '#ef476f', '#ffd166', '#2bd46f', '#9b5de5', '#ff8a1f'];
/** Spiel-Koordinaten (wie früher 400 breit) in Welt-Einheiten */
const U = 1 / 40;
const DEPTH = 2.2;

/** Wackelturm: pseudo-2D in der 3D-Szene. Der Block pendelt, Tippen lässt ihn fallen. */
export const tower: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const startDir = rng.chance(0.5) ? 1 : -1;
  const speedJitter = Array.from({ length: 60 }, () => 0.9 + rng.next() * 0.25);
  const st = new Stage3D(ctx.root, { bg: '#a6dcf7', shadow: 9 });
  const sc = st.scene;
  sc.add(skyClouds(6, 20, 9, -10));
  const ground = mesh(new THREE.BoxGeometry(16, 1, 6), '#6cb355');
  ground.position.y = -0.5;
  sc.add(ground);
  const fx = new Particles();
  sc.add(fx.group);
  // Zuschauer zeichnen den beobachteten Spieler nach
  const pup = ctx.watch;
  const me = ctx.players[pup ?? ctx.me];
  const fig = figure(me?.char ?? 'fox', 0.75);
  sc.add(fig.g);

  const blockMesh = (x: number, w: number, lvl: number, i: number) => {
    const m = mesh(new THREE.BoxGeometry(w * U, H * U, DEPTH), PALETTE[i % PALETTE.length]);
    m.position.set((x + w / 2 - 200) * U, (lvl + 0.5) * H * U, 0);
    return m;
  };
  const falling: { m: THREE.Mesh; v: THREE.Vector3; spin: number; life: number }[] = [];
  let below = { x: 100, w: 200 };
  let level = 0;
  let cur = { x: startDir > 0 ? 0 : 400 - 200, w: 200, dir: startDir };
  let ended = false;
  // Startzeitpunkt (der Countdown läuft schon mit stehender Szene)
  const t0 = ctx.start ?? performance.now();
  sc.add(blockMesh(below.x, below.w, 0, 0));
  let moving = blockMesh(cur.x, cur.w, 1, 1);
  sc.add(moving);
  let camY = 0;
  let figHop = 1;

  st.fit(() => undefined);
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-score>0</span><span class="hudpill" data-time>30</span></div><div class="hudbottom"><div class="hudsub" data-msg>Tippen zum Fallenlassen</div></div>`;
  const scoreT = st.hud.querySelector<HTMLElement>('[data-score]')!;
  const timeT = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const msgT = st.hud.querySelector<HTMLElement>('[data-msg]')!;

  /** Gesetzte Blöcke: x, Breite und wo der pendelnde Block beim Tippen war (für Zuschauer) */
  const placed: [number, number, number][] = [];
  let fell = false;
  const mir = (force = false) =>
    ctx.mirror.send({ sc: level, t: Math.round(performance.now() - t0), b: placed, cx: Math.round(cur.x), dir: cur.dir, sp: (0.17 + level * 0.012) * speedJitter[level % speedJitter.length], f: fell ? 1 : 0, m: msgT.textContent }, force);

  /** Block fällt daneben: Spiel vorbei */
  const fall = () => {
    ended = true;
    fell = true;
    msgT.textContent = 'Runtergefallen!';
    falling.push({ m: moving, v: new THREE.Vector3(cur.dir * 2, 0, 0), spin: cur.dir * 2, life: 3 });
  };

  /** Block landet bei nx mit Breite nw; Überstand bricht ab */
  const land = (nx: number, nw: number) => {
    const perfect = nx === below.x && nw === below.w;
    if (perfect) {
      msgT.textContent = 'Perfekt!';
      fx.burst(new THREE.Vector3((nx + nw / 2 - 200) * U, (level + 1.6) * H * U, DEPTH / 2), ['#ffd166', '#ffffff', '#2bd46f'], 20, 3, 6);
    } else {
      msgT.textContent = '';
      const cutL = cur.x < nx ? [cur.x, nx - cur.x] : null;
      const cutR = cur.x + cur.w > nx + nw ? [nx + nw, cur.x + cur.w - (nx + nw)] : null;
      for (const c of [cutL, cutR]) {
        if (!c || c[1] < 1) continue;
        const piece = blockMesh(c[0], c[1], level + 1, level + 1);
        sc.add(piece);
        falling.push({ m: piece, v: new THREE.Vector3(c === cutL ? -1.2 : 1.2, 0.5, 0), spin: c === cutL ? 1.5 : -1.5, life: 2.5 });
      }
    }
    placed.push([Math.round(nx), Math.round(nw), Math.round(cur.x)]);
    level++;
    sc.remove(moving);
    sc.add(blockMesh(nx, nw, level, level));
    below = { x: nx, w: nw };
    const dir = level % 2 ? -startDir : startDir;
    cur = { x: dir > 0 ? -nw : 400, w: nw, dir };
    moving = blockMesh(cur.x, cur.w, level + 1, level + 1);
    sc.add(moving);
    scoreT.textContent = String(level);
    figHop = 0;
    return perfect;
  };

  const drop = () => {
    if (ended || performance.now() < t0) return;
    const l = Math.max(cur.x, below.x);
    const r = Math.min(cur.x + cur.w, below.x + below.w);
    if (r - l <= 2) {
      fall();
      sfx.bad();
      vibrate(160);
      mir(true);
      ctx.finish(level);
      return;
    }
    // Fast genau getroffen zählt als perfekt
    const snap = Math.abs(cur.x - below.x) < 5;
    if (land(snap ? below.x : l, snap ? below.w : r - l)) sfx.good();
    else sfx.tap();
    vibrate(15);
    mir(true);
  };

  /** Zuschauer: neue Blöcke vom Spieler nachbauen, pendelnden Block weiterlaufen lassen */
  const follow = () => {
    const got = ctx.mirror.get(pup!);
    const m = got?.d as { t: number; b: [number, number, number][]; cx: number; dir: number; sp: number; f: number; m: string } | undefined;
    if (!m) return;
    while (placed.length < m.b.length) {
      const [nx, nw, cx] = m.b[placed.length];
      cur.x = cx;
      land(nx, nw);
    }
    if (m.f && !fell) {
      cur.x = m.cx;
      moving.position.x = (cur.x + cur.w / 2 - 200) * U;
      fall();
    }
    if (!fell) {
      const x = m.cx + m.dir * m.sp * (performance.now() - got!.at);
      cur.x = Math.max(-40, Math.min(400 - cur.w + 40, x));
      moving.position.x = (cur.x + cur.w / 2 - 200) * U;
    }
    if (m.m) msgT.textContent = m.m;
    timeT.textContent = String(Math.max(0, Math.ceil((DURATION - m.t - (performance.now() - got!.at)) / 1000)));
  };

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    drop();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') drop();
  };
  if (!pup) {
    ctx.root.addEventListener('pointerdown', onTap);
    addEventListener('keydown', onKey);
  } else msgT.textContent = '';

  st.start((dt, t) => {
    fx.update(dt);
    const el = performance.now() - t0;
    if (pup) {
      follow();
    } else if (el < 0) {
      timeT.textContent = String(Math.ceil(DURATION / 1000));
    } else if (!ended) {
      const speed = (0.17 + level * 0.012) * speedJitter[level % speedJitter.length];
      cur.x += cur.dir * speed * dt * 1000;
      if (cur.x > 400 - cur.w + 40) cur.dir = -1;
      if (cur.x < -40) cur.dir = 1;
      moving.position.x = (cur.x + cur.w / 2 - 200) * U;
      timeT.textContent = String(Math.max(0, Math.ceil((DURATION - el) / 1000)));
      mir();
      if (el >= DURATION) {
        ended = true;
        msgT.textContent = 'Zeit um!';
        mir(true);
        ctx.finish(level);
      }
    }
    for (const f of falling) {
      f.life -= dt;
      f.v.y -= 14 * dt;
      f.m.position.addScaledVector(f.v, dt);
      f.m.rotation.z += f.spin * dt;
    }
    for (const f of falling.filter((q) => q.life <= 0)) sc.remove(f.m);
    falling.splice(0, falling.length, ...falling.filter((q) => q.life > 0));
    // Figur steht oben auf dem Turm und hüpft mit jedem Block hoch
    figHop = Math.min(1, figHop + dt / 0.35);
    const topY = (level + 1) * H * U;
    fig.g.position.set((below.x + below.w / 2 - 200) * U, topY - (1 - figHop) * H * U + Math.sin(figHop * Math.PI) * 0.5, 0.2);
    fig.g.rotation.y = Math.sin(t * 1.5) * 0.3;
    // Kamera wandert mit dem Turm nach oben
    const want = Math.max(0, topY - 3);
    camY += (want - camY) * Math.min(1, dt * 3);
    const d = st.fitDistance(11.5, 10);
    st.camera.position.set(0, camY + 4.5, d);
    st.camera.lookAt(0, camY + 3, 0);
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onTap);
      removeEventListener('keydown', onKey);
      st.stop();
    },
    score: () => level,
  };
};
