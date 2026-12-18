import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { CHAR_BY_ID } from '../core/chars';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh, textSprite } from '../three/world';
import { figure } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import { ARCHERY, MG_BY_ID } from './defs';
import type { MgStart } from './types';

/*
 * Bogen-Duell in der Seitenansicht (wie ein 2D-Spiel, aber mit 3D-Figuren):
 * Links steht der Schütze, rechts die Scheibe. Man zieht irgendwo auf dem Bildschirm
 * nach hinten wie bei einer Schleuder: Richtung = Winkel, Länge = Kraft.
 * Eine Punktlinie zeigt den Anfang der Flugbahn. Wind schiebt den Pfeil.
 * Jede Runde steht die Scheibe ein Stück weiter weg.
 */

const { arrows: ARROWS, aim: AIM } = ARCHERY;
const INTRO = 1200;
const SHOW = 1500;
/** Entfernung der Scheibe je Runde */
export const DISTS = [8, 10, 12];
/** Scheibe: Mitte (Höhe) und Radius */
const TY = 1.55;
const R = 0.75;
const FACE_OFF = 0.12;
/** Abschusspunkt (Bogen) */
const BX = 0.35;
const BY = 1.0;
const G = 9.8;
const V_MIN = 5;
const V_MAX = 17;
const A_MIN = THREE.MathUtils.degToRad(-10);
const A_MAX = THREE.MathUtils.degToRad(75);
/** So lange zeigt die Punktlinie den Flug (ohne Wind) */
const PREVIEW_T = 0.36;
const REMOTE_WAIT = AIM + 8000;

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Punkte für einen Treffer: Abstand zur Mitte (Höhe) in Scheiben-Radien */
export const ringPoints = (dy: number) => {
  const d = Math.abs(dy) / R;
  return d >= 1 ? 0 : 10 - Math.floor(d * 10);
};

export type Flight = { path: [number, number][]; end: 'target' | 'stand' | 'ground'; dy: number; pts: number };

/** Flug berechnen (rein, gleiches Ergebnis auf allen Geräten) */
export const simulate = (ang: number, spd: number, dist: number, wind: number): Flight => {
  const face = dist - FACE_OFF;
  const dt = 1 / 120;
  let x = BX;
  let y = BY;
  let vx = Math.cos(ang) * spd;
  let vy = Math.sin(ang) * spd;
  const path: [number, number][] = [[x, y]];
  for (let k = 0; k < 6 / dt; k++) {
    const px = x;
    const py = y;
    vx += wind * dt;
    vy -= G * dt;
    x += vx * dt;
    y += vy * dt;
    // Scheibe oder Ständer von vorn getroffen
    if (px < face && x >= face) {
      const u = (face - px) / (x - px);
      const cy = py + (y - py) * u;
      if (cy > 0 && cy <= TY + R * 1.1) {
        path.push([face, cy]);
        const dy = cy - TY;
        const pts = ringPoints(dy);
        return { path, end: Math.abs(dy) <= R * 1.1 ? 'target' : 'stand', dy, pts };
      }
    }
    if (y <= 0) {
      const u = py / (py - y);
      path.push([px + (x - px) * u, 0]);
      return { path, end: 'ground', dy: 99, pts: 0 };
    }
    path.push([x, y]);
    if (x < -4 || x > dist + 14) break;
  }
  return { path, end: 'ground', dy: 99, pts: 0 };
};

/** Höhe, in der eine Bahn die Scheibenebene kreuzt (ohne Boden), für die Bots */
const crossY = (ang: number, spd: number, dist: number, wind: number) => {
  const vx = Math.cos(ang) * spd;
  const vy = Math.sin(ang) * spd;
  const d = dist - FACE_OFF - BX;
  let t: number;
  if (Math.abs(wind) < 1e-6) t = d / vx;
  else {
    const disc = vx * vx + 2 * wind * d;
    if (disc < 0) return -99;
    t = (-vx + Math.sqrt(disc)) / wind;
  }
  if (!(t > 0)) return -99;
  return BY + vy * t - 0.5 * G * t * t;
};
/** Tempo, mit dem man bei Winkel ang auf Höhe y an der Scheibe ankommt */
const speedFor = (ang: number, y: number, dist: number, wind: number) => {
  let lo = V_MIN;
  let hi = V_MAX;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (crossY(ang, m, dist, wind) < y) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
};

