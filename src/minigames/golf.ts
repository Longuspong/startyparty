import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { CHAR_BY_ID } from '../core/chars';
import type { CharId } from '../core/types';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { MG_BY_ID } from './defs';
import {
  BALL_R,
  CUP_R,
  GOLF,
  PIPE_R,
  V_MAX,
  aimPath,
  golfCourse,
  golfScore,
  holeWalls,
  millAngle,
  inPoly,
  spinnerEnds,
  stepBall,
  type Ball,
  type Hole,
} from './golfCourse';
import { WATER_Y, around, golfWater, slab } from './golfWater';
import { bake, BLUE, PINK, SUN } from '../three/kit';
import { light, meadow, tent, tree } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';
import { botDiff, botTraceOf, traceAt } from './botTrace';
import { golfBot, golfBotAt, SINK_SHOW } from './sims/golf';

/** Abstand der Bahnen in der Welt (nebeneinander) */
const GAP = 14;
/** Blickwinkel über dem Boden: flach genug, dass man Hindernisse von vorn sieht */
const ELEV = (50 * Math.PI) / 180;

/** Ausschnitt einer Bahn, den die Kamera zeigt */
type View = { x0: number; x1: number; z0: number; z1: number };

const holeText = (s: number, par: number) => {
  if (s === 1) return 'Ass! Mit einem Schlag!';
  const d = s - par;
  return d <= -2 ? 'Super! Zwei unter Par!' : d === -1 ? 'Birdie! Einer unter Par' : d === 0 ? 'Par – sauber!' : d === 1 ? 'Bogey – einer über Par' : `${s} Schläge`;
};

/**
 * Minigolf (Draufsicht): Alle spielen gleichzeitig dieselben drei Bahnen.
 * Ziehen wie eine Schleuder: Richtung und Stärke, loslassen = Schlag.
 * Die Bälle der anderen rollen sichtbar mit (keine Zusammenstöße).
 */
