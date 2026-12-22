import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { Water, mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { figure } from './kit3d';
import { BOULE, BS, bouleBalls, bouleInput, boulePoints } from './rt/bouleSim';
import { sampleSnap } from './rt/interp';
import { rtChips } from './rtChips';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const SAND = ['#f3dca2', '#e6c987', '#fff0c4'];
/** Wischtempo in Bildschirmhöhen pro Sekunde: schwächster und stärkster Wurf */
const V_MIN = 0.9;
const V_MAX = 5.5;

/** Strand-Boule: Darstellung der Host-Simulation (siehe rt/bouleSim.ts), Blick von hinten, Wurf per Wisch nach vorn */
export const boule: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const playing = !!ctx.me && ids.includes(ctx.me);
  const st = new Stage3D(ctx.root, { bg: '#9fdcf7', fov: 55, fog: [35, 80], shadow: 11 });
  const sc = st.scene;
  const water = new Water(90, 30, '#2a8fc9', -0.35);
  water.mesh.position.z = -34;
  sc.add(water.mesh);
  const beach = mesh(new THREE.BoxGeometry(60, 1, 30), '#ecd092', false);
  beach.position.set(0, -0.56, 4);
  sc.add(beach);
  const midZ = (BOULE.front + BOULE.back) / 2;
  const len = BOULE.front - BOULE.back;
  const pit = mesh(new THREE.BoxGeometry(BOULE.W * 2, 0.2, len), SAND[0]);
  pit.position.set(0, -0.1, midZ);
  sc.add(pit);
  // Balken rund um den Sandkasten
  for (const s of [-1, 1]) {
    const side = mesh(new THREE.BoxGeometry(0.24, 0.42, len + 0.48), '#b07a45');
    side.position.set(s * (BOULE.W + 0.12), 0.1, midZ);
    const end = mesh(new THREE.BoxGeometry(BOULE.W * 2, s > 0 ? 0.2 : 0.42, 0.24), '#b07a45');
    end.position.set(0, s > 0 ? 0 : 0.1, s > 0 ? BOULE.front + 0.12 : BOULE.back - 0.12);
    sc.add(side, end);
  }
  // Ringe, in den Sand gemalt
  const flat = (geo: THREE.BufferGeometry, color: string, y: number, z: number) => {
    const m = mesh(geo, color, false);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, z);
    sc.add(m);
  };
  const cols = ['#ffd166', '#ef6a7f', '#7fc4ee'];
  [...BOULE.rings].reverse().forEach(([r, pts], i) => {
    const k = BOULE.rings.length - 1 - i;
    flat(new THREE.CircleGeometry(r, 48), cols[k], 0.008 + i * 0.006, BOULE.targetZ);
    const inner = BOULE.rings[k - 1]?.[0] ?? 0;
    const txt = textSprite(String(pts), { size: 56, scale: k ? 0.6 : 0.7 });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(txt.scale.x, txt.scale.y * 1.3), new THREE.MeshBasicMaterial({ map: txt.material.map, transparent: true, depthWrite: false }));
    num.rotation.x = -Math.PI / 2;
    num.position.set(0, 0.04, BOULE.targetZ + (inner ? (r + inner) / 2 : 0));
    sc.add(num);
  });
  // Palmen und Sonnenschirme am Rand
  for (const [x, z, h] of [[-5.2, -6.5, 3], [5.4, -8, 3.4], [-6, -1, 2.6]] as const) {
    const g = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.13, 0.2, h, 6), '#a8743f');
    trunk.position.y = h / 2;
    g.add(trunk);
    for (let k = 0; k < 6; k++) {
      const leaf = mesh(new THREE.ConeGeometry(0.28, 1.7, 4), '#4fae5a');
      const a = (k / 6) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.75, h - 0.05, Math.sin(a) * 0.75);
      leaf.rotation.set(0, -a, -Math.PI / 2 - 0.35);
      g.add(leaf);
    }
    g.position.set(x, -0.06, z);
    sc.add(g);
  }
  for (const [x, z, c] of [[5, -2.4, '#ef476f'], [-5.4, -10, '#3a86ff']] as const) {
    const pole = mesh(new THREE.CylinderGeometry(0.05, 0.05, 2, 6), '#ffffff');
    pole.position.set(x, 1, z);
    const top = mesh(new THREE.ConeGeometry(1.2, 0.6, 8), c);
    top.position.set(x, 2.1, z);
    sc.add(pole, top);
  }
  const fx = new Particles();
  sc.add(fx.group);

  // Wer dran ist, steht neben der Kugel
  const throwers = ids.map((id) => {
    const f = figure(ctx.players[id].char, 0.85);
    f.g.position.set(-1.15, -0.06, BOULE.startZ - 1.7);
    f.g.rotation.y = Math.PI - 0.5;
    f.g.visible = false;
    sc.add(f.g);
    return f;
  });

  const n = ids.length * bouleBalls(ids.length);
  type View = { g: THREE.Group; ball: THREE.Group; owner: number; st: number; tags: Map<number, THREE.Sprite> };
  const balls: (View | undefined)[] = [];
  const build = (owner: number): View => {
    const id = ids[owner];
    const g = new THREE.Group();
    const ball = new THREE.Group();
    ball.add(mesh(new THREE.SphereGeometry(BOULE.r, 22, 16), CHAR_BY_ID[ctx.players[id].char]?.color ?? '#ffffff'));
    for (const rx of [0, Math.PI / 2]) {
      const band = mesh(new THREE.TorusGeometry(BOULE.r * 0.98, 0.035, 6, 28), '#ffffff', false);
      band.rotation.x = rx;
      ball.add(band);
    }
    g.add(ball);
    const tags = new Map<number, THREE.Sprite>();
    for (const p of [...BOULE.rings.map((r) => r[1]), BOULE.sand]) {
      const tag = textSprite(`+${p}`, { bg: id === ctx.me ? '#ffd166' : '#ffffff', size: 52, scale: 0.5 });
      tag.position.set(0, 0.8, 0);
      tag.visible = false;
      tags.set(p, tag);
      g.add(tag);
    }
    g.visible = false;
    sc.add(g);
    return { g, ball, owner, st: BS.wait, tags };
  };

  // Kamera: beim Werfen hinter der Kugel, danach fliegt sie mit und schaut von schräg oben aufs Ziel
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  let wide = 1;
  const moveCam = (target: boolean, k: number) => {
    if (target) {
      wantPos.set(0, 7.4 * wide, BOULE.targetZ + 6.6 * wide);
      wantLook.set(0, 0, BOULE.targetZ - 0.2);
    } else {
      wantPos.set(0, 4.4 * wide, BOULE.startZ + 3.7 * wide);
      wantLook.set(0, 0, 0.4);
    }
    camPos.lerp(wantPos, k);
    camLook.lerp(wantLook, k);
    st.camera.position.copy(camPos);
    st.camera.lookAt(camLook);
  };
  st.fit((aspect) => {
    // Sehr schmale Bildschirme: etwas weiter weg, damit das Ziel ganz ins Bild passt
    wide = Math.max(1, Math.min(1.35, 0.54 / aspect));
    moveCam(false, 1);
  });

  st.hud.innerHTML = `<div style="width:100%"><div class="rtchips"></div><div class="hudrow"><span class="hudpill" data-turn></span><span class="hudpill" data-time></span></div></div>`;
  const chips = rtChips(ctx, st.hud.querySelector<HTMLElement>('.rtchips')!);
  const turnEl = st.hud.querySelector<HTMLElement>('[data-turn]')!;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;

  // ---------- Steuerung: nach vorn wischen. Richtung = wohin man wischt, Tempo = wie weit ----------
  let myTurn = false;
  let shot: { ang: number; pow: number } | null = null;
  let swipe: { pid: number; pts: { x: number; y: number; t: number }[] } | null = null;
  const send = () => {
    if (playing && myTurn) ctx.rt.input(shot ? bouleInput(shot.ang, shot.pow, true) : bouleInput(0, 0, false));
  };
  const v3 = new THREE.Vector3();
  const screen = (x: number, y: number, z: number): [number, number] => {
    const r = st.canvas.getBoundingClientRect();
    v3.set(x, y, z).project(st.camera);
    return [((v3.x + 1) / 2) * r.width, ((1 - v3.y) / 2) * r.height];
  };
  const onDown = (e: PointerEvent) => {
    if (!myTurn || shot || swipe || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    swipe = { pid: e.pointerId, pts: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] };
  };
  const onMove = (e: PointerEvent) => {
    if (swipe?.pid !== e.pointerId) return;
    e.preventDefault();
    swipe.pts.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (swipe.pts.length > 40) swipe.pts.shift();
  };
  const onUp = (e: PointerEvent) => {
    if (swipe?.pid !== e.pointerId) return;
    const pts = [...swipe.pts, { x: e.clientX, y: e.clientY, t: e.timeStamp }];
    swipe = null;
    if (!myTurn || shot || e.type === 'pointercancel') return;
    // Nur der Schwung am Ende zählt: So darf man vorher in Ruhe ausholen
    const end = pts[pts.length - 1];
    const from = pts.find((p) => end.t - p.t <= 130) ?? pts[0];
    const dx = end.x - from.x;
    const up = from.y - end.y;
    const h = st.canvas.getBoundingClientRect().height || 1;
    const speed = Math.hypot(dx, up) / h / (Math.max(16, end.t - from.t) / 1000);
    // Nach hinten, zur Seite oder nur getippt: kein Wurf, man darf es nochmal versuchen
    // (auch ein sehr langsamer Wisch zählt, er wirft dann eben kurz; Anhalten vor dem Loslassen bricht ab)
    if (pts[0].y - end.y < 30 || up < 6 || Math.abs(dx) > up * 1.6 || speed < 0.12) return;
    // Die Kugel fliegt dorthin, wohin der Wisch auf dem Bildschirm zeigt
    const [bx, by] = screen(0, BOULE.r, BOULE.startZ);
    const [tx, ty] = screen(0, 0, BOULE.targetZ);
    const unit = Math.max(1, screen(1, 0, BOULE.targetZ)[0] - tx);
    const x = (bx + ((by - ty) * dx) / up - tx) / unit;
    shot = {
      ang: Math.max(-BOULE.maxAng, Math.min(BOULE.maxAng, Math.atan2(x, BOULE.startZ - BOULE.targetZ))),
      // logarithmisch: im mittleren Tempo lässt es sich am feinsten dosieren
      pow: Math.max(0, Math.min(1, Math.log(speed / V_MIN) / Math.log(V_MAX / V_MIN))),
    };
    send();
    sfx.go();
    vibrate(20);
  };
  const prevTouch = ctx.root.style.touchAction;
  if (playing) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  }
  // Regelmäßig wiederholen, falls ein Paket verloren geht
  const iv = setInterval(send, 60);

  let lastHits = 0;
  let lastTurn = -1;
  st.start((dt, t) => {
    water.update(t);
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const [phase, cur, left, hits] = snap.w;
    const raw = buf[buf.length - 1].s.w;
    // Wem spätere Kugeln gehören, steht erst zu Beginn ihrer Runde fest (bis dahin -1)
    for (let k = 0; k < n; k++) if (!balls[k] && raw[4 + k * 5] >= 0) balls[k] = build(raw[4 + k * 5]);
    const turn = Math.round(cur);
    const now = balls[turn];
    if (!now) return;
    const live = snap.t >= 0;
    const id = ids[now.owner];
    const aiming = phase < 0.01;
    const mine = live && aiming && Math.abs(cur - turn) < 0.01 && id === ctx.me;
    if (turn !== lastTurn && live && aiming) {
      lastTurn = turn;
      shot = null;
      swipe = null;
      if (mine) {
        sfx.turn();
        vibrate(40);
      }
    }
    if (myTurn && !mine) {
      shot = null;
      swipe = null;
    }
    myTurn = mine;

    if (Math.floor(hits + 0.01) > lastHits) {
      lastHits = Math.floor(hits + 0.01);
      sfx.step();
    }
    const resting = aiming || phase > 1.5;
    balls.forEach((b, k) => {
      if (!b) return;
      const [x, y, z, rawSt] = snap.w.slice(5 + k * 5, 9 + k * 5);
      const state = rawSt > 1.01 ? BS.sand : rawSt > 0.01 ? BS.air : BS.wait;
      if (state === BS.sand && b.st === BS.air) {
        // Rumms: schwere Kugel schlägt im Sand ein
        fx.burst(v3.set(x, 0.1, z), SAND, 26, 3.6, 10, 1.1);
        sfx.minus();
        vibrate(ids[b.owner] === ctx.me ? 45 : 15);
      }
      b.st = state;
      b.g.visible = state !== BS.wait || (k === turn && aiming);
      const dx = x - b.g.position.x;
      const dz = z - b.g.position.z;
      // Im Sand sinkt sie ein Stück ein
      b.g.position.set(x, state === BS.sand ? y - 0.1 : y, z);
      if (state !== BS.wait && Math.hypot(dx, dz) < 1) {
        b.ball.rotation.x += dz / BOULE.r;
        b.ball.rotation.z -= dx / BOULE.r;
      }
      if (k === turn && mine && swipe) {
        // Kugel hebt leicht ab, solange der Finger drauf ist
        b.g.position.y += 0.15;
      }
      const pts = state === BS.sand ? boulePoints(x, z) : 0;
      b.tags.forEach((tag, p) => (tag.visible = resting && p === pts));
    });
    throwers.forEach((f, o) => {
      f.g.visible = o === now.owner && (aiming || phase < 1.5);
      f.body.position.y = phase > 0.5 && phase < 1.5 ? Math.abs(Math.sin(t * 7)) * 0.2 : 0;
    });
    // Mitfliegen, sobald die Kugel ein Stück unterwegs ist
    const flying = snap.w[7 + turn * 5] < BOULE.startZ - 1;
    moveCam(live && !aiming && flying, 1 - Math.exp(-dt * (aiming ? 4.5 : 3)));

    chips((pid) => {
      const e = snap.p[pid];
      return e ? `${Math.round(e[0])} P. ${'●'.repeat(Math.round(e[1]))}` : '';
    });
    turnEl.textContent = !live ? '' : phase > 2.5 ? 'Alle Kugeln liegen' : id === ctx.me ? 'Du bist dran' : `${ctx.players[id].name} ist dran`;
    timeEl.textContent = live && aiming ? String(Math.max(0, Math.ceil(left))) : '';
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
