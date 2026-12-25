import * as THREE from 'three';
import { bake, box, cyl, INK, lit, m, SUN } from '../three/kit';
import { Konfetti } from '../three/konfetti';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { figure } from './kit3d';
import { colorOf, hudTop, nameTag, ring, sender } from './pad';
import { rawSnap, sampleSnap } from './rt/interp';
import { creep, flowing, jolt, newSheet, PAINT, PTW, seatOf, spray, turnAt, unpackCells } from './rt/paintSim';
import { Particles, Stage3D } from './stage3d';
import type { RtInput } from './rt/types';
import type { MgStart } from './types';

/** Halbmesser des Blatts in der Welt */
const R = 4.6;
const TOP = 0.3;
/** Wie viele Striche der Tankring um eine Düse hat */
const DOTS = 12;
const TITLES = ['Frühling im Mixer', 'Pizza mit Rückenwind', 'Sonntag in der Waschmaschine', 'Pfütze mit Ehrgeiz', 'Regenbogen hat Schluckauf', 'Torte nach der Party', 'Karussell um drei Uhr', 'Socke sucht Socke'];

/** Schleuderklecks: Darstellung der Host-Simulation (siehe rt/paintSim.ts) */
export const paint: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const mine = ids.indexOf(ctx.me);
  const n = ids.length;
  const colors = ids.map((id) => colorOf(ctx, id));
  const st = new Stage3D(ctx.root, { shadow: 9, pad: mine >= 0 ? 1 : 0, top: 44 });
  const sc = st.scene;
  around(st, 'wiese', R + 1.3, R + 1.8, { reach: 5, gap: 0.3, seed: 8, turned: true });
  const fx = new Particles();
  sc.add(fx.group);
  // Tisch und Düsen drehen sich so, dass jeder unten sitzt
  const world = new THREE.Group();
  world.rotation.y = mine > 0 ? -seatOf(mine, n) - Math.PI / 2 : 0;
  sc.add(world);
  world.add(
    bake(new THREE.Group().add(m(cyl(R + 0.34, R + 0.44, 0.34, 64), '#b0743f', 0, 0.05, 0), m(cyl(R + 0.16, R + 0.16, 0.06, 64), '#7d4f29', 0, 0.23, 0))),
  );

  // ---------- Das Blatt: ein rundes Raster, das erst beim Zeichnen zu weichen Schlieren wird ----------
  const { rings: NR, spokes: NA } = PAINT;
  const sheet = newSheet();
  const px = new Uint8Array(NR * NA * 4);
  const soft = new Float32Array(px.length);
  const tex = new THREE.DataTexture(px, NA, NR, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  mat.onBeforeCompile = (s) => {
    s.uniforms.cInk = { value: [0, 1, 2, 3].map((i) => new THREE.Color(colors[i] ?? '#ffffff')) };
    s.uniforms.cPaper = { value: new THREE.Color('#fffaf0') };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvDisc = position.xy / ${R.toFixed(2)};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDisc; uniform vec3 cInk[4]; uniform vec3 cPaper;')
      .replace(
        '#include <map_fragment>',
        `float r = length(vDisc);
        float a = atan(vDisc.y, vDisc.x) / 6.2831853;
        float w = a * 6.2831853;
        // Fransen: Der Rand der Farbe ist nach außen hin zerlaufen
        float fr = sin(w * 23.0 + sin(r * 9.0) * 1.5) * 0.5 + sin(w * 57.0 + r * 14.0) * 0.35;
        vec4 k = texture2D(map, vec2(a + sin(r * 34.0) * 0.0016, r + fr * 0.013 * smoothstep(0.05, 0.4, r)));
        float all = k.r + k.g + k.b + k.a;
        float top = max(max(k.r, k.g), max(k.b, k.a));
        float on = smoothstep(0.42, 0.54, all);
        vec4 e = k * k * k;
        e *= e;
        e /= max(e.r + e.g + e.b + e.a, 0.000001);
        vec3 ink = cInk[0] * e.r + cInk[1] * e.g + cInk[2] * e.b + cInk[3] * e.a;
        // Feine Schlieren und ein heller Rand, wie frisch gemalt
        ink *= 0.97 + 0.07 * sin(w * 90.0 + fr * 3.0 + r * 22.0);
        ink = mix(ink * 1.22 + 0.03, ink, smoothstep(0.5, 0.92, top));
        diffuseColor.rgb = mix(cPaper, ink, on);`,
      );
  };
  const disc = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.CircleGeometry(R, 96), mat);
  paper.rotation.x = -Math.PI / 2;
  paper.receiveShadow = true;
  disc.position.y = TOP;
  disc.add(paper);
  world.add(disc, m(cyl(0.12, 0.14, 0.1, 14), '#c9ccd8', 0, TOP + 0.03, 0));
  let moving = true;
  const draw = (dt: number) => {
    if (!moving) return;
    moving = false;
    const e = 1 - Math.exp(-dt * 16);
    for (let i = 0; i < sheet.c.length; i++)
      for (let k = 0; k < 4; k++) {
        const o = i * 4 + k;
        const want = sheet.c[i] === k + 1 ? 255 : 0;
        const d = want - soft[o];
        if (!d) continue;
        soft[o] = Math.abs(d) < 2 ? want : soft[o] + d * e;
        px[o] = soft[o];
        moving = true;
      }
    tex.needsUpdate = true;
  };

  // Mitte und Rand: feine Linien, vor dem Ruck leuchten sie
  const core = ring(R * PAINT.core - 0.05, SUN, 0.1);
  const rim = new THREE.Mesh(new THREE.RingGeometry(R * PAINT.rim, R, 96), new THREE.MeshBasicMaterial({ color: '#ef476f', transparent: true, opacity: 0, depthWrite: false }));
  rim.rotation.x = -Math.PI / 2;
  const edge = ring(R * PAINT.rim - 0.03, INK, 0.06);
  core.position.y = edge.position.y = rim.position.y = TOP + 0.03;
  world.add(core, rim, edge);
  const glowOf = (o: THREE.Mesh) => o.material as THREE.MeshBasicMaterial;

  // ---------- Wer malt: Figur am Rand, Arm und Düse mit Tankring ----------
  const seats = ids.map((id, i) => {
    const a = seatOf(i, n);
    const g = new THREE.Group();
    // x zeigt in der Gruppe von der Mitte nach außen
    g.rotation.y = a;
    const f = figure(ctx.players[id].char, 0.95);
    f.g.position.set(R + 0.85, 0.05, 0);
    f.g.rotation.y = -Math.PI / 2;
    const arm = m(box(1, 0.1, 0.13), '#ffffff', 0, TOP + 0.62, 0, { shadow: false });
    const head = new THREE.Group();
    head.add(bake(new THREE.Group().add(m(cyl(0.3, 0.3, 0.34, 20), colors[i], 0, 0.62, 0, lit(colors[i], 0.2)), m(cyl(0.17, 0.17, 0.05, 16), '#ffffff', 0, 0.81, 0, lit('#ffffff', 0.3)), m(cyl(0.12, 0.06, 0.24, 12), INK, 0, 0.34, 0))));
    const dots = Array.from({ length: DOTS }, (_, k) => {
      const q = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.53, 4, 1, Math.PI / 2 - ((k + 0.94) / DOTS) * Math.PI * 2, ((Math.PI * 2) / DOTS) * 0.8), new THREE.MeshBasicMaterial({ color: colors[i], side: THREE.DoubleSide }));
      q.rotation.x = -Math.PI / 2;
      q.position.y = 0.8;
      head.add(q);
      return q;
    });
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.58, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }));
    back.rotation.x = -Math.PI / 2;
    back.position.y = 0.5;
    head.add(back);
    // Der Strahl: ein flacher Klecks unter der Düse
    const jet = m(cyl(PAINT.brush * R * 1.25, PAINT.brush * R * 1.45, 0.05, 18), colors[i], 0, 0.05, 0, { shadow: false, ...lit(colors[i], 0.3) });
    head.add(jet);
    head.position.y = TOP;
    const tag = nameTag(ctx, id, n > 2 && i !== mine ? 0.42 : 0.5);
    g.add(f.g, arm, head, tag);
    world.add(g);
    return { id, i, a, g, f, arm, head, dots, jet, tag, r: 0.6, empty: 0 };
  });

  // ---------- Der Rahmen fürs fertige Bild ----------
  const S = R + 0.62;
  const frame = new THREE.Group();
  const mount = new THREE.Shape([new THREE.Vector2(-S, -S), new THREE.Vector2(S, -S), new THREE.Vector2(S, S), new THREE.Vector2(-S, S)]);
  mount.holes.push(new THREE.Path().absarc(0, 0, R * 0.985, 0, Math.PI * 2, true));
  const mountMesh = new THREE.Mesh(new THREE.ShapeGeometry(mount, 64), new THREE.MeshLambertMaterial({ color: '#fff6e4', emissive: '#332f28' }));
  mountMesh.rotation.x = -Math.PI / 2;
  mountMesh.receiveShadow = true;
  frame.add(mountMesh, bake(new THREE.Group().add(...[0, 1, 2, 3].map((k) => m(box(S * 2 + 0.5, 0.35, 0.5), '#f0b429', k % 2 ? 0 : 0, 0.05, 0, { ry: (k * Math.PI) / 2, ...lit('#f0b429', 0.25) }).translateZ(S)))));
  frame.visible = false;
  sc.add(frame);
  const kon = new Konfetti();
  const host = new THREE.Group();
  host.add(kon.group);
  host.visible = false;
  sc.add(host);

  let dist = 1;
  let wide = false;
  let zoom = 1;
  const look = new THREE.Vector3();
  const place = () => {
    st.camera.position.set(0, dist * 0.98 * zoom, dist * 0.2 * zoom);
    look.set(0, 0, 0.1);
    st.camera.lookAt(look);
    host.quaternion.copy(st.camera.quaternion);
  };
  st.fit((aspect) => {
    wide = aspect > 1.05;
    // Zu viert sitzt links und rechts auch jemand
    dist = st.fitDistance((R + (n === 4 ? 1.6 : n === 3 ? 0.75 : 0.45)) * 2, (R + (n === 2 ? 1.75 : 1.6)) * 2);
    place();
    seats.forEach((s) => {
      // Schilder zur Mitte des Bildschirms gerückt, damit sie nie abgeschnitten werden
      const a = s.a + world.rotation.y;
      const [c, d] = [Math.cos(a), -Math.sin(a)];
      // Unten und oben daneben, an den Seiten darüber und etwas zur Mitte hin
      const [x, z] = Math.abs(c) < 0.1 ? [1.25, d * (R + 0.85)] : [c * (R + (Math.abs(c) > 0.9 ? 0.45 : 0.35)), d * (R + 0.85) - (Math.abs(c) > 0.9 ? 1.6 : 1.15)];
      // Bildschirm -> Gruppe des Platzes
      s.tag.position.set(x * c + z * d, 1.5, x * -d + z * c);
    });
  });

  st.hud.classList.add('spinhud');
  const hud = hudTop(st.hud, PAINT.play / 1000, mine >= 0 ? 'Halten malt, schieben bewegt die Düse!' : '');

  // ---------- Eingabe: ein Daumen irgendwo auf dem Bildschirm ----------
  const own = { y: 0.6, b: false };
  let pid: number | null = null;
  let fromY = 0;
  let fromR = 0;
  let sentAt = 0;
  let over = false;
  let begun = false;
  const out = mine >= 0 ? sender(ctx, (): RtInput => ({ x: 0, y: own.y, b: own.b && !over })) : null;
  const touch = document.createElement('div');
  touch.className = 'spinpad';
  touch.style.setProperty('--c', colors[Math.max(0, mine)]);
  touch.innerHTML = '<i></i><span><b>Halten und schieben</b><small></small></span><div class="rail"><em>Mitte</em><u></u><em>Rand</em></div>';
  const [tank, label, note, knob] = ['i', 'b', 'small', 'u'].map((q) => touch.querySelector<HTMLElement>(q)!);
  /** So viele Pixel führen vom Rand bis in die Mitte */
  const reach = () => Math.max(90, touch.clientHeight * 0.95);
  const setR = (r: number) => (own.y = Math.max(PAINT.near, Math.min(PAINT.far, r)));
  const down = (e: PointerEvent) => {
    if (pid !== null || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    pid = e.pointerId;
    if (!begun) hud.say('', 1);
    begun = true;
    [fromY, fromR] = [e.clientY, own.y];
    own.b = true;
    vibrate(10);
    out!.send();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    const want = fromR + (e.clientY - fromY) / reach();
    setR(want);
    // Am Anschlag sofort wieder zurück können
    if (want !== own.y) [fromY, fromR] = [e.clientY, own.y];
    if (performance.now() - sentAt > 30) {
      sentAt = performance.now();
      out!.send();
    }
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    own.b = false;
    out!.send();
  };
  const keys = new Set<string>();
  const key = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (![' ', 'arrowup', 'arrowdown', 'w', 's'].includes(k)) return;
    e.preventDefault();
    if (e.type === 'keydown') keys.add(k);
    else keys.delete(k);
    if (k === ' ') {
      own.b = keys.has(' ');
      out!.send();
    }
  };
  const noGesture = (e: Event) => {
    if (!(e.target as Element).closest?.('button')) e.preventDefault();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (mine >= 0) {
    ctx.root.append(touch);
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', down);
    ctx.root.addEventListener('touchstart', noGesture, { passive: false });
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('keydown', key);
    addEventListener('keyup', key);
  }

  let last = -1;
  let tick = 0;
  let grid = -1;
  let shake = 0;
  let warned = 0;
  let shown = false;
  const v = new THREE.Vector3();
  st.start((dt, time) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const cur = sampleSnap(buf, ctx.rt.delay);
    if (!cur) return;
    const raw = rawSnap(buf, cur.t)!;
    const t = Math.max(0, cur.t);
    if (last < 0) last = t;

    // Selbst weitermalen, bis das nächste ganze Blatt vom Host kommt
    const playing = t > last && t < PAINT.play;
    seats.forEach((s) => {
      const e = cur.p[s.id];
      if (playing && e[3]) {
        const a = seatOf(s.i, n);
        spray(sheet, s.r, a - turnAt(last), e[0], a - turnAt(t), s.i + 1, (t - last) / 1000);
        moving = true;
      }
      s.r = e[0];
    });
    PAINT.jolts.forEach((j, k) => {
      if (last >= j || t < j) return;
      jolt(sheet, k);
      moving = true;
      if (t - j > 1500) return;
      shake = 1;
      sfx.thud();
      sfx.trophy();
      vibrate([50, 30, 90]);
      // Vom Rand spritzt es herunter
      for (let q = 0; q < 14; q++) {
        const a = (q / 14) * Math.PI * 2;
        fx.burst(v.set(Math.cos(a) * R * 0.95, TOP + 0.3, Math.sin(a) * R * 0.95), [colors[q % n], colors[(q + 1) % n]], 3, 5, 9);
      }
      if (mine >= 0) hud.say(k === PAINT.jolts.length - 1 ? 'Endspurt: Jetzt hält auch der Rand!' : 'Ruck!', k === PAINT.jolts.length - 1 ? 2600 : 900);
    });
    for (let q = Math.floor(last / (1000 / 30)); q < Math.floor(t / (1000 / 30)) && t < PAINT.play; q++)
      if (flowing(t, ++tick)) {
        creep(sheet);
        moving = true;
      }
    last = Math.max(last, t);
    // Das neueste ganze Blatt, das schon zu sehen sein darf
    for (let i = buf.length - 1; i >= 0; i--) {
      const s = buf[i].s;
      if (s.t > cur.t || s.w.length <= PTW.head) continue;
      if (s.t <= grid) break;
      grid = s.t;
      unpackCells(s.w, PTW.head, sheet.c);
      moving = true;
      break;
    }
    draw(dt);
    disc.rotation.y = turnAt(t);

    // Ansage vor dem Ruck
    const next = PAINT.jolts.find((j) => j > t);
    const left = next === undefined ? 99 : (next - t) / 1000;
    const warn = left < PAINT.warn / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(time * 12);
    glowOf(core).opacity = warn ? 0.75 + 0.25 * pulse : 0.55;
    core.scale.setScalar(warn ? 1 + 0.05 * pulse : 1);
    glowOf(rim).opacity = warn ? 0.18 + 0.2 * pulse : 0;
    glowOf(edge).opacity = next === undefined ? 0 : 0.22;
    const sec = warn ? Math.ceil(left) : 0;
    if (sec && sec !== warned) {
      sfx.count();
      if (mine >= 0) hud.say(`Ruck in ${sec} – die Mitte platzt!`, 1100);
    }
    warned = sec;

    const end = t >= PAINT.play;
    seats.forEach((s) => {
      const e = raw.p[s.id];
      const level = cur.p[s.id][1];
      const on = !!e[3];
      // Am Ende fahren die Arme aus dem Bild
      const r = s.r * R + (end ? Math.min(1, (t - PAINT.play) / 350) * (R + 0.9 - s.r * R) : 0);
      s.head.position.x = r;
      s.arm.position.x = (r + R + 0.45) / 2;
      s.arm.scale.x = Math.max(0.01, R + 0.45 - r);
      s.jet.visible = on;
      s.jet.scale.setScalar(1 + Math.sin(time * 40 + s.i) * 0.09);
      s.empty = level <= 0.01 ? s.empty + dt : 0;
      s.dots.forEach((q, k) => {
        const full = level * DOTS > k + 0.05;
        q.visible = full || s.empty > 0;
        (q.material as THREE.MeshBasicMaterial).color.set(full ? colors[s.i] : Math.sin(time * 14) > 0 ? '#ef476f' : '#ffc2cf');
      });
      s.head.visible = s.arm.visible = !end || t - PAINT.play < 380;
      s.tag.visible = s.f.g.visible = !end;
      s.f.body.position.y = on ? Math.abs(Math.sin(time * 14 + s.i)) * 0.07 : 0;
      s.f.body.rotation.z = on ? Math.sin(time * 14 + s.i) * 0.06 : 0;
      if (on && Math.random() < dt * 7) fx.burst(s.head.localToWorld(v.set(0, 0.1, 0)), [colors[s.i]], 1, 1.6, 9, 0.7);
    });

    shake = Math.max(0, shake - dt * 2.4);
    if (end && !shown) {
      shown = over = true;
      own.b = false;
      out?.send();
      touch.classList.add('gone');
      frame.visible = host.visible = true;
      kon.mood = 'laugh';
      kon.pose = 'show';
      kon.hop();
      sfx.win();
      hud.say(`„${TITLES[ctx.seed % TITLES.length]}“ – ein Meisterwerk!`, 5000);
    }
    if (shown) {
      const u = Math.min(1, (t - PAINT.play) / 650);
      const e = 1 - (1 - u) ** 3;
      zoom = 1 + 0.16 * e;
      frame.scale.setScalar(1.9 - 0.9 * e);
      frame.position.y = 0.55 + (1 - e) * 3;
      // Er kommt neben dem Bild dazu und schaut in die Kamera
      const k = Math.min(1, Math.max(0, (t - PAINT.play - 350) / 450));
      host.scale.setScalar(Math.max(0.01, 2.1 * Math.sin((k * Math.PI) / 2)));
      if (wide) host.position.set(S + 2.3, 1.6, S - 0.6);
      else host.position.set(S - 2.2, 1.6, S + 3.5);
      kon.update(dt, time);
    }
    place();
    if (shake) {
      st.camera.position.x += Math.sin(time * 70) * 0.13 * shake;
      st.camera.position.z += Math.cos(time * 57) * 0.13 * shake;
    }

    if (mine >= 0) {
      if (keys.has('arrowup') || keys.has('w')) setR(own.y - dt * 0.9);
      if (keys.has('arrowdown') || keys.has('s')) setR(own.y + dt * 0.9);
      const level = cur.p[ctx.me][1];
      tank.style.transform = `scaleX(${level.toFixed(3)})`;
      knob.style.top = `${(own.y * 100).toFixed(1)}%`;
      const dry = own.b && level <= 0.01;
      touch.classList.toggle('on', own.b && !dry);
      touch.classList.toggle('dry', dry);
      const txt = dry ? 'Loslassen!' : own.b ? 'Farbe läuft!' : 'Halten und schieben';
      if (label.textContent !== txt) label.textContent = txt;
      const sub = dry ? 'Dann füllt sich der Tank' : own.b ? 'hoch = Mitte, runter = Rand' : level < 0.98 ? 'Tank füllt sich' : 'Tank ist voll';
      if (note.textContent !== sub) note.textContent = sub;
    }
    hud.goal(end ? 'Fertig!' : next === undefined ? 'Endspurt!' : `Ruck in ${Math.ceil(left)}`);
    hud.time(Math.min(t, PAINT.play));
  });

  return {
    stop() {
      out?.stop();
      touch.remove();
      ctx.root.style.touchAction = prevTouch;
      ctx.root.removeEventListener('pointerdown', down);
      ctx.root.removeEventListener('touchstart', noGesture);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      st.stop();
    },
    score: () => 0,
    live: () => {
      const s = ctx.rt.snaps().at(-1)?.s;
      return Object.fromEntries(ids.map((id, i) => [id, Math.round(s?.w[i] ?? 0)]));
    },
  };
};
