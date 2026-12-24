import * as THREE from 'three';
import { buildTrophy } from '../three/pieces';
import { bake, box, cyl, lit, m } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { figure } from './kit3d';
import { hudTop, nameTag, pad, sender } from './pad';
import { sampleSnap } from './rt/interp';
import { OX, STATUE, oxInput, runInput } from './rt/statueSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const Z0 = 5;
const Z1 = -5.4;
/** Ampel auf den Bahnen: grün = laufen, gelb = er dreht sich, rot = stehen */
const LANE = ['#a5dd7d', '#ffd166', '#ff7a7a'];

/** Ochs am Berg: Darstellung der Host-Simulation (siehe rt/statueSim.ts) */
export const statue: MgStart = (ctx) => {
  const oxId = ctx.teams[0][0];
  const runners = ctx.teams.slice(1).flat();
  const amOx = ctx.me === oxId;
  const amRun = runners.includes(ctx.me);
  const st = new Stage3D(ctx.root, { shadow: 11, fov: amOx ? 46 : 42, pad: amOx ? 2 : amRun ? 1 : 0 });
  const sc = st.scene;
  // Der Ochs sieht die Wiese von seinem Hügel aus: Spielfeld umdrehen statt Kulisse
  side(st, 'wiese', { back: amOx ? 8 : 7 });
  const field = new THREE.Group();
  if (amOx) field.rotation.y = Math.PI;
  sc.add(field);
  const n = runners.length;
  // Wer spielt, läuft in der Mitte
  const slots = [...runners];
  if (amRun && n === 3) {
    const k = slots.indexOf(ctx.me);
    [slots[1], slots[k]] = [slots[k], slots[1]];
  }
  const laneX = (id: string) => (slots.indexOf(id) - (n - 1) / 2) * 1.6;
  const lanes = runners.map((id, i) => {
    const l = m(box(1.5, 0.04, 14), i % 2 ? '#b7e68e' : '#a5dd7d', laneX(id), 0.02, -1, { shadow: false, ...lit('#a5dd7d', 0.12) });
    l.material = (l.material as THREE.Material).clone();
    field.add(l);
    return l.material as THREE.MeshLambertMaterial;
  });
  const deco = new THREE.Group();
  for (let i = 0; i <= n; i++) deco.add(m(box(0.07, 0.05, 14), '#fffaf0', (i - n / 2) * 1.6, 0.03, -1, { shadow: false }));
  deco.add(m(box(n * 1.6 + 0.1, 0.05, 0.3), '#ffffff', 0, 0.05, Z0 + 0.5, { shadow: false }));
  deco.add(m(cyl(1.7, 2.4, 0.5, 14), '#6bbd55', 0, 0.25, -7), m(cyl(1.1, 1.6, 0.5, 14), '#7ecb62', 0, 0.72, -7));
  field.add(bake(deco));
  const cup = buildTrophy();
  cup.scale.setScalar(0.8);
  cup.position.set(1.35, 0.52, -6.1);
  field.add(cup);
  const fx = new Particles();
  sc.add(fx.group);

  const ox = figure(ctx.players[oxId].char, amOx ? 1 : 1.45);
  ox.g.position.set(0, 0.97, -7);
  ox.g.rotation.y = Math.PI;
  const oTag = nameTag(ctx, oxId, 0.55);
  // Auf dem eigenen Handy steht man hinter ihm, da braucht es kein Schild
  oTag.visible = !amOx;
  oTag.position.set(0, 4, -7);
  const song = textSprite('♪ Eins, zwei, drei …', { bg: '#ffffff', size: 48, scale: 0.45 });
  song.position.set(0, 4.75, -7);
  const eye = textSprite('Stopp!', { bg: '#ef476f', color: '#ffffff', size: 60, scale: 0.8 });
  eye.position.set(0, 4.75, -7);
  field.add(ox.g, oTag, song, eye);

  const puffs = (o: THREE.Vector3) => fx.burst(o, ['#ffffff', '#fff3dc'], 3, 1.1, 2, 1);
  const figs = new Map(
    runners.map((id) => {
      const f = figure(ctx.players[id].char, 1);
      f.g.position.set(laneX(id), 0.03, Z0);
      f.g.rotation.y = Math.PI;
      const tag = nameTag(ctx, id, 0.36);
      tag.position.y = 1.9;
      const oops = textSprite('Gewackelt!', { bg: '#ffffff', size: 48, scale: 0.5 });
      oops.position.y = 2.6;
      oops.visible = false;
      f.g.add(tag, oops);
      field.add(f.g);
      return [id, { ...f, tag, oops, falls: 0, oopsT: 0, walk: 0, puff: 0, frac: 0 }];
    }),
  );

  st.fit((aspect) => {
    const c = st.camera;
    if (amOx) {
      // Von hoch oben über die Schulter, damit er die Bahnen nicht verdeckt
      const k = Math.max(1, 0.62 / aspect);
      c.position.set(0, 9.6 * k, 5 + 8.4 * k);
      c.lookAt(0, 0, 1.7);
    } else {
      // Hochkant dicht hinter den Läufern, quer weiter weg, damit alles Platz hat
      const k = aspect < 0.8 ? Math.max(1, 0.62 / aspect) : 0.95;
      c.position.set(0, 7.6 * k, 5 + 7 * k);
      c.lookAt(0, 0.35, aspect < 0.8 ? -1.7 : -2);
    }
  });

  const hud = hudTop(st.hud, STATUE.duration / 1000, amOx ? 'Du bist der Ochs. Erwisch sie beim Wackeln!' : amRun ? 'Halten = laufen. Dreht er sich um: loslassen!' : '');

  let hold = false;
  let feint = false;
  let seq = 0;
  const out = amOx ? sender(ctx, () => (seq ? oxInput(feint, seq) : null)) : amRun ? sender(ctx, () => runInput(hold)) : null;
  const btn = amOx
    ? pad(ctx.root, [{ label: 'Antäuschen', look: 'white', keys: ['a', 'arrowleft'] }, { label: 'Umdrehen', keys: [' ', 'd', 'arrowright'] }], (i, down) => {
        if (!down) return;
        feint = i === 0;
        seq++;
        sfx.tap();
        out?.send();
      })
    : amRun
      ? pad(ctx.root, [{ label: 'Laufen', icon: '▲', keys: [' ', 'arrowup', 'w'] }], (_, down) => {
          hold = down;
          out?.send();
        })
      : null;

  let last = -1;
  let over = 0;
  let caught = 0;
  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const raw = buf[buf.length - 1].s;
    // Ochs: Umdrehen und Antäuschen fangen genau gleich an
    const [, state, k] = raw.w;
    const ease = (x: number) => x * x * (3 - 2 * x);
    const half = STATUE.feint / STATUE.turn;
    const a = state === OX.turn ? ease(k) : state === OX.look ? 1 : state === OX.back ? 1 - ease(k) : state === OX.feint ? ease(half * (k < 0.5 ? k * 2 : 2 - k * 2)) : 0;
    ox.g.rotation.y += (Math.PI * (1 - a) - ox.g.rotation.y) * Math.min(1, dt * 26);
    ox.body.position.y = state === OX.away ? Math.abs(Math.sin(t * 4)) * 0.06 : 0;
    song.visible = state === OX.away && !over && !amOx;
    eye.visible = state === OX.look && !over && !amOx;
    const light = state === OX.look ? 2 : state === OX.turn || state === OX.feint ? 1 : 0;
    if (light !== last) {
      if (last >= 0 && light === 1) sfx.count();
      if (light === 2) {
        sfx.bad();
        if (amRun) vibrate(30);
      }
      last = light;
      lanes.forEach((l) => {
        l.color.set(LANE[light]);
        l.emissive.set(LANE[light]).multiplyScalar(0.12);
      });
    }
    caught = raw.p[oxId]?.[4] ?? 0;
    for (const [id, f] of figs) {
      const e = snap.p[id];
      const r = raw.p[id];
      if (!e || !r) continue;
      f.frac = r[4];
      f.g.position.z = Z0 + (Z1 - Z0) * e[0];
      const speed = e[1];
      f.walk += dt * speed * 7;
      const down = r[3] === 2;
      f.body.rotation.x = down ? -0.25 : speed * 0.13;
      f.body.rotation.z = Math.sin(f.walk) * 0.09 * Math.min(1, speed) + (down ? Math.sin(t * 30) * 0.12 : 0);
      f.body.position.y = Math.abs(Math.sin(f.walk)) * 0.12 * Math.min(1, speed);
      f.puff -= dt * speed;
      if (f.puff < 0 && speed > 0.8) {
        f.puff = 0.35;
        puffs(f.g.localToWorld(v.set(0, 0.15, -0.4)));
      }
      if (r[2] > f.falls) {
        f.falls = r[2];
        f.oopsT = 1.3;
        fx.burst(f.g.localToWorld(v.set(0, 1, 0)), ['#ff7a7a', '#ffffff', '#ffd166'], 16, 3, 6);
        sfx.minus();
        if (id === ctx.me) {
          vibrate([60, 30, 60]);
          hud.say('Gewackelt! Zurück zum Start.');
        } else if (amOx) vibrate(25);
      }
      f.oopsT -= dt;
      f.oops.visible = f.oopsT > 0;
    }
    if (raw.w[0] && !over) {
      over = raw.w[0];
      const id = runners[raw.w[4]];
      const f = id ? figs.get(id) : undefined;
      if (f) {
        fx.burst(f.g.localToWorld(v.set(0, 1.4, 0)), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 40, 5, 6);
        hud.say(`${id === ctx.me ? 'Du hast' : `${ctx.players[id].name} hat`} den Pokal!`, 4000);
      } else {
        fx.burst(ox.g.localToWorld(v.set(0, 1.4, 0)), ['#ffd166', '#ffffff', '#2bd46f'], 40, 5, 6);
        hud.say('Zeit um! Der Ochs hat aufgepasst.', 4000);
      }
      if (over === 1 ? amOx : amRun) sfx.win();
      else sfx.plus();
    }
    cup.rotation.y = t * 0.8;
    if (amOx) {
      const free = state === OX.away && raw.w[3] <= 0;
      btn?.off(0, !free);
      btn?.off(1, !free);
    }
    hud.goal(`Erwischt: ${caught}`);
    hud.time(snap.t);
  });

  return {
    stop() {
      btn?.destroy();
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => Object.fromEntries([[oxId, 1000 + caught], ...[...figs].map(([id, f]) => [id, Math.round(f.frac * 100)])]),
  };
};
