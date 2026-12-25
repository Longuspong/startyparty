import * as THREE from 'three';
import { bake, box, cyl, lit, m, SUN } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { around, meadow, tree } from './backdrop';
import { botDiff, botTraceOf, traceAt } from './botTrace';
import { figure } from './kit3d';
import { colorOf, hudTop, nameTag, ring } from './pad';
import { courseOf, DISC, discBot, discFly, discScore, discThrow, roundThrow, strokeOf, throwOf, tossOf, type Flight, type LaneKind, type Pt, type Stroke, type Throw, type Toss } from './sims/disc';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Weicher Bogen, straffer Schuss */
const LOOK = ['#3a9bff', '#ef476f'];
/** So weit gibt die Scheibe dem Finger nach. Sie bleibt nah am Start, damit der Flug dort beginnt, wo man sie sieht */
const LEASH = 0.7;
/** Höhe der Scheibe beim Abwurf, dort liegt auch die Vorschau */
const HIGH = 1.05;
/** In der Hand ist sie größer als im Flug, damit man sie wabbeln sieht */
const HELD = 1.75;
/** Hier hängt sie, solange keiner zieht: vor der Figur */
const REST = DISC.z0 - 0.6;
const GOLD = '#ff9f1c';
const START_X = [0, -2.1, 2.1, -4];
/** Quer stehen alle über der eigenen Figur, darunter liegt das Kreisfeld */
const START_WIDE = [0, 1.9, 3.7, -1.9];
/** So weit liegen die Bahnen hintereinander: sechs Paar Rasenstreifen */
const FAR = 22.8;
/** Was es auf der Bahn zu tun gibt */
const HINT: Record<LaneKind, string> = {
  frei: 'Wirf die Scheibe in den Korb!',
  baum: 'Bäume im Weg: im Bogen außen herum!',
  schneise: 'Drehen, dann schnell gerade hindurch!',
  aussen: 'Nur eine Seite ist frei!',
  versteckt: 'Gut versteckt: im weiten Bogen dahinter!',
  nadel: 'Nadelöhr: straff mitten hindurch!',
};

