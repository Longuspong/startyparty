import * as THREE from 'three';
import { bake, BLUE, box, cyl, ico, lit, m, PINK, SUN } from '../three/kit';
import { textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { duelists, nameOf } from './duel';
import { figure } from './kit3d';
import { glow, hudTop, nameTag, pad, sender } from './pad';
import { FOAM, foamInput, FS, FW } from './rt/foamSim';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Schrittweite, Abstand zur Mitte des Zweikampfs, halbe Länge und Höhe des Stegs */
const STEP = 0.6;
const APART = 1.2;
const HALF = 3.35;
const DECK = 1.52;
const SHIELD = '<svg viewBox="0 0 40 40" width="1em" height="1em"><path d="M20 3 35 8v11c0 9-6 15-15 18C11 34 5 28 5 19V8z" fill="#fff" stroke="#1d1b26" stroke-width="3.5" stroke-linejoin="round"/><path d="M20 9v22M11 18h18" stroke="#3a86ff" stroke-width="4" stroke-linecap="round"/></svg>';
const NOODLE = '<svg viewBox="0 0 40 40" width="1em" height="1em"><path d="M6 20h26" stroke="#1d1b26" stroke-width="13" stroke-linecap="round"/><path d="M6 20h26" stroke="#ffd166" stroke-width="7" stroke-linecap="round"/><path d="M27 8l9 12-9 12" fill="none" stroke="#1d1b26" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

interface Pose {
  /** Hand (vor, hoch), Neigung der Nudel (0 = senkrecht, 1,57 = waagerecht nach vorn), Neigung der Figur nach hinten, Schritt nach vorn */
  x: number;
  y: number;
  r: number;
  lean: number;
  go: number;
}
function pose(st: number, t: number): Pose {
  if (st === FS.wind) {
    // Erst sichtbar ausholen, dann zustechen
    const k = Math.max(0, Math.min(1, (t - (FOAM.wind + FOAM.grace - 0.14)) / 0.14));
    return { x: -0.35 + k * 1.05, y: 0.75, r: 1.5, lean: 0.22 - k * 0.5, go: -0.12 + k * 0.4 };
  }
  if (st === FS.fake) return { x: 0.1, y: 0.7, r: 1.1, lean: 0.1, go: 0.06 };
  if (st === FS.rest) return { x: 0.45, y: 0.72, r: 1.6, lean: -0.12, go: 0.12 };
  if (st === FS.guard) return { x: 0.62, y: 0.35, r: 0.12, lean: 0.05, go: 0 };
  if (st === FS.open) return { x: 0.3, y: 0.6, r: 2.5, lean: -0.15, go: 0 };
  if (st === FS.hurt) return { x: 0.1, y: 0.7, r: 0.5, lean: 0.45, go: 0 };
  if (st === FS.stun) return { x: -0.1, y: 0.8, r: -0.7, lean: 0.55, go: 0 };
  if (st === FS.fall) return { x: 0, y: 1.1, r: -0.6, lean: 1.3, go: 0 };
  if (st === FS.win) return { x: 0.3, y: 1.2, r: 0.2, lean: 0, go: 0 };
  return { x: 0.45, y: 0.6, r: 0.75, lean: 0, go: 0 };
}

/** Schaumstoff-Duell: Darstellung der Host-Simulation (siehe rt/foamSim.ts) */
export const foam: MgStart = (ctx) => {
  const { ids, mine } = duelists(ctx);
  /** Ich stehe immer links */
  const dir = (i: number) => ((mine === 1 ? 1 - i : i) ? -1 : 1);
  const st = new Stage3D(ctx.root, { shadow: 9, fov: 34, pad: mine >= 0 ? 2 : 0 });
  const sc = st.scene;
  side(st, 'hafen', { back: 1.5 });
  const fx = new Particles();
  sc.add(fx.group);
  sc.add(
    bake(
      new THREE.Group().add(
        m(box(HALF * 2, 0.32, 1.5), '#d99a5b', 0, DECK - 0.17, 0),
        ...Array.from({ length: 2 * FOAM.steps - 1 }, (_, i) => m(box(0.05, 0.34, 1.52), '#a86c34', (i - FOAM.steps + 1) * STEP, DECK - 0.165, 0, { shadow: false })),
        ...[-2.6, 0, 2.6].map((x) => m(cyl(0.2, 0.24, 3, 8), '#8a5a34', x, -0.1, 0)),
        ...[-1, 1].map((k) => m(box(0.34, 0.36, 1.54), PINK, k * (HALF - 0.16), DECK - 0.16, 0, lit(PINK, 0.2))),
      ),
    ),
  );

  const figs = ids.map((id, i) => {
    const d = dir(i);
    const c = i ? BLUE : SUN;
    const f = figure(ctx.players[id].char, 1.2);
    f.body.rotation.y = d * 1.05;
    const lean = new THREE.Group();
    lean.add(f.body);
    const noodle = bake(new THREE.Group().add(m(cyl(0.14, 0.14, 1.9, 10), c, 0, 0.95, 0, lit(c, 0.3)), m(ico(0.15, 1), c, 0, 1.9, 0, lit(c, 0.3)), m(cyl(0.17, 0.17, 0.36, 10), '#ffffff', 0, 0.12, 0)));
    const tag = nameTag(ctx, id, 0.46);
    tag.position.set(0, 2.3, 0.3);
    const sign = (t: string, bg: string, color = '#1d1b26', scale = 0.52) => {
      const s = textSprite(t, { bg, color, size: 48, scale });
      s.position.set(0, 2.95, 0.6);
      s.visible = false;
      f.g.add(s);
      return s;
    };
    const signs = { warn: sign('!', '#ffd166', '#1d1b26', 0.8), open: sign('Offen!', '#8fe388'), good: sign('Abgewehrt!', '#ffffff'), hit: sign('Treffer!', '#ffd166'), full: sign('Volltreffer!', '#ff8fab', '#1d1b26', 0.62) };
    const shield = glow('#ffffff', 1.7, 0.5);
    shield.position.set(d * 0.75, 1.15, 0.8);
    shield.visible = false;
    f.g.add(lean, noodle, tag, shield);
    sc.add(f.g);
    return { ...f, id, i, d, lean, noodle, tag, signs, shield, p: pose(FS.idle, 0), said: '' as keyof typeof signs | '', sayT: 0, wet: false, y: 0, vy: 0, out: 0 };
  });

  st.fit((aspect) => {
    const wide = aspect > 1.05;
    const d = st.fitDistance(7.4, wide ? 6.4 : 11);
    st.camera.position.set(0, wide ? 3.6 : 4.4, d);
    st.camera.lookAt(0, wide ? 2.4 : 3.1, 0);
  });

  const hud = hudTop(st.hud, FOAM.duration / 1000, mine >= 0 ? 'Schubs den anderen ins Wasser! Ist er „Offen!“, zählt ein Treffer doppelt.' : '');
  let press = 0;
  let what = false;
  /** Was ich gerade gedrückt habe: sofort zeigen, bis der Host es bestätigt */
  let pred: { st: number; at: number } | null = null;
  let host: number = FS.idle;
  let live = false;
  const out = mine >= 0 ? sender(ctx, () => (press ? foamInput(what, press) : null)) : null;
  const btn =
    mine >= 0
      ? pad(
          ctx.root,
          [
            { label: 'Abwehren', icon: SHIELD, look: 'white', keys: ['arrowleft', 'a'] },
            { label: 'Stechen', icon: NOODLE, keys: ['arrowright', 'd', ' '] },
          ],
          (i, down) => {
            if (!down || !live) return;
            what = i === 1;
            press = (press % 49) + 1;
            out?.send();
            if (host === FS.idle || (i === 0 && host === FS.wind)) {
              pred = { st: what ? FS.wind : (pred?.st ?? host) === FS.wind ? FS.fake : FS.guard, at: performance.now() };
              sfx.step();
            }
          },
        )
      : null;

  let ev = -1;
  let shift = 0;
  let over = -1;
  const v = new THREE.Vector3();
  const say = (f: (typeof figs)[0], k: keyof typeof f.signs, t: number) => {
    f.said = k;
    f.sayT = t;
  };
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    if (!buf.length) return;
    // Bei einem Reaktionsspiel zählt der neueste Stand, nicht der weich überblendete
    const last = buf[buf.length - 1];
    const { w, p, t: clock } = last.s;
    const late = Math.min(0.15, (performance.now() - last.at) / 1000);
    live = clock >= 0 && w[FW.over] < 0;
    if (ev < 0) ev = w[FW.seq];
    if (w[FW.seq] !== ev) {
      ev = w[FW.seq];
      const kind = w[FW.ev];
      const who = figs[w[FW.who]];
      const mid = v.set((figs[0].g.position.x + figs[1].g.position.x) / 2, DECK + 1.2, 0.7);
      if (kind === 3) {
        sfx.thud();
        fx.burst(mid, ['#ffffff', '#ffd166', '#3a86ff'], 12, 3, 8);
      } else {
        const [name, cols, n, v0] = kind === 2 ? (['good', ['#ffffff', '#8fd3ff'], 14, 4] as const) : kind === 4 ? (['full', ['#ffd166', '#ef476f', '#ffffff'], 28, 6] as const) : (['hit', ['#ffd166', '#ffffff'], 12, 3.4] as const);
        say(who, name, kind === 4 ? 0.9 : 0.7);
        fx.burst(mid, [...cols], n, v0, 8);
        // Gut für mich: mein Treffer oder meine Abwehr
        const good = mine < 0 || who.i === mine;
        if (good) (kind === 4 ? sfx.win : kind === 1 ? sfx.good : sfx.item)();
        else sfx.thud();
        if (mine >= 0) vibrate(good ? 20 : [40, 30, 40]);
      }
    }
    const sgn = mine === 1 ? -1 : 1;
    if (w[FW.over] < 0 && over >= 0) {
      shift = 0;
      if (mine >= 0) hud.say('Zurück in die Mitte!', 1400);
    }
    const goal = w[FW.pos] * STEP * sgn;
    shift += (goal - shift) * Math.min(1, dt * 11);
    if (w[FW.over] >= 0 && over < 0) hud.say(mine < 0 ? `${nameOf(ctx, ids[w[FW.over]])} schubst!` : w[FW.over] === mine ? 'Platsch! Ein Bad für den anderen.' : 'Platsch! Du liegst im Wasser.', 1800);
    over = w[FW.over];
    figs.forEach((f) => {
      const e = p[f.id];
      let s = e[0];
      let time = e[1] + late;
      if (f.i === mine) {
        host = s;
        if (pred && (performance.now() - pred.at > 320 || s === pred.st || (s !== FS.idle && s !== FS.wind))) pred = null;
        if (pred) {
          s = pred.st;
          time = (performance.now() - pred.at) / 1000;
        }
      }
      const q = pose(s, time);
      const k = Math.min(1, dt * (s === FS.wind ? 26 : 18));
      for (const key of ['x', 'y', 'r', 'lean', 'go'] as const) f.p[key] += (q[key] - f.p[key]) * k;
      let x = shift - f.d * APART + f.d * f.p.go;
      if (s === FS.fall) {
        // Rückwärts vom Steg und platsch
        f.out += dt;
        x -= f.d * Math.min(1.1, f.out * 2);
        f.vy -= dt * 14;
        f.y += f.vy * dt;
        if (f.y < -2.6 && !f.wet) {
          f.wet = true;
          fx.burst(v.set(x, 0.1, 0.4), ['#bfe9ff', '#ffffff', '#5cb8ea'], 34, 5, 9);
          sfx.bad();
          if (f.i === mine) vibrate([60, 40, 80]);
        }
      } else if (f.wet || f.out) {
        f.wet = false;
        f.out = f.vy = 0;
        f.y = 1.6;
      } else {
        f.vy = 0;
        f.y += (0 - f.y) * Math.min(1, dt * 9);
      }
      f.g.visible = !(f.wet && f.out > 1.1);
      f.g.position.set(x, DECK + f.y, 0);
      const idle = s === FS.idle ? Math.sin(t * 6 + f.i * 2) * 0.03 : 0;
      f.lean.rotation.z = f.d * (f.p.lean + idle) + (s === FS.stun ? Math.sin(t * 18) * 0.1 : 0) + (s === FS.open ? Math.sin(t * 22) * 0.06 : 0);
      f.lean.position.y = s === FS.win ? Math.abs(Math.sin(t * 9)) * 0.5 : 0;
      f.noodle.position.set(f.d * f.p.x, f.p.y + f.lean.position.y, 0.55);
      f.noodle.rotation.z = -f.d * f.p.r;
      f.shield.visible = s === FS.guard;
      f.sayT -= dt;
      const show = s === FS.wind && time < FOAM.wind + 0.05 && f.i !== mine ? 'warn' : f.sayT > 0 ? f.said : s === FS.open ? 'open' : '';
      for (const key of Object.keys(f.signs) as (keyof typeof f.signs)[]) f.signs[key].visible = key === show;
    });
    if (btn) {
      btn.off(0, !live || !(host === FS.idle || host === FS.wind));
      btn.off(1, !live || host !== FS.idle);
    }
    hud.goal(`Bis ${FOAM.need}× Platsch`);
    hud.time(clock);
    if (clock >= FOAM.duration && live) hud.say('Der nächste Treffer zählt!', 400);
  });

  return {
    stop() {
      btn?.destroy();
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
