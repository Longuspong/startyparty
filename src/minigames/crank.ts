import * as THREE from 'three';
import { makeRng } from '../core/rng';
import type { CharId } from '../core/types';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { workPanel } from './crankWork';
import { sampleSnap } from './rt/interp';
import { CRANK, crankCourse, encodeWork } from './rt/crankSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const TEAM_COL = ['#3a86ff', '#ef476f'];
const TEAM_NAME = ['Blau', 'Rot'];
/** Volle Fahrt bei so vielen Umdrehungen pro Sekunde */
const FULL_RPS = 1.7;

/** Kurbel-Express: Darstellung der Host-Simulation (siehe rt/crankSim.ts) */
export const crank: MgStart = (ctx) => {
  const course = crankCourse(makeRng(ctx.seed), ctx.teams);
  const { obs } = course;
  const nT = ctx.teams.length;
  const myTeam = ctx.teams.findIndex((t) => t.includes(ctx.me));
  const amDriver = myTeam >= 0 && course.drivers[myTeam] === ctx.me;
  const laneX = (team: number) => (team === 0 ? -CRANK.lane : CRANK.lane);

  const st = new Stage3D(ctx.root, { bg: '#bfe6ff', fog: [30, 70], shadow: 12 });
  const sc = st.scene;
  const fx = new Particles();
  sc.add(fx.group);

  // Gelände und Bahnen
  const grass = mesh(new THREE.BoxGeometry(30, 0.4, CRANK.len + 40), '#7cc464');
  grass.position.set(0, -0.35, -CRANK.len / 2);
  sc.add(grass);
  for (let tm = 0; tm < nT; tm++) {
    const lane = mesh(new THREE.BoxGeometry(CRANK.half * 2 + 0.4, 0.3, CRANK.len + 12), '#d9b77e', false);
    lane.position.set(laneX(tm), -0.12, -CRANK.len / 2);
    sc.add(lane);
    for (let z = 4; z > -CRANK.len - 6; z -= 4) {
      for (const side of [-1, 1]) {
        const post = mesh(new THREE.BoxGeometry(0.12, 0.5, 0.12), '#8a5a33');
        post.position.set(laneX(tm) + side * (CRANK.half + 0.3), 0.2, z);
        sc.add(post);
      }
    }
  }
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1;
    const tree = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 5), '#7a5234');
    trunk.position.y = 0.3;
    const top = mesh(new THREE.ConeGeometry(0.8, 1.8, 7), i % 3 ? '#2f7d5a' : '#3a9468');
    top.position.y = 1.4;
    tree.add(trunk, top);
    tree.position.set(side * (6.5 + (i % 4) * 1.3), 0, 6 - i * 6.3);
    sc.add(tree);
  }
  // Ziel
  const arch = new THREE.Group();
  for (const x of [-5, 5]) {
    const p = mesh(new THREE.BoxGeometry(0.3, 3.2, 0.3), '#ffffff');
    p.position.set(x, 1.6, 0);
    arch.add(p);
  }
  const banner = textSprite('ZIEL', { size: 80, bg: '#ffd166', scale: 1.1 });
  banner.position.set(0, 3.2, 0);
  arch.add(banner);
  const line = mesh(new THREE.BoxGeometry(10, 0.05, 0.5), '#ffffff', false);
  line.position.y = 0.05;
  arch.add(line);
  arch.position.z = -CRANK.len - 1.2;
  sc.add(arch);

  // Hindernisse (pro Team eine eigene Reihe, gleiche Lage)
  type ObsView = { g: THREE.Group; parts: THREE.Object3D[]; last: number };
  const obsViews: ObsView[][] = [];
  for (let tm = 0; tm < nT; tm++) {
    const row: ObsView[] = [];
    for (const o of obs) {
      const g = new THREE.Group();
      const parts: THREE.Object3D[] = [];
      if (o.kind === 'rock') {
        // Felsbrocken aus drei Teilen, die nacheinander wegplatzen
        for (let k = 0; k < 3; k++) {
          const m = mesh(new THREE.DodecahedronGeometry(0.62 - k * 0.1, 0), k % 2 ? '#8d8a99' : '#a3a0b0');
          m.position.set((k - 1) * 0.38, 0.45 - k * 0.05, (k % 2) * 0.18);
          m.rotation.set(k, k * 2, 0);
          g.add(m);
          parts.push(m);
        }
        g.position.set(laneX(tm) + o.x, 0, o.z);
      } else if (o.kind === 'mound') {
        // Erdhaufen, der Schaufel für Schaufel kleiner wird
        const m = mesh(new THREE.SphereGeometry(0.95, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#8a5a33');
        m.scale.set(1.15, 0.75, 0.8);
        g.add(m);
        parts.push(m);
        const top = mesh(new THREE.DodecahedronGeometry(0.22, 0), '#6e4526');
        top.position.set(0.25, 0.62, 0.1);
        m.add(top);
        g.position.set(laneX(tm) + o.x, 0, o.z);
      } else {
        const water = mesh(new THREE.BoxGeometry(CRANK.half * 2 + 0.4, 0.32, 1.0), '#3f8fd0', false);
        water.position.y = -0.1;
        g.add(water);
        for (let k = 0; k < 3; k++) {
          const plank = mesh(new THREE.BoxGeometry(0.78, 0.1, 1.35), '#b07a45');
          plank.position.set((k - 1) * 0.85, 0.06, 0);
          plank.visible = false;
          g.add(plank);
          parts.push(plank);
        }
        g.position.set(laneX(tm), 0, o.z);
      }
      sc.add(g);
      row.push({ g, parts, last: 0 });
    }
    obsViews.push(row);
  }

  // Wagen und Bauarbeiter
  const charOf = (id: string): CharId => (ctx.players[id]?.char as CharId) ?? 'penguin';
  const tag = (id: string, extra: string) => {
    const isMe = id === ctx.me;
    const sp = textSprite(isMe ? `DU · ${extra}` : extra, { size: 42, bg: isMe ? '#ffd166' : '#ffffff', scale: 0.32 });
    return sp;
  };
  const carts = new Map<string, { g: THREE.Group; wheels: THREE.Mesh[]; rotor: THREE.Group; body: THREE.Group; team: number; bump: number; roll: number }>();
  course.drivers.forEach((id, tm) => {
    const g = new THREE.Group();
    const base = mesh(new THREE.BoxGeometry(1.5, 0.45, 2.0), TEAM_COL[tm]);
    base.position.y = 0.55;
    const rim = mesh(new THREE.BoxGeometry(1.6, 0.12, 2.1), '#ffffff', false);
    rim.position.y = 0.82;
    g.add(base, rim);
    const wheels: THREE.Mesh[] = [];
    for (const [x, z] of [[-0.8, -0.65], [0.8, -0.65], [-0.8, 0.65], [0.8, 0.65]]) {
      const w = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 10), '#2b2340');
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.32, z);
      g.add(w);
      wheels.push(w);
    }
    // Kurbelrad vorne auf dem Wagen
    const rotor = new THREE.Group();
    const ring = mesh(new THREE.TorusGeometry(0.45, 0.06, 6, 18), '#ffd166', false);
    rotor.add(ring);
    for (let k = 0; k < 3; k++) {
      const sp = mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), '#ffd166', false);
      sp.rotation.z = (k / 3) * Math.PI;
      rotor.add(sp);
    }
    const handle = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 6), '#ef476f', false);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0.45, 0, 0.18);
    rotor.add(handle);
    rotor.rotation.y = Math.PI / 2;
    rotor.position.set(0, 1.45, -0.55);
    const axle = mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), '#8a5a33', false);
    axle.position.set(0, 1.1, -0.55);
    g.add(rotor, axle);
    const body = buildChar(charOf(id));
    body.scale.setScalar(0.6);
    body.position.set(0, 0.88, 0.3);
    body.rotation.y = Math.PI;
    g.add(body);
    const t = tag(id, ctx.players[id]?.name ?? 'Kurbler');
    t.position.set(0, 2.3, 0.3);
    g.add(t);
    sc.add(g);
    carts.set(id, { g, wheels, rotor, body, team: tm, bump: 0, roll: 0 });
  });
  const workers = new Map<string, { g: THREE.Group; body: THREE.Group; tools: THREE.Group[]; arm: THREE.Group; team: number; hop: number; st: number; act: number; lx: number; lz: number }>();
  ctx.teams.forEach((tmIds, tm) => {
    const ws = [...tmIds.filter((id) => id !== course.drivers[tm]), ...course.helpers[tm]];
    for (const id of ws) {
      const g = new THREE.Group();
      const helper = id.startsWith('_h');
      const body = buildChar(helper ? 'penguin' : charOf(id));
      body.scale.setScalar(helper ? 0.55 : 0.65);
      g.add(body);
      // Werkzeug in der Hand: Hammer (Fels), Brett (Graben), Schaufel (Erde)
      const arm = new THREE.Group();
      arm.position.set(0.32, 0.55, -0.1);
      const hammer = new THREE.Group();
      const hs = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 5), '#8a5a33', false);
      hs.position.y = 0.3;
      const hh = mesh(new THREE.BoxGeometry(0.28, 0.14, 0.14), '#6c6f80', false);
      hh.position.y = 0.62;
      hammer.add(hs, hh);
      const board = new THREE.Group();
      const bb = mesh(new THREE.BoxGeometry(0.22, 0.06, 0.75), '#b07a45', false);
      bb.position.set(0, 0.2, -0.2);
      board.add(bb);
      const shovel = new THREE.Group();
      const ss = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5), '#8a5a33', false);
      ss.position.y = 0.2;
      const sb = mesh(new THREE.BoxGeometry(0.24, 0.3, 0.04), '#9aa0b5', false);
      sb.position.y = -0.25;
      shovel.add(ss, sb);
      const tools = [hammer, board, shovel];
      tools.forEach((tl, k) => (tl.visible = k === 0));
      arm.add(...tools);
      g.add(arm);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 18), new THREE.MeshBasicMaterial({ color: TEAM_COL[tm], side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      g.add(ring);
      const t = tag(id, helper ? 'Helfer' : (ctx.players[id]?.name ?? 'Bauer'));
      t.position.y = 1.55;
      g.add(t);
      sc.add(g);
      workers.set(id, { g, body, tools, arm, team: tm, hop: 0, st: 0, act: 0, lx: 0, lz: 0 });
    }
  });

  // ---------- HUD und Steuerung ----------
  const roleTxt = myTeam < 0 ? 'Zuschauen' : amDriver ? 'Du kurbelst! Kreise mit dem Finger auf dem Rad.' : 'Du baust! Du hüpfst von selbst voraus – räum unten jedes Hindernis weg.';
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>60</span><span class="hudpill" data-prog></span></div><div class="hudmsg">${roleTxt}</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const progEl = st.hud.querySelector<HTMLElement>('[data-prog]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('.hudmsg')!;
  setTimeout(() => (msgEl.hidden = true), 7000);

  const playing = myTeam >= 0;
  // Bauer: Touch-Aufgaben statt Joystick (siehe crankWork.ts)
  let lastWork = 0;
  const work =
    playing && !amDriver
      ? workPanel(ctx.root, (k, n) => {
          lastWork = performance.now();
          ctx.rt.input({ x: encodeWork(k, n), y: 0, b: false });
        })
      : null;

  // Kurbelrad für den Fahrer: Tempo misst das Handy selbst
  let crankUi: HTMLElement | null = null;
  let rate = 0;
  let spin = 0;
  let acc = 0;
  let lastAng: number | null = null;
  let lastSend = 0;
  let sentRate = -1;
  const cleanup: (() => void)[] = [];
  if (playing && amDriver) {
    crankUi = document.createElement('div');
    crankUi.className = 'crankui';
    crankUi.innerHTML = '<div class="crankwheel"><i></i><b></b></div><span>Kreise hier!</span>';
    ctx.root.append(crankUi);
    const wheel = crankUi.querySelector<HTMLElement>('.crankwheel')!;
    const knob = wheel.querySelector('b')!;
    const angAt = (e: PointerEvent) => {
      const r = wheel.getBoundingClientRect();
      return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
    };
    let pid: number | null = null;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      pid = e.pointerId;
      wheel.setPointerCapture(e.pointerId);
      lastAng = angAt(e);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      const a = angAt(e);
      if (lastAng !== null) {
        let d = a - lastAng;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        acc += Math.min(1.5, Math.abs(d));
      }
      lastAng = a;
      knob.style.transform = `rotate(${a}rad)`;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      lastAng = null;
    };
    wheel.addEventListener('pointerdown', down);
    wheel.addEventListener('pointermove', move);
    wheel.addEventListener('pointerup', up);
    wheel.addEventListener('pointercancel', up);
    wheel.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    // Am Computer: Pfeiltasten links/rechts abwechselnd drücken
    let lastKey = '';
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'a' && e.key !== 'd') return;
      e.preventDefault();
      const k = e.key === 'ArrowLeft' || e.key === 'a' ? 'l' : 'r';
      if (k !== lastKey) acc += Math.PI / 2;
      lastKey = k;
    };
    addEventListener('keydown', onKey);
    cleanup.push(() => removeEventListener('keydown', onKey));
  }
  const pushRate = (now: number) => {
    const r = Math.round(rate * 100) / 100;
    if (Math.abs(r - sentRate) > 0.04 || now - lastSend > 250) {
      sentRate = r;
      lastSend = now;
      ctx.rt.input({ x: r, y: 0, b: false });
    }
  };

  // Kamera folgt dem eigenen Wagen (Zuschauer: dem führenden)
  let camZ = 2;
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
    // Bauer: Bild nach oben schieben, weil unten das Arbeitsfeld liegt
    if (work) {
      const w = ctx.root.clientWidth || 1;
      const h = ctx.root.clientHeight || 1;
      st.camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    }
  });
  const lastFin = [0, 0];

  st.start((dt, t) => {
    fx.update(dt);
    const now = performance.now();
    if (crankUi) {
      // gemessene Drehung -> Tempo (weich, fällt ab, wenn man aufhört)
      const w = acc / Math.max(dt, 0.001);
      acc = 0;
      const target = Math.min(1, w / (FULL_RPS * Math.PI * 2));
      rate += (target - rate) * (1 - Math.exp(-dt * (target > rate ? 6 : 3)));
      if (rate < 0.02) rate = 0;
      spin += rate * dt * 12;
      crankUi.querySelector<HTMLElement>('i')!.style.transform = `rotate(${spin}rad)`;
      pushRate(now);
    }
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    // Hindernisse
    for (let tm = 0; tm < nT; tm++) {
      for (let i = 0; i < obs.length; i++) {
        const s = snap.w[nT + tm * obs.length + i] ?? 0;
        const v = obsViews[tm][i];
        const o = obs[i];
        if (o.kind === 'rock') {
          const n = s >= 1.99 ? 3 : Math.floor((s / 2) * 3 + 0.01);
          v.parts.forEach((p, k) => {
            const want = k < n ? 0.01 : 1;
            p.scale.setScalar(Math.max(0.01, p.scale.x + (want - p.scale.x) * Math.min(1, dt * 14)));
            p.visible = p.scale.x > 0.03;
          });
          if (n > v.last) {
            fx.burst(v.g.position.clone().setY(0.6), ['#a3a0b0', '#6c6f80', '#ffffff'], 12, 3, 6);
            if (tm === myTeam) sfx.tap();
          }
          v.last = n;
        } else if (o.kind === 'mound') {
          const n = s >= 1.99 ? 4 : Math.floor((s / 2) * 4 + 0.01);
          const want = n >= 4 ? 0.01 : 1 - n * 0.2;
          const p = v.parts[0];
          p.scale.y = Math.max(0.01, p.scale.y + (want * 0.75 - p.scale.y) * Math.min(1, dt * 10));
          p.scale.x = 1.15 * Math.max(0.3, p.scale.y / 0.75);
          p.visible = p.scale.y > 0.03;
          if (n > v.last) {
            fx.burst(v.g.position.clone().setY(0.5), ['#8a5a33', '#6e4526'], 10, 3, 6);
            if (tm === myTeam) sfx.tap();
          }
          v.last = n;
        } else {
          const n = s >= 1.99 ? 3 : Math.floor((s / 2) * 3 + 0.01);
          v.parts.forEach((p, k) => (p.visible = k < n));
          if (n > v.last && tm === myTeam) n >= 3 ? sfx.good() : sfx.plus();
          v.last = n;
        }
      }
      const fin = snap.w[tm] ?? 0;
      if (fin && !lastFin[tm]) {
        fx.burst(new THREE.Vector3(laneX(tm), 1.5, -CRANK.len), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 40, 5, 6);
        sfx.win();
      }
      lastFin[tm] = fin;
    }
    // Wagen
    let lead = 2;
    let mine = 2;
    for (const [id, c] of carts) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, phase, bump, v] = e;
      c.g.position.set(x, 0, z);
      c.roll += v * dt * 3;
      for (const w of c.wheels) w.rotation.x = -c.roll;
      c.rotor.rotation.z = -phase * 2;
      c.body.rotation.z = Math.sin(phase * 2) * 0.12;
      if (bump && !c.bump) {
        fx.burst(new THREE.Vector3(x, 1, z - 1), ['#ffffff', '#ffd166'], 16, 3, 6);
        sfx.bad();
        if (c.team === myTeam) vibrate([80, 40, 80]);
      }
      c.bump = bump;
      c.g.rotation.z = bump ? Math.sin(t * 40) * 0.06 : 0;
      lead = Math.min(lead, z);
      if (c.team === myTeam) mine = z;
    }
    // Bauarbeiter: hüpfen und arbeiten
    for (const [id, w] of workers) {
      const e = snap.p[id];
      if (!e) continue;
      const [x, z, face, stf, act] = e;
      const st = Math.round(stf);
      const moved = Math.hypot(x - w.lx, z - w.lz);
      w.lx = x;
      w.lz = z;
      w.g.position.set(x, 0, z);
      w.g.rotation.y = face;
      if (moved > 0.002) w.hop += moved * 2.2;
      const hopY = moved > 0.002 ? Math.abs(Math.sin(w.hop)) * 0.55 : 0;
      w.body.position.y += (hopY - w.body.position.y) * Math.min(1, dt * 20);
      if (st) w.tools.forEach((tl, k) => (tl.visible = k === st - 1));
      // Arbeitsbewegung
      if (act > 0.5 && w.act <= 0.5) w.st = 1;
      w.act = act;
      w.st = Math.max(0, w.st - dt * 3.5);
      const swing = Math.sin(w.st * Math.PI);
      if (st === 1) w.arm.rotation.x = -swing * 1.6;
      else if (st === 3) w.arm.rotation.set(0.6 - swing * 1.2, 0, swing * 0.6);
      else if (st === 2) w.arm.rotation.x = -swing * 0.9;
      else w.arm.rotation.x *= 0.85;
      if (swing > 0.9 && st === 3 && Math.random() < 0.5) fx.burst(new THREE.Vector3(x, 0.4, z - 0.5), ['#8a5a33'], 3, 2, 6);
    }
    // Arbeitsfeld des Bauern
    if (work) {
      const meE = snap.p[ctx.me];
      const k = obs.findIndex((_, i) => (snap.w[nT + myTeam * obs.length + i] ?? 0) < 1.99);
      if (k < 0) work.set({ k: -1, msg: 'Alles frei! 🎉 Jetzt nur noch kurbeln, kurbeln, kurbeln!' });
      else if (meE && Math.round(meE[3]) > 0) work.set({ k, kind: obs[k].kind });
      else {
        const far = meE && meE[1] < mine - CRANK.lead + 0.6 && meE[1] > obs[k].z + 2;
        work.set({ k: -1, msg: far ? 'Warte auf den Wagen…<br><small>Dein Kurbler muss aufholen!</small>' : 'Hüpf, hüpf…<br><small>zum nächsten Hindernis</small>' });
      }
      if (now - lastWork > 300) {
        lastWork = now;
        work.resend();
      }
    }
    // HUD
    timeEl.textContent = String(Math.max(0, Math.ceil(60 - snap.t / 1000)));
    progEl.textContent = ctx.teams
      .map((_, tm) => {
        const c = carts.get(course.drivers[tm]);
        const zz = c ? -c.g.position.z : 0;
        return `${TEAM_NAME[tm]} ${snap.w[tm] ? 'im Ziel!' : `${Math.max(0, Math.round(Math.min(CRANK.len, zz)))} m`}`;
      })
      .join(' · ');
    // Kamera
    // Bauer: sich selbst im Blick (der Wagen kommt von hinten), Kurbler: den Wagen und was vor ihm liegt
    let follow = myTeam >= 0 ? mine : lead;
    if (myTeam >= 0 && !amDriver) {
      const me = workers.get(ctx.me);
      if (me) follow = Math.min(mine + 1, me.g.position.z + 4);
    } else if (amDriver) follow = mine + 2.2;
    camZ += (follow - camZ) * (1 - Math.exp(-dt * 3));
    const back = aspect < 0.8 ? 1 + (0.8 - aspect) * 1.1 : 1;
    // Hochkant: die eigene Bahn ganz im Bild, die andere daneben angeschnitten
    const camX = myTeam >= 0 && aspect < 0.8 ? laneX(myTeam) * 0.6 : 0;
    st.camera.position.set(camX, 5.6 * back, camZ + 6.2 * back);
    st.camera.lookAt(camX, 0, camZ - 5.5);
  });

  return {
    stop() {
      work?.destroy();
      if (crankUi) {
        ctx.rt.input({ x: 0, y: 0, b: false });
        crankUi.remove();
      }
      for (const c of cleanup) c();
      st.stop();
    },
    score: () => 0,
  };
};
