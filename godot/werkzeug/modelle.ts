// Läuft im Browser (modelle.mjs): baut die Bretter und Figuren der Web-Version auf und gibt sie als einfache Netze zurück.
// Jedes Netz: Ort, Flächenrichtung, Farbe (wie auf dem Bildschirm) und wie stark es von selbst leuchtet.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOARD, BOARD_LIST, levelAt, setBoard, spaceLevel } from '../../src/core/board';
import { makeRng } from '../../src/core/rng';
import type { CharId, SpaceType } from '../../src/core/types';
import { finaleProps } from '../../src/three/finale';
import * as gad from '../../src/three/gadgets';
import { Konfetti, type Mood } from '../../src/three/konfetti';
import { around, side } from '../../src/minigames/backdrop';
import { CURL } from '../../src/minigames/rt/curlingSim';
import { duck, gull, hotAirBalloon, sailBoat, softCloud } from '../../src/three/kit';
import { buildMarks, ferryDocks, keepFree, keeperSpot } from '../../src/three/marks';
import * as pc from '../../src/three/pieces';
import { PLATEAU, boardLook, buildDecor, buildTerrain, distToPath, edgePoints, heightAt, landAt, pondK, sandK, wx, wz } from '../../src/three/world';

interface Net {
  pos: number[];
  nrm: number[];
  col: number[];
  idx: number[];
}
interface Part {
  name: string;
  t: number[];
  net: Net | null;
  /** Durchsichtiges bekommt ein eigenes Netz */
  glas: Net | null;
  sub: Part[];
}

/** Ab diesem Winkel bleibt eine Kante hart. Darunter wird die Fläche rund gezeichnet */
const EDGE = (44 * Math.PI) / 180;
const round = (v: number, k = 1e4) => Math.round(v * k) / k;

const name = (o: THREE.Object3D, n: string) => ((o.userData.teil = n), o);

/** Alles in einem Stück, außer den Teilen, die einen Namen bekommen haben: Die bewegt Godot selbst */
function part(o: THREE.Object3D, n = 'teil', soft = true): Part {
  o.updateMatrixWorld(true);
  const inv = o.matrixWorld.clone().invert();
  const out: Part = { name: n, t: [], net: null, glas: null, sub: [] };
  const bags: Record<'net' | 'glas', { p: number[]; n: number[]; c: number[] }> = { net: { p: [], n: [], c: [] }, glas: { p: [], n: [], c: [] } };
  const put = (k: THREE.Mesh, mx: THREE.Matrix4, tint?: THREE.Color) => {
    const mt = k.material as THREE.MeshLambertMaterial;
    if (Array.isArray(k.material) || mt.map || mt.visible === false || k instanceof THREE.Sprite) return;
    const src = k.geometry as THREE.BufferGeometry;
    let g = src.index ? src.toNonIndexed() : src.clone();
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
    if (mt.flatShading !== false || !g.attributes.normal) g = soft ? toCreasedNormals(g, EDGE) : (g.computeVertexNormals(), g);
    g.applyMatrix4(mx);
    const flip = mx.determinant() < 0;
    const [p, nn, cc] = [g.attributes.position, g.attributes.normal, mt.vertexColors ? g.attributes.color : null];
    const e = (mt.emissive as THREE.Color | undefined)?.clone().multiplyScalar(mt.emissiveIntensity ?? 1);
    const base = mt.color.clone().multiply(tint ?? new THREE.Color(1, 1, 1));
    const sum = base.r + base.g + base.b;
    // Eigenes Licht als Anteil der Farbe
    const glow = e ? Math.min(1, (e.r + e.g + e.b) / Math.max(0.05, sum)) : 0;
    const bag = bags[mt.transparent && mt.opacity < 1 ? 'glas' : 'net'];
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3)
      for (const j of flip ? [0, 2, 1] : [0, 1, 2]) {
        bag.p.push(p.getX(i + j), p.getY(i + j), p.getZ(i + j));
        bag.n.push(nn.getX(i + j), nn.getY(i + j), nn.getZ(i + j));
        c.copy(base);
        if (cc) c.multiply(new THREE.Color(cc.getX(i + j), cc.getY(i + j), cc.getZ(i + j)));
        c.convertLinearToSRGB();
        bag.c.push(c.r, c.g, c.b, bag === bags.glas ? mt.opacity : glow);
      }
  };
  const walk = (k: THREE.Object3D) => {
    if (k !== o && k.userData.teil) {
      const q = part(k, k.userData.teil as string, soft);
      const [t, r, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
      new THREE.Matrix4().multiplyMatrices(inv, k.matrixWorld).decompose(t, r, s);
      q.t = [...t.toArray(), ...r.toArray(), ...s.toArray()].map((v) => round(v as number, 1e5));
      out.sub.push(q);
      return;
    }
    if (k instanceof THREE.InstancedMesh) {
      const mx = new THREE.Matrix4();
      const c = new THREE.Color();
      for (let i = 0; i < k.count; i++) {
        k.getMatrixAt(i, mx);
        if (k.instanceColor) k.getColorAt(i, c);
        put(k, new THREE.Matrix4().multiplyMatrices(inv, k.matrixWorld).multiply(mx), k.instanceColor ? c : undefined);
      }
    } else if (k instanceof THREE.Mesh) put(k, new THREE.Matrix4().multiplyMatrices(inv, k.matrixWorld));
    k.children.forEach(walk);
  };
  walk(o);
  for (const q of ['net', 'glas'] as const) {
    const b = bags[q];
    if (!b.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p.map((v) => round(v)), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n.map((v) => round(v, 200)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.c.map((v) => round(v, 255)), 4));
    const mg = mergeVertices(g, 1e-4);
    out[q] = { pos: [...mg.attributes.position.array].map((v) => round(v)), nrm: [...mg.attributes.normal.array].map((v) => round(v, 1e3)), col: [...mg.attributes.color.array].map((v) => Math.round(v * 255)), idx: [...mg.index!.array] };
  }
  return out;
}

