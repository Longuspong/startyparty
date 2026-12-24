import * as THREE from 'three';
import { bake, box, cyl, m } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { duelists, nameOf, SIDE } from './duel';
import { joystick } from './joystick';
import { figure } from './kit3d';
import { hudTop, nameTag, ring } from './pad';
import { rawSnap, sampleSnap } from './rt/interp';
import { fillLoops, PAINT, PD_, PTW, PW_, stamp, unpackCells } from './rt/paintSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TOP = 0.2;

/** Klecks-Duell: Darstellung der Host-Simulation (siehe rt/paintSim.ts) */
export const paint: MgStart = (ctx) => {
  const { ids, mine } = duelists(ctx);
  const st = new Stage3D(ctx.root, { shadow: 9 });
  const sc = st.scene;
  around(st, 'wiese', PW_ + 0.25, PD_ + 0.3, { reach: 4, gap: 0.4, seed: 8, turned: true });
  const fx = new Particles();
  sc.add(fx.group);
  // Blatt und Figuren drehen sich so, dass jeder unten startet
  const world = new THREE.Group();
  sc.add(world);
  world.add(bake(new THREE.Group().add(m(box(PW_ * 2 + 0.45, 0.3, PD_ * 2 + 0.45), '#b0743f', 0, 0, 0), m(box(PW_ * 2 + 0.1, 0.1, PD_ * 2 + 0.1), '#fffaf0', 0, 0.12, 0))));

  // Das Raster wird erst beim Zeichnen zu weichen Farbklecksen: vier Proben je Punkt, dann eine harte Kante
  const cells = new Uint8Array(PAINT.cols * PAINT.rows);
  const px = new Uint8Array(cells.length * 4);
  const tex = new THREE.DataTexture(px, PAINT.cols, PAINT.rows, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  mat.onBeforeCompile = (s) => {
    s.uniforms.cA = { value: new THREE.Color(SIDE[0]) };
    s.uniforms.cB = { value: new THREE.Color(SIDE[1]) };
    s.uniforms.cP = { value: new THREE.Color('#fffaf0') };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 cA; uniform vec3 cB; uniform vec3 cP;')
      .replace(
        '#include <map_fragment>',
        `vec2 q = vec2(${(0.55 / PAINT.cols).toFixed(5)}, ${(0.55 / PAINT.rows).toFixed(5)});
        vec2 k = 0.25 * (texture2D(map, vMapUv + q).rg + texture2D(map, vMapUv - q).rg + texture2D(map, vMapUv + vec2(q.x, -q.y)).rg + texture2D(map, vMapUv + vec2(-q.x, q.y)).rg);
        float any = k.r + k.g;
        float on = smoothstep(0.44, 0.52, any);
        vec3 ink = mix(cA, cB, smoothstep(-0.05, 0.05, k.g - k.r));
        // Heller Glanz am Rand der Farbe, wie frisch gemalt
        ink = mix(ink * 1.12, ink, smoothstep(0.5, 0.95, max(k.r, k.g)));
        diffuseColor.rgb = mix(cP, ink, on);`,
      );
  };
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(PW_ * 2, PD_ * 2), mat);
  sheet.rotation.x = -Math.PI / 2;
  // Zeile 0 liegt hinten: Bild auf den Kopf stellen
  const uv = sheet.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  sheet.position.y = TOP - 0.02;
  sheet.receiveShadow = true;
  world.add(sheet);
  const draw = () => {
    for (let i = 0; i < cells.length; i++) {
      px[i * 4] = cells[i] === 1 ? 255 : 0;
      px[i * 4 + 1] = cells[i] === 2 ? 255 : 0;
      px[i * 4 + 3] = 255;
    }
    tex.needsUpdate = true;
  };

  const figs = ids.map((id, i) => {
    const f = figure(ctx.players[id].char, 1);
    const tag = nameTag(ctx, id, 0.5);
    const r = ring(0.55, SIDE[i], 0.16);
    r.position.y = 0.04;
    // Farbeimer auf dem Rücken: zeigt, wer welche Farbe hat
    const pot = bake(new THREE.Group().add(m(cyl(0.24, 0.2, 0.34, 12), '#ffffff', 0, 0, 0), m(cyl(0.25, 0.25, 0.07, 12), SIDE[i], 0, 0.17, 0)));
    pot.position.set(0, 0.75, -0.52);
    f.body.add(pot);
    f.g.add(tag, r);
    world.add(f.g);
    return { ...f, id, i, tag, step: 0 };
  });

  // Quer liegt das Blatt auf der Seite: Die Kamera schaut dann von links darauf
  let turn = 0;
  st.fit((aspect) => {
    turn = aspect > 1.05 ? Math.PI / 2 : 0;
    const [w, d] = turn ? [PD_ * 2, PW_ * 2] : [PW_ * 2, PD_ * 2];
    const dist = st.fitDistance(w + 1.5, d * 0.95 + 1.3);
    st.camera.position.set(0, dist * 0.93, dist * 0.36);
    st.camera.lookAt(0, 0, 0.1);
    world.rotation.y = turn + (mine === 1 ? Math.PI : 0);
    // Schilder hinter den Köpfen (vom Bildschirm aus gesehen), sonst verdecken sie die Figuren
    const a = -world.rotation.y;
    figs.forEach((f) => f.tag.position.set(-0.95 * Math.sin(a), 1.9, -0.95 * Math.cos(a)));
  });

  const hud = hudTop(st.hud, PAINT.duration / 1000, mine >= 0 ? 'Lauf einmal ganz um eine Fläche herum: Sie füllt sich von allein!' : '');
  const joy =
    mine >= 0
      ? joystick(ctx.root, '', (i) => {
          const a = world.rotation.y;
          ctx.rt.input({ x: i.x * Math.cos(a) + i.y * Math.sin(a), y: -i.x * Math.sin(a) + i.y * Math.cos(a), b: false });
        })
      : null;

  let grid = -1;
  let fills = 0;
  const v = new THREE.Vector3();
  st.start((dt) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const cur = sampleSnap(buf, ctx.rt.delay);
    if (!cur) return;
    const raw = rawSnap(buf, cur.t)!;
    let dirty = false;
    // Das neueste ganze Blatt, das schon zu sehen sein darf
    for (let i = buf.length - 1; i >= 0; i--) {
      const s = buf[i].s;
      if (s.t > cur.t || s.w.length <= PTW.head) continue;
      if (s.t <= grid) break;
      grid = s.t;
      unpackCells(s.w, PTW.head, cells);
      dirty = true;
      break;
    }
    figs.forEach((f) => {
      const [x, z, a, go] = cur.p[f.id];
      f.g.position.set(x, TOP, z);
      f.body.rotation.y = a;
      f.step += dt * (go ? 15 : 0);
      f.body.position.y = go ? Math.abs(Math.sin(f.step)) * 0.13 : 0;
      f.body.rotation.z = go ? Math.sin(f.step) * 0.07 : 0;
      if (stamp(cells, x, z, f.i + 1)) dirty = true;
    });
    if (raw.w[PTW.fills] > fills) {
      fills = raw.w[PTW.fills];
      const who = raw.w[PTW.who];
      const n = raw.w[PTW.size];
      fillLoops(cells, who + 1);
      dirty = true;
      const big = n > 45;
      fx.burst(figs[who].g.localToWorld(v.set(0, 0.5, 0)), [SIDE[who], '#ffffff', SIDE[who]], big ? 30 : 12, big ? 5 : 3, 8);
      if (who === mine || mine < 0) (big ? sfx.item : sfx.plus)();
      else if (big) sfx.minus();
      if (who === mine) vibrate(big ? 30 : 12);
      if (mine >= 0 && big) hud.say(who === mine ? 'Fläche gefüllt!' : `${nameOf(ctx, ids[who])} füllt eine Fläche!`, 1100);
    }
    if (dirty) draw();
    if (mine >= 0) hud.goal(`Du malst ${mine ? 'blau' : 'orange'}`);
    hud.time(cur.t);
  });

  return {
    stop() {
      joy?.destroy();
      st.stop();
    },
    score: () => 0,
    live: () => {
      const s = ctx.rt.snaps().at(-1)?.s;
      return Object.fromEntries(ids.map((id, i) => [id, Math.round(s?.w[i] ?? 0)]));
    },
  };
};
