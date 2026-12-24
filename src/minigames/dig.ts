import * as THREE from 'three';
import { bake, box, cyl, lit, m, SUN } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { duelists, nameOf, picker, SIDE } from './duel';
import { figure } from './kit3d';
import { glow, hudTop, nameTag, ring, sender } from './pad';
import { DGW, DIG, digInput, DP, stepsTo } from './rt/digSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const SX = 1.4;
const SZ = 1.34;
const N = DIG.cols * DIG.rows;

/** Buddel-Duell: Darstellung der Host-Simulation (siehe rt/digSim.ts) */
export const dig: MgStart = (ctx) => {
  const { ids, mine } = duelists(ctx);
  const st = new Stage3D(ctx.root, { shadow: 8 });
  const sc = st.scene;
  around(st, 'hafen', 3.6, 6.4, { reach: 4, gap: 0.6, seed: 5, turned: true });
  const fx = new Particles();
  sc.add(fx.group);

  const bed = m(box(1, 0.5, 1), '#e9c98a', 0, -0.05, 0, lit('#e9c98a', 0.15));
  sc.add(bed);
  // Zahlen als fertige Schilder: Weiß auf Wunsch gut lesbar, die Farbe des Rings sagt, wer dort gegraben hat
  const far = DIG.cols + DIG.rows - 2;
  const numbers = Array.from({ length: far + 1 }, (_, n) => textSprite(String(n), { bg: '#fffaf0', size: 72, scale: 0.86 }));
  const cells = Array.from({ length: N }, (_, c) => {
    const g = new THREE.Group();
    const col = (c % DIG.cols) + Math.floor(c / DIG.cols);
    const top = m(box(SX - 0.09, 0.22, SZ - 0.09), col % 2 ? '#f9e2ae' : '#f1d190', 0, 0.2, 0, lit('#f7dfa8', 0.12));
    const hole = bake(new THREE.Group().add(m(cyl(0.5, 0.42, 0.05, 20), '#9c6f3c', 0, 0.325, 0, { shadow: false }), m(new THREE.TorusGeometry(0.52, 0.1, 6, 20), '#e2b872', 0, 0.33, 0, { rx: Math.PI / 2 })));
    const rims = SIDE.map((s) => {
      const r = ring(0.55, s, 0.13);
      r.position.y = 0.42;
      r.visible = false;
      g.add(r);
      return r;
    });
    hole.visible = false;
    g.add(top, hole);
    sc.add(g);
    return { g, top, hole, rims, num: null as THREE.Sprite | null, v: -1, x: 0, z: 0, k: 0 };
  });

  // Schatztruhe
  const chest = bake(
    new THREE.Group().add(
      m(box(1.0, 0.5, 0.7), '#b0662f', 0, 0.25, 0),
      m(box(1.05, 0.12, 0.75), SUN, 0, 0.5, 0, lit(SUN, 0.4)),
      m(box(1.0, 0.34, 0.12), '#b0662f', 0, 0.78, -0.38, { rx: -0.4 }),
      ...[0, 1, 2, 3, 4].map((i) => m(cyl(0.16, 0.16, 0.06, 12), '#ffc928', -0.32 + i * 0.16, 0.6 + (i % 2) * 0.08, (i % 3) * 0.13 - 0.1, { rx: i, ...lit('#ffc928', 0.5) })),
    ),
  );
  const shine = glow('#ffd166', 4, 0.7);
  chest.visible = shine.visible = false;
  sc.add(chest, shine);

  const figs = ids.map((id, i) => {
    const f = figure(ctx.players[id].char, 0.95);
    const tag = nameTag(ctx, id, 0.46);
    // Die Kamera schaut steil von oben: Das Schild muss dafür nach hinten
    tag.position.set(0, 1.9, -0.85);
    f.g.add(tag);
    f.g.scale.setScalar(1.05);
    sc.add(f.g);
    return { ...f, id, home: [0, 0] as [number, number], i };
  });
  // Blinkt nach dem Graben kurz auf: alle Felder, die genau so viele Schritte entfernt sind
  const hintMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
  const hintGeo = new THREE.PlaneGeometry(SX - 0.09, SZ - 0.09).rotateX(-Math.PI / 2);
  const hints = cells.map((k) => {
    const h = new THREE.Mesh(hintGeo, hintMat);
    h.position.y = 0.325;
    h.visible = false;
    k.g.add(h);
    return h;
  });
  let hintT = 0;
  const aim = ring(0.58, '#ffffff', 0.15);
  aim.position.y = 0.4;
  aim.visible = false;
  sc.add(aim);

  st.fit((aspect) => {
    const wide = aspect > 1.05;
    cells.forEach((k, c) => {
      const x = ((c % DIG.cols) - (DIG.cols - 1) / 2) * SX;
      const z = (Math.floor(c / DIG.cols) - (DIG.rows - 1) / 2) * SZ;
      // Quer liegt das Feld auf der Seite
      [k.x, k.z] = wide ? [z, x] : [x, z];
      k.g.position.set(k.x, 0, k.z);
      k.g.rotation.y = 0;
      k.top.rotation.y = hints[c].rotation.y = wide ? Math.PI / 2 : 0;
      if (k.num) k.num.position.set(k.x, 0.75, k.z);
    });
    const [w, d] = wide ? [DIG.rows * SZ, DIG.cols * SX] : [DIG.cols * SX, DIG.rows * SZ];
    bed.scale.set(w + 0.3, 1, d + 0.3);
    // Wer nicht gräbt, wartet am Rand: gegenüber oben, der andere unten (quer links und rechts)
    figs.forEach((f) => (f.home = wide ? [f.i === (mine < 0 ? 0 : mine) ? -w / 2 - 1 : w / 2 + 1, 0.4] : [0, f.i === (mine < 0 ? 0 : mine) ? d / 2 + 1.15 : -d / 2 - 0.75]));
    const dist = st.fitDistance(w + (wide ? 5 : 1.15), (d + (wide ? 1.4 : 3.6)) * 0.97);
    st.camera.position.set(0, dist * 0.94, dist * 0.34);
    st.camera.lookAt(0, 0, wide ? 0 : -0.05);
  });

  const hud = hudTop(st.hud, 0, mine >= 0 ? 'Die Zahl im Loch: So viele Schritte sind es zum Schatz.' : '');

  // ---------- Steuerung ----------
  let seq = 0;
  let want: { c: number; seq: number } | null = null;
  let myTurn = false;
  let hover = -1;
  const out = mine >= 0 ? sender(ctx, () => (want ? digInput(want.c, want.seq) : null)) : null;
  const tap =
    mine >= 0
      ? picker(ctx, st, {
          points: () => cells.map((k) => (k.v < 0 ? [k.x, 0.35, k.z] : null)),
          reach: 0.13,
          on: () => myTurn && want?.seq !== seq,
          hover: (i) => (hover = i),
          pick: (i) => {
            want = { c: i, seq };
            sfx.tap();
            vibrate(12);
            out?.send();
          },
        })
      : null;

  let turn = -1;
  let round = 0;
  let foundAt = -1;
  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const { w, t: clock } = buf[buf.length - 1].s;
    const phase = w[DGW.phase];
    seq = w[DGW.seq];
    myTurn = mine >= 0 && w[DGW.turn] === mine && phase === DP.pick && clock >= 0;
    if (w[DGW.round] !== round) {
      round = w[DGW.round];
      hud.say('Neuer Strand, neuer Schatz!', 1700);
    }
    cells.forEach((k, c) => {
      const val = w[DGW.head + c];
      if (val !== k.v) {
        k.v = val;
        k.k = 0;
        const n = val % 20;
        const who = val >= 20 ? 1 : 0;
        k.hole.visible = val >= 0;
        k.rims.forEach((r, i) => (r.visible = val >= 0 && i === who));
        if (k.num) {
          sc.remove(k.num);
          k.num = null;
        }
        if (val > 0 && n > 0) {
          k.num = numbers[n].clone();
          k.num.position.set(k.x, 0.75, k.z);
          sc.add(k.num);
          fx.burst(v.set(k.x, 0.5, k.z), ['#f3d596', '#e2b872', '#fff0c4'], 12, 2.6, 8);
          sfx.thud();
          if (who === mine) vibrate(20);
          hintT = 1.1;
          hints.forEach((h, j) => (h.visible = cells[j].v < 0 && stepsTo(j, c) === n));
          if (mine >= 0) hud.say(`${n} ${n === 1 ? 'Schritt' : 'Schritte'} bis zum Schatz`, 1500);
        }
      }
      k.k = Math.min(1, k.k + dt * 5);
      if (k.num) k.num.scale.copy(numbers[k.v % 20].scale).multiplyScalar(0.4 + 0.6 * k.k + Math.sin(k.k * Math.PI) * 0.35);
    });
    hintT = Math.max(0, hintT - dt);
    hintMat.opacity = Math.sin((1 - hintT / 1.1) * Math.PI) * 0.75;
    if (w[DGW.turn] !== turn && clock >= 0) {
      const again = turn >= 0;
      turn = w[DGW.turn];
      if (turn === mine) {
        if (again) sfx.turn();
        vibrate(25);
      }
    }
    // Schatz gefunden
    const cc = w[DGW.chest];
    if (cc >= 0 && foundAt < 0) {
      foundAt = t;
      const k = cells[cc];
      fx.burst(v.set(k.x, 0.9, k.z), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 34, 5, 8);
      const won = w[DGW.who] === mine;
      if (won || mine < 0) sfx.win();
      else sfx.minus();
      vibrate(won ? [30, 30, 80] : 40);
      hud.say(mine >= 0 ? (won ? 'Schatz gefunden!' : `${nameOf(ctx, ids[w[DGW.who]])} hat den Schatz!`) : 'Schatz gefunden!', 2300);
    } else if (cc < 0) foundAt = -1;
    chest.visible = shine.visible = cc >= 0;
    if (cc >= 0) {
      const k = cells[cc];
      const s = Math.min(1, (t - foundAt) * 3.5);
      chest.position.set(k.x, 0.32 + Math.sin(s * Math.PI) * 0.5, k.z);
      chest.scale.setScalar(1.15 * s);
      shine.position.set(k.x, 0.9, k.z);
      (shine.material as THREE.SpriteMaterial).opacity = 0.55 + Math.sin(t * 5) * 0.12;
    }
    figs.forEach((f) => {
      // Wer zuletzt gegraben hat, steht kurz neben seinem Loch, sonst wartet er am Rand
      const at = w[DGW.last] >= 0 && w[DGW.who] === f.i && phase !== DP.pick ? cells[w[DGW.last]] : null;
      const side = at && at.x > 0 ? -1 : 1;
      const [tx, tz] = at ? [at.x + side * 0.95, at.z + 0.25] : f.home;
      const dx = tx - f.g.position.x;
      const dz = tz - f.g.position.z;
      const d = Math.hypot(dx, dz);
      const go = d > 0.05;
      const s = go ? Math.min(1, (dt * 15) / d) : 1;
      f.g.position.x += dx * s;
      f.g.position.z += dz * s;
      f.g.position.y = at ? 0.3 : 0.02;
      const win = cc >= 0 && w[DGW.who] === f.i;
      f.body.position.y = go ? Math.abs(Math.sin(t * 16)) * 0.2 : win ? Math.abs(Math.sin(t * 9)) * 0.4 : 0;
      f.body.rotation.y = go ? Math.atan2(dx, dz) : at ? -side * 0.9 : 0;
    });
    const hot = hover >= 0 ? hover : want && want.seq === seq && phase === DP.pick ? want.c : -1;
    aim.visible = hot >= 0;
    if (hot >= 0) {
      aim.position.set(cells[hot].x, 0.4, cells[hot].z);
      aim.scale.setScalar(1 + Math.sin(t * 9) * 0.05);
    }
    hud.goal(turn < 0 ? '' : turn === mine ? 'Du bist dran' : `${nameOf(ctx, ids[turn])} ist dran`);
    hud.left(phase === DP.pick && clock >= 0 ? w[DGW.left] : null);
  });

  return {
    stop() {
      tap?.destroy();
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => {
      const s = ctx.rt.snaps().at(-1)?.s;
      return Object.fromEntries(ids.map((id) => [id, s?.p[id]?.[0] ?? 0]));
    },
  };
};
