import * as THREE from 'three';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { figure } from './kit3d';
import { CHEST, chestInput } from './rt/chestSim';
import { rtChips } from './rtChips';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Zwei mal zwei Truhen, davor stehen die Spieler */
const POS: [number, number][] = [
  [-1.4, -2.9],
  [1.4, -2.9],
  [-1.4, 0.8],
  [1.4, 0.8],
];
const HOME_Z = 3.7;
/** Wann beim Aufdecken die Truhen aufgehen (s): erst laufen alle hin */
const OPEN_AT = 1.3;

/** Schatztruhen: Darstellung der Host-Simulation (siehe rt/chestSim.ts) */
export const chests: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const playing = !!ctx.me && ids.includes(ctx.me);
  const st = new Stage3D(ctx.root, { bg: '#8fd3f4', fov: 40, shadow: 7 });
  const sc = st.scene;
  const sand = mesh(new THREE.CylinderGeometry(9, 9.4, 0.5, 28), '#f3dca2');
  sand.position.y = -0.25;
  sc.add(sand);
  const fx = new Particles();
  sc.add(fx.group);

  const boxes = POS.map(([x, z]) => {
    const g = new THREE.Group();
    const body = mesh(new THREE.BoxGeometry(1.5, 0.7, 1), '#a8643a');
    body.position.y = 0.35;
    const inside = mesh(new THREE.BoxGeometry(1.3, 0.06, 0.8), '#ffd166', false, { emissive: '#a87a10' });
    inside.position.y = 0.69;
    // Deckel mit Drehpunkt an der Hinterkante
    const lid = new THREE.Group();
    lid.position.set(0, 0.7, -0.5);
    const top = mesh(new THREE.BoxGeometry(1.54, 0.34, 1.04), '#8a4d29');
    top.position.set(0, 0.17, 0.5);
    lid.add(top);
    for (const s of [-0.5, 0.5]) {
      const b = mesh(new THREE.BoxGeometry(0.14, 0.36, 1.08), '#ffd166', false);
      b.position.set(s, 0.17, 0.5);
      const b2 = mesh(new THREE.BoxGeometry(0.14, 0.72, 1.04), '#ffd166', false);
      b2.position.set(s, 0.35, 0);
      lid.add(b);
      g.add(b2);
    }
    const lock = mesh(new THREE.BoxGeometry(0.26, 0.3, 0.1), '#ffd166', false);
    lock.position.set(0, 0.02, 1.05);
    lid.add(lock);
    g.add(body, inside, lid);
    g.position.set(x, 0, z);
    sc.add(g);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.08, 1.24, 40), new THREE.MeshBasicMaterial({ color: '#2bd46f' }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.02, z);
    ring.visible = false;
    sc.add(ring);
    const vals = new Map(
      CHEST.values.map((v) => {
        const s = textSprite(String(v), { bg: '#ffffff', size: 72, scale: 0.75 });
        s.position.set(x, 1.2, z);
        s.visible = false;
        sc.add(s);
        return [v, s] as const;
      }),
    );
    return { g, lid, ring, vals, open: 0 };
  });

  const homeX = (i: number) => (i - (ids.length - 1) / 2) * 1.15;
  const figs = ids.map((id, i) => {
    const f = figure(ctx.players[id].char, 0.62);
    f.g.position.set(homeX(i), 0, HOME_Z);
    const tag = textSprite(id === ctx.me ? 'DU' : ctx.players[id].name, { bg: id === ctx.me ? '#ffd166' : '#ffffff', size: 44, scale: 0.3 });
    tag.position.set(0, 1.5, -0.45);
    // Haken: hat schon gewählt (was, bleibt geheim)
    const ok = textSprite('✓', { bg: '#2bd46f', size: 48, scale: 0.42 });
    ok.position.set(0, 1.6, -1.05);
    ok.visible = false;
    f.g.add(tag, ok);
    sc.add(f.g);
    return { ...f, id, ok };
  });

  st.fit(() => {
    const d = st.fitDistance(5.3, 10.6);
    st.camera.position.set(0, d * 0.88, d * 0.42);
    st.camera.lookAt(0, 0, -0.25);
  });

  st.hud.innerHTML = `<div style="width:100%"><div class="rtchips"></div><div class="hudrow"><span class="hudpill" data-round></span><span class="hudpill" data-time></span></div></div>`;
  const chips = rtChips(ctx, st.hud.querySelector<HTMLElement>('.rtchips')!);
  const roundEl = st.hud.querySelector<HTMLElement>('[data-round]')!;
  const timeEl = st.hud.querySelector<HTMLElement>('[data-time]')!;

  // ---------- Steuerung: Truhe antippen, bis zum Aufdecken darf man umentscheiden ----------
  let round = 0;
  let choosing = false;
  let mine = -1;
  const send = () => {
    if (playing && choosing && mine >= 0) ctx.rt.input(chestInput(mine, round));
  };
  const v = new THREE.Vector3();
  const onDown = (e: PointerEvent) => {
    if (!choosing || (e.target as Element).closest?.('button')) return;
    e.preventDefault();
    // Nächste Truhe auf dem Bildschirm: verzeiht ungenaues Tippen
    const r = st.canvas.getBoundingClientRect();
    let best = -1;
    let bd = r.width * 0.26;
    POS.forEach(([x, z], i) => {
      v.set(x, 0.7, z).project(st.camera);
      const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - v.y) / 2) * r.height - e.clientY);
      if (d < bd) [bd, best] = [d, i];
    });
    if (best < 0 || best === mine) return;
    mine = best;
    boxes[best].g.scale.setScalar(1.12);
    sfx.tap();
    vibrate(15);
    send();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (playing) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', onDown);
  }
  const iv = setInterval(send, 100);

  let seenRound = -1;
  let revealAt = -1;
  let opened = false;
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const snap = buf[buf.length - 1].s;
    const [phase, rd, left, rounds] = snap.w;
    if (rd !== seenRound) {
      seenRound = rd;
      round = rd;
      mine = -1;
      opened = false;
    }
    choosing = playing && phase === 0 && snap.t >= 0;
    if (phase === 0) revealAt = -1;
    else if (revealAt < 0) revealAt = t;
    const since = revealAt < 0 ? 0 : t - revealAt;
    const showResult = revealAt >= 0 && since > OPEN_AT;

    const at = (c: number) => ids.filter((id) => snap.p[id]?.[2] === c);
    if (showResult && !opened) {
      opened = true;
      POS.forEach(([x, z], c) => {
        const who = at(c);
        if (who.length === 1) fx.burst(v.set(x, 0.9, z), ['#ffd166', '#ffe9a8', '#ff9f1c'], 26, 4.5, 9);
        else if (who.length > 1) fx.burst(v.set(x, 0.7, z), ['#8d93a8', '#5b6275'], 16, 2.5, 5);
      });
      const e = snap.p[ctx.me];
      const crash = ids.some((id) => snap.p[id][2] >= 0 && snap.p[id][3] === 0);
      if (playing && e) {
        if (e[3] > 0) sfx.plus();
        else sfx.bad();
        vibrate(e[3] > 0 ? 30 : [60, 40, 60]);
      } else if (crash) sfx.bad();
      else sfx.plus();
    }

    boxes.forEach((b, c) => {
      const lucky = showResult && at(c).length === 1;
      b.open += ((lucky ? 1 : 0) - b.open) * Math.min(1, dt * 9);
      b.lid.rotation.x = -b.open * 1.7;
      b.ring.visible = phase === 0 && mine === c;
      const s = b.g.scale.x + (1 - b.g.scale.x) * Math.min(1, dt * 10);
      b.g.scale.setScalar(s);
      // Umkämpfte Truhe ruckelt, bleibt aber zu
      b.g.rotation.y = opened && since < OPEN_AT + 0.7 && at(c).length > 1 ? Math.sin(t * 45) * 0.06 : 0;
      b.vals.forEach((sp, val) => (sp.visible = val === snap.w[4 + c]));
    });

    figs.forEach((f, i) => {
      const e = snap.p[f.id];
      if (!e) return;
      const c = e[2];
      f.ok.visible = phase === 0 && e[1] === 1;
      let tx = homeX(i);
      let tz = HOME_Z;
      if (revealAt >= 0 && c >= 0 && since < CHEST.reveal - 0.6) {
        const who = at(c);
        tx = POS[c][0] + (who.indexOf(f.id) - (who.length - 1) / 2) * 0.62;
        tz = POS[c][1] + 1.05;
      }
      const dx = tx - f.g.position.x;
      const dz = tz - f.g.position.z;
      const d = Math.hypot(dx, dz);
      const k = d > 0 ? Math.min(1, (dt * 6.5) / d) : 1;
      f.g.position.x += dx * k;
      f.g.position.z += dz * k;
      const jump = showResult && e[3] > 0;
      f.body.position.y = d > 0.05 ? Math.abs(Math.sin(t * 14)) * 0.18 : jump ? Math.abs(Math.sin(t * 9)) * 0.35 : 0;
      f.body.rotation.y = d > 0.05 ? Math.atan2(dx, dz) : 0;
      // Leer ausgegangen: umgefallen
      const sad = showResult && c >= 0 && e[3] === 0 && since < CHEST.reveal - 0.7;
      f.body.rotation.z += ((sad ? 1.3 : 0) - f.body.rotation.z) * Math.min(1, dt * 10);
    });

    chips((id) => {
      const e = snap.p[id];
      if (!e) return '';
      // Erst mit dem Aufgehen der Truhen verraten, wer etwas bekommt
      return phase === 1 && !showResult ? String(e[0] - e[3]) : phase === 1 && e[3] ? `${e[0]} (+${e[3]})` : String(e[0]);
    });
    roundEl.textContent = rd >= CHEST.rounds ? 'Stechen' : `Runde ${rd + 1}/${rounds}`;
    timeEl.textContent = phase === 0 && snap.t >= 0 ? String(Math.ceil(left)) : '';
  });

  return {
    stop() {
      clearInterval(iv);
      ctx.root.removeEventListener('pointerdown', onDown);
      ctx.root.style.touchAction = prevTouch;
      st.stop();
    },
    score: () => 0,
  };
};
