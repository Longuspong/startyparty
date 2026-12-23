import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { figure } from './kit3d';
import { PASS, isCovered, passBoxes, passInput, passNeighbor, type PassDir } from './rt/passSim';
import { rtChips } from './rtChips';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const { W, D, H, r: R } = PASS;
/** Eigene Kiste vorne, die anderen dahinter */
const OWN_Z = 1.5;
const BACK_Z = -4.1;
const CHUTE_Z = OWN_Z + D + 1.15;

interface Item {
  g: THREE.Group;
  spin: THREE.Group;
  id: number;
  shape: number;
  /** Versatz durch den Finger bzw. beim Wegfliegen */
  ox: number;
  oy: number;
  oz: number;
  /** schon losgeschickt, Host hat noch nicht geantwortet */
  sent: PassDir | null;
  drag: boolean;
  covered: boolean;
  /** über den Rand gerollt */
  out: boolean;
  /** Restzeit (s) des Flugs von der Kiste des Nachbarn hierher */
  fly: number;
}

/** Rüber damit!: Darstellung der Host-Simulation (siehe rt/passSim.ts) */
export const pass: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const n = ids.length;
  const playing = !!ctx.me && ids.includes(ctx.me);
  const meI = playing ? ids.indexOf(ctx.me) : -1;
  const colOf = (i: number) => CHAR_BY_ID[ctx.players[ids[i]].char]?.color ?? '#ffffff';
  const st = new Stage3D(ctx.root, { bg: '#9fdcf7', fov: 42, fog: [30, 70], shadow: 9 });
  const sc = st.scene;
  const lawn = mesh(new THREE.BoxGeometry(80, 1, 80), '#86cc6a', false);
  lawn.position.y = -0.62;
  sc.add(lawn);
  const deck = mesh(new THREE.BoxGeometry(11, 0.12, 13), '#dfe7ee');
  deck.position.set(0, -0.08, -1);
  sc.add(deck);
  for (let k = -5; k <= 5; k++) {
    const gap = mesh(new THREE.BoxGeometry(0.04, 0.13, 13), '#c3d0db', false);
    gap.position.set(k, -0.075, -1);
    sc.add(gap);
  }
  const fx = new Particles();
  sc.add(fx.group);

  const geos = [
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
    new THREE.ConeGeometry(0.56, 0.86, 4),
    new THREE.SphereGeometry(0.45, 18, 12),
    new THREE.CylinderGeometry(0.33, 0.33, 0.8, 16),
  ];
  const shapeMesh = (shape: number) => {
    const spin = new THREE.Group();
    spin.add(mesh(geos[shape % 4], colOf(shape)));
    const g = new THREE.Group();
    g.add(spin);
    return { g, spin };
  };
  /** Form als Zeichen: leicht gekippt, damit man sie gut erkennt */
  const icon = (shape: number, scale: number) => {
    const s = shapeMesh(shape);
    s.spin.rotation.set(shape === 3 ? 0.4 : 0.35, 0.6, shape === 3 ? 1 : 0);
    s.g.scale.setScalar(scale);
    return s.g;
  };

  const glass = new THREE.MeshLambertMaterial({ color: '#dff4ff', transparent: true, opacity: 0.28, depthWrite: false });
  const buildBox = (i: number, x: number, z: number, scale: number, own: boolean) => {
    const g = new THREE.Group();
    const T = 0.12;
    const floor = mesh(new THREE.BoxGeometry(W * 2 + T * 2, 0.1, D * 2 + T * 2), '#e3cda0');
    floor.position.y = -0.03;
    g.add(floor);
    for (const s of [-1, 1]) {
      const side = mesh(new THREE.BoxGeometry(T, H, D * 2), '#f1dfb8');
      side.position.set(s * (W + T / 2), H / 2, 0);
      const rim = mesh(new THREE.BoxGeometry(T * 1.8, 0.12, D * 2 + T * 3), colOf(i), false);
      rim.position.set(s * (W + T / 2), H, 0);
      const rail = mesh(new THREE.BoxGeometry(W * 2 + T * 3, 0.12, T * 1.8), colOf(i), false);
      rail.position.set(0, H, s * (D + T / 2));
      g.add(side, rim, rail);
    }
    const back = mesh(new THREE.BoxGeometry(W * 2 + T * 2, H, T), '#f1dfb8');
    back.position.set(0, H / 2, -D - T / 2);
    // Vorne Glas: Man sieht, was unten verschüttet liegt
    const front = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + T * 2, H, T), glass);
    front.position.set(0, H / 2, D + T / 2);
    front.renderOrder = 5;
    g.add(back, front);
    let fig: THREE.Group | null = null;
    if (!own) {
      // Wer spielt hier, und was sammelt er?
      const f = figure(ctx.players[ids[i]].char, 1.5);
      f.g.position.set(-0.8, 0, -D - 1.3);
      fig = f.body;
      const want = icon(i, 1.35);
      want.position.set(1, 1.9, -D - 1.2);
      g.add(f.g, want);
    }
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    sc.add(g);
    return { i, g, fig, hop: 0, items: new Map<number, Item>() };
  };

  const boxes: ReturnType<typeof buildBox>[] = [];
  if (playing) {
    boxes.push(buildBox(meI, 0, OWN_Z, 1, true));
    const L = passNeighbor(meI, 0, n);
    const Rt = passNeighbor(meI, 1, n);
    const rest = ids.map((_, k) => k).filter((k) => k !== meI && k !== L && k !== Rt);
    boxes.push(buildBox(L, -2.35, BACK_Z + 0.5, 0.5, false));
    if (Rt !== L) boxes.push(buildBox(Rt, 2.35, BACK_Z + 0.5, 0.5, false));
    rest.forEach((k) => boxes.push(buildBox(k, 0, BACK_Z + 0.1, 0.5, false)));
    // Ausgänge links und rechts: Farbe und Form des Nachbarn, bei dem es landet
    for (const [sx, to] of [[-1, L], [1, Rt]] as const) {
      const g = new THREE.Group();
      const board = mesh(new THREE.BoxGeometry(0.85, 0.14, D * 2), colOf(to));
      board.rotation.z = sx * 0.35;
      board.position.y = 0.75;
      const post = mesh(new THREE.BoxGeometry(0.2, 0.8, 0.2), '#a8743f');
      post.position.y = 0.35;
      const ic = icon(to, 0.72);
      ic.position.set(0, 1.35, -0.55);
      const arrow = textSprite(sx < 0 ? '◀' : '▶', { size: 60, scale: 0.7, color: '#ffffff' });
      arrow.position.set(0, 1.05, 0.55);
      g.add(board, post, ic, arrow);
      g.position.set(sx * (W + 0.68), 0, OWN_Z);
      sc.add(g);
    }
    // Vorne der Punktbereich für die eigene Form
    const tray = mesh(new THREE.BoxGeometry(W * 2, 0.2, 1.3), colOf(meI));
    tray.position.set(0, 0.06, CHUTE_Z);
    const plate = mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.06, 28), '#ffffff', false);
    plate.position.set(0, 0.19, CHUTE_Z);
    const ic = icon(meI, 0.9);
    ic.position.set(0, 0.6, CHUTE_Z);
    sc.add(tray, plate, ic);
    for (const x of [-1.15, 1.15]) {
      const a = textSprite('▼', { size: 60, scale: 0.65, color: '#ffffff' });
      a.position.set(x, 0.35, CHUTE_Z);
      sc.add(a);
    }
  } else {
    // Zuschauer sehen alle Kisten gleich groß
    ids.forEach((_, k) => {
      const last = n % 2 === 1 && k === n - 1;
      boxes.push(buildBox(k, last ? 0 : k % 2 ? 2.3 : -2.3, k < 2 ? -2.6 : 2.2, 0.95, false));
    });
  }

  st.fit((aspect) => {
    const d = playing ? st.fitDistance(6.3, aspect < 0.8 ? 10 : 9.4) : st.fitDistance(9, 9.5);
    st.camera.position.set(0, d * 0.82, -0.4 + d * 0.6);
    st.camera.lookAt(0, 0, playing ? -0.55 : -0.9);
  });

  st.hud.innerHTML = `<div style="width:100%"><div class="rtchips"></div><div class="hudrow"><span></span><span class="hudpill" data-time></span></div></div>`;
  const chips = rtChips(ctx, st.hud.querySelector<HTMLElement>('.rtchips')!);
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;

  // ---------- Steuerung: Teil anfassen und wischen (auch mit mehreren Fingern) ----------
  const own = playing ? boxes[0] : null;
  const drags = new Map<number, { item: Item; sx: number; sy: number }>();
  const queue: { seq: number; dir: PassDir; item: Item }[] = [];
  let seq = -1;
  let live = false;
  const send = () => {
    const a = queue[0];
    if (a) ctx.rt.input(passInput(a.item.id, a.dir, a.seq));
  };
  const v = new THREE.Vector3();
  const screen = (x: number, y: number, z: number) => {
    const b = st.canvas.getBoundingClientRect();
    v.set(x, y, z).project(st.camera);
    return [b.left + ((v.x + 1) / 2) * b.width, b.top + ((1 - v.y) / 2) * b.height];
  };
  /** Bildschirm-Pixel pro Welteinheit auf Höhe der eigenen Kiste */
  const pxPerUnit = () => Math.max(1, screen(1, 1, OWN_Z)[0] - screen(0, 1, OWN_Z)[0]);
  const onDown = (e: PointerEvent) => {
    if (!own || !live || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    const u = pxPerUnit();
    let best: Item | null = null;
    let bd = u * 0.75;
    let under: Item | null = null;
    for (const it of own.items.values()) {
      if (it.sent !== null || it.drag) continue;
      const p = it.g.position;
      const [x, y] = screen(p.x, p.y, OWN_Z + p.z);
      const d = Math.hypot(x - e.clientX, y - e.clientY);
      if (it.covered) {
        if (d < u * 0.45) under = it;
      } else if (d < bd) [bd, best] = [d, it];
    }
    if (!best) {
      // Verschüttet: erst freiräumen
      if (under) {
        sfx.bad();
        under.oy = 0.12;
      }
      return;
    }
    best.drag = true;
    drags.set(e.pointerId, { item: best, sx: e.clientX, sy: e.clientY });
  };
  const onMove = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    e.preventDefault();
    const u = pxPerUnit();
    d.item.ox = (e.clientX - d.sx) / u;
    d.item.oz = ((e.clientY - d.sy) / u) * 1.15;
  };
  const onUp = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    drags.delete(e.pointerId);
    d.item.drag = false;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (e.type === 'pointercancel' || !live || seq < 0 || Math.hypot(dx, dy) < 26 || own!.items.get(d.item.id) !== d.item) return;
    const side = Math.abs(dx) > Math.abs(dy);
    // Nach oben geht nichts: das Teil fällt zurück
    if (!side && dy < 0) return;
    const dir: PassDir = side ? (dx < 0 ? 0 : 1) : 2;
    if (dir === 2 && d.item.shape !== meI) {
      // passt nicht in den eigenen Punktbereich
      sfx.bad();
      vibrate(40);
      return;
    }
    d.item.sent = dir;
    seq = (seq % 15) + 1;
    queue.push({ seq, dir, item: d.item });
    sfx.tap();
    vibrate(10);
    send();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (playing) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  }
  // Wiederholen, bis der Host die Aktion bestätigt hat
  const iv = setInterval(send, 60);

  const counts = ids.map(() => 0);
  let lastOver = 0;
  /** Eingesammelte Teile der anderen, die noch kurz nach vorn aus der Kiste fliegen */
  const ghosts: { g: THREE.Group; box: (typeof boxes)[number]; t: number }[] = [];
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const snap = buf[buf.length - 1].s;
    live = snap.t >= 0 && snap.t < PASS.duration;
    const all = passBoxes(snap.w, n);
    if (playing) {
      const ack = snap.p[ctx.me]?.[1] ?? 0;
      if (seq < 0) seq = ack;
      if (queue.length && queue[0].seq === ack) {
        const a = queue.shift()!;
        // Teil liegt immer noch da: Es wurde inzwischen verschüttet
        if (all[meI].some((c) => c.id === a.item.id) && own!.items.get(a.item.id) === a.item) {
          a.item.sent = null;
          sfx.bad();
        }
        send();
      }
    }
    for (const b of boxes) {
      const mine = b === own;
      const list = all[b.i];
      const seen = new Set<number>();
      for (const c of list) {
        seen.add(c.id);
        let it = b.items.get(c.id);
        if (it && it.shape !== c.shape) {
          b.g.remove(it.g);
          it = undefined;
        }
        if (!it) {
          const { g, spin } = shapeMesh(c.shape);
          b.g.add(g);
          spin.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
          it = { g, spin, id: c.id, shape: c.shape, ox: 0, oy: 0, oz: 0, sent: null, drag: false, covered: false, out: false, fly: 0 };
          const src = c.from ? boxes.find((o) => o.i === passNeighbor(b.i, c.from === 1 ? 0 : 1, n)) : undefined;
          if (src) {
            // Vom Nachbarn: fliegt sichtbar aus dessen Kiste herüber
            const k = b.g.scale.x;
            it.ox = (src.g.position.x - b.g.position.x) / k - c.x;
            it.oz = (src.g.position.z - b.g.position.z) / k - c.z;
            it.fly = 0.55;
            src.hop = 0.35;
          }
          g.position.set(c.x + it.ox, c.y, c.z + it.oz);
          b.items.set(c.id, it);
          if (mine && c.from && live) {
            sfx.step();
            vibrate(15);
          }
        }
        it.out = c.out;
        it.fly = Math.max(0, it.fly - dt);
        it.covered = mine && isCovered(c, list);
        if (it.sent !== null) {
          const [gx, gz] = it.sent === 2 ? [-c.x, CHUTE_Z - OWN_Z - c.z] : [it.sent ? 5 : -5, -1.5];
          it.ox += (gx - it.ox) * Math.min(1, dt * 9);
          it.oz += (gz - it.oz) * Math.min(1, dt * 9);
          it.oy += ((it.sent === 2 ? 0.3 : 1.2) - it.oy) * Math.min(1, dt * 9);
        } else if (it.drag) it.oy += (Math.max(0, H + 0.6 - c.y) - it.oy) * Math.min(1, dt * 14);
        else {
          const k = Math.min(1, dt * (it.fly > 0 ? 6 : 11));
          it.ox -= it.ox * k;
          it.oy -= it.oy * k;
          it.oz -= it.oz * k;
        }
        // Weich zum neuesten Stand; beim Rollen dreht sich das Teil mit
        const p = it.g.position;
        const k = 1 - Math.exp(-dt * 22);
        const [px, pz] = [p.x, p.z];
        p.set(p.x + (c.x + it.ox - p.x) * k, p.y + (c.y + it.oy - p.y) * k, p.z + (c.z + it.oz - p.z) * k);
        if (!it.drag && it.sent === null) {
          it.spin.rotation.x += ((p.z - pz) / R) * 0.7;
          it.spin.rotation.z -= ((p.x - px) / R) * 0.7;
        }
        const big = it.drag ? 1.15 : 1;
        it.g.scale.setScalar(it.g.scale.x + (big - it.g.scale.x) * Math.min(1, dt * 14));
        if (mine && c.out && t - lastOver > 0.5) {
          // Kiste läuft über
          lastOver = t;
          sfx.minus();
          vibrate(30);
        }
      }
      const got = snap.p[ids[b.i]][0];
      for (const [id, it] of b.items)
        if (!seen.has(id)) {
          b.items.delete(id);
          // Ein anderer hat seine Form eingesammelt: nach vorn herausfliegen lassen
          if (!mine && got > counts[b.i] && it.shape === b.i && !it.out) {
            b.hop = 0.35;
            ghosts.push({ g: it.g, box: b, t: 0 });
          } else b.g.remove(it.g);
        }
      b.hop = Math.max(0, b.hop - dt);
      if (b.fig) b.fig.position.y = Math.sin((b.hop / 0.35) * Math.PI) * 0.35;
      if (got > counts[b.i]) {
        if (mine) {
          fx.burst(v.set(0, 0.6, CHUTE_Z), ['#ffd166', '#ffffff', colOf(meI)], 14, 3.5, 7);
          sfx.good();
        }
        counts[b.i] = got;
      }
    }
    for (let k = ghosts.length - 1; k >= 0; k--) {
      const o = ghosts[k];
      o.t += dt / 0.4;
      const e = 1 - Math.exp(-dt * 12);
      const p = o.g.position;
      p.set(p.x * (1 - e), p.y + (0.5 + Math.sin(Math.min(1, o.t) * Math.PI) * 1.4 - p.y) * e, p.z + (D + 1.1 - p.z) * e);
      if (o.t < 1) continue;
      fx.burst(o.g.getWorldPosition(v), ['#ffd166', '#ffffff', colOf(o.box.i)], 8, 2.5, 6);
      o.box.g.remove(o.g);
      ghosts.splice(k, 1);
    }
    chips((id) => {
      const c = snap.p[id]?.[0] ?? 0;
      return `${c} ${c === 1 ? 'Punkt' : 'Punkte'}`;
    });
    timeEl.textContent = snap.t >= 0 ? String(Math.max(0, Math.ceil((PASS.duration - snap.t) / 1000))) : '';
  });

  return {
    stop() {
      clearInterval(iv);
      ctx.root.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
  };
};
