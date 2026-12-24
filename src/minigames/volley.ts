import * as THREE from 'three';
import { bake, BLUE, box, cyl, lit, m, PINK, SUN } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { duelists, nameOf } from './duel';
import { figure } from './kit3d';
import { hudTop, nameTag, ring, sender } from './pad';
import { volleyInput, volleyStep, VOL, VP, VW, zone, type VState } from './rt/volleySim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** So weit (ms) rechnet das Handy voraus, damit der eigene Kopf genau da köpft, wo man ihn sieht */
const LEAD = 60;

/** Strandball: Darstellung der Host-Simulation (siehe rt/volleySim.ts) */
export const volley: MgStart = (ctx) => {
  const { ids, mine } = duelists(ctx);
  const sgn = mine === 1 ? -1 : 1;
  const st = new Stage3D(ctx.root, { shadow: 11, fov: 34 });
  const sc = st.scene;
  side(st, 'hafen', { back: 3.5 });
  const fx = new Particles();
  sc.add(fx.group);
  sc.add(
    bake(
      new THREE.Group().add(
        m(box(60, 1.2, 6), '#f7dfa8', 0, -0.6, 0, lit('#f7dfa8', 0.18)),
        ...[-1, 1].map((k) => m(box(0.12, 0.03, 4), '#ffffff', k * (VOL.W + 0.05), 0.02, 0, { shadow: false })),
        ...[0.9, -1.3].map((z) => m(cyl(0.08, 0.08, VOL.net, 8), '#8a5a34', 0, VOL.net / 2, z)),
        ...[0, 1, 2, 3].map((i) => m(box(0.05, 0.05, 2.2), '#ffffff', 0, 1.05 + i * 0.33, -0.2, { shadow: false })),
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => m(box(0.05, 1.2, 0.05), '#ffffff', 0, 1.6, -1.2 + i * 0.34, { shadow: false })),
        m(box(0.14, 0.16, 2.3), PINK, 0, VOL.net - 0.06, -0.2, lit(PINK, 0.3)),
      ),
    ),
  );
  const ball = bake(
    new THREE.Group().add(
      ...Array.from({ length: 6 }, (_, i) => {
        const c = i % 2 ? '#ffffff' : [PINK, BLUE, SUN][i / 2];
        return m(new THREE.SphereGeometry(VOL.ballR, 3, 12, (i * Math.PI) / 3, Math.PI / 3), c, 0, 0, 0, lit(c, 0.25));
      }),
    ),
  );
  sc.add(ball);
  // Landepunkt: etwas zur Kamera gekippt, sonst sieht man ihn von der Seite kaum
  const spot = new THREE.Group();
  const halo = ring(0.42, '#1d1b26', 0.34, 0.85);
  const inner = ring(0.48, '#ffffff', 0.22, 1);
  for (const [i, o] of [halo, inner].entries()) {
    (o.material as THREE.Material).depthTest = false;
    o.renderOrder = 3 + i;
    o.rotation.x = -1.2;
    spot.add(o);
  }
  spot.position.set(0, 0.05, 0.9);
  sc.add(spot);
  const figs = ids.map((id, i) => {
    const f = figure(ctx.players[id].char, 1.22);
    const tag = nameTag(ctx, id, 0.46);
    // Unter den Füßen, damit das Schild nie den Ball verdeckt
    tag.position.set(0, -0.58, 1.4);
    f.g.add(tag);
    sc.add(f.g);
    return { ...f, id, i, hop: 0, step: 0 };
  });

  st.fit((aspect) => {
    const wide = aspect > 1.05;
    const d = st.fitDistance(VOL.W * 2 + 1, wide ? 9.2 : 13.4);
    st.camera.position.set(0, wide ? 4.1 : 4.6, d);
    st.camera.lookAt(0, wide ? 2.9 : 3.9, 0);
  });

  const hud = hudTop(st.hud, VOL.duration / 1000, mine >= 0 ? 'Stell dich unter den Ball. Der Ring zeigt, wo er landet.' : '');

  // ---------- Steuerung: Finger irgendwo auflegen und ziehen ----------
  const [back, front] = zone(0);
  /** Mein Ziel, gerechnet, als stünde ich links */
  let goal = (back + front) / 2;
  let pid: number | null = null;
  let lx = 0;
  const keys = new Set<string>();
  const out = mine >= 0 ? sender(ctx, () => volleyInput((goal - back) / (front - back))) : null;
  const shiftBy = (d: number) => (goal = Math.max(back, Math.min(front, goal + d)));
  const down = (e: PointerEvent) => {
    if (pid !== null || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    pid = e.pointerId;
    lx = e.clientX;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    const r = ctx.root.getBoundingClientRect();
    // Ein Drittel der Breite reicht für den ganzen Weg
    shiftBy(((e.clientX - lx) / Math.min(r.width, 460)) * (front - back) * 2.6);
    lx = e.clientX;
    out?.send();
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === pid) pid = null;
  };
  const key = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (!['arrowleft', 'arrowright', 'a', 'd'].includes(k)) return;
    e.preventDefault();
    if (e.type === 'keydown') keys.add(k);
    else keys.delete(k);
  };
  const prev = ctx.root.style.touchAction;
  if (mine >= 0) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('keydown', key);
    addEventListener('keyup', key);
  }

  let mx = goal;
  let touches = 0;
  let phase = -1;
  const show = { x: 0, y: VOL.serveY, spin: 0 };
  const v = new THREE.Vector3();
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    if (keys.size) {
      shiftBy((keys.has('arrowright') || keys.has('d') ? 1 : 0) * dt * 7 - (keys.has('arrowleft') || keys.has('a') ? 1 : 0) * dt * 7);
      out?.send();
    }
    const { w, p, t: clock } = buf[buf.length - 1].s;
    // Vom neuesten Stand aus bis jetzt weiterrechnen
    let off = Infinity;
    for (const b of buf) off = Math.min(off, b.at - b.s.t);
    const ahead = Math.max(0, Math.min(200, performance.now() - off - clock + LEAD)) / 1000;
    const S: VState = { bx: w[VW.bx], by: w[VW.by], vx: w[VW.vx], vy: w[VW.vy], x: [p[ids[0]][0], p[ids[1]][0]], v: [p[ids[0]][1], p[ids[1]][1]], phase: w[VW.phase], pt: w[VW.pt], touches: w[VW.touches], serve: w[VW.serve] };
    const tgt: [number, number] = [p[ids[0]][3], p[ids[1]][3]];
    if (mine >= 0) {
      // Die eigene Figur reagiert sofort
      const d = goal - mx;
      const mv = Math.max(-VOL.speed * dt, Math.min(VOL.speed * dt, d));
      mx += mv;
      S.x[mine] = mx * sgn;
      tgt[mine] = goal * sgn;
    }
    if (clock >= 0) for (let q = ahead; q > 0.001; q -= 1 / 60) if (volleyStep(S, tgt, Math.min(q, 1 / 60)) === 'sand') break;
    if (mine >= 0) S.x[mine] = mx * sgn;
    // Kleine Abweichungen weich ausgleichen, große (neuer Aufschlag) sofort übernehmen
    const far = Math.hypot(S.bx * sgn - show.x, S.by - show.y);
    const k = far > 2 ? 1 : Math.min(1, dt * 30);
    show.x += (S.bx * sgn - show.x) * k;
    show.y += (S.by - show.y) * k;
    const hang = S.phase === VP.hang;
    ball.position.set(show.x, show.y + (hang ? Math.sin(t * 5) * 0.08 : 0), 0.1);
    show.spin += dt * (hang ? 0.6 : S.vx * sgn * -1.6);
    ball.rotation.set(0.5, 0.4, show.spin);
    // Wo der Ball landet
    if (S.phase === VP.play || hang) {
      const L: VState = { ...S, phase: VP.play, x: [-99, 99], v: [0, 0] };
      if (!hang) for (let i = 0; i < 120 && volleyStep(L, [-99, 99], 1 / 40) !== 'sand' && !(L.vy < 0 && L.by < VOL.headY + 0.75); i++);
      spot.position.x = L.bx * sgn;
      (inner.material as THREE.MeshBasicMaterial).color.set(L.bx * sgn < 0 ? '#ffd166' : '#ffffff');
      spot.scale.setScalar(1 + Math.sin(t * 9) * 0.06);
    }
    spot.visible = S.phase === VP.play || hang;

    if (w[VW.touches] > touches) {
      const who = figs[w[VW.bx] < 0 ? 0 : 1];
      who.hop = 1;
      sfx.tap();
      if (who.i === mine) vibrate(12);
    }
    touches = w[VW.touches];
    if (w[VW.phase] !== phase) {
      phase = w[VW.phase];
      if (phase === VP.point) {
        const won = w[VW.who] === mine;
        fx.burst(v.set(w[VW.bx] * sgn, 0.3, 0.5), ['#fff0c4', '#f3d596', '#e9c98a'], 22, 3.6, 9);
        if (won || mine < 0) sfx.win();
        else sfx.minus();
        if (mine >= 0) vibrate(won ? 30 : 50);
        const pts = p[ids[w[VW.who]]][4];
        hud.say(mine < 0 ? `Punkt für ${nameOf(ctx, ids[w[VW.who]])}` : won ? (pts === VOL.win - 1 ? 'Dein Punkt! Noch einer fehlt.' : 'Dein Punkt!') : `Punkt für ${nameOf(ctx, ids[1 - mine])}`, 1400);
      } else if (phase === VP.hang && clock > 1000 && mine >= 0) hud.say(w[VW.serve] === mine ? 'Du hast Aufschlag' : 'Achtung, der andere fängt an', 1100);
    }
    figs.forEach((f) => {
      const x = S.x[f.i] * sgn;
      const vx = (x - f.g.position.x) / Math.max(dt, 0.001);
      f.g.position.x = x;
      const go = Math.min(1, Math.abs(vx) / 4);
      f.step += dt * go * 17;
      f.hop = Math.max(0, f.hop - dt * 3.4);
      const cheer = phase === VP.point && w[VW.who] === f.i;
      const hop = Math.sin(f.hop * Math.PI) * 0.22;
      f.body.position.y = Math.abs(Math.sin(f.step)) * 0.16 * go + hop + (cheer ? Math.abs(Math.sin(t * 9)) * 0.5 : 0);
      f.body.scale.setScalar(1.22).multiply(v.set(1 + hop * 0.3, 1 - hop * 0.35, 1 + hop * 0.3));
      const face = x < 0 ? 0.55 : -0.55;
      f.body.rotation.y += ((go > 0.3 ? Math.sign(vx) * 1.1 : face) - f.body.rotation.y) * Math.min(1, dt * 10);
      f.body.rotation.z = -Math.max(-0.2, Math.min(0.2, vx * 0.03));
    });
    hud.goal(`Bis ${VOL.win} Punkte`);
    hud.time(clock);
    if (clock >= VOL.duration && phase === VP.play && mine >= 0) hud.say('Letzter Ball!', 400);
  });

  return {
    stop() {
      ctx.root.style.touchAction = prev;
      ctx.root.removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => {
      const s = ctx.rt.snaps().at(-1)?.s;
      return Object.fromEntries(ids.map((id) => [id, s?.p[id]?.[4] ?? 0]));
    },
  };
};
