import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh } from '../three/world';
import { islandStage, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import { SCRATCH } from './defs';
import type { MgStart } from './types';

/** Auflösung der Rubbelfläche und des Rasters, mit dem der Fortschritt gezählt wird */
const TW = 256;
const TH = 160;
const GX = 32;
const GY = 20;
const BRUSH = 19;
/** Ab diesem Anteil gilt ein Los als frei */
const NEED = 0.86;

const CARD_W = 4.4;
const CARD_H = (CARD_W * TH) / TW;

const PRIZES = [
  { sym: '★', col: '#ffd166', txt: 'Stern' },
  { sym: '♥', col: '#ff5d8f', txt: 'Herz' },
  { sym: '♣', col: '#2bb673', txt: 'Klee' },
  { sym: '♦', col: '#3a86ff', txt: 'Diamant' },
  { sym: '☀', col: '#ff9f1c', txt: 'Sonne' },
  { sym: '✿', col: '#9b5de5', txt: 'Blume' },
];

/** Rubbel-Rennen: drei Lose freirubbeln, wer zuerst fertig ist, gewinnt */
export const scratch: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const prizes = Array.from({ length: SCRATCH.cards }, () => Array.from({ length: 3 }, () => rng.pick(PRIZES)));
  const st = new Stage3D(ctx.root, { bg: '#ffd9a8', shadow: 5 });
  const sc = st.scene;
  sc.add(islandStage(4.2, '#8fd06d'), skyClouds(4, 16, 6, -9));
  const fx = new Particles();
  sc.add(fx.group);

  // Staffelei mit dem Los
  const easel = new THREE.Group();
  for (const x of [-1.6, 1.6]) {
    const leg = mesh(new THREE.BoxGeometry(0.16, 4.2, 0.16), '#a0683a');
    leg.position.set(x, 2, -0.35);
    leg.rotation.x = -0.12;
    easel.add(leg);
  }
  const shelf = mesh(new THREE.BoxGeometry(4.8, 0.16, 0.5), '#a0683a');
  shelf.position.set(0, 0.85, 0.05);
  easel.add(shelf);
  sc.add(easel);

  // Unterseite (Gewinne) und Rubbelschicht als eigene Leinwände
  const under = document.createElement('canvas');
  under.width = TW;
  under.height = TH;
  const top = document.createElement('canvas');
  top.width = TW;
  top.height = TH;
  const ug = under.getContext('2d')!;
  const tg = top.getContext('2d')!;
  const underTex = new THREE.CanvasTexture(under);
  const topTex = new THREE.CanvasTexture(top);
  underTex.colorSpace = topTex.colorSpace = THREE.SRGBColorSpace;

  const card = new THREE.Group();
  const frame = mesh(new THREE.BoxGeometry(CARD_W + 0.3, CARD_H + 0.3, 0.1), '#ef476f');
  frame.position.z = -0.06;
  const base = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), new THREE.MeshBasicMaterial({ map: underTex }));
  const layer = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), new THREE.MeshBasicMaterial({ map: topTex, transparent: true }));
  layer.position.z = 0.01;
  card.add(frame, base, layer);
  card.position.set(0, 2.45, 0);
  card.rotation.x = -0.12;
  sc.add(card);

  st.fit((aspect) => {
    const d = st.fitDistance(CARD_W + 0.9, 2.5) * (aspect < 0.8 ? 1 : 1.15);
    st.camera.position.set(0, 2.9, d);
    st.camera.lookAt(0, 2.2, 0);
  });

  const cells = new Uint8Array(GX * GY);
  let cleared = 0;
  let cardNo = 0;
  let free = false;
  let done = false;
  let finishedAt = 0;
  let swap = 0;
  const pup = ctx.watch;
  // Startzeitpunkt (der Countdown läuft schon mit stehender Szene)
  const t0 = ctx.start ?? performance.now();

  const drawPrizes = (ug: CanvasRenderingContext2D, n: number) => {
    ug.fillStyle = '#fffaf0';
    ug.fillRect(0, 0, TW, TH);
    ug.strokeStyle = '#2b2340';
    ug.lineWidth = 4;
    ug.strokeRect(4, 4, TW - 8, TH - 8);
    ug.textAlign = 'center';
    ug.textBaseline = 'middle';
    prizes[n].forEach((p, i) => {
      const x = TW * (0.2 + i * 0.3);
      ug.fillStyle = p.col;
      ug.font = 'bold 70px sans-serif';
      ug.fillText(p.sym, x, TH * 0.47);
      ug.fillStyle = '#2b2340';
      ug.font = 'bold 18px sans-serif';
      ug.fillText(p.txt, x, TH * 0.8);
    });
  };
  const drawUnder = (n: number) => {
    drawPrizes(ug, n);
    underTex.needsUpdate = true;
  };
  // Am Ende: alle drei Lose noch einmal nebeneinander zeigen
  const gallery: THREE.Group[] = [];
  const showAll = () => {
    if (gallery.length) return;
    card.visible = false;
    for (let n = 0; n < SCRATCH.cards; n++) {
      const c = document.createElement('canvas');
      c.width = TW;
      c.height = TH;
      drawPrizes(c.getContext('2d')!, n);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const g = new THREE.Group();
      const fr = mesh(new THREE.BoxGeometry(CARD_W + 0.3, CARD_H + 0.3, 0.1), '#ef476f');
      fr.position.z = -0.06;
      g.add(fr, new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), new THREE.MeshBasicMaterial({ map: tex })));
      g.scale.setScalar(0.5);
      g.position.set(0, -2, 0.6);
      g.userData = { y: 3.75 - n * 1.5, rz: (n - 1) * 0.05, delay: n * 0.15 };
      sc.add(g);
      gallery.push(g);
    }
    subEl.textContent = 'Deine Lose';
  };
  let galleryT = 0;
  let finishTimer: ReturnType<typeof setTimeout> | null = null;
  const drawTop = () => {
    tg.globalCompositeOperation = 'source-over';
    const gr = tg.createLinearGradient(0, 0, TW, TH);
    gr.addColorStop(0, '#c9ccd6');
    gr.addColorStop(0.5, '#eef0f5');
    gr.addColorStop(1, '#aeb2bf');
    tg.fillStyle = gr;
    tg.fillRect(0, 0, TW, TH);
    tg.fillStyle = 'rgba(80,84,100,0.35)';
    tg.font = 'bold 22px sans-serif';
    tg.textAlign = 'center';
    tg.textBaseline = 'middle';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) tg.fillText('RUBBELN', TW * (0.28 + x * 0.44) + (y % 2 ? 16 : -16), TH * (0.2 + y * 0.3));
    topTex.needsUpdate = true;
  };
  const newCard = (n: number) => {
    cells.fill(0);
    cleared = 0;
    free = false;
    drawUnder(n);
    drawTop();
    layer.visible = true;
  };
  newCard(0);

  /** Fortschritt: 100 je fertigem Los, bei allen fertig 300 + Restzeit/100 */
  const progress = () => {
    if (done) return 300 + Math.max(0, SCRATCH.duration - finishedAt) / 100;
    return Math.min(299.9, cardNo * 100 + (free ? 100 : Math.min(99, (cleared / (GX * GY) / NEED) * 100)));
  };

  // Rubbeln: Pinsel radiert die Schicht weg, das Raster zählt mit
  const stamp = (x: number, y: number) => {
    tg.globalCompositeOperation = 'destination-out';
    tg.beginPath();
    tg.arc(x, y, BRUSH, 0, Math.PI * 2);
    tg.fill();
    const cw = TW / GX;
    const ch = TH / GY;
    const r2 = BRUSH * BRUSH;
    for (let gy = Math.max(0, Math.floor((y - BRUSH) / ch)); gy <= Math.min(GY - 1, Math.floor((y + BRUSH) / ch)); gy++)
      for (let gx = Math.max(0, Math.floor((x - BRUSH) / cw)); gx <= Math.min(GX - 1, Math.floor((x + BRUSH) / cw)); gx++) {
        const cx = (gx + 0.5) * cw - x;
        const cy = (gy + 0.5) * ch - y;
        if (cx * cx + cy * cy > r2) continue;
        const k = gy * GX + gx;
        if (!cells[k]) {
          cells[k] = 1;
          cleared++;
        }
      }
  };
  /** Zuschauer: freigerubbelte Zellen nachzeichnen */
  const paintCell = (k: number) => {
    const cw = TW / GX;
    const ch = TH / GY;
    tg.globalCompositeOperation = 'destination-out';
    tg.fillRect((k % GX) * cw - 1, Math.floor(k / GX) * ch - 1, cw + 2, ch + 2);
  };

  st.hud.innerHTML = `<div class="hudtitle" data-title></div><div class="hudbottom"><div class="hudpill" data-bar></div><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const titleEl = q('title');
  const barEl = q('bar');
  const subEl = q('sub');
  const hud = () => {
    titleEl.textContent = done ? 'Alle frei!' : `Los ${Math.min(cardNo + 1, SCRATCH.cards)} von ${SCRATCH.cards}`;
    const pc = done ? 100 : Math.round(Math.min(1, cleared / (GX * GY) / NEED) * 100);
    barEl.textContent = `${pc} %`;
  };
  subEl.textContent = pup ? '' : 'Rubbel das Los mit dem Finger frei!';

  const cellsHex = () => {
    let s = '';
    for (let i = 0; i < cells.length; i += 4) s += ((cells[i] << 3) | (cells[i + 1] << 2) | (cells[i + 2] << 1) | cells[i + 3]).toString(16);
    return s;
  };
  let lastMir = 0;
  const mir = (force = false) => {
    const now = performance.now();
    if (!force && now - lastMir < 200) return;
    lastMir = now;
    ctx.mirror.send({ sc: Math.round(progress() * 10) / 10, c: cardNo, f: free ? 1 : 0, d: done ? 1 : 0, g: cellsHex() }, force);
  };

  const cardFree = () => {
    free = true;
    layer.visible = false;
    fx.burst(new THREE.Vector3(0, 2.6, 0.3), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 30, 4, 6);
    sfx.good();
    vibrate([30, 30, 60]);
    if (cardNo + 1 >= SCRATCH.cards) {
      done = true;
      finishedAt = performance.now() - t0;
      subEl.textContent = `Fertig in ${(finishedAt / 1000).toFixed(1).replace('.', ',')} s!`;
      hud();
      mir(true);
      // erst kurz alle Lose zeigen, dann melden (die Zeit zählt schon jetzt)
      setTimeout(showAll, 450);
      finishTimer = setTimeout(() => ctx.finish(Math.round(progress() * 10) / 10), 2200);
      return;
    }
    swap = 1;
    mir(true);
    setTimeout(() => {
      if (done) return;
      cardNo++;
      newCard(cardNo);
      swap = -1;
      hud();
      mir(true);
    }, 650);
  };

  // Eingabe
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let last: { x: number; y: number } | null = null;
  let tick = 0;
  const toCard = (e: PointerEvent) => {
    const r = st.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, st.camera);
    const hit = ray.intersectObject(layer)[0];
    if (!hit?.uv) return null;
    return { x: hit.uv.x * TW, y: (1 - hit.uv.y) * TH };
  };
  const rub = (e: PointerEvent) => {
    if (done || free || swap) return;
    const p = toCard(e);
    if (!p) {
      last = null;
      return;
    }
    const from = last ?? p;
    const dist = Math.hypot(p.x - from.x, p.y - from.y);
    const steps = Math.max(1, Math.ceil(dist / 6));
    for (let i = 1; i <= steps; i++) stamp(from.x + ((p.x - from.x) * i) / steps, from.y + ((p.y - from.y) * i) / steps);
    last = p;
    topTex.needsUpdate = true;
    tick += dist;
    if (tick > 60) {
      tick = 0;
      sfx.tap();
    }
    hud();
    mir();
    if (cleared / (GX * GY) >= NEED) cardFree();
  };
  const down = (e: PointerEvent) => {
    e.preventDefault();
    last = null;
    if (performance.now() >= t0) rub(e);
  };
  const move = (e: PointerEvent) => {
    if ((e.buttons || e.pointerType === 'touch') && performance.now() >= t0) rub(e);
  };
  const up = () => (last = null);

  // Zuschauer: Stand vom Spieler übernehmen
  let seenCard = 0;
  let seenFree = 0;
  const follow = () => {
    const m = ctx.mirror.get(pup!)?.d as { c: number; f: number; d: number; g: string } | undefined;
    if (!m) return;
    if (m.c !== seenCard) {
      seenCard = m.c;
      cardNo = m.c;
      newCard(cardNo);
      seenFree = 0;
      swap = -1;
    }
    if (m.f && !seenFree) {
      seenFree = 1;
      free = true;
      layer.visible = false;
      fx.burst(new THREE.Vector3(0, 2.6, 0.3), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 30, 4, 6);
      if (!m.d) swap = 1;
    }
    done = !!m.d;
    if (done && !gallery.length) setTimeout(showAll, 450);
    let changed = false;
    for (let i = 0; i < m.g.length; i++) {
      const v = parseInt(m.g[i], 16);
      for (let b = 0; b < 4; b++) {
        const k = i * 4 + b;
        if (v & (8 >> b) && !cells[k]) {
          cells[k] = 1;
          cleared++;
          paintCell(k);
          changed = true;
        }
      }
    }
    if (changed) topTex.needsUpdate = true;
    hud();
  };

  if (!pup) {
    ctx.root.addEventListener('pointerdown', down);
    ctx.root.addEventListener('pointermove', move);
    ctx.root.addEventListener('pointerup', up);
    ctx.root.addEventListener('pointercancel', up);
  }
  hud();
  mir(true);

  st.start((dt, t) => {
    fx.update(dt);
    if (pup) follow();
    if (gallery.length) {
      galleryT += dt;
      for (const g of gallery) {
        const { y, rz, delay } = g.userData as { y: number; rz: number; delay: number };
        if (galleryT < delay) continue;
        g.position.y += (y - g.position.y) * Math.min(1, dt * 7);
        g.rotation.z += (rz - g.rotation.z) * Math.min(1, dt * 7);
      }
    }
    // Losewechsel: altes fliegt nach oben weg, neues rutscht von unten herein
    if (swap > 0 && free) {
      card.position.y += dt * 9;
      card.rotation.z += dt * 2.5;
    } else if (swap < 0) {
      if (card.position.y > 2.46) {
        card.position.y = -1.5;
        card.rotation.z = 0;
      }
      card.position.y = Math.min(2.45, card.position.y + dt * 10);
      if (card.position.y >= 2.45) swap = 0;
    } else {
      card.position.y = 2.45 + Math.sin(t * 2) * 0.02;
    }
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', down);
      ctx.root.removeEventListener('pointermove', move);
      ctx.root.removeEventListener('pointerup', up);
      ctx.root.removeEventListener('pointercancel', up);
      if (finishTimer) clearTimeout(finishTimer);
      underTex.dispose();
      topTex.dispose();
      st.stop();
    },
    score: () => Math.round(progress() * 10) / 10,
  };
};
