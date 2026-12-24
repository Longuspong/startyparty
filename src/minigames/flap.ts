import * as THREE from 'three';
import { bake, box, cone, cyl, GREEN, ico, lit, m, PINK, SUN } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side, tree } from './backdrop';
import { botDiff, botTraceOf } from './botTrace';
import { nameOf } from './duel';
import { figure } from './kit3d';
import { hudTop, nameTag } from './pad';
import { FLAP, flapBot, flapBotAt, flapCourse, flapDist, flapScore, flapSpeed, flapStep, gateY, newBird } from './sims/flap';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

const DT = 1 / 120;
/** So weit fliegen die anderen (nur im Bild) hinter mir her. So verdeckt keiner den anderen, und das Netz hat Zeit */
const BACK = [0.95, 1.65, 2.35, 3.05];

interface Look {
  y: number;
  h: number;
  out: number;
}

/** Flattermann: Jeder rechnet seine eigene Figur, die Strecke ist für alle gleich (siehe sims/flap.ts) */
export const flap: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const me = ctx.watch || !ids.includes(ctx.me) ? '' : ctx.me;
  const course = flapCourse(ctx.seed);
  const st = new Stage3D(ctx.root, { shadow: 11, fov: 34 });
  const sc = st.scene;
  side(st, 'wiese', { back: 2.5 });
  const fx = new Particles();
  sc.add(fx.group);

  // Alles, was vorbeizieht, hängt an einer Gruppe
  const track = new THREE.Group();
  sc.add(track);
  // Tore: Zuckerstangen mit Kappe, unten und oben
  const pole = bake(
    new THREE.Group().add(
      m(cyl(FLAP.half + 0.14, FLAP.half + 0.14, 0.42, 18), PINK, 0, -0.21, 0, lit(PINK, 0.2)),
      ...Array.from({ length: 12 }, (_, i) => m(cyl(FLAP.half - 0.02, FLAP.half - 0.02, 0.72, 16), i % 2 ? PINK : '#ffffff', 0, -0.42 - 0.36 - i * 0.72, 0, lit(i % 2 ? PINK : '#ffffff', 0.2))),
    ),
  );
  const gates = course.map((g) => {
    const lo = pole.clone();
    const up = pole.clone();
    up.rotation.x = Math.PI;
    for (const o of [lo, up]) {
      o.position.x = g.x;
      o.visible = false;
      track.add(o);
    }
    return { g, lo, up, passed: false };
  });
  // Blumen und Zaunpfähle vorn, Bäume weiter hinten: So sieht man das Tempo
  const decoWidth = 28;
  const near = Array.from({ length: 22 }, (_, i) => {
    const o =
      i % 4 === 0
        ? bake(new THREE.Group().add(m(cone(0.12, 0.5, 5), GREEN, 0, 0.2, 0), m(ico(0.16), i % 8 ? '#ffffff' : SUN, 0, 0.5, 0, lit('#ffffff', 0.3))))
        : bake(new THREE.Group().add(m(cone(0.14, 0.45, 4), '#5cb85c', -0.12, 0.2, 0, { rz: 0.25 }), m(cone(0.14, 0.6, 4), '#6cc864', 0.1, 0.28, 0, { rz: -0.15 })));
    o.position.set((i / 22) * decoWidth, 0, 1.1 + ((i * 7) % 5) * 0.42);
    sc.add(o);
    return { o, x: (i / 22) * decoWidth, k: 1 };
  });
  const far = Array.from({ length: 7 }, (_, i) => {
    const o = bake(new THREE.Group().add(tree(i % 2 ? '#3f9d56' : '#5bb75b')));
    o.position.set(0, 0, -2.6 - (i % 3) * 0.5);
    o.scale.setScalar(1.1 + (i % 3) * 0.2);
    sc.add(o);
    return { o, x: (i / 7) * decoWidth + (i % 3), k: 0.55 };
  });

  const order = me ? [me, ...ids.filter((i) => i !== me)] : ids;
  const birds = order.map((id, k) => {
    const f = figure(ctx.players[id].char, 0.68);
    f.body.rotation.y = 1.15;
    const spin = new THREE.Group();
    f.body.position.y = -0.5;
    spin.add(f.body);
    const wings = [-1, 1].map((s) => {
      const w = new THREE.Group();
      w.add(bake(new THREE.Group().add(m(box(0.34, 0.07, 0.5), '#ffffff', 0, 0, s * 0.3, lit('#ffffff', 0.3)), m(box(0.24, 0.06, 0.36), '#e8f2ff', -0.05, 0.01, s * 0.62, lit('#e8f2ff', 0.3)))));
      w.position.set(-0.12, 0.08, s * 0.2);
      spin.add(w);
      return w;
    });
    const tag = nameTag(ctx, id, id === me ? 0.4 : 0.34);
    tag.position.set(0, 1.02, 0.4);
    f.g.add(spin, tag);
    sc.add(f.g);
    // Ich fliege vorn, die anderen dahinter
    return { ...f, id, spin, wings, tag, off: me ? (k ? BACK[k - 1] : 0) : k * 0.8, z: k ? -0.35 * k : 0.3, last: 5.2, beat: 0, h: FLAP.hearts, gone: 0, dead: false, log: [] as { t: number; y: number; h: number; o: number }[], at: 0 };
  });

  let meX = -1;
  let halfW = 4;
  st.fit((aspect) => {
    const wide = aspect > 1.05;
    // Hoch: so nah wie möglich, aber das nächste Tor muss zu sehen sein
    const d = wide ? st.fitDistance(1, 12.4) : Math.max(st.fitDistance(7.6, 1), st.fitDistance(1, 13.6));
    halfW = Math.tan(THREE.MathUtils.degToRad(st.camera.fov / 2)) * d * aspect;
    meX = wide ? -halfW * 0.35 : -halfW * 0.2;
    st.camera.position.set(0, wide ? 6 : 5.6, d);
    st.camera.lookAt(0, wide ? 5.5 : 5, 0);
  });

  const hud = hudTop(st.hud, FLAP.duration / 1000, me ? 'Tippen = Flügelschlag. Flieg durch die Lücken!' : '');

  // ---------- Eigener Flug ----------
  const t0 = ctx.start ?? performance.now();
  const gtime = () => (performance.now() - t0) / 1000;
  const bird = newBird();
  let simT = 0;
  /** Zeitpunkte der Tipps, die noch nicht verrechnet sind: Jeder zählt genau dann, wann er kam, auch wenn das Handy ruckelt */
  const taps: number[] = [];
  let done = false;
  let ended = 0;
  const score = () => flapScore(bird.out >= 0 ? bird.out : Math.max(0, Math.min(simT, FLAP.duration / 1000)));
  const send = (force = false) => me && ctx.mirror.send({ sc: score(), t: Math.round(simT * 1000), y: Math.round(bird.y * 100) / 100, h: bird.hearts, o: bird.out }, force);
  const tap = (e: Event) => {
    if (!me || bird.out >= 0 || done || gtime() < 0) return;
    taps.push(Math.max(simT, Math.min(gtime(), (e.timeStamp - t0) / 1000)));
    birds[0].beat = 1;
    sfx.step();
  };
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest?.('button')) return;
    e.preventDefault();
    tap(e);
  };
  const key = (e: KeyboardEvent) => {
    if (![' ', 'ArrowUp', 'w', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) tap(e);
  };
  const noGesture = (e: Event) => {
    if (!(e.target as Element).closest?.('button')) e.preventDefault();
  };
  const prevTouch = ctx.root.style.touchAction;
  if (me) {
    ctx.root.style.touchAction = 'none';
    ctx.root.addEventListener('pointerdown', down);
    ctx.root.addEventListener('touchstart', noGesture, { passive: false });
    addEventListener('keydown', key);
  }

  // ---------- Die anderen ----------
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const trace = (id: string) => botTraceOf('flap', flapBot, botDiff(ctx.players[id]), ctx.seed, id);
  /** Zustand eines anderen zur Spielzeit t (s) */
  const lookAt = (b: (typeof birds)[0], t: number): Look => {
    if (isBot(b.id)) return flapBotAt(trace(b.id), Math.max(0, t * 1000));
    const got = ctx.mirror.get(b.id);
    if (got && got.at !== b.at) {
      b.at = got.at;
      const d = got.d as { t: number; y: number; h: number; o: number };
      b.log.push({ t: d.t / 1000, y: d.y, h: d.h, o: d.o });
      if (b.log.length > 40) b.log.shift();
    }
    const L = b.log;
    if (!L.length) return { y: 5.2, h: FLAP.hearts, out: -1 };
    let j = L.findIndex((s) => s.t >= t);
    if (j < 0) j = L.length - 1;
    const i = Math.max(0, j - 1);
    const k = L[j].t > L[i].t ? Math.max(0, Math.min(1, (t - L[i].t) / (L[j].t - L[i].t))) : 1;
    return { y: L[i].y + (L[j].y - L[i].y) * k, h: L[j].h, out: L[j].o };
  };
  /** Wann jemand ausgeschieden ist, so früh wie bekannt (-1 = fliegt noch) */
  const outOf = (id: string, now: number) => {
    if (isBot(id)) {
      const tr = trace(id);
      return tr.fin < FLAP.duration && tr.fin <= now * 1000 ? tr.fin / 1000 : -1;
    }
    return (ctx.mirror.get(id)?.d as { o?: number } | undefined)?.o ?? -1;
  };

  const v = new THREE.Vector3();
  st.start((dt, time) => {
    fx.update(dt);
    const now = gtime();
    const T = Math.max(0, Math.min(now, FLAP.duration / 1000));
    if (me && !done) {
      // Nur ganze Schritte, sonst fiele man je nach Bildrate verschieden schnell
      while (simT + DT <= T + 1e-9 && bird.out < 0) {
        simT += DT;
        const hit = taps.length > 0 && taps[0] <= simT;
        if (hit) taps.shift();
        const ev = flapStep(bird, course, DT, simT, hit);
        if (!ev) continue;
        fx.burst(v.set(meX, bird.y, 0.6), ev === 'out' ? ['#ef476f', '#ffd166', '#ffffff'] : ['#ffffff', '#ffd166'], ev === 'out' ? 34 : 14, 4.5, 7);
        vibrate(ev === 'out' ? [70, 40, 120] : 50);
        sfx.bad();
        hud.say(ev === 'out' ? `Bruchlandung nach ${Math.round(score())} m!` : bird.hearts === 1 ? 'Rumms! Letztes Herz!' : `Rumms! Noch ${bird.hearts} Herzen`, ev === 'out' ? 2600 : 1300);
        send(true);
      }
      if (bird.out >= 0) {
        done = true;
        ctx.finish(score());
      } else {
        send();
        // Alle anderen liegen schon am Boden: noch ein Stück, dann ist Schluss
        const others = ids.filter((i) => i !== me);
        const outs = others.map((i) => outOf(i, T));
        if (others.length && outs.every((o) => o >= 0) && now > 0) {
          if (!ended) {
            ended = Math.max(T, ...outs) + 1.6;
            hud.say('Du fliegst als Letzter!', 1500);
          }
          if (T >= ended) {
            done = true;
            sfx.win();
            vibrate([30, 30, 90]);
            fx.burst(v.set(meX, bird.y, 0.6), ['#ffd166', '#ef476f', '#3a86ff', '#2bd46f'], 36, 5, 6);
            hud.say(`Gewonnen! ${Math.round(score())} m`, 3000);
            send(true);
            ctx.finish(score());
          }
        }
      }
    }
    const dist = flapDist(T);
    track.position.x = meX - dist;
    for (const g of gates) {
      const x = g.g.x - dist + meX;
      const on = Math.abs(x) < halfW + 1.2;
      g.lo.visible = g.up.visible = on;
      if (on) {
        const y = gateY(g.g, T);
        g.lo.position.y = y - g.g.gap / 2;
        g.up.position.y = y + g.g.gap / 2;
      }
      if (!g.passed && x < meX - FLAP.half) {
        g.passed = true;
        if (me && bird.out < 0 && now > 0) sfx.count();
      }
    }
    for (const n of [...near, ...far]) {
      const x = (((n.x - dist * n.k) % decoWidth) + decoWidth) % decoWidth;
      n.o.position.x = x - decoWidth / 2;
    }
    birds.forEach((b, k) => {
      const mine = !!me && k === 0;
      const lag = b.off / flapSpeed(T);
      const s: Look = mine ? { y: bird.y, h: bird.hearts, out: bird.out } : lookAt(b, T - lag);
      const wait = mine ? !bird.on : T <= 0;
      if (s.h < b.h) {
        b.h = s.h;
        if (!mine) fx.burst(v.set(meX - b.off, s.y, 0.4), ['#ffffff', '#ffd166'], 8, 3, 7, 0.8);
      }
      // Vor dem Start schweben alle auf der Stelle
      const y = wait ? 5.2 + Math.sin(time * 3 + k) * 0.18 : s.y;
      const vy = (y - b.last) / Math.max(0.001, dt);
      if (vy > 3 && b.beat < 0.2 && !mine) b.beat = 1;
      b.last = y;
      b.beat = Math.max(0, b.beat - dt * 4.5);
      if (s.out >= 0 && !(mine && !done)) {
        // Bruchlandung: trudelt nach unten und bleibt zurück
        b.gone += dt;
        b.g.position.set(meX - b.off - b.gone * flapSpeed(T), Math.max(0.3, s.y + 3 * b.gone - 11 * b.gone * b.gone), b.z);
        b.spin.rotation.z = b.gone * 7;
        b.tag.visible = false;
        b.g.visible = b.gone < 2;
        if (!b.dead) {
          b.dead = true;
          if (!mine && now > 0) hud.say(`${nameOf(ctx, b.id)} ist raus`, 1200);
        }
        return;
      }
      b.g.position.set(meX - b.off, y, b.z);
      const tilt = wait ? 0 : Math.max(-0.7, Math.min(0.45, vy * 0.055));
      b.spin.rotation.z += (tilt - b.spin.rotation.z) * Math.min(1, dt * 12);
      const flapA = wait ? Math.sin(time * 14) * 0.5 : Math.sin(b.beat * Math.PI * 2) * 0.95 + 0.25;
      b.wings[0].rotation.x = flapA;
      b.wings[1].rotation.x = -flapA;
      // Nach einem Rumms blinkt man
      const safe = mine ? bird.safe > 0 : false;
      b.spin.visible = !safe || Math.sin(time * 32) > -0.2;
    });
    if (me) hud.goal(bird.out >= 0 ? 'Gelandet' : '♥'.repeat(bird.hearts) + '♡'.repeat(FLAP.hearts - bird.hearts));
    hud.time(T * 1000);
  });

  return {
    stop() {
      ctx.root.style.touchAction = prevTouch;
      ctx.root.removeEventListener('pointerdown', down);
      ctx.root.removeEventListener('touchstart', noGesture);
      removeEventListener('keydown', key);
      st.stop();
    },
    score,
    live: () => {
      const T = Math.max(0, gtime());
      return Object.fromEntries(
        ids.map((id) => {
          if (id === me) return [id, score()];
          if (isBot(id)) return [id, flapScore(Math.min(T, trace(id).fin / 1000))];
          return [id, (ctx.mirror.get(id)?.d as { sc?: number } | undefined)?.sc ?? 0];
        }),
      );
    },
  };
};