const group = (...o: THREE.Object3D[]) => {
  const g = new THREE.Group();
  g.add(...o);
  return g;
};

/** Einzelteile, die auf jedem Brett vorkommen können */
export function pieces(): Record<string, Part> {
  const out: Record<string, Part> = {};
  const put = (n: string, o: THREE.Object3D) => (out[n] = part(o, n));
  for (const t of ['blue', 'plus', 'minus', 'event', 'duel', 'item', 'cream', 'ferry', 'start'] as SpaceType[]) {
    let sp: THREE.Group;
    try {
      sp = pc.buildSpace(t);
    } catch {
      continue;
    }
    const ic = sp.userData.icon as THREE.Group;
    sp.remove(ic);
    put(`feld_${t}`, sp);
    put(`zeichen_${t}`, ic);
  }
  put('pokal', pc.buildTrophy());
  put('pokal_bonus', pc.buildTrophy(true));
  put('kanone', pc.buildCannon());
  const tor = pc.buildTornado();
  tor.children.forEach((c, i) => name(c, `${c.userData.leaf ? 'blatt' : 'ring'}${i}`));
  put('wirbel', tor);
  put('geschenk', pc.buildGift());
  put('regen', pc.buildRainCloud());
  const bee = pc.buildBee();
  name(bee.userData.body, 'koerper');
  (bee.userData.wings as THREE.Object3D[]).forEach((w) => name(w, (w.userData.side as number) < 0 ? 'fluegel_l' : 'fluegel_r'));
  put('hummel', bee);
  const keep = pc.buildShopkeeper();
  const wave = keep.getObjectByName('wave');
  if (wave) name(wave, 'winken');
  put('papagei', keep);
  ['#ef476f', '#3a86ff', '#9b5de5', '#ff9f1c'].forEach((c, i) => put(`faehre${i}`, pc.buildFerry(c)));
  for (const id of ['fox', 'frog', 'penguin', 'bunny', 'bear', 'chick'] as CharId[]) put(`sad_${id}`, pc.buildChar(id, 'sad'));
  // Kirsche in der Farbe des Besitzers: Die Farbe setzt Godot (Weiß wird eingefärbt)
  const ch = pc.buildCherry('#ff00ff');
  name(ch.userData.body, 'koerper');
  name(ch.userData.mouth, 'mund');
  put('kirsche', ch);
  const wh = gad.buildWhoopee();
  name(wh.userData.body, 'koerper');
  put('pups', wh);
  put('kaugummi', gad.buildGum());
  put('juck', gad.buildItch());
  put('schirm', gad.buildBrolly());
  put('magnet', gad.buildMagnet());
  put('wolke_pups', gad.buildPuff());
  put('beutel', gad.buildLoot());
  put('marke', gad.buildTrapMark());
  put('wolke', softCloud());
  put('ballon', hotAirBalloon(1));
  put('boot0', sailBoat('#ef476f'));
  put('boot1', sailBoat('#3a86ff'));
  put('boot2', sailBoat('#9b5de5'));
  put('boot3', sailBoat('#ffd166'));
  const gl = gull();
  (gl.userData.wings as THREE.Object3D[]).forEach((w) => name(w, (w.userData.side as number) < 0 ? 'fluegel_l' : 'fluegel_r'));
  put('moewe', gl);
  put('ente', duck());
  out.konfetti = konfetti();
  return out;
}

