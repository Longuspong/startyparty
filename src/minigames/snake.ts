import * as THREE from 'three';
import { box, ico, INK, lit, m, starGeo } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around } from './backdrop';
import { nameOf } from './duel';
import { joystick } from './joystick';
import { figure } from './kit3d';
import { colorOf, glow, hudTop, nameTag, ring } from './pad';
import { rawSnap, sampleSnap } from './rt/interp';
import { bodyLen, HEAD, pace, SN, SNAKE, SS, steer, taper, thick, unpackXZ } from './rt/snakeSim';
import { Particles, Stage3D } from './stage3d';
import type { RtInput } from './rt/types';
import type { MgStart } from './types';

/** Abstand der Kugeln im Körper */
const BEAD = 0.27;
const MAX = 150;
/** Breite des Rands um eine Schlange */
const RIM = 0.07;
const CRUMBS = ['#ef476f', '#ffc928', '#3a86ff', '#2bb673', '#9b5de5', '#ff8c42'];

/** Nimmersatt: Darstellung der Host-Simulation (siehe rt/snakeSim.ts) */
export const snake: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const mine = ids.indexOf(ctx.me);
  const st = new Stage3D(ctx.root, { shadow: 12, top: 0 });
  const sc = st.scene;
  const { W, D } = SNAKE;
  around(st, 'back', W + 0.4, D + 0.4, { seed: 21, reach: 6, gap: 0.5, turned: true });
  const fx = new Particles();
  sc.add(fx.group);
  // Tisch und Schlangen drehen sich mit, wenn das Handy quer liegt
  const world = new THREE.Group();
  sc.add(world);

  // Tischdecke mit Karos
  const c = document.createElement('canvas');
  c.width = 13;
  c.height = 21;
  const q = c.getContext('2d')!;
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 21; j++) {
      q.fillStyle = (i + j) % 2 ? '#fff6e4' : '#fdebcb';
      q.fillRect(i, j, 1, 1);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), new THREE.MeshLambertMaterial({ map: tex }));
  cloth.rotation.x = -Math.PI / 2;
  cloth.position.y = 0.07;
  cloth.receiveShadow = true;
  world.add(cloth, m(box(W * 2 + 0.5, 0.1, D * 2 + 0.5), '#ef476f', 0, 0, 0, lit('#ef476f', 0.15)));

  // Streusel: ein Platz je Futterstück, Platz 0 ist der Stern
  const crumbs = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.14, 0.2, 3, 7), new THREE.MeshLambertMaterial({ color: '#ffffff' }), SNAKE.slots);
  crumbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crumbs.castShadow = true;
  crumbs.frustumCulled = false;
  const col = new THREE.Color();
  const food = Array.from({ length: SNAKE.slots }, (_, i) => {
    crumbs.setColorAt(i, col.set(CRUMBS[i % CRUMBS.length]));
    return { code: -1, x: 0, z: 0, s: 0, gone: 0 };
  });
  world.add(crumbs);
  const star = m(starGeo(0.5, 0.5, 0.16), '#ffc928', 0, 0.55, 0, lit('#ffc928', 0.5));
  const shine = glow('#ffd166', 2.4, 0.6);
  star.visible = shine.visible = false;
  world.add(star, shine);

  const beadGeo = new THREE.SphereGeometry(1, 12, 8);
  const worms = ids.map((id, i) => {
    const color = colorOf(ctx, id);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0 });
    const beads = new THREE.InstancedMesh(beadGeo, mat, MAX);
    beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    beads.castShadow = true;
    beads.frustumCulled = false;
    // Rand um die ganze Schlange: So weit reicht sie, genau da stößt man an. Die eigene hat einen weißen
    const edge = new THREE.MeshBasicMaterial({ color: i === mine ? '#ffffff' : INK, side: THREE.BackSide });
    const rim = new THREE.InstancedMesh(beadGeo, edge, MAX);
    rim.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    rim.frustumCulled = false;
    const dark = new THREE.Color(color);
    const pale = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.55);
    for (let k = 0; k < MAX; k++) beads.setColorAt(k, k % 4 === 3 ? pale : dark);
    const head = new THREE.Group();
    const skull = m(beadGeo, color, 0, 0, 0, lit(color, 0.1));
    skull.scale.set(1, 0.85, 1.12);
    const skin = new THREE.Mesh(beadGeo, edge);
    skin.scale.copy(skull.scale).multiplyScalar(1.13);
    head.add(skull, skin);
    for (const s of [-1, 1]) head.add(m(ico(0.34, 2), '#ffffff', s * 0.52, 0.5, 0.52, { shadow: false }), m(ico(0.19, 2), '#1d1b26', s * 0.58, 0.68, 0.72, { shadow: false }));
    // Die eigene Figur reitet vorn mit
    const f = figure(ctx.players[id].char, 0.62);
    const tag = nameTag(ctx, id, 0.62);
    world.add(beads, rim, head, f.g, tag);
    return { id, i, color, mat, flash: 0, beads, rim, head, f, tag, path: [] as [number, number][], len: SNAKE.start as number, st: -1, pop: 0, hx: 0, hz: 0 };
  });

  // Hier hat es gekracht
  const crash = new THREE.Group();
  const boom = ring(0.8, '#ef476f', 0.16);
  const zack = textSprite('Zack!', { bg: '#ffd166', color: '#1d1b26', size: 48, scale: 0.95 });
  zack.position.y = 1.7;
  crash.add(boom, zack);
  crash.visible = false;
  world.add(crash);
  let crashT = 0;

  let turn = 0;
  st.fit((aspect) => {
    turn = aspect > 1.05 ? Math.PI / 2 : 0;
    const [w, d] = turn ? [D * 2, W * 2] : [W * 2, D * 2];
    const dist = st.fitDistance(w + 1.4, d * 0.97 + 2.4);
    // Hochkant rückt der Tisch nach oben: unten ist Platz für den Daumen
    const z = turn ? 0.3 : 1.7;
    st.camera.position.set(0, dist * 0.95, z + dist * 0.31);
    st.camera.lookAt(0, 0, z);
    world.rotation.y = turn;
  });

  const hud = hudTop(st.hud, SNAKE.duration / 1000, mine >= 0 ? 'Friss Streusel! Fahr mit dem Kopf gegen keine andere Schlange.' : '');
  const flip = (i: Readonly<RtInput>): RtInput => (turn ? { x: i.y, y: -i.x, b: i.b } : { ...i });
  const joy = mine >= 0 ? joystick(ctx.root, 'Flitzen', (i) => ctx.rt.input(flip(i)), { follow: true }) : null;

  /**
   * Die eigene Schlange folgt dem Daumen sofort: Sie wird hier genauso gelenkt wie beim Host und nur sanft
   * an dessen Stand herangezogen. Sonst sähe man jede Lenkbewegung erst nach dem Weg hin und zurück.
   */
  const own = { x: 0, z: 0, h: 0, want: 0, on: false };
  const glide = (p: { x: number; z: number; h: number }, v: number, dt: number) => {
    p.h = steer(p.h, own.want, dt);
    p.x = Math.max(SNAKE.r - W, Math.min(W - SNAKE.r, p.x + Math.sin(p.h) * v * dt));
    p.z = Math.max(SNAKE.r - D, Math.min(D - SNAKE.r, p.z + Math.cos(p.h) * v * dt));
  };
  const drive = (dt: number) => {
    const last = ctx.rt.snaps().at(-1);
    if (!last || !joy) return;
    const [x, z, h, state, len] = last.s.p[ctx.me];
    const run = last.s.t > 0 && last.s.t < SNAKE.duration;
    if (!own.on || state === SS.out || !run) {
      Object.assign(own, { x, z, h, want: h, on: run && state !== SS.out });
      return;
    }
    const i = flip(joy.now);
    if (Math.hypot(i.x, i.y) > SNAKE.dead) own.want = Math.atan2(i.x, -i.y);
    const v = pace(len, i.b && len > SNAKE.start && state !== SS.safe);
    glide(own, v, dt);
    // Wo der Host uns jetzt ungefähr hat
    const host = { x, z, h };
    const age = Math.min(0.25, (performance.now() - last.at) / 1000);
    for (let k = 0; k < 4; k++) glide(host, v, age / 4);
    const off = Math.hypot(host.x - own.x, host.z - own.z);
    if (off > 2.5) Object.assign(own, host);
    else {
      const k = Math.min(1, dt * 3);
      own.x += (host.x - own.x) * k;
      own.z += (host.z - own.z) * k;
      own.h += Math.atan2(Math.sin(host.h - own.h), Math.cos(host.h - own.h)) * Math.min(1, dt * 1.5);
    }
  };

  const d3 = new THREE.Object3D();
  const v = new THREE.Vector3();
  let foodAt = -1;
  let bursts = 0;
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const cur = sampleSnap(buf, ctx.rt.delay);
    if (!cur) return;
    const raw = rawSnap(buf, cur.t)!;
    drive(dt);
    const now = performance.now();
    // Futter und ganze Körper kommen nur ab und zu mit
    for (let i = buf.length - 1; i >= 0; i--) {
      const s = buf[i].s;
      if (s.t > cur.t || !s.w[SN.kind]) continue;
      if (s.t <= foodAt) break;
      const first = foodAt < 0;
      foodAt = s.t;
      food.forEach((f, k) => {
        const code = s.w[SN.head + k];
        if (code === f.code) return;
        if (f.code >= 0 && !first && !k) fx.burst(world.localToWorld(v.set(f.x, 0.6, f.z)), ['#ffd166', '#ffffff', '#ef476f'], 20, 4, 7);
        f.code = code;
        f.gone = 0;
        f.s = first ? 1 : 0;
        if (code >= 0) [f.x, f.z] = unpackXZ(code);
      });
      if (s.w[SN.kind] === 2) {
        // Wer erst jetzt dazukommt, kennt den bisherigen Weg nicht: vom Host übernehmen
        let at = SN.head + SNAKE.slots;
        for (const w of worms) {
          const n = s.w[at++] ?? 0;
          if (n * SNAKE.gap * 2 > w.path.length * SNAKE.gap + 1.2) w.path = s.w.slice(at, at + n).flatMap((k) => [unpackXZ(k), unpackXZ(k)]);
          at += n;
        }
      }
      break;
    }
    crumbs.count = SNAKE.slots;
    food.forEach((f, k) => {
      // Was man selbst erwischt, ist gleich weg
      if (own.on && f.code >= 0 && f.gone < now && Math.hypot(f.x - own.x, f.z - own.z) < SNAKE.eat) f.gone = now + 500;
      f.s = Math.max(0.0001, Math.min(1, f.s + dt * (f.gone > now ? -14 : 5)));
      if (!k) return;
      d3.position.set(f.x, 0.2, f.z);
      d3.rotation.set(Math.PI / 2, 0, k * 1.7);
      d3.scale.setScalar(f.code >= 0 ? f.s : 0.0001);
      d3.updateMatrix();
      crumbs.setMatrixAt(k, d3.matrix);
    });
    crumbs.instanceMatrix.needsUpdate = true;
    star.visible = shine.visible = food[0].code >= 0;
    if (star.visible) {
      star.position.set(food[0].x, 0.55 + Math.sin(t * 4) * 0.1, food[0].z);
      star.rotation.set(-1.1, 0, Math.sin(t * 2) * 0.3);
      star.scale.setScalar(food[0].s * 1.1);
      shine.position.set(food[0].x, 0.5, food[0].z);
    }

    let top = 0;
    for (const id of ids) top = Math.max(top, raw.p[id][4]);
    worms.forEach((w) => {
      const self = w.i === mine && own.on;
      const [x, z, h] = self ? [own.x, own.z, own.h] : cur.p[w.id];
      // Geplatzt oder nicht: beim eigenen zählt der neueste Stand
      const [, , , state, len] = (w.i === mine ? buf[buf.length - 1].s : raw).p[w.id];
      const alive = state !== SS.out;
      if (state !== w.st) {
        if (state === SS.out && w.st >= 0) {
          // Geplatzt: Konfetti am ganzen Körper entlang
          for (let k = 0; k < w.path.length; k += 9) fx.burst(world.localToWorld(v.set(w.path[k][0], 0.4, w.path[k][1])), [w.color, '#ffffff', '#ffd166'], 4, 2.6, 7);
          if (w.i === mine) {
            sfx.bad();
            vibrate([70, 40, 110]);
          } else sfx.thud();
        }
        if (w.st === SS.out && alive) w.path = [];
        w.st = state;
      }
      if (alive && !w.path.length) w.path = Array.from({ length: Math.ceil(bodyLen(len) / SNAKE.gap) }, (_, k) => [x - Math.sin(h) * k * SNAKE.gap, z - Math.cos(h) * k * SNAKE.gap]);
      if (alive && Math.hypot(x - w.path[0][0], z - w.path[0][1]) >= SNAKE.gap) {
        w.path.unshift([x, z]);
        const keep = Math.ceil(bodyLen(Math.max(len, w.len)) / SNAKE.gap) + 8;
        if (w.path.length > keep) w.path.length = keep;
      }
      if (len > w.len + 0.4 && w.i === mine) {
        (len > w.len + 3 ? sfx.item : sfx.tap)();
        w.pop = 1;
      }
      w.len = len;
      w.pop = Math.max(0, w.pop - dt * 5);
      const R = thick(len);
      const seen = state !== SS.safe || Math.sin(t * 22) > -0.35;
      w.beads.visible = w.rim.visible = w.head.visible = alive && seen;
      w.flash = Math.max(0, w.flash - dt * 1.6);
      w.mat.emissiveIntensity = w.flash * (0.45 + 0.35 * Math.sin(t * 26));
      w.f.g.visible = alive && seen;
      w.tag.visible = alive;
      // Kugeln am Weg entlang, hinten dünner
      const total = bodyLen(len);
      let n = 0;
      let acc = 0;
      let want = BEAD;
      let [px, pz] = [x, z];
      for (let k = 0; k < w.path.length && n < MAX && want < total; k++) {
        const [qx, qz] = w.path[k];
        const seg = Math.hypot(qx - px, qz - pz);
        while (acc + seg >= want && n < MAX && want < total) {
          const u = seg ? (want - acc) / seg : 0;
          const tail = taper(total - want);
          const bulge = w.pop ? Math.max(0, 1 - Math.abs(want - (1 - w.pop) * 5) * 1.2) * 0.22 : 0;
          d3.position.set(px + (qx - px) * u, 0.08 + R * tail * 0.8, pz + (qz - pz) * u);
          d3.rotation.set(0, 0, 0);
          d3.scale.setScalar(R * (tail + bulge));
          d3.updateMatrix();
          w.beads.setMatrixAt(n, d3.matrix);
          d3.scale.setScalar(R * (tail + bulge) + RIM);
          d3.updateMatrix();
          w.rim.setMatrixAt(n++, d3.matrix);
          want += BEAD;
        }
        acc += seg;
        [px, pz] = [qx, qz];
      }
      w.beads.count = w.rim.count = n;
      w.beads.instanceMatrix.needsUpdate = w.rim.instanceMatrix.needsUpdate = true;
      w.head.position.set(x, 0.1 + R, z);
      w.head.rotation.y = h;
      w.head.scale.setScalar(R * HEAD * (1 + w.pop * 0.12));
      w.f.g.position.set(x - Math.sin(h) * 0.32, 0.1 + R * 1.75, z - Math.cos(h) * 0.32);
      w.f.g.rotation.y = h;
      w.f.body.position.y = Math.abs(Math.sin(t * (state === SS.dash ? 18 : 9) + w.i)) * 0.08;
      // Schild auf dem Bildschirm immer über dem Kopf
      const a = -turn;
      w.tag.position.set(x - 1.25 * Math.sin(a), 1.5, z - 1.25 * Math.cos(a));
      if (state === SS.dash && Math.random() < dt * 14) fx.burst(world.localToWorld(v.set(px, 0.3, pz)), [w.color, '#ffffff'], 1, 1.2, 5, 0.8);
    });
    if (raw.w[SN.bursts] > bursts) {
      bursts = raw.w[SN.bursts];
      const [who, by] = [raw.w[SN.who], raw.w[SN.by]];
      // Zeigen, wo es war und an wem
      const [bx, bz] = unpackXZ(raw.w[SN.at]);
      crash.position.set(bx, 0.15, bz);
      crash.rotation.y = -turn;
      crashT = 1.1;
      if (by >= 0) worms[by].flash = 1;
      if (mine >= 0 && who === mine) hud.say(by >= 0 ? `Dein Kopf ist gegen ${nameOf(ctx, ids[by])} gestoßen!` : 'Geplatzt!', 1700);
      else if (mine >= 0 && by === mine) {
        sfx.good();
        hud.say(`${nameOf(ctx, ids[who])} ist an dir geplatzt!`, 1500);
      }
    }
    crashT -= dt;
    crash.visible = crashT > 0;
    if (crash.visible) {
      boom.scale.setScalar(0.6 + (1.1 - crashT) * 1.3);
      zack.position.y = 1.7 + (1.1 - crashT) * 0.7;
    }
    if (mine >= 0) {
      const w = worms[mine];
      joy?.charge(w.len > SNAKE.start + 0.5 ? 1 : 0);
      hud.goal(`Länge ${Math.round(w.len)}${w.len >= top && ids.length > 1 ? ' · vorn!' : ''}`);
    }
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
      return Object.fromEntries(ids.map((id) => [id, Math.round(s?.p[id]?.[4] ?? SNAKE.start)]));
    },
  };
};
