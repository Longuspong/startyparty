import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { bake, BLUE, box, lit, m, rnd, starGeo, SUN } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { barrel } from './backdrop';
import { joystick } from './joystick';
import { figure } from './kit3d';
import { glow, hudTop, nameTag, ring, sender, versus } from './pad';
import { sampleSnap } from './rt/interp';
import { LAMP, lampInput, lampSetup } from './rt/lampSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TINT = [SUN, BLUE];
const DARK = '#0b0a19';

/**
 * Dunkelheit: eine große Fläche über allem, in die jede Lampe ein weiches Loch schneidet.
 * Das ist viel billiger als echte Lichtkegel mit Schatten und läuft auch auf alten Handys.
 */
function darkness() {
  const lights = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { l: { value: lights }, c: { value: new THREE.Color(DARK) } },
    vertexShader: 'varying vec2 p; void main() { vec4 w = modelMatrix * vec4(position, 1.0); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    // xy = Ort, z = Halbmesser, w = Stärke
    fragmentShader: 'uniform vec4 l[4]; uniform vec3 c; varying vec2 p; void main() { float a = 1.0; for (int i = 0; i < 4; i++) { float d = distance(p, l[i].xy) / l[i].z; a *= 1.0 - l[i].w * (1.0 - smoothstep(0.72, 1.12, d)); } gl_FragColor = vec4(c, a * 0.87); }',
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat);
  q.rotation.x = -Math.PI / 2;
  q.renderOrder = 5;
  q.frustumCulled = false;
  return { q, lights };
}

