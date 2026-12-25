import * as THREE from 'three';
import type { CharId } from '../core/types';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { CLIMB } from './defs';
import { side } from './backdrop';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';
import { botDiff, botTraceOf, traceAt } from './botTrace';
import { climbBot } from './sims/climb';

const GAP = 1.5;
/** Ein ganzer Bildschirm Daumenweg = so viele Meter */
const PULL_H = 3.4;
/** Sichtbare Höhe (Meter) am Seil */
const VIEW_H = 6.6;
/** Duell: Bis zu diesem Abstand (Meter) bleiben beide im Bild. Ist der andere weiter weg, geht die Kamera wieder nah an die eigene Figur (seine Höhe steht oben in der Leiste) */
const BOTH = 6.5;
/** So lange (s) fährt die Kamera nach dem Start von der Übersicht zur eigenen Figur */
const ZOOM_IN = 0.9;
const SLIDE_MAX = 7;

/**
 * Seil-Sprint: Hand über Hand am Seil nach oben.
 * Das Seil klebt am Daumen: nach unten ziehen = hochklettern. Man darf erst loslassen,
 * wenn der andere Daumen schon greift. Ist kein Daumen mehr auf dem Bildschirm, rutscht man ab.
 */
export const climb: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const H = CLIMB.height;
  const ropeX = (id: string) => (ids.indexOf(id) - (ids.length - 1) / 2) * GAP;

  const st = new Stage3D(ctx.root, { shadow: 10, fov: 40 });
  const sc = st.scene;
  side(st, 'zelt', { back: 0.5, tall: H + 7, front: 3 });
  const fx = new Particles();
  sc.add(fx.group);
  // Gerüst oben, Glocken
  const span = Math.max(4, ids.length * GAP + 1.4);
  const beam = mesh(new THREE.BoxGeometry(span, 0.35, 0.35), '#8a5a33');
  beam.position.set(0, H + 1.4, -0.4);
  sc.add(beam);
  for (const side of [-1, 1]) {
    const post = mesh(new THREE.BoxGeometry(0.35, H + 1.6, 0.35), '#8a5a33');
    post.position.set((side * span) / 2, (H + 1.6) / 2, -0.4);
    sc.add(post);
  }
  // Höhenschilder an der Seite
  for (let m = 5; m < H; m += 5) {
    const sign = textSprite(`${m} m`, { size: 40, bg: '#ffffff', scale: 0.32 });
    sign.position.set(-span / 2 - 0.45, m, -0.2);
    sc.add(sign);
  }
  const goal = textSprite('ZIEL', { size: 64, bg: '#ffd166', scale: 0.55 });
  goal.position.set(0, H + 2.1, -0.4);
  sc.add(goal);

  type Climber = { g: THREE.Group; body: THREE.Group; bell: THREE.Group; h: number; shown: number; rung: boolean };
  const climbers = new Map<string, Climber>();
  for (const id of ids) {
    const x = ropeX(id);
    // Seil mit Knoten (zum Greifen)
    const rope = mesh(new THREE.CylinderGeometry(0.06, 0.06, H + 1.4, 6), '#d9b77e', false);
    rope.position.set(x, (H + 1.4) / 2, 0);
    sc.add(rope);
    for (let k = 1; k < H; k += 1) {
      const knot = mesh(new THREE.SphereGeometry(0.1, 6, 4), '#b8955a', false);
      knot.position.set(x, k, 0);
      sc.add(knot);
    }
    const bell = new THREE.Group();
    const b = mesh(new THREE.ConeGeometry(0.32, 0.45, 10, 1, true), '#ffd166');
    const clap = mesh(new THREE.SphereGeometry(0.08, 6, 4), '#8a5a33', false);
    clap.position.y = -0.22;
    bell.add(b, clap);
    bell.position.set(x + 0.45, H + 1.0, 0);
    sc.add(bell);
    const g = new THREE.Group();
    const body = buildChar((ctx.players[id]?.char as CharId) ?? 'penguin');
    body.scale.setScalar(0.55);
    body.position.set(0, -0.55, 0.28);
    body.rotation.y = 0;
    g.add(body);
    const tag = textSprite(id === me ? 'DU' : (ctx.players[id]?.name ?? '?'), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: 0.26 });
    tag.position.set(0, 0.75, 0.3);
    g.add(tag);
    g.position.set(x, 0.9, 0);
    sc.add(g);
    climbers.set(id, { g, body, bell, h: 0, shown: 0, rung: false });
  }

  // ---------- HUD ----------
  // Keine Erklärtexte im Spiel (dafür gibt es den Übungsmodus), nur Rückmeldungen wie „Abgerutscht!“
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-time></span><span class="hudpill" data-h></span></div><div class="hudmsg" data-msg hidden></div>`;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;
  const hEl = st.hud.querySelector<HTMLElement>('[data-h]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  let msgUntil = 0;
  const flash = (t: string, ms = 1200) => {
    msgEl.textContent = t;
    msgEl.hidden = false;
    msgUntil = performance.now() + ms;
  };

  // ---------- Eigenes Klettern ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => (performance.now() - t0) / 1000;
  let h = 0;
  let slide = 0;
  let fin: number | null = null;
  let everGrabbed = false;
  let pullAcc = 0;
  /** Daumen auf dem Seil; dy = Weg seit dem letzten Bild */
  const grips = new Map<number, { y: number; dy: number; el: HTMLElement }>();
  const mPerPx = () => PULL_H / (ctx.root.clientHeight || window.innerHeight);
  const over = () => gtime() * 1000 > CLIMB.duration;
  const score = () => (fin !== null && fin <= CLIMB.duration ? 1000 + Math.round((CLIMB.duration - fin) / 100) : Math.round(Math.min(h, H - 0.1) * 10) / 10);
  const send = (force = false) => me && ctx.mirror.send({ sc: score(), h: Math.round(h * 100) / 100 }, force);

  const thumbEl = (x: number, y: number) => {
    const d = document.createElement('div');
    d.className = 'climbthumb';
    const box = ctx.root.getBoundingClientRect();
    d.style.left = `${x - box.left}px`;
    d.style.top = `${y - box.top}px`;
    ctx.root.append(d);
    return d;
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    if (fin !== null || gtime() < 0) return;
    try {
      ctx.root.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    if (!grips.size && slide > 2.5) {
      vibrate(30);
      sfx.tap();
    }
    grips.set(e.pointerId, { y: e.clientY, dy: 0, el: thumbEl(e.clientX, e.clientY) });
    slide = 0;
    everGrabbed = true;
  };
  const onMove = (e: PointerEvent) => {
    const g = grips.get(e.pointerId);
    if (!g || fin !== null || over()) return;
    e.preventDefault();
    g.dy += e.clientY - g.y;
    g.y = e.clientY;
    const box = ctx.root.getBoundingClientRect();
    g.el.style.left = `${e.clientX - box.left}px`;
    g.el.style.top = `${e.clientY - box.top}px`;
  };
  /**
   * Seil klebt am Daumen: runter = hoch, rauf = runter. Pro Bild zählt nur ein Daumen (der am weitesten
   * nach unten zieht), sonst wäre man mit zwei gleichzeitig wischenden Fingern doppelt so schnell.
   * Ein ruhender Daumen hält das Seil fest.
   */
  const pull = () => {
    if (!grips.size) return;
    let dy = -Infinity;
    for (const g of grips.values()) {
      dy = Math.max(dy, g.dy);
      g.dy = 0;
    }
    h = Math.max(0, Math.min(H, h + dy * mPerPx()));
    if (dy > 0) {
      pullAcc += dy * mPerPx();
      if (pullAcc > 0.9) {
        pullAcc = 0;
        sfx.step();
      }
    }
  };
  const onUp = (e: PointerEvent) => {
    const g = grips.get(e.pointerId);
    if (!g) return;
    g.el.remove();
    grips.delete(e.pointerId);
    if (!grips.size && fin === null && h > 0.2) {
      flash('Abgerutscht! Erst den anderen Daumen aufsetzen', 1100);
      vibrate(50);
    }
  };
  // Am Computer: Pfeil links/rechts abwechselnd
  let lastKey = '';
  let keyAt = 0;
  const onKey = (e: KeyboardEvent) => {
    if (fin !== null || gtime() < 0 || over()) return;
    const k = e.key === 'ArrowLeft' || e.key === 'a' ? 'l' : e.key === 'ArrowRight' || e.key === 'd' ? 'r' : '';
    if (!k) return;
    e.preventDefault();
    if (k !== lastKey) {
      h = Math.min(H, h + 0.55);
      slide = 0;
      sfx.step();
    }
    lastKey = k;
    keyAt = performance.now();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (me) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
    ctx.root.addEventListener('pointermove', onMove);
    ctx.root.addEventListener('pointerup', onUp);
    ctx.root.addEventListener('pointercancel', onUp);
    addEventListener('keydown', onKey);
  }

  // Andere: Menschen über den Spiegel, Bots nach ihrem Ergebnis
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const other = (id: string, ms: number) => {
    if (isBot(id)) {
      // Bots klettern nach ihrem echten Verlauf (Höhe), ihr Stand ist der Spielstand dazu
      const tr = botTraceOf('climb', climbBot, botDiff(ctx.players[id]), ctx.seed, id);
      const h = Math.min(H, traceAt(tr, ms));
      return { h: ms >= tr.fin ? (tr.score >= 1000 ? H : tr.score) : h, sc: ms >= tr.fin ? tr.score : Math.round(Math.min(h, H - 0.1) * 10) / 10 };
    }
    const m = ctx.mirror.get(id)?.d as { sc?: number; h?: number } | undefined;
    return { h: m?.h ?? 0, sc: m?.sc ?? 0 };
  };

  let camY = 1.5;
  let camD = 0;
  let aspect = 0.5;
  st.fit((a) => {
    aspect = a;
  });

  st.start((dt, t) => {
    fx.update(dt);
    const tg = gtime();
    if (me && fin === null && tg >= 0 && !over()) {
      pull();
      const keyHold = performance.now() - keyAt < 450;
      if (!grips.size && !keyHold && everGrabbed && h > 0) {
        // nichts in der Hand: abrutschen, immer schneller
        slide = Math.min(SLIDE_MAX, slide + dt * 9);
        h = Math.max(0, h - slide * dt);
      }
      if (h >= H) {
        fin = Math.round(tg * 1000);
        h = H;
        sfx.win();
        vibrate([40, 40, 120]);
        flash(`Oben nach ${tg.toFixed(1).replace('.', ',')} s!`, 99999);
        for (const g of grips.values()) g.el.remove();
        grips.clear();
        send(true);
        ctx.finish(score());
      } else send(false);
    }
    const ms = Math.max(0, tg * 1000);
    let lead = 0;
    for (const [id, c] of climbers) {
      const target = id === me ? h : other(id, ms).h;
      // eigene Figur folgt direkt, andere weich
      c.shown = id === me ? target : c.shown + (target - c.shown) * Math.min(1, dt * 8);
      const moving = Math.abs(target - c.h) > 0.002;
      c.h = target;
      c.g.position.y = 0.9 + c.shown;
      // beim Klettern wippt die Figur hin und her
      c.body.rotation.z = Math.sin(c.shown * 3.2) * 0.12;
      c.body.position.x = Math.sin(c.shown * 3.2) * 0.05;
      c.body.position.y = -0.55 + (moving ? Math.abs(Math.sin(c.shown * 6.4)) * 0.05 : 0);
      if (c.shown >= H - 0.05 && !c.rung) {
        c.rung = true;
        fx.burst(c.bell.position.clone(), ['#ffd166', '#ffffff', '#ff5d8f'], 24, 3, 5);
        if (id !== me) sfx.plus();
      }
      if (c.rung) c.bell.rotation.z = Math.sin(t * 14) * 0.4 * Math.max(0, 1 - (t % 3));
      lead = Math.max(lead, c.shown);
    }
    // HUD
    timeEl.textContent = String(Math.max(0, Math.ceil(CLIMB.duration / 1000 - Math.max(0, tg))));
    hEl.textContent = me ? (fin !== null ? 'Oben!' : `${h.toFixed(1).replace('.', ',')} / ${H} m`) : `Vorne: ${Math.round(lead)} m`;
    if (performance.now() > msgUntil) msgEl.hidden = true;
    // Kamera. Übersicht: alle Seile im Bild, Höhe des Vordersten (Zuschauer, und im Countdown).
    // Duell: beide im Bild. Sonst fährt sie nach dem Start an die eigene Figur heran.
    const fovR = THREE.MathUtils.degToRad(st.camera.fov / 2);
    const distFor = (viewH: number, width: number) => Math.max(viewH / 2 / Math.tan(fovR), width / 2 / (Math.tan(fovR) * aspect));
    const allW = ids.length * GAP + 0.6;
    let want: { x: number; y: number; d: number };
    const over_ = { x: 0, y: lead + 1, d: distFor(VIEW_H, allW) };
    if (me && ids.length === 2) {
      const oh = climbers.get(ids.find((id) => id !== me)!)!.shown;
      const far = THREE.MathUtils.smoothstep(Math.abs(oh - h), BOTH, BOTH + 3);
      const gap = THREE.MathUtils.clamp(oh - h, -BOTH, BOTH) * (1 - far);
      want = { x: 0, y: h + gap / 2 + 1, d: distFor(Math.max(VIEW_H, Math.abs(gap) + 3.2), allW) };
    } else if (me) {
      const k = THREE.MathUtils.smoothstep(tg, 0, ZOOM_IN);
      const own = { x: ropeX(me) * (aspect < 0.8 ? 1 : 0.6), y: h + 1, d: distFor(VIEW_H, 0) };
      want = { x: over_.x + (own.x - over_.x) * k, y: over_.y + (own.y - over_.y) * k, d: over_.d + (own.d - over_.d) * k };
    } else want = over_;
    // Eigene Figur: Kamera folgt sofort (Seil klebt am Daumen), sonst weich
    const solo = me && ids.length !== 2;
    camY += (want.y - camY) * Math.min(1, solo ? 1 : dt * (me ? 8 : 3));
    camD = camD ? camD + (want.d - camD) * Math.min(1, solo ? 1 : dt * 4) : want.d;
    st.camera.position.set(want.x, camY + 0.4, camD);
    st.camera.lookAt(want.x, camY, 0);
  });

  return {
    stop() {
      ctx.root.removeEventListener('pointerdown', onDown);
      ctx.root.removeEventListener('pointermove', onMove);
      ctx.root.removeEventListener('pointerup', onUp);
      ctx.root.removeEventListener('pointercancel', onUp);
      removeEventListener('keydown', onKey);
      ctx.root.style.touchAction = prevTouch;
      for (const g of grips.values()) g.el.remove();
      st.stop();
    },
    score,
    live: () => {
      const ms = Math.max(0, gtime() * 1000);
      return Object.fromEntries(ids.map((id) => [id, id === me ? score() : other(id, ms).sc]));
    },
  };
};
