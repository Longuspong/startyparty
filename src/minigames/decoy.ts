import * as THREE from 'three';
import { bake, box, cyl, duck, ico, lit, m, SUN } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { joystick } from './joystick';
import { figure } from './kit3d';
import { colorOf, hudTop, nameTag, pad, ring, sender } from './pad';
import { DECOY, DW, hunterInput } from './rt/decoySim';
import { sampleSnap } from './rt/interp';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const LATE = 4000;

/** Falsche Ente: Darstellung der Host-Simulation (siehe rt/decoySim.ts) */
export const decoy: MgStart = (ctx) => {
  const duckId = ctx.teams[0][0];
  const hunters = ctx.teams.slice(1).flat();
  const amDuck = ctx.me === duckId;
  const amHunter = hunters.includes(ctx.me);
  const st = new Stage3D(ctx.root, { shadow: 9, pad: amHunter ? 1 : 0 });
  const sc = st.scene;
  const { rx, rz } = DECOY;
  around(st, 'wiese', rx + 0.6, rz + 0.7, { gap: -0.4, seed: 12, reach: 6 });
  const disc = (kx: number, kz: number, y: number, c: string, e = 0.14) => m(cyl(1, 1, 0.1, 44), c, 0, y, 0, { sx: kx, sz: kz, shadow: false, ...lit(c, e) });
  const pond = new THREE.Group();
  pond.add(disc(rx + 0.5, rz + 0.55, 0.02, '#e9d6a0', 0.05), disc(rx + 0.2, rz + 0.25, 0.05, '#49b7dd'), disc(rx * 0.76, rz * 0.8, 0.06, '#38a5d1'));
  for (const [x, z] of [[-2.5, -3.9], [2.5, 4], [-2.7, 3.2], [2.8, -2.4]])
    pond.add(m(cyl(0.4, 0.4, 0.05, 9), '#4fae4f', x, 0.13, z, { shadow: false }), m(cyl(0.26, 0.26, 0.05, 9), '#5bbf5b', x + 0.45, 0.13, z + 0.35, { shadow: false }), m(ico(0.12), '#ff9ecb', x, 0.22, z, { shadow: false }));
  sc.add(bake(pond));
  const fx = new Particles();
  sc.add(fx.group);

  // Enten und Krümel
  const proto = bake(duck(1.25, SUN));
  const ripple = ring(0.55, '#c9eef9', 0.05, 0.8);
  const ducks = Array.from({ length: DECOY.ducks }, () => {
    const g = new THREE.Group();
    const body = proto.clone();
    const r = ripple.clone();
    r.position.y = 0.02;
    g.add(body, r);
    g.position.y = 0.12;
    sc.add(g);
    return { g, body, r, up: 1, dive: 0 };
  });
  const crumbProto = bake(new THREE.Group().add(...[0, 1, 2].map((k) => m(box(0.17, 0.12, 0.14), '#f0b95c', (k - 1) * 0.17, 0, (k % 2) * 0.13, { ry: k, ...lit('#f0b95c', 0.3) }))));
  const crumbs = Array.from({ length: DECOY.crumbs }, () => {
    const g = crumbProto.clone();
    sc.add(g);
    return { g, x: 99, z: 0 };
  });

  // Ich als Ente: nur auf dem eigenen Handy zu sehen
  const mine = new THREE.Group();
  const myTag = nameTag(ctx, duckId, 0.5);
  myTag.position.y = 1.6;
  const myRing = ring(0.74, '#ffffff', 0.15);
  myRing.position.y = 0.05;
  mine.add(myRing, myTag);
  mine.visible = false;
  sc.add(mine);
  // Auflösung am Ende: die Figur steht auf der Ente
  const reveal = new THREE.Group();
  reveal.add(figure(ctx.players[duckId].char, 1.1).g);
  const rTag = nameTag(ctx, duckId, 0.5);
  rTag.position.y = 2.2;
  reveal.add(rTag);
  reveal.visible = false;
  sc.add(reveal);

  // Je Fänger: Markierung und Kescher in seiner Farbe
  const nets = hunters.map((id) => {
    const c = colorOf(ctx, id);
    const mark = new THREE.Group();
    const a = ring(0.72, c, 0.14);
    const b = ring(0.34, c, 0.07);
    mark.add(a, b);
    mark.position.y = 0.16;
    const net = new THREE.Group();
    net.add(
      m(new THREE.TorusGeometry(0.75, 0.08, 6, 22), c, 0, 0, 0, { rx: Math.PI / 2 }),
      m(new THREE.SphereGeometry(0.72, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#ffffff', 0, 0, 0, { transparent: true, opacity: 0.45, wireframe: true, shadow: false }),
      m(cyl(0.07, 0.07, 2.4, 6), '#b0743f', 1.35, 0.55, 0.55, { rz: -1.15, ry: -0.4 }),
    );
    mark.visible = net.visible = false;
    sc.add(mark, net);
    return { id, mark, net, fly: 0, on: -1, left: 0 };
  });
  const quack = textSprite('Quak!', { bg: '#ffffff', size: 48, scale: 0.6 });
  quack.visible = false;
  sc.add(quack);
  let quackT = 0;

  // Kamera fast von oben; quer liegt der Teich quer
  let wide = false;
  st.fit((aspect) => {
    wide = aspect > 1.15;
    const d = wide ? st.fitDistance(rz * 2 + 1.6, rx * 2 + 1) : st.fitDistance(rx * 2 + 0.7, rz * 2 * 0.92 + 1);
    const k = Math.hypot(2.1, 1);
    st.camera.position.set(wide ? d / k : 0, (d * 2.1) / k, wide ? 0 : d / k);
    st.camera.lookAt(0, 0, wide ? 0 : 0.1);
  });

  const hud = hudTop(st.hud, DECOY.duration / 1000, amDuck ? 'Du bist die falsche Ente! Zieh mit dem Finger.' : amHunter ? 'Eine Ente ist falsch. Beobachte sie!' : '');

  // ---------- Steuerung ----------
  let joy: ReturnType<typeof joystick> | null = null;
  let btn: ReturnType<typeof pad> | null = null;
  let mark = -1;
  let seq = 0;
  const now = { x: new Float32Array(DECOY.ducks), z: new Float32Array(DECOY.ducks) };
  if (amDuck) joy = joystick(ctx.root, '', (i) => ctx.rt.input(wide ? { x: -i.y, y: i.x, b: false } : { ...i, b: false }));
  const out = amHunter ? sender(ctx, () => hunterInput(mark, seq)) : null;
  const myNets = nets.find((n) => n.id === ctx.me);
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3);
  const hit = new THREE.Vector3();
  const onDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('.pillowpad')) return;
    e.preventDefault();
    const r = st.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), st.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return;
    let best = -1;
    let bd = 1.3;
    ducks.forEach((d, i) => {
      const l = Math.hypot(now.x[i] - hit.x, now.z[i] - hit.z);
      if (!d.dive && l < bd) {
        bd = l;
        best = i;
      }
    });
    if (best < 0) return;
    mark = best;
    sfx.tap();
    vibrate(10);
    out?.send();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (amHunter) {
    btn = pad(ctx.root, [{ label: 'Kescher werfen!', keys: [' ', 'enter'] }], (_, down) => {
      if (!down) return;
      if (mark < 0) return hud.say('Tipp erst eine Ente an!');
      if (!myNets?.left || myNets.fly) return;
      seq++;
      sfx.step();
      out?.send();
    });
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
  }

  let eaten = 0;
  /** Die anderen sehen den Zähler erst einige Sekunden später, sonst verrät er die Ente sofort */
  let shown = 0;
  const late: number[] = [];
  let over = 0;
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const raw = buf[buf.length - 1].s;
    ducks.forEach((d, i) => {
      const o = DW.head + i * DW.duck;
      // Auftauchen woanders: nicht quer über den Teich gleiten
      const jump = Math.hypot(raw.w[o] - snap.w[o], raw.w[o + 1] - snap.w[o + 1]) > 1.2;
      const w = jump ? raw.w : snap.w;
      now.x[i] = w[o];
      now.z[i] = w[o + 1];
      d.dive = raw.w[o + 3];
      d.up += ((d.dive ? 0 : 1) - d.up) * Math.min(1, dt * 9);
      d.g.position.set(w[o], 0.12 - (1 - d.up) * 0.8 + Math.sin(t * 2.2 + i) * 0.025, w[o + 1]);
      d.g.rotation.y = w[o + 2];
      d.body.rotation.z = Math.sin(t * 2.6 + i * 2) * 0.05;
      d.g.visible = d.up > 0.06;
      d.r.scale.setScalar(1 + ((t * 0.5 + i * 0.37) % 1) * 0.25);
    });
    crumbs.forEach((c, i) => {
      const o = DW.head + DECOY.ducks * DW.duck + i * 2;
      const x = raw.w[o];
      if (x > 50 && c.x < 50) fx.burst(new THREE.Vector3(c.x, 0.3, c.z), ['#c9eef9', '#f0b95c'], 6, 1.4, 6, 0.7);
      c.x = x;
      c.z = raw.w[o + 1];
      c.g.visible = x < 50;
      if (x < 50) c.g.position.set(x, 0.17 + Math.sin(t * 3 + i) * 0.03, c.z);
    });
    const me = raw.p[duckId]?.[2] ?? 0;
    if (raw.w[DW.eaten] > eaten) {
      if (amDuck) {
        sfx.plus();
        vibrate(25);
        fx.burst(new THREE.Vector3(now.x[me], 0.6, now.z[me]), ['#ffd166', '#ffffff'], 10, 2.4, 6);
      }
      eaten = raw.w[DW.eaten];
      late.push(raw.t + LATE);
    }
    if (amDuck || over) shown = eaten;
    else while (late.length && raw.t >= late[0]) {
      late.shift();
      shown++;
    }
    if (amDuck) {
      mine.visible = !over;
      mine.position.set(now.x[me], 0.12, now.z[me]);
    }
    for (const n of nets) {
      const e = raw.p[n.id];
      if (!e) continue;
      n.left = e[1];
      const flying = e[3] === 1;
      const at = flying ? e[2] : n.id === ctx.me ? mark : e[0];
      const ok = at >= 0 && !ducks[at].dive && !over;
      n.mark.visible = ok;
      if (ok) n.mark.position.set(now.x[at], 0.16, now.z[at]);
      n.mark.rotation.y = t;
      if (n.fly && !flying && !raw.w[DW.over]) {
        // Daneben: echte Ente
        const p = new THREE.Vector3(now.x[n.on], 0.3, now.z[n.on]);
        fx.burst(p, ['#ffffff', '#bfe6ff'], 16, 3, 7);
        quack.position.set(p.x, 1.7, p.z);
        quackT = 1.3;
        sfx.bad();
        if (n.id === ctx.me) {
          mark = -1;
          hud.say(n.left ? 'Quak! Das war eine echte.' : 'Quak! Dein letzter Kescher ist weg.');
        }
      }
      if (!n.fly && flying) sfx.count();
      n.fly = e[3];
      if (flying) n.on = e[2];
      n.net.visible = flying || (raw.w[DW.caught] === 1 && n.on === me && n.left >= 0 && e[2] === me);
      if (n.net.visible) n.net.position.set(now.x[n.on], flying ? 0.35 + (1 - e[4]) * 2.6 : 0.3, now.z[n.on]);
      if (n.id === ctx.me && mark >= 0 && ducks[mark].dive) mark = -1;
    }
    quackT -= dt;
    quack.visible = quackT > 0;
    if (raw.w[DW.over] && !over) {
      over = raw.w[DW.over];
      reveal.visible = true;
      reveal.position.set(now.x[me], 0.45, now.z[me]);
      fx.burst(new THREE.Vector3(now.x[me], 1, now.z[me]), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 34, 4.5, 6);
      const won = over === 1 ? amDuck : amHunter;
      if (won) sfx.win();
      else sfx.plus();
      hud.say(over === 1 ? (eaten >= DECOY.goal ? 'Satt und unerkannt!' : 'Alle Kescher daneben!') : raw.w[DW.caught] ? 'Erwischt!' : 'Zeit um, nicht satt geworden!', 4000);
    }
    if (over) {
      reveal.position.set(now.x[me], 0.45 + Math.abs(Math.sin(t * 7)) * 0.25, now.z[me]);
      ducks[me].g.visible = true;
      ducks[me].g.scale.setScalar(1.35);
    }
    hud.goal(`Krümel ${shown}/${DECOY.goal}`);
    hud.time(snap.t);
    btn?.note(0, myNets?.left ? `noch ${myNets.left}` : 'keiner mehr da');
    btn?.off(0, !myNets?.left || mark < 0);
  });

  return {
    stop() {
      joy?.destroy();
      btn?.destroy();
      out?.stop();
      ctx.root.removeEventListener('pointerdown', onDown);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
    live: () => Object.fromEntries([[duckId, shown], ...nets.map((n) => [n.id, 100 + n.left])]),
  };
};
