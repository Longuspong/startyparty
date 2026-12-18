import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { CHAR_BY_ID } from '../core/chars';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh, textSprite } from '../three/world';
import { figure, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import { ARCHERY, MG_BY_ID } from './defs';
import type { MgStart } from './types';

const { arrows: ARROWS, aim: AIM } = ARCHERY;
const INTRO = 1300;
const FLY = 900;
const SHOW = 1500;
/** Zielscheibe: Radius, Position */
const R = 1;
const TZ = -12;
const TY = 2.3;
/** Fernbleibende Mitspieler: so lange warten wir höchstens auf ihren Schuss */
const REMOTE_WAIT = AIM + 8000;

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Punkte für einen Treffer (Abstand zur Mitte in Scheiben-Radien) */
export const ringPoints = (x: number, y: number) => {
  const d = Math.hypot(x, y) / R;
  return d >= 1 ? 0 : 10 - Math.floor(d * 10);
};

type Shot = { x: number; y: number; pts: number };

/**
 * Bogen-Duell: Alle schießen reihum je drei Pfeile auf dieselbe Scheibe.
 * Das Fadenkreuz schwankt, der Wind versetzt den Pfeil. Wer dran ist, tippt zum Schießen,
 * alle anderen schauen live zu.
 */
export const archery: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const rng = makeRng(ctx.seed);
  // Reihenfolge der Schüsse und für jeden Schuss: Wind und Schwanken des Fadenkreuzes
  const slots = Array.from({ length: ARROWS }, (_, r) => ids.map((id) => ({ id, r }))).flat();
  const plan = slots.map(() => ({
    wx: (rng.next() - 0.5) * 0.9 * R,
    wy: (rng.next() - 0.5) * 0.35 * R,
    f: [1.1 + rng.next() * 0.9, 2.3 + rng.next() * 1.4, 0.9 + rng.next() * 0.8, 2.1 + rng.next() * 1.3],
    p: [rng.next() * 6.3, rng.next() * 6.3, rng.next() * 6.3, rng.next() * 6.3],
  }));
  const reticle = (k: number, t: number) => {
    const { f, p } = plan[k];
    return {
      x: R * 0.8 * (0.7 * Math.sin(f[0] * t + p[0]) + 0.3 * Math.sin(f[1] * t + p[1])),
      y: R * 0.65 * (0.7 * Math.sin(f[2] * t + p[2]) + 0.3 * Math.sin(f[3] * t + p[3])),
    };
  };

  // Bots: Gesamtpunkte stehen vorab fest und werden auf die Pfeile verteilt
  const botPlan: Record<string, { pts: number[]; at: number[]; ang: number[]; rad: number[] }> = {};
  const def = MG_BY_ID.archery;
  const planBot = (id: string) => {
    if (botPlan[id]) return botPlan[id];
    const r = makeRng((ctx.seed ^ hash(id)) >>> 0);
    const total = ctx.bots?.[id] ?? def.bot('medium', r);
    const pts = Array.from({ length: ARROWS }, () => Math.floor(total / ARROWS));
    let rest = total - pts.reduce((a, b) => a + b, 0);
    for (let i = 0; rest > 0; i = (i + 1) % ARROWS) {
      if (pts[i] < 10) {
        pts[i]++;
        rest--;
      }
    }
    // etwas Streuung, Summe bleibt gleich
    for (let k = 0; k < 4; k++) {
      const a = r.int(0, ARROWS - 1);
      const b = r.int(0, ARROWS - 1);
      if (a !== b && pts[a] < 10 && pts[b] > 0) {
        pts[a]++;
        pts[b]--;
      }
    }
    botPlan[id] = {
      pts,
      at: pts.map(() => 1800 + r.next() * 3200),
      ang: pts.map(() => r.next() * Math.PI * 2),
      rad: pts.map(() => r.next()),
    };
    return botPlan[id];
  };
  const botShot = (id: string, round: number): Shot => {
    const b = planBot(id);
    const pts = b.pts[round];
    const d = pts === 0 ? 1.05 + b.rad[round] * 0.25 : ((10 - pts) + 0.15 + b.rad[round] * 0.7) / 10;
    return { x: Math.cos(b.ang[round]) * d * R, y: Math.sin(b.ang[round]) * d * R, pts };
  };

  // ---------- Szene ----------
  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', shadow: 14, fov: 42 });
  const sc = st.scene;
  sc.add(skyClouds(5, 22, 9, -24));
  const fx = new Particles();
  sc.add(fx.group);
  const grass = mesh(new THREE.BoxGeometry(14, 0.4, 26), '#7cc464');
  grass.position.set(0, -0.2, -5);
  const lane = mesh(new THREE.BoxGeometry(2.4, 0.42, 20), '#c9a26a', false);
  lane.position.set(0, -0.19, -3);
  sc.add(grass, lane);
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1;
    const tree = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 5), '#7a5234');
    trunk.position.y = 0.3;
    const top = mesh(new THREE.ConeGeometry(0.7, 1.6, 7), i % 3 ? '#2f7d5a' : '#3a9468');
    top.position.y = 1.3;
    tree.add(trunk, top);
    tree.position.set(side * (4 + (i % 3) * 1.2), 0, -2 - i * 1.6);
    sc.add(tree);
  }

  // Zielscheibe
  const target = new THREE.Group();
  const bands = ['#ffffff', '#f2f2f2', '#2b2340', '#3a3550', '#3a86ff', '#5a9dff', '#ef476f', '#ff6b8b', '#ffd166', '#ffe08a'];
  for (let k = 0; k < 10; k++) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * (1 - k / 10), R * (1 - k / 10), 0.04, 40), new THREE.MeshLambertMaterial({ color: bands[k] }));
    disc.rotation.x = Math.PI / 2;
    disc.position.z = 0.1 + k * 0.004;
    target.add(disc);
  }
  const straw = mesh(new THREE.CylinderGeometry(R * 1.12, R * 1.12, 0.22, 24), '#e3c16f');
  straw.rotation.x = Math.PI / 2;
  target.add(straw);
  for (const x of [-0.7, 0.7]) {
    const leg = mesh(new THREE.BoxGeometry(0.12, TY + 0.4, 0.12), '#8a5a33');
    leg.position.set(x, -TY / 2 + 0.1, -0.3);
    leg.rotation.x = -0.15;
    target.add(leg);
  }
  target.position.set(0, TY, TZ);
  sc.add(target);

  // Windfahne neben der Scheibe
  const pole = mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), '#ffffff');
  pole.position.set(-2.2, 1.6, TZ + 0.5);
  const flag = mesh(new THREE.ConeGeometry(0.25, 0.9, 4), '#ef476f', false);
  flag.position.set(-2.2, 3.05, TZ + 0.5);
  sc.add(pole, flag);

  // Fadenkreuz
  const cross = new THREE.Group();
  const ringM = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true });
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 24), ringM);
  const h = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.01), ringM);
  const v = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.46, 0.01), ringM);
  cross.add(ringMesh, h, v);
  cross.renderOrder = 20;
  [ringMesh, h, v].forEach((m) => (m.renderOrder = 20));
  cross.position.set(0, TY, TZ + 0.3);
  cross.visible = false;
  sc.add(cross);

  // Figuren an der Schießlinie
  const SHOOT = new THREE.Vector3(0, 0, 3.5);
  const figs = new Map<string, { g: THREE.Group; home: THREE.Vector3; bow: THREE.Group }>();
  ids.forEach((id, i) => {
    const f = figure(ctx.players[id]?.char ?? 'fox', 0.85);
    const bow = new THREE.Group();
    const arc = mesh(new THREE.TorusGeometry(0.42, 0.035, 5, 16, Math.PI), '#8a5a33', false);
    arc.rotation.z = -Math.PI / 2;
    const string = mesh(new THREE.BoxGeometry(0.01, 0.84, 0.01), '#ffffff', false);
    bow.add(arc, string);
    bow.position.set(0.35, 0.75, -0.25);
    bow.rotation.y = Math.PI / 2;
    f.g.add(bow);
    const home = new THREE.Vector3(i * 1.25 - ((ids.length - 1) * 1.25) / 2, 0, 5.2 + (i % 2) * 0.35);
    f.g.position.copy(home);
    f.g.rotation.y = Math.PI;
    sc.add(f.g);
    const tag = textSprite(id === me ? 'DU' : (ctx.players[id]?.name ?? '?'), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: 0.28 });
    tag.position.set(0, 1.55, 0);
    f.g.add(tag);
    figs.set(id, { g: f.g, home, bow });
  });

  // Kamera: Totale hinter der Schießlinie oder Blick durchs Zielfernrohr
  const camWide = { pos: new THREE.Vector3(0, 4.4, 11), look: new THREE.Vector3(0, 1.2, -2.5) };
  const camAim = { pos: new THREE.Vector3(0, TY + 0.25, TZ + 6.2), look: new THREE.Vector3(0, TY, TZ) };
  let camMode: 'wide' | 'aim' = 'wide';
  const camLook = camWide.look.clone();
  st.camera.position.copy(camWide.pos);
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
  });

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudtitle" data-title></div><div class="hudrow" style="justify-content:center;align-items:flex-start;align-self:start;margin-top:6px"><span class="hudpill" data-wind></span><span class="hudpill" data-time></span></div><div class="hudbottom"><div class="hudbig" data-msg style="font-size:clamp(24px,6.5vw,38px)"></div><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const titleEl = q('title');
  const windEl = q('wind');
  const timeEl = q('time');
  const msgEl = q('msg');
  const subEl = q('sub');

  // ---------- Ablauf ----------
  const res: Record<string, Shot[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const total = (id: string) => res[id].reduce((a, s) => a + s.pts, 0);
  const myShots: [number, number][] = [];
  let i = 0;
  let phase: 'wait' | 'intro' | 'aim' | 'fly' | 'show' | 'over' = 'wait';
  let t0 = ctx.start ?? performance.now();
  let tapped = false;
  let finished = false;
  let fly: { obj: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; shot: Shot; id: string } | null = null;
  const popups: { sp: THREE.Sprite; t: number }[] = [];
  const name = (id: string) => (id === me ? 'Du' : (ctx.players[id]?.name ?? '?'));

  const windText = (k: number) => {
    const { wx } = plan[k];
    const s = Math.abs(wx) / R;
    const arrow = wx > 0 ? '→' : '←';
    return `Wind ${s < 0.12 ? 'schwach' : s < 0.3 ? `${arrow} mittel` : `${arrow} stark`}`;
  };

  const makeArrow = (id: string) => {
    const g = new THREE.Group();
    const col = CHAR_BY_ID[ctx.players[id]?.char ?? 'fox']?.color ?? '#ffffff';
    const shaft = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 5), '#f4e3c1', false);
    shaft.rotation.x = Math.PI / 2;
    const tip = mesh(new THREE.ConeGeometry(0.05, 0.14, 5), '#9aa0b5', false);
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = -0.6;
    const fl = mesh(new THREE.BoxGeometry(0.16, 0.02, 0.22), col, false);
    fl.position.z = 0.48;
    const fl2 = mesh(new THREE.BoxGeometry(0.02, 0.16, 0.22), col, false);
    fl2.position.z = 0.48;
    g.add(shaft, tip, fl, fl2);
    return g;
  };

  const shoot = (id: string, shot: Shot) => {
    const k = i;
    res[id].push(shot);
    if (id === me) {
      myShots.push([Math.round(shot.x * 1000) / 1000, Math.round(shot.y * 1000) / 1000]);
      ctx.mirror.send({ sc: total(me), s: myShots }, true);
      vibrate(20);
    }
    const obj = makeArrow(id);
    const from = new THREE.Vector3(plan[k].wx * 0.3, TY + 0.4, TZ + 6.5);
    const to = new THREE.Vector3(shot.x, TY + shot.y, TZ + 0.42);
    obj.position.copy(from);
    sc.add(obj);
    fly = { obj, from, to, shot, id };
    cross.visible = false;
    phase = 'fly';
    t0 = performance.now();
    sfx.tap();
  };

  const startSlot = () => {
    if (i >= slots.length) {
      phase = 'over';
      camMode = 'wide';
      const best = [...ids].sort((a, b) => total(b) - total(a));
      titleEl.textContent = 'Alle Pfeile verschossen';
      msgEl.textContent = `${name(best[0])} ${best[0] === me ? 'hast' : 'hat'} die meisten Punkte!`;
      subEl.textContent = best.map((id) => `${name(id)}: ${total(id)}`).join(' · ');
      windEl.textContent = '';
      timeEl.textContent = '';
      return;
    }
    const { id, r } = slots[i];
    phase = 'intro';
    camMode = 'wide';
    t0 = performance.now();
    tapped = false;
    titleEl.textContent = `Pfeil ${r + 1} von ${ARROWS}`;
    windEl.textContent = '';
    timeEl.textContent = '';
    msgEl.textContent = id === me ? 'Du bist dran!' : `${name(id)} ist dran`;
    subEl.textContent = id === me ? 'Gleich siehst du durchs Zielfernrohr' : 'Schau zu, wie gezielt wird';
    if (id === me) {
      sfx.go();
      vibrate([40, 40, 40]);
    }
  };

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (phase === 'aim' && slots[i]?.id === me) tapped = true;
  };
  if (!pup) ctx.root.addEventListener('pointerdown', onTap);

  /** Schüsse der anderen Menschen kommen über den Spiegel */
  const remoteShot = (id: string, r: number): Shot | null => {
    const m = ctx.mirror.get(id)?.d as { s?: [number, number][] } | undefined;
    const s = m?.s?.[r];
    if (!s) return null;
    return { x: s[0], y: s[1], pts: ringPoints(s[0], s[1]) };
  };
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && id !== me && !ctx.players[id]);

  st.start((dt, t) => {
    fx.update(dt);
    const now = performance.now();
    const el = now - t0;
    if (phase === 'wait') {
      if (now >= t0) startSlot();
    } else if (phase === 'intro') {
      const f = figs.get(slots[i].id)!;
      f.g.position.lerp(SHOOT, 1 - Math.exp(-dt * 6));
      if (el > INTRO) {
        phase = 'aim';
        camMode = 'aim';
        t0 = now;
        cross.visible = true;
        const col = CHAR_BY_ID[ctx.players[slots[i].id]?.char ?? 'fox']?.color ?? '#ffffff';
        ringM.color.set(col).lerp(new THREE.Color('#ffffff'), 0.25);
        windEl.textContent = windText(i);
        const id = slots[i].id;
        msgEl.textContent = id === me ? 'Tippe zum Schießen!' : `${name(id)} zielt…`;
        subEl.textContent = id === me ? 'Achte auf den Wind und halte dagegen' : '';
      }
    } else if (phase === 'aim') {
      const { id, r } = slots[i];
      const sec = el / 1000;
      let p = reticle(i, sec);
      timeEl.textContent = `${Math.max(0, Math.ceil((AIM - el) / 1000))} s`;
      if (id === me) {
        if (tapped || el >= AIM) shoot(id, { x: p.x + plan[i].wx, y: p.y + plan[i].wy, pts: ringPoints(p.x + plan[i].wx, p.y + plan[i].wy) });
      } else if (isBot(id)) {
        const b = planBot(id);
        const shot = botShot(id, r);
        // kurz vor dem Schuss wandert das Fadenkreuz dorthin, wo der Bot hinzielt
        const lead = Math.max(0, Math.min(1, 1 - (b.at[r] - el) / 700));
        p = { x: p.x + (shot.x - plan[i].wx - p.x) * lead, y: p.y + (shot.y - plan[i].wy - p.y) * lead };
        if (el >= b.at[r]) shoot(id, shot);
      } else {
        const shot = remoteShot(id, r);
        if (shot) shoot(id, shot);
        else if (el > REMOTE_WAIT) shoot(id, { x: 2 * R, y: 0, pts: 0 });
        else if (el > AIM) msgEl.textContent = `Warte auf ${name(id)}…`;
      }
      if (phase === 'aim') cross.position.set(p.x, TY + p.y, TZ + 0.3);
    } else if (phase === 'fly' && fly) {
      const k = Math.min(1, el / FLY);
      fly.obj.position.lerpVectors(fly.from, fly.to, k);
      fly.obj.position.y += Math.sin(Math.PI * k) * 0.35;
      const ahead = new THREE.Vector3().lerpVectors(fly.from, fly.to, Math.min(1, k + 0.05));
      ahead.y += Math.sin(Math.PI * Math.min(1, k + 0.05)) * 0.35;
      if (k < 1) {
        // +z zeigt nach hinten (Federn), die Spitze (-z) in Flugrichtung
        const pos = fly.obj.position;
        fly.obj.lookAt(2 * pos.x - ahead.x, 2 * pos.y - ahead.y, 2 * pos.z - ahead.z);
      }
      if (k >= 1) {
        // steckt in der Scheibe (oder daneben im Stroh/Gras)
        fly.obj.position.copy(fly.to);
        fly.obj.rotation.set(0, 0, 0);
        const { shot, id } = fly;
        const sp = textSprite(shot.pts ? `+${shot.pts}` : 'Daneben!', { size: 64, bg: shot.pts >= 9 ? '#ffd166' : '#ffffff', scale: 0.5 });
        sp.position.set(fly.to.x, fly.to.y + 0.45, fly.to.z + 0.2);
        sc.add(sp);
        popups.push({ sp, t: 0 });
        if (shot.pts >= 9) {
          fx.burst(fly.to.clone(), ['#ffd166', '#ffffff', '#ff5d8f'], 22, 2.5, 5);
          sfx.good();
        } else if (shot.pts === 0) sfx.bad();
        else sfx.plus();
        msgEl.textContent = shot.pts ? `${name(id)}: ${shot.pts} ${shot.pts === 1 ? 'Punkt' : 'Punkte'}` : `${name(id)}: daneben!`;
        subEl.textContent = '';
        timeEl.textContent = '';
        fly = null;
        phase = 'show';
        t0 = now;
      }
    } else if (phase === 'show') {
      if (el > SHOW) {
        const { id } = slots[i];
        // zurück in die Reihe
        figs.get(id)!.g.userData.back = true;
        if (id === me && res[me].length === ARROWS && !finished) {
          finished = true;
          ctx.finish(total(me));
        }
        i++;
        startSlot();
      }
    }
    // Figuren: wer nicht dran ist, geht zurück
    for (const [id, f] of figs) {
      const active = phase !== 'over' && slots[i]?.id === id && phase !== 'wait';
      if (!active) f.g.position.lerp(f.home, 1 - Math.exp(-dt * 4));
      f.bow.rotation.z = active && phase === 'aim' ? -0.2 : 0;
      f.g.position.y = active && phase === 'show' && fly === null && (res[id].at(-1)?.pts ?? 0) >= 9 ? Math.abs(Math.sin(t * 10)) * 0.25 : 0;
    }
    flag.rotation.z = (plan[Math.min(i, plan.length - 1)].wx > 0 ? -1 : 1) * Math.PI / 2 + Math.sin(t * 8) * 0.12;
    flag.position.x = -2.2 + (plan[Math.min(i, plan.length - 1)].wx > 0 ? 0.45 : -0.45);
    for (const pu of popups) {
      pu.t += dt;
      pu.sp.position.y += dt * 0.3;
      (pu.sp.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - Math.max(0, pu.t - 1.2) * 2);
    }
    // Kamera
    const want = camMode === 'aim' ? camAim : camWide;
    const back = aspect < 0.75 ? 1 + (0.75 - aspect) * 1.1 : 1;
    const wantPos = camMode === 'aim' ? want.pos.clone().setZ(TZ + (want.pos.z - TZ) * back) : want.pos.clone().multiplyScalar(back);
    const kk = 1 - Math.exp(-dt * 4);
    st.camera.position.lerp(wantPos, kk);
    camLook.lerp(want.look, kk);
    st.camera.lookAt(camLook);
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onTap);
      st.stop();
    },
    score: () => total(me),
    live: () => Object.fromEntries(ids.map((id) => [id, total(id)])),
  };
};
