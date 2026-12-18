import * as THREE from 'three';
import { makeRng } from '../core/rng';
import type { CharId } from '../core/types';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { CROSS, carHits, crossCourse, crossScore, moverX, platformAt, sinkState, type Row } from './crossCourse';
import { MG_BY_ID } from './defs';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const HOP = 0.14;
const STUN = 0.9;
const CAR_COLS = ['#ef476f', '#3a86ff', '#ffd166', '#2bd46f', '#9b5de5', '#ff9f1c'];

/**
 * Hüpf-Parcours: Alle hüpfen gleichzeitig über Straßen und Flüsse zum Ziel.
 * Tippen = eine Reihe vor, wischen = zur Seite. Zurück geht nicht.
 * Wer angefahren wird oder ins Wasser fällt, muss zurück zur letzten Wiese.
 */
export const cross: MgStart = (ctx) => {
  const rows = crossCourse(makeRng(ctx.seed));
  const GOAL = rows.length - 1;
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const def = MG_BY_ID.cross;
  const startCol = (id: string) => {
    const n = ids.length;
    const k = ids.indexOf(id);
    return n <= 1 ? 0 : Math.round(-3 + (6 * k) / (n - 1));
  };

  const st = new Stage3D(ctx.root, { bg: '#a8dcf7', fog: [16, 30], shadow: 12, fov: 45 });
  const sc = st.scene;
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
        const tree = new THREE.Group();
        if ((c + r) % 3) {
          const trunk = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.4, 5), '#7a5234');
          trunk.position.y = 0.2;
          const top = mesh(new THREE.ConeGeometry(0.42, 1.0, 6), (c + r) % 2 ? '#2f7d5a' : '#3a9468');
          top.position.y = 0.85;
          tree.add(trunk, top);
        } else {
          const rock = mesh(new THREE.DodecahedronGeometry(0.38, 0), '#a3a0b0');
          rock.position.y = 0.25;
          tree.add(rock);
        }
        tree.position.set(c, 0, z);
        sc.add(tree);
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
      const g = mesh(new THREE.BoxGeometry(W, 0.4, 1), '#4a4858', false);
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
          const box = mesh(new THREE.BoxGeometry(L - 0.7, 0.55, 0.7), '#f3eee2');
          box.position.set(row.v > 0 ? -0.33 : 0.33, 0.7, 0);
          g2.add(box);
        }
        g2.add(body, cab);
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
      const g = mesh(new THREE.BoxGeometry(W, 0.3, 1), '#3f8fd0', false);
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
  // Spielfeldgrenze: außerhalb abgedunkelt
  const shadeM = new THREE.MeshBasicMaterial({ color: '#1d1b26', transparent: true, opacity: 0.28, depthWrite: false });
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(8, 3, rows.length + 12), shadeM);
    b.position.set(side * (CROSS.cols + 0.5 + 4), 1.2, -rows.length / 2 + 2);
    sc.add(b);
  }

  // ---------- Figuren ----------
  type Fig = { g: THREE.Group; body: THREE.Group; x: number; z: number; row: number; hopT: number; lastRow: number };
  const figs = new Map<string, Fig>();
  for (const id of ids) {
    const g = new THREE.Group();
    const body = buildChar((ctx.players[id]?.char as CharId) ?? 'penguin');
    body.scale.setScalar(id === me ? 0.5 : 0.42);
    body.rotation.y = Math.PI;
    g.add(body);
    const tag = textSprite(id === me ? 'DU' : (ctx.players[id]?.name ?? '?'), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: id === me ? 0.3 : 0.22 });
    tag.position.y = 1.25;
    g.add(tag);
    const x = startCol(id);
    g.position.set(x, 0, 0);
    sc.add(g);
    figs.set(id, { g, body, x, z: 0, row: 0, hopT: 1, lastRow: 0 });
  }

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time></span><span class="hudpill" data-row></span></div><div class="hudmsg" data-msg>${
    me ? 'Tippen = hüpfen · Wischen = zur Seite' : 'Wer kommt zuerst ins Ziel?'
  }</div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const rowEl = st.hud.querySelector<HTMLElement>('[data-row]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  let msgUntil = performance.now() + 5000;
  const flash = (t: string, ms = 900) => {
    msgEl.textContent = t;
    msgEl.hidden = false;
    msgUntil = performance.now() + ms;
  };

  // ---------- Eigene Figur ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => (performance.now() - t0) / 1000;
  const S = {
    row: 0,
    x: me ? startCol(me) : 0,
    maxRow: 0,
    fin: null as number | null,
    hop: null as null | { fx: number; fr: number; tx: number; tr: number; t: number },
    stun: 0,
    queue: [] as ('f' | 'l' | 'r')[],
  };
  const score = () => crossScore(S.maxRow, S.fin);
  const send = (force: boolean) => {
    if (!me) return;
    ctx.mirror.send({ sc: score(), r: S.row, x: Math.round(S.x * 100) / 100, s: S.stun > 0 ? 1 : 0 }, force);
  };
  const free = (r: number, x: number) => !rows[r].block.includes(Math.round(x));
  const tryMove = (k: 'f' | 'l' | 'r') => {
    if (S.fin !== null || gtime() * 1000 > CROSS.duration) return;
    if (S.hop || S.stun > 0) {
      if (S.queue.length < 1) S.queue.push(k);
      return;
    }
    const cur = rows[S.row];
    const onRiver = cur.kind === 'river';
    let tr = S.row;
    let tx = S.x;
    if (k === 'f') {
      tr = S.row + 1;
      if (rows[tr].kind !== 'river') tx = Math.round(S.x);
    } else {
      tx = (onRiver ? S.x : Math.round(S.x)) + (k === 'l' ? -1 : 1);
    }
    tx = Math.max(-CROSS.cols, Math.min(CROSS.cols, tx));
    if ((rows[tr].kind === 'grass' || rows[tr].kind === 'goal') && !free(tr, tx)) {
      // Baum oder Stein im Weg
      const f = figs.get(me)!;
      f.body.rotation.z = 0.3;
      sfx.minus();
      return;
    }
    S.hop = { fx: S.x, fr: S.row, tx, tr, t: 0 };
    sfx.step();
  };
  const checkpoint = (r: number) => {
    for (let k = r; k >= 0; k--) if (rows[k].kind === 'grass') return k;
    return 0;
  };
  const die = (why: 'car' | 'water') => {
    const f = figs.get(me)!;
    fx.burst(f.g.position.clone().setY(0.4), why === 'car' ? ['#ffffff', '#ffd166'] : ['#bfe6ff', '#ffffff', '#3f8fd0'], 16, 3, 7);
    sfx.bad();
    vibrate(why === 'car' ? [80, 40, 80] : 60);
    flash(why === 'car' ? 'Autsch! Zurück zur Wiese' : 'Platsch! Zurück zur Wiese');
    S.hop = null;
    S.queue = [];
    S.stun = STUN;
    const r = checkpoint(S.row);
    S.row = r;
    let x = Math.max(-CROSS.cols, Math.min(CROSS.cols, Math.round(S.x)));
    for (let d = 0; d <= CROSS.cols * 2 && !free(r, x); d++) x = Math.max(-CROSS.cols, Math.min(CROSS.cols, x + (d % 2 ? d : -d)));
    S.x = x;
    send(true);
  };
  const land = (t: number) => {
    const row = rows[S.row];
    if (row.kind === 'river' && !platformAt(row, S.x, t)) return die('water');
    if (row.kind === 'road' && carHits(row, S.x, t)) return die('car');
    if (S.row > S.maxRow) S.maxRow = S.row;
    if (row.kind === 'goal') {
      S.fin = Math.round(t * 1000);
      sfx.win();
      vibrate([40, 40, 120]);
      fx.burst(new THREE.Vector3(S.x, 1, -S.row), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 40, 5, 6);
      flash(`Im Ziel nach ${(t).toFixed(1).replace('.', ',')} s!`, 99999);
      send(true);
      ctx.finish(score());
      return;
    }
    send(true);
  };

  // Eingabe: Tippen = vor, Wischen links/rechts = zur Seite (wischen nach oben = auch vor)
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
    if (gtime() < 0) return;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) tryMove(dx < 0 ? 'l' : 'r');
    else if (dy < 40) tryMove('f');
  };
  const onKey = (e: KeyboardEvent) => {
    if (gtime() < 0) return;
    const k = e.key;
    if (k === 'ArrowUp' || k === 'w' || k === ' ') tryMove('f');
    else if (k === 'ArrowLeft' || k === 'a') tryMove('l');
    else if (k === 'ArrowRight' || k === 'd') tryMove('r');
    else return;
    e.preventDefault();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (me) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    ctx.root.addEventListener('pointerup', onUp);
    addEventListener('keydown', onKey);
  }

  // Andere: Menschen über den Spiegel, Bots nach ihrem feststehenden Ergebnis
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const otherState = (id: string, ms: number): { row: number; x: number; sc: number } => {
    if (isBot(id)) {
      const b = ctx.bots?.[id];
      if (b === undefined) return { row: 0, x: startCol(id), sc: 0 };
      const v = def.botLive!(b, ms);
      const row = v >= 1000 ? GOAL : Math.min(GOAL - 1, Math.floor(v));
      return { row, x: startCol(id), sc: v };
    }
    const m = ctx.mirror.get(id)?.d as { sc?: number; r?: number; x?: number } | undefined;
    return { row: m?.r ?? 0, x: m?.x ?? startCol(id), sc: m?.sc ?? 0 };
  };

  let camZ = 0;
  let camX = me ? startCol(me) * 0.85 : 0;
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
  });

  st.start((dt) => {
    fx.update(dt);
    const t = gtime();
    const tw = Math.max(0, t);
    // Fahrzeuge und Schwimmteile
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
      if (S.stun > 0) {
        S.stun -= dt;
        f.g.visible = Math.floor(S.stun * 12) % 2 === 0;
        if (S.stun <= 0) f.g.visible = true;
      }
      if (S.hop) {
        const row = rows[S.hop.tr];
        // auf dem Fluss treibt man beim Hüpfen mit
        if (rows[S.hop.fr].kind === 'river' && S.hop.fr === S.hop.tr) {
          S.hop.fx += row.v * dt;
          S.hop.tx += row.v * dt;
        }
        S.hop.t += dt / HOP;
        const k = Math.min(1, S.hop.t);
        S.x = S.hop.fx + (S.hop.tx - S.hop.fx) * k;
        f.body.position.y = Math.sin(Math.PI * k) * 0.45;
        f.body.rotation.y = S.hop.tx < S.hop.fx - 0.3 ? -Math.PI / 2 : S.hop.tx > S.hop.fx + 0.3 ? Math.PI / 2 : Math.PI;
        f.z = -(S.hop.fr + (S.hop.tr - S.hop.fr) * k);
        if (k >= 1) {
          S.row = S.hop.tr;
          S.x = S.hop.tx;
          S.hop = null;
          f.body.position.y = 0;
          land(tw);
        }
      } else if (S.fin === null && S.stun <= 0) {
        const row = rows[S.row];
        if (row.kind === 'river') {
          if (platformAt(row, S.x, tw)) {
            S.x += row.v * dt;
            // erst weit draußen fällt man runter, sonst wird man an den Rand geschoben
            if (Math.abs(S.x) > CROSS.cols + 1.3) die('water');
          } else die('water');
        } else if (row.kind === 'road' && carHits(row, S.x, tw)) die('car');
        f.z = -S.row;
        if (S.queue.length && !S.hop) tryMove(S.queue.shift()!);
      } else {
        f.z = -S.row;
        if (S.queue.length && S.stun <= 0 && !S.hop) tryMove(S.queue.shift()!);
      }
      f.body.rotation.z *= 0.8;
      if (S.fin !== null) f.body.position.y = Math.abs(Math.sin(tw * 8)) * 0.3;
      f.g.position.set(S.x, 0, f.z);
      send(false);
    }
    // Die anderen
    const ms = Math.max(0, t * 1000);
    for (const [id, f] of figs) {
      if (id === me) continue;
      const o = otherState(id, ms);
      if (o.row !== f.lastRow) {
        f.hopT = 0;
        f.lastRow = o.row;
      }
      f.hopT = Math.min(1, f.hopT + dt / HOP);
      f.x += (o.x - f.x) * Math.min(1, dt * 14);
      f.z += (-o.row - f.z) * Math.min(1, dt * 14);
      f.body.position.y = f.hopT < 1 ? Math.sin(Math.PI * f.hopT) * 0.4 : o.row >= GOAL ? Math.abs(Math.sin(tw * 8)) * 0.25 : 0;
      f.g.position.set(f.x, 0, f.z);
      f.row = o.row;
    }
    // HUD
    timeEl.textContent = `${Math.max(0, Math.ceil(CROSS.duration / 1000 - tw))} s`;
    const myRow = me ? S.row : Math.max(...[...figs.values()].map((f) => f.row));
    rowEl.textContent = me ? (S.fin !== null ? 'Im Ziel!' : `Reihe ${S.row} / ${GOAL}`) : `Vorne: Reihe ${myRow}`;
    if (performance.now() > msgUntil) msgEl.hidden = true;
    // Kamera folgt der eigenen Figur (Zuschauer: der vordersten)
    const focus = me ? figs.get(me)!.z : -myRow;
    camZ += (focus - camZ) * Math.min(1, dt * 4);
    const back = aspect < 0.8 ? 1 + (0.8 - aspect) * 1.3 : 1.15;
    // seitlich mitgehen, damit man sich im Hochformat immer in der Mitte sieht
    const wantX = me && aspect < 1.2 ? figs.get(me)!.g.position.x * 0.85 : 0;
    camX += (wantX - camX) * Math.min(1, dt * 5);
    st.camera.position.set(camX, 6.8 * back, camZ + 5.2 * back);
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
    live: () => {
      const ms = Math.max(0, gtime() * 1000);
      return Object.fromEntries(ids.map((id) => [id, id === me ? score() : otherState(id, ms).sc]));
    },
  };
};
