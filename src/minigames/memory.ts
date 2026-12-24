import * as THREE from 'three';
import { artUrl } from '../art/img';
import { bake, box, cyl, lit, m, starGeo, SUN, VIOLET } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { duelists, nameOf, picker, SIDE } from './duel';
import { hudTop, sender } from './pad';
import { cardOf, MEM, memInput, MP, MW } from './rt/memorySim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Neun gut unterscheidbare Bilder: die sechs Figuren und drei Dinge aus dem Spiel */
const FACES: [string, string][] = [
  ['fig_fox', '#ffe0c2'],
  ['fig_frog', '#d8f5c8'],
  ['fig_bear', '#f3dcc0'],
  ['fig_bunny', '#ffdbe8'],
  ['fig_chick', '#fff3b8'],
  ['fig_penguin', '#cfe6ff'],
  ['konfetti', '#e6d8ff'],
  ['cup', '#ffe9a8'],
  ['item_gift', '#c9f3ee'],
];
const W = 1.5;
const D = 1.46;
const GAP = 0.17;

/** Bildseite einer Karte: Farbe und Motiv */
function faceTexture([name, bg]: [string, string]) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const q = c.getContext('2d')!;
  q.fillStyle = bg;
  q.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const img = new Image();
  img.onload = () => {
    const k = Math.min(226 / img.width, 226 / img.height);
    q.drawImage(img, 128 - (img.width * k) / 2, 128 - (img.height * k) / 2, img.width * k, img.height * k);
    t.needsUpdate = true;
  };
  img.src = artUrl(name);
  return t;
}

