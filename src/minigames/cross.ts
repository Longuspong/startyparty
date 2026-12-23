import * as THREE from 'three';
import { makeRng } from '../core/rng';
import type { CharId } from '../core/types';
import { CHAR_BY_ID } from '../core/chars';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import {
  BOT_DT,
  CROSS,
  FREE,
  HOP,
  advanceBot,
  botRng,
  crossCourse,
  moverX,
  newBot,
  newRunner,
  runnerScore,
  sinkState,
  stepRunner,
  tryMove,
  type BotBrain,
  type Dir4,
  type Row,
  type Runner,
} from './crossCourse';
import { bake, BLUE, box, m as m3, PINK } from '../three/kit';
import { light, meadow, tent, tree } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const CAR_COLS = ['#ef476f', '#3a86ff', '#ffd166', '#2bd46f', '#9b5de5', '#ff9f1c'];

/**
 * Hüpf-Parcours: Alle hüpfen gleichzeitig über Straßen und Flüsse zum Ziel, jeder auf seinem eigenen
 * Spielfeld (man sieht nur sich selbst; die anderen als Punkte auf der Leiste am Rand).
 * Tippen oder nach oben wischen = vor, nach unten = zurück, links/rechts wischen = zur Seite.
 * Wer angefahren wird oder ins Wasser fällt, muss zurück zur letzten Wiese.
 * Bots spielen dieselben Regeln wirklich durch (auf allen Geräten gleich gerechnet).
 */