type Shot = { ang: number; spd: number; f: Flight };

/** Bot zielt auf eine bestimmte Punktzahl: Höhe im Ring → Tempo bei (fast) festem Winkel */
export const aimFor = (pts: number, side: number, rad: number, ang0: number, dist: number, wind: number): Shot => {
  const d = pts === 0 ? 1.2 + rad * 0.5 : (10 - pts + 0.2 + rad * 0.6) / 10;
  const want = TY + side * d * R;
  let best: Shot | null = null;
  for (let tries = 0; tries < 9; tries++) {
    const ang = ang0 + (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 0.04;
    // Zielhöhe nachführen, bis die Schritt-Simulation genau trifft
    let aimY = want;
    let spd = speedFor(ang, aimY, dist, wind);
    let f = simulate(ang, spd, dist, wind);
    for (let it = 0; it < 4 && f.dy !== 99; it++) {
      aimY -= f.dy + TY - want;
      spd = speedFor(ang, aimY, dist, wind);
      f = simulate(ang, spd, dist, wind);
    }
    best = { ang, spd, f };
    if (f.pts === pts) break;
  }
  return best!;
};

export const archery: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const rng = makeRng(ctx.seed);
  // Reihenfolge der Schüsse: alle Pfeil 1, dann alle Pfeil 2 …; je Schuss Wind und Zittern
  const slots = Array.from({ length: ARROWS }, (_, r) => ids.map((id) => ({ id, r }))).flat();
  const plan = slots.map(() => ({
    wind: (rng.next() - 0.5) * 3.2,
    f: [1.3 + rng.next() * 0.9, 2.6 + rng.next() * 1.4],
    p: [rng.next() * 6.3, rng.next() * 6.3],
  }));
  /** Zittern des Arms (Winkel) */
  const shake = (k: number, t: number, amp: number) => {
    const { f, p } = plan[k];
    return amp * (0.7 * Math.sin(f[0] * 1.7 * t + p[0]) + 0.3 * Math.sin(f[1] * 2.3 * t + p[1]));
  };
  const shakeAmp = (pw: number, holdMs: number) => 0.006 + pw * 0.006 + clamp((holdMs - 1500) / 3000, 0, 1) * 0.07;

  // Bots: Gesamtpunkte stehen vorab fest und werden auf die Pfeile verteilt
  const botPlan: Record<string, { pts: number[]; at: number[]; ang: number[]; side: number[]; rad: number[] }> = {};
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
      at: pts.map(() => 2600 + r.next() * 3400),
      ang: pts.map(() => THREE.MathUtils.degToRad(14 + r.next() * 22)),
      side: pts.map(() => (r.next() < 0.5 ? -1 : 1)),
      rad: pts.map(() => r.next()),
    };
    return botPlan[id];
  };
  /** Bot-Schuss: gewünschte Punkte → Höhe an der Scheibe → Tempo bei festem Winkel */
  const botShot = (id: string, r: number, k: number): Shot => {
    const b = planBot(id);
    return aimFor(b.pts[r], b.side[r], b.rad[r], b.ang[r], DISTS[r], plan[k].wind);
  };

  // ---------- Szene ----------
  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', shadow: 16, fov: 30 });
  const sc = st.scene;
  st.sun.position.set(-4, 14, 10);
  const fx = new Particles();
  sc.add(fx.group);
  // Boden als lange Bahn, Hügel und Wolken im Hintergrund
  const grass = mesh(new THREE.BoxGeometry(60, 0.6, 8), '#7cc464');
  grass.position.set(6, -0.3, -1);
  const front = mesh(new THREE.BoxGeometry(60, 0.6, 0.6), '#5faa4c', false);
  front.position.set(6, -0.32, 3.0);
  sc.add(grass, front);
  for (let i = 0; i < 7; i++) {
    const hill = mesh(new THREE.SphereGeometry(3 + (i % 3), 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), i % 2 ? '#8fd17a' : '#9edb88', false);
    hill.position.set(-8 + i * 5, -0.2, -9 - (i % 2) * 2);
    hill.scale.y = 0.55;
    sc.add(hill);
  }
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const m = mesh(new THREE.IcosahedronGeometry(0.7 + k * 0.15, 0), '#ffffff', false);
      m.position.set(k * 0.7 - 0.7, (k % 2) * 0.25, 0);
      c.add(m);
    }
    c.position.set(-6 + i * 5, 7 + (i % 2) * 1.5, -12);
    sc.add(c);
  }

  // Zielscheibe (zeigt zur Kamera, steckt aber in der Bahn): Gruppe wandert je Runde nach hinten
  const target = new THREE.Group();
  const face = new THREE.Group();
  const bands = ['#ffffff', '#f2f2f2', '#2b2340', '#3a3550', '#3a86ff', '#5a9dff', '#ef476f', '#ff6b8b', '#ffd166', '#ffe08a'];
  for (let k = 0; k < 10; k++) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * (1 - k / 10), R * (1 - k / 10), 0.04, 32), new THREE.MeshLambertMaterial({ color: bands[k] }));
    disc.rotation.x = Math.PI / 2;
    disc.position.z = 0.1 + k * 0.004;
    face.add(disc);
  }
  const straw = mesh(new THREE.CylinderGeometry(R * 1.12, R * 1.12, 0.22, 24), '#e3c16f');
  straw.rotation.x = Math.PI / 2;
  face.add(straw);
  // leicht zum Schützen gedreht, damit man die Ringe sieht
  face.rotation.y = -0.55;
  face.position.y = TY;
  target.add(face);
  for (const z of [-0.35, 0.35]) {
    const leg = mesh(new THREE.BoxGeometry(0.1, TY + 0.3, 0.1), '#8a5a33');
    leg.position.set(0.12, TY / 2 - 0.1, z);
    target.add(leg);
  }
  // Markierung der Mitte auf der Bahn-Ebene, damit man in 2D sieht, wo "10" ist
  const midMark = mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), '#ffd166', false);
  midMark.position.set(-0.3, TY, 0.45);
  target.add(midMark);
  let tx = DISTS[0];
  target.position.set(tx, 0, 0);
  sc.add(target);

  // Windfahne am Schützenstand und Windschlieren
  const pole = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), '#ffffff');
  pole.position.set(-0.9, 1.3, -1.0);
  const flag = mesh(new THREE.ConeGeometry(0.2, 0.75, 4), '#ef476f', false);
  flag.position.set(-0.9, 2.45, -1.0);
  sc.add(pole, flag);
  const streakM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 });
  const streaks = Array.from({ length: 10 }, (_, k) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.025, 0.025), streakM);
    s.position.set(-2 + ((k * 3.7) % 16), 1.2 + ((k * 1.9) % 4.5), -0.6);
    sc.add(s);
    return s;
  });

  // Vorschau: Punkte über das erste Stück des Flugs
  const DOTS = 12;
  const dotM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false });
  const dotGeo = new THREE.SphereGeometry(0.07, 6, 4);
  const dots = Array.from({ length: DOTS }, () => {
    const d = new THREE.Mesh(dotGeo, dotM);
    d.renderOrder = 20;
    d.visible = false;
    sc.add(d);
    return d;
  });

  // Figuren: Schütze bei x=0, Wartende dahinter
  const figs = new Map<string, { g: THREE.Group; home: THREE.Vector3; tag: THREE.Sprite }>();
  ids.forEach((id, i) => {
    const f = figure(ctx.players[id]?.char ?? 'fox', 1);
    const home = new THREE.Vector3(-1.5 - i * 0.8, 0, -2.2 - (i % 2) * 0.6);
    f.g.position.copy(home);
    f.g.rotation.y = Math.PI / 2;
    sc.add(f.g);
    const tag = textSprite(id === me ? 'DU' : (ctx.players[id]?.name ?? '?'), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: 0.32 });
    tag.position.set(0, 1.75, 0);
    f.g.add(tag);
    figs.set(id, { g: f.g, home, tag });
  });
  const SHOOT = new THREE.Vector3(0, 0, 0);
  // Bogen in der Hand des aktiven Schützen (dreht sich mit dem Winkel)
  const bow = new THREE.Group();
  const arcM = mesh(new THREE.TorusGeometry(0.5, 0.04, 5, 16, Math.PI), '#8a5a33', false);
  arcM.rotation.z = -Math.PI / 2;
  const bstring = mesh(new THREE.BoxGeometry(0.015, 1.0, 0.015), '#ffffff', false);
  bow.add(arcM, bstring);
  bow.position.set(BX, BY, 0.3);
  bow.visible = false;
  sc.add(bow);

  const makeArrow = (id: string) => {
    const g = new THREE.Group();
    const col = CHAR_BY_ID[ctx.players[id]?.char ?? 'fox']?.color ?? '#ffffff';
    const shaft = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5), '#f4e3c1', false);
    shaft.rotation.z = Math.PI / 2;
    const tip = mesh(new THREE.ConeGeometry(0.06, 0.16, 5), '#9aa0b5', false);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.6;
    const fl = mesh(new THREE.BoxGeometry(0.24, 0.18, 0.02), col, false);
    fl.position.x = -0.48;
    const fl2 = mesh(new THREE.BoxGeometry(0.24, 0.02, 0.18), col, false);
    fl2.position.x = -0.48;
    g.add(shaft, tip, fl, fl2);
    return g;
  };
  let nocked: THREE.Group | null = null;
  /** Pfeile, die in dieser Runde im Gras liegen (verschwinden beim nächsten Abstand) */
  const litter: THREE.Object3D[] = [];

  // Kamera: Seitenansicht, passt Schütze und Scheibe ins Bild
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
  });
  const camPos = new THREE.Vector3(5, 3, 30);
  const camLook = new THREE.Vector3(5, 2.5, 0);
  st.camera.position.copy(camPos);
  /** Ausschnitt: x von..bis und Boden-Höhe im Bild */
  const frame = (x0: number, x1: number, h: number, zoom = 1) => {
    const vf = THREE.MathUtils.degToRad(st.camera.fov);
    const th = Math.tan(vf / 2);
    const w = (x1 - x0) / zoom;
    const hh = h / zoom;
    const dist = Math.max(w / (2 * th * aspect), hh / (2 * th));
    const visH = 2 * th * dist;
    const cx = (x0 + x1) / 2;
    // Boden im unteren Viertel des Bilds (Hochformat), sonst knapp über dem Rand
    const ground = aspect < 1 ? 0.3 : 0.14;
    const cy = -0.4 + visH * (0.5 - ground);
    return { pos: new THREE.Vector3(cx, cy + 0.6, dist), look: new THREE.Vector3(cx, cy, 0) };
  };
  let camMode: 'scene' | 'hit' = 'scene';
  let hitAt = new THREE.Vector3();

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudtitle" data-title></div><div class="hudrow" style="justify-content:center;align-items:flex-start;align-self:start;margin-top:6px"><span class="hudpill" data-wind></span><span class="hudpill" data-dist></span><span class="hudpill" data-time></span></div><div class="hudbottom"><div class="archpow" data-pow><i></i></div><div class="hudbig" data-msg style="font-size:clamp(24px,6.5vw,38px)"></div><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const titleEl = q('title');
  const windEl = q('wind');
  const distEl = q('dist');
  const timeEl = q('time');
  const msgEl = q('msg');
  const subEl = q('sub');
  const powEl = q('pow');
  const powBar = powEl.firstElementChild as HTMLElement;
  powEl.style.visibility = 'hidden';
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
  const grabHint = document.createElement('div');
  grabHint.className = 'archgrab';
  grabHint.innerHTML = '<i></i>';
  grabHint.style.display = 'none';
  ctx.root.appendChild(grabHint);

  // ---------- Ablauf ----------
  const res: Record<string, Shot[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const total = (id: string) => res[id].reduce((a, s) => a + s.f.pts, 0);
  const myShots: [number, number][] = [];
  let i = 0;
  let phase: 'wait' | 'intro' | 'aim' | 'fly' | 'show' | 'over' = 'wait';
  let t0 = ctx.start ?? performance.now();
  let finished = false;
  let fly: { obj: THREE.Group; shot: Shot; id: string; t: number; dur: number } | null = null;
  const popups: { sp: THREE.Sprite; t: number }[] = [];
  const name = (id: string) => (id === me ? 'Du' : (ctx.players[id]?.name ?? '?'));
  const drag = { on: false, pid: -1, sx: 0, sy: 0, cx: 0, cy: 0, hold: 0, pw: 0, ang: 0.5 };
  /** Aktuelles Zielen (Winkel, Spannung), für Zuschauer weich nachgeführt */
  const aim = { ang: 0.35, pw: 0 };
  let tries = 0;
  let release = false;

  const windText = (k: number) => {
    const w = plan[k].wind;
    const s = Math.abs(w);
    const arrow = w > 0 ? '→' : '←';
    return `Wind ${s < 0.35 ? 'schwach' : s < 1.0 ? `${arrow} mittel` : `${arrow} stark`}`;
  };
  const spdOf = (pw: number) => V_MIN + pw * (V_MAX - V_MIN);

  const shoot = (id: string, shot: Shot) => {
    res[id].push(shot);
    if (id === me) {
      myShots.push([Math.round(shot.ang * 1e4) / 1e4, Math.round(shot.spd * 1e4) / 1e4]);
      ctx.mirror.send({ sc: total(me), s: myShots }, true);
      vibrate(20);
    }
    if (nocked) {
      sc.remove(nocked);
      nocked = null;
    }
    const obj = makeArrow(id);
    sc.add(obj);
    const dur = shot.f.path.length / 120;
    fly = { obj, shot, id, t: 0, dur };
    dots.forEach((d) => (d.visible = false));
    grabHint.style.display = 'none';
    powEl.style.visibility = 'hidden';
    phase = 'fly';
    t0 = performance.now();
    sfx.tap();
  };
  /** Pfeilposition auf dem Pfad bei Zeit t (s) */
  const pathPos = (f: Flight, t: number, out: THREE.Vector3) => {
    const n = f.path.length - 1;
    const u = clamp(t * 120, 0, n);
    const a = Math.floor(u);
    const b = Math.min(n, a + 1);
    const k = u - a;
    out.set(f.path[a][0] + (f.path[b][0] - f.path[a][0]) * k, f.path[a][1] + (f.path[b][1] - f.path[a][1]) * k, 0.3);
    return out;
  };

  const startSlot = () => {
    if (i >= slots.length) {
      phase = 'over';
      camMode = 'scene';
      bow.visible = false;
      const best = [...ids].sort((a, b) => total(b) - total(a));
      titleEl.textContent = 'Alle Pfeile verschossen';
      msgEl.textContent = `${name(best[0])} ${best[0] === me ? 'hast' : 'hat'} die meisten Punkte!`;
      subEl.textContent = best.map((id) => `${name(id)}: ${total(id)}`).join(' · ');
      windEl.textContent = '';
      distEl.textContent = '';
      timeEl.textContent = '';
      return;
    }
    const { id, r } = slots[i];
    // neue Runde: Scheibe rückt nach hinten, Pfeile im Gras verschwinden
    if (DISTS[r] !== tx) {
      tx = DISTS[r];
      for (const o of litter.splice(0)) sc.remove(o);
      for (const o of [...face.children]) if (o.userData.arrow) face.remove(o);
    }
    phase = 'intro';
    camMode = 'scene';
    t0 = performance.now();
    drag.on = false;
    release = false;
    svg.style.display = 'none';
    aim.ang = 0.35;
    aim.pw = 0;
    titleEl.textContent = `Pfeil ${r + 1} von ${ARROWS}`;
    windEl.textContent = windText(i);
    distEl.textContent = `${DISTS[r]} m`;
    timeEl.textContent = '';
    msgEl.textContent = id === me ? 'Du bist dran!' : `${name(id)} ist dran`;
    subEl.textContent = '';
    if (id === me) {
      sfx.go();
      vibrate([40, 40, 40]);
    }
  };

  // ---------- Eingabe ----------
  const myTurn = () => phase === 'aim' && slots[i]?.id === me;
  const S = () => Math.min(ctx.root.clientWidth || innerWidth, ctx.root.clientHeight || innerHeight);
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
  /** Wie eine Schleuder: nach links-unten ziehen schießt nach rechts-oben */
  const updDrag = () => {
    const dx = drag.sx - drag.cx;
    const dy = drag.cy - drag.sy;
    const len = Math.hypot(dx, dy);
    drag.pw = clamp(len / (0.42 * S()), 0, 1);
    if (len > 8) drag.ang = clamp(Math.atan2(dy, Math.max(0.0001, dx)), A_MIN, A_MAX);
    drawSvg();
  };
  const screenOf = (v: THREE.Vector3) => {
    const p = v.clone().project(st.camera);
    const box = ctx.root.getBoundingClientRect();
    return [box.left + ((p.x + 1) / 2) * box.width, box.top + ((1 - p.y) / 2) * box.height] as const;
  };
  const onDown = (e: PointerEvent) => {
    if (!myTurn() || drag.on) return;
    // Knöpfe im HUD nicht schlucken
    if ((e.target as Element).closest?.('button')) return;
    e.preventDefault();
    drag.on = true;
    drag.pid = e.pointerId;
    drag.sx = drag.cx = e.clientX;
    drag.sy = drag.cy = e.clientY;
    drag.hold = 0;
    drag.ang = aim.ang;
    try {
      ctx.root.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    updDrag();
    svg.style.display = '';
    grabHint.style.display = 'none';
    vibrate(10);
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
    drag.cx = e.clientX;
    drag.cy = e.clientY;
    updDrag();
    release = true;
  };
  const prevTouch = ctx.root.style.touchAction;
  if (!pup) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    ctx.root.addEventListener('pointermove', onMove);
    ctx.root.addEventListener('pointerup', onUp);
    ctx.root.addEventListener('pointercancel', onUp);
  }
  const hint = () => {
    msgEl.textContent = 'Zieh nach hinten!';
    subEl.textContent =
      tries === 0 && res[me].length === 0
        ? 'Irgendwo hinfassen und nach links unten ziehen: Richtung = Winkel, weiter = kräftiger. Loslassen = Schuss.'
        : 'Ziehen · zielen · loslassen';
  };

  const remoteShot = (id: string, r: number, k: number): Shot | null => {
    const m = ctx.mirror.get(id)?.d as { s?: [number, number][] } | undefined;
    const s = m?.s?.[r];
    if (!s) return null;
    return { ang: s[0], spd: s[1], f: simulate(s[0], s[1], DISTS[r], plan[k].wind) };
  };
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && id !== me && !ctx.players[id]);
  const fallShot = (r: number, k: number): Shot => ({ ang: -0.15, spd: V_MIN, f: simulate(-0.15, V_MIN, DISTS[r], plan[k].wind) });

  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const now = performance.now();
    const el = now - t0;
    // Scheibe gleitet zum Abstand der Runde
    target.position.x += (tx - target.position.x) * (1 - Math.exp(-dt * 3));
    if (phase === 'wait') {
      if (now >= t0) startSlot();
    } else if (phase === 'intro') {
      const f = figs.get(slots[i].id)!;
      f.g.position.lerp(SHOOT, 1 - Math.exp(-dt * 6));
      if (el > INTRO) {
        phase = 'aim';
        t0 = now;
        const id = slots[i].id;
        nocked = makeArrow(id);
        sc.add(nocked);
        bow.visible = true;
        if (id === me) {
          tries = 0;
          hint();
          powEl.style.visibility = '';
          powBar.style.width = '0%';
          grabHint.style.display = '';
        } else {
          msgEl.textContent = `${name(id)} zielt…`;
          subEl.textContent = '';
        }
      }
    } else if (phase === 'aim') {
      const { id, r } = slots[i];
      const sec = el / 1000;
      let want = { ang: 0.35, pw: 0 };
      timeEl.textContent = `${Math.max(0, Math.ceil((AIM - el) / 1000))} s`;
      if (id === me) {
        if (drag.on) {
          const pw = drag.pw;
          drag.hold = pw > 0.6 ? drag.hold + dt * 1000 : Math.max(0, drag.hold - dt * 2000);
          aim.ang = clamp(drag.ang + shake(i, sec, shakeAmp(pw, drag.hold)), A_MIN, A_MAX);
          aim.pw = pw;
          powBar.style.width = `${Math.round(pw * 100)}%`;
          powEl.classList.toggle('hot', drag.hold > 1500);
          if (!release) {
            msgEl.textContent = pw < 0.15 ? 'Weiter ziehen' : drag.hold > 1500 ? 'Der Arm zittert – los!' : 'Loslassen zum Schießen!';
            subEl.textContent = pw < 0.15 ? '' : 'Wind beachten!';
          }
          ctx.mirror.send({ sc: total(me), s: myShots, a: [r, Math.round(aim.ang * 1000) / 1000, Math.round(pw * 100) / 100] });
        } else if (!release) {
          aim.pw *= 0.8;
          const [bx, by] = screenOf(tmpV.set(0, 0.8, 0));
          const box = ctx.root.getBoundingClientRect();
          grabHint.style.left = `${clamp(bx - box.left + 40, 40, box.width - 40)}px`;
          grabHint.style.top = `${clamp(by - box.top, 80, box.height - 70)}px`;
        }
        const timeout = el >= AIM;
        if (release || timeout) {
          const fire = drag.on && drag.pw >= 0.15;
          release = false;
          drag.on = false;
          svg.style.display = 'none';
          if (fire) {
            const spd = spdOf(aim.pw);
            shoot(id, { ang: aim.ang, spd, f: simulate(aim.ang, spd, DISTS[r], plan[i].wind) });
          } else if (timeout) {
            shoot(id, fallShot(r, i));
            subEl.textContent = 'Zu spät!';
          } else {
            tries++;
            msgEl.textContent = 'Zu wenig gespannt';
            subEl.textContent = 'Weiter ziehen, dann loslassen';
            powBar.style.width = '0%';
            grabHint.style.display = '';
            aim.pw = 0;
          }
        }
      } else if (isBot(id)) {
        const b = planBot(id);
        const shot = botShot(id, r, i);
        // Bot spannt sichtbar, Winkel wandert zum Ziel
        const u = clamp((el - 500) / Math.max(1, b.at[r] - 900), 0, 1);
        const e = 1 - Math.pow(1 - u, 3);
        const pw = (shot.spd - V_MIN) / (V_MAX - V_MIN);
        want = { ang: 0.9 + (shot.ang - 0.9) * e + shake(i, sec, 0.05) * (1 - u), pw: pw * e };
        if (el >= b.at[r]) shoot(id, shot);
      } else {
        const shot = remoteShot(id, r, i);
        const m = ctx.mirror.get(id)?.d as { a?: [number, number, number] } | undefined;
        if (m?.a && m.a[0] === r) want = { ang: m.a[1], pw: m.a[2] };
        if (shot) shoot(id, shot);
        else if (el > REMOTE_WAIT) shoot(id, fallShot(r, i));
        else if (el > AIM) msgEl.textContent = `Warte auf ${name(id)}…`;
      }
      if (phase === 'aim') {
        if (id !== me) {
          const kk = 1 - Math.exp(-dt * 12);
          aim.ang += (want.ang - aim.ang) * kk;
          aim.pw += (want.pw - aim.pw) * kk;
        }
        // Vorschau ohne Wind
        const show = aim.pw > 0.05;
        const spd = spdOf(aim.pw);
        const vx = Math.cos(aim.ang) * spd;
        const vy = Math.sin(aim.ang) * spd;
        dots.forEach((d, k) => {
          d.visible = show;
          const tt = 0.03 + (k / (DOTS - 1)) * PREVIEW_T;
          if (show) d.position.set(BX + vx * tt, BY + vy * tt - 0.5 * G * tt * tt, 0.3);
        });
        dotM.opacity = Math.min(0.95, aim.pw * 2.5);
        bow.rotation.z = aim.ang;
        bstring.position.x = -aim.pw * 0.35;
        if (nocked) {
          const c = Math.cos(aim.ang);
          const s = Math.sin(aim.ang);
          const back = 0.15 - aim.pw * 0.35;
          nocked.position.set(BX + c * back, BY + s * back, 0.3);
          nocked.rotation.z = aim.ang;
        }
      }
    } else if (phase === 'fly' && fly) {
      fly.t = Math.min(fly.dur, fly.t + dt);
      const f = fly.shot.f;
      pathPos(f, fly.t, fly.obj.position);
      const ahead = pathPos(f, fly.t + 1 / 60, tmpV2);
      if (fly.t < fly.dur) {
        fly.obj.rotation.z = Math.atan2(ahead.y - fly.obj.position.y, ahead.x - fly.obj.position.x) || fly.obj.rotation.z;
        bstring.position.x *= 0.6;
      } else {
        const { shot, id } = fly;
        const at = fly.obj.position.clone();
        if (f.end === 'target') {
          // steckt in der Scheibe: an die Scheibe hängen, damit er mitwandert
          fly.obj.userData.arrow = true;
          const lp = face.worldToLocal(fly.obj.getWorldPosition(new THREE.Vector3()));
          const rz = fly.obj.rotation.z;
          sc.remove(fly.obj);
          face.add(fly.obj);
          fly.obj.position.copy(lp);
          fly.obj.rotation.set(0, 0.55, rz);
          camMode = 'hit';
          hitAt = at.clone();
        } else {
          litter.push(fly.obj);
          camMode = 'scene';
        }
        const sp = textSprite(shot.f.pts ? `+${shot.f.pts}` : f.end === 'ground' ? 'Daneben!' : 'Stroh!', {
          size: 64,
          bg: shot.f.pts >= 9 ? '#ffd166' : '#ffffff',
          scale: 0.6,
        });
        sp.position.set(at.x, at.y + 0.7, 0.8);
        sc.add(sp);
        popups.push({ sp, t: 0 });
        if (shot.f.pts >= 9) {
          fx.burst(at, ['#ffd166', '#ffffff', '#ff5d8f'], 22, 2.5, 5);
          sfx.good();
        } else if (shot.f.pts === 0) {
          if (f.end === 'ground') fx.burst(at, ['#7cc464', '#c9a26a'], 10, 2, 6);
          sfx.bad();
        } else sfx.plus();
        msgEl.textContent = shot.f.pts ? `${name(id)}: ${shot.f.pts} ${shot.f.pts === 1 ? 'Punkt' : 'Punkte'}` : `${name(id)}: daneben!`;
        subEl.textContent = f.end === 'ground' && f.path.at(-1)![0] > tx ? 'Zu hoch – drübergeflogen' : f.end === 'ground' || f.end === 'stand' ? 'Zu kurz' : '';
        timeEl.textContent = '';
        fly = null;
        phase = 'show';
        t0 = now;
      }
    } else if (phase === 'show') {
      if (el > SHOW) {
        const { id } = slots[i];
        if (id === me && res[me].length === ARROWS && !finished) {
          finished = true;
          ctx.finish(total(me));
        }
        i++;
        startSlot();
      }
    }
    // Figuren
    for (const [id, f] of figs) {
      const active = phase !== 'over' && phase !== 'wait' && slots[i]?.id === id;
      if (!active) f.g.position.lerp(f.home, 1 - Math.exp(-dt * 4));
      f.g.position.y = active && phase === 'show' && (res[id].at(-1)?.f.pts ?? 0) >= 9 ? Math.abs(Math.sin(t * 10)) * 0.25 : 0;
    }
    if (phase !== 'aim' && phase !== 'fly') bow.visible = phase === 'show';
    // Wind
    const w = plan[Math.min(i, plan.length - 1)].wind;
    flag.rotation.z = ((w > 0 ? -1 : 1) * Math.PI) / 2 + Math.sin(t * 8) * 0.12 * Math.min(1, Math.abs(w));
    flag.position.x = -0.9 + (w > 0 ? 0.38 : -0.38);
    streakM.opacity = clamp(Math.abs(w) / 1.6, 0.1, 0.6);
    for (const s of streaks) {
      s.position.x += w * dt * 2.2;
      if (s.position.x > tx + 4) s.position.x = -3;
      if (s.position.x < -3) s.position.x = tx + 4;
    }
    for (const pu of popups) {
      pu.t += dt;
      pu.sp.position.y += dt * 0.3;
      (pu.sp.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - Math.max(0, pu.t - 1.2) * 2);
    }
    // Kamera
    let want: { pos: THREE.Vector3; look: THREE.Vector3 };
    if (camMode === 'hit' && phase === 'show') {
      const z = frame(hitAt.x - 3, hitAt.x + 2, 4, 1);
      want = { pos: z.pos.setY(hitAt.y + 0.5), look: z.look.setY(hitAt.y) };
    } else {
      const fr = frame(-1.3, target.position.x + 1.1, 5.6);
      // im Flug ein wenig mitgehen
      if (fly) {
        const p = fly.obj.position;
        fr.look.x += clamp(p.x - fr.look.x, -1, 1) * 0.3;
        fr.pos.x = fr.look.x;
      }
      want = fr;
    }
    const kk = 1 - Math.exp(-dt * 3.5);
    camPos.lerp(want.pos, kk);
    camLook.lerp(want.look, kk);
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
      grabHint.remove();
      st.stop();
    },
    score: () => total(me),
    live: () => Object.fromEntries(ids.map((id) => [id, total(id) - (fly && fly.id === id ? fly.shot.f.pts : 0)])),
  };
};