/** Memory: Darstellung der Host-Simulation (siehe rt/memorySim.ts) */
export const memory: MgStart = (ctx) => {
  const { ids, mine } = duelists(ctx);
  const st = new Stage3D(ctx.root, { shadow: 8 });
  const sc = st.scene;
  around(st, 'back', 3.1, 5.6, { seed: 11, reach: 5, gap: 0.5, turned: true });
  const fx = new Particles();
  sc.add(fx.group);

  // Tischdecke: leuchtet in der Farbe dessen, der dran ist
  const rim = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const cloth = new THREE.Group();
  const edge = new THREE.Mesh(box(1, 0.08, 1), rim);
  const inner = m(box(1, 0.1, 1), '#fff6e2', 0, 0.02, 0, lit('#fff6e2', 0.15));
  edge.receiveShadow = inner.receiveShadow = true;
  cloth.add(edge, inner);
  sc.add(cloth);

  const back = bake(
    new THREE.Group().add(
      m(box(W, 0.07, D), VIOLET, 0, 0.035, 0, lit(VIOLET, 0.15)),
      m(box(W - 0.22, 0.02, D - 0.22), '#b583ee', 0, 0.075, 0, { shadow: false, ...lit('#b583ee', 0.15) }),
      m(starGeo(0.36, 0.5, 0.03), SUN, 0, 0.085, 0, { rx: -Math.PI / 2, shadow: false, ...lit(SUN, 0.35) }),
      m(box(W, 0.05, D), '#ffffff', 0, -0.025, 0),
    ),
  );
  const mats = FACES.map((f) => new THREE.MeshLambertMaterial({ map: faceTexture(f), emissive: '#ffffff', emissiveIntensity: 0 }));
  const plane = new THREE.PlaneGeometry(W - 0.14, D - 0.14).rotateX(Math.PI / 2).rotateY(Math.PI);
  const N = MEM.pairs * 2;
  const cards = Array.from({ length: N }, () => {
    const g = new THREE.Group();
    const flip = new THREE.Group();
    // Die Bildseite zeigt nach unten, bis die Karte umgedreht ist
    const pic = new THREE.Mesh(plane, mats[0]);
    pic.position.y = -0.055;
    pic.receiveShadow = true;
    const plate = [0, 1].map((k) => {
      const p = m(box(W * 0.98, 0.05, D * 0.98), SIDE[k], 0, 0.03, 0, lit(SIDE[k], 0.25));
      p.visible = false;
      g.add(p);
      return p;
    });
    flip.add(back.clone(), pic);
    g.add(flip);
    sc.add(g);
    return { g, flip, pic, plate, open: 0, face: -1, owner: -1, small: 0, hot: 0, x: 0, z: 0 };
  });
  const mark = m(cyl(0.98, 0.98, 0.02, 4), '#ffffff', 0, 0.02, 0, { ry: Math.PI / 4, shadow: false, ...lit('#ffffff', 0.6) });
  mark.scale.set((W + 0.18) / 1.386, 1, (D + 0.18) / 1.386);
  mark.rotation.set(0, 0, 0);
  mark.geometry.rotateY(Math.PI / 4);
  mark.visible = false;
  sc.add(mark);

  st.fit((aspect) => {
    const wide = aspect > 1.05;
    const [c, r] = wide ? [MEM.rows, MEM.cols] : [MEM.cols, MEM.rows];
    cards.forEach((k, i) => {
      k.x = ((i % c) - (c - 1) / 2) * (W + GAP);
      k.z = (Math.floor(i / c) - (r - 1) / 2) * (D + GAP);
      k.g.position.set(k.x, 0.12, k.z);
    });
    const [w, d] = [c * (W + GAP) + 0.25, r * (D + GAP) + 0.25];
    edge.scale.set(w + 0.32, 1, d + 0.32);
    inner.scale.set(w, 1, d);
    const dist = st.fitDistance(w + 0.95, d * 0.97 + 0.9);
    st.camera.position.set(0, dist * 0.965, dist * 0.26);
    st.camera.lookAt(0, 0, 0.12);
  });

  const hud = hudTop(st.hud, 0, mine >= 0 ? `Merk dir, was wo liegt. ${MEM.pairs} Paare!` : '');

  // ---------- Steuerung ----------
  let seq = 0;
  let want: { c: number; seq: number } | null = null;
  let myTurn = false;
  let hover = -1;
  const out = mine >= 0 ? sender(ctx, () => (want ? memInput(want.c, want.seq) : null)) : null;
  const tap =
    mine >= 0
      ? picker(ctx, st, {
          points: () => cards.map((k, i) => (k.open < 0.5 && k.owner < 0 && want?.c !== i ? [k.x, 0.15, k.z] : null)),
          reach: 0.17,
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
  let phase = -1;
  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const { w, t: clock } = buf[buf.length - 1].s;
    seq = w[MW.seq];
    const picking = w[MW.phase] === MP.first || w[MW.phase] === MP.second;
    myTurn = mine >= 0 && w[MW.turn] === mine && picking && clock >= 0;
    cards.forEach((k, i) => {
      const { face, owner } = cardOf(w[MW.head + i]);
      if (face >= 0 && k.face !== face) {
        k.face = face;
        k.pic.material = mats[face];
      }
      const up = face >= 0;
      if (up && k.open < 0.02) sfx.step();
      k.open = Math.max(0, Math.min(1, k.open + (up ? dt : -dt) * 4.5));
      const e = k.open * k.open * (3 - 2 * k.open);
      if (owner >= 0 && k.owner < 0) {
        k.owner = owner;
        fx.burst(v.set(k.x, 0.5, k.z), ['#ffd166', '#ffffff', SIDE[owner]], 14, 3, 7);
      }
      k.plate.forEach((p, j) => (p.visible = k.owner === j));
      // Gefundene Paare rücken klein auf ihr farbiges Feld, damit man sieht, was noch liegt
      const done = k.owner >= 0 && w[MW.a] !== i && w[MW.b] !== i;
      k.small += ((done ? 1 : 0) - k.small) * Math.min(1, dt * 7);
      k.hot += ((hover === i ? 1 : 0) - k.hot) * Math.min(1, dt * 18);
      const wrong = w[MW.phase] === MP.miss && (w[MW.a] === i || w[MW.b] === i);
      k.flip.rotation.z = Math.PI * e + (wrong && k.open >= 1 ? Math.sin(t * 38) * 0.035 : 0);
      k.flip.position.y = Math.sin(e * Math.PI) * 0.8 + 0.06 * e + k.hot * 0.2 + (w[MW.phase] === MP.match && w[MW.a] >= 0 && (w[MW.a] === i || w[MW.b] === i) ? 0.25 + Math.abs(Math.sin(t * 9)) * 0.2 : 0);
      k.flip.scale.setScalar(1 - k.small * 0.3 + k.hot * 0.05);
      k.g.position.y = 0.12;
    });
    mark.visible = hover >= 0;
    if (hover >= 0) mark.position.set(cards[hover].x, 0.12, cards[hover].z);
    if (w[MW.turn] !== turn && clock >= 0) {
      const again = turn >= 0;
      turn = w[MW.turn];
      if (turn === mine) {
        if (again) sfx.turn();
        vibrate(25);
      }
      if (turn === mine && again) hud.say('Du bist dran!', 1300);
    }
    if (w[MW.phase] !== phase) {
      phase = w[MW.phase];
      if (phase === MP.match) {
        if (turn === mine || mine < 0) sfx.plus();
        else sfx.minus();
        if (mine >= 0) hud.say(turn === mine ? 'Ein Paar! Gleich nochmal.' : `Paar für ${nameOf(ctx, ids[turn])}`, 1500);
      } else if (phase === MP.miss) sfx.bad();
    }
    rim.color.set(turn < 0 ? '#ffffff' : SIDE[turn]);
    hud.goal(turn < 0 ? '' : turn === mine ? 'Du bist dran' : `${nameOf(ctx, ids[turn])} ist dran`);
    hud.left(picking && clock >= 0 ? w[MW.left] : null);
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
