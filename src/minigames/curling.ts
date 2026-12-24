import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { CURL, ST, curlInput, curlPoints, curlStones } from './rt/curlingSim';
import { sampleSnap } from './rt/interp';
import { rtChips } from './rtChips';
import { around } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const RING_COLS = ['#ffd166', '#ffffff', '#ef476f', '#3a86ff'];

/** Eisstock: Darstellung der Host-Simulation (siehe rt/curlingSim.ts), Draufsicht, Schleuder wie beim Minigolf */
export const curling: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const playing = !!ctx.me && ids.includes(ctx.me);
  const st = new Stage3D(ctx.root, { top: 42, bg: '#8fd3f4', fov: 40, shadow: 10 });
  const sc = st.scene;
  around(st, 'winter', CURL.W + 0.3, CURL.L + 0.3, { y: -0.6, seed: 4, gap: 0.6, reach: 9 });
  const flat = (geo: THREE.BufferGeometry, color: string, y: number, z = 0) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, z);
    sc.add(m);
    return m;
  };
  const lane = mesh(new THREE.BoxGeometry(CURL.W * 2, 0.5, CURL.L * 2), '#eaf7ff');
  lane.position.y = -0.25;
  sc.add(lane);
  for (const s of [-1, 1]) {
    const rail = mesh(new THREE.BoxGeometry(0.2, 0.5, CURL.L * 2), '#a8743f');
    rail.position.set(s * (CURL.W + 0.1), 0, 0);
    sc.add(rail);
  }
  for (const s of [-1, 1]) {
    const end = mesh(new THREE.BoxGeometry(CURL.W * 2 + 0.4, 0.5, 0.2), '#a8743f');
    end.position.set(0, 0, s * (CURL.L + 0.1));
    sc.add(end);
  }
  // Zielscheibe, die Punkte stehen in den Ringen
  [...CURL.rings].reverse().forEach(([r, pts], i) => {
    flat(new THREE.CircleGeometry(r, 48), RING_COLS[CURL.rings.length - 1 - i], 0.006 + i * 0.004, CURL.targetZ);
    const inner = CURL.rings[CURL.rings.length - 2 - i]?.[0] ?? 0;
    // flach auf dem Eis, damit Steine darüberliegen
    const txt = textSprite(String(pts), { size: 56, scale: 0.42 });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(txt.scale.x, txt.scale.y), new THREE.MeshBasicMaterial({ map: txt.material.map, transparent: true, depthWrite: false }));
    num.rotation.x = -Math.PI / 2;
    num.position.set(0, 0.035, CURL.targetZ + (inner ? (r + inner) / 2 : 0));
    sc.add(num);
  });
  flat(new THREE.PlaneGeometry(CURL.W * 2, 0.07), '#ef476f', 0.008, CURL.hogZ);
  flat(new THREE.RingGeometry(0.4, 0.46, 32), '#7fb6d6', 0.008, CURL.startZ);
  const fx = new Particles();
  sc.add(fx.group);

  // Steine: Farbe und Figur des Besitzers
  const n = ids.length * curlStones(ids.length);
  type View = { g: THREE.Group; owner: number; st: number; sink: number; pts: number; tags: Map<number, THREE.Sprite> };
  const stones: (View | undefined)[] = [];
  const build = (owner: number): View => {
    const id = ids[owner];
    const char = ctx.players[id].char;
    const g = new THREE.Group();
    const base = mesh(new THREE.CylinderGeometry(CURL.r, CURL.r, 0.32, 20), '#4a5063');
    base.position.y = 0.16;
    const top = mesh(new THREE.CylinderGeometry(CURL.r * 0.86, CURL.r * 0.95, 0.08, 20), CHAR_BY_ID[char]?.color ?? '#ffffff');
    top.position.y = 0.35;
    const fig = buildChar(char);
    fig.scale.setScalar(0.4);
    fig.position.y = 0.38;
    g.add(base, top, fig);
    const tags = new Map<number, THREE.Sprite>();
    for (const [, p] of CURL.rings) {
      const tag = textSprite(`+${p}`, { bg: id === ctx.me ? '#ffd166' : '#ffffff', size: 52, scale: 0.36 });
      tag.position.set(0, 1.17, 0);
      tag.visible = false;
      tags.set(p, tag);
      g.add(tag);
    }
    g.visible = false;
    sc.add(g);
    return { g, owner, st: ST.wait, sink: 0, pts: 0, tags };
  };

  const DOTS = 10;
  const dotM = new THREE.MeshBasicMaterial({ color: '#2b6cb0' });
  const dots = Array.from({ length: DOTS }, () => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), dotM);
    d.visible = false;
    sc.add(d);
    return d;
  });

  // Kamera: Hochkant schwenkt sie mit. Beim Zielen schräg hinter dem Stein (Ziel oben im Bild),
  // danach fährt sie mit dem Stein bis über die Zielscheibe. Breite Bildschirme zeigen immer alles.
  let tall = true;
  let aimDist = 14;
  let aimZ = 1;
  let topDist = 14;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  /** follow = null: Zielen, sonst Höhe (z), über der die Kamera steht */
  const moveCam = (follow: number | null, k: number) => {
    if (!tall) {
      wantLook.set(0, 0, -0.3);
      wantPos.set(0, topDist, topDist * 0.22);
    } else if (follow === null) {
      wantLook.set(0, 0, aimZ);
      wantPos.set(0, aimDist * 0.8, aimZ + aimDist * 0.6);
    } else {
      wantLook.set(0, 0, follow);
      wantPos.set(0, topDist, follow + topDist * 0.22);
    }
    camPos.lerp(wantPos, k);
    camLook.lerp(wantLook, k);
    st.camera.position.copy(camPos);
    st.camera.lookAt(camLook);
  };
  // Zielen: die ganze Zielscheibe unter den Köpfen, der eigene Stein unten mit Platz für den Finger
  const fitAim = () => {
    const h = ctx.root.clientHeight || 1;
    const cam = st.camera;
    cam.updateProjectionMatrix();
    const yOf = (z: number) => {
      cam.position.set(0, aimDist * 0.8, aimZ + aimDist * 0.6);
      cam.lookAt(0, 0, aimZ);
      cam.updateMatrixWorld();
      return ((1 - v3.set(0, 0, z).project(cam).y) / 2) * h;
    };
    const top = st.top + 10;
    for (aimDist = st.fitDistance(CURL.W * 2 + 1.6, 8); aimDist < 60; aimDist *= 1.03) {
      let [lo, hi] = [-12, 6];
      for (let i = 0; i < 16; i++) {
        aimZ = (lo + hi) / 2;
        // weiter hinten hinschauen (kleineres z) rückt die Scheibe nach unten
        if (yOf(CURL.targetZ - 2.3) < top) hi = aimZ;
        else lo = aimZ;
      }
      if (yOf(CURL.startZ + 0.5) < h * 0.84) break;
    }
  };
  st.fit((aspect) => {
    tall = aspect < 0.8;
    if (tall) fitAim();
    topDist = tall ? st.fitDistance(CURL.W * 2 + 0.9, 6) : st.fitDistance(CURL.W * 2 + 0.7, CURL.L * 2 + 3);
    moveCam(null, 1);
  });

  st.hud.innerHTML = `<div style="width:100%"><div class="rtchips"></div><div class="hudrow"><span class="hudpill" data-turn></span><span class="hudpill" data-time></span></div></div><div></div><div class="hudbottom"><div class="archpow" data-pow style="visibility:hidden"><i></i></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const chips = rtChips(ctx, st.hud.querySelector<HTMLElement>('.rtchips')!);
  const turnEl = q('turn');
  const timeEl = q('time');
  const powEl = q('pow');
  const powBar = powEl.firstElementChild as HTMLElement;

  // ---------- Steuerung: irgendwo hinfassen, zurückziehen, loslassen ----------
  const drag = { on: false, pid: -1, sx: 0, sy: 0, pw: 0, ang: 0 };
  let myTurn = false;
  let shot = false;
  const send = () => {
    if (!playing || !myTurn) return;
    ctx.rt.input(shot || drag.on ? curlInput(drag.ang, drag.pw, shot) : curlInput(0, 0, false));
  };
  const endDrag = () => {
    drag.on = false;
    powEl.style.visibility = 'hidden';
  };
  const onDown = (e: PointerEvent) => {
    if (!myTurn || shot || drag.on || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    Object.assign(drag, { on: true, pid: e.pointerId, sx: e.clientX, sy: e.clientY, pw: 0, ang: 0 });
    try {
      ctx.root.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    powEl.style.visibility = '';
  };
  const onMove = (e: PointerEvent) => {
    if (!drag.on || e.pointerId !== drag.pid) return;
    e.preventDefault();
    const dx = drag.sx - e.clientX;
    const dy = e.clientY - drag.sy;
    const min = Math.min(ctx.root.clientWidth || innerWidth, ctx.root.clientHeight || innerHeight);
    // Nur nach vorne: Wer nach oben zieht, schießt nicht
    drag.pw = dy <= 0 ? 0 : Math.min(1, Math.hypot(dx, dy) / (0.45 * min));
    drag.ang = Math.max(-CURL.maxAng, Math.min(CURL.maxAng, Math.atan2(dx, Math.max(1, dy))));
  };
  const onUp = (e: PointerEvent) => {
    if (!drag.on || e.pointerId !== drag.pid) return;
    endDrag();
    // Abgebrochen oder nur kurz getippt: kein Schuss
    if (!myTurn || e.type === 'pointercancel' || drag.pw < CURL.minPow) return;
    // Der Host muss das Zielen gesehen haben, bevor das Loslassen zählt
    ctx.rt.input(curlInput(drag.ang, drag.pw, false));
    shot = true;
    send();
    sfx.tap();
    vibrate(15);
  };
  const prevTouch = ctx.root.style.touchAction;
  if (playing) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    ctx.root.addEventListener('pointermove', onMove);
    ctx.root.addEventListener('pointerup', onUp);
    ctx.root.addEventListener('pointercancel', onUp);
  }
  // Regelmäßig wiederholen, falls ein Paket verloren geht (und die anderen das Zielen sehen)
  const iv = setInterval(send, 80);

  let lastHits = 0;
  let lastTurn = -1;
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const snap = sampleSnap(buf, ctx.rt.delay);
    if (!snap) return;
    const [phase, cur, left, ax, ay, hits] = snap.w;
    // Wem spätere Steine gehören, steht erst zu Beginn ihrer Runde fest (bis dahin -1)
    const raw = buf[buf.length - 1].s.w;
    for (let k = 0; k < n; k++) if (!stones[k] && raw[6 + k * 4] >= 0) stones[k] = build(raw[6 + k * 4]);
    const turn = Math.round(cur);
    const live = snap.t >= 0;
    const cs = stones[turn];
    if (!cs) return;
    const id = ids[cs.owner];
    const mine = live && phase < 0.01 && Math.abs(cur - turn) < 0.01 && id === ctx.me;
    if (turn !== lastTurn && live && phase < 0.01) {
      lastTurn = turn;
      shot = false;
      endDrag();
      if (mine) {
        sfx.turn();
        vibrate(40);
      }
    }
    if (myTurn && !mine) {
      endDrag();
      shot = false;
    }
    myTurn = mine;

    if (Math.floor(hits + 0.01) > lastHits) {
      lastHits = Math.floor(hits + 0.01);
      // schwerer Stein trifft schweren Stein
      sfx.thud();
      vibrate(25);
    }
    stones.forEach((s, k) => {
      if (!s) return;
      const [x, z] = [snap.w[7 + k * 4], snap.w[8 + k * 4]];
      const state = snap.w[9 + k * 4];
      // Der nächste Stein liegt schon bereit
      const ready = k === turn && phase < 0.01 && state < 0.01;
      const gone = state > 1.5;
      if (gone && s.st !== ST.gone && s.g.visible) {
        fx.burst(v3.set(x, 0.1, z), ['#ffffff', '#bfe8ff', '#8fd3f4'], 12, 2.5, 6);
        sfx.minus();
        if (id === ctx.me || ids[s.owner] === ctx.me) vibrate(60);
      }
      s.st = gone ? ST.gone : state > 0.01 ? ST.ice : ST.wait;
      s.sink = gone ? s.sink + dt : 0;
      s.g.visible = ready || s.st === ST.ice || (gone && s.sink < 0.5 && z !== CURL.startZ);
      s.g.position.set(x, 0, z);
      s.g.scale.setScalar(Math.max(0.01, 1 - s.sink * 2));
      const pts = s.st === ST.ice ? curlPoints(x, z) : 0;
      // Von einem fremden Schuss aus den Punkten gekickt: das soll man merken
      if (pts < s.pts && s.st === ST.ice && phase > 0.5 && k !== turn) {
        fx.burst(v3.set(x, 0.5, z), ['#ffd166', '#ffffff'], 8, 2.5, 6);
        if (ids[s.owner] === ctx.me) vibrate(50);
      }
      s.pts = pts;
      const resting = phase < 0.01 || phase > 1.5;
      s.tags.forEach((tag, p) => (tag.visible = resting && p === pts));
    });

    // Kamera: beim Rutschen mit dem Stein mit, aber nicht über die Zielscheibe hinaus
    const sz = snap.w[8 + turn * 4];
    moveCam(!live || phase < 0.01 ? null : phase < 1.01 ? Math.max(CURL.targetZ + 0.4, sz) : CURL.targetZ + 0.4, 1 - Math.exp(-dt * 4));

    // Ziel-Vorschau: beim eigenen Schuss direkt vom Finger, sonst aus dem Schnappschuss
    const own = mine && drag.on;
    const pw = own ? drag.pw : mine ? 0 : Math.hypot(ax, ay);
    const ang = own ? drag.ang : Math.atan2(ax, ay);
    dots.forEach((d, i) => {
      const len = 0.45 + pw * 2.8 * ((i + 1) / DOTS);
      d.visible = live && phase < 0.01 && pw > 0.04;
      d.position.set(Math.sin(ang) * len, 0.1, CURL.startZ - Math.cos(ang) * len);
    });
    dotM.color.set(pw > 0.85 ? '#ef476f' : '#2b6cb0');
    if (own) powBar.style.width = `${Math.round(drag.pw * 100)}%`;

    chips((pid) => {
      const e = snap.p[pid];
      return e ? `${Math.round(e[0])} P. ${'●'.repeat(Math.round(e[1]))}` : '';
    });
    turnEl.textContent = !live ? '' : phase > 2.5 ? 'Alle Steine liegen' : id === ctx.me ? 'Du bist dran' : `${ctx.players[id].name} ist dran`;
    timeEl.textContent = live && phase < 0.01 ? String(Math.max(0, Math.ceil(left))) : '';
  });

  return {
    stop() {
      clearInterval(iv);
      ctx.root.removeEventListener('pointerdown', onDown);
      ctx.root.removeEventListener('pointermove', onMove);
      ctx.root.removeEventListener('pointerup', onUp);
      ctx.root.removeEventListener('pointercancel', onUp);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
  };
};