export const golf: MgStart = (ctx) => {
  const holes = golfCourse(makeRng(ctx.seed));
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const def = MG_BY_ID.golf;
  const wallsOf = holes.map(holeWalls);
  const OX = (k: number) => k * GAP;

  const st = new Stage3D(ctx.root, { bg: '#86cf6a', shadow: 9, fov: 40 });
  light(st, 'wiese');
  const sc = st.scene;
  const fx = new Particles();
  sc.add(fx.group);

  // ---------- Bahnen ----------
  const mid = (GAP * (holes.length - 1)) / 2;
  const half = (GAP * holes.length + 30) / 2;
  // Wiese, an den Wasserbecken ausgeschnitten
  const pits = holes.flatMap((h, k) => h.water.map(([x0, z0, x1, z1]) => [x0 + OX(k), z0, x1 + OX(k), z1] as [number, number, number, number]));
  for (const r of around(pits, [mid - half, mid + half], [-20, 20], () => true)) sc.add(slab(r, -0.1, -0.3, '#86cf6a'));
  const waters: { w: ReturnType<typeof golfWater>; k: number }[] = [];
  const spinners: { obj: THREE.Group; h: Hole }[] = [];
  const mills: { obj: THREE.Group; h: Hole; k: number; mats: THREE.Material[] }[] = [];
  const flags: THREE.Group[] = [];
  const belts: THREE.Texture[] = [];
  /** Rohr je Bahn: Weg des Balls hindurch und die leuchtende Beule, die ihn zeigt */
  const pipes = new Map<number, { curve: THREE.CatmullRomCurve3; bulge: THREE.Mesh; rims: THREE.Mesh[] }>();
  holes.forEach((h, k) => {
    const g = new THREE.Group();
    g.position.x = OX(k);
    // Filz: Form der Bahn als flacher Körper, bei Wasser um die Becken herum gestückelt
    const felt = k % 2 ? '#3fae5b' : '#37a352';
    if (h.water.length) for (const r of around(h.water, h.poly.map((p) => p[0]), h.poly.map((p) => p[1]), (x, z) => inPoly(h.poly, x, z))) g.add(slab(r, 0, -0.12, felt));
    else {
      const shape = new THREE.Shape(h.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
      const base = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: felt }));
      base.rotation.x = -Math.PI / 2;
      base.position.y = -0.12;
      base.receiveShadow = true;
      g.add(base);
    }
    // Wände aus Holz
    for (const [x0, z0, x1, z1] of wallsOf[k]) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      // Bande direkt vor einem Teich: niedriger, sonst verdeckt sie das Wasser
      const low = z0 === z1 && h.water.some((r) => r[3] === z0 && r[2] > Math.min(x0, x1) && r[0] < Math.max(x0, x1));
      const top = low ? 0.08 : 0.22;
      const w = mesh(new THREE.BoxGeometry(len + 0.12, top, 0.12), '#a8743f');
      w.position.set((x0 + x1) / 2, top / 2, (z0 + z1) / 2);
      w.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      const cap = mesh(new THREE.BoxGeometry(len + 0.14, 0.04, 0.16), '#d9a066', false);
      cap.position.copy(w.position).setY(top + 0.01);
      cap.rotation.y = w.rotation.y;
      g.add(w, cap);
    }
    for (const [x, z, r] of h.bumpers) {
      const stem = mesh(new THREE.CylinderGeometry(r * 0.95, r, 0.2, 14), '#f3eee2');
      stem.position.set(x, 0.1, z);
      const cap = mesh(new THREE.SphereGeometry(r * 1.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#ef476f');
      cap.position.set(x, 0.18, z);
      cap.scale.y = 0.7;
      g.add(stem, cap);
      for (let d = 0; d < 3; d++) {
        const dot = mesh(new THREE.SphereGeometry(r * 0.18, 6, 4), '#ffffff', false);
        const a = d * 2.1;
        dot.position.set(x + Math.cos(a) * r * 0.55, 0.36, z + Math.sin(a) * r * 0.55);
        g.add(dot);
      }
    }
    // Sand: hell und körnig, mit Rand – deutlich anders als der grüne Filz (und bremst viel stärker)
    for (const [x0, z0, x1, z1] of h.sand) {
      const rim = mesh(new THREE.BoxGeometry(x1 - x0, 0.03, z1 - z0), '#c9a24e', false);
      rim.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
      const s = mesh(new THREE.BoxGeometry(Math.max(0.05, x1 - x0 - 0.08), 0.03, Math.max(0.05, z1 - z0 - 0.08)), '#f9e09a', false);
      s.position.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
      g.add(rim, s);
      const rs = makeRng(Math.round((x0 + z0 * 7) * 100) + k);
      const n = Math.round((x1 - x0) * (z1 - z0) * 26);
      for (let i = 0; i < n; i++) {
        const dot = mesh(new THREE.BoxGeometry(0.035, 0.01, 0.035), i % 3 ? '#e0bd62' : '#fff3c4', false);
        dot.position.set(x0 + 0.06 + rs.next() * (x1 - x0 - 0.12), 0.037, z0 + 0.06 + rs.next() * (z1 - z0 - 0.12));
        g.add(dot);
      }
    }
    if (h.water.length) {
      const w = golfWater(h.water);
      g.add(w.g);
      waters.push({ w, k });
    }
    if (h.mill) {
      const m = h.mill;
      const house = new THREE.Group();
      const hgt = 1;
      const doorH = 0.66;
      const front = m.z + m.d / 2;
      const sideW = (m.w - m.gap) / 2;
      for (const sgn of [-1, 1]) {
        const blk = mesh(new THREE.BoxGeometry(sideW, hgt, m.d), '#f4ead8');
        blk.position.set(m.x + sgn * (m.gap / 2 + sideW / 2), hgt / 2, m.z);
        // Türrahmen und ein Fenster je Seite
        const post = mesh(new THREE.BoxGeometry(0.08, doorH, 0.06), '#8a5a33', false);
        post.position.set(m.x + sgn * (m.gap / 2 + 0.04), doorH / 2, front + 0.02);
        const win = mesh(new THREE.BoxGeometry(0.3, 0.26, 0.03), '#6fb7dc', false);
        win.position.set(m.x + sgn * (m.gap / 2 + sideW * 0.62), 0.46, front + 0.01);
        house.add(blk, post, win);
      }
      const lintel = mesh(new THREE.BoxGeometry(m.gap + 0.02, hgt - doorH, m.d), '#f4ead8');
      lintel.position.set(m.x, (hgt + doorH) / 2, m.z);
      const frame = mesh(new THREE.BoxGeometry(m.gap + 0.24, 0.08, 0.08), '#8a5a33', false);
      frame.position.set(m.x, doorH + 0.04, front + 0.02);
      // Dunkler Boden im Tunnel: Von vorn sieht man ein richtiges Tor
      const tunnel = mesh(new THREE.BoxGeometry(m.gap, 0.01, m.d), '#1d4a2b', false);
      tunnel.position.set(m.x, 0.003, m.z);
      house.add(lintel, frame, tunnel);
      // Satteldach: zwei schräge Platten
      const slope = (m.d / 2 + 0.12) / Math.cos(0.6);
      for (const sgn of [-1, 1]) {
        const plate = mesh(new THREE.BoxGeometry(m.w + 0.12, 0.06, slope), '#c8553d');
        plate.rotation.x = sgn * 0.6;
        plate.position.set(m.x, hgt + Math.sin(0.6) * slope * 0.5, m.z + sgn * Math.cos(0.6) * slope * 0.5);
        house.add(plate);
      }
      // Eigene Materialien: Das Haus wird durchsichtig, solange der Ball darin oder dahinter ist
      const mats: THREE.Material[] = [];
      house.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = (o.material as THREE.Material).clone();
        o.material.transparent = true;
        mats.push(o.material);
      });
      // Flügel vor dem Tor, leicht nach hinten gekippt
      const tilt = new THREE.Group();
      tilt.position.set(m.x, 1.08, front + 0.16);
      tilt.rotation.x = -0.15;
      const hub = new THREE.Group();
      for (let b = 0; b < 4; b++) {
        const arm = new THREE.Group();
        const board = mesh(new THREE.BoxGeometry(0.2, 0.62, 0.03), b % 2 ? '#ffffff' : '#ffd166');
        board.position.set(0.05, 0.5, 0);
        const spar = mesh(new THREE.BoxGeometry(0.04, 0.82, 0.05), '#8a5a33', false);
        spar.position.y = 0.41;
        arm.add(board, spar);
        arm.rotation.z = (b * Math.PI) / 2;
        hub.add(arm);
      }
      const cap = mesh(new THREE.SphereGeometry(0.09, 8, 6), '#8a5a33');
      hub.add(cap);
      tilt.add(hub);
      g.add(house, tilt);
      mills.push({ obj: hub, h, k, mats });
    }
    if (h.spinner) {
      const s = h.spinner;
      const post = mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.5, 8), '#5b4a8a');
      post.position.set(s.x, 0.25, s.z);
      const arm = new THREE.Group();
      const plank = mesh(new THREE.BoxGeometry(s.len * 2, 0.14, 0.12), '#9b5de5');
      plank.position.y = 0.12;
      const knob = mesh(new THREE.SphereGeometry(0.11, 8, 6), '#ffd166');
      knob.position.y = 0.52;
      arm.add(plank);
      arm.position.set(s.x, 0, s.z);
      g.add(post, arm, knob);
      knob.position.x = s.x;
      knob.position.z = s.z;
      spinners.push({ obj: arm, h });
    }
    if (h.belt) {
      // Schnellband: Pfeile laufen in Fahrtrichtung
      const { r: [x0, z0, x1, z1], dir } = h.belt;
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const q = c.getContext('2d')!;
      q.fillStyle = '#2f3a63';
      q.fillRect(0, 0, 64, 64);
      q.strokeStyle = '#ffd166';
      q.lineWidth = 11;
      q.lineJoin = 'round';
      q.beginPath();
      q.moveTo(12, 44);
      q.lineTo(32, 22);
      q.lineTo(52, 44);
      q.stroke();
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const along = dir[0] ? x1 - x0 : z1 - z0;
      const across = dir[0] ? z1 - z0 : x1 - x0;
      tex.repeat.set(1, Math.round(along / across));
      const band = new THREE.Mesh(new THREE.PlaneGeometry(across, along), new THREE.MeshBasicMaterial({ map: tex }));
      band.rotation.set(-Math.PI / 2, 0, -Math.atan2(dir[0], -dir[1]));
      band.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
      g.add(band);
      for (const s of [-1, 1]) {
        const edge = mesh(new THREE.BoxGeometry(dir[0] ? along : 0.06, 0.05, dir[0] ? 0.06 : along), '#ffd166', false);
        edge.position.set((x0 + x1) / 2 + (dir[0] ? 0 : (s * across) / 2), 0.025, (z0 + z1) / 2 + (dir[0] ? (s * across) / 2 : 0));
        g.add(edge);
      }
      belts.push(tex);
    }
    if (h.pipe) {
      const { a, b, dir } = h.pipe;
      const A = new THREE.Vector3(a[0], 0.02, a[1]);
      const B = new THREE.Vector3(b[0], 0.16, b[1]);
      const curve = new THREE.CatmullRomCurve3([A, new THREE.Vector3(a[0], 0.5, a[1] - 0.12), new THREE.Vector3((a[0] + b[0]) / 2, 0.86, (a[1] + b[1]) / 2), new THREE.Vector3(b[0] - dir[0] * 0.7, 0.5, b[1] - dir[1] * 0.7), B]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.17, 12), new THREE.MeshLambertMaterial({ color: '#ff8fb1', transparent: true, opacity: 0.72, emissive: '#ff5d8f', emissiveIntensity: 0.18 }));
      tube.castShadow = true;
      const mouth = mesh(new THREE.CylinderGeometry(PIPE_R, PIPE_R, 0.012, 22), '#1d1b26', false);
      mouth.position.set(a[0], 0.012, a[1]);
      const rims = [A, B].map((p, i) => {
        const o = mesh(new THREE.TorusGeometry(i ? 0.2 : PIPE_R + 0.03, 0.05, 8, 22), '#ffffff');
        o.position.copy(p);
        if (i) o.rotation.y = Math.atan2(dir[0], dir[1]);
        else o.rotation.x = Math.PI / 2;
        return o;
      });
      const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
      bulge.visible = false;
      g.add(tube, mouth, ...rims, bulge);
      pipes.set(k, { curve, bulge, rims });
    }
    // Abschlag und Loch mit Fahne
    const tee = mesh(new THREE.BoxGeometry(0.5, 0.01, 0.3), '#e8f6ff', false);
    tee.position.set(h.tee[0], 0.004, h.tee[1]);
    const cup = mesh(new THREE.CylinderGeometry(CUP_R, CUP_R, 0.012, 20), '#1d1b26', false);
    cup.position.set(h.cup[0], 0.004, h.cup[1]);
    const flag = new THREE.Group();
    const pole = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), '#ffffff');
    pole.position.y = 0.55;
    const cloth = mesh(new THREE.BoxGeometry(0.36, 0.22, 0.02), '#ef476f', false);
    cloth.position.set(0.19, 0.98, 0);
    flag.add(pole, cloth);
    flag.position.set(h.cup[0], 0, h.cup[1]);
    flags.push(flag);
    g.add(tee, cup, flag);
    // ein paar Büsche drumherum
    const xs = h.poly.map((p) => p[0]);
    const zs = h.poly.map((p) => p[1]);
    const r = makeRng(k * 77 + 5);
    // Deko nur neben der Bahn: Bäume, Zelte und Blumen
    const deco = new THREE.Group();
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1;
      const big = i % 5 === 2;
      const o = big ? tent([PINK, BLUE, SUN][i % 3]) : tree(i % 3 ? '#3f9d56' : '#5bb75b');
      o.position.set((side > 0 ? x1 : x0) + side * (big ? 2.3 : 1.05 + r.next() * 2.2), -0.1, z0 - 1.5 + ((i + r.next() * 0.6) / 16) * (z1 - z0 + 3));
      o.scale.setScalar(big ? 0.95 : 0.8 + r.next() * 0.35);
      deco.add(o);
    }
    for (const [a, b, c, d] of [[x0 - 4, x0 - 0.5, z0 - 3, z1 + 4], [x1 + 0.5, x1 + 4, z0 - 3, z1 + 4], [x0, x1, z1 + 0.6, z1 + 4], [x0, x1, z0 - 4, z0 - 0.6]]) {
      const f = meadow(16, [a, b, c, d], k * 9 + Math.round(a * 3 + c), 0.95);
      f.position.y = -0.1;
      deco.add(f);
    }
    g.add(bake(deco));
    const sign = textSprite(`${k + 1}`, { size: 64, bg: '#ffd166', scale: 0.4 });
    sign.position.set(h.tee[0] - 0.9, 0.5, h.tee[1] + 0.6);
    g.add(sign);
    sc.add(g);
  });

  // ---------- Bälle ----------
  type Other = { ball: THREE.Mesh; tag: THREE.Sprite; x: number; z: number; h: number; vis: boolean };
  const colOf = (id: string) => CHAR_BY_ID[(ctx.players[id]?.char ?? 'fox') as CharId]?.color ?? '#ffffff';
  const others = new Map<string, Other>();
  for (const id of ids) {
    if (id === me) continue;
    const ball = mesh(new THREE.SphereGeometry(BALL_R, 12, 8), colOf(id));
    const tag = textSprite(ctx.players[id]?.name ?? '?', { size: 44, bg: id === pup ? '#ffd166' : '#ffffff', scale: 0.22 });
    tag.position.y = 0.42;
    ball.add(tag);
    ball.scale.setScalar(1.3);
    if (id === pup) {
      const rg = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.6, BALL_R * 2.2, 20), new THREE.MeshBasicMaterial({ color: '#ffd166' }));
      rg.rotation.x = -Math.PI / 2;
      rg.position.y = -BALL_R + 0.01;
      ball.add(rg);
    }
    sc.add(ball);
    others.set(id, { ball, tag, x: 0, z: 0, h: 0, vis: true });
  }
  const myBall = mesh(new THREE.SphereGeometry(BALL_R, 14, 10), '#ffffff');
  const ring = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.6, BALL_R * 2.1, 20), new THREE.MeshBasicMaterial({ color: me ? colOf(me) : '#ffffff', transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -BALL_R + 0.01;
  myBall.add(ring);
  const hero = new THREE.Group();
  if (me) {
    const body = buildChar((ctx.players[me]?.char as CharId) ?? 'fox');
    body.scale.setScalar(0.46);
    hero.add(body);
    // Schläger
    const club = new THREE.Group();
    const shaft = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), '#9aa0b5', false);
    shaft.position.y = 0.25;
    const head = mesh(new THREE.BoxGeometry(0.12, 0.04, 0.05), '#5b5f73', false);
    club.add(shaft, head);
    club.position.set(0.12, 0, 0.18);
    club.rotation.x = 0.4;
    hero.add(club);
    sc.add(myBall, hero);
  }
  // Ziel-Vorschau: der wirkliche Weg bis zum ersten Anstoß (höchstens ein halbes Feld weit)
  const DOTS = 16;
  const dotM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false });
  const dots = Array.from({ length: DOTS }, () => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), dotM);
    d.renderOrder = 20;
    d.visible = false;
    sc.add(d);
    return d;
  });

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time></span><span class="hudpill" data-hole></span><span class="hudpill" data-strokes></span></div><div class="hudmsg" data-msg></div><div class="hudbottom"><div class="archpow" data-pow><i></i></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const timeEl = q('time');
  const holeEl = q('hole');
  const strokesEl = q('strokes');
  const msgEl = q('msg');
  const powEl = q('pow');
  const powBar = powEl.firstElementChild as HTMLElement;
  powEl.style.visibility = 'hidden';
  let msgUntil = 0;
  const flash = (t: string, ms = 1400) => {
    msgEl.textContent = t;
    msgEl.hidden = false;
    msgUntil = performance.now() + ms;
  };
  // Schlagzettel nach jedem Loch
  const card = document.createElement('div');
  card.className = 'golfcard';
  card.hidden = true;
  ctx.root.append(card);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'archdrag');
  const sLine = document.createElementNS(NS, 'line');
  const sAnchor = document.createElementNS(NS, 'circle');
  const sDot = document.createElementNS(NS, 'circle');
  sAnchor.setAttribute('r', '18');
  sDot.setAttribute('r', '12');
  svg.append(sLine, sAnchor, sDot);
  svg.style.display = 'none';
  ctx.root.appendChild(svg);

  // ---------- Eigenes Spiel ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => (performance.now() - t0) / 1000;
  const S = {
    h: 0,
    s: 0,
    strokes: [] as number[],
    ball: { x: holes[0].tee[0], z: holes[0].tee[1], vx: 0, vz: 0 } as Ball,
    last: [holes[0].tee[0], holes[0].tee[1]] as [number, number],
    /** Pause nach Loch/Wasser: bis dahin keine Eingabe */
    wait: 0,
    after: null as null | (() => void),
    sinkT: -1,
    /** So lange steckt der Ball noch im Rohr (s) */
    pipe: 0,
    /** Bei diesem Schlag schon übers Loch gerollt */
    lip: false,
    hide: false,
    done: false,
  };
  const liveStrokes = () => S.strokes.reduce((a, b) => a + b, 0) + (S.strokes.length > S.h ? 0 : S.s);
  const score = () => golfScore(S.strokes, S.strokes.length);
  const moving = () => S.ball.vx !== 0 || S.ball.vz !== 0;
  const send = (force: boolean) => {
    if (!me) return;
    ctx.mirror.send({ sc: liveStrokes(), h: S.h, x: Math.round(S.ball.x * 100) / 100, z: Math.round(S.ball.z * 100) / 100, d: S.done ? 1 : 0, k: S.sinkT >= 0 ? 1 : 0, r: S.strokes }, force);
  };
  const startHole = () => {
    const h = holes[S.h];
    S.s = 0;
    S.ball = { x: h.tee[0], z: h.tee[1], vx: 0, vz: 0 };
    S.last = [h.tee[0], h.tee[1]];
    S.sinkT = -1;
    if (me) flash(`${h.name} · Par ${h.par}`, 2200);
    send(true);
  };
  /** Beendete Löcher eines Mitspielers */
  const strokesOf = (id: string, ms: number): number[] =>
    id === me ? S.strokes : isBot(id) ? botTr(id).extra!.done.filter((d) => d[0] <= ms).map((d) => d[1]) : ((ctx.mirror.get(id)?.d as { r?: number[] } | undefined)?.r ?? []);
  const showCard = () => {
    const ms = Math.max(0, gtime() * 1000);
    const rows = ids
      .map((id) => ({ id, r: strokesOf(id, ms) }))
      .sort((a, b) => b.r.length - a.r.length || a.r.reduce((x, y) => x + y, 0) - b.r.reduce((x, y) => x + y, 0));
    const cell = (n: number | undefined, par: number) => `<td class="${n === undefined ? '' : n === 1 ? 'ace' : n < par ? 'good' : n > par ? 'bad' : ''}">${n ?? '·'}</td>`;
    card.innerHTML = `<table><tr><th></th>${holes.map((h, k) => `<th class="${k === S.h ? 'now' : ''}">${k + 1}<small>Par ${h.par}</small></th>`).join('')}<th>Σ</th></tr></table>`;
    const table = card.firstElementChild!;
    for (const { id, r } of rows) {
      const tr = document.createElement('tr');
      if (id === me) tr.className = 'me';
      tr.innerHTML = `<td class="pl"><i style="background:${colOf(id)}"></i><span></span></td>${holes.map((h, k) => cell(r[k], h.par)).join('')}<td class="sum">${r.length ? r.reduce((a, b) => a + b, 0) : '·'}</td>`;
      tr.querySelector('span')!.textContent = id === me ? 'Du' : (ctx.players[id]?.name ?? '?');
      table.append(tr);
    }
    card.hidden = false;
  };
  const endHole = (n: number) => {
    S.strokes.push(n);
    S.wait = SINK_SHOW;
    showCard();
    S.after = () => {
      card.hidden = true;
      if (S.h + 1 < holes.length) {
        S.h++;
        startHole();
      } else {
        S.done = true;
        const tot = score();
        const par = holes.reduce((a, h) => a + h.par, 0);
        flash(`Geschafft! ${tot} Schläge (Par ${par})`, 99999);
        sfx.win();
        send(true);
        ctx.finish(tot);
      }
    };
    send(true);
  };
  const over = () => gtime() * 1000 > def.duration;

  // Eingabe: irgendwo hinfassen und zurückziehen
  const drag = { on: false, pid: -1, sx: 0, sy: 0, cx: 0, cy: 0, pw: 0, ang: 0 };
  const canShoot = () => !!me && !S.done && !moving() && S.wait <= 0 && S.sinkT < 0 && gtime() >= 0 && !over();
  const Smin = () => Math.min(ctx.root.clientWidth || innerWidth, ctx.root.clientHeight || innerHeight);
  const drawSvg = () => {
    const box = ctx.root.getBoundingClientRect();
    const [sx, sy, cx, cy] = [drag.sx - box.left, drag.sy - box.top, drag.cx - box.left, drag.cy - box.top];
    sAnchor.setAttribute('cx', `${sx}`);
    sAnchor.setAttribute('cy', `${sy}`);
    sDot.setAttribute('cx', `${cx}`);
    sDot.setAttribute('cy', `${cy}`);
    sLine.setAttribute('x1', `${sx}`);
    sLine.setAttribute('y1', `${sy}`);
    sLine.setAttribute('x2', `${cx}`);
    sLine.setAttribute('y2', `${cy}`);
  };
  const updDrag = () => {
    const dx = drag.sx - drag.cx;
    const dz = drag.sy - drag.cy;
    const len = Math.hypot(dx, dz);
    drag.pw = Math.max(0, Math.min(1, len / (0.4 * Smin())));
    // Der flache Blick staucht die Bahn nach hinten: ausgleichen, damit der Schlag dorthin geht, wohin man zieht
    if (len > 6) drag.ang = Math.atan2(dz / Math.sin(ELEV), dx);
    drawSvg();
  };
  const onDown = (e: PointerEvent) => {
    if (!canShoot() || drag.on) return;
    if ((e.target as Element).closest?.('button')) return;
    e.preventDefault();
    drag.on = true;
    drag.pid = e.pointerId;
    drag.sx = drag.cx = e.clientX;
    drag.sy = drag.cy = e.clientY;
    drag.pw = 0;
    try {
      ctx.root.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    updDrag();
    svg.style.display = '';
    powEl.style.visibility = '';
  };
  const onMove = (e: PointerEvent) => {
    if (!drag.on || e.pointerId !== drag.pid) return;
    e.preventDefault();
    drag.cx = e.clientX;
    drag.cy = e.clientY;
    updDrag();
  };
  const onUp = (e: PointerEvent) => {
    if (!drag.on || e.pointerId !== drag.pid) return;
    drag.on = false;
    svg.style.display = 'none';
    powEl.style.visibility = 'hidden';
    dots.forEach((d) => (d.visible = false));
    if (!canShoot()) return;
    if (drag.pw < 0.06) {
      flash('Weiter ziehen für einen Schlag', 1200);
      return;
    }
    S.s++;
    S.lip = false;
    S.last = [S.ball.x, S.ball.z];
    const v = drag.pw * V_MAX;
    S.ball.vx = Math.cos(drag.ang) * v;
    S.ball.vz = Math.sin(drag.ang) * v;
    sfx.tap();
    vibrate(15);
    send(true);
  };
  const prevTouch = ctx.root.style.touchAction;
  if (me) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    ctx.root.addEventListener('pointermove', onMove);
    ctx.root.addEventListener('pointerup', onUp);
    ctx.root.addEventListener('pointercancel', onUp);
  }

  // Andere: Menschen über den Spiegel, Bots nach ihrem feststehenden Ergebnis
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  // Bots spielen wirklich: Ballweg und Schläge aus ihrem durchgerechneten Spiel
  const botTr = (id: string) => botTraceOf('golf', golfBot, botDiff(ctx.players[id]), ctx.seed, id);
  const botState = (id: string, ms: number) => {
    const tr = botTr(id);
    const b = golfBotAt(tr.extra!, ms);
    return { h: b.h, x: b.x, z: b.z, sc: traceAt(tr, ms), vis: b.vis && ms < tr.fin };
  };
  const otherState = (id: string, ms: number) => {
    if (isBot(id)) return botState(id, ms);
    const m = ctx.mirror.get(id)?.d as { sc?: number; h?: number; x?: number; z?: number; d?: number; k?: number } | undefined;
    const h = m?.h ?? 0;
    return { h, x: m?.x ?? holes[h].tee[0], z: m?.z ?? holes[h].tee[1], sc: m?.sc ?? 0, vis: !(m?.d || m?.k) };
  };

  // Kamera: ganze Bahn im Bild
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
  });
  const bounds = holes.map((h) => {
    const xs = h.poly.map((p) => p[0]);
    const zs = h.poly.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  const probe = new THREE.PerspectiveCamera();
  const pv = new THREE.Vector3();
  const fitCam = (k: number, b: View) => {
    const cx = OX(k) + (b.x0 + b.x1) / 2;
    const w = (b.x1 - b.x0) / 2 + 0.2;
    // Alles, was zu sehen sein muss: die vier Ecken und die Fahnenspitze
    const pts = [
      [cx - w, 0.25, b.z0 - 0.1],
      [cx + w, 0.25, b.z0 - 0.1],
      [cx - w, 0, b.z1 + 0.2],
      [cx + w, 0, b.z1 + 0.2],
      [OX(k) + holes[k].cup[0], 1.1, holes[k].cup[1]],
    ];
    probe.fov = st.camera.fov;
    probe.aspect = aspect;
    probe.updateProjectionMatrix();
    // Oben Platz für die Anzeigen, unten für die Kraftanzeige lassen
    const [lo, hi] = [-0.86, 0.76];
    let z = (b.z0 + b.z1) / 2;
    let near = 4;
    let far = 80;
    const look = new THREE.Vector3();
    for (let i = 0; i < 22; i++) {
      const d = (near + far) / 2;
      let ext = [0, 0, 0];
      // Blickpunkt so schieben, dass die Bahn mittig zwischen den Rändern liegt
      for (let n = 0; n < 6; n++) {
        look.set(cx, 0, z);
        probe.position.set(cx, d * Math.sin(ELEV), z + d * Math.cos(ELEV));
        probe.lookAt(look);
        probe.updateMatrixWorld();
        const q = pts.map(([x, y, zz]) => pv.set(x, y, zz).project(probe).toArray());
        ext = [Math.max(...q.map((p) => Math.abs(p[0]))), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[1]))];
        z -= ((ext[1] + ext[2] - lo - hi) / 2) * d * Math.tan(THREE.MathUtils.degToRad(probe.fov) / 2) / Math.sin(ELEV);
      }
      if (ext[0] > 0.96 || ext[2] - ext[1] > hi - lo) near = d;
      else far = d;
    }
    look.set(cx, 0, z);
    return { pos: new THREE.Vector3(cx, far * Math.sin(ELEV), z + far * Math.cos(ELEV)), look };
  };
  /**
   * Kameraführung: Liegt der eigene Ball näher am Loch, rückt sie an Ball und Loch heran.
   * Beim Abschlag, für Zuschauer und wenn der Ball aus dem Ausschnitt rollt, zeigt sie die ganze Bahn.
   */
  const views: (View | null)[] = holes.map(() => null);
  const closeUp = (k: number, x: number, z: number): View | null => {
    const b = bounds[k];
    const [cx, cz] = holes[k].cup;
    const v = { x0: Math.max(b.x0, Math.min(x, cx) - 1.5), x1: Math.min(b.x1, Math.max(x, cx) + 1.5), z0: Math.max(b.z0, Math.min(z, cz) - 1.1), z1: Math.min(b.z1, Math.max(z, cz) + 1.5) };
    return v.z1 - v.z0 < (b.z1 - b.z0) * 0.78 ? v : null;
  };
  // Nur neu rechnen, wenn sich Bildformat oder Ausschnitt ändern
  const cams = new Map<string, ReturnType<typeof fitCam>>();
  const camAt = (k: number) => {
    const v = views[k] ?? bounds[k];
    const key = `${k}|${aspect}|${v.x0.toFixed(2)}|${v.x1.toFixed(2)}|${v.z0.toFixed(2)}|${v.z1.toFixed(2)}`;
    let c = cams.get(key);
    if (!c) {
      if (cams.size > 40) cams.clear();
      cams.set(key, (c = fitCam(k, v)));
    }
    return c;
  };
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  {
    const c = camAt(0);
    camPos.copy(c.pos);
    camLook.copy(c.look);
  }

  if (me) flash('Zieh zurück wie eine Schleuder und lass los!', 99999);
  let greeted = false;
  st.start((dt) => {
    fx.update(dt);
    const t = gtime();
    const tw = Math.max(0, t);
    if (me && !greeted && t > 2.6) {
      greeted = true;
      flash(`${holes[0].name} · Par ${holes[0].par}`, 2000);
    }
    for (const b of belts) b.offset.y = -((tw * 1.6) % 1);
    for (const s of spinners) {
      const [ax, az, bx, bz] = spinnerEnds(s.h.spinner!, tw);
      s.obj.rotation.y = -Math.atan2(bz - az, bx - ax);
    }
    // Windmühle: Flügel 0 zeigt bei Winkel 0 nach oben; der Tunnel ist zu, wenn einer nach unten zeigt
    for (const { w } of waters) w.update(dt, performance.now() / 1000);
    for (const m of mills) {
      m.obj.rotation.z = millAngle(m.h.mill!, tw);
      const mm = m.h.mill!;
      const back = mm.z - mm.d / 2;
      const under = !!me && m.k === S.h && !S.hide && S.ball.z < mm.z + mm.d / 2 && S.ball.z > back - 1.2;
      for (const x of m.mats) x.opacity += ((under ? 0.35 : 1) - x.opacity) * Math.min(1, dt * 9);
    }
    // eigener Ball
    if (me) {
      const h = holes[S.h];
      if (S.wait > 0) {
        S.wait -= dt;
        if (S.wait <= 0 && S.after) {
          const f = S.after;
          S.after = null;
          f();
        }
      } else if (S.pipe > 0) {
        // Unterwegs im Rohr: Die Beule wandert mit
        S.pipe = Math.max(0, S.pipe - dt);
        const p = pipes.get(S.h)!;
        p.bulge.visible = S.pipe > 0;
        p.curve.getPoint(1 - S.pipe / 0.55, p.bulge.position);
        if (!S.pipe) {
          S.hide = false;
          sfx.good();
          fx.burst(new THREE.Vector3(OX(S.h) + S.ball.x, 0.25, S.ball.z), ['#ff8fb1', '#ffffff'], 12, 2.4, 6);
        }
      } else if (moving() && S.sinkT < 0) {
        const ev = stepBall(h, wallsOf[S.h], S.ball, dt, tw);
        if (ev === 'wall') sfx.step();
        else if (ev === 'bump') {
          sfx.plus();
          vibrate(10);
        } else if (ev === 'water') {
          S.s++;
          fx.burst(new THREE.Vector3(OX(S.h) + S.ball.x, WATER_Y + 0.05, S.ball.z), ['#bfe6ff', '#ffffff', '#3f8fd0'], 16, 2.5, 6);
          sfx.bad();
          vibrate(60);
          waters.find((w) => w.k === S.h)?.w.splash(S.ball.x, S.ball.z);
          flash('Platsch! +1 Strafschlag', 1400);
          S.wait = 0.9;
          S.after = () => {
            S.ball = { x: S.last[0], z: S.last[1], vx: 0, vz: 0 };
            S.hide = false;
            if (S.s >= GOLF.maxStrokes) {
              flash('Aufgehoben – zählt 7', 1600);
              endHole(GOLF.giveUp);
            }
          };
          S.hide = true;
          send(true);
        } else if (ev === 'pipe') {
          S.pipe = 0.55;
          S.hide = true;
          sfx.item();
          vibrate(25);
        } else if (ev === 'lip' && !S.lip) {
          S.lip = true;
          sfx.tap();
          vibrate(20);
          flash('Zu schnell, drüber gerollt!', 1300);
        } else if (ev === 'sink') {
          S.sinkT = 0;
          if (S.s === 1) {
            // Ass: großes Konfetti
            sfx.win();
            for (let i = 0; i < 4; i++) fx.burst(new THREE.Vector3(OX(S.h) + h.cup[0] + (i - 1.5) * 0.5, 0.4 + i * 0.2, h.cup[1]), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f', '#ffffff'], 26, 4.5, 5);
          } else sfx.good();
          vibrate([30, 30, 90]);
          fx.burst(new THREE.Vector3(OX(S.h) + h.cup[0], 0.3, h.cup[1]), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 30, 3.5, 6);
          flash(holeText(S.s, h.par), 1700);
          endHole(S.s);
        }
        if (!moving() && S.sinkT < 0 && S.wait <= 0 && S.s >= GOLF.maxStrokes) {
          flash('Aufgehoben – zählt 7', 1600);
          sfx.minus();
          endHole(GOLF.giveUp);
        }
        send(false);
      }
      myBall.visible = !S.done && !S.hide;
      if (S.wait <= 0 && S.sinkT >= 0 && S.after === null) S.sinkT = -1;
      // Ball fällt ins Loch
      let y = BALL_R;
      if (S.sinkT >= 0) {
        S.sinkT += dt;
        y = BALL_R - Math.min(1, S.sinkT * 4) * BALL_R * 2.2;
      }
      myBall.position.set(OX(S.h) + S.ball.x, y, S.ball.z);
      myBall.rotation.x += S.ball.vz * dt * 6;
      myBall.rotation.z -= S.ball.vx * dt * 6;
      ring.visible = !moving() && S.sinkT < 0 && !S.done;
      // Figur steht hinter dem Ball, schaut in Schlagrichtung
      const ang = drag.on ? drag.ang : Math.atan2(h.cup[1] - S.ball.z, h.cup[0] - S.ball.x);
      const want = new THREE.Vector3(OX(S.h) + S.ball.x - Math.cos(ang) * 0.32 + Math.sin(ang) * 0.18, 0, S.ball.z - Math.sin(ang) * 0.32 - Math.cos(ang) * 0.18);
      hero.visible = !moving() && S.sinkT < 0 && !S.done;
      if (hero.visible) {
        hero.position.lerp(want, Math.min(1, dt * 10));
        hero.rotation.y = -ang + Math.PI / 2;
      }
      // Vorschau
      if (drag.on) {
        powBar.style.width = `${Math.round(drag.pw * 100)}%`;
        const path = drag.pw > 0.03 ? aimPath(holes[S.h], wallsOf[S.h], S.ball.x, S.ball.z, drag.ang, drag.pw, DOTS * 0.3, 0.3) : [];
        dots.forEach((d, i) => {
          d.visible = i < path.length;
          if (!d.visible) return;
          d.position.set(OX(S.h) + path[i][0], 0.06, path[i][1]);
          d.scale.setScalar(1.25 - (i / DOTS) * 0.65);
        });
        dotM.color.set(drag.pw > 0.8 ? '#ff8f5a' : '#ffffff');
      }
      if (!S.done) send(false);
    }
    // andere Bälle
    const ms = Math.max(0, t * 1000);
    for (const [id, o] of others) {
      const s = otherState(id, ms);
      if (s.h !== o.h) {
        o.h = s.h;
        o.x = s.x;
        o.z = s.z;
      }
      o.x += (s.x - o.x) * Math.min(1, dt * 12);
      o.z += (s.z - o.z) * Math.min(1, dt * 12);
      // Liegt ein anderer genau auf dem eigenen Ball (am Abschlag alle), sieht man nur den eigenen
      o.ball.visible = s.vis && !(me && !S.done && o.h === S.h && Math.hypot(o.x - S.ball.x, o.z - S.ball.z) < 0.2);
      // Schilder der anderen nur, wo sie den eigenen Ball und das Zielen nicht verdecken
      o.tag.visible = !me || (o.h === S.h && Math.hypot(o.x - S.ball.x, o.z - S.ball.z) > 1.1 && !drag.on);
      o.ball.position.set(OX(o.h) + o.x, BALL_R * 1.3, o.z);
    }
    // Fahnen wehen
    for (const f of flags) f.rotation.y = Math.sin(tw * 2 + f.position.x) * 0.25;
    // HUD
    timeEl.textContent = String(Math.max(0, Math.ceil(def.duration / 1000 - tw)));
    const viewH = me ? S.h : pup ? otherState(pup, ms).h : 0;
    holeEl.textContent = `Loch ${viewH + 1}/${holes.length} · Par ${holes[viewH].par}`;
    strokesEl.textContent = me ? `${S.done ? score() : S.s} ${(S.done ? score() : S.s) === 1 ? 'Schlag' : 'Schläge'}` : '';
    strokesEl.hidden = !me;
    if (me && over() && !S.done && performance.now() > msgUntil) flash('Zeit um!', 99999);
    if (performance.now() > msgUntil) msgEl.hidden = true;
    // Kamera
    if (me && !S.done) {
      const { x, z } = S.ball;
      const v = views[S.h];
      if (S.sinkT < 0 && !S.pipe && !S.hide) {
        if (!moving() && S.wait <= 0 && !drag.on) views[S.h] = S.s ? closeUp(S.h, x, z) : null;
        else if (v && (x < v.x0 - 0.1 || x > v.x1 + 0.1 || z < v.z0 - 0.1 || z > v.z1 + 0.1)) views[S.h] = null;
      }
    }
    const c = camAt(viewH);
    const kk = Math.min(1, dt * 2.6);
    camPos.lerp(c.pos, kk);
    camLook.lerp(c.look, kk);
    st.camera.position.copy(camPos);
    st.camera.lookAt(camLook);
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onDown);
      ctx.root.removeEventListener('pointermove', onMove);
      ctx.root.removeEventListener('pointerup', onUp);
      ctx.root.removeEventListener('pointercancel', onUp);
      ctx.root.style.touchAction = prevTouch;
      svg.remove();
      card.remove();
      st.stop();
    },
    score,
    live: () => {
      const ms = Math.max(0, gtime() * 1000);
      return Object.fromEntries(ids.map((id) => [id, id === me ? liveStrokes() : otherState(id, ms).sc]));
    },
  };
};