/** Kreiselwurf: fünf Bahnen hintereinander, jeder wirft auf seiner, bis der Korb getroffen ist (siehe sims/disc.ts) */
export const disc: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const me = ctx.watch || !ids.includes(ctx.me) ? '' : ctx.me;
  /** Wessen Bahn hier zu sehen ist */
  const eye = me || ctx.watch || ids[0];
  const course = courseOf(ctx.seed);
  const st = new Stage3D(ctx.root, { shadow: 13, pad: me ? 1 : 0, top: 46 });
  const sc = st.scene;
  const Z = -0.6;
  around(st, 'wiese', DISC.W, me ? 12.4 : 9.8, { seed: 31, reach: 6, gap: 0.7, z: me ? 1.9 : Z, turned: true });
  // Gemähte Bahn mit Streifen: Sie läuft beim Wechsel zur nächsten Bahn mit
  const lawn = new THREE.Group();
  for (let i = -2; i < 10; i++) lawn.add(m(box(DISC.W * 2, 0.06, 1.9), i % 2 ? '#a5e07f' : '#97d771', 0, 0.02, Z - 8.55 + i * 1.9, lit('#97d771', 0.08)));
  const grass = bake(lawn);
  sc.add(grass);
  const fx = new Particles();
  sc.add(fx.group);

  // Fünf Bahnen: Abwurfmatte, Bäume und ein Korb mit Pfosten, Schale und Ketten
  const lanes = course.map((L, k) => {
    const all = new THREE.Group();
    const g = new THREE.Group();
    const chains = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      return m(cyl(0.03, 0.03, 0.8, 4), '#8d86a3', Math.cos(a) * 0.27, 1.2, Math.sin(a) * 0.27, { rz: Math.cos(a) * -0.55, rx: Math.sin(a) * 0.55 });
    });
    g.add(
      bake(new THREE.Group().add(m(cyl(0.09, 0.09, 1.7, 8), '#6b6478', 0, 0.85, 0), m(cyl(0.95, 0.72, 0.4, 20), GOLD, 0, 0.62, 0, lit(GOLD, 0.18)), m(cyl(0.8, 0.8, 0.04, 20), '#fff6e4', 0, 0.81, 0, lit('#fff6e4', 0.12)), m(new THREE.TorusGeometry(0.88, 0.09, 6, 24), GOLD, 0, 0.86, 0, { rx: Math.PI / 2, ...lit(GOLD, 0.25) }), m(new THREE.TorusGeometry(0.5, 0.07, 6, 20), GOLD, 0, 1.58, 0, { rx: Math.PI / 2, ...lit(GOLD, 0.25) }), ...chains)),
    );
    const label = textSprite(String(k + 1), { size: 80, color: '#ffffff', bg: '#ef476f', scale: 0.85 });
    const spot = ring(DISC.basket + 0.12, '#ffffff', 0.12, 0.8);
    spot.position.y = 0.08;
    g.add(label, spot);
    g.position.set(L.basket.x, 0, L.basket.z);
    const woods = L.trees.map((t, i) => {
      const w = new THREE.Group();
      const q = tree(i % 2 ? '#3f9d56' : '#4aa95f');
      q.scale.setScalar(1.35);
      w.add(bake(new THREE.Group().add(q)));
      w.position.set(t.x, 0, t.z);
      return { g: w, shake: 0 };
    });
    const mat = m(cyl(0.95, 1, 0.08, 24), '#f7f1e6', 0, 0.06, DISC.z0 + 0.5, lit('#f7f1e6', 0.1));
    // Blumen am Rand: Sie ziehen beim Wechsel mit vorbei
    const blooms = bake(new THREE.Group().add(...[-1, 1].map((x) => meadow(9, [x * 5.4 - 0.35, x * 5.4 + 0.35, DISC.z0 - 17, DISC.z0 + 1], ctx.seed + k * 7 + x, 1.25))));
    all.add(g, mat, blooms, ...woods.map((w) => w.g));
    all.position.z = -k * FAR;
    sc.add(all);
    return { L, all, g, label, woods, shake: 0 };
  });
  /** Welche Bahn gerade im Bild ist (gleitet beim Wechsel) */
  let view = 0;
  const ahead = (lane: number) => (view - lane) * FAR;

  // Wer wirft: Die eigene Figur steht in der Mitte
  const order = [eye, ...ids.filter((i) => i !== eye)];
  const people = order.map((id, k) => {
    const f = figure(ctx.players[id].char, id === eye ? 1.05 : 0.85);
    const x = START_X[k];
    f.g.position.set(x, 0.05, DISC.z0 + (id === eye ? 0.7 : 0.9));
    f.g.rotation.y = Math.PI;
    const tag = nameTag(ctx, id, 0.52);
    sc.add(f.g, tag);
    return { id, f, tag, x, color: colorOf(ctx, id), swing: 0, seen: -1, lane: 0, cheer: -1 };
  });

  /** Scheibe zum Wiederverwenden */
  const discGeo = new THREE.CylinderGeometry(0.42, 0.36, 0.13, 18);
  const makeDisc = (color: string) => {
    const g = new THREE.Group();
    const top = m(new THREE.TorusGeometry(0.24, 0.045, 5, 18), '#ffffff', 0, 0.07, 0, { rx: Math.PI / 2, ...lit('#ffffff', 0.4) });
    const mark = m(box(0.3, 0.03, 0.08), '#ffffff', 0.12, 0.075, 0, lit('#ffffff', 0.4));
    g.add(m(discGeo, color, 0, 0, 0, lit(color, 0.25)), top, mark);
    // Erst drehen, dann kippen: So eiert sie um eine feste Achse
    g.rotation.order = 'XZY';
    g.visible = false;
    sc.add(g);
    return g;
  };
  interface Fly {
    id: string;
    t: number;
    fl: Flight;
    w: Throw;
    g: THREE.Group;
    /** Wo sie beim Abwurf war: Versatz zur Bahn, und welches Stück der Bahn schon geschafft ist */
    from: THREE.Vector3;
    u0: number;
    big: boolean;
    down: boolean;
    lane: number;
  }
  const flies: Fly[] = [];
  const spare = new Map<string, THREE.Group[]>();
  const launch = (id: string, t: number, lane: number, w: Throw, at?: THREE.Vector3) => {
    const p = people.find((q) => q.id === id)!;
    const fl = discFly(course[lane], w);
    const from = at ?? new THREE.Vector3(p.x, HIGH, DISC.z0);
    // Die Scheibe hing schon ein Stück weiter vorn: von dort auf die Bahn einschwenken
    let u0 = 0;
    if (at) {
      let near = Infinity;
      fl.path.forEach((q, i) => {
        const d = Math.hypot(q.x - at.x, q.z - at.z);
        if (d < near && i < fl.path.length * 0.6) [near, u0] = [d, i / (fl.path.length - 1 || 1)];
      });
    }
    const s0 = fl.path[Math.round(u0 * (fl.path.length - 1))];
    const g = spare.get(id)?.pop() ?? makeDisc(p.color);
    g.scale.setScalar(id === eye ? 1 : 0.75);
    flies.push({ id, t, fl, w, g, from: from.clone().sub(new THREE.Vector3(s0.x, HIGH, s0.z)), u0, big: id === eye, down: false, lane });
    p.swing = 1;
    return fl;
  };
  const inHand = me ? makeDisc(colorOf(ctx, me)) : null;
  /** Wo die eigene Scheibe hängt, wohin sie will, wie schnell sie schwingt */
  const hold = { p: new THREE.Vector3(0, HIGH, REST), to: new THREE.Vector3(), v: new THREE.Vector3() };

  // Drall: Beim Drehen leuchten drei Bögen um die Scheibe nacheinander auf. Alle drei: geladen
  const spinRing = new THREE.Group();
  const arcs = [0, 1, 2].map((i) => {
    const k = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.11, 6, 16, Math.PI * 0.56), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
    k.rotation.set(-Math.PI / 2, 0, (i * Math.PI * 2) / 3);
    spinRing.add(k);
    return k;
  });
  spinRing.visible = false;
  sc.add(spinRing);

  // Spur des letzten eigenen Wurfs: So sieht man, was die Bewegung bewirkt hat
  const trail: { p: { x: number; z: number }[]; from: number; ms: number; u0: number; c: string; hit: boolean } = { p: [], from: -1e9, ms: 1, u0: 0, c: LOOK[0], hit: false };
  const dots = Array.from({ length: 26 }, () => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
    d.visible = false;
    sc.add(d);
    return d;
  });

  // Vorschau: Sie deutet nur an, wie der Flug losgeht
  const plan = Array.from({ length: 6 }, () => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false }));
    d.visible = false;
    d.renderOrder = 6;
    sc.add(d);
    return d;
  });
  let planned = 0;

  const pops: { s: THREE.Sprite; t: number }[] = [];
  const pop = (at: THREE.Vector3, text: string, color: string, big: boolean) => {
    const s = textSprite(text, { size: 80, color, bg: '#1d1b26', scale: big ? 1.3 : 0.75 });
    s.position.copy(at);
    sc.add(s);
    pops.push({ s, t: 0 });
  };

  let turned = false;
  const tagAt = new THREE.Vector3();
  st.fit((aspect) => {
    turned = aspect > 1.05;
    const d = turned ? st.fitDistance(17.6, DISC.W * 2 - 0.4) : st.fitDistance(DISC.W * 2 - 1.2, 18.6);
    // Hochkant etwas tiefer: Oben liegen die Hinweise, sie sollen den fernen Korb nicht verdecken
    const c = new THREE.Vector3(0, 0, turned ? 0 : -0.5);
    // Quer liegt die Bahn von rechts nach links
    st.camera.up.set(turned ? 1 : 0, 0, turned ? 0 : -1);
    st.camera.position.copy(c).add(turned ? new THREE.Vector3(-d * 0.42, d * 0.9, 0) : new THREE.Vector3(0, d * 0.9, d * 0.42));
    st.camera.lookAt(c);
    const back = turned ? new THREE.Vector3(1.05, 1.5, 0) : new THREE.Vector3(0, 1.5, -1.05);
    people.forEach((p, k) => {
      p.x = (turned ? START_WIDE : START_X)[k];
      p.f.g.position.x = p.x;
    });
    tagAt.set(turned ? 1.2 : 0, turned ? 1.4 : 0.2, turned ? 0 : 1.05);
    for (const b of lanes) b.label.position.set(back.x * 0.6, 2.35, back.z * 0.6);
  });

  const hud = hudTop(st.hud, DISC.duration / 1000, me ? 'Sie fliegt deine Linie, doppelt so weit!' : '');

  // ---------- Eingabe: Die Scheibe hängt am Finger, loslassen wirft ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => performance.now() - t0;
  let help: HTMLElement | null = null;
  let pid: number | null = null;
  /** Letzte Fingerpunkte auf dem Bildschirm */
  let pts: { x: number; y: number; t: number }[] = [];
  let anchor = { x: 0, y: 0 };
  let dir: number | null = null;
  /** Bisher gedreht (Bogenmaß, plus = rechts herum) und seit dem letzten Richtungswechsel */
  let sum = 0;
  let run = 0;
  let still = 0;
  /** Ab wann die nächste Scheibe da ist */
  let free = 0;
  /** So viel wurde in diesem Zug höchstens gedreht */
  let most = 0;
  let lit3 = 0;
  const tosses: Toss[] = [];
  /** Eigene Körbe, und die Wertung, sobald feststeht, dass Schluss ist */
  let landed = 0;
  let done = false;
  let final = 0;
  let myFin = 0;
  const spin = () => Math.abs(sum) / (Math.PI * 2);
  const score = () => (done ? final : landed);
  const send = (force = false) => me && ctx.mirror.send({ sc: score(), q: tosses.slice(-3) }, force);
  const end = (value: number) => {
    if (done) return;
    done = true;
    final = value;
    send(true);
    ctx.finish(value);
  };

  const reset = () => {
    sum = run = 0;
    dir = null;
    pts = [];
    most = lit3 = 0;
  };
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest?.('button') || pid !== null) return;
    e.preventDefault();
    if (gtime() < 0 || done) return;
    pid = e.pointerId;
    reset();
    // Der Hinweis vom Anfang soll beim Zielen keinen Korb verdecken
    if (!tosses.length) st.hud.querySelector<HTMLElement>('.hudmsg')!.hidden = true;
    anchor = { x: e.clientX, y: e.clientY };
    pts.push({ ...anchor, t: e.timeStamp });
  };
  const track = (x: number, y: number, t: number) => {
    const old = pts.at(-1);
    if (old && Math.hypot(x - old.x, y - old.y) < 2) return;
    pts.push({ x, y, t });
    if (pts.length > 900) pts.shift();
    const dx = x - anchor.x;
    const dy = y - anchor.y;
    if (Math.hypot(dx, dy) < 9) return;
    still = performance.now();
    const d = Math.atan2(dy, dx);
    if (dir !== null) {
      const turn = Math.atan2(Math.sin(d - dir), Math.cos(d - dir));
      // Spitze Kehrtwenden sind kein Drehen
      if (Math.abs(turn) < 2) {
        if (run && Math.sign(turn) !== Math.sign(run) && Math.abs(turn) > 0.05) run = 0;
        run += turn;
        sum += turn;
        // Anders herum gedreht: neu anfangen
        if (Math.sign(run) !== Math.sign(sum) && Math.abs(run) > 2.2) sum = run;
      }
    }
    dir = d;
    anchor = { x, y };
    most = Math.max(most, spin());
    const n = Math.min(3, Math.floor((spin() / DISC.loaded) * 3));
    if (n > lit3 && spin() > 0.3) {
      if (n === 3) sfx.plus();
      else sfx.count();
      vibrate(n === 3 ? 35 : 12);
      if (n === 3) people[0].swing = 0.5;
    }
    lit3 = n;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    const all = e.getCoalescedEvents?.() ?? [];
    for (const q of all.length ? all : [e]) track(q.clientX, q.clientY, q.timeStamp);
  };
  const ray = new THREE.Raycaster();
  const chest = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HIGH);
  const px = (x: number, z: number) => {
    const p = new THREE.Vector3(x, HIGH, z).project(st.camera);
    const r = ctx.root.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  };
  /** Punkt des Bildschirms auf einer Ebene über der Wiese */
  const under = (x: number, y: number, plane: THREE.Plane) => {
    const r = ctx.root.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), st.camera);
    return ray.ray.intersectPlane(plane, new THREE.Vector3());
  };
  /** Die Wiese auf dem Bildschirm: Abwurfstelle, Richtung zum Ziel und ihre Länge in Pixeln */
  const field = () => {
    const [o, f] = [px(0, DISC.z0), px(0, DISC.z0 - 16)];
    const len = Math.hypot(f.x - o.x, f.y - o.y);
    return { o, len, fx: (f.x - o.x) / len, fy: (f.y - o.y) / len };
  };
  /** Was gerade geworfen würde: Der Zug wird auf dem Bildschirm verdoppelt, dort landet sie */
  const aim = (now: number): { k: Stroke; w: Throw } | null => {
    const end = pts.at(-1);
    if (!end) return null;
    const f = field();
    const list: Pt[] = [...pts, { ...end, t: Math.max(now, end.t) }].map((q) => ({ u: (q.x * -f.fy + q.y * f.fx) / f.len, v: (q.x * f.fx + q.y * f.fy) / f.len, t: q.t }));
    const k = strokeOf(list, spin() >= DISC.loaded, most > 0.6);
    if (!k) return null;
    const z = DISC.zoom * f.len;
    const at = under(f.o.x + (k.dv * f.fx - k.du * f.fy) * z, f.o.y + (k.dv * f.fy + k.du * f.fx) * z, chest);
    const a = at && Math.atan2(at.x, DISC.z0 - at.z);
    if (!at || a === null || Math.abs(a) > 1.25) return null;
    return { k, w: roundThrow(discThrow(k, a, Math.hypot(at.x, DISC.z0 - at.z))) };
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    const T = gtime();
    const shot = aim(e.timeStamp);
    const loaded = spin() >= DISC.loaded;
    reset();
    if (T < 0 || T >= DISC.duration || done || T < free) return;
    if (!shot) return hud.say('Zieh sie nach oben, zum Korb!', 1500);
    const { w } = shot;
    const L = course[landed];
    const fl = launch(me, T, landed, w, hold.p);
    tosses.push(tossOf(T, landed, w));
    free = T + fl.ms + (fl.hit ? DISC.next : DISC.again);
    sfx.step();
    vibrate(24);
    send(true);
    // Zeigen, was es geworden ist
    const tight = w.s > 0.5;
    const wide = Math.abs(w.b) > 0.55;
    if (tight || wide) pop(turned ? new THREE.Vector3(2.4, 2.6, DISC.z0 - 3) : new THREE.Vector3(0, 2.6, DISC.z0), tight ? 'Straffer Schuss!' : 'Weiter Bogen!', tight ? '#ff8fab' : '#8fd3ff', false);
    help?.classList.toggle('a', !tight && wide);
    help?.classList.toggle('b', tight);
    Object.assign(trail, { p: fl.path, from: T, ms: fl.ms, u0: flies.at(-1)!.u0, c: LOOK[tight ? 1 : 0], hit: fl.hit });
    if (loaded && !tight && !wide && ++slow < 4) hud.say('Für den straffen Schuss nach dem Drehen schneller ziehen!', 1900);
    else if (!fl.hit && !fl.tree && w.r < Math.hypot(L.basket.x, DISC.z0 - L.basket.z) - 0.6) hud.say('Zu kurz! Zieh etwas weiter nach oben.', 1500);
  };
  let slow = 0;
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
    help = document.createElement('div');
    help.className = 'tosshelp';
    help.innerHTML = `<div><svg viewBox="0 0 44 44"><path d="M14 40C2 26 8 10 27 7" fill="none" stroke="#1d1b26" stroke-width="9" stroke-linecap="round"/><path d="M14 40C2 26 8 10 27 7" fill="none" stroke="${LOOK[0]}" stroke-width="4.500" stroke-linecap="round"/><path d="M24 1l11 5-9 8z" fill="${LOOK[0]}" stroke="#1d1b26" stroke-width="2.500" stroke-linejoin="round"/></svg><span>Im Bogen ziehen<b>weiter Bogen</b></span></div><div><svg viewBox="0 0 44 44"><path d="M22 41a9 9 0 1 1 9-9q0 3-1 5" fill="none" stroke="#1d1b26" stroke-width="7.500" stroke-linecap="round"/><path d="M22 41a9 9 0 1 1 9-9q0 3-1 5" fill="none" stroke="#ffd166" stroke-width="3.500" stroke-linecap="round"/><path d="M22 26V10" stroke="#1d1b26" stroke-width="9" stroke-linecap="round"/><path d="M22 26V10" stroke="${LOOK[1]}" stroke-width="4.500" stroke-linecap="round"/><path d="M15 11l7-9 7 9z" fill="${LOOK[1]}" stroke="#1d1b26" stroke-width="2.500" stroke-linejoin="round"/></svg><span>Drehen, dann schnell hoch<b>straffer Schuss</b></span></div>`;
    ctx.root.append(help);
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

  /** So viele Körbe hat jemand schon */
  const basketsOf = (id: string, ms: number) => {
    if (id === me) return landed;
    if (isBot(id)) return trace(id).steps.filter(([t]) => t <= ms).length;
    const sc = (ctx.mirror.get(id)?.d as { sc?: number } | undefined)?.sc ?? 0;
    return sc >= 1000 ? DISC.lanes : Math.floor(sc);
  };
  /** Wer zuerst alle Körbe hat, und wann das war (performance.now) */
  const first = () => {
    let best: { id: string; at: number } | null = null;
    const seen = ctx.doneAt?.() ?? {};
    for (const id of ids) {
      const f = isBot(id) ? trace(id).fin : DISC.duration;
      const at = id === me && myFin ? myFin : isBot(id) ? (f < DISC.duration ? t0 + f : undefined) : seen[id];
      if (at !== undefined && at <= performance.now() && (!best || at < best.at)) best = { id, at };
    }
    return best;
  };

  let whirl = 0;
  let grow = 1;
  let shown = 0;
  let told = -1;
  const v = new THREE.Vector3();
  st.start((dt, time) => {
    fx.update(dt);
    const T = gtime();
    const ms = Math.max(0, Math.min(T, DISC.duration));
    // Ist jemand fertig, dürfen die anderen noch kurz weiterwerfen
    const f1 = ms > 0 ? first() : null;
    if (f1 && !done) {
      const left = Math.max(0, Math.ceil((f1.at + DISC.race - performance.now()) / 1000));
      if (left !== told) hud.say(`${ctx.players[f1.id]?.name ?? '?'} ist fertig! Noch ${left} s`, 1200);
      told = left;
      if (!left && me) end(landed);
    }
    if (me && !done && T >= DISC.duration) end(landed);
    // Jeder läuft nach einem Treffer zur nächsten Bahn, die Ansicht läuft mit
    for (const p of people) {
      const to = basketsOf(p.id, ms);
      if (p.lane >= to) continue;
      // Erst kurz jubeln, dann los
      const from = Math.floor(p.lane + 1e-6);
      if (p.lane === from && p.cheer < 0) p.cheer = 0.45;
      p.cheer = Math.max(0, p.cheer - dt);
      if (p.cheer) continue;
      p.lane = Math.min(from + 1, p.lane + dt * 2.2);
      if (p.lane === from + 1) p.cheer = -1;
    }
    view = Math.min(DISC.lanes - 1, people[0].lane);
    // Sanft anfahren und abbremsen
    const part = view - Math.floor(view);
    view = Math.floor(view) + part * part * (3 - 2 * part);
    grass.position.z = (view * FAR) % 3.8;
    lanes.forEach((l, k) => {
      l.all.position.z = ahead(k);
      l.all.visible = Math.abs(view - k) < 1;
      l.shake = Math.max(0, l.shake - dt * 1.6);
      l.g.scale.setScalar(1 + l.shake * 0.16 * Math.abs(Math.sin(time * 22)));
      l.g.rotation.z = Math.sin(time * 26) * 0.14 * l.shake;
      for (const t of l.woods) {
        t.shake = Math.max(0, t.shake - dt * 2);
        t.g.rotation.z = Math.sin(time * 30) * 0.13 * t.shake;
      }
    });
    const lane = Math.min(DISC.lanes - 1, Math.floor(view + 0.001));
    if (me && lane === landed && lane !== shown && !part && !done) {
      shown = lane;
      hud.say(HINT[course[lane].kind], 2000);
    }

    // Würfe der anderen einreihen
    for (const p of people) {
      if (p.id === me) continue;
      for (const q of tossesOf(p.id)) {
        const t = q[0];
        if (t <= p.seen || t > ms) continue;
        p.seen = t;
        // Wer erst jetzt dazukommt, sieht alte Würfe nicht noch einmal
        if (ms - t < 1500 && course[q[1]]) launch(p.id, t, q[1], throwOf(q));
      }
    }
    for (let i = flies.length - 1; i >= 0; i--) {
      const f = flies[i];
      const u = (T - f.t) / f.fl.ms;
      const path = f.fl.path;
      const k = (f.u0 + (1 - f.u0) * Math.min(1, u)) * (path.length - 1);
      const p0 = path[Math.floor(k)];
      const p1 = path[Math.min(path.length - 1, Math.floor(k) + 1)];
      const w = k - Math.floor(k);
      // Die anderen stehen daneben, die eigene hing am Finger: Sie schwenkt nach dem Abwurf auf die wahre Bahn ein
      const off = Math.max(0, 1 - Math.min(1, u) * 2.2) ** 2;
      const miss = !f.fl.hit;
      const dz = ahead(f.lane);
      // Ein weicher Bogen steigt, ein straffer Schuss bleibt flach
      const high = HIGH + Math.sin(Math.min(1, u) * Math.PI) * (f.w.s ? 0.15 : 0.9);
      const air = u < 1 ? 1 : 0;
      f.g.visible = Math.abs(view - f.lane) < 0.6;
      f.g.scale.setScalar(f.big ? 1.1 + (HELD - 1.1) * off : 0.75);
      f.g.position.set(p0.x + (p1.x - p0.x) * w + f.from.x * off, (u < 1 ? high : miss ? Math.max(0.12, HIGH - (u - 1) * f.fl.ms * 0.004) : 1) + f.from.y * off, p0.z + (p1.z - p0.z) * w + f.from.z * off + dz);
      const shake = air * (1 - f.w.s) * 0.12;
      f.g.rotation.set(Math.sin(T * 0.027) * shake, u < 1.3 ? -Math.sign(f.w.b || 1) * T * (0.012 + f.w.s * 0.016) : f.g.rotation.y, Math.cos(T * 0.027) * shake - air * f.w.b * 0.22);
      if (u >= 1 && !f.down) {
        f.down = true;
        v.copy(f.g.position);
        const person = people.find((q) => q.id === f.id)!;
        const near = f.g.visible;
        if (!miss) {
          if (near) {
            lanes[f.lane].shake = 1;
            fx.burst(v, [person.color, '#ffffff', '#ffd166'], f.big ? 22 : 8, 3.4, 8, f.big ? 1 : 0.7);
            pop(new THREE.Vector3(v.x, 2.9, v.z), 'Drin!', f.big ? SUN : person.color, f.big);
          }
          if (f.id === me) {
            landed = Math.min(DISC.lanes, landed + 1);
            vibrate(landed === DISC.lanes ? [25, 25, 60] : 30);
            if (landed === DISC.lanes) {
              sfx.win();
              myFin = performance.now();
              hud.say('Alle fünf Körbe!', 1500);
              end(discScore(landed, f.t + f.fl.ms));
            } else sfx.good();
            send(true);
          }
        } else if (f.fl.tree) {
          const woods = lanes[f.lane].woods;
          const n = course[f.lane].trees.findIndex((t) => Math.hypot(t.x - path.at(-1)!.x, t.z - path.at(-1)!.z) < 1);
          if (woods[n]) woods[n].shake = 1;
          if (near) fx.burst(v, ['#5bb75b', '#3f9d56'], f.big ? 12 : 5, 2.4, 6, 0.8);
          if (f.id === me) sfx.thud();
        } else if (f.id === me) sfx.tap();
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
      const run = p.lane % 1 > 0 ? 1 : 0;
      p.f.body.position.y = run || p.cheer > 0 ? Math.abs(Math.sin(time * 11)) * (run ? 0.35 : 0.6) : Math.abs(Math.sin(time * 2.4 + p.x)) * 0.05;
      p.f.g.position.z = DISC.z0 + (p.id === eye ? 0.7 : 0.9) + (p.id === eye ? 0 : ahead(p.lane));
      p.tag.position.copy(p.f.g.position).add(tagAt);
    }

    // Eigene Scheibe: hängt wabbelig am Finger
    if (me && inHand) {
      const active = pid !== null && pts.length > 0;
      const ready = T >= free && ms < DISC.duration && !done;
      if (active && performance.now() - still > 350) sum *= Math.exp(-dt * 1.6);
      const load = Math.min(1, spin() / DISC.loaded);
      hold.to.set(0, HIGH, REST);
      if (active) {
        const q = pts[pts.length - 1];
        const g = under(q.x, q.y, chest);
        if (g) {
          v.copy(g).sub(hold.to);
          const d = v.length();
          if (d > 0.01) hold.to.addScaledVector(v, (LEASH * Math.tanh(d / LEASH)) / d);
        }
      }
      if (!ready) {
        hold.p.set(0, HIGH, REST);
        grow = 0;
        hold.v.set(0, 0, 0);
      } else {
        // Feder: Ohne Drall schwappt sie nach, mit Drall liegt sie ruhig
        const damp = 13 + load * 12;
        for (let i = 0; i < 2; i++) {
          v.copy(hold.to).sub(hold.p).multiplyScalar(300).addScaledVector(hold.v, -damp);
          hold.v.addScaledVector(v, dt / 2);
          hold.p.addScaledVector(hold.v, dt / 2);
        }
      }
      inHand.visible = ready;
      grow = Math.min(1, grow + dt * 6);
      inHand.scale.setScalar(HELD * grow * (1 + Math.sin(grow * Math.PI) * 0.25));
      inHand.position.copy(hold.p);
      const lim = (k: number) => Math.max(-0.9, Math.min(0.9, k));
      const wob = 1 - load * 0.75;
      inHand.rotation.x += (lim(hold.v.z * 0.05) * wob + Math.sin(time * 11) * 0.16 * wob - inHand.rotation.x) * Math.min(1, dt * 16);
      inHand.rotation.z += (lim(-hold.v.x * 0.05) * wob + Math.cos(time * 9) * 0.16 * wob - inHand.rotation.z) * Math.min(1, dt * 16);
      whirl += dt * (active ? 2 + load * 22 : 0.8) * (Math.sign(sum) || 1);
      inHand.rotation.y = -whirl;
      spinRing.visible = ready && active && spin() > 0.3;
      if (spinRing.visible) {
        spinRing.position.copy(hold.p);
        spinRing.rotation.y = -whirl * 0.35;
        spinRing.scale.setScalar(load === 1 ? 1.12 + Math.sin(time * 14) * 0.07 : 1);
        arcs.forEach((k, i) => {
          const on = load * 3 >= i + 1;
          const mat = k.material as THREE.MeshBasicMaterial;
          mat.color.set(load === 1 ? LOOK[1] : on ? '#ffc928' : '#ffffff');
          mat.opacity = on ? 1 : 0.4;
        });
      }
      // Vorschau: beim Kreisen verschwindet sie, sonst deutet sie den Anfang des Flugs an
      const now = active && ready ? aim(performance.now()) : null;
      planned = now && now.k.len > 0.09 && Math.abs(now.w.b) < 2.4 ? Math.min(1, planned + dt * 7) : now ? Math.max(0, planned - dt * 12) : 0;
      const seen = now && planned > 0.25 ? discFly({ basket: { x: 99, z: 99 }, trees: [] }, now.w) : null;
      const tint = LOOK[now?.w.s ? 1 : 0];
      plan.forEach((d, i) => {
        // Gleicher Abstand, egal wie weit sie fliegt; die ersten Punkte lägen unter der Scheibe
        const k = 4 + i * 3;
        const at = seen?.path[k];
        const far = (k * 0.25) / DISC.hint;
        d.visible = !!at && far < 1;
        if (!d.visible || !at) return;
        d.position.set(at.x, HIGH, at.z);
        d.scale.setScalar(1.25 - far * 0.6);
        const mat = d.material as THREE.MeshBasicMaterial;
        mat.color.set(tint);
        mat.opacity = planned * (1 - far * far * 0.85);
      });
      // Die Spur bleibt bis zum nächsten Wurf liegen: So sieht man, wie viel gefehlt hat
      const gone = T < trail.from + trail.ms ? 0 : trail.hit ? (T - trail.from - trail.ms) / 500 : Math.min(0.55, (T - trail.from - trail.ms) / 900);
      dots.forEach((d, i) => {
        const u = (i + 0.5) / dots.length;
        const at = trail.p[Math.round(u * (trail.p.length - 1))];
        d.visible = !!at && u > trail.u0 && gone < 1 && (T - trail.from) / trail.ms > (u - trail.u0) / (1 - trail.u0);
        if (!d.visible) return;
        d.position.set(at.x, HIGH - 0.1, at.z);
        const mat = d.material as THREE.MeshBasicMaterial;
        mat.color.set(trail.c);
        mat.opacity = 0.85 * Math.min(1, 1 - Math.max(0, gone));
      });
      send();
    }
    hud.goal(`Bahn ${Math.min(DISC.lanes, basketsOf(eye, ms) + 1)} von ${DISC.lanes}`);
    hud.time(ms);
  });

  return {
    stop() {
      help?.remove();
      ctx.root.style.touchAction = prevTouch;
      ctx.root.removeEventListener('pointerdown', down);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', lost);
      ctx.root.removeEventListener('touchstart', noGesture);
      st.stop();
    },
    score,
    live: () => {
      const T = Math.max(0, gtime());
      return Object.fromEntries(ids.map((id) => [id, id === me ? score() : isBot(id) ? traceAt(trace(id), T) : ((ctx.mirror.get(id)?.d as { sc?: number } | undefined)?.sc ?? 0)]));
    },
  };
};
