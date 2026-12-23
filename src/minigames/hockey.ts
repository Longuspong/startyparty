import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { HOCKEY, clampMallet, worldToInput, zoneOf } from './rt/hockeySim';
import { around } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Luft-Hockey: Darstellung der Host-Simulation (siehe rt/hockeySim.ts) */
export const hockey: MgStart = (ctx) => {
  const H = HOCKEY;
  const st = new Stage3D(ctx.root, { top: 42, bg: '#3d2c5e', shadow: 6 });
  const sc = st.scene;
  const ids = ctx.teams.flat();
  const teamOf = (id: string) => ctx.teams.findIndex((t) => t.includes(id));
  const playing = !!ctx.me && ids.includes(ctx.me);
  const viewer = playing ? ctx.me : ctx.watch && ids.includes(ctx.watch) ? ctx.watch : '';
  const myTeam = viewer ? teamOf(viewer) : 0;
  const solo = ctx.teams.every((t) => t.length === 1);
  const colorOf = (id: string) => (solo ? (CHAR_BY_ID[ctx.players[id].char]?.color ?? '#fff') : teamOf(id) === 0 ? '#3a86ff' : '#ef476f');
  const teamCol = (ti: number) => (solo ? colorOf(ctx.teams[ti][0]) : ti === 0 ? '#3a86ff' : '#ef476f');

  // Boden und Tisch
  around(st, 'neon', H.W + 0.4, H.L + 0.4, { y: -0.8, seed: 5, gap: 0.6, reach: 9 });
  const top = mesh(new THREE.BoxGeometry(H.W * 2, 0.2, H.L * 2), '#22145c');
  top.position.y = -0.1;
  top.receiveShadow = true;
  sc.add(top);
  const body = mesh(new THREE.BoxGeometry(H.W * 2 + 0.5, 0.9, H.L * 2 + 0.5), '#5a3fc0');
  body.position.y = -0.65;
  sc.add(body);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.6, 6), '#1d1b26');
      leg.position.set(sx * (H.W - 0.1), -1.0, sz * (H.L - 0.2));
      sc.add(leg);
    }
  // Linien
  const line = (w: number, d: number, x: number, z: number, col: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: col }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.005, z);
    sc.add(m);
    return m;
  };
  line(H.W * 2, 0.06, 0, 0, '#ff5fa2');
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ff5fa2', side: THREE.DoubleSide });
  const centre = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.68, 40), ringMat);
  centre.rotation.x = -Math.PI / 2;
  centre.position.y = 0.006;
  sc.add(centre);
  for (const ti of [0, 1]) {
    const sg = ti === 0 ? 1 : -1;
    // Torraum
    const crease = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.01, 32, 1, ti === 0 ? Math.PI : 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: teamCol(ti), side: THREE.DoubleSide }),
    );
    crease.rotation.x = -Math.PI / 2;
    crease.position.set(0, 0.006, sg * H.L);
    sc.add(crease);
    line(H.W * 2, 0.04, 0, sg * H.L * 0.5, '#4fa9d6');
    // Banden (mit Torlücke)
    const side = (H.W - H.goalW / 2) / 1;
    for (const sx of [-1, 1]) {
      const rail = mesh(new THREE.BoxGeometry(side, 0.22, 0.2), '#6a4fd6');
      rail.position.set(sx * (H.goalW / 2 + side / 2), 0.11, sg * (H.L + 0.1));
      const tube = new THREE.Mesh(new THREE.BoxGeometry(side, 0.05, 0.06), new THREE.MeshBasicMaterial({ color: '#7fe3ff' }));
      tube.position.set(rail.position.x, 0.24, rail.position.z);
      sc.add(rail, tube);
    }
    // Torschlitz
    const slot = mesh(new THREE.BoxGeometry(H.goalW, 0.12, 0.25), '#0d0c14', false);
    slot.position.set(0, -0.02, sg * (H.L + 0.13));
    sc.add(slot);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(H.goalW, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: teamCol(ti) }));
    glow.position.set(0, 0.2, sg * (H.L + 0.22));
    sc.add(glow);
  }
  for (const sx of [-1, 1]) {
    const rail = mesh(new THREE.BoxGeometry(0.2, 0.22, H.L * 2 + 0.4), '#6a4fd6');
    rail.position.set(sx * (H.W + 0.1), 0.11, 0);
    sc.add(rail);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, H.L * 2 + 0.3), new THREE.MeshBasicMaterial({ color: '#7fe3ff' }));
    tube.position.set(sx * (H.W + 0.1), 0.24, 0);
    sc.add(tube);
  }
  // Ein paar Luftlöcher als Deko
  const holeGeo = new THREE.CircleGeometry(0.018, 5);
  const holeMat = new THREE.MeshBasicMaterial({ color: '#4a35a0' });
  for (let x = -H.W + 0.3; x < H.W; x += 0.4)
    for (let z = -H.L + 0.3; z < H.L; z += 0.4) {
      const h = new THREE.Mesh(holeGeo, holeMat);
      h.rotation.x = -Math.PI / 2;
      h.position.set(x, 0.004, z);
      sc.add(h);
    }

  // Puck
  const puck = new THREE.Group();
  // dicker, dunkler Puck mit Metallrand: wirkt schwer
  const pd = mesh(new THREE.CylinderGeometry(H.puckR, H.puckR, 0.12, 18), '#fff3c9');
  pd.position.y = 0.06;
  const rim = mesh(new THREE.CylinderGeometry(H.puckR * 1.02, H.puckR * 1.02, 0.04, 18), '#ff8f1f', false);
  rim.position.y = 0.06;
  puck.add(rim);
  const pr = new THREE.Mesh(new THREE.RingGeometry(H.puckR * 0.45, H.puckR * 0.7, 18), new THREE.MeshBasicMaterial({ color: '#ff8f1f', side: THREE.DoubleSide }));
  pr.rotation.x = -Math.PI / 2;
  pr.position.y = 0.125;
  puck.add(pd, pr);
  sc.add(puck);
  const fx = new Particles();
  sc.add(fx.group);

  // Schläger und Figuren hinter dem Tisch
  const mallets = new Map<string, { g: THREE.Group; fig: THREE.Group; team: number; slot: number }>();
  for (const id of ids) {
    const ti = teamOf(id);
    const slot = ctx.teams[ti].indexOf(id);
    const col = colorOf(id);
    const g = new THREE.Group();
    const base = mesh(new THREE.CylinderGeometry(H.malletR, H.malletR * 1.02, 0.1, 20), col);
    base.position.y = 0.05;
    const rim = mesh(new THREE.CylinderGeometry(H.malletR * 0.72, H.malletR * 0.72, 0.03, 20), '#ffffff');
    rim.position.y = 0.11;
    const knob = mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 12), col);
    knob.position.y = 0.23;
    const cap = mesh(new THREE.SphereGeometry(0.115, 10, 6), '#ffffff');
    cap.position.y = 0.36;
    g.add(base, rim, knob, cap);
    if (id === viewer && playing) {
      const tag = textSprite('DU', { bg: '#ffd166', size: 56, scale: 0.42 });
      tag.position.y = 0.75;
      g.add(tag);
    }
    sc.add(g);
    const fig = buildChar(ctx.players[id].char);
    fig.scale.setScalar(0.62);
    const sg = ti === 0 ? 1 : -1;
    fig.position.set(0, -0.15, sg * (H.L + 0.75 + slot * 0.0));
    fig.rotation.y = ti === 0 ? Math.PI : 0;
    sc.add(fig);
    mallets.set(id, { g, fig, team: ti, slot });
  }

  // Kamera hinter dem eigenen Tor (Team 1 schaut von der anderen Seite). Zuschauer im Querformat von der Seite.
  st.fit((aspect) => {
    const sg = myTeam === 0 ? 1 : -1;
    if (!playing && aspect > 1.1) {
      const d = st.fitDistance(H.L * 2 + 1.8, H.W * 2 + 1.2);
      // Tisch quer: Kamera an der langen Seite
      const dir = new THREE.Vector3(1, 1.7, 0).normalize();
      st.camera.position.copy(dir).multiplyScalar(d);
      st.camera.lookAt(0, -0.3, 0);
      return;
    }
    const steep = aspect < 0.8 ? 3.2 : 1.6;
    const dir = new THREE.Vector3(0, steep, sg).normalize();
    const d = st.fitDistance(H.W * 2 + 0.9, H.L * 2 * (aspect < 0.8 ? 0.9 : 0.95) + 1.4);
    st.camera.position.copy(dir).multiplyScalar(d);
    st.camera.lookAt(0, -0.2, sg * (aspect < 0.8 ? 0.35 : 0.75));
  });

  // HUD
  const nameOf = (ti: number) => (solo ? ctx.players[ctx.teams[ti][0]].name : ti === 0 ? 'Blau' : 'Rot');
  const left = viewer ? myTeam : 0;
  const right = 1 - left;
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time>60</span><span class="hudpill hkscore" data-score></span></div><div class="hudmsg" data-hint hidden></div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const scoreEl = st.hud.querySelector<HTMLElement>('[data-score]')!;
  const hintEl = st.hud.querySelector<HTMLElement>('[data-hint]')!;
  const scoreHtml = (g: number[]) =>
    `<b style="color:${teamCol(left)}">${viewer && playing ? (solo ? 'Du' : 'Ihr') : nameOf(left)}</b> ${g[left]} : ${g[right]} <b style="color:${teamCol(right)}">${nameOf(right)}</b>`;
  scoreEl.innerHTML = scoreHtml([0, 0]);

  // Steuerung: der Schläger folgt dem Finger (etwas davor, damit man ihn sieht)
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
  const hitP = new THREE.Vector3();
  const ndc = new THREE.Vector2();
  let touching = false;
  let touched = false;
  let tgt: [number, number] | null = null;
  let lastSend = 0;
  const myZone = playing ? zoneOf(ctx.teams[myTeam].indexOf(ctx.me), ctx.teams[myTeam].length) : ([0, 1] as [number, number]);
  const lift = playing && matchMedia('(pointer: coarse)').matches ? 0.45 : 0;
  const onPtr = (e: PointerEvent) => {
    if (!playing) return;
    if (e.type === 'pointerdown') {
      if ((e.target as HTMLElement).closest('button')) return;
      touching = true;
      touched = true;
      hintEl.hidden = true;
      ctx.root.setPointerCapture?.(e.pointerId);
    }
    if (!touching) return;
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      touching = false;
      ctx.rt.input({ x: 0, y: 0, b: false });
      return;
    }
    e.preventDefault();
    const r = st.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, st.camera);
    if (!ray.ray.intersectPlane(plane, hitP)) return;
    const fwd = myTeam === 0 ? -1 : 1;
    tgt = clampMallet(myTeam, myZone, hitP.x, hitP.z + fwd * lift);
    const now = performance.now();
    if (now - lastSend > 14 || e.type === 'pointerdown') {
      lastSend = now;
      const [x, y] = worldToInput(myTeam, tgt[0], tgt[1]);
      ctx.rt.input({ x, y, b: true });
    }
  };
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) ctx.root.addEventListener(ev, onPtr);
  ctx.root.style.touchAction = 'none';

  // Eigener Schläger wird lokal vorhergesagt (fühlt sich direkter an), Rest kommt vom Host
  let local: [number, number] | null = null;
  let lastHits = 0;
  let lastWalls = 0;
  let lastGoals = [0, 0];
  let lastThrow = 0;
  st.start((dt, t) => {
    fx.update(dt);
    const snap = sampleSnap(ctx.rt.snaps(), ctx.rt.delay);
    if (!snap) return;
    const [px, pz, g0, g1, pause, hits, walls, , thrown] = snap.w;
    // Neu eingeworfen (lag zu lange still): kleiner Wirbel in der Mitte, ohne Schriftzug
    if (Math.round(thrown ?? 0) > lastThrow) {
      lastThrow = Math.round(thrown ?? 0);
      fx.burst(new THREE.Vector3(0, 0.2, 0), ['#ffffff', '#ffd166'], 14, 2.5, 4);
      sfx.tap();
    }
    puck.position.set(px, 0, pz);
    puck.visible = !(pause > 0.5 && Math.sin(t * 18) < 0);
    const goals = [Math.round(g0), Math.round(g1)];
    if (goals[0] !== lastGoals[0] || goals[1] !== lastGoals[1]) {
      const scorer = goals[0] > lastGoals[0] ? 0 : 1;
      lastGoals = goals;
      scoreEl.innerHTML = scoreHtml(goals);
      // Kein Schriftzug übers Spielfeld: der Spielstand oben leuchtet kurz in der Farbe des Schützen auf
      scoreEl.style.setProperty('--goalc', teamCol(scorer));
      scoreEl.classList.remove('goal');
      void scoreEl.offsetWidth;
      scoreEl.classList.add('goal');
      const goalZ = scorer === 0 ? -H.L : H.L;
      fx.burst(new THREE.Vector3(0, 0.3, goalZ), [teamCol(scorer), '#ffd166', '#ffffff'], 40, 5, 6);
      if (viewer) {
        if (scorer === myTeam) sfx.good();
        else sfx.bad();
      } else sfx.good();
      if (playing) vibrate(scorer === myTeam ? [40, 30, 40] : 120);
    }
    if (Math.round(hits) !== lastHits) {
      lastHits = Math.round(hits);
      sfx.tap();
      fx.burst(new THREE.Vector3(px, 0.1, pz), ['#ffffff', '#ffd166'], 6, 2, 3, 0.7);
    }
    if (Math.round(walls) !== lastWalls) {
      lastWalls = Math.round(walls);
      sfx.step();
    }
    for (const [id, m] of mallets) {
      const e = snap.p[id];
      if (!e) continue;
      let x = e[0];
      let z = e[1];
      if (id === ctx.me && playing && touched) {
        if (!local) local = [x, z];
        const goal = tgt ?? local;
        const dx = goal[0] - local[0];
        const dz = goal[1] - local[1];
        const d = Math.hypot(dx, dz);
        const step = H.malletSpeed * dt;
        if (d > step) {
          local[0] += (dx / d) * step;
          local[1] += (dz / d) * step;
        } else local = [goal[0], goal[1]];
        // Nicht zu weit vom Host-Stand weglaufen (z. B. vom Teamkollegen weggeschoben)
        const off = Math.hypot(local[0] - x, local[1] - z);
        if (off > 0.6) {
          local[0] = x + ((local[0] - x) / off) * 0.6;
          local[1] = z + ((local[1] - z) / off) * 0.6;
        }
        x = local[0];
        z = local[1];
      }
      m.g.position.set(x, 0, z);
      // Figur rutscht hinter dem Tisch mit
      const sg = m.team === 0 ? 1 : -1;
      m.fig.position.x += (Math.max(-H.W + 0.3, Math.min(H.W - 0.3, x * 0.8)) - m.fig.position.x) * Math.min(1, dt * 8);
      m.fig.position.z = sg * (H.L + 0.75);
      m.fig.position.y = -0.15 + Math.abs(Math.sin(t * 6 + m.slot)) * 0.04;
    }
    const remain = Math.max(0, Math.min(H.duration / 1000, Math.ceil((H.duration - snap.t) / 1000)));
    timeEl.textContent = String(remain);
  });

  return {
    stop() {
      for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) ctx.root.removeEventListener(ev, onPtr);
      ctx.root.style.touchAction = '';
      st.stop();
    },
    score: () => 0,
  };
};
