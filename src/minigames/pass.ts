import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { figure } from './kit3d';
import { PASS, passCell, passInput, passNeighbor, type PassDir } from './rt/passSim';
import { rtChips } from './rtChips';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const CW = 1.35;
const CD = 1.6;
const ROWS = PASS.slots / PASS.cols;
const slotX = (k: number) => ((k % PASS.cols) - (PASS.cols - 1) / 2) * CW;
const slotZ = (k: number) => (Math.floor(k / PASS.cols) - (ROWS - 1) / 2) * CD;

/** Die vier Formen, leicht gekippt, damit man sie von oben auseinanderhält */
function shapeMesh(shape: number, color: string) {
  const geo = [
    () => new THREE.BoxGeometry(0.72, 0.72, 0.72),
    () => new THREE.ConeGeometry(0.58, 0.95, 4),
    () => new THREE.SphereGeometry(0.47, 18, 12),
    () => new THREE.CylinderGeometry(0.33, 0.33, 0.95, 18),
  ][shape % 4]();
  const m = mesh(geo, color);
  if (shape % 4 === 0) m.rotation.y = 0.5;
  if (shape % 4 === 1) m.rotation.set(-0.55, 0, 0);
  if (shape % 4 === 3) m.rotation.set(0, 0, 1.15);
  const g = new THREE.Group();
  m.position.y = 0.5;
  g.add(m);
  return g;
}

interface Item {
  g: THREE.Group;
  shape: number;
  /** Abstand zum Platz (fliegt herein, folgt dem Finger, fliegt hinaus) */
  ox: number;
  oz: number;
  /** schon losgeschickt, Host hat noch nicht geantwortet */
  sent: PassDir | null;
  drag: boolean;
}

