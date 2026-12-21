import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { mesh } from '../three/world';
import { COOKIE, cookieBotFinish, cookieShape, distToShape, precisionOf, type Pt } from './cookieShapes';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const R = 2.2;
const TEX = 512;
const N = COOKIE.points;

/**
 * Keks-Ausstecher: eine Form freihand nachfahren. Man sieht die eigene Linie,
 * gewertet wird nur, wie weit sie im Schnitt vom gestrichelten Umriss abweicht.
 * Ist der Erste fertig, haben alle anderen noch 5 Sekunden (Countdown oben).
 */
export const cookie: MgStart = (ctx) => {
  const shape = cookieShape(makeRng(ctx.seed));
  const pup = ctx.watch;
  const st = new Stage3D(ctx.root, { bg: '#f6e1c3', shadow: 6 });
  const sc = st.scene;
  // Tisch, Brett, Keks
  const table = mesh(new THREE.BoxGeometry(14, 0.4, 14), '#c98b4f', false);
  table.position.y = -0.45;
  table.receiveShadow = true;
  sc.add(table);
  for (let i = -6; i <= 6; i += 1.4) {
    const g = mesh(new THREE.BoxGeometry(0.04, 0.01, 14), '#b07a45', false);
    g.position.set(i, -0.24, 0);
    sc.add(g);
  }
  const board = mesh(new THREE.CylinderGeometry(R + 0.45, R + 0.5, 0.12, 40), '#f4ead8');
  board.position.y = -0.2;
  sc.add(board);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX;
  const g2 = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const cookieG = new THREE.Group();
  const side = mesh(new THREE.CylinderGeometry(R, R, 0.26, 48), '#d9a25f');
  const topM = new THREE.Mesh(new THREE.CircleGeometry(R, 48), new THREE.MeshLambertMaterial({ map: tex }));
  topM.rotation.x = -Math.PI / 2;
  topM.position.y = 0.131;
  cookieG.add(side, topM);
  sc.add(cookieG);
  // Das ausgestochene Stück (springt am Ende hoch)
  const piece = new THREE.Group();
  sc.add(piece);
  // Ausstecher-Nadel am Finger
  const needle = new THREE.Group();
  const nTip = mesh(new THREE.ConeGeometry(0.06, 0.5, 6), '#c9c4d6');
  nTip.rotation.x = Math.PI;
  nTip.position.y = 0.25;
  const nGrip = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 8), '#ef476f');
  nGrip.position.y = 0.85;
  needle.add(nTip, nGrip);
  needle.visible = false;
  sc.add(needle);
  const fx = new Particles();
  sc.add(fx.group);

  st.fit((aspect) => {
    const d = st.fitDistance(R * 2 + 0.8, R * 2 + 1.6) * (aspect < 0.8 ? 1 : 1.05);
    st.camera.position.set(0, d, d * 0.12);
    st.camera.lookAt(0, 0, 0.15);
  });

  // ---------- Zustand ----------
  const cut = new Uint8Array(N);
  let cutN = 0;
  /** eigene Freihand-Linien */
  let strokes: Pt[][] = [];
  /** Abweichung der eigenen Linie vom Umriss (Summe und Anzahl der Messpunkte) */
  let devSum = 0;
  let devN = 0;
  let done = false;
  let final = 0;
  /** Wann (performance.now) ich selbst fertig war */
  let myFin = 0;
  const t0 = ctx.start ?? performance.now();
  const now = () => performance.now() - t0;
  const progress = () => Math.min(1, cutN / N / COOKIE.need);
  const precision = () => precisionOf(devSum, devN);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  /** Punkte = Genauigkeit in Prozent; wer nicht fertig wird: Genauigkeit × geschaffter Umriss */
  const score = () => (done ? final : r1(precision() * progress()));

  /** Wer ist zuerst fertig geworden, und wann (performance.now)? Bots nach ihrer Rechnung, Menschen sobald ihr Ergebnis da ist */
  const ids = ctx.teams.flat();
  const nameOf = (id: string) => (id === ctx.me && !pup ? 'Du bist' : `${ctx.players[id]?.name ?? '?'} ist`);
  const first = (): { id: string; at: number } | null => {
    let best: { id: string; at: number } | null = null;
    const seen = ctx.doneAt?.() ?? {};
    for (const id of ids) {
      let at: number | undefined;
      if (id === ctx.me && !pup && myFin) at = myFin;
      else if (seen[id] !== undefined) at = seen[id];
      else if (ctx.players[id]?.bot && ctx.bots?.[id] !== undefined) {
        const f = cookieBotFinish(ctx.bots[id]);
        if (f < COOKIE.duration) at = t0 + f;
      }
      if (at !== undefined && at <= performance.now() && (!best || at < best.at)) best = { id, at };
    }
    return best;
  };

  const toPx = (x: number, z: number): [number, number] => [((x / R + 1) / 2) * TEX, ((z / R + 1) / 2) * TEX];
  const draw = () => {
    const s = shape;
    const g = g2;
    g.fillStyle = '#e8b878';
    g.fillRect(0, 0, TEX, TEX);
    // Streusel (fest pro Runde)
    const rr = makeRng(ctx.seed * 7);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = rr.pick(['#ffd166', '#ef476f', '#06d6a0', '#3a86ff', '#ffffff']);
      const a = rr.next() * Math.PI * 2;
      const d = Math.sqrt(rr.next()) * TEX * 0.47;
      g.save();
      g.translate(TEX / 2 + Math.cos(a) * d, TEX / 2 + Math.sin(a) * d);
      g.rotate(rr.next() * 3);
      g.fillRect(-6, -2, 12, 4);
      g.restore();
    }
    // Vorlage gestrichelt, darüber die eigene Freihand-Linie (so, wie man sie gefahren ist)
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.setLineDash([10, 9]);
    g.strokeStyle = 'rgba(120,70,30,0.6)';
    g.lineWidth = 5;
    g.beginPath();
    s.pts.forEach(([x, z], i) => {
      const [px, py] = toPx(x, z);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.closePath();
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = '#5a3418';
    g.lineWidth = 7;
    for (const line of strokes) {
      if (!line.length) continue;
      g.beginPath();
      line.forEach(([x, z], i) => {
        const [px, py] = toPx(x, z);
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
      });
      if (line.length === 1) g.lineTo(toPx(...line[0])[0] + 0.1, toPx(...line[0])[1]);
      g.stroke();
    }
    tex.needsUpdate = true;
  };

  // HUD: oben nur der Countdown, sobald jemand fertig ist; unten Umriss und Genauigkeit
  st.hud.innerHTML = `<div class="hudtitle" data-title></div><div class="hudbottom"><div class="hudpill" data-bar></div><div class="hudsub" data-sub></div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const titleEl = q('title');
  const barEl = q('bar');
  const subEl = q('sub');
  const hud = () => {
    barEl.textContent = done ? `${Math.round(score())} % genau` : `Umriss ${Math.floor(progress() * 100)} % · genau ${devN ? `${Math.round(precision())} %` : '–'}`;
  };
  subEl.textContent = '';

  // Spiegel für Zuschauer
  const cutHex = () => {
    let s = '';
    for (let i = 0; i < N; i += 4) s += ((cut[i] << 3) | (cut[i + 1] << 2) | (cut[i + 2] << 1) | (cut[i + 3] ?? 0)).toString(16);
    return s;
  };
  // Linien kompakt: je Koordinate zwei Zeichen (Basis 36), Linien durch Komma getrennt
  const enc = (v: number) => Math.round(Math.max(0, Math.min(1295, ((v + 2.4) / 4.8) * 1295))).toString(36).padStart(2, '0');
  const dec = (t: string) => (parseInt(t, 36) / 1295) * 4.8 - 2.4;
  const strokesStr = () => strokes.map((l) => l.map(([x, z]) => enc(x) + enc(z)).join('')).join(',');
  const parseStrokes = (str: string): Pt[][] =>
    str ? str.split(',').map((l) => Array.from({ length: Math.floor(l.length / 4) }, (_, i) => [dec(l.slice(i * 4, i * 4 + 2)), dec(l.slice(i * 4 + 2, i * 4 + 4))] as Pt)) : [];
  let lastMir = 0;
  const mir = (force = false) => {
    const t = performance.now();
    if (!force && t - lastMir < 200) return;
    lastMir = t;
    ctx.mirror.send({ sc: score(), g: cutHex(), l: strokesStr(), p: Math.round(precision()), d: done ? 1 : 0 }, force);
  };

  const popPiece = (ok: boolean) => {
    // Form als flaches Stück herausheben
    piece.clear();
    const sh = new THREE.Shape(shape.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const m = mesh(geo, ok ? '#e8b878' : '#b98a55');
    m.position.y = -0.13;
    piece.add(m);
    piece.position.set(0, 0, 0);
    piece.rotation.set(0, 0, 0);
    piece.userData = { t: 0, ok };
  };
  /** Fertig: ganz ausgestochen (zählt die Genauigkeit) oder Zeit um (Genauigkeit × Umriss) */
  const end = (complete: boolean) => {
    if (done) return;
    final = complete ? r1(precision()) : r1(precision() * progress());
    done = true;
    myFin = performance.now();
    needle.visible = false;
    if (complete) {
      popPiece(true);
      fx.burst(new THREE.Vector3(0, 0.6, 0), ['#ffd166', '#ff5d8f', '#3a86ff', '#2bd46f'], 30, 4, 6);
      if (!pup) {
        sfx.good();
        vibrate([30, 30, 60]);
      }
    } else if (!pup) sfx.minus();
    hud();
    if (!pup) {
      titleEl.textContent = complete ? '' : 'Zeit um!';
      subEl.textContent = complete ? `${shape.name} ausgestochen!` : `Nicht ganz fertig: ${Math.floor(progress() * 100)} % vom Umriss`;
      mir(true);
      finishTimer = setTimeout(() => ctx.finish(score()), 1400);
    }
  };
  let finishTimer: ReturnType<typeof setTimeout> | null = null;

  // ---------- Eingabe ----------
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.13);
  const hitP = new THREE.Vector3();
  const ndc = new THREE.Vector2();
  let last: { x: number; z: number } | null = null;
  /** erst wer die Linie berührt hat, schneidet (vorher passiert nichts) */
  let cutting = false;
  let tick = 0;
  const at = (e: PointerEvent) => {
    const r = st.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, st.camera);
    return ray.ray.intersectPlane(plane, hitP) ? { x: hitP.x, z: hitP.z } : null;
  };
  // Auf dem Handy: Nadel etwas über dem Finger, damit man die Linie sieht
  const lift = matchMedia('(pointer: coarse)').matches ? 0.35 : 0;
  const trace = (e: PointerEvent) => {
    if (done || pup || now() < 0) return;
    const p = at(e);
    if (!p) return;
    p.z -= lift;
    needle.visible = true;
    needle.position.set(p.x, 0.13, p.z);
    if (Math.hypot(p.x, p.z) > R + 0.1) {
      last = null;
      cutting = false;
      return;
    }
    if (!cutting) {
      // Ansetzen: nur auf der Linie
      if (distToShape(shape.pts, p.x, p.z) > COOKIE.tol * 1.6) {
        last = null;
        return;
      }
      cutting = true;
      last = null;
      strokes.push([]);
    }
    const from = last ?? p;
    const dist = Math.hypot(p.x - from.x, p.z - from.z);
    const steps = Math.max(1, Math.ceil(dist / 0.05));
    const s = shape.pts;
    const line = strokes[strokes.length - 1];
    let changed = false;
    for (let k = last ? 1 : 0; k <= steps; k++) {
      const x = from.x + ((p.x - from.x) * k) / steps;
      const z = from.z + ((p.z - from.z) * k) / steps;
      const d = distToShape(s, x, z);
      // gemessen wird die eigene Linie, gleichmäßig alle 0,05 Einheiten (weit daneben zählt wie 0 %)
      devSum += Math.min(d, COOKIE.acc);
      devN++;
      const lp = line[line.length - 1];
      if (!lp || Math.hypot(lp[0] - x, lp[1] - z) >= 0.04) {
        line.push([x, z]);
        changed = true;
      }
      // ausgestochen wird nur, wo die Linie den Umriss fast berührt
      if (d < COOKIE.tol)
        for (let i = 0; i < N; i++)
          if (!cut[i] && Math.hypot(s[i][0] - x, s[i][1] - z) < COOKIE.tol * 1.2) {
            cut[i] = 1;
            cutN++;
            changed = true;
          }
    }
    last = p;
    if (changed) {
      tick++;
      if (tick % 4 === 0) sfx.tap();
      draw();
      hud();
      mir();
      if (progress() >= 1) {
        cutting = false;
        last = null;
        end(true);
      }
    }
  };
  const down = (e: PointerEvent) => {
    e.preventDefault();
    last = null;
    trace(e);
  };
  const move = (e: PointerEvent) => {
    if (e.buttons || e.pointerType === 'touch') trace(e);
  };
  const up = () => {
    last = null;
    cutting = false;
    needle.visible = false;
  };

  // Zuschauer
  const follow = () => {
    const m = ctx.mirror.get(pup!)?.d as { g: string; l?: string; p?: number; d: number; sc: number } | undefined;
    if (!m) return;
    cut.fill(0);
    cutN = 0;
    for (let i = 0; i < m.g.length; i++) {
      const v = parseInt(m.g[i], 16);
      for (let b = 0; b < 4; b++)
        if (v & (8 >> b) && i * 4 + b < N) {
          cut[i * 4 + b] = 1;
          cutN++;
        }
    }
    strokes = parseStrokes(m.l ?? '');
    // Genauigkeit nur zur Anzeige nachbilden
    devN = 1;
    devSum = (1 - (m.p ?? 0) / 100) * COOKIE.acc;
    if (m.d && !done) {
      done = true;
      final = m.sc;
      if (progress() >= 1) popPiece(true);
    }
    draw();
    hud();
  };

  if (!pup) {
    ctx.root.addEventListener('pointerdown', down);
    ctx.root.addEventListener('pointermove', move);
    ctx.root.addEventListener('pointerup', up);
    ctx.root.addEventListener('pointercancel', up);
  }
  draw();
  hud();
  mir(true);
  let followT = 0;

  st.start((dt) => {
    fx.update(dt);
    if (pup) {
      followT -= dt;
      if (followT <= 0) {
        followT = 0.25;
        follow();
      }
    }
    // Ist jemand fertig, laufen für alle anderen noch 5 Sekunden (Anzeige oben)
    const f = first();
    if (!done && now() >= 0) {
      if (f) {
        const left = f.at + COOKIE.race - performance.now();
        titleEl.textContent = `${nameOf(f.id)} fertig! Noch ${Math.max(0, Math.ceil(left / 1000))} s`;
        if (left <= 0 && !pup) end(false);
      } else titleEl.textContent = '';
      if (!pup && now() >= COOKIE.duration) end(false);
    }
    // Ausgestochenes Stück hüpft hoch und fliegt weg
    if (piece.children.length) {
      const u = piece.userData as { t: number; ok: boolean };
      u.t += dt;
      piece.position.y = Math.sin(Math.min(1, u.t / 0.7) * Math.PI) * 1.4 + (u.t > 0.7 ? -(u.t - 0.7) * 6 : 0);
      piece.rotation.z = u.t * 3;
      piece.position.x = u.t * 4;
      if (u.t > 1.6) piece.clear();
    }
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', down);
      ctx.root.removeEventListener('pointermove', move);
      ctx.root.removeEventListener('pointerup', up);
      ctx.root.removeEventListener('pointercancel', up);
      if (finishTimer) clearTimeout(finishTimer);
      tex.dispose();
      st.stop();
    },
    score,
  };
};
