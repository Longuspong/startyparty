import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { Crystal, figure, islandStage, pedestal, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const ROUNDS = 3;
const MISS = 1500;
const EARLY = 1000;
const COL = { idle: '#9aa0b5', wait: '#ef476f', go: '#2bd46f' };

/** Blitzklatscher: Kristall wird grün, dann so schnell wie möglich tippen */
export const reaction: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const delays = Array.from({ length: ROUNDS }, () => 1500 + rng.next() * 2600);
  const st = new Stage3D(ctx.root, { bg: '#9fd8f5', shadow: 5 });
  const sc = st.scene;
  sc.add(islandStage(4), skyClouds(4, 16, 6, -9));
  const ped = pedestal(0.9, 0.7);
  ped.position.set(0, 0, -0.6);
  const crystal = new Crystal(0.95, COL.idle);
  crystal.group.position.set(0, 2.3, -0.6);
  // Zuschauer zeichnen den Spieler nach, den sie beobachten
  const pup = ctx.watch;
  const me = ctx.players[pup ?? ctx.me];
  const fig = figure(me?.char ?? 'fox', 1);
  fig.g.position.set(1.5, 0, 0.9);
  fig.g.rotation.y = -2.3;
  const fx = new Particles();
  sc.add(ped, crystal.group, fig.g, fx.group);
  st.fit(() => {
    const d = st.fitDistance(6.5, 5.5);
    st.camera.position.set(0, 2.6 + d * 0.25, d + 1.5);
    st.camera.lookAt(0, 1.5, 0);
  });

  st.hud.innerHTML = `<div class="hudtitle" data-title>Durchgang 1/3</div><div class="hudbottom"><div class="hudbig" data-msg>Warte…</div><div class="hudsub" data-sub></div></div>`;
  const title = st.hud.querySelector<HTMLElement>('[data-title]')!;
  const msg = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  const sub = st.hud.querySelector<HTMLElement>('[data-sub]')!;

  let round = 0;
  let total = 0;
  let state: 'wait' | 'go' | 'pause' | 'done' = 'pause';
  let t0 = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let look: 'idle' | 'wait' | 'go' = 'idle';
  let shake = 0;
  let jump = -1;
  let hits = 0;
  let early = 0;
  const mir = () => ctx.mirror.send({ r: round, s: state, m: msg.textContent, u: sub.textContent, h: hits, e: early }, true);

  const next = () => {
    if (round >= ROUNDS) {
      state = 'done';
      msg.textContent = `${total} ms`;
      sub.textContent = 'Summe der Reaktionszeiten';
      mir();
      ctx.finish(total);
      return;
    }
    title.textContent = `Durchgang ${round + 1}/${ROUNDS}`;
    state = 'wait';
    look = 'wait';
    msg.textContent = 'Warte…';
    sub.textContent = 'Noch nicht tippen!';
    mir();
    timer = setTimeout(() => {
      state = 'go';
      look = 'go';
      msg.textContent = 'JETZT!';
      sub.textContent = '';
      t0 = performance.now();
      mir();
      sfx.go();
      timer = setTimeout(() => end(MISS, 'Zu langsam!'), MISS);
    }, delays[round]);
  };

  const end = (ms: number, text: string) => {
    clearTimeout(timer);
    total += Math.round(ms);
    round++;
    state = 'pause';
    look = 'idle';
    msg.textContent = text;
    sub.textContent = `Bisher: ${total} ms`;
    mir();
    timer = setTimeout(next, 1100);
  };

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (state === 'wait') {
      sfx.bad();
      vibrate(120);
      shake = 0.5;
      early++;
      end(EARLY, 'Zu früh! +1000 ms');
    } else if (state === 'go') {
      const ms = performance.now() - t0;
      sfx.good();
      vibrate(20);
      jump = 0;
      hits++;
      fx.burst(crystal.group.position.clone(), ['#2bd46f', '#ffd166', '#ffffff'], 30, 4, 5);
      end(ms, `${Math.round(ms)} ms`);
    }
  };
  if (!pup) {
    ctx.root.addEventListener('pointerdown', onTap);
    timer = setTimeout(next, 400);
  } else msg.textContent = '';

  /** Zuschauer: Stand des Spielers übernehmen */
  const follow = () => {
    const m = ctx.mirror.get(pup!)?.d as { r: number; s: typeof state; m: string; u: string; h: number; e: number } | undefined;
    if (!m) return;
    if (m.h !== hits) {
      hits = m.h;
      jump = 0;
      fx.burst(crystal.group.position.clone(), ['#2bd46f', '#ffd166', '#ffffff'], 30, 4, 5);
    }
    if (m.e !== early) {
      early = m.e;
      shake = 0.5;
    }
    state = m.s;
    look = m.s === 'go' ? 'go' : m.s === 'wait' ? 'wait' : 'idle';
    title.textContent = `Durchgang ${Math.min(ROUNDS, m.r + 1)}/${ROUNDS}`;
    msg.textContent = m.m;
    sub.textContent = m.u;
  };

  st.start((dt, t) => {
    if (pup) follow();
    fx.update(dt);
    crystal.set(COL[look], look === 'go' ? 0.55 + Math.sin(t * 20) * 0.15 : look === 'wait' ? 0.15 : 0);
    crystal.gem.rotation.y += dt * (look === 'go' ? 4 : 0.8);
    shake = Math.max(0, shake - dt);
    crystal.group.position.x = Math.sin(t * 60) * shake * 0.3;
    crystal.group.position.y = 2.3 + Math.sin(t * 2) * 0.1;
    const s = look === 'go' ? 1.12 : 1;
    crystal.group.scale.lerp(new THREE.Vector3(s, s, s), Math.min(1, dt * 10));
    // Figur springt beim Treffer vor Freude
    if (jump >= 0) {
      jump += dt / 0.5;
      fig.g.position.y = Math.sin(Math.min(1, jump) * Math.PI) * 0.8;
      if (jump >= 1) jump = -1;
    }
    fig.body.scale.set(1, 1 + Math.sin(t * 3) * 0.03, 1);
  });

  return {
    stop() {
      clearTimeout(timer);
      ctx.root.removeEventListener('pointerdown', onTap);
      st.stop();
    },
    score: () => total + (ROUNDS - round) * MISS,
  };
};
