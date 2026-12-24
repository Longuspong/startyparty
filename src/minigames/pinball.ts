import * as THREE from 'three';
import { box, cyl, GREEN, ico, lit, m, PINK, BLUE, starGeo, SUN } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { figure } from './kit3d';
import { glow, hudTop, nameTag, pad, ring, sender } from './pad';
import { sampleSnap } from './rt/interp';
import { PIN, PIN_WALLS, PW, armOwner, flipInput, tiltInput } from './rt/pinballSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const ARM_COL = [SUN, GREEN, BLUE];

/** Flipper-Trio: Darstellung der Host-Simulation (siehe rt/pinballSim.ts) */
export const pinball: MgStart = (ctx) => {
  const soloId = ctx.teams[0][0];
  const crew = ctx.teams.slice(1).flat();
  const amSolo = ctx.me === soloId;
  const amCrew = crew.includes(ctx.me);
  const st = new Stage3D(ctx.root, { shadow: 10, pad: amSolo ? 2 : amCrew ? 1 : 0 });
  const sc = st.scene;
  around(st, 'neon', 3.7, 6.8, { y: -0.6, reach: 6, seed: 3 });
  const T = new THREE.Group();
  sc.add(T);
  T.add(m(box(6.7, 0.5, 12.8), '#6a3fd0', 0, -0.25, 0.1, lit('#6a3fd0', 0.2)), m(box(6.2, 0.06, 12.4), '#2f2173', 0, 0.02, 0.1, { shadow: false, ...lit('#3a2a90', 0.5) }));
  const pink = '#ff9ecb';
  for (const [x1, z1, x2, z2] of PIN_WALLS) {
    const e = Math.min(z2, 6.4);
    const outer = x1 === x2 || z1 === z2;
    const x = outer && x1 === x2 ? x1 + Math.sign(x1) * 0.14 : (x1 + x2) / 2;
    const z = outer && z1 === z2 ? z1 - 0.14 : (z1 + e) / 2;
    T.add(m(box(Math.hypot(x2 - x1, e - z1) + 0.24, 0.5, 0.26), pink, x, 0.27, z, { ry: -Math.atan2(e - z1, x2 - x1), ...lit(pink, 0.35) }));
  }
  // Arme mit ihren Besitzern
  const arms = PIN.arms.map((A, i) => {
    const c = ARM_COL[i];
    const g = new THREE.Group();
    g.add(m(box(A.len, 0.38, 0.32), c, (A.len / 2) * A.dir, 0.28, 0, lit(c, 0.45)), m(cyl(0.26, 0.26, 0.46, 14), c, 0, 0.28, 0, lit(c, 0.45)), m(cyl(0.17, 0.17, 0.42, 12), c, A.len * A.dir, 0.28, 0, lit(c, 0.45)));
    g.position.set(A.x, 0, A.z);
    T.add(g);
    const id = armOwner(crew, i);
    const f = figure(ctx.players[id].char, i === 2 ? 0.75 : 0.9);
    f.g.position.set(i === 2 ? 2.62 : A.x < 0 ? -2.35 : 2.35, 0.05, i === 2 ? 2.15 : 5.45);
    f.g.rotation.y = i === 2 ? -0.7 : A.dir * 0.3;
    const tag = nameTag(ctx, id, 0.42);
    tag.position.y = 1.85;
    f.g.add(tag);
    T.add(f.g);
    const mine = id === ctx.me;
    const halo = glow(c, 2.6, 0.55);
    halo.position.set(A.x + (A.len / 2) * A.dir, 0.3, A.z);
    halo.visible = mine;
    T.add(halo);
    return { A, g, body: f.body, mine, halo, a: PIN.down, hits: 0 };
  });
  const bumps = PIN.bumps.map((b, i) => {
    const c = [PINK, BLUE, SUN][i];
    const g = new THREE.Group();
    const r = ring(b.r * 1.2, c, 0.1);
    r.position.y = 0.07;
    g.add(m(cyl(b.r, b.r * 1.1, 0.5, 16), '#fffaf0', 0, 0.25, 0, lit('#ffffff', 0.3)), m(cyl(b.r * 0.78, b.r * 0.78, 0.2, 16), c, 0, 0.56, 0, lit(c, 0.6)), r);
    g.position.set(b.x, 0, b.z);
    T.add(g);
    return { g, k: 0 };
  });
  const starG = starGeo(0.42, 0.5, 0.12);
  const stars = PIN.stars.map(([x, z]) => {
    const s = m(starG, '#6d62b8', x, 0.2, z, { rx: -Math.PI / 2, ...lit('#6d62b8', 0.4) });
    // Eigenes Material: gleiche Farben teilen sich sonst eines, und alle Sterne gingen zusammen an
    s.material = (s.material as THREE.Material).clone();
    const h = glow('#ffd166', 1.8, 0.5);
    h.position.set(x, 0.4, z);
    h.visible = false;
    T.add(s, h);
    return { s, h, on: 0, mat: s.material as THREE.MeshLambertMaterial };
  });
  const ball = m(ico(PIN.r, 2), '#ffffff', 0, 0.36, 0, lit('#ffffff', 0.5));
  const shine = glow('#ffffff', 1.5, 0.5);
  T.add(ball, shine);
  const trail = Array.from({ length: 6 }, (_, k) => {
    const o = m(ico(0.22 - k * 0.03, 1), '#c9b8ff', 0, 0.34, 0, { shadow: false, transparent: true, opacity: 0.6 - k * 0.09, ...lit('#c9b8ff', 0.6) });
    T.add(o);
    return o;
  });
  // Der Einzelne sitzt oben am Tisch
  const solo = figure(ctx.players[soloId].char, 1.15);
  solo.g.position.set(0, 0.5, -6.5);
  const sTag = nameTag(ctx, soloId, 0.5);
  sTag.position.y = 2.1;
  solo.g.add(sTag);
  T.add(solo.g);
  const fx = new Particles();
  sc.add(fx.group);

  st.fit((aspect) => {
    const d = st.fitDistance(7.1, aspect < 0.8 ? 13.8 : 14.2);
    const k = Math.hypot(2.2, 1);
    st.camera.position.set(0, (d * 2.2) / k, d / k - 0.2);
    st.camera.lookAt(0, 0, -0.35);
  });

  const hud = hudTop(st.hud, PIN.duration / 1000, amSolo ? 'Kipp den Tisch, damit die Kugel durchfällt!' : amCrew ? 'Du hast den leuchtenden Arm. Trefft alle Sterne!' : '', amSolo);
  let hold = false;
  const dirs = [false, false];
  const out = amSolo ? sender(ctx, () => tiltInput((dirs[1] ? 1 : 0) - (dirs[0] ? 1 : 0))) : amCrew ? sender(ctx, () => flipInput(hold)) : null;
  const btn = amSolo
    ? pad(ctx.root, [{ label: 'Kippen', icon: '◀', look: 'sun', keys: ['a', 'arrowleft'] }, { label: 'Kippen', icon: '▶', look: 'blue', keys: ['d', 'arrowright'] }], (i, down) => {
        dirs[i] = down;
        out?.send();
      })
    : amCrew
      ? pad(ctx.root, [{ label: 'Flipp!', keys: [' ', 'arrowup', 'enter'] }], (_, down) => {
          hold = down;
          if (down) sfx.step();
          out?.send();
        })
      : null;

  const past: [number, number][] = [];
  let lost = 0;
  let over = 0;
  let bump = 0;
  let locked = false;
  let tilt = 0;
  const mineOf: Record<string, number> = {};
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const raw = buf[buf.length - 1].s;
    const w = raw.w;
    tilt += (w[PW.dir] - tilt) * Math.min(1, dt * 8);
    T.rotation.z = -tilt * 0.12;
    // Kugel: Beim Neustart nicht vom Loch nach oben gleiten
    const gone = w[PW.wait] === 1;
    const jump = Math.hypot(w[0] - snap.w[0], w[1] - snap.w[1]) > 3;
    const bx = jump ? w[0] : snap.w[0];
    const bz = jump ? w[1] : snap.w[1];
    ball.position.set(bx, 0.36 + (gone ? Math.abs(Math.sin(t * 9)) * 0.3 : 0), bz);
    ball.rotation.x = bz * 3;
    ball.rotation.z = -bx * 3;
    shine.position.set(bx, 0.5, bz);
    if (jump || gone) past.length = 0;
    past.unshift([bx, bz]);
    if (past.length > 20) past.pop();
    trail.forEach((o, k) => {
      const q = past[(k + 1) * 2];
      o.visible = !!q;
      if (q) o.position.set(q[0], 0.34, q[1]);
    });
    arms.forEach((s, i) => {
      // Der eigene Arm schlägt sofort, ohne auf den Host zu warten
      const to = s.mine ? (hold ? PIN.up : PIN.down) : snap.w[PW.arm + i];
      const v = s.mine ? (hold ? PIN.spin : PIN.fall) * dt : 9;
      s.a += Math.max(-v, Math.min(v, to - s.a));
      s.g.rotation.y = -s.A.dir * s.a;
      s.body.position.y = s.a < 0 ? 0.18 : 0;
      if (s.mine) (s.halo.material as THREE.SpriteMaterial).opacity = 0.35 + Math.sin(t * 4) * 0.15;
      if (w[PW.hits + i] > s.hits) {
        s.hits = w[PW.hits + i];
        sfx.tap();
        if (s.mine) vibrate(20);
      }
    });
    if (w[PW.bump] !== bump) {
      bump = w[PW.bump];
      const b = bumps[(bump % 10) - 1];
      if (b) {
        b.k = 1;
        sfx.count();
      }
    }
    for (const b of bumps) {
      b.k = Math.max(0, b.k - dt * 5);
      b.g.scale.setScalar(1 + b.k * 0.22);
    }
    stars.forEach((s, i) => {
      const on = w[PW.star + i];
      if (on && !s.on) {
        s.mat.color.set('#ffd84a');
        s.mat.emissive.set('#ffd84a').multiplyScalar(0.55);
        s.h.visible = true;
        fx.burst(T.localToWorld(s.s.position.clone()), ['#ffd166', '#ffffff'], 18, 3.5, 6);
        sfx.item();
      }
      s.on = on;
      s.s.scale.setScalar(on ? 1.05 + Math.sin(t * 5 + i) * 0.06 : 1);
    });
    if (w[PW.lost] > lost) {
      lost = w[PW.lost];
      sfx.minus();
      vibrate(amCrew ? [60, 30, 60] : 25);
      fx.burst(new THREE.Vector3(0, 0.4, 6.2), ['#c9b8ff', '#ffffff'], 14, 3, 6);
      if (lost < PIN.balls) hud.say(`Kugel weg! Noch ${PIN.balls - lost}.`);
    }
    if (w[PW.over] && !over) {
      over = w[PW.over];
      fx.burst(T.localToWorld(new THREE.Vector3(0, 1, over === 2 ? -4 : -6)), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 44, 6, 6);
      if (over === 2 ? amCrew : amSolo) sfx.win();
      else sfx.plus();
      hud.say(over === 2 ? 'Alle Sterne leuchten!' : lost >= PIN.balls ? 'Die letzte Kugel ist weg!' : 'Zeit um!', 4000);
    }
    solo.body.rotation.z = -tilt * 0.35;
    crew.forEach((id) => (mineOf[id] = raw.p[id]?.[4] ?? 0));
    if (amSolo) {
      const e = raw.p[soloId];
      const lock = e?.[3] === 1;
      hud.bar(e?.[1] ?? 0);
      if (lock && !locked) hud.say('Zu lange gekippt! Der Tisch sperrt kurz.');
      locked = lock;
      btn?.off(0, lock);
      btn?.off(1, lock);
    }
    hud.goal(`Kugeln ${'●'.repeat(Math.max(0, PIN.balls - lost))}${'○'.repeat(Math.min(PIN.balls, lost))}`);
    hud.time(snap.t);
  });

  return {
    stop() {
      btn?.destroy();
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => ({ [soloId]: 100 + lost, ...mineOf }),
  };
};