/** Mister Konfetti, in Teile zerlegt. Bewegt wird er in mister.gd */
function konfetti(): Part {
  // Die Teile sind in der Klasse privat, hier werden sie nur benannt
  const k = new Konfetti() as unknown as {
    group: THREE.Group;
    body: THREE.Group;
    faces: Record<Mood, { g: THREE.Group; open: THREE.Group; shut: THREE.Group; pupils: THREE.Group; mouth: THREE.Group }>;
    hat: THREE.Object3D;
    hands: Record<'l' | 'r', { g: THREE.Group; grips: Record<string, THREE.Object3D> }>;
    micro: THREE.Group;
    bits: { o: THREE.Mesh }[];
  };
  name(k.body, 'koerper');
  name(k.hat, 'hut');
  name(k.micro, 'micro');
  for (const [mood, f] of Object.entries(k.faces)) {
    f.g.visible = true;
    name(f.g, `gesicht_${mood}`);
    name(f.open, 'offen');
    name(f.shut, 'zu');
    name(f.pupils, 'pupillen');
    name(f.mouth, 'mund');
  }
  for (const s of ['l', 'r'] as const) {
    const h = k.hands[s].g;
    h.position.set(0, 0, 0);
    h.rotation.set(0, 0, 0);
    name(h, `hand_${s}`);
    for (const [grip, o] of Object.entries(k.hands[s].grips)) name(o, grip);
  }
  k.micro.position.set(0, 0, 0);
  k.bits.forEach((b, i) => (i < 6 ? (b.o.position.set(0, 0, 0), name(b.o, `schnipsel${i}`)) : b.o.removeFromParent()));
  return part(k.group, 'konfetti');
}