/** Rüber damit!: Darstellung der Host-Simulation (siehe rt/passSim.ts) */
export const pass: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const n = ids.length;
  const playing = !!ctx.me && ids.includes(ctx.me);
  const meI = playing ? ids.indexOf(ctx.me) : -1;
  const colOf = (i: number) => CHAR_BY_ID[ctx.players[ids[i]].char]?.color ?? '#ffffff';
  const st = new Stage3D(ctx.root, { bg: '#8fd3f4', fov: 36, shadow: 8 });
  const sc = st.scene;
  const ground = mesh(new THREE.PlaneGeometry(60, 60), '#7cc7ea', false);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  sc.add(ground);
  const fx = new Particles();
  sc.add(fx.group);

  const buildBoard = (i: number, x: number, z: number, scale: number, own: boolean) => {
    const g = new THREE.Group();
    const w = PASS.cols * CW + 0.1;
    const d = ROWS * CD + 0.1;
    const frame = mesh(new THREE.BoxGeometry(w + 0.24, 0.3, d + 0.24), colOf(i));
    frame.position.y = -0.17;
    const alarm = mesh(new THREE.BoxGeometry(w + 0.5, 0.28, d + 0.5), '#ff3b5c', false);
    alarm.position.y = -0.2;
    alarm.visible = false;
    const top = mesh(new THREE.BoxGeometry(w, 0.1, d), '#fff8e6');
    top.position.y = -0.03;
    g.add(frame, alarm, top);
    for (let k = 0; k < PASS.slots; k++) {
      const c = mesh(new THREE.BoxGeometry(CW - 0.16, 0.04, CD - 0.16), '#f0e2bd', false);
      c.position.set(slotX(k), 0.03, slotZ(k));
      g.add(c);
    }
    if (!own) {
      // Wer spielt hier, und was sammelt er?
      const f = figure(ctx.players[ids[i]].char, 1.1);
      f.g.position.set(-0.75, 0, -d / 2 - 1.05);
      const want = shapeMesh(i, colOf(i));
      want.scale.setScalar(1.25);
      want.position.set(0.95, 0, -d / 2 - 0.95);
      g.add(f.g, want);
    }
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    sc.add(g);
    return { i, g, alarm, items: Array<Item | null>(PASS.slots).fill(null) };
  };

  // Eigenes Feld groß, darüber klein die anderen (links und rechts die Nachbarn). Zuschauer sehen alle gleich groß.
  const OWN_Z = 1.7;
  const boards: ReturnType<typeof buildBoard>[] = [];
  const sides: { to: number; g: THREE.Group; wall: THREE.Mesh; grey: THREE.Mesh }[] = [];
  let chute: THREE.Group | null = null;
  if (playing) {
    boards.push(buildBoard(meI, 0, OWN_Z, 1, true));
    const L = passNeighbor(meI, 0, n);
    const R = passNeighbor(meI, 1, n);
    const rest = ids.map((_, k) => k).filter((k) => k !== meI && k !== L && k !== R);
    boards.push(buildBoard(L, -1.95, -2.55, 0.4, false));
    if (R !== L) boards.push(buildBoard(R, 1.95, -2.55, 0.4, false));
    rest.forEach((k) => boards.push(buildBoard(k, 0, -2.55, 0.4, false)));
    // Ausgänge links und rechts: Farbe und Form des Nachbarn, dem man etwas zuschiebt
    for (const [sx, to] of [[-1, L], [1, R]] as const) {
      const g = new THREE.Group();
      const wall = mesh(new THREE.BoxGeometry(0.72, 0.2, ROWS * CD), colOf(to));
      wall.position.y = -0.1;
      const grey = mesh(new THREE.BoxGeometry(0.72, 0.22, ROWS * CD), '#8d93a8', false);
      grey.position.y = -0.09;
      grey.visible = false;
      const icon = shapeMesh(to, colOf(to));
      icon.scale.setScalar(0.62);
      const plate = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 20), '#ffffff', false);
      plate.position.set(0, 0.03, -0.5);
      icon.position.set(0, 0.02, -0.5);
      const arrow = textSprite(sx < 0 ? '◀' : '▶', { size: 60, scale: 0.6, color: '#ffffff' });
      arrow.position.set(0, 0.2, 0.55);
      g.add(wall, grey, plate, icon, arrow);
      g.position.set(sx * 2.68, 0, OWN_Z);
      sc.add(g);
      sides.push({ to, g, wall, grey });
    }
    // Trichter unten für die eigene Form
    chute = new THREE.Group();
    const tray = mesh(new THREE.BoxGeometry(PASS.cols * CW, 0.2, 0.95), colOf(meI));
    tray.position.y = -0.1;
    const plate = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24), '#ffffff', false);
    plate.position.y = 0.03;
    const icon = shapeMesh(meI, colOf(meI));
    icon.scale.setScalar(0.75);
    chute.add(tray, plate, icon);
    for (const x of [-1.25, 1.25]) {
      const a = textSprite('▼', { size: 60, scale: 0.55, color: '#ffffff' });
      a.position.set(x, 0.2, 0);
      chute.add(a);
    }
    chute.position.set(0, 0, OWN_Z + CD + 0.75);
    sc.add(chute);
  } else {
    ids.forEach((_, k) => {
      const row = Math.floor(k / 2);
      const last = n % 2 === 1 && k === n - 1;
      boards.push(buildBoard(k, last ? 0 : k % 2 ? 1.75 : -1.75, row ? 2.9 : -1.3, 0.72, false));
    });
  }

  st.fit(() => {
    const d = st.fitDistance(playing ? 6.8 : 7.2, playing ? 10 : 9.6);
    st.camera.position.set(0, d * 0.93, d * 0.36);
    st.camera.lookAt(0, 0, playing ? 0.05 : 0);
  });

  st.hud.innerHTML = `<div style="width:100%"><div class="rtchips"></div><div class="hudrow"><span></span><span class="hudpill" data-time></span></div></div>`;
  const chips = rtChips(ctx, st.hud.querySelector<HTMLElement>('.rtchips')!);
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;

  // ---------- Steuerung: Teil anfassen und wischen (auch mit mehreren Fingern) ----------
  const own = playing ? boards[0] : null;
  const drags = new Map<number, { slot: number; item: Item; sx: number; sy: number }>();
  const queue: { seq: number; slot: number; dir: PassDir; item: Item }[] = [];
  let seq = -1;
  let live = false;
  const send = () => {
    const q = queue[0];
    if (q) ctx.rt.input(passInput(q.slot, q.dir, q.seq));
  };
  const v = new THREE.Vector3();
  const screen = (x: number, z: number) => {
    const r = st.canvas.getBoundingClientRect();
    v.set(x, 0.4, z).project(st.camera);
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  };
  /** Bildschirm-Pixel pro Welteinheit auf dem eigenen Feld */
  const pxPerUnit = () => Math.max(1, screen(1, OWN_Z)[0] - screen(0, OWN_Z)[0]);
  const onDown = (e: PointerEvent) => {
    if (!own || !live || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    let best = -1;
    let bd = pxPerUnit() * 0.95;
    own.items.forEach((it, k) => {
      if (!it || it.sent !== null || it.drag) return;
      const [x, y] = screen(slotX(k), OWN_Z + slotZ(k));
      const d = Math.hypot(x - e.clientX, y - e.clientY);
      if (d < bd) [bd, best] = [d, k];
    });
    if (best < 0) return;
    const item = own.items[best]!;
    item.drag = true;
    drags.set(e.pointerId, { slot: best, item, sx: e.clientX, sy: e.clientY });
  };
  const onMove = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    e.preventDefault();
    const u = pxPerUnit();
    d.item.ox = (e.clientX - d.sx) / u;
    d.item.oz = (e.clientY - d.sy) / u;
  };
  const onUp = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    drags.delete(e.pointerId);
    d.item.drag = false;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (e.type === 'pointercancel' || !live || seq < 0 || Math.hypot(dx, dy) < 26 || own!.items[d.slot] !== d.item) return;
    const side = Math.abs(dx) > Math.abs(dy);
    // Nach oben geht nichts: das Teil rutscht zurück
    if (!side && dy < 0) return;
    const dir: PassDir = side ? (dx < 0 ? 0 : 1) : 2;
    if (dir === 2 && d.item.shape !== meI) {
      // passt nicht in den eigenen Trichter
      sfx.bad();
      vibrate(40);
      return;
    }
    d.item.sent = dir;
    seq = (seq % 15) + 1;
    queue.push({ seq, slot: d.slot, dir, item: d.item });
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
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const snap = buf[buf.length - 1].s;
    live = snap.t >= 0;
    if (playing) {
      const ack = snap.p[ctx.me]?.[1] ?? 0;
      if (seq < 0) seq = ack;
      if (queue.length && queue[0].seq === ack) {
        const q = queue.shift()!;
        // Teil liegt immer noch da: abgeprallt, weil das Feld des Nachbarn voll ist
        if (snap.w[meI * PASS.slots + q.slot] && own!.items[q.slot] === q.item) {
          q.item.sent = null;
          sfx.bad();
          vibrate([30, 30, 30]);
        }
        send();
      }
    }
    for (const b of boards) {
      const mine = b === own;
      for (let k = 0; k < PASS.slots; k++) {
        const c = passCell(snap.w[b.i * PASS.slots + k]);
        let it = b.items[k];
        if (it && (!c || c.shape !== it.shape)) {
          // eigenes Teil zerbröselt (nicht weggeschoben)
          if (mine && it.sent === null) fx.burst(v.set(slotX(k), 0.4, OWN_Z + slotZ(k)), ['#c9b98c', '#e6dab4'], 8, 2, 6);
          b.g.remove(it.g);
          it = b.items[k] = null;
        }
        if (!c) continue;
        if (!it) {
          const g = shapeMesh(c.shape, colOf(c.shape));
          b.g.add(g);
          // Vom Nachbarn kommt es von der Seite herein, sonst ploppt es auf
          it = b.items[k] = { g, shape: c.shape, ox: c.from === 1 ? -3 : c.from === 2 ? 3 : 0, oz: 0, sent: null, drag: false };
          g.scale.setScalar(c.from ? 1 : 0.05);
          if (mine && c.from && live) {
            sfx.step();
            vibrate(15);
          }
        }
        if (it.sent !== null) {
          const [gx, gz] = it.sent === 2 ? [-slotX(k), 5] : [it.sent ? 5 : -5, 0];
          it.ox += (gx - it.ox) * Math.min(1, dt * 9);
          it.oz += (gz - it.oz) * Math.min(1, dt * 9);
        } else if (!it.drag) {
          it.ox -= it.ox * Math.min(1, dt * 11);
          it.oz -= it.oz * Math.min(1, dt * 11);
        }
        // Kurz vor dem Zerbröseln zittert und schrumpft es
        const old = c.life < 3 ? 0.72 + Math.sin(t * 22) * 0.08 : 1;
        const s = it.g.scale.x + ((it.drag ? 1.2 : old) - it.g.scale.x) * Math.min(1, dt * 14);
        it.g.scale.setScalar(s);
        // Eigene Form hüpft leicht: „nimm mich“
        const hop = mine && c.shape === meI ? Math.abs(Math.sin(t * 5 + k)) * 0.16 : 0;
        it.g.position.set(slotX(k) + it.ox, (it.drag ? 0.5 : 0) + hop, slotZ(k) + it.oz);
      }
      const got = snap.p[ids[b.i]][0];
      if (got > counts[b.i]) {
        if (mine) {
          fx.burst(v.set(0, 0.4, OWN_Z + CD + 0.75), ['#ffd166', '#ffffff', colOf(meI)], 14, 3.5, 7);
          sfx.good();
        }
        counts[b.i] = got;
      }
      b.alarm.visible = snap.p[ids[b.i]][2] === 1 && Math.sin(t * 9) > -0.4;
    }
    // Nachbar voll: sein Ausgang ist grau, dort prallt alles ab
    for (const s of sides) s.grey.visible = snap.p[ids[s.to]][2] === 1;
    chips((id) => `${snap.p[id]?.[0] ?? 0} / ${PASS.goal}`);
    timeEl.textContent = live ? String(Math.max(0, Math.ceil((PASS.duration - snap.t) / 1000))) : '';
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
