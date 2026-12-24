import * as THREE from 'three';
import { BLUE, bake, box, cone, lit, m, starGeo, SUN } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { figure } from './kit3d';
import { hudTop, nameTag, pad, ring, sender, versus } from './pad';
import { rawSnap, sampleSnap } from './rt/interp';
import { flightY, hitQuality, SEE, starsIn, stompInput, SW } from './rt/seesawSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const ARM = 1.05;
/** Höhe der Platte: Mitte und Ausschlag */
const MID = 0.83;
const LIFTED = 0.36;
const WORDS: [number, string, string, string][] = [
  [1, 'Perfekt!', '#ffd166', '#1d1b26'],
  [0.6, 'Gut!', '#8fe388', '#1d1b26'],
  [0.25, 'Knapp', '#ffffff', '#1d1b26'],
  [0, 'Daneben!', '#ef476f', '#ffffff'],
];

/** Wippenflug: Darstellung der Host-Simulation (siehe rt/seesawSim.ts) */
export const seesaw: MgStart = (ctx) => {
  const mine = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const mySide = mine < 0 ? -1 : ctx.teams[mine].indexOf(ctx.me);
  const st = new Stage3D(ctx.root, { shadow: 9, fov: 34, pad: mine >= 0 ? 1 : 0 });
  const sc = st.scene;
  side(st, 'wiese', { back: 1.5 });
  const fx = new Particles();
  sc.add(fx.group);
  const starG = starGeo(0.4, 0.5, 0.12);
  const heights = Array.from({ length: starsIn(SEE.high) }, (_, i) => SEE.star0 + i * SEE.star);

  const wips = ctx.teams.map((ids, k) => {
    const c = k ? BLUE : SUN;
    const g = new THREE.Group();
    const board = new THREE.Group();
    board.add(bake(new THREE.Group().add(m(box(2.8, 0.16, 0.8), c, 0, 0, 0, lit(c, 0.25)), m(box(0.6, 0.1, 0.82), '#ffffff', -ARM, 0.1, 0), m(box(0.6, 0.1, 0.82), '#ffffff', ARM, 0.1, 0))));
    board.position.y = MID - 0.08;
    g.add(m(cone(0.5, 0.75, 4), '#8a5a34', 0, 0.37, 0, { ry: Math.PI / 4 }), board);
    const cols = [-ARM, ARM].map((x) => heights.map((h) => {
      const s = m(starG, '#ffc928', x, h + MID + LIFTED + 0.7, 0, lit('#ffc928', 0.5));
      g.add(s);
      return s;
    }));
    // Der Ring schließt sich genau zur Landung
    const aim = ring(0.55, '#ffffff', 0.09, 0.95);
    const spot = ring(0.42, c, 0.13, 0.95);
    for (const o of [aim, spot]) {
      (o.material as THREE.Material).depthTest = false;
      o.renderOrder = 4;
      o.rotation.x = -1.15;
      g.add(o);
    }
    const figs = ids.map((id, i) => {
      const f = figure(ctx.players[id].char, 0.95);
      const tag = nameTag(ctx, id, 0.44);
      tag.position.y = 1.85;
      // Saltos drehen sich um die Mitte der Figur
      const flip = new THREE.Group();
      flip.position.y = 0.65;
      f.body.position.y = -0.65;
      f.g.add(flip, tag);
      flip.add(f.body);
      f.g.position.x = i ? ARM : -ARM;
      f.g.rotation.y = i ? -0.25 : 0.25;
      g.add(f.g);
      const words = WORDS.map(([, t, bg, color]) => {
        const s = textSprite(t, { bg, color, size: 48, scale: 0.42 });
        // Versetzt, damit sich die Schilder der Nachbarn nicht verdecken
        s.position.set(i ? 0.12 : -0.12, i ? 2.45 : 2.95, 0.3);
        s.visible = false;
        f.g.add(s);
        return s;
      });
      return { ...f, flip, tag, words, wordT: 0, seen: -1 };
    });
    sc.add(g);
    return { g, board, cols, aim, spot, figs, ids, n: 0, got: 0, stars: 0, h: SEE.first, pressed: false };
  });

  let aspectNow = 1;
  let view = 7;
  const cam = () => {
    const wide = aspectNow > 1.05;
    const gap = wide ? 2.6 : 1.72;
    wips.forEach((w, k) => (w.g.position.x = k ? gap : -gap));
    const d = st.fitDistance(gap * 2 + 4.1, view + 0.5);
    st.camera.position.set(0, view * 0.5 + 0.7, d);
    st.camera.lookAt(0, view * 0.5 - 0.15, 0);
  };
  st.fit((aspect) => {
    aspectNow = aspect;
    cam();
  });

  const hud = hudTop(st.hud, SEE.duration / 1000, mine >= 0 ? 'Bei jeder Landung tippt ihr beide genau dann!' : '');
  let clock = 0;
  let land = 0;
  let t0 = 0;
  let cur = 0;
  let sent = -1;
  let off = 0;
  const show = (k: number, i: number, q: number) => {
    const f = wips[k].figs[i];
    if (!f) return;
    f.words.forEach((s, j) => (s.visible = WORDS[j][0] === q));
    f.wordT = 0.9;
  };
  const out = mine >= 0 ? sender(ctx, () => (sent >= 0 ? stompInput(off, sent) : null)) : null;
  const btn =
    mine >= 0
      ? pad(ctx.root, [{ label: 'Abstoßen!', keys: [' ', 'enter', 'arrowup'] }], (_, down) => {
          // Ein Tipp pro Landung, in der ersten Hälfte des Flugs zählt noch keiner
          if (!down || sent === cur || clock < 0 || clock - t0 < (land - t0) * SEE.open) return;
          sent = cur;
          off = (clock - land) / 1000;
          out?.send();
          const q = hitQuality(off);
          wips[mine].figs[mySide].seen = cur;
          show(mine, mySide, q);
          if (q >= 1) sfx.item();
          else if (q > 0) sfx.tap();
          else sfx.bad();
          vibrate(q >= 1 ? 30 : 12);
        })
      : null;

  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    clock = snap.t;
    const raw = rawSnap(buf, clock)!;
    let want = 7;
    wips.forEach((w, k) => {
      const [air, h, from, to, n, , q, stars, o0, o1] = raw.w.slice(k * SW, k * SW + SW);
      const s = (clock - from) / 1000;
      const T = (to - from) / 1000;
      const flying = clock < to;
      if (k === mine) {
        land = to;
        t0 = from;
        cur = n;
      }
      // Nach der Landung kippt das Brett erst langsam, dann schnell: Der andere schießt hoch
      const p = flying ? 0 : Math.min(1, (clock - to) / 1000 / SEE.press);
      const dir = (air ? 1 : -1) * (1 - 2 * p ** 2.6);
      w.board.rotation.z = Math.asin(LIFTED / ARM) * dir;
      const y = flying ? flightY(h, Math.max(0, s)) : 0;
      w.figs.forEach((f, i) => {
        const up = i === air;
        const plate = MID + LIFTED * dir * (i ? 1 : -1);
        f.g.position.y = plate + (up ? y : 0);
        const squash = up && !flying ? Math.sin(p * Math.PI) * 0.22 : !up && !flying ? -p * 0.12 : 0;
        f.g.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
        f.flip.rotation.x = up && flying && h > 4.5 ? Math.PI * 2 * Math.floor(1 + (h - 4.5) / 4.5) * Math.min(1, Math.max(0, s / T)) : 0;
        f.flip.rotation.z = !up && flying ? Math.sin(t * 5 + i) * 0.05 : 0;
        f.wordT -= dt;
        if (f.wordT <= 0) f.words.forEach((o) => (o.visible = false));
        // Tipp der anderen zeigen, sobald der Host ihn kennt
        const their = i ? o1 : o0;
        if (their < 9 && f.seen !== n && w.ids[i] !== ctx.me) {
          f.seen = n;
          show(k, i, hitQuality(their));
        }
      });
      const left = to - clock;
      const near = flying ? Math.max(0, Math.min(1, left / 900)) : 0;
      w.aim.position.set(air ? ARM : -ARM, MID + LIFTED + 0.1, 0.2);
      w.spot.position.copy(w.aim.position);
      w.aim.visible = flying && left < 900 && (mine < 0 || k === mine);
      w.spot.visible = flying && (mine < 0 || k === mine);
      w.aim.scale.setScalar(0.88 + near * 2.4);
      if (flying === w.pressed) {
        w.pressed = !flying;
        if (!flying) {
          fx.burst(w.g.localToWorld(v.set(air ? ARM : -ARM, MID, 0.4)), ['#ffffff', '#e8dcc0'], 7, 1.6, 6, 0.8);
          if (k === mine || mine < 0) sfx.step();
          if (k === mine) vibrate(15);
        }
      }
      if (n !== w.n) {
        w.n = n;
        w.got = 0;
        // Wer die Landung verschlafen hat
        w.figs.forEach((f, i) => {
          if (f.seen < n - 1) {
            f.seen = n - 1;
            show(k, i, 0);
          }
        });
        if (q >= 0.99) fx.burst(w.g.localToWorld(v.set(air ? ARM : -ARM, 1.6, 0.3)), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 22, 4.5, 7);
      }
      const all = starsIn(h);
      const passed = !flying || s > T / 2 ? all : Math.min(all, starsIn(y + 0.3));
      if (passed > w.got) {
        w.got = passed;
        fx.burst(w.g.localToWorld(v.set(air ? ARM : -ARM, heights[passed - 1] + 2, 0.2)), ['#ffd166', '#ffffff'], 8, 2.4, 6);
        if (k === mine) sfx.plus();
      }
      w.stars = stars - all + w.got;
      w.cols.forEach((c, i) =>
        c.forEach((o, j) => {
          const here = i === air && flying;
          o.visible = !here || j >= w.got;
          o.scale.setScalar(here ? 1 + Math.sin(t * 5 + j) * 0.06 : 0.8);
          o.rotation.y = Math.sin(t * 1.6 + j + i) * 0.35;
        }),
      );
      want = Math.max(want, h + 3.9);
    });
    view += (want - view) * Math.min(1, dt * 2.6);
    cam();
    hud.goal(versus(ctx, wips.map((w) => `${w.stars} ★`)));
    hud.time(snap.t);
  });

  return {
    stop() {
      btn?.destroy();
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => Object.fromEntries(ctx.teams.flatMap((ids, k) => ids.map((id) => [id, wips[k].stars]))),
  };
};