const hex = (c: string) => new THREE.Color(c).convertLinearToSRGB();
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ein Brett: Boden, Deko, Wege, bewegliche Wahrzeichen, dazu die Bodenkarte (Farbe und Abstand zum Ufer) */
export function board(id: string, size: number) {
  setBoard(id);
  const lk = boardLook();
  const ext = BOARD.extent ?? 10;
  const marks = buildMarks();
  const decor = buildDecor(keepFree(marks));
  const wide = ext * 2.4;

  // Höhen als Raster: überall genau so hoch wie in der Web-Version, damit nichts schwebt
  const step = wide / Math.round(wide / 0.3);
  const n = Math.round(wide / step) + 1;
  const heights = Array.from({ length: n * n }, (_, i) => round(heightAt((i % n) * step - wide / 2, Math.floor(i / n) * step - wide / 2)));

  // Bodenkarte: Farben je Dreieck der Web-Version, hier weich nachgezogen
  const terrain = buildTerrain();
  const px = new Uint8ClampedArray(size * size * 4);
  {
    const g = terrain.geometry;
    const [p, c] = [g.attributes.position, g.attributes.color];
    const at = (v: number) => ((v + wide / 2) / wide) * size;
    for (let i = 0; i < p.count; i += 3) {
      const [ax, ay, bx, by, cx, cy] = [at(p.getX(i)), at(p.getZ(i)), at(p.getX(i + 1)), at(p.getZ(i + 1)), at(p.getX(i + 2)), at(p.getZ(i + 2))];
      const col = new THREE.Color(c.getX(i), c.getY(i), c.getZ(i)).convertLinearToSRGB();
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (!area) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy))); y++)
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
          const [qx, qy] = [x + 0.5, y + 0.5];
          const u = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area;
          const v = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area;
          if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
          px.set([col.r * 255, col.g * 255, col.b * 255], (y * size + x) * 4);
        }
    }
    // Weichzeichnen: aus Zacken werden ruhige Flecken
    const r = Math.round((0.34 / wide) * size);
    for (let pass = 0; pass < 2; pass++)
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const src = px.slice();
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            const s = [0, 0, 0];
            let k = 0;
            for (let q = -r; q <= r; q++) {
              const [xx, yy] = [x + dx * q, y + dy * q];
              if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
              const j = (yy * size + xx) * 4;
              for (let z = 0; z < 3; z++) s[z] += src[j + z];
              k++;
            }
            const j = (y * size + x) * 4;
            for (let z = 0; z < 3; z++) px[j + z] = s[z] / k;
          }
      }
    const trail = hex(BOARD.paving === 'slabs' ? '#e8d3a0' : BOARD.paving === 'pastel' ? '#fbeef3' : '#f1ddb0');
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const [X, Z] = [((x + 0.5) / size) * wide - wide / 2, ((y + 0.5) / size) * wide - wide / 2];
        const { d } = landAt(X, Z);
        const j = (y * size + x) * 4;
        // Ausgetretener Weg unter Steinen und Feldern
        const wob = Math.sin(X * 3.1 + Z * 1.7) * 0.05 + Math.sin(Z * 4.3 - X * 1.1) * 0.04;
        const k = 0.62 * (1 - smooth(0.42, 0.62, distToPath(X, Z) + wob)) * (d < 0.95 && pondK(X, Z) > 1.2 ? 1 : 0);
        [trail.r, trail.g, trail.b].forEach((v, z) => (px[j + z] += (v * 255 - px[j + z]) * k));
        // Abstand zum Ufer: 0 = tief im Land, 255 = weit draußen
        px[j + 3] = 1 + 254 * Math.max(0, Math.min(1, (d - 0.8) / 0.8));
      }
  }

  // Deko: alles, was stillsteht, in einem Stück
  const still = group(...decor.children.slice());
  const extra: Record<string, Part> = {};
  const moving: { name: string; at: number[]; rot: number; scale: number }[] = [];
  for (const { m, o } of marks) {
    if (m.kind === 'waterfall') {
      name(o.userData.fall, 'fall');
      (o.userData.foam as THREE.Object3D[]).forEach((f, i) => name(f, `gischt${i}`));
      extra.wasserfall = part(o, 'wasserfall');
      moving.push({ name: 'wasserfall', at: o.position.toArray(), rot: o.rotation.y, scale: o.scale.x });
      continue;
    }
    if (m.kind === 'pier') {
      const b = o.userData.boat as THREE.Object3D;
      name(b, 'boot');
      extra.steg = part(o, 'steg');
      moving.push({ name: 'steg', at: o.position.toArray(), rot: o.rotation.y, scale: o.scale.x });
      continue;
    }
    still.add(o);
  }
  const road = new THREE.Group();
  const cake = BOARD.cake;
  if (cake) {
    const ang = (x: number, z: number) => Math.atan2(x - cake.x, z - cake.z);
    const skip = [...cake.ramps.map(([, , bx, bz]) => ang(bx, bz)), ang(cake.bridge[1][0], cake.bridge[1][1])];
    const c = pc.buildCakeModel(cake.tiers, skip, cake.helix);
    ((c.userData.flames as THREE.Object3D[]) ?? []).forEach((f, i) => name(f, `flamme${i}`));
    extra.torte = part(c, 'torte');
    moving.push({ name: 'torte', at: [cake.x, PLATEAU - 0.05, cake.z], rot: 0, scale: 1 });
    for (const [ax, az, bx, bz, h0, h1] of cake.ramps) {
      const st = pc.buildStairs(ax, az, bx, bz, h1, 0.55, h0);
      st.position.y = PLATEAU - 0.05;
      road.add(st);
    }
    const br = pc.buildCakeBridge(cake.bridge, (x, z) => levelAt(BOARD, x, z));
    br.position.y = PLATEAU - 0.05;
    road.add(br);
  }
  const ferries = ferryDocks().map(({ id: at, start, inward, len }) => {
    const j = pc.buildJetty(len);
    j.position.set(start.x, PLATEAU - 0.02, start.z);
    j.rotation.y = Math.atan2(inward.x, inward.z);
    road.add(j);
    const side = new THREE.Vector3(inward.z, 0, -inward.x);
    const end = start.clone().addScaledVector(inward, len - 0.5);
    return { id: at, home: end.clone().addScaledVector(side, 0.95).setY(0.05).toArray(), dock: end.clone().addScaledVector(side, -0.95).setY(0.05).toArray(), rot: j.rotation.y };
  });

  // Wegsteine und Brücken, genau wie in boardView3d.ts
  const spacePos = (k: number) => new THREE.Vector3(wx(BOARD.spaces[k].x), PLATEAU + 0.3 + spaceLevel(BOARD, k), wz(BOARD.spaces[k].y));
  const wet = (v: THREE.Vector3) => landAt(v.x, v.z).d > 0.9 || pondK(v.x, v.z) < 1.12;
  const slabs = BOARD.paving === 'slabs' || BOARD.paving === 'pastel';
  const PASTEL = ['#f7c6d9', '#fde3a7', '#c9e4ff', '#d9f2c4', '#ead7f7', '#f6e4ad', '#f6e4ad'];
  const prng = makeRng(17);
  for (const s of BOARD.spaces) {
    if (wet(spacePos(s.id))) {
      const pl = pc.buildPlatform();
      pl.position.set(wx(s.x), PLATEAU - 0.12, wz(s.y));
      road.add(pl);
    }
    s.next.forEach((_, k) => {
      if (s.track) return;
      const pts = edgePoints(s.id, k).map(([x, z]) => new THREE.Vector3(x, PLATEAU, z));
      const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
      const total = lens.reduce((a, b) => a + b, 0);
      const at = (d: number) => {
        let i = 0;
        while (i < lens.length - 1 && d > lens[i]) d -= lens[i++];
        return { p: pts[i].clone().lerp(pts[i + 1], Math.min(1, d / lens[i])), dir: pts[i + 1].clone().sub(pts[i]).normalize() };
      };
      const bridged: [number, number][] = [];
      let d0 = -1;
      for (let d = 0.6; d <= total - 0.6 + 1e-6; d += 0.15) {
        const w = wet(at(d).p);
        if (w && d0 < 0) d0 = d;
        if (!w && d0 >= 0) {
          bridged.push([d0, d]);
          d0 = -1;
        }
      }
      if (d0 >= 0) bridged.push([d0, total - 0.6]);
      for (const [a, b] of bridged) road.add(pc.buildBridge(at(Math.max(0.5, a - 0.5)).p.setY(PLATEAU - 0.06), at(Math.min(total - 0.5, b + 0.5)).p.setY(PLATEAU - 0.06)));
      const on = (d: number) => bridged.some(([a, b]) => d > a - 0.6 && d < b + 0.6);
      const gap = slabs ? 0.4 : 0.5;
      const inner = total - (slabs ? 1.0 : 1.2);
      const steps = Math.floor(inner / gap);
      for (let i = 1; i <= steps; i++) {
        const d = (slabs ? 0.5 : 0.6) + inner * (i / (steps + 1));
        if (on(d)) continue;
        const { p, dir } = at(d);
        p.y = PLATEAU + levelAt(BOARD, p.x, p.z);
        const st = slabs ? pc.buildSlab(!!s.dirt, () => prng.next(), BOARD.paving === 'pastel' ? PASTEL[Math.floor(prng.next() * PASTEL.length)] : undefined) : pc.buildStone();
        st.position.copy(p);
        st.rotation.y = slabs ? Math.atan2(dir.x, dir.z) + (prng.next() - 0.5) * 0.12 : i;
        road.add(st);
      }
    });
  }

  // Finale: Laternen, Boote und Kerzen der letzten drei Runden
  const props = finaleProps([...decor.children, ...marks.map((k) => k.o)].map((o) => o.position));
  const lamps = { land: part(group(...props.land.slice()), 'finale'), glows: [] as { at: number[]; size: number; color: string; pool: number; flicker: boolean; swim: number }[], swim: [] as { at: number[] }[] };
  props.float.forEach((f, i) => {
    f.o.position.set(f.x, f.y, f.z);
    f.o.updateMatrixWorld(true);
    extra[`licht${i}`] = part(f.o, `licht${i}`);
    lamps.swim.push({ at: [f.x, f.y, f.z] });
  });
  for (const g of props.glows) {
    g.o.updateMatrixWorld(true);
    const v = new THREE.Vector3(0, g.y, 0).applyMatrix4(g.o.matrixWorld);
    lamps.glows.push({ at: v.toArray().map((x) => round(x)), size: g.size, color: g.color, pool: g.pool, flicker: !!g.flicker, swim: props.float.findIndex((f) => f.o === g.o) });
  }

  // Fahrkreis um die Küste für Boote und Wolken
  let coast = 0;
  for (let a = 0; a < 40; a++) {
    const [c, s] = [Math.cos((a / 40) * Math.PI * 2), Math.sin((a / 40) * Math.PI * 2)];
    for (let k = ext * 1.6; k > ext * 0.6; k -= 0.3)
      if (landAt(c * k, s * k).d < 1.1) {
        coast = Math.max(coast, k);
        break;
      }
  }
  const hive = marks.find((k) => k.m.kind === 'hive');
  const shop = keeperSpot();
  return {
    deko: part(still, 'deko'),
    weg: part(road, 'weg'),
    extra,
    finale: lamps,
    px,
    info: {
      wide,
      step: round(step, 1e6),
      n,
      heights,
      look: lk,
      moving,
      ferries,
      coast: round(coast),
      ponds: (BOARD.ponds ?? []).map((p) => [p.x, p.z, p.rx, p.rz]),
      bee: hive ? [hive.m.x + Math.sin(hive.m.rot ?? 0) * 0.35, hive.o.position.y + 1.5, hive.m.z + Math.cos(hive.m.rot ?? 0) * 0.35] : null,
      keeper: shop && BOARD.shop ? [shop[0], heightAt(...shop) - 0.05, shop[1], Math.atan2(wx(BOARD.shop.at[0]) - shop[0], wz(BOARD.shop.at[1]) - shop[1])] : null,
    },
  };
}

