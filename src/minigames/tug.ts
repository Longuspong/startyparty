import * as THREE from 'three';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh } from '../three/world';
import { box, cyl, lit, m } from '../three/kit';
import { side } from './backdrop';
import { figure } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const DURATION = 10000;

/** Tauziehen: Tauziehen über einen Bach, Team-Schnitt zählt */
export const tug: MgStart = (ctx) => {
  // Zuschauer sehen die Szene aus Sicht des beobachteten Spielers
  const pup = ctx.watch;
  const who = pup ?? ctx.me;
  const myTeam = ctx.teams.findIndex((t) => t.includes(who));
  // Eigenes Team immer links
  const left = ctx.teams[myTeam] ?? ctx.teams[0];
  const right = ctx.teams.find((t) => t !== left) ?? [];
  const st = new Stage3D(ctx.root, { bg: '#a6dcf7', shadow: 8 });
  const sc = st.scene;
  side(st, 'hafen', { y: 0.1, back: 1 });
  for (const d of [-1, 1]) {
    sc.add(m(box(9.4, 0.34, 3.4), '#d39a62', d * 5.9, -0.17, 0));
    for (let i = 0; i < 17; i++) sc.add(m(box(0.04, 0.03, 3.42), '#a9713f', d * (1.75 + i * 0.55), 0.002, 0, { shadow: false }));
    for (const x of [1.45, 3.6, 5.8]) for (const z of [-1.5, 1.5]) sc.add(m(cyl(0.17, 0.2, 2.8, 8), '#8a5a34', d * x, -1.05, z), m(cyl(0.22, 0.22, 0.13, 8), '#ffffff', d * x, 0.4, z, lit('#ffffff', 0.15)));
  }
  const fx = new Particles();
  sc.add(fx.group);
  // Seil mit Fähnchen in der Mitte; alles hängt an einer Gruppe, die hin und her rutscht
  const ropeG = new THREE.Group();
  const rope = mesh(new THREE.CylinderGeometry(0.07, 0.07, 22, 6), '#c9a46a');
  rope.rotation.z = Math.PI / 2;
  rope.position.y = 0.75;
  const flagPole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 4), '#5a3d00');
  flagPole.position.y = 1.05;
  const flag = mesh(new THREE.BoxGeometry(0.4, 0.26, 0.03), '#ef476f');
  flag.position.set(0.2, 1.28, 0);
  ropeG.add(rope, flagPole, flag);
  const figs: { g: THREE.Group; body: THREE.Group; id: string; side: number }[] = [];
  const place = (ids: string[], side: number) =>
    ids.forEach((id, i) => {
      const f = figure(ctx.players[id].char, 1);
      f.g.position.set(side * (2.4 + i * 1.3), 0, (i % 2) * 0.3);
      f.g.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      ropeG.add(f.g);
      figs.push({ g: f.g, body: f.body, id, side });
    });
  place(left, -1);
  place(right, 1);
  sc.add(ropeG);

  st.fit(() => {
    const d = st.fitDistance(9, 6);
    st.camera.position.set(0, 3.6, d);
    st.camera.lookAt(0, 0.6, 0);
  });
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-mine>0</span><span class="hudpill" data-time>10</span></div><div class="hudsub" style="align-self:start;margin-top:8px">${pup ? `Team ${ctx.teams[myTeam]?.map((id) => ctx.players[id].name).join(' & ')} ist links` : 'Euer Team ist links'}</div><div class="hudbottom">${pup ? '' : '<button class="hudbtn" data-btn>ZIEH!</button>'}</div>`;
  const mine = st.hud.querySelector<HTMLElement>('[data-mine]')!;
  const time = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const btn = st.hud.querySelector<HTMLElement>('[data-btn]');
  let taps = 0;
  let ended = false;
  let lastSent = 0;
  let shown = 0;
  let jerk = 0;
  // Startzeitpunkt (der Countdown läuft schon mit stehender Szene)
  const t0 = ctx.start ?? performance.now();

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (ended || performance.now() < t0) return;
    taps++;
    jerk = 0.12;
    mine.textContent = String(taps);
    sfx.tap();
    vibrate(8);
    btn?.classList.add('on');
    setTimeout(() => btn?.classList.toggle('on', false), 60);
  };
  if (!pup) ctx.root.addEventListener('pointerdown', onTap);

  const avg = (ids: string[], live: Record<string, number>) =>
    ids.reduce((s, id) => s + (id === ctx.me && !pup ? taps : (live[id] ?? 0)), 0) / Math.max(1, ids.length);

  st.start((dt, tt) => {
    fx.update(dt);
    const t = performance.now() - t0;
    jerk = Math.max(0, jerk - dt);
    if (pup) {
      // Zuschauer: Züge des Beobachteten aus den Live-Ständen, Ruck bei jedem neuen Zug
      const v = ctx.live()[pup] ?? 0;
      if (v > taps) jerk = 0.12;
      taps = v;
      mine.textContent = String(Math.round(taps));
    }
    if (!ended) {
      if (!pup && t >= 0 && t - lastSent > 150) {
        lastSent = t;
        ctx.sendLive(taps);
      }
      const live = ctx.live();
      const diff = avg(left, live) - avg(right, live);
      // wie früher: ±150 Punkte Ausschlag, hier in Welt-Einheiten
      const target = Math.max(-150, Math.min(150, -diff * 6)) / 40;
      shown += (target - shown) * Math.min(1, dt * 9);
      ropeG.position.x = shown;
      time.textContent = String(Math.max(0, Math.ceil((DURATION - Math.max(0, t)) / 1000)));
      if (t >= DURATION) {
        ended = true;
        if (!pup) {
          ctx.sendLive(taps);
          ctx.finish(taps);
        }
        fx.burst(new THREE.Vector3(shown, 1.3, 0), ['#ef476f', '#ffd166', '#3a86ff'], 30, 4, 6);
      }
    }
    // Zurücklehnen und ruckartig ziehen
    for (const f of figs) {
      const pull = f.id === who ? jerk * 2.5 : Math.abs(Math.sin(tt * 9 + f.g.position.x)) * 0.12;
      f.body.rotation.x = -0.35 - pull;
      f.body.position.y = Math.abs(Math.sin(tt * 10 + f.g.position.x)) * 0.05;
    }
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onTap);
      st.stop();
    },
    score: () => taps,
  };
};
