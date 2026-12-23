import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { bake, box, cyl, ico, lit, m, SUN } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { figure } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const DURATION = 45000;
/** Vier Viertel der Scheibe: Planet, Mond, Stern, Ufo (Reihenfolge = Nummer in der Leuchtfolge) */
const FIELDS = [
  { c: '#ff4f7b', x: -1, z: -1 },
  { c: '#3f9bff', x: 1, z: -1 },
  { c: '#ffc93d', x: -1, z: 1 },
  { c: '#2fd08a', x: 1, z: 1 },
];
const BURST = FIELDS.map((f) => f.c);
const CENTER = new THREE.Vector3(0, 1.2, 0);

/** Motiv eines Feldes, flach und dick genug, dass man es von oben sofort erkennt */
function motif(i: number) {
  const o = new THREE.Group();
  const flat = (s: THREE.Shape, c: string) => m(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 14 }), c, 0, 0, 0, { rx: -Math.PI / 2 });
  if (i === 0) o.add(m(ico(0.58, 2), '#ff6f91', 0, 0.2, 0), m(new THREE.TorusGeometry(0.86, 0.1, 6, 32), '#ffd9a8', 0, 0.2, 0, { rx: Math.PI / 2 - 1.05, ry: 0.32 }));
  if (i === 1) {
    const s = new THREE.Shape();
    s.absarc(0, 0, 0.74, 0.62, Math.PI * 2 - 0.62, false);
    s.absarc(0.45, 0, 0.45, -1.33, 1.33, true);
    const moon = flat(s, '#eaf4ff');
    moon.rotation.z = 0.55;
    o.add(moon);
  }
  if (i === 2) {
    const s = new THREE.Shape();
    for (let k = 0; k <= 10; k++) {
      const r = k % 2 ? 0.39 : 0.78;
      const a = Math.PI / 2 + (k * Math.PI) / 5;
      s[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    o.add(flat(s, '#ffe27a'));
  }
  if (i === 3) {
    o.add(m(ico(0.4, 2), '#d8fff0', 0, 0.2, -0.2), m(ico(0.88, 2), '#4fe3a6', 0, 0.2, 0.12, { sz: 0.42, sy: 0.6 }), m(ico(0.62, 2), '#1f9d6a', 0, 0.16, 0.3, { sz: 0.34, sy: 0.6 }));
    for (const x of [-0.52, 0, 0.52]) o.add(m(ico(0.09), '#fff6cf', x, 0.72 - Math.abs(x) * 0.28, 0.16, { shadow: false }));
  }
  return o;
}

/** Sternen-Echo: Leuchtreihenfolge merken und nachtippen (von oben, vier große Felder, nichts verdeckt sich) */
export const simon: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const seq = Array.from({ length: 40 }, () => rng.int(0, 3));
  const st = new Stage3D(ctx.root, { shadow: 9 });
  const sc = st.scene;
  const sky = around(st, 'neon', 4.7, 4.7, { y: -0.1, round: true, seed: 21, reach: 13, gap: 0.5 });
  const fx = new Particles();
  const cyan = lit('#7fe3ff', 0.85);
  const plate = new THREE.Group();
  plate.add(m(cyl(4.42, 4.6, 0.55, 48), '#4a3192', 0, -0.24, 0), m(new THREE.TorusGeometry(4.4, 0.08, 8, 72), '#7fe3ff', 0, 0.06, 0, { rx: Math.PI / 2, shadow: false, ...cyan }));
  plate.add(m(cyl(0.92, 1.0, 0.4, 24), '#2b1a5e', 0, 0.2, 0), m(new THREE.TorusGeometry(0.9, 0.06, 8, 32), '#7fe3ff', 0, 0.42, 0, { rx: Math.PI / 2, shadow: false, ...cyan }), m(ico(0.42), '#fff3c9', 0, 0.55, 0, lit('#ffe9a0', 0.55)));
  sc.add(bake(plate), fx.group);

  const fields = FIELDS.map((f, i) => {
    const a = Math.atan2(f.z, f.x);
    const g = new THREE.Group();
    const w = 0.05;
    const s = new THREE.Shape();
    s.absarc(0, 0, 3.85, a - Math.PI / 4 + w, a + Math.PI / 4 - w, false);
    s.absarc(0, 0, 1.2, a + Math.PI / 4 - w * 2.2, a - Math.PI / 4 + w * 2.2, true);
    s.closePath();
    const cx = Math.cos(a) * 2.62;
    const cz = Math.sin(a) * 2.62;
    const pic = motif(i);
    pic.position.set(cx, 0.62, cz);
    pic.rotation.x = 0.12;
    g.add(m(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 20 }), f.c, 0, 0.36, 0, { rx: Math.PI / 2 }), m(cyl(1.08, 1.14, 0.12, 32), '#2b1a5e', cx, 0.46, cz), pic);
    // eigene Materialien, damit jedes Feld für sich leuchten kann
    const mats: THREE.MeshLambertMaterial[] = [];
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mt = (o.material as THREE.MeshLambertMaterial).clone();
      mt.emissive.copy(mt.color);
      mt.emissiveIntensity = 0.05;
      o.material = mt;
      mats.push(mt);
    });
    const rays = new THREE.Group();
    for (let k = 0; k < 12; k++) {
      const b = (k / 12) * Math.PI * 2;
      rays.add(m(box(0.1, 0.03, 0.24), '#ffffff', Math.cos(b) * 1.3, 0, Math.sin(b) * 1.3, { ry: Math.PI / 2 - b, shadow: false, ...lit('#ffffff', 0.9) }));
    }
    const ray = bake(rays);
    ray.position.set(cx, 0.56, cz);
    ray.visible = false;
    g.position.set(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1);
    g.add(ray);
    sc.add(g);
    return { g, pic, mats, ray, lit: 0, glow: 0 };
  });

  // Alle Mitspieler schauen vom Rand zu
  const pup = ctx.watch;
  const self = pup ?? ctx.me;
  const crew = ctx.teams.flat().filter((id) => ctx.players[id]);
  const figs = crew.map((id) => {
    const f = figure(ctx.players[id].char, 0.95);
    f.body.rotation.x = -0.95;
    const mine = id === self;
    f.g.add(m(cyl(0.78, 0.84, 0.08, 24), mine ? SUN : '#4a3192', 0, -0.3, -0.42, mine ? lit(SUN, 0.3) : {}));
    sc.add(f.g);
    return f;
  });
  const myFig = figs[crew.indexOf(self)];
  let hop = 0;

  st.fit((aspect) => {
    // Fast senkrecht von oben: Man tippt immer das Feld, das man meint
    const tall = aspect < 0.9;
    const d = tall ? Math.max(st.fitDistance(9.5, 13.5), st.fitDistance(9.5, 9.5)) : st.fitDistance(14.6, 10.6);
    const z = tall ? 0.9 : 0;
    st.camera.position.set(0, d, z + d * 0.2);
    st.camera.lookAt(0, 0, z);
    figs.forEach((f, i) => {
      if (tall) f.g.position.set((i - (figs.length - 1) / 2) * 2.1, 0.1, 6.3);
      else f.g.position.set(i % 2 ? 6.1 : -6.1, 0.1, -1.4 + Math.floor(i / 2) * 3.2);
    });
  });
  st.hud.innerHTML = `<div class="hudrow"><span></span><span class="hudpill" data-time>45</span></div><div class="echotitle"><div class="hudtitle" data-msg></div><div class="echodots" data-dots></div></div><div class="hudbottom"><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const msg = q('msg');
  const sub = q('sub');
  const time = q('time');
  const dotsEl = q('dots');
  const dots = (n: number, on: number) => {
    const html = Array.from({ length: n }, (_, i) => `<i${i < on ? ' class="on"' : ''}></i>`).join('');
    if (dotsEl.innerHTML !== html) dotsEl.innerHTML = html;
  };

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
  let lastFlash: [number, number] = [0, 0];
  const mir = (force = true) =>
    ctx.mirror.send({ sc: best, t: Math.round(performance.now() - t0), lv: level, p: pos, b: best, fn: flashes, fi: lastFlash[0], fd: lastFlash[1], m: msg.textContent, u: sub.textContent, w: wins }, force);
  const flash = (i: number, ms = 380) => {
    fields[i].lit = ms / 1000;
    flashes++;
    lastFlash = [i, ms];
    dots(level, pos);
    mir();
  };

  const show = () => {
    mode = 'show';
    pos = 0;
    msg.textContent = 'Merken!';
    sub.textContent = '';
    dots(level, 0);
    const speed = Math.max(260, 560 - level * 25);
    for (let k = 0; k < level; k++)
      later(500 + k * speed, () => {
        pos = k + 1;
        flash(seq[k], speed * 0.7);
        sfx.count();
      });
    later(500 + level * speed, () => {
      mode = 'input';
      pos = 0;
      dots(level, 0);
      msg.textContent = 'Du bist dran!';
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
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4);
  const hit = new THREE.Vector3();
  const onTap = (e: PointerEvent) => {
    if (mode !== 'input') return;
    const r = st.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), st.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return;
    // Das ganze Viertel zählt, auch etwas über den Rand hinaus; die Mitte gehört niemandem
    const dist = Math.hypot(hit.x, hit.z);
    if (dist < 0.95 || dist > 5.4) return;
    e.preventDefault();
    const i = (hit.z > 0 ? 2 : 0) + (hit.x > 0 ? 1 : 0);
    const right = i === seq[pos];
    if (right) pos++;
    flash(i, 200);
    if (right) {
      sfx.tap();
      if (pos >= level) {
        best = level;
        level++;
        wins++;
        sfx.good();
        fx.burst(CENTER, BURST, 30, 4, 6);
        hop = 1;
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
    const d = got?.d as { t: number; lv: number; p?: number; fn: number; fi: number; fd: number; m: string; u: string; w: number } | undefined;
    if (!d) return;
    if (d.fn !== flashes) {
      flashes = d.fn;
      fields[d.fi].lit = d.fd / 1000;
    }
    if (d.w !== wins) {
      wins = d.w;
      hop = 1;
      fx.burst(CENTER, BURST, 30, 4, 6);
    }
    msg.textContent = d.m === 'Du bist dran!' ? 'Tippt nach…' : d.m;
    sub.textContent = d.u;
    dots(d.lv, d.p ?? 0);
    time.textContent = String(Math.max(0, Math.ceil((DURATION - d.t - (performance.now() - got!.at)) / 1000)));
  };

  if (!pup) {
    ctx.root.addEventListener('pointerdown', onTap);
    msg.textContent = 'Gleich geht’s los';
    later(Math.max(0, t0 - performance.now()), show);
  }

  st.start((dt, t) => {
    if (pup) follow();
    else {
      const left = Math.min(DURATION, DURATION - (performance.now() - t0));
      time.textContent = String(Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0) end();
    }
    fx.update(dt);
    sky.rotation.y = Math.sin(t * 0.06) * 0.03;
    for (const f of fields) {
      f.lit = Math.max(0, f.lit - dt);
      const on = f.lit > 0;
      f.glow += ((on ? 1 : 0) - f.glow) * Math.min(1, dt * 22);
      f.mats.forEach((mt, k) => {
        // Feld, dunkle Scheibe, Motiv: beim Leuchten wird das Motiv am hellsten
        mt.emissiveIntensity = k === 0 ? 0.02 + f.glow * 0.75 : k === 1 ? f.glow * 0.6 : 0.14 + f.glow * 0.8;
      });
      f.ray.visible = f.glow > 0.3;
      f.ray.scale.setScalar(0.85 + f.glow * 0.15);
      f.g.position.y = f.glow * 0.12;
      f.pic.scale.setScalar(1.06 + f.glow * 0.16);
    }
    hop = Math.max(0, hop - dt * 1.6);
    if (myFig) myFig.body.position.y = Math.abs(Math.sin(hop * Math.PI * 2)) * 0.6;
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