export const cross: MgStart = (ctx) => {
  const rows = crossCourse(makeRng(ctx.seed));
  const GOAL = rows.length - 1;
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const lane = (_id: string) => 0;
  const diffOf = (id: string) => (ctx.players[id]?.bot ? ctx.players[id]!.diff : 'medium');

  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', fog: [16, 30], shadow: 12, fov: 45 });
  const sc = st.scene;
  light(st, 'wiese');
  const fx = new Particles();
  sc.add(fx.group);
  const W = CROSS.wrap * 2 + 6;

  // ---------- Strecke ----------
  const moverObjs: { row: Row; m: Row['movers'][number]; g: THREE.Group; r: number }[] = [];
  rows.forEach((row, r) => {
    const z = -r;
    if (row.kind === 'grass' || row.kind === 'goal') {
      const g = mesh(new THREE.BoxGeometry(W, 0.4, 1), row.kind === 'goal' ? '#ffe08a' : r % 2 ? '#86cf6c' : '#7cc464', false);
      g.position.set(0, -0.2, z);
      sc.add(g);
      for (const c of row.block) {
        const o = new THREE.Group();
        if ((c + r) % 3) {
          const t = tree((c + r) % 2 ? '#3f9d56' : '#5bb75b');
          t.scale.setScalar(0.82);
          o.add(t);
        } else {
          const rock = mesh(new THREE.DodecahedronGeometry(0.38, 0), '#b3b0c0');
          rock.position.y = 0.25;
          o.add(rock);
        }
        o.position.set(c, 0, z);
        sc.add(o);
      }
      if (row.kind === 'goal') {
        for (const x of [-CROSS.cols - 0.6, CROSS.cols + 0.6]) {
          const p = mesh(new THREE.BoxGeometry(0.2, 2.4, 0.2), '#ffffff');
          p.position.set(x, 1.2, z - 0.3);
          sc.add(p);
        }
        const banner = textSprite('ZIEL', { size: 80, bg: '#ef476f', color: '#ffffff', scale: 0.9 });
        banner.position.set(0, 2.4, z - 0.3);
        sc.add(banner);
      }
    } else if (row.kind === 'road') {
      const g = mesh(new THREE.BoxGeometry(W, 0.4, 1), '#565268', false);
      g.position.set(0, -0.21, z);
      sc.add(g);
      if (rows[r + 1]?.kind === 'road')
        for (let x = -CROSS.wrap; x < CROSS.wrap; x += 1.4) {
          const d = mesh(new THREE.BoxGeometry(0.6, 0.02, 0.06), '#ffffff', false);
          d.position.set(x, 0.0, z - 0.5);
          sc.add(d);
        }
      row.movers.forEach((m, k) => {
        const g2 = new THREE.Group();
        const col = CAR_COLS[(r * 3 + k) % CAR_COLS.length];
        const L = m.len * 0.92;
        const body = mesh(new THREE.BoxGeometry(L, 0.38, 0.72), col);
        body.position.y = 0.32;
        const cab = mesh(new THREE.BoxGeometry(m.len > 1 ? 0.6 : L * 0.55, 0.3, 0.62), m.len > 1 ? col : '#d8f1ff');
        cab.position.set(m.len > 1 ? (row.v > 0 ? L / 2 - 0.3 : -L / 2 + 0.3) : 0, 0.65, 0);
        if (m.len > 1) {
          const load = mesh(new THREE.BoxGeometry(L - 0.7, 0.55, 0.7), '#f3eee2');
          load.position.set(row.v > 0 ? -0.33 : 0.33, 0.7, 0);
          g2.add(load);
        }
        const roof = mesh(new THREE.BoxGeometry(m.len > 1 ? 0.62 : L * 0.5, 0.07, 0.6), col);
        roof.position.set(cab.position.x, 0.83, 0);
        for (const zz of [-0.22, 0.22]) {
          const lamp = mesh(new THREE.BoxGeometry(0.06, 0.12, 0.16), '#fff2a8', false);
          lamp.position.set((Math.sign(row.v) * L) / 2, 0.34, zz);
          g2.add(lamp);
        }
        g2.add(body, cab, roof);
        for (const [x, zz] of [
          [-L / 2 + 0.2, -0.36],
          [L / 2 - 0.2, -0.36],
          [-L / 2 + 0.2, 0.36],
          [L / 2 - 0.2, 0.36],
        ]) {
          const w = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8), '#2b2340', false);
          w.rotation.x = Math.PI / 2;
          w.position.set(x, 0.14, zz);
          g2.add(w);
        }
        g2.position.z = z;
        sc.add(g2);
        moverObjs.push({ row, m, g: g2, r });
      });
    } else {
      const g = mesh(new THREE.BoxGeometry(W, 0.3, 1), '#2f9ec4', false);
      g.position.set(0, -0.35, z);
      sc.add(g);
      row.movers.forEach((m) => {
        const g2 = new THREE.Group();
        if (m.sink) {
          for (let k = 0; k < m.len; k++) {
            const b = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.55, 10), k % 2 ? '#ef476f' : '#ff7a59');
            b.position.set(k - (m.len - 1) / 2, 0, 0);
            const band = mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.08, 10), '#2b2340', false);
            band.position.copy(b.position);
            g2.add(b, band);
          }
        } else {
          const log = mesh(new THREE.CylinderGeometry(0.33, 0.33, m.len * 0.96, 8), '#9a6a3d');
          log.rotation.z = Math.PI / 2;
          const cap1 = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 8), '#e3c16f', false);
          cap1.rotation.z = Math.PI / 2;
          cap1.position.x = (m.len * 0.96) / 2 + 0.01;
          g2.add(log, cap1);
        }
        g2.position.set(0, -0.12, z);
        sc.add(g2);
        moverObjs.push({ row, m, g: g2, r });
      });
    }
  });
  // Festplatz hinter dem Start
  const back = new THREE.Group();
  back.add(m3(box(W, 0.4, 12), '#7ecb62', 0, -0.2, 6.5), meadow(46, [-7, 7, 1, 8], 3, 1.1));
  for (const [x, z, c] of [[-3.4, 3.6, PINK], [3.2, 4.2, BLUE]] as const) {
    const t = tent(c);
    t.position.set(x, 0, z);
    back.add(t);
  }
  for (const [x, z] of [[-1.7, 5], [1.4, 3.4], [-5, 2.4], [5, 2.6], [0, 6.6]]) {
    const t = tree();
    t.position.set(x, 0, z);
    back.add(t);
  }
  sc.add(bake(back));
  // Rand des Spielfelds: außerhalb abgedunkelt (wer dort hintreibt, fällt ins Wasser)
  const shadeM = new THREE.MeshBasicMaterial({ color: '#1d1b26', transparent: true, opacity: 0.2, depthWrite: false });
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(8, 2.5, rows.length + 12), shadeM);
    b.position.set(side * (FREE + 0.5 + 4), 1.0, -rows.length / 2 + 2);
    sc.add(b);
  }

  // ---------- Figuren ----------
  type Fig = { g: THREE.Group; body: THREE.Group; x: number; z: number; row: number; hopT: number; lastRow: number };
  const figs = new Map<string, Fig>();
  for (const id of ids) {
    const g = new THREE.Group();
    const body = buildChar((ctx.players[id]?.char as CharId) ?? 'penguin');
    body.scale.setScalar(id === me ? 0.5 : 0.45);
    body.rotation.y = Math.PI;
    g.add(body);
    const tag = textSprite(id === me ? 'DU' : (ctx.players[id]?.name ?? '?'), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: id === me ? 0.3 : 0.24 });
    tag.position.y = 1.25;
    g.add(tag);
    const x = lane(id);
    g.position.set(x, 0, 0);
    sc.add(g);
    figs.set(id, { g, body, x, z: 0, row: 0, hopT: 1, lastRow: 0 });
  }

  // ---------- HUD ----------
  // Fortschrittsleiste am rechten Rand: Ziel oben, jeder Spieler ein Punkt
  const colOf = (id: string) => CHAR_BY_ID[ctx.players[id]?.char as CharId]?.color ?? '#ffffff';
  const focusId0 = me || pup || '';
  const dots = ids
    .map(
      (id, i) =>
        `<i class="xdot${id === focusId0 ? ' me' : ''}" data-dot="${id}" style="background:${colOf(id)};left:calc(50% + ${id === focusId0 ? 0 : (i % 2 ? 1 : -1) * (4 + 5 * Math.floor(i / 2))}px)"><b>${id === me ? 'Du' : (ctx.players[id]?.name ?? '?').slice(0, 1)}</b></i>`,
    )
    .join('');
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time></span><span class="hudpill" data-row></span></div><div class="hudmsg" data-msg hidden></div><div class="xbar"><span class="xflag">🏁</span><div class="xtrack">${dots}</div></div>`;
  const dotEls = new Map(ids.map((id) => [id, st.hud.querySelector<HTMLElement>(`[data-dot="${id}"]`)!]));
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const rowEl = st.hud.querySelector<HTMLElement>('[data-row]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  let msgUntil = 0;
  const flash = (t: string, ms = 900) => {
    msgEl.textContent = t;
    msgEl.hidden = false;
    msgUntil = performance.now() + ms;
  };

  // ---------- Eigene Figur ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => (performance.now() - t0) / 1000;
  const R: Runner = newRunner(0, true);
  let queued: Dir4 | null = null;
  const score = () => runnerScore(R);
  const send = (force: boolean) => {
    if (!me) return;
    ctx.mirror.send({ sc: score(), r: R.row, x: Math.round(R.x * 100) / 100, s: R.stun > 0 ? 1 : 0 }, force);
  };
  let faceY = Math.PI;
  const doMove = (d: Dir4, t: number) => {
    const r = tryMove(rows, R, d, t);
    if (r === 'blocked') {
      sfx.minus();
      vibrate(20);
      return;
    }
    if (r) {
      sfx.step();
      faceY = d === 'f' ? Math.PI : d === 'b' ? 0 : d === 'l' ? -Math.PI / 2 : Math.PI / 2;
    }
  };
  const move = (d: Dir4) => {
    if (!me || gtime() < 0) return;
    if (R.hop || R.stun > 0) {
      queued = d;
      return;
    }
    doMove(d, gtime());
  };

  // Eingabe: Tippen oder hoch wischen = vor, runter = zurück, links/rechts wischen = zur Seite
  let down: { x: number; y: number; id: number } | null = null;
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onUp = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    down = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) move('f');
    else if (Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 'l' : 'r');
    else move(dy < 0 ? 'f' : 'b');
  };
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    const d: Dir4 | null = k === 'ArrowUp' || k === 'w' || k === ' ' ? 'f' : k === 'ArrowDown' || k === 's' ? 'b' : k === 'ArrowLeft' || k === 'a' ? 'l' : k === 'ArrowRight' || k === 'd' ? 'r' : null;
    if (!d) return;
    move(d);
    e.preventDefault();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (me) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    ctx.root.addEventListener('pointerup', onUp);
    addEventListener('keydown', onKey);
  }

  // Andere: Menschen über den Spiegel, Bots spielen hier wirklich (gleich auf allen Geräten)
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const bots = new Map<string, BotBrain>();
  for (const id of ids) if (id !== me && isBot(id)) bots.set(id, newBot(lane(id), diffOf(id), botRng(ctx.seed, id)));
  const otherState = (id: string): { row: number; x: number; sc: number; z: number | null; stun: boolean } => {
    const b = bots.get(id);
    if (b) {
      const h = b.R.hop;
      const z = h ? -(h.fr + (h.tr - h.fr) * Math.min(1, h.t)) : null;
      return { row: b.R.row, x: b.R.x, sc: runnerScore(b.R), z, stun: b.R.stun > 0 };
    }
    const m = ctx.mirror.get(id)?.d as { sc?: number; r?: number; x?: number; s?: number } | undefined;
    return { row: m?.r ?? 0, x: m?.x ?? lane(id), sc: m?.sc ?? 0, z: null, stun: !!m?.s };
  };
  const dieFx = (f: Fig, why: 'car' | 'water') =>
    fx.burst(f.g.position.clone().setY(0.4), why === 'car' ? ['#ffffff', '#ffd166'] : ['#bfe6ff', '#ffffff', '#3f8fd0'], 14, 3, 7);

  let camZ = 0;
  let camX = me ? lane(me) : pup ? lane(pup) : 0;
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
  });

  st.start((dt) => {
    fx.update(dt);
    const t = gtime();
    const tw = Math.max(0, t);
    for (const o of moverObjs) {
      o.g.position.x = moverX(o.row, o.m, tw);
      if (o.m.sink) {
        const s = sinkState(o.m, tw);
        o.g.position.y = -0.12 - s * 0.55 + (s > 0 && s < 1 ? Math.sin(tw * 40) * 0.04 : 0);
      }
    }
    // Eigene Figur
    if (me) {
      const f = figs.get(me)!;
      if (t >= 0) {
        const ev = stepRunner(rows, R, tw - Math.min(dt, tw), Math.min(dt, 0.1));
        if (ev === 'car' || ev === 'water') {
          dieFx(f, ev);
          sfx.bad();
          vibrate(ev === 'car' ? [80, 40, 80] : 60);
          flash(ev === 'car' ? 'Autsch! Zurück zur Wiese' : 'Platsch! Zurück zur Wiese');
          queued = null;
          send(true);
        } else if (ev === 'goal') {
          sfx.win();
          vibrate([40, 40, 120]);
          fx.burst(new THREE.Vector3(R.x, 1, -R.row), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 40, 5, 6);
          flash(`Im Ziel nach ${(R.fin! / 1000).toFixed(1).replace('.', ',')} s!`, 99999);
          send(true);
          ctx.finish(score());
        } else if (ev === 'land') send(true);
        if (queued && !R.hop && R.stun <= 0) {
          const q = queued;
          queued = null;
          doMove(q, tw);
        }
      }
      if (R.stun > 0) f.g.visible = Math.floor(R.stun * 12) % 2 === 0;
      else f.g.visible = true;
      const k = R.hop ? Math.min(1, R.hop.t) : 1;
      f.z = R.hop ? -(R.hop.fr + (R.hop.tr - R.hop.fr) * k) : -R.row;
      f.body.position.y = R.hop ? Math.sin(Math.PI * k) * 0.45 : R.fin !== null ? Math.abs(Math.sin(tw * 8)) * 0.3 : 0;
      let da = faceY - f.body.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      f.body.rotation.y += da * Math.min(1, dt * 18);
      // f.x mitführen: daran hängt die Kamera (sonst läuft man seitlich aus dem Bild)
      f.x = R.x;
      f.g.position.set(R.x, 0, f.z);
      send(false);
    }
    // Bots weiterrechnen (feste Schritte, damit alle Geräte dasselbe sehen)
    for (const [id, b] of bots) {
      advanceBot(rows, b, Math.max(0, tw - BOT_DT));
      if (b.ev === 'car' || b.ev === 'water') {
        dieFx(figs.get(id)!, b.ev);
        b.ev = null;
      }
    }
    // Die anderen
    for (const [id, f] of figs) {
      if (id === me) continue;
      const o = otherState(id);
      if (o.z !== null) {
        // Bot: genaue Position
        f.z = o.z;
        f.x = o.x;
        const h = bots.get(id)!.R.hop!;
        f.body.position.y = Math.sin(Math.PI * Math.min(1, h.t)) * 0.4;
      } else {
        if (o.row !== f.lastRow) {
          f.hopT = 0;
          f.lastRow = o.row;
        }
        f.hopT = Math.min(1, f.hopT + dt / HOP);
        const jump = Math.abs(-o.row - f.z) > 2.5;
        f.x += (o.x - f.x) * (jump ? 1 : Math.min(1, dt * 14));
        f.z += (-o.row - f.z) * (jump ? 1 : Math.min(1, dt * 14));
        f.body.position.y = f.hopT < 1 && !jump ? Math.sin(Math.PI * f.hopT) * 0.4 : o.row >= GOAL ? Math.abs(Math.sin(tw * 8)) * 0.25 : 0;
      }
      f.g.visible = !o.stun || Math.floor(tw * 12) % 2 === 0;
      f.g.position.set(f.x, 0, f.z);
      f.row = o.row;
    }
    // Eigenes Spielfeld: nur die eigene (bzw. beobachtete) Figur ist zu sehen
    let lead = 0;
    let leadId = ids[0];
    for (const [id, f] of figs)
      if (f.row > lead || (id === me && R.row > lead)) {
        lead = id === me ? R.row : f.row;
        leadId = id;
      }
    const focusId = me || pup || leadId;
    for (const [id, f] of figs) {
      if (id !== focusId) f.g.visible = false;
      const row = id === me ? R.row : f.row;
      const el = dotEls.get(id)!;
      el.style.bottom = `${(Math.min(GOAL, row) / GOAL) * 100}%`;
      el.classList.toggle('fin', row >= GOAL);
    }
    // HUD
    timeEl.textContent = String(Math.max(0, Math.ceil(CROSS.duration / 1000 - tw)));
    rowEl.textContent = me ? (R.fin !== null ? 'Im Ziel!' : `Reihe ${R.row} / ${GOAL}`) : `Vorne: Reihe ${lead}`;
    if (performance.now() > msgUntil) msgEl.hidden = true;
    // Kamera: in der Mitte über allen Bahnen, folgt der eigenen Figur (Zuschauer: der vordersten)
    const ff = figs.get(focusId)!;
    camZ += (ff.z - camZ) * Math.min(1, dt * 4);
    camX += (ff.x - camX) * Math.min(1, dt * 3);
    const back = aspect < 0.8 ? 1 + (0.8 - aspect) * 1.1 : 1.1;
    st.camera.position.set(camX, 6.6 * back, camZ + 5.0 * back);
    st.camera.lookAt(camX, 0, camZ - 2.4);
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onDown);
      ctx.root.removeEventListener('pointerup', onUp);
      removeEventListener('keydown', onKey);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score,
    live: () => Object.fromEntries(ids.map((id) => [id, id === me ? score() : otherState(id).sc])),
  };
};