/** Licht an!: Darstellung der Host-Simulation (siehe rt/lampSim.ts) */
export const lamp: MgStart = (ctx) => {
  const { boxes, roles } = lampSetup(ctx.teams, makeRng(ctx.seed));
  const mine = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const amLamp = mine >= 0 && roles[mine].lamp === ctx.me && roles[mine].run !== ctx.me;
  const amRun = mine >= 0 && roles[mine].run === ctx.me;
  const st = new Stage3D(ctx.root, { shadow: 8, bg: DARK });
  const sc = st.scene;
  const { w: W, d: D } = LAMP;

  // Keller: Steinboden, Mauern, Kisten und Fässer
  const g = new THREE.Group();
  g.add(m(box(W * 2 + 0.8, 0.3, D * 2 + 0.8), '#8f83a6', 0, -0.16, 0, lit('#8f83a6', 0.15)));
  const r = rnd(5);
  for (let x = -W + 0.5; x < W; x += 1.05) for (let z = -D + 0.5; z < D; z += 1.05) g.add(m(box(0.98, 0.04, 0.98), ['#a497bd', '#998cb2', '#aea2c6'][Math.floor(r() * 3)], x, 0, z, { shadow: false, ...lit('#a497bd', 0.15) }));
  for (const s of [-1, 1]) g.add(m(box(0.4, 0.9, D * 2 + 1.2), '#6d5f86', s * (W + 0.2), 0.35, 0), m(box(W * 2 + 0.8, 0.9, 0.4), '#6d5f86', 0, 0.35, s * (D + 0.2)));
  boxes.forEach(([x, z], i) => {
    if (i % 4 === 3) {
      const b = barrel();
      b.position.set(x, 0, z);
      b.scale.set(1.2, 1, 1.2);
      g.add(b);
    } else g.add(m(box(0.96, 0.86, 0.96), '#d0914f', x, 0.43, z, lit('#d0914f', 0.12)), m(box(1, 0.12, 1), '#a86c34', x, 0.84, z), m(box(1, 0.12, 1), '#a86c34', x, 0.08, z));
  });
  sc.add(bake(g));
  const dark = darkness();
  sc.add(dark.q);
  const fx = new Particles();
  sc.add(fx.group);

  const starG = starGeo(0.34, 0.5, 0.12);
  const stars = Array.from({ length: LAMP.stars }, () => {
    const s = m(starG, '#ffc928', 0, 0.55, 0, lit('#ffc928', 0.5));
    const h = glow('#ffd166', 1.5, 0.5);
    sc.add(s, h);
    return { s, h, id: -1, k: 0 };
  });
  const teams = roles.map((o, k) => {
    const f = figure(ctx.players[o.run].char, 0.85);
    const tag = nameTag(ctx, o.run, 0.42);
    // Steil von oben: das Schild rückt im Bild über die Figur
    tag.position.y = 2.4;
    f.g.add(tag);
    const edge = ring(LAMP.light, TINT[k], k === mine ? 0.12 : 0.07, k === mine ? 0.95 : 0.6);
    edge.renderOrder = 6;
    (edge.material as THREE.Material).depthTest = false;
    // Wer die Lampe hält, steht als kleines Schild am Lichtkreis
    const who = nameTag(ctx, o.lamp, 0.36, `${o.lamp === ctx.me ? 'DU' : ctx.players[o.lamp].name} leuchtest`.replace(/^(?!DU )(.*) leuchtest$/, '$1 leuchtet'));
    who.visible = o.lamp !== o.run && (mine < 0 || k === mine);
    sc.add(f.g, edge, who);
    return { ...o, f, edge, who, stars: 0, walk: 0 };
  });

  let wide = false;
  st.fit((aspect) => {
    wide = aspect > 1.05;
    const d = wide ? st.fitDistance(D * 2 + 1.4, W * 2 + 1.2) : st.fitDistance(W * 2 + 0.9, D * 2 * 0.95 + 1);
    const k = Math.hypot(2.6, 1);
    st.camera.position.set(wide ? d / k : 0, (d * 2.6) / k, wide ? 0 : d / k);
    st.camera.lookAt(0, 0, wide ? 0 : 0.1);
  });

  const mate = mine < 0 ? '' : ctx.players[amLamp ? roles[mine].run : roles[mine].lamp].name;
  const hud = hudTop(st.hud, LAMP.duration / 1000, amLamp ? `Zieh den Lichtkreis und such Sterne für ${mate}!` : amRun ? (mate && !amLamp && roles[mine].lamp !== ctx.me ? `Lauf ins Licht von ${mate} und sammle Sterne!` : 'Lauf und sammle Sterne!') : '');

  // ---------- Steuerung ----------
  const joy = amRun ? joystick(ctx.root, '', (i) => ctx.rt.input(wide ? { x: -i.y, y: i.x, b: false } : { ...i, b: false })) : null;
  let aim: { x: number; z: number } | null = null;
  const out = amLamp ? sender(ctx, () => (aim ? lampInput(aim.x, aim.z) : null)) : null;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let pid: number | null = null;
  const point = (e: PointerEvent) => {
    const q = st.canvas.getBoundingClientRect();
    // Beim Tippen liegt das Licht etwas über dem Finger, sonst verdeckt er es. Am unteren Rand rückt es heran.
    const up = e.pointerType === 'touch' ? 70 * Math.max(0, Math.min(1, (q.bottom - e.clientY) / 220)) : 0;
    ray.setFromCamera(new THREE.Vector2(((e.clientX - q.left) / q.width) * 2 - 1, -((e.clientY - up - q.top) / q.height) * 2 + 1), st.camera);
    if (ray.ray.intersectPlane(plane, hit)) aim = { x: Math.max(-W, Math.min(W, hit.x)), z: Math.max(-D, Math.min(D, hit.z)) };
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    pid = e.pointerId;
    point(e);
    out?.send();
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerId === pid || (e.pointerType === 'mouse' && e.buttons)) point(e);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId === pid) pid = null;
  };
  const prevTouch = ctx.root.style.touchAction;
  if (amLamp) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  }

  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const raw = buf[buf.length - 1].s;
    teams.forEach((k, i) => {
      let lx = snap.w[i * 3];
      let lz = snap.w[i * 3 + 1];
      const e = snap.p[k.run];
      if (k.lamp === ctx.me && aim && snap.t > 0) {
        // Der eigene Lichtkreis folgt dem Finger ohne Umweg über den Host
        const o = k.edge.position;
        const l = Math.hypot(aim.x - o.x, aim.z - o.z);
        const s = Math.min(1, (LAMP.lightSpeed * dt) / Math.max(1e-6, l));
        lx = o.x + (aim.x - o.x) * s;
        lz = o.z + (aim.z - o.z) * s;
      }
      k.edge.position.set(lx, 0.04, lz);
      k.edge.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.012);
      dark.lights[i].set(lx, lz, LAMP.light, 0.98);
      if (wide) k.who.position.set(lx - LAMP.light - 0.25, 0.1, lz);
      else k.who.position.set(lx, 0.1, lz + LAMP.light + 0.3 > D ? lz - LAMP.light - 0.3 : lz + LAMP.light + 0.3);
      if (!e) return;
      k.f.g.position.set(e[0], 0.02, e[1]);
      k.f.g.rotation.y = e[2];
      const go = raw.p[k.run][3] === 1;
      if (go) k.walk += dt * 11;
      k.f.body.position.y = go ? Math.abs(Math.sin(k.walk)) * 0.11 : 0;
      k.f.body.rotation.z = go ? Math.sin(k.walk) * 0.08 : 0;
      dark.lights[2 + i].set(e[0], e[1] - 0.2, 0.95, k.run === ctx.me ? 0.8 : 0.45);
      const n = raw.w[i * 3 + 2];
      if (n > k.stars) {
        fx.burst(v.set(e[0], 0.8, e[1]), ['#ffd166', '#ffffff'], 16, 3.2, 7);
        if (i === mine) {
          sfx.item();
          if (amRun) vibrate(25);
        } else sfx.step();
        k.stars = n;
      }
    });
    stars.forEach((s, i) => {
      const o = 6 + i * 3;
      const id = raw.w[o];
      if (id === undefined) return;
      const x = raw.w[o + 1];
      const z = raw.w[o + 2];
      if (id !== s.id) {
        s.id = id;
        s.k = 0;
      }
      // Nur im Licht zu sehen, egal wem die Lampe gehört
      const seen = Math.min(...[0, 1].map((j) => Math.hypot(dark.lights[j].x - x, dark.lights[j].y - z))) < LAMP.light;
      s.k += ((seen ? 1 : 0) - s.k) * Math.min(1, dt * 14);
      s.s.visible = s.h.visible = s.k > 0.04;
      s.s.position.set(x, 0.5 + Math.sin(t * 3 + i) * 0.08, z);
      s.s.rotation.set(-0.8, wide ? Math.PI / 2 : 0, Math.sin(t * 2 + i) * 0.2);
      if (wide) s.s.rotation.set(-Math.PI / 2, 0, Math.PI / 2 + Math.sin(t * 2 + i) * 0.2);
      s.s.scale.setScalar(s.k);
      s.h.position.set(x, 0.6, z);
      (s.h.material as THREE.SpriteMaterial).opacity = 0.5 * s.k;
    });
    hud.goal(versus(ctx, teams.map((k) => `${k.stars} ★`)));
    hud.time(snap.t);
  });

  return {
    stop() {
      joy?.destroy();
      out?.stop();
      ctx.root.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
    live: () => Object.fromEntries(ctx.teams.flatMap((ids, k) => ids.map((id) => [id, teams[k].stars]))),
  };
};