export const ids = BOARD_LIST.map(([id]) => id);
void sandK;

// ---------- Kulissen der Minispiele ----------

/** Bühne, die nur einsammelt, was die Kulissen der Web-Version hineinstellen */
function stage() {
  const scene = new THREE.Scene();
  return { scene, hemi: new THREE.HemisphereLight(), sun: new THREE.DirectionalLight(), ticks: [] as ((t: number) => void)[] } as unknown as Parameters<typeof side>[0];
}
/** Große Bodenplatten bleiben weg, die macht Godot selbst */
function drop(o: THREE.Object3D) {
  const gone: THREE.Object3D[] = [];
  o.traverse((k) => {
    if (!(k instanceof THREE.Mesh)) return;
    k.geometry.computeBoundingBox();
    const b = k.geometry.boundingBox!;
    if (b.max.x - b.min.x > 100) gone.push(k);
  });
  gone.forEach((k) => k.removeFromParent());
  return o;
}
/** Blick von oben: [Welt, halbe Breite, halbe Tiefe, Einstellungen wie im Spiel] */
const TOP: Record<string, Parameters<typeof around> extends [unknown, ...infer R] ? R : never> = {
  chests: ['hafen', 2.7, 5.6, { seed: 7, reach: 9, z: -0.6 }],
  cookie: ['back', 2.7, 2.7, { s: 0.75, round: true, seed: 3, gap: 0.2, reach: 7 }],
  curling: ['winter', CURL.W + 0.3, CURL.L + 0.3, { seed: 4, gap: 0.6, reach: 9 }],
  decoy: ['wiese', 0, 0, {}],
  dig: ['hafen', 3.6, 6.4, { reach: 4, gap: 0.6, seed: 5, turned: true }],
  frost: ['winter', 0, 0, {}],
  memory: ['back', 3.1, 5.6, { seed: 11, reach: 5, gap: 0.5, turned: true }],
  mole: ['wiese', 0, 0, {}],
  paint: ['wiese', 0, 0, {}],
  pass: ['back', 5.4, 6.4, { seed: 8, gap: 0.2, reach: 9, z: -0.6 }],
  pinball: ['neon', 3.7, 6.8, { reach: 6, seed: 3 }],
  simon: ['neon', 4.7, 4.7, { round: true, seed: 21, reach: 13, gap: 0.5 }],
  snake: ['back', 0, 0, {}],
  trail: ['neon', 0, 0, {}],
};
export async function scenery(): Promise<Record<string, Part>> {
  const out: Record<string, Part> = {};
  const { FROST } = await import('../../src/minigames/rt/frostSim');
  const { DECOY } = await import('../../src/minigames/rt/decoySim');
  const { SNAKE } = await import('../../src/minigames/rt/snakeSim');
  const { TRAIL } = await import('../../src/minigames/rt/trailSim');
  const { MOLE } = await import('../../src/minigames/rt/moleSim');
  const G = MOLE.gap;
  TOP.frost = ['winter', FROST.arena + 0.9, FROST.arena + 0.9, { water: false, round: true, seed: 6, gap: 0.3, reach: 11 }];
  TOP.decoy = ['wiese', DECOY.rx + 0.6, DECOY.rz + 0.7, { gap: -0.4, seed: 12, reach: 6 }];
  TOP.mole = ['wiese', G * 1.5 + 0.8, G * 1.5 + 0.8, { seed: 11, gap: 0.3 }];
  TOP.paint = ['wiese', 4.6 + 1.3, 4.6 + 1.8, { reach: 5, gap: 0.3, seed: 8, turned: true }];
  TOP.snake = ['back', SNAKE.W + 0.4, SNAKE.D + 0.4, { seed: 21, reach: 6, gap: 0.5, turned: true }];
  TOP.trail = ['neon', TRAIL.W + 0.4, TRAIL.D + 0.4, { seed: 9, s: 1.6, gap: 0.6, reach: 22 }];
  for (const [id, [w, a, b, o]] of Object.entries(TOP)) {
    const st = stage();
    around(st, w, a, b, { ...o, floor: w === 'back' });
    out[`um_${id}`] = part(drop(st.scene), `um_${id}`);
  }
  for (const w of ['wiese', 'hafen'] as const) {
    const st = stage();
    const all = side(st, w);
    all.children[1].children.forEach((k, i) => name(k, `l${i}`));
    out[`vor_${w}`] = part(drop(st.scene), `vor_${w}`);
  }
  return out;
}
