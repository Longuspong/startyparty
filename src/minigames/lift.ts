import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { BLUE, bake, box, cyl, GREEN, ico, lit, m, PINK, starGeo, SUN } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { figure } from './kit3d';
import { glow, hudTop, nameTag, pad, sender, versus } from './pad';
import { sampleSnap } from './rt/interp';
import { LIFT, liftBoard, liftInput } from './rt/liftSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** So weit steht das Brett über dem Bühnenboden */
const Y0 = 0.55;
const ENDS = [SUN, GREEN];
/** Werte je Team in w */
const N = 7;

/** Kullerlift: Darstellung der Host-Simulation (siehe rt/liftSim.ts) */
export const lift: MgStart = (ctx) => {
  const mine = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const mySide = mine < 0 ? -1 : ctx.teams[mine].indexOf(ctx.me);
  const st = new Stage3D(ctx.root, { shadow: 12, fov: 34, pad: mine >= 0 ? 1 : 0 });
  const sc = st.scene;
  side(st, 'zelt', { tall: 16, front: 3 });
  const { holes, goalX } = liftBoard(makeRng(ctx.seed));
  const fx = new Particles();
  sc.add(fx.group);

  const boards = ctx.teams.map((ids, k) => {
    const B = new THREE.Group();
    const frame = k ? BLUE : SUN;
    const fix = new THREE.Group();
    fix.add(m(box(5.9, 10.6, 0.4), '#8a5a34', 0, 5.6 + Y0, -0.62), m(box(5.4, 10.1, 0.1), '#ffe6b8', 0, 5.6 + Y0, -0.38, lit('#ffe6b8', 0.14)), m(box(6.3, 0.5, 0.7), frame, 0, 11 + Y0, -0.5, lit(frame, 0.2)));
    for (let i = 0; i < 10; i++) fix.add(m(ico(0.12), '#fff6cf', -2.7 + i * 0.6, 11 + Y0, -0.1, { shadow: false, ...lit('#ffe9a0', 0.8) }));
    for (const [x, y] of holes) fix.add(m(cyl(LIFT.hole, LIFT.hole, 0.06, 22), '#3a2320', x, y + Y0, -0.3, { rx: Math.PI / 2, shadow: false }), m(new THREE.TorusGeometry(LIFT.hole, 0.05, 6, 22), '#c99a5a', x, y + Y0, -0.28, { shadow: false }));
    const gy = LIFT.goalY + Y0;
    fix.add(m(cyl(0.45, 0.45, 0.06, 24), GREEN, goalX, gy, -0.3, { rx: Math.PI / 2, shadow: false, ...lit(GREEN, 0.5) }), m(new THREE.TorusGeometry(0.47, 0.09, 8, 28), SUN, goalX, gy, -0.26, lit(SUN, 0.4)), m(starGeo(0.3, 0.5, 0.1), '#ffc928', goalX, gy - 0.02, -0.26, lit('#ffc928', 0.5)));
    for (const s of [-1, 1]) fix.add(m(cyl(0.035, 0.035, 10.4, 6), '#fff3dc', s * 2.62, 5.7 + Y0, -0.12, { shadow: false }));
    B.add(bake(fix));
    const halo = glow('#ffd166', 1.7, 0.3);
    halo.position.set(goalX, gy, 0);
    const bar = m(cyl(0.11, 0.11, LIFT.w * 2 + 0.7, 10), PINK, 0, 0, 0, lit(PINK, 0.25));
    const rod = new THREE.Group();
    bar.rotation.z = Math.PI / 2;
    rod.add(bar);
    const knobs = [-1, 1].map((s, i) => {
      const o = m(ico(0.27, 2), ENDS[i], s * 2.62, 0, 0.05, lit(ENDS[i], 0.35));
      const h = glow(ENDS[i], 1.5, 0);
      h.position.copy(o.position);
      B.add(o, h);
      return { o, h };
    });
    const ball = m(ico(LIFT.ball, 2), '#e8eefc', 0, 0, 0.05, lit('#ffffff', 0.25));
    ball.add(m(ico(0.08), '#ffffff', -0.09, 0.11, 0.2, { shadow: false, ...lit('#ffffff', 1) }));
    B.add(halo, rod, ball);
    const figs = ids.map((id, i) => {
      const f = figure(ctx.players[id].char, 1.15);
      f.g.position.set((i ? 1 : -1) * 3.15, 0, 0.9);
      f.g.rotation.y = i ? -0.45 : 0.45;
      const tag = nameTag(ctx, id, 0.5);
      tag.position.y = 2.05;
      f.g.add(tag);
      B.add(f.g);
      return f;
    });
    sc.add(B);
    return { B, rod, knobs, ball, halo, figs, state: 0, fall: 0, best: 0 };
  });
  // Hochkant sieht man nur das eigene Brett. Ein Fähnchen zeigt, wie weit die anderen sind.
  const rival = new THREE.Group();
  if (mine >= 0) {
    const rc = mine ? SUN : BLUE;
    rival.add(m(cyl(0.2, 0.2, 0.12, 3), rc, 0, 0, 0, { rx: Math.PI / 2, rz: Math.PI / 2, shadow: false, ...lit(rc, 0.4) }), m(ico(0.17, 1), '#e8eefc', 0.32, 0, 0, { shadow: false, ...lit('#ffffff', 0.3) }));
    sc.add(rival);
  }

  st.fit((aspect) => {
    const one = mine >= 0 && aspect < 0.95;
    boards.forEach((b, k) => {
      b.B.visible = !one || k === mine;
      b.B.position.x = one ? 0 : k ? 4 : -4;
    });
    rival.visible = one;
    const d = st.fitDistance(one ? 7.5 : 15.6, 12.4);
    st.camera.position.set(0, 6.7, d + 0.6);
    st.camera.lookAt(0, 5.9, 0);
  });

  const hud = hudTop(st.hud, LIFT.duration / 1000, mine >= 0 ? `Du hebst die ${mySide ? 'rechte' : 'linke'} Seite. Rollt die Kugel zum Stern!` : '');
  let hold = false;
  const out = mine >= 0 ? sender(ctx, () => liftInput(hold)) : null;
  const btn =
    mine >= 0
      ? pad(ctx.root, [{ label: mySide ? 'Rechts hoch' : 'Links hoch', icon: '▲', look: mySide ? 'green' : 'sun', keys: [' ', 'arrowup', 'w'] }], (_, down) => {
          hold = down;
          out?.send();
        })
      : null;

  let shown: number[] = [0, 0];
  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const raw = buf[buf.length - 1].s;
    boards.forEach((b, k) => {
      const o = k * N;
      const [yl, yr, x] = snap.w.slice(o, o + 3);
      const state = raw.w[o + 3];
      const a = Math.atan2(yr - yl, LIFT.w * 2);
      const mid = (yl + yr) / 2 + Y0 - LIFT.ball - 0.11;
      b.rod.position.y = mid;
      b.rod.rotation.z = a;
      b.knobs.forEach((n, i) => {
        n.o.position.y = n.h.position.y = mid + Math.tan(a) * (i ? 2.62 : -2.62);
        const id = ctx.teams[k][i];
        const on = id === ctx.me ? hold : raw.p[id]?.[3] === 1;
        (n.h.material as THREE.SpriteMaterial).opacity = on ? 0.6 : 0;
        const f = b.figs[i];
        if (f) f.body.position.y = on ? Math.abs(Math.sin(t * 9)) * 0.1 : 0;
      });
      if (state === 1) {
        // Ins Loch gekullert
        const h = holes[raw.w[o + 4]];
        b.fall += dt * 3.4;
        if (h) b.ball.position.set(h[0], h[1] + Y0, 0.05 - Math.min(1, b.fall) * 0.35);
        b.ball.scale.setScalar(Math.max(0.01, 1 - b.fall * 0.85));
        b.ball.visible = b.fall < 1.1;
        if (b.state !== 1) {
          if (k === mine) {
            sfx.minus();
            vibrate([50, 30, 50]);
            hud.say('Plumps! Wieder von unten.');
          } else if (mine < 0) sfx.bad();
          fx.burst(b.B.localToWorld(v.set(b.ball.position.x, b.ball.position.y, 0.3)), ['#c99a5a', '#ffffff'], 10, 2, 7);
        }
      } else {
        b.fall = 0;
        b.ball.visible = true;
        b.ball.scale.setScalar(1);
        const y = (yl + yr) / 2 + Math.tan(a) * x + Y0;
        b.ball.position.set(state === 2 ? goalX : x, state === 2 ? LIFT.goalY + Y0 : y, 0.05);
        b.ball.rotation.z = -x / LIFT.ball;
        if (state === 2 && b.state !== 2) {
          fx.burst(b.B.localToWorld(v.set(goalX, LIFT.goalY + Y0, 0.4)), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 44, 6, 7);
          if (k === mine) sfx.win();
          else sfx.plus();
          hud.say(k === mine ? 'Drin! Ihr seid zuerst oben.' : mine < 0 ? `${k ? 'Blau' : 'Gelb'} ist oben!` : 'Die anderen waren schneller.', 4000);
        }
      }
      b.state = state;
      (b.halo.material as THREE.SpriteMaterial).opacity = 0.2 + Math.sin(t * 4) * 0.12;
      shown[k] = state === 2 ? 100 : (raw.p[ctx.teams[k][0]]?.[4] ?? 0);
    });
    if (rival.visible) {
      const o = (1 - mine) * N;
      rival.position.set(-3.32, (snap.w[o] + snap.w[o + 1]) / 2 + Y0, 0.1);
    }
    hud.goal(versus(ctx, shown.map((s) => `${s} %`)));
    hud.time(snap.t);
  });

  return {
    stop() {
      btn?.destroy();
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => Object.fromEntries(ctx.teams.flatMap((ids, k) => ids.map((id) => [id, shown[k] >= 100 ? 1000 : shown[k]]))),
  };
};
