import * as THREE from 'three';
import type { Difficulty } from '../core/types';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh } from '../three/world';
import { figure, screenToPlaneX, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';
import { CATCH, catcherAt, catcherBot, catcherDrops } from './catcherSim';

const DURATION = CATCH.duration;
/** Wer einen Blitz fängt, kann sich so lange nicht bewegen (ms) */
const STUN = CATCH.stun;
const COLORS = CATCH.colors;
/** Spiel-Koordinaten wie früher (400 × 600) → Welt */
const X = (x: number) => (x - 200) / 36;
const Y = (y: number) => 1.6 + (560 - y) * (8 / 560);

interface Drop {
  at: number;
  x: number;
  v: number;
  bad: boolean;
  color: string;
  spin: number;
  m?: THREE.Object3D;
  y: number;
  done: boolean;
}

/** Konfetti-Kescher: Konfetti fangen, Gewitterwolken meiden (ein Blitz lähmt kurz) */
export const catcher: MgStart = (ctx) => {
  // Dieselben Teile für alle (Seed); Bots spielen mit genau diesen Teilen wirklich mit
  const drops: Drop[] = catcherDrops(ctx.seed).map((d) => ({ ...d, y: -30, done: false }));
  const botRuns = new Map(
    ctx.teams
      .flat()
      .filter((id) => ctx.players[id]?.bot)
      .map((id) => [id, catcherBot((ctx.players[id].diff ?? 'medium') as Difficulty, ctx.seed, id).steps]),
  );
  const st = new Stage3D(ctx.root, { bg: '#a6dcf7', shadow: 7 });
  const sc = st.scene;
  sc.add(skyClouds(5, 16, 9.5, -6));
  const ground = mesh(new THREE.BoxGeometry(18, 1, 6), '#7cc464');
  ground.position.y = -0.5;
  sc.add(ground);
  for (let i = 0; i < 6; i++) {
    const b = mesh(new THREE.IcosahedronGeometry(0.4 + (i % 2) * 0.2, 0), '#4f9a3f');
    b.position.set(-7 + i * 2.8, 0.2, -2.2);
    sc.add(b);
  }
  const fx = new Particles();
  sc.add(fx.group);
  // Figur mit Kescher über dem Kopf
  // Zuschauer zeichnen den beobachteten Spieler nach
  const pup = ctx.watch;
  const me = ctx.players[pup ?? ctx.me];
  const fig = figure(me?.char ?? 'fox', 1);
  const net = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5), '#7a4a2a');
  pole.position.y = 1.2;
  const hoop = mesh(new THREE.TorusGeometry(0.62, 0.06, 4, 12), '#ffd166');
  hoop.rotation.x = Math.PI / 2;
  hoop.position.y = 1.65;
  const bag = new THREE.Mesh(
    new THREE.ConeGeometry(0.6, 0.6, 12, 1, true),
    new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
  );
  bag.rotation.x = Math.PI;
  bag.position.y = 1.35;
  net.add(pole, hoop, bag);
  fig.g.add(net);
  sc.add(fig.g);
  const confettiGeo = new THREE.BoxGeometry(0.46, 0.32, 0.06);
  const confettiMats = new Map(COLORS.map((c) => [c, new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide })]));
  const stormCloud = () => {
    const g = new THREE.Group();
    for (const [x, y, r] of [[-0.3, 0, 0.35], [0.3, 0, 0.33], [0, 0.18, 0.38]] as const) {
      const m = mesh(new THREE.IcosahedronGeometry(r, 0), '#6b7080', false);
      m.position.set(x, y, 0);
      g.add(m);
    }
    const bolt = mesh(new THREE.ConeGeometry(0.12, 0.6, 3), '#ffe14d', false, { emissive: '#665500' });
    bolt.rotation.z = Math.PI;
    bolt.position.y = -0.45;
    g.add(bolt);
    return g;
  };

  st.fit(() => {
    const d = st.fitDistance(11.5, 9.5);
    st.camera.position.set(0, 5, d);
    st.camera.lookAt(0, 4.6, 0);
  });
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-score>0</span><span class="hudpill" data-time>20</span></div>`;
  const scoreT = st.hud.querySelector<HTMLElement>('[data-score]')!;
  const timeT = st.hud.querySelector<HTMLElement>('[data-time]')!;

  let bx = 200;
  let target = 200;
  let score = 0;
  let ended = false;
  /** bis wann (Spielzeit) man vom Blitz gelähmt ist */
  let stunUntil = 0;
  const keys = { l: false, r: false };
  const onMove = (e: PointerEvent) => {
    e.preventDefault();
    const p = screenToPlaneX(st.camera, st.canvas, e.clientX, e.clientY, 0);
    target = Math.max(40, Math.min(360, p.x * 36 + 200));
  };
  const onKey = (e: KeyboardEvent) => {
    const down = e.type === 'keydown';
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = down;
    if (e.key === 'ArrowRight' || e.key === 'd') keys.r = down;
  };
  if (!pup) {
    ctx.root.addEventListener('pointerdown', onMove);
    ctx.root.addEventListener('pointermove', onMove);
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);
  }
  const caught: number[] = [];
  const mir = (force = false) => ctx.mirror.send({ t: Math.round(performance.now() - t0), x: Math.round(bx), sc: score, g: caught }, force);

  /** Zuschauer: Zeit, Position und gefangene Teile vom Spieler übernehmen, Tropfen fallen nach Seed */
  let shownT = 0;
  const follow = (dts: number, tt: number) => {
    const got = ctx.mirror.get(pup!);
    const m = got?.d as { t: number; x: number; sc: number; g: number[] } | undefined;
    if (!m) return;
    const t = Math.min(DURATION, m.t + (performance.now() - got!.at));
    shownT = Math.max(shownT, t);
    const prev = bx;
    bx += (m.x - bx) * Math.min(1, dts * 12);
    fig.g.position.set(X(bx), 0, 0.3);
    fig.g.rotation.z = THREE.MathUtils.clamp((prev - bx) * 0.02, -0.25, 0.25);
    fig.body.position.y = Math.abs(Math.sin(tt * 8)) * (Math.abs(prev - bx) > 0.5 ? 0.1 : 0);
    const gotSet = new Set(m.g);
    drops.forEach((d, i) => {
      if (d.done || shownT < d.at) return;
      if (!d.m) {
        d.m = d.bad ? stormCloud() : new THREE.Mesh(confettiGeo, confettiMats.get(d.color));
        sc.add(d.m);
      }
      d.y = -30 + (d.v * (shownT - d.at)) / 1000;
      d.m.position.set(X(d.x), Y(Math.min(d.y, 560)), 0.3);
      if (!d.bad) d.m.rotation.set(d.spin + d.y * 0.03, d.y * 0.02, d.spin);
      if (gotSet.has(i)) {
        d.done = true;
        sc.remove(d.m);
        if (d.bad) fx.burst(d.m.position.clone(), ['#6b7080', '#ffe14d'], 14, 3, 6);
        else fx.burst(d.m.position.clone(), [d.color, '#ffffff'], 8, 2.5, 6);
      } else if (d.y > 640) {
        d.done = true;
        sc.remove(d.m);
      }
    });
    scoreT.textContent = String(m.sc);
    timeT.textContent = String(Math.max(0, Math.ceil((DURATION - shownT) / 1000)));
  };

  // Startzeitpunkt (der Countdown läuft schon mit stehender Szene)
  const t0 = ctx.start ?? performance.now();
  st.start((dts, tt) => {
    fx.update(dts);
    if (pup) {
      follow(dts, tt);
      return;
    }
    if (ended) return;
    const dt = dts * 1000;
    const t = performance.now() - t0;
    if (t < 0) {
      fig.g.position.set(X(bx), 0, 0.3);
      return;
    }
    if (keys.l && t >= stunUntil) target = Math.max(40, target - dt * 0.6);
    if (keys.r && t >= stunUntil) target = Math.min(360, target + dt * 0.6);
    const prev = bx;
    const stunned = t < stunUntil;
    if (stunned) {
      // gelähmt: Figur zittert auf der Stelle, Ziel bleibt, wo sie steht
      target = bx;
      fig.g.position.set(X(bx) + Math.sin(tt * 70) * 0.05, 0, 0.3);
      fig.g.rotation.z = Math.sin(tt * 45) * 0.12;
      fig.body.position.y = 0;
      if (Math.floor(t / 120) % 3 === 0) fx.burst(new THREE.Vector3(X(bx), 2.4, 0.3), ['#ffe14d', '#ffffff'], 1, 1.2, 2);
    } else {
      bx += (target - bx) * Math.min(1, dt / 45);
      fig.g.position.set(X(bx), 0, 0.3);
      fig.g.rotation.z = THREE.MathUtils.clamp((prev - bx) * 0.02, -0.25, 0.25);
      fig.body.position.y = Math.abs(Math.sin(tt * 8)) * (Math.abs(prev - bx) > 0.5 ? 0.1 : 0);
    }
    for (const [i, d] of drops.entries()) {
      if (d.done || t < d.at) continue;
      if (!d.m) {
        d.m = d.bad ? stormCloud() : new THREE.Mesh(confettiGeo, confettiMats.get(d.color));
        sc.add(d.m);
      }
      d.y += (d.v * dt) / 1000;
      d.m.position.set(X(d.x), Y(d.y), 0.3);
      if (!d.bad) d.m.rotation.set(d.spin + d.y * 0.03, d.y * 0.02, d.spin);
      if (d.y > 535 && d.y < 575 && Math.abs(d.x - bx) < 50) {
        d.done = true;
        sc.remove(d.m);
        caught.push(i);
        mir(true);
        if (d.bad) {
          score = Math.max(0, score - 1);
          stunUntil = t + STUN;
          sfx.bad();
          vibrate(80);
          fx.burst(d.m.position.clone(), ['#6b7080', '#ffe14d'], 14, 3, 6);
        } else {
          score++;
          sfx.good();
          fx.burst(d.m.position.clone(), [d.color, '#ffffff'], 8, 2.5, 6);
        }
        scoreT.textContent = String(score);
      } else if (d.y > 640) {
        d.done = true;
        sc.remove(d.m);
      }
    }
    timeT.textContent = String(Math.max(0, Math.ceil((DURATION - t) / 1000)));
    mir();
    if (t >= DURATION) {
      ended = true;
      mir(true);
      ctx.finish(score);
    }
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onMove);
      ctx.root.removeEventListener('pointermove', onMove);
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      st.stop();
    },
    score: () => score,
    // Bots: Stand aus ihrer echten Runde zur aktuellen Spielzeit (für die Punkteleiste)
    live: () => {
      const ms = Math.max(0, performance.now() - t0);
      return Object.fromEntries([...botRuns].map(([id, steps]) => [id, catcherAt(steps, ms)]));
    },
  };
};
