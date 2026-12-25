import * as THREE from 'three';
import { bake, box, cyl, INK, lit, m, SUN } from '../three/kit';
import { Konfetti } from '../three/konfetti';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { figure } from './kit3d';
import { colorOf, hudTop, nameTag, ring, sender } from './pad';
import { rawSnap, sampleSnap } from './rt/interp';
import { BST, newSheet, PAINT, PST, reachOf, readPaint, seatOf, sizeOf, turnAt, unpackCells, type Nail } from './rt/paintSim';
import { Particles, Stage3D } from './stage3d';
import type { RtInput } from './rt/types';
import type { MgStart } from './types';

/** Halbmesser des Blatts in der Welt */
const R = 4.6;
const TOP = 0.3;
/** So weit über dem Finger liegt das Ziel, damit man es sieht (Pixel) */
const LIFT = 58;
/** So hoch halten sie den Ballon */
const HAND = 1.75;
const TITLES = ['Frühling im Mixer', 'Pizza mit Rückenwind', 'Sonntag in der Waschmaschine', 'Pfütze mit Ehrgeiz', 'Regenbogen hat Schluckauf', 'Torte nach der Party', 'Karussell um drei Uhr', 'Socke sucht Socke'];

/** Schleuderklecks: Darstellung der Host-Simulation (siehe rt/paintSim.ts) */
export const paint: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const mine = ids.indexOf(ctx.me);
  const n = ids.length;
  const colors = ids.map((id) => colorOf(ctx, id));
  const st = new Stage3D(ctx.root, { shadow: 9, pad: mine >= 0 ? 0.6 : 0, top: 44 });
  const sc = st.scene;
  around(st, 'wiese', R + 1.3, R + 1.8, { reach: 5, gap: 0.3, seed: 8, turned: true });
  const fx = new Particles();
  sc.add(fx.group);
  // Tisch und Plätze drehen sich so, dass jeder unten sitzt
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
  world.add(disc);
  // Kerben am Rand der Scheibe und Pfeile auf dem Tisch: So sieht man auch ohne Farbe, wie herum es geht
  disc.add(bake(new THREE.Group().add(...Array.from({ length: 24 }, (_, i) => m(cyl(0.055, 0.055, 0.05, 8), '#d9b98a', Math.cos((i / 24) * Math.PI * 2) * (R + 0.02), 0, Math.sin((i / 24) * Math.PI * 2) * (R + 0.02), { shadow: false })))));
  const arrow = new THREE.Shape([new THREE.Vector2(-0.12, -0.17), new THREE.Vector2(0.06, 0), new THREE.Vector2(-0.12, 0.17), new THREE.Vector2(0.02, 0.17), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.02, -0.17)]);
  const arrowMat = new THREE.MeshBasicMaterial({ color: '#ffe9c4', transparent: true, side: THREE.DoubleSide });
  const arrowGeo = new THREE.ShapeGeometry(arrow);
  const ways = [1, -1].map((way) => {
    const g = new THREE.Group();
    for (let i = 0; i < 12; i++) {
      const k = new THREE.Group();
      const a = new THREE.Mesh(arrowGeo, arrowMat);
      a.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      a.scale.x = way;
      a.position.set(R + 0.27, 0.275, 0);
      k.rotation.y = (i / 12) * Math.PI * 2;
      k.add(a);
      g.add(k);
    }
    world.add(g);
    return g;
  });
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

  // ---------- Nägel: Sie stecken in der Scheibe und fahren heraus ----------
  const spike = bake(new THREE.Group().add(m(cyl(0.31, 0.34, 0.08, 20), INK, 0, 0.03, 0), m(cyl(0.23, 0.25, 0.08, 18), '#ffc928', 0, 0.08, 0, lit('#ffc928', 0.3)), m(cyl(0.05, 0.15, 1.15, 12), INK, 0, 0.62, 0), m(cyl(0.015, 0.105, 1.2, 12), '#c9d2e3', 0, 0.68, 0.03, lit('#c9d2e3', 0.35))));
  const pins = Array.from({ length: PAINT.nails + 4 + PAINT.extra }, () => {
    const g = new THREE.Group();
    g.add(spike.clone());
    // Wo er gleich ist: Das hilft, bis man es heraushat
    const soon = ring(0.24, colors[Math.max(0, mine)], 0.1, 0.8);
    soon.visible = false;
    g.visible = false;
    disc.add(g);
    world.add(soon);
    return { g, soon, id: -1, gone: 0 };
  });

  // ---------- Ballons ----------
  const skin = new THREE.SphereGeometry(0.5, 20, 14);
  const makeBalloon = (c: string) => {
    const g = new THREE.Group();
    const body = m(skin, c, 0, 0, 0, lit(c, 0.28));
    body.scale.set(1, 1.12, 1);
    const shine = m(skin, '#ffffff', -0.17, 0.32, -0.2, { shadow: false, ...lit('#ffffff', 0.7) });
    shine.scale.set(0.2, 0.12, 0.28);
    g.add(body, shine, m(cyl(0.02, 0.12, 0.14, 8), c, 0, -0.6, 0, { shadow: false, ...lit(c, 0.2) }));
    g.visible = false;
    world.add(g);
    return g;
  };
  const wide1 = (size: number) => 0.55 + 0.75 * size;

  // ---------- Wer wirft: Figur am Rand, über dem Kopf wächst der Ballon ----------
  const seats = ids.map((id, i) => {
    const a = seatOf(i, n);
    const g = new THREE.Group();
    // x zeigt in der Gruppe von der Mitte nach außen
    g.rotation.y = a;
    const f = figure(ctx.players[id].char, 0.95);
    f.g.position.set(R + 0.95, 0.05, 0);
    f.g.rotation.y = -Math.PI / 2;
    // Wer zu lange hält, ist von oben bis unten bekleckert
    const mess = new THREE.Group();
    for (let k = 0; k < 7; k++) {
      const b = m(skin, colors[i], Math.cos(k * 2.4) * 0.36, 0.35 + (k % 4) * 0.32, Math.sin(k * 2.4) * 0.36, { shadow: false, ...lit(colors[i], 0.3) });
      b.scale.setScalar(0.42 + (k % 3) * 0.14);
      mess.add(b);
    }
    mess.position.copy(f.g.position);
    mess.visible = false;
    const tag = nameTag(ctx, id, n > 2 && i !== mine ? 0.42 : 0.5);
    g.add(f.g, mess, tag);
    world.add(g);
    const hand = new THREE.Vector3(Math.cos(a) * (R + 0.75), HAND, -Math.sin(a) * (R + 0.75));
    return { id, i, a, g, f, tag, mess, hand, held: makeBalloon(colors[i]), arm: 0, st: PST.idle as number };
  });

  /** Fliegende Ballons: eigene starten sofort, die Landung gibt der Host vor */
  interface Fly {
    who: number;
    /** Stelle auf der Scheibe */
    x: number;
    y: number;
    size: number;
    from: number;
    /** Abwurf laut Host, -1 = noch keine Antwort */
    at: number;
    st: number;
    /** Gelandet um (Spielzeit) */
    hit: number;
    g: THREE.Group;
    shade: THREE.Mesh;
  }
  const flies: Fly[] = [];
  const spare: { g: THREE.Group; shade: THREE.Mesh; who: number }[] = [];
  const launch = (who: number, x: number, y: number, size: number, from: number, at: number) => {
    const k = spare.findIndex((q) => q.who === who);
    const got = k >= 0 ? spare.splice(k, 1)[0] : null;
    const shade = got?.shade ?? new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.25, depthWrite: false }));
    if (!got) {
      shade.rotation.x = -Math.PI / 2;
      world.add(shade);
    }
    flies.push({ who, x, y, size, from, at, st: BST.fly, hit: 0, g: got?.g ?? makeBalloon(colors[who]), shade });
    seats[who].arm = 1;
  };
  /** Stelle der Scheibe um diese Zeit, in der Gruppe des Tisches */
  const spot = (x: number, y: number, t: number, to: THREE.Vector3) => {
    const a = turnAt(t);
    return to.set((x * Math.cos(a) - y * Math.sin(a)) * R, TOP, -(x * Math.sin(a) + y * Math.cos(a)) * R);
  };

  // Ziel: Der Kreis zeigt, wie nah am Nagel es reicht. Er wächst mit dem Ballon
  const cross = new THREE.Group();
  const crossRing = [ring(0.88, INK, 0.24, 1), ring(0.94, '#ffffff', 0.12, 1)];
  const crossFill = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ color: colors[Math.max(0, mine)], opacity: 0.35 }));
  crossFill.rotation.x = -Math.PI / 2;
  const crossDot = [new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), new THREE.MeshBasicMaterial({ color: INK })), new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), new THREE.MeshBasicMaterial({ color: '#ffffff' }))];
  crossDot.forEach((d) => (d.rotation.x = -Math.PI / 2));
  [crossFill, ...crossRing, ...crossDot].forEach((o, i) => {
    (o.material as THREE.MeshBasicMaterial).depthTest = false;
    (o.material as THREE.MeshBasicMaterial).transparent = true;
    o.renderOrder = 8 + i;
    cross.add(o);
  });
  cross.visible = false;
  world.add(cross);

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
  const hud = hudTop(st.hud, PAINT.play / 1000, mine >= 0 ? 'Halten, vor den Nagel zielen, loslassen!' : '');

  // ---------- Eingabe: Finger auf die Scheibe, dort landet der Ballon ----------
  const own = { x: 0, y: 0, b: false };
  let pid: number | null = null;
  let at = { x: 0, y: 0 };
  /** Seit wann der Ballon wächst (performance.now), ab wann der nächste darf */
  let since = 0;
  let next = 0;
  /** In der Hand geplatzt: Erst loslassen, dann weiter */
  let burst = false;
  let over = false;
  let now = 0;
  let hits = 0;
  let missed = 0;
  let late: ReturnType<typeof setTimeout> | null = null;
  const out = mine >= 0 ? sender(ctx, (): RtInput => ({ x: own.x, y: own.y, b: own.b && !over })) : null;
  const ray = new THREE.Raycaster();
  const flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);
  /** Wo der Ballon landen soll, in der Gruppe des Tisches (1 = Rand der Scheibe) */
  const aimAt = () => {
    const r = ctx.root.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((at.x - r.left) / r.width) * 2 - 1, 1 - ((at.y - r.top) / r.height) * 2), st.camera);
    const p = ray.ray.intersectPlane(flat, new THREE.Vector3());
    if (!p) return { x: 0, y: 0 };
    world.worldToLocal(p);
    const l = Math.max(1, Math.hypot(p.x, p.z) / (R * 0.97));
    return { x: p.x / l / R, y: -p.z / l / R };
  };
  const heldFor = () => (own.b && !burst ? Math.max(0, performance.now() - since) / 1000 : 0);
  const point = (e: PointerEvent) => (at = { x: e.clientX, y: e.clientY - (e.pointerType === 'mouse' ? 0 : LIFT) });
  const down = (e: PointerEvent) => {
    if (pid !== null || late || over || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    if (now <= 0) return;
    pid = e.pointerId;
    point(e);
    own.b = true;
    since = Math.max(performance.now(), next);
    vibrate(8);
    out!.send();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    point(e);
  };
  const toss = () => {
    late = null;
    const size = sizeOf(heldFor());
    const p = aimAt();
    // Gezielt wird auf die Stelle der Scheibe, die beim Landen dort ist
    const a = -turnAt(now + PAINT.fly);
    own.x = p.x * Math.cos(a) - p.y * Math.sin(a);
    own.y = p.x * Math.sin(a) + p.y * Math.cos(a);
    own.b = false;
    out!.send();
    if (burst || over) return void (burst = false);
    next = performance.now() + PAINT.reload;
    launch(mine, own.x, own.y, size, now, -1);
    sfx.step();
    vibrate(18);
    help?.classList.remove('a');
    help?.classList.add('b');
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    // Ganz kurz getippt: So lange warten, dass der Host das Drücken sicher mitbekommt
    const wait = since + 130 - performance.now();
    if (wait > 0) late = setTimeout(toss, wait);
    else toss();
  };
  const noGesture = (e: Event) => {
    if (!(e.target as Element).closest?.('button')) e.preventDefault();
  };
  const prevTouch = ctx.root.style.touchAction;
  let help: HTMLElement | null = null;
  if (mine >= 0) {
    const c = colors[mine];
    help = document.createElement('div');
    help.className = 'tosshelp';
    help.innerHTML = `<div><svg viewBox="0 0 44 44"><ellipse cx="22" cy="18" rx="14" ry="15.500" fill="${c}" stroke="#1d1b26" stroke-width="3"/><path d="M18 34h8l-4-4z" fill="${c}" stroke="#1d1b26" stroke-width="3" stroke-linejoin="round"/><path d="M22 36q-4 3 0 7" fill="none" stroke="#1d1b26" stroke-width="2.500" stroke-linecap="round"/><path d="M14 15q1-5 6-6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg><span>Halten<b>Ballon wächst</b></span></div><div><svg viewBox="0 0 44 44"><path d="M22 3l4 11 11-5-5 11 10 5-11 4 3 11-10-6-8 7 0-11-13-2 10-7-7-10 12 3z" fill="${c}" stroke="#1d1b26" stroke-width="2.500" stroke-linejoin="round"/><path d="M22 14l3.500 16h-7z" fill="#fff" stroke="#1d1b26" stroke-width="2.500" stroke-linejoin="round"/></svg><span>Loslassen, Nagel treffen<b>Platsch!</b></span></div>`;
    ctx.root.append(help);
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', down);
    ctx.root.addEventListener('touchstart', noGesture, { passive: false });
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  let grid = -1;
  let shake = 0;
  let told = 0;
  let shown = false;
  const v = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  st.start((dt, time) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const cur = sampleSnap(buf, ctx.rt.delay);
    if (!cur) return;
    const raw = rawSnap(buf, cur.t)!;
    const t = Math.max(0, cur.t);
    now = t;
    const view = readPaint(raw.w);
    const end = t >= PAINT.play;

    // Das neueste ganze Blatt, das schon zu sehen sein darf
    for (let i = buf.length - 1; i >= 0; i--) {
      const s = buf[i].s;
      if (s.t > cur.t) continue;
      if (s.t <= grid) break;
      const from = readPaint(s.w).cells;
      if (from < 0) continue;
      grid = s.t;
      unpackCells(s.w, from, sheet.c);
      moving = true;
      break;
    }
    draw(dt);
    disc.rotation.y = turnAt(t);
    const way = Math.sign(turnAt(t + 40) - turnAt(t - 10)) || 1;
    ways.forEach((g, k) => {
      g.visible = !end && (k === 0) === way > 0;
      g.rotation.y = turnAt(t);
    });

    // Nägel: neue fahren heraus, getroffene versinken
    const helping = mine >= 0 && own.b && !burst && hits < 2;
    const seen = new Map<number, Nail>(view.nails.map((q) => [q.id, q]));
    for (const p of pins) {
      const q = seen.get(p.id);
      if (q) seen.delete(p.id);
      else if (p.id >= 0) {
        p.gone += dt * 7;
        p.g.scale.y = Math.max(0.01, 1 - p.gone);
        if (p.gone < 1) continue;
        p.id = -1;
        p.g.visible = p.soon.visible = false;
      }
      if (!q) continue;
      const u = Math.min(1, (t - q.at) / PAINT.rise);
      p.g.scale.y = end ? Math.max(0.01, p.g.scale.y - dt * 5) : Math.max(0.01, u < 1 ? u * (1 + Math.sin(u * Math.PI) * 0.6) : 1);
      p.g.visible = p.g.scale.y > 0.02;
      p.soon.visible = helping && !end;
      if (p.soon.visible) spot(q.x, q.y, t + PAINT.fly, p.soon.position).y += 0.04;
    }
    for (const q of seen.values()) {
      const p = pins.find((k) => k.id < 0);
      if (!p) break;
      p.id = q.id;
      p.gone = 0;
      p.g.position.set(q.x * R, 0, -q.y * R);
      p.g.scale.y = 0.01;
      p.g.visible = true;
    }

    // Ballons: Würfe der anderen einreihen, für die eigenen die Antwort des Hosts übernehmen
    for (const b of view.balls) {
      let f = flies.find((q) => q.who === b.who && q.at === b.at);
      if (!f && b.who === mine) {
        f = flies.find((q) => q.who === mine && q.at < 0);
        if (f) [f.at, f.size] = [b.at, b.size];
      }
      if (!f && t - b.at < PAINT.fly) {
        launch(b.who, b.x, b.y, b.size, b.at, b.at);
        f = flies.at(-1)!;
      }
      if (f && !f.hit) f.st = b.st;
    }
    for (let i = flies.length - 1; i >= 0; i--) {
      const f = flies[i];
      const land = (f.at < 0 ? f.from : f.at) + PAINT.fly;
      const u = Math.min(1, (t - f.from) / (land - f.from));
      const from = seats[f.who].hand;
      const k = wide1(f.size);
      spot(f.x, f.y, land, v2);
      f.g.visible = true;
      f.shade.visible = u < 1;
      if (!f.hit) {
        f.g.position.lerpVectors(from, v2, u);
        f.g.position.y += Math.sin(u * Math.PI) * 2.1;
        f.g.scale.setScalar(k * (1 + Math.sin(u * Math.PI) * 0.25));
        f.g.rotation.set(u * 5, 0, u * 2);
        f.shade.position.set(f.g.position.x, TOP + 0.03, f.g.position.z);
        f.shade.scale.setScalar(k * (0.5 + 0.7 * u));
        // Gelandet: Der Host sagt, ob ein Nagel da war
        if (u >= 1 && f.st) {
          f.hit = t;
          const me = f.who === mine;
          if (f.st === BST.splat) {
            f.g.visible = false;
            v.copy(v2).setY(TOP + 0.4);
            world.localToWorld(v);
            fx.burst(v, [colors[f.who], colors[f.who], '#ffffff'], me ? 14 + Math.round(f.size * 14) : 10, 3 + f.size * 2, 9, 1 + f.size * 0.5);
            sfx.whoopee();
            if (me) {
              hits++;
              missed = 0;
              shake = Math.max(shake, 0.3 + f.size * 0.5);
              vibrate(f.size > 0.8 ? [30, 20, 50] : 30);
            }
          } else if (me) {
            sfx.bonk(2);
            vibrate(12);
            if (++missed === 2 || missed === 5) hud.say('Ziel dahin, wo der Nagel gleich ist!', 2000);
          }
        }
      } else if (f.st === BST.boing) {
        // Zwei Hopser über den Rand hinaus
        const s = (t - f.hit) / 620;
        const l = Math.max(0.3, Math.hypot(v2.x, v2.z));
        const far = Math.min(1, s) * (R + 1.6 - Math.min(l, R));
        const [dx, dz] = [v2.x / l + (way * v2.z) / l * 0.6, v2.z / l - (way * v2.x) / l * 0.6];
        const hop = Math.abs(Math.sin(Math.min(1, s) * Math.PI * 2)) * (s < 0.5 ? 1.3 : 0.7);
        const flatK = 1 - 0.45 * Math.max(0, 1 - Math.abs(Math.sin(Math.min(1, s) * Math.PI * 2)) * 4);
        f.g.position.set(v2.x + dx * far, TOP + 0.4 * k + hop, v2.z + dz * far);
        f.g.scale.set(k * (2 - flatK), k * flatK, k * (2 - flatK)).multiplyScalar(s > 0.8 ? Math.max(0.01, (1.1 - s) / 0.3) : 1);
      }
      if ((f.hit && (f.st === BST.splat || t - f.hit > 680)) || t - land > 900) {
        f.g.visible = f.shade.visible = false;
        spare.push({ g: f.g, shade: f.shade, who: f.who });
        flies.splice(i, 1);
      }
    }

    // Umkehr und Endspurt ansagen
    const turn = PAINT.turns.findIndex(([q]) => q > t);
    const left = turn < 0 ? 99 : (PAINT.turns[turn][0] - t) / 1000;
    if (left < PAINT.warn / 1000 && told < turn * 2 - 1) {
      told = turn * 2 - 1;
      sfx.count();
      if (mine >= 0) hud.say('Gleich andersrum!', PAINT.warn);
    }
    const done = (turn < 0 ? PAINT.turns.length : turn) - 1;
    if (told < done * 2) {
      told = done * 2;
      if (t - PAINT.turns[done][0] < 1500) {
        sfx.turn();
        if (mine >= 0) hud.say(done === PAINT.turns.length - 1 ? 'Endspurt: schneller, und mehr Nägel!' : 'Andersrum!', done === PAINT.turns.length - 1 ? 2200 : 1100);
      }
    }
    arrowMat.opacity = left < PAINT.warn / 1000 ? 0.45 + 0.55 * Math.sin(time * 18) : 0.9;

    // Wer hält gerade einen Ballon, und wie groß ist er?
    if (mine >= 0 && !burst && heldFor() >= PAINT.pop) burst = true;
    seats.forEach((s) => {
      const e = raw.p[s.id];
      const me = s.i === mine;
      const messy = e[3] === PST.mess;
      if (messy && s.st !== PST.mess) {
        fx.burst(world.localToWorld(v.copy(s.hand)), [colors[s.i], '#ffffff'], 26, 4, 9, 1.4);
        sfx.whoopee();
        if (me) {
          burst = own.b;
          vibrate([60, 40, 60]);
          hud.say('Zu lange gehalten!', 1500);
          shake = 0.7;
        }
      }
      s.st = e[3];
      const held = me ? heldFor() : e[3] === PST.hold ? e[4] : 0;
      s.held.visible = held > 0.02 && !messy && !end;
      if (s.held.visible) {
        // Kurz vorm Platzen zittert er
        const nerve = Math.max(0, Math.min(1, (held - PAINT.shaky) / (PAINT.pop - PAINT.shaky)));
        const k = wide1(sizeOf(held)) * (1 + nerve * 0.25);
        s.held.position.copy(s.hand);
        s.held.position.y += 0.35 * k;
        s.held.position.x += Math.sin(time * 61) * 0.1 * nerve;
        s.held.position.z += Math.cos(time * 53) * 0.1 * nerve;
        s.held.scale.set(k * (1 + Math.sin(time * 30) * 0.05 * (0.4 + nerve * 2)), k * (1 + Math.cos(time * 30) * 0.05 * (0.4 + nerve * 2)), k);
        s.held.rotation.set(0, 0, Math.sin(time * 5) * 0.08);
      }
      s.arm = Math.max(0, s.arm - dt * 3.5);
      s.mess.visible = messy;
      s.tag.visible = s.f.g.visible = !end;
      s.f.body.position.y = messy ? 0 : held ? Math.min(0.15, held * 0.1) : Math.abs(Math.sin(time * 2.4 + s.i)) * 0.05 + Math.sin(s.arm * Math.PI) * 0.4;
      s.f.body.rotation.y = messy ? Math.sin(time * 34) * 0.5 : 0;
      s.f.body.rotation.x = Math.sin(s.arm * Math.PI) * 0.5;
      if (messy && Math.random() < dt * 9) fx.burst(world.localToWorld(v.copy(s.hand)), [colors[s.i]], 2, 3, 9);
    });
    if (mine >= 0) {
      const held = heldFor();
      cross.visible = own.b && !burst && !end && held >= 0;
      if (cross.visible) {
        const p = aimAt();
        cross.position.set(p.x * R, TOP + 0.05, -p.y * R);
        const k = reachOf(sizeOf(held)) * R;
        [crossFill, ...crossRing].forEach((r) => r.scale.setScalar(k));
        (crossRing[1].material as THREE.MeshBasicMaterial).color.set(held > PAINT.shaky ? (Math.sin(time * 24) > 0 ? '#ef476f' : '#ffffff') : held >= PAINT.full ? SUN : '#ffffff');
        help?.classList.add('a');
        help?.classList.remove('b');
      }
    }

    shake = Math.max(0, shake - dt * 2.4);
    if (end && !shown) {
      shown = over = true;
      own.b = false;
      out?.send();
      help?.remove();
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

    hud.goal(end ? 'Fertig!' : turn < 0 ? 'Endspurt!' : `Andersrum in ${Math.ceil(left)}`);
    hud.time(Math.min(t, PAINT.play));
  });

  return {
    stop() {
      out?.stop();
      if (late) clearTimeout(late);
      help?.remove();
      ctx.root.style.touchAction = prevTouch;
      ctx.root.removeEventListener('pointerdown', down);
      ctx.root.removeEventListener('touchstart', noGesture);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      st.stop();
    },
    score: () => 0,
    live: () => {
      const s = ctx.rt.snaps().at(-1)?.s;
      return Object.fromEntries(ids.map((id, i) => [id, Math.round(s?.w[i] ?? 0)]));
    },
  };
};
