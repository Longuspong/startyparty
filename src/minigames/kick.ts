import * as THREE from 'three';
import { buildChar } from '../three/pieces';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { sampleSnap } from './rt/interp';
import { KICK, kickInput } from './rt/kickSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const GOAL_Z = -7;
const GOAL_W = 5.2;
const GOAL_H = 2.1;
const SPOT_Z = -0.6;
const ZX = 1.75;

/** Elfmeter-König: Darstellung der Host-Simulation (siehe rt/kickSim.ts) */
export const kick: MgStart = (ctx) => {
  const st = new Stage3D(ctx.root, { bg: '#9fd8f5', fog: [30, 70], shadow: 10 });
  const sc = st.scene;
  // Rasen mit Streifen
  for (let i = 0; i < 10; i++) {
    const s = mesh(new THREE.BoxGeometry(24, 0.2, 2), i % 2 ? '#6dbb57' : '#79c864', false);
    s.position.set(0, -0.1, 4 - i * 2);
    s.receiveShadow = true;
    sc.add(s);
  }
  const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const line = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.005, z);
    sc.add(m);
  };
  line(16, 0.08, 0, GOAL_Z);
  line(9, 0.08, 0, GOAL_Z + 3.2);
  line(0.08, 3.2, -4.5, GOAL_Z + 1.6);
  line(0.08, 3.2, 4.5, GOAL_Z + 1.6);
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12), lineMat);
  spot.rotation.x = -Math.PI / 2;
  spot.position.set(0, 0.006, SPOT_Z);
  sc.add(spot);
  // Tor mit Netz
  const post = (x: number) => {
    const p = mesh(new THREE.CylinderGeometry(0.07, 0.07, GOAL_H, 8), '#ffffff');
    p.position.set(x, GOAL_H / 2, GOAL_Z);
    sc.add(p);
  };
  post(-GOAL_W / 2);
  post(GOAL_W / 2);
  const bar = mesh(new THREE.CylinderGeometry(0.07, 0.07, GOAL_W, 8), '#ffffff');
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, GOAL_H, GOAL_Z);
  sc.add(bar);
  const netMat = new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.45 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_W, GOAL_H, 14, 6), netMat);
  back.position.set(0, GOAL_H / 2, GOAL_Z - 1);
  sc.add(back);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_W, 1, 14, 3), netMat);
  top.rotation.x = Math.PI / 2;
  top.position.set(0, GOAL_H, GOAL_Z - 0.5);
  sc.add(top);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1, GOAL_H, 3, 6), netMat);
    side.rotation.y = Math.PI / 2;
    side.position.set((sx * GOAL_W) / 2, GOAL_H / 2, GOAL_Z - 0.5);
    sc.add(side);
  }
  // Zielmarken für die drei Ecken (leuchten beim Wählen)
  const marks = [-1, 0, 1].map((z) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 20), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0 }));
    m.position.set(z * ZX, 0.9, GOAL_Z + 0.05);
    sc.add(m);
    return m;
  });
  const fx = new Particles();
  sc.add(fx.group);

  const keeperId = ctx.teams[0][0];
  const shooters = ctx.teams.slice(1).flat();
  const amKeeper = ctx.me === keeperId;
  const playing = !!ctx.me && ctx.teams.flat().includes(ctx.me);
  const nameOf = (id: string) => (id === ctx.me ? 'Du' : (ctx.players[id]?.name ?? '?'));

  // Torwart mit Handschuhen
  const keeper = new THREE.Group();
  const kBody = buildChar(ctx.players[keeperId].char);
  kBody.scale.setScalar(0.95);
  kBody.rotation.y = 0;
  keeper.add(kBody);
  for (const sx of [-1, 1]) {
    const glove = mesh(new THREE.SphereGeometry(0.17, 8, 6), '#06d6a0');
    glove.position.set(sx * 0.55, 0.95, 0.15);
    keeper.add(glove);
  }
  const kTag = textSprite(amKeeper ? 'DU · Torwart' : `${nameOf(keeperId)} · Torwart`, { bg: amKeeper ? '#ffd166' : '#ffffff', size: 46, scale: 0.42 });
  kTag.position.y = 2.1;
  keeper.add(kTag);
  keeper.position.set(0, 0, GOAL_Z + 0.35);
  sc.add(keeper);

  // Schützen: wer dran ist, steht hinter dem Ball, die anderen warten an der Seite
  const sFigs = new Map<string, { g: THREE.Group; body: THREE.Group; kick: number }>();
  shooters.forEach((id) => {
    const g = new THREE.Group();
    const body = buildChar(ctx.players[id].char);
    body.scale.setScalar(0.7);
    body.rotation.y = Math.PI;
    g.add(body);
    sc.add(g);
    sFigs.set(id, { g, body, kick: 0 });
  });
  const ballM = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.2, 1),
    new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }),
  );
  ballM.castShadow = true;
  sc.add(ballM);
  const ballDots = mesh(new THREE.IcosahedronGeometry(0.205, 0), '#2b2340', false, { wireframe: true });
  ballM.add(ballDots);

  // Kamera hinter dem Elfmeterpunkt (fest, Pseudo-2D)
  st.fit(() => {
    // so nah, dass das Tor fast die ganze Breite füllt
    const dd = st.fitDistance(GOAL_W + 0.8, 2.5);
    st.camera.position.set(0, 2.9, GOAL_Z + dd);
    st.camera.lookAt(0, 0.7, GOAL_Z + 2.2);
  });

  // HUD und Knöpfe
  st.hud.innerHTML = `<div class="hudrow"><span class="hudpill" data-who></span><span class="hudpill" data-score></span></div>
    <div class="kickdots" data-dots></div>
    <div class="hudbig" data-big hidden></div>
    <div class="hudmsg" data-msg hidden></div>`;
  const whoEl = st.hud.querySelector<HTMLElement>('[data-who]')!;
  const scoreEl = st.hud.querySelector<HTMLElement>('[data-score]')!;
  const dotsEl = st.hud.querySelector<HTMLElement>('[data-dots]')!;
  const bigEl = st.hud.querySelector<HTMLElement>('[data-big]')!;
  const msgEl = st.hud.querySelector<HTMLElement>('[data-msg]')!;
  const ui = document.createElement('div');
  ui.className = 'kickui';
  ui.innerHTML = `<div class="kicktime"><i></i></div><div class="kickbtns"><button data-z="-1">◀<b>Links</b></button><button data-z="0">▲<b>Mitte</b></button><button data-z="1">▶<b>Rechts</b></button></div>`;
  ui.hidden = true;
  ctx.root.append(ui);
  const timeBar = ui.querySelector<HTMLElement>('.kicktime i')!;
  let myPick: number | null = null;
  let curShot = -1;
  const send = () => {
    if (myPick !== null && curShot >= 0) ctx.rt.input(kickInput(myPick, curShot));
  };
  const choose = (z: number) => {
    if (ui.hidden) return;
    myPick = z;
    for (const b of ui.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', Number(b.dataset.z) === z);
    sfx.tap();
    vibrate(15);
    send();
  };
  for (const b of ui.querySelectorAll<HTMLButtonElement>('button')) {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      choose(Number(b.dataset.z));
    });
  }
  const onKey = (e: KeyboardEvent) => {
    const z = e.key === 'ArrowLeft' || e.key === 'a' ? -1 : e.key === 'ArrowUp' || e.key === 'w' ? 0 : e.key === 'ArrowRight' || e.key === 'd' ? 1 : null;
    if (z === null) return;
    e.preventDefault();
    choose(z);
  };
  addEventListener('keydown', onKey);
  const iv = setInterval(send, 100);

  let shownRes = -1;
  let shownDots = '';
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    const raw = buf[buf.length - 1].s;
    const sm = sampleSnap(buf, ctx.rt.delay) ?? raw;
    const [n, ph, res, saves, goals, shots, need, over] = raw.w;
    const into = sm.w[8] ?? 0;
    const started = raw.t >= KICK.lead * 1000;
    const shooterId = shooters[n % shooters.length];
    const sZone = raw.p[shooterId]?.[1] ?? 0;
    const kZone = raw.p[keeperId]?.[1] ?? 0;
    // Wer muss jetzt wählen?
    const myTurn = playing && started && !over && ph === 0 && (amKeeper || ctx.me === shooterId);
    if (n !== curShot) {
      curShot = n;
      myPick = null;
      for (const b of ui.querySelectorAll<HTMLButtonElement>('button')) b.classList.remove('on');
      if (playing && (amKeeper || ctx.me === shooterId)) vibrate(30);
    }
    ui.hidden = !myTurn;
    timeBar.style.transform = `scaleX(${Math.max(0, 1 - into / KICK.choose)})`;
    for (let i = 0; i < 3; i++) {
      const m = marks[i].material as THREE.MeshBasicMaterial;
      m.opacity = myTurn && myPick === i - 1 ? 0.9 : myTurn ? 0.25 + Math.sin(t * 5) * 0.1 : 0;
    }
    // Schützen aufstellen
    let wait = 0;
    for (const [id, f] of sFigs) {
      const mine = id === shooterId && started && !over;
      const tx = mine ? -0.75 : 3.6 + wait * 0.9;
      const tz = mine ? SPOT_Z + 0.7 : SPOT_Z - 1 - wait * 0.6;
      if (!mine) wait++;
      f.g.position.x += (tx - f.g.position.x) * Math.min(1, dt * 6);
      f.g.position.z += (tz - f.g.position.z) * Math.min(1, dt * 6);
      // Anlauf und Schuss
      const kickT = mine && ph === 1 ? Math.min(1, (into - KICK.choose) / 0.25) : mine && ph === 0 ? 0 : 0;
      f.body.rotation.x = mine && ph === 1 ? -Math.sin(kickT * Math.PI) * 0.5 : 0;
      f.body.position.y = mine && ph === 0 && into > KICK.choose - 0.5 ? Math.abs(Math.sin(t * 12)) * 0.06 : 0;
    }
    // Ball und Torwart
    const fly = ph === 1 ? Math.min(1, (into - KICK.choose) / (KICK.fly * 0.6)) : ph === 2 ? 1 : 0;
    const bx0 = 0;
    const bz0 = SPOT_Z;
    let bx = bx0;
    let by = 0.2;
    let bz = bz0;
    if (fly > 0 && res >= 0) {
      const tx = res === 2 ? sZone * (GOAL_W / 2) : sZone * ZX;
      const tzz = res === 1 ? GOAL_Z + 0.5 : GOAL_Z - (res === 2 ? 0 : 0.6);
      bx = bx0 + (tx - bx0) * fly;
      bz = bz0 + (tzz - bz0) * fly;
      by = 0.2 + Math.sin(fly * Math.PI * 0.7) * 1.1;
      if (ph === 2) {
        const k = Math.min(1, (into - KICK.choose - KICK.fly) / 0.6);
        if (res === 1) {
          // abgewehrt: prallt nach vorne weg
          bz += k * 2.5;
          by = Math.max(0.2, by - k * 0.8);
        } else if (res === 2) {
          bx += -Math.sign(sZone) * k * 1.5;
          bz += k * 2;
          by = Math.max(0.2, by - k * 0.8);
        } else by = Math.max(0.2, by - k * 0.6);
      }
    }
    ballM.position.set(bx, by, bz);
    ballM.rotation.x -= dt * fly * 20;
    const dive = ph === 1 ? Math.min(1, (into - KICK.choose) / 0.45) : ph === 2 ? 1 : 0;
    const kx = kZone * (ZX - 0.25) * dive;
    keeper.position.x = kx + (ph === 0 ? Math.sin(t * 3) * 0.25 : 0);
    keeper.position.y = Math.sin(dive * Math.PI) * 0.5 * Math.abs(kZone);
    keeper.rotation.z = -kZone * dive * 1.1;
    kBody.position.y = ph === 0 ? Math.abs(Math.sin(t * 6)) * 0.08 : 0;
    // Ergebnis anzeigen
    if (ph === 2 && res >= 0 && shownRes !== n) {
      shownRes = n;
      bigEl.hidden = false;
      bigEl.textContent = res === 0 ? 'TOR!' : res === 1 ? 'GEHALTEN!' : 'PFOSTEN!';
      bigEl.style.color = res === 0 ? '#ef476f' : '#06d6a0';
      if (res === 0) {
        fx.burst(new THREE.Vector3(bx, 1, GOAL_Z - 0.5), ['#ffd166', '#ef476f', '#ffffff'], 30, 4, 6);
        sfx.win();
      } else {
        fx.burst(new THREE.Vector3(bx, 1, bz), ['#06d6a0', '#ffffff'], 16, 3, 6);
        sfx.good();
      }
      const good = (res === 0) !== amKeeper;
      if (playing && (amKeeper || ctx.me === shooterId)) vibrate(good ? [40, 30, 100] : 80);
    }
    if (ph !== 2) bigEl.hidden = true;
    // HUD
    whoEl.textContent = over ? 'Entschieden!' : !started ? 'Gleich geht’s los' : myTurn ? (amKeeper ? 'Wohin springst du?' : 'Wohin schießt du?') : `${nameOf(shooterId)} schießt`;
    scoreEl.textContent = `Gehalten ${saves}/${need}`;
    const key = `${goals},${saves},${shots}`;
    if (key !== shownDots) {
      shownDots = key;
      dotsEl.innerHTML = `${'<i class="g"></i>'.repeat(goals)}${'<i class="s"></i>'.repeat(saves)}${'<i></i>'.repeat(Math.max(0, shots - goals - saves))}`;
    }
    if (playing && started && !over && ph === 0 && !myTurn) {
      msgEl.hidden = false;
      msgEl.textContent = `${nameOf(shooterId)} ist dran – gleich bist du wieder dran.`;
    } else msgEl.hidden = true;
  });

  return {
    stop() {
      clearInterval(iv);
      removeEventListener('keydown', onKey);
      ui.remove();
      st.stop();
    },
    score: () => 0,
  };
};
