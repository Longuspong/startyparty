import * as THREE from 'three';
import { bake, box, cyl, lit, m, SUN } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around, tree } from './backdrop';
import { botDiff, botTraceOf, traceAt } from './botTrace';
import { figure } from './kit3d';
import { colorOf, hudTop, nameTag, ring } from './pad';
import { courseOf, DISC, discBot, discFly, layoutAt, POINTS, type Flight, type Layout, type Toss } from './sims/disc';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Farbe der Drehrichtung: links herum, rechts herum */
const TURN = ['#3a9bff', '#ff9550'];
const BASKET = ['#2bb673', '#3a86ff', '#ef476f'];
const START_X = [0, -2.1, 2.1, -4];
/** Quer stehen alle über der eigenen Figur, darunter liegt das Kreisfeld */
const START_WIDE = [0, 1.9, 3.7, -1.9];

/** Kreiselwurf: Jeder wirft auf dieselben Körbe, der Flug steht beim Abwurf fest (siehe sims/disc.ts) */
export const disc: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const me = ctx.watch || !ids.includes(ctx.me) ? '' : ctx.me;
  const course = courseOf(ctx.seed);
  const st = new Stage3D(ctx.root, { shadow: 13, pad: me ? 1 : 0, top: 46 });
  const sc = st.scene;
  const Z = -0.6;
  around(st, 'wiese', DISC.W, me ? 12.4 : 9.8, { seed: 31, reach: 6, gap: 0.7, z: me ? 1.9 : Z, turned: true });
  // Gemähte Bahn mit Streifen
  const lawn = new THREE.Group();
  for (let i = 0; i < 10; i++) lawn.add(m(box(DISC.W * 2, 0.06, 1.9), i % 2 ? '#a5e07f' : '#97d771', 0, 0.02, Z - 8.55 + i * 1.9, lit('#97d771', 0.08)));
  sc.add(bake(lawn));
  const fx = new Particles();
  sc.add(fx.group);

  // Körbe: Pfosten, Schale und Ketten, dazu die Punkte
  const baskets = POINTS.map((p, k) => {
    const c = BASKET[k];
    const g = new THREE.Group();
    const chains = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      return m(cyl(0.03, 0.03, 0.8, 4), '#8d86a3', Math.cos(a) * 0.27, 1.2, Math.sin(a) * 0.27, { rz: Math.cos(a) * -0.55, rx: Math.sin(a) * 0.55 });
    });
    g.add(
      bake(new THREE.Group().add(m(cyl(0.09, 0.09, 1.7, 8), '#6b6478', 0, 0.85, 0), m(cyl(0.95, 0.72, 0.4, 20), c, 0, 0.62, 0, lit(c, 0.18)), m(cyl(0.8, 0.8, 0.04, 20), '#fff6e4', 0, 0.81, 0, lit('#fff6e4', 0.12)), m(new THREE.TorusGeometry(0.88, 0.09, 6, 24), c, 0, 0.86, 0, { rx: Math.PI / 2, ...lit(c, 0.25) }), m(new THREE.TorusGeometry(0.5, 0.07, 6, 20), c, 0, 1.58, 0, { rx: Math.PI / 2, ...lit(c, 0.25) }), ...chains)),
    );
    const label = textSprite(String(p), { size: 80, color: '#ffffff', bg: c, scale: 0.85 });
    label.position.set(0, 2.5, 0);
    const spot = ring(DISC.basket, c, 0.12, 0.7);
    spot.position.y = 0.08;
    g.add(label, spot);
    sc.add(g);
    return { g, label, shake: 0 };
  });
  const trees = [0, 1].map((i) => {
    const g = new THREE.Group();
    const t = tree(i ? '#3f9d56' : '#4aa95f');
    t.scale.setScalar(1.35);
    g.add(bake(new THREE.Group().add(t)));
    sc.add(g);
    return { g, shake: 0 };
  });

  // Wer wirft: Die eigene Figur steht in der Mitte
  const order = me ? [me, ...ids.filter((i) => i !== me)] : ids;
  const span = ids.length;
  const people = order.map((id, k) => {
    const f = figure(ctx.players[id].char, id === me ? 1.05 : 0.85);
    const x = me ? START_X[k] : (k - (span - 1) / 2) * 2.1;
    f.g.position.set(x, 0.05, DISC.z0 + (id === me ? 0.7 : 0.9));
    f.g.rotation.y = Math.PI;
    const tag = nameTag(ctx, id, 0.52);
    sc.add(f.g, tag);
    return { id, f, tag, x, color: colorOf(ctx, id), swing: 0, seen: -1 };
  });

  /** Scheibe zum Wiederverwenden */
  const discGeo = new THREE.CylinderGeometry(0.42, 0.36, 0.13, 18);
  const makeDisc = (color: string) => {
    const g = new THREE.Group();
    const top = m(new THREE.TorusGeometry(0.24, 0.045, 5, 18), '#ffffff', 0, 0.07, 0, { rx: Math.PI / 2, ...lit('#ffffff', 0.4) });
    const mark = m(box(0.3, 0.03, 0.08), '#ffffff', 0.12, 0.075, 0, lit('#ffffff', 0.4));
    g.add(m(discGeo, color, 0, 0, 0, lit(color, 0.25)), top, mark);
    g.visible = false;
    sc.add(g);
    return g;
  };
  interface Fly {
    id: string;
    t: number;
    fl: Flight;
    l: number;
    g: THREE.Group;
    from: number;
    big: boolean;
    down: boolean;
    k: number;
    lay: Layout;
  }
  const flies: Fly[] = [];
  const spare = new Map<string, THREE.Group[]>();
  const launch = (id: string, t: number, l: number, a: number) => {
    const p = people.find((q) => q.id === id)!;
    const lay = layoutAt(course, t);
    const fl = discFly(lay, l, a);
    const g = spare.get(id)?.pop() ?? makeDisc(p.color);
    g.scale.setScalar(id === me ? 1 : 0.75);
    flies.push({ id, t, fl, l, g, from: p.x, big: id === me, down: false, k: fl.hit, lay });
    p.swing = 1;
    return fl;
  };
  const inHand = me ? makeDisc(colorOf(ctx, me)) : null;

  // Vorschau: So weit und so krumm fliegt die Scheibe, wenn man geradeaus wischt
  const dots = Array.from({ length: 16 }, () => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
    d.visible = false;
    sc.add(d);
    return d;
  });

  const pops: { s: THREE.Sprite; t: number }[] = [];
  const pop = (at: THREE.Vector3, text: string, color: string, big: boolean) => {
    const s = textSprite(text, { size: 80, color, bg: '#1d1b26', scale: big ? 1.3 : 0.75 });
    s.position.copy(at);
    sc.add(s);
    pops.push({ s, t: 0 });
  };

  let turned = false;
  st.fit((aspect) => {
    turned = aspect > 1.05;
    const d = turned ? st.fitDistance(17.6, DISC.W * 2 - 0.4) : st.fitDistance(DISC.W * 2 - 1.2, 18.6);
    const c = new THREE.Vector3(0, 0, turned ? 0 : 0.9);
    // Quer liegt die Bahn von rechts nach links, das Kreisfeld ist rechts neben der Figur
    st.camera.up.set(turned ? 1 : 0, 0, turned ? 0 : -1);
    st.camera.position.copy(c).add(turned ? new THREE.Vector3(-d * 0.42, d * 0.9, 0) : new THREE.Vector3(0, d * 0.9, d * 0.42));
    st.camera.lookAt(c);
    const back = turned ? new THREE.Vector3(1.05, 1.5, 0) : new THREE.Vector3(0, 1.5, -1.05);
    people.forEach((p, k) => {
      if (me) p.x = (turned ? START_WIDE : START_X)[k];
      p.f.g.position.x = p.x;
    });
    for (const p of people) p.tag.position.copy(p.f.g.position).add(turned ? new THREE.Vector3(1.2, 1.4, 0) : new THREE.Vector3(0, 0.2, 1.05));
    for (const b of baskets) b.label.position.set(back.x * 0.6, 2.35, back.z * 0.6);
  });

  const hud = hudTop(st.hud, DISC.duration / 1000, me ? 'Kreise mit dem Finger, dann wisch zum Korb!' : '');

  // ---------- Eingabe: kreisen lädt auf, wischen wirft ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => performance.now() - t0;
  let wind: HTMLElement | null = null;
  let pid: number | null = null;
  /** Letzte Fingerpunkte (für die Wurfrichtung) */
  let pts: { x: number; y: number; t: number }[] = [];
  let anchor = { x: 0, y: 0 };
  let dir: number | null = null;
  /** Bisher gekreist (Bogenmaß, plus = rechts herum) */
  let sum = 0;
  /** Seit dem letzten Richtungswechsel gekreist */
  let run = 0;
  let last = -9999;
  let shownLevel = 0;
  const tosses: Toss[] = [];
  let landed = 0;
  /** Volle Runden mit Vorzeichen. Das letzte Stückchen schenken wir her */
  const level = () => Math.sign(sum) * Math.min(3, Math.floor(Math.abs(sum) / (Math.PI * 2) + 0.14));
  const total = () => tosses.reduce((s, q) => s + (q[3] >= 0 ? POINTS[q[3]] : 0), 0);
  const send = (force = false) => me && ctx.mirror.send({ sc: landed, q: tosses.slice(-3) }, force);

  const reset = () => {
    sum = run = 0;
    dir = null;
    pts = [];
    shownLevel = 0;
  };
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest?.('button') || pid !== null) return;
    e.preventDefault();
    if (gtime() < 0) return;
    pid = e.pointerId;
    reset();
    anchor = { x: e.clientX, y: e.clientY };
    pts.push({ ...anchor, t: e.timeStamp });
  };
  const track = (x: number, y: number, t: number) => {
    pts.push({ x, y, t });
    if (pts.length > 40) pts.shift();
    const dx = x - anchor.x;
    const dy = y - anchor.y;
    if (Math.hypot(dx, dy) < 9) return;
    const d = Math.atan2(dy, dx);
    if (dir !== null) {
      const turn = Math.atan2(Math.sin(d - dir), Math.cos(d - dir));
      // Spitze Kehrtwenden sind kein Kreisen
      if (Math.abs(turn) < 2) {
        if (run && Math.sign(turn) !== Math.sign(run) && Math.abs(turn) > 0.05) run = 0;
        run += turn;
        sum += turn;
        // Anders herum gekreist: neu aufladen
        if (Math.sign(run) !== Math.sign(sum) && Math.abs(run) > 2.2) sum = run;
      }
    }
    dir = d;
    anchor = { x, y };
    const l = Math.abs(level());
    if (l > shownLevel) {
      sfx.count();
      vibrate(14 + l * 8);
      people[0].swing = 0.5;
    }
    shownLevel = l;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    const all = e.getCoalescedEvents?.() ?? [];
    for (const q of all.length ? all : [e]) track(q.clientX, q.clientY, q.timeStamp);
  };
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** Wischrichtung auf dem Bildschirm als Winkel auf der Wiese, gesehen von der Abwurfstelle */
  const aimOf = (dx: number, dy: number) => {
    const box_ = ctx.root.getBoundingClientRect();
    const o = new THREE.Vector3(0, 0, DISC.z0).project(st.camera);
    const len = Math.hypot(dx, dy);
    const ndc = new THREE.Vector2(o.x + ((dx / len) * 60 * 2) / box_.width, o.y - ((dy / len) * 60 * 2) / box_.height);
    ray.setFromCamera(ndc, st.camera);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(ground, p)) return null;
    return Math.atan2(p.x, DISC.z0 - p.z);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    // Wurfrichtung: das letzte Stück Weg vor dem Loslassen (etwa 80 ms, bei wenigen Punkten etwas mehr)
    const b = pts.at(-1);
    let a = b;
    if (b && e.timeStamp - b.t < 140)
      for (let i = pts.length - 2; i >= 0; i--) {
        const q = pts[i];
        if (b.t - q.t > 170 || (b.t - q.t > 80 && Math.hypot(b.x - a!.x, b.y - a!.y) >= 24)) break;
        a = q;
      }
    const l = level();
    const dx = a && b ? b.x - a.x : 0;
    const dy = a && b ? b.y - a.y : 0;
    const T = gtime();
    const wound = Math.abs(sum) > 1;
    reset();
    if (T < 0 || T >= DISC.duration || (!wound && Math.hypot(dx, dy) < 12)) return;
    if (Math.hypot(dx, dy) < 18) return hud.say('Beim Loslassen zum Korb wischen!', 1500);
    const ang = aimOf(dx, dy);
    if (ang === null || Math.abs(ang) > 1.35) return hud.say('Nach vorn wischen, zum Korb!', 1500);
    if (T - last < DISC.again) return;
    last = T;
    const aa = Math.round(ang * 1000) / 1000;
    const fl = launch(me, T, l, aa);
    tosses.push([Math.round(T), l, aa, fl.hit]);
    sfx.step();
    vibrate(24);
    send(true);
    if (!l) hud.say('Ohne Kreisen fliegt sie nicht weit!', 1500);
  };
  const lost = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    reset();
  };
  const noGesture = (e: Event) => {
    if (!(e.target as Element).closest?.('button')) e.preventDefault();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (me) {
    wind = document.createElement('div');
    wind.className = 'windpad';
    wind.innerHTML = '<i></i><b>↻</b><span></span>';
    ctx.root.append(wind);
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', down);
    addEventListener('pointermove', move, { passive: false });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', lost);
    ctx.root.addEventListener('touchstart', noGesture, { passive: false });
  }

  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const trace = (id: string) => botTraceOf('disc', discBot, botDiff(ctx.players[id]), ctx.seed, id);
  const tossesOf = (id: string): Toss[] => (isBot(id) ? trace(id).extra! : ((ctx.mirror.get(id)?.d as { q?: Toss[] } | undefined)?.q ?? []));

  let lay: Layout | null = null;
  let rise = 1;
  const v = new THREE.Vector3();
  st.start((dt, time) => {
    fx.update(dt);
    const T = gtime();
    const ms = Math.max(0, Math.min(T, DISC.duration));
    // Neue Aufstellung: alles versinkt kurz und taucht woanders wieder auf
    const cur = layoutAt(course, ms);
    if (cur !== lay) {
      const first = !lay;
      lay = cur;
      rise = first ? 1 : 0;
      cur.baskets.forEach((b, k) => baskets[k].g.position.set(b.x, 0, b.z));
      trees.forEach((t, k) => {
        t.g.visible = !!cur.trees[k];
        if (cur.trees[k]) t.g.position.set(cur.trees[k].x, 0, cur.trees[k].z);
      });
      if (!first && T < DISC.duration) {
        sfx.item();
        if (me) hud.say('Neu aufgestellt!', 1000);
      }
    }
    rise = Math.min(1, rise + dt * 2.6);
    const pump = rise < 1 ? Math.sin(rise * Math.PI * 0.5) * (1 + Math.sin(rise * Math.PI) * 0.25) : 1;
    for (const b of baskets) {
      b.shake = Math.max(0, b.shake - dt * 1.6);
      b.g.scale.setScalar(Math.max(0.01, pump) * (1 + b.shake * 0.16 * Math.abs(Math.sin(time * 22))));
      b.g.rotation.z = Math.sin(time * 26) * 0.14 * b.shake;
    }
    for (const t of trees) {
      t.shake = Math.max(0, t.shake - dt * 2);
      t.g.scale.setScalar(Math.max(0.01, pump));
      t.g.rotation.z = Math.sin(time * 30) * 0.13 * t.shake;
    }

    // Würfe der anderen einreihen
    for (const p of people) {
      if (p.id === me) continue;
      for (const [t, l, a] of tossesOf(p.id)) {
        if (t <= p.seen || t > ms) continue;
        p.seen = t;
        // Wer erst jetzt dazukommt, sieht alte Würfe nicht noch einmal
        if (ms - t < 1500) launch(p.id, t, l, a);
      }
    }
    for (let i = flies.length - 1; i >= 0; i--) {
      const f = flies[i];
      const u = (T - f.t) / f.fl.ms;
      const path = f.fl.path;
      const k = Math.min(1, u) * (path.length - 1);
      const p0 = path[Math.floor(k)];
      const p1 = path[Math.min(path.length - 1, Math.floor(k) + 1)];
      const w = k - Math.floor(k);
      // Die anderen stehen daneben: Ihre Scheibe schwenkt nach dem Abwurf auf die wahre Bahn ein
      const off = f.from * Math.max(0, 1 - Math.min(1, u) * 2.2) ** 2;
      const miss = f.fl.hit < 0;
      const high = 1.05 + Math.sin(Math.min(1, u) * Math.PI) * 0.7;
      f.g.visible = true;
      f.g.position.set(p0.x + (p1.x - p0.x) * w + off, u < 1 ? high : miss ? Math.max(0.12, 1.05 - (u - 1) * f.fl.ms * 0.004) : 1, p0.z + (p1.z - p0.z) * w);
      f.g.rotation.set(0, u < 1.3 ? -Math.sign(f.l || 1) * T * 0.02 : f.g.rotation.y, -Math.sign(f.l) * Math.abs(f.l) * 0.12 * (u < 1 ? 1 : 0));
      if (u >= 1 && !f.down) {
        f.down = true;
        v.copy(f.g.position);
        const person = people.find((q) => q.id === f.id)!;
        if (!miss) {
          const pts_ = POINTS[f.k];
          if (f.lay === lay) baskets[f.k].shake = 1;
          fx.burst(v, [person.color, '#ffffff', '#ffd166'], f.big ? 20 : 8, 3.4, 8, f.big ? 1 : 0.7);
          pop(new THREE.Vector3(v.x, 2.9, v.z), `+${pts_}`, f.big ? SUN : person.color, f.big);
          if (f.big) {
            landed += pts_;
            (pts_ === 3 ? sfx.win : sfx.good)();
            vibrate(pts_ === 3 ? [25, 25, 60] : 30);
            if (pts_ === 3) hud.say('Volltreffer!', 1000);
            send(true);
          }
        } else if (f.fl.tree) {
          const n = f.lay.trees.findIndex((t) => Math.hypot(t.x - path.at(-1)!.x, t.z - path.at(-1)!.z) < 1);
          if (f.lay === lay && trees[n]) trees[n].shake = 1;
          fx.burst(v, ['#5bb75b', '#3f9d56'], f.big ? 12 : 5, 2.4, 6, 0.8);
          if (f.big) {
            sfx.thud();
            hud.say('Baum! Kreise für einen Bogen drum herum.', 1500);
          }
        } else if (f.big) sfx.tap();
      }
      const gone = miss ? 500 : 60;
      if (T - f.t > f.fl.ms + gone) {
        f.g.visible = false;
        if (!spare.has(f.id)) spare.set(f.id, []);
        spare.get(f.id)!.push(f.g);
        flies.splice(i, 1);
      }
    }
    for (let i = pops.length - 1; i >= 0; i--) {
      const q = pops[i];
      q.t += dt;
      q.s.position.y += dt * 1.1;
      (q.s.material as THREE.SpriteMaterial).opacity = Math.max(0, 1.6 - q.t * 1.6);
      if (q.t > 1) {
        sc.remove(q.s);
        (q.s.material as THREE.SpriteMaterial).map?.dispose();
        q.s.material.dispose();
        pops.splice(i, 1);
      }
    }
    for (const p of people) {
      p.swing = Math.max(0, p.swing - dt * 3.5);
      p.f.body.rotation.y = Math.sin(p.swing * Math.PI) * 0.9;
      p.f.body.position.y = Math.abs(Math.sin(time * 2.4 + p.x)) * 0.05;
    }

    // Eigene Scheibe in der Hand, Vorschau und Kreisfeld
    if (me && inHand && wind) {
      const l = level();
      const n = Math.abs(l);
      const ready = T - last >= DISC.again;
      const active = pid !== null;
      inHand.visible = ready && ms < DISC.duration;
      inHand.position.set(0, 1.05 + n * 0.12, DISC.z0);
      const side_ = sum < 0 ? 0 : 1;
      inHand.rotation.y -= dt * (active ? (Math.sign(sum) || 1) * (3 + Math.min(3, Math.abs(sum) / 6.28) * 9) : 0.8);
      const path = n && active ? discFly({ baskets: [], trees: [] }, l, 0).path : [];
      dots.forEach((d, i) => {
        const at = path[Math.round(((i + 1.5) / (dots.length + 0.5)) * (path.length - 1))];
        d.visible = !!at;
        if (!at) return;
        d.position.set(at.x, 0.35, at.z);
        const mat = d.material as THREE.MeshBasicMaterial;
        mat.color.set(TURN[side_]);
        mat.opacity = 0.9 - (i / dots.length) * 0.55;
      });
      const part = Math.min(3, Math.abs(sum) / (Math.PI * 2) + (n ? 0.14 : 0));
      wind.style.setProperty('--p', String(n >= 3 ? 1 : Math.max(0, part - Math.floor(part))));
      wind.style.setProperty('--c', TURN[side_]);
      wind.classList.toggle('on', active);
      wind.classList.toggle('left', active && sum < -0.6);
      wind.dataset.n = String(n);
      const cap = wind.lastElementChild!;
      const text = !active || !n ? 'Kreisen' : `${n} ${n === 1 ? 'Runde' : 'Runden'}\nwisch!`;
      if (cap.textContent !== text) cap.textContent = text;
      hud.goal(`${landed} ${landed === 1 ? 'Punkt' : 'Punkte'}`);
      send();
    }
    hud.time(ms);
  });

  return {
    stop() {
      wind?.remove();
      ctx.root.style.touchAction = prevTouch;
      ctx.root.removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', lost);
      ctx.root.removeEventListener('touchstart', noGesture);
      st.stop();
    },
    score: total,
    live: () => {
      const T = Math.max(0, gtime());
      return Object.fromEntries(ids.map((id) => [id, id === me ? landed : isBot(id) ? traceAt(trace(id), T) : ((ctx.mirror.get(id)?.d as { sc?: number } | undefined)?.sc ?? 0)]));
    },
  };
};
