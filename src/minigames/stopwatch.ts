import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh } from '../three/world';
import { islandStage, skyClouds } from './kit3d';
import { Stage3D } from './stage3d';
import type { MgStart } from './types';

const ROUNDS = 3;
const VISIBLE = 1500;
const MAXOVER = 3000;
/** Eine Umdrehung des Zeigers = 10 Sekunden */
const LAP = 10000;

const fmt = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',');

/** Punktlandung: Stoppuhr anhalten, wenn die Zielzeit erreicht ist (die Uhr verschwindet in einer Wolke) */
export const stopwatch: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const targets = Array.from({ length: ROUNDS }, () => rng.int(6, 12) * 500);
  const st = new Stage3D(ctx.root, { bg: '#9fd8f5', shadow: 5 });
  const sc = st.scene;
  sc.add(islandStage(4), skyClouds(4, 16, 6, -9));

  // Große Stoppuhr, steht aufrecht
  const watch = new THREE.Group();
  const caseM = mesh(new THREE.CylinderGeometry(2, 2, 0.5, 20), '#ff5d8f');
  caseM.rotation.x = Math.PI / 2;
  const face = mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.52, 20), '#fffaf0', false);
  face.rotation.x = Math.PI / 2;
  const crown = mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.4, 8), '#ffd166');
  crown.position.y = 2.2;
  const knob = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.22, 8), '#ef476f');
  knob.position.y = 2.5;
  watch.add(caseM, face, crown, knob);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const tick = mesh(new THREE.BoxGeometry(0.08, i % 5 ? 0.18 : 0.32, 0.04), '#2b2340', false);
    tick.position.set(Math.sin(a) * 1.5, Math.cos(a) * 1.5, 0.28);
    tick.rotation.z = -a;
    watch.add(tick);
  }
  const target = mesh(new THREE.BoxGeometry(0.16, 0.5, 0.05), '#2bb673', false);
  const targetPivot = new THREE.Group();
  target.position.y = 1.4;
  target.position.z = 0.3;
  targetPivot.add(target);
  const hand = mesh(new THREE.BoxGeometry(0.1, 1.45, 0.05), '#2b2340', false);
  hand.position.y = 0.65;
  hand.position.z = 0.33;
  const handPivot = new THREE.Group();
  handPivot.add(hand);
  const hub = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8), '#2b2340', false);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 0.34;
  watch.add(targetPivot, handPivot, hub);
  watch.position.set(0, 2.6, 0);
  // Nebelwolke, die die Uhr verdeckt
  const fog = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const m = mesh(new THREE.IcosahedronGeometry(0.7 + (i % 3) * 0.2, 0), i % 2 ? '#ffffff' : '#eef3fb', false);
    const a = (i / 9) * Math.PI * 2;
    m.position.set(Math.sin(a) * 1.1, Math.cos(a) * 1.1, 0.6 + (i % 2) * 0.2);
    fog.add(m);
  }
  const fogCore = mesh(new THREE.IcosahedronGeometry(1.2, 0), '#ffffff', false);
  fogCore.position.z = 0.7;
  fog.add(fogCore);
  fog.position.copy(watch.position);
  fog.scale.setScalar(0.01);
  sc.add(watch, fog);
  st.fit(() => {
    const d = st.fitDistance(5.6, 6.5);
    st.camera.position.set(0, 3, d + 0.5);
    st.camera.lookAt(0, 2.2, 0);
  });

  st.hud.innerHTML = `<div class="hudtitle" data-round></div><div class="hudbottom"><div class="hudpill" data-target></div><div class="hudpill" data-clock style="font-size:34px">0,00</div><div class="hudbig" data-msg style="font-size:clamp(26px,7vw,40px)"></div><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const roundT = q('round');
  const targetT = q('target');
  const clock = q('clock');
  const msg = q('msg');
  const sub = q('sub');
  const pup = ctx.watch;
  let presses = 0;
  const mir = (force = true) =>
    ctx.mirror.send({ sc: total, r: round, run: running ? 1 : 0, el: running ? Math.round(performance.now() - t0) : Math.round(shown), tot: total, m: msg.textContent, u: sub.textContent, p: presses, d: done ? 1 : 0 }, force);
  let round = 0;
  let total = 0;
  let running = false;
  let t0 = 0;
  let shown = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  let fogOn = false;
  let press = 0;

  const begin = (wait = 0) => {
    if (round >= ROUNDS) {
      done = true;
      msg.textContent = `${total} ms daneben`;
      sub.textContent = 'Summe aller Versuche';
      mir();
      ctx.finish(total);
      return;
    }
    roundT.textContent = `Versuch ${round + 1}/${ROUNDS}`;
    targetT.textContent = `Ziel: ${fmt(targets[round])} s`;
    targetPivot.rotation.z = -(targets[round] / LAP) * Math.PI * 2;
    clock.textContent = '0,00';
    shown = 0;
    msg.textContent = 'Gleich geht’s los…';
    sub.textContent = 'Der grüne Strich zeigt das Ziel';
    mir();
    timer = setTimeout(() => {
      sfx.go();
      msg.textContent = 'Tippe zum Stoppen!';
      sub.textContent = '';
      running = true;
      t0 = performance.now();
      mir();
    }, 1200 + wait);
  };

  const stopIt = () => {
    if (!running) return;
    running = false;
    fogOn = false;
    press = 0.25;
    presses++;
    const el = Math.min(performance.now() - t0, targets[round] + MAXOVER);
    shown = el;
    const dev = Math.round(Math.abs(el - targets[round]));
    total += dev;
    clock.textContent = fmt(el);
    msg.textContent = dev < 100 ? 'Volltreffer!' : `${dev} ms daneben`;
    sub.textContent = `Summe: ${total} ms`;
    if (dev < 100) sfx.good();
    else sfx.tap();
    vibrate(25);
    round++;
    mir();
    timer = setTimeout(begin, 1700);
  };

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (!done) stopIt();
  };
  /** Zuschauer: Zuschauer sehen die echte Zeit, der Spieler nur den Nebel */
  const follow = () => {
    const got = ctx.mirror.get(pup!);
    const m = got?.d as { r: number; run: number; el: number; tot: number; m: string; u: string; p: number; d: number } | undefined;
    if (!m) return;
    const r = Math.min(ROUNDS - 1, m.r);
    roundT.textContent = m.d ? 'Fertig' : `Versuch ${r + 1}/${ROUNDS}`;
    targetT.textContent = `Ziel: ${fmt(targets[r])} s`;
    targetPivot.rotation.z = -(targets[r] / LAP) * Math.PI * 2;
    shown = m.run ? Math.min(m.el + (performance.now() - got!.at), targets[r] + MAXOVER) : m.el;
    clock.textContent = fmt(shown);
    if (m.p !== presses) {
      presses = m.p;
      press = 0.25;
    }
    msg.textContent = m.m === 'Tippe zum Stoppen!' ? 'Die Uhr läuft…' : m.m;
    sub.textContent = m.run && shown >= VISIBLE ? 'Nur ihr Zuschauer seht die Zeit!' : m.u;
  };

  if (pup) msg.textContent = '';
  else {
    ctx.root.addEventListener('pointerdown', onTap);
    // Der Countdown läuft schon mit stehender Szene: erst danach geht der erste Versuch los
    begin(Math.max(0, (ctx.start ?? 0) - performance.now()));
  }

  st.start((dt, t) => {
    if (pup) follow();
    else if (running) {
      const el = performance.now() - t0;
      shown = el;
      fogOn = el >= VISIBLE;
      clock.textContent = el < VISIBLE ? fmt(el) : '?,??';
      if (el > targets[round] + MAXOVER) stopIt();
    }
    handPivot.rotation.z = -(shown / LAP) * Math.PI * 2;
    const f = fog.scale.x + ((fogOn ? 1 : 0.01) - fog.scale.x) * Math.min(1, dt * 8);
    fog.scale.setScalar(f);
    fog.visible = f > 0.03;
    fog.rotation.z = t * 0.3;
    press = Math.max(0, press - dt);
    knob.position.y = 2.5 - press * 0.6;
    watch.rotation.y = Math.sin(t * 0.8) * 0.12;
  });

  return {
    stop() {
      clearTimeout(timer);
      ctx.root.removeEventListener('pointerdown', onTap);
      st.stop();
    },
    score: () => total + (ROUNDS - round) * MAXOVER,
  };
};
