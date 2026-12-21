import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { Crystal, islandStage, pedestal, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const DURATION = 45000;
const GEMS = [
  { c: '#ef476f', x: -1.3, z: -1.45 },
  { c: '#3a86ff', x: 1.3, z: -1.45 },
  { c: '#ffd166', x: -1.3, z: 1.45 },
  { c: '#2bd46f', x: 1.3, z: 1.45 },
];
const GEM_Y = 1.0;
const WHITE = new THREE.Color('#ffffff');

/** Kristall-Echo: Leuchtreihenfolge merken und nachtippen (Draufsicht, jeder Kristall auf einer großen Bodenplatte) */
export const simon: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const seq = Array.from({ length: 40 }, () => rng.int(0, 3));
  const st = new Stage3D(ctx.root, { bg: '#9fd8f5', shadow: 5 });
  const sc = st.scene;
  sc.add(islandStage(4.3), skyClouds(4, 16, 6, -9));
  const fx = new Particles();
  sc.add(fx.group);
  const crystals = GEMS.map((g, i) => {
    // Bodenplatte in Kristallfarbe: leuchtet mit auf und ist zugleich die Trefferfläche
    const padMat = new THREE.MeshLambertMaterial({ color: g.c, emissive: g.c, emissiveIntensity: 0, flatShading: true });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, 2.6), padMat);
    pad.position.set(g.x, 0.08, g.z);
    pad.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 2.75), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
    rim.position.set(g.x, 0.03, g.z);
    const p = pedestal(0.5, 0.3);
    p.position.set(g.x, 0.16, g.z);
    const c = new Crystal(0.62, g.c);
    c.group.position.set(g.x, GEM_Y, g.z);
    // große, unsichtbare Trefferfläche (ganzes Viertel), damit man auch mit dem Daumen trifft
    const hit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.9), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(g.x, 0.8, g.z);
    hit.userData.i = i;
    sc.add(rim, pad, p, c.group, hit);
    return { c, hit, lit: 0, padMat };
  });
  st.fit((aspect) => {
    // Fast senkrecht von oben, nur leicht gekippt für die Tiefe
    const d = st.fitDistance(5.8, 6.4) * (aspect < 0.8 ? 1.02 : 1.08);
    st.camera.position.set(0, d, d * 0.2);
    st.camera.lookAt(0, 0, 0.1);
  });
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-len>1</span><span class="hudpill" data-time>45</span></div><div class="hudbottom"><div class="hudbig" data-msg style="font-size:clamp(28px,8vw,46px)">Pass auf…</div><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const msg = q('msg');
  const sub = q('sub');
  const time = q('time');
  const lenEl = q('len');

  const pup = ctx.watch;
  let level = 1;
  let best = 0;
  let pos = 0;
  let mode: 'show' | 'input' | 'done' = 'show';
  const timers: ReturnType<typeof setTimeout>[] = [];
  // Startzeitpunkt (der Countdown läuft schon mit stehender Szene)
  const t0 = ctx.start ?? performance.now();
  const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
  let flashes = 0;
  let wins = 0;
  const mir = (force = true) =>
    ctx.mirror.send({ sc: best, t: Math.round(performance.now() - t0), lv: level, b: best, fn: flashes, fi: lastFlash[0], fd: lastFlash[1], m: msg.textContent, u: sub.textContent, w: wins }, force);
  let lastFlash: [number, number] = [0, 0];
  const flash = (i: number, ms = 380) => {
    crystals[i].lit = ms / 1000;
    flashes++;
    lastFlash = [i, ms];
    mir();
  };

  const show = () => {
    mode = 'show';
    msg.textContent = 'Pass auf…';
    sub.textContent = '';
    lenEl.textContent = `Länge ${level}`;
    const speed = Math.max(260, 560 - level * 25);
    for (let k = 0; k < level; k++)
      later(500 + k * speed, () => {
        flash(seq[k], speed * 0.7);
        sfx.count();
      });
    later(500 + level * speed, () => {
      mode = 'input';
      pos = 0;
      msg.textContent = pup ? 'Jetzt nachtippen!' : 'Du bist dran!';
      mir();
    });
    mir();
  };
  const end = () => {
    if (mode === 'done') return;
    mode = 'done';
    msg.textContent = `${best} geschafft`;
    sub.textContent = 'Warte auf die anderen…';
    mir();
    ctx.finish(best);
  };

  const ray = new THREE.Raycaster();
  const onTap = (e: PointerEvent) => {
    if (mode !== 'input') return;
    const r = st.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), st.camera);
    const hit = ray.intersectObjects(crystals.map((c) => c.hit))[0];
    if (!hit) return;
    e.preventDefault();
    const i = hit.object.userData.i as number;
    flash(i, 200);
    if (i === seq[pos]) {
      sfx.tap();
      pos++;
      if (pos >= level) {
        best = level;
        level++;
        wins++;
        sfx.good();
        fx.burst(new THREE.Vector3(0, 1.5, 0), GEMS.map((g) => g.c), 30, 4, 6);
        msg.textContent = 'Richtig!';
        mir();
        mode = 'show';
        later(700, show);
      }
    } else {
      sfx.bad();
      vibrate(150);
      msg.textContent = 'Daneben!';
      end();
    }
  };
  /** Zuschauer: Aufleuchten und Texte vom Spieler übernehmen */
  const follow = () => {
    const got = ctx.mirror.get(pup!);
    const m = got?.d as { t: number; lv: number; b: number; fn: number; fi: number; fd: number; m: string; u: string; w: number } | undefined;
    if (!m) return;
    if (m.fn !== flashes) {
      flashes = m.fn;
      crystals[m.fi].lit = m.fd / 1000;
    }
    if (m.w !== wins) {
      wins = m.w;
      fx.burst(new THREE.Vector3(0, 1.5, 0), GEMS.map((g) => g.c), 30, 4, 6);
    }
    msg.textContent = m.m === 'Du bist dran!' ? 'Tippt nach…' : m.m;
    sub.textContent = m.u;
    lenEl.textContent = `Länge ${m.lv}`;
    time.textContent = String(Math.max(0, Math.ceil((DURATION - m.t - (performance.now() - got!.at)) / 1000)));
  };

  if (pup) msg.textContent = '';
  else {
    ctx.root.addEventListener('pointerdown', onTap);
    msg.textContent = 'Gleich geht’s los…';
    later(Math.max(0, t0 - performance.now()), show);
  }

  st.start((dt, t) => {
    if (pup) follow();
    else {
      const left = Math.min(DURATION, DURATION - (performance.now() - t0));
      time.textContent = String(Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0) end();
    }
    crystals.forEach((c, i) => {
      c.lit = Math.max(0, c.lit - dt);
      const on = c.lit > 0;
      c.c.set(GEMS[i].c, on ? 0.7 : 0.02);
      c.c.mat.opacity = 1;
      const s = on ? 1.2 : 0.9;
      c.c.group.scale.lerp(new THREE.Vector3(s, s, s), Math.min(1, dt * 14));
      c.c.group.position.y = GEM_Y + (on ? 0.3 : Math.sin(t * 2 + i) * 0.05);
      c.padMat.emissiveIntensity += ((on ? 0.75 : 0.04) - c.padMat.emissiveIntensity) * Math.min(1, dt * 18);
      if (on) c.padMat.color.set(GEMS[i].c).lerp(WHITE, 0.35);
      else c.padMat.color.set(GEMS[i].c).multiplyScalar(0.7);
      c.c.gem.rotation.y += dt * (on ? 5 : 0.6);
    });
  });

  return {
    stop() {
      timers.forEach(clearTimeout);
      ctx.root.removeEventListener('pointerdown', onTap);
      st.stop();
    },
    score: () => best,
  };
};
