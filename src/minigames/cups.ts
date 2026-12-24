import * as THREE from 'three';
import { bake, CONF, cyl, lit, m, starGeo, SUN, VIOLET } from '../three/kit';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { duelists, nameOf, picker } from './duel';
import { figure } from './kit3d';
import { glow, hudTop, nameTag, ring, sender } from './pad';
import { CP, CUPS, CW, mixInput, pairOf, PAIRS, pickInput } from './rt/cupsSim';
import { rawSnap, sampleSnap } from './rt/interp';
import { Particles, Stage3D } from './stage3d';
import type { MgStart } from './types';

/** Plätze der drei Hüte auf dem Tisch */
const SLOT = [-2.25, 0, 2.25];
const TABLE = 1.63;
const Z = 1.35;

/** Hütchenspieler: Darstellung der Host-Simulation (siehe rt/cupsSim.ts) */
export const cups: MgStart = (ctx) => {
  const { ids, mine } = duelists(ctx);
  const st = new Stage3D(ctx.root, { shadow: 8, fov: 38 });
  const sc = st.scene;
  side(st, 'zelt', { back: 3.5, tall: 13, front: 7 });
  const fx = new Particles();
  sc.add(fx.group);
  sc.add(
    bake(
      new THREE.Group().add(
        m(cyl(4.1, 4.1, 0.25, 40), '#2f7d5b', 0, 1.5, 1.2, { sz: 0.92, ...lit('#2f7d5b', 0.18) }),
        m(cyl(4.3, 4.3, 0.2, 40), '#8a5a34', 0, 1.4, 1.2, { sz: 0.92 }),
        m(cyl(0.5, 0.9, 1.4, 12), '#8a5a34', 0, 0.7, 1.2),
      ),
    ),
  );
  // Drei genau gleiche Hüte
  const proto = bake(
    new THREE.Group().add(
      m(cyl(1.0, 1.0, 0.12, 28), VIOLET, 0, 0.06, 0, lit(VIOLET, 0.15)),
      m(cyl(0.77, 0.65, 1.35, 28), VIOLET, 0, 0.75, 0, lit(VIOLET, 0.15)),
      m(cyl(0.69, 0.67, 0.26, 28), SUN, 0, 0.27, 0, lit(SUN, 0.2)),
    ),
  );
  const hats = [0, 1, 2].map(() => {
    const g = proto.clone();
    sc.add(g);
    return { g, lift: 0, hot: 0 };
  });
  const starG = starGeo(0.52, 0.5, 0.16);
  const prize = m(starG, '#ffc928', 0, TABLE + 0.45, Z, lit('#ffc928', 0.5));
  const shine = glow('#ffd166', 2.3, 0.55);
  (shine.material as THREE.SpriteMaterial).depthTest = false;
  shine.renderOrder = -1;
  // Kleiner Stern über dem Hut: den sieht nur, wer mischt
  const hint = m(starGeo(0.3, 0.5, 0.1), '#ffc928', 0, 0, 0, { shadow: false, ...lit('#ffc928', 0.6) });
  const aim = ring(1.05, '#ffffff', 0.16);
  sc.add(prize, shine, hint, aim);
  prize.visible = shine.visible = hint.visible = aim.visible = false;

  const figs = ids.map((id, i) => {
    const f = figure(ctx.players[id].char, 1.7);
    const tag = nameTag(ctx, id, 0.56);
    tag.position.y = 3.75;
    f.g.add(tag);
    // Der andere steht gegenüber. Beim Zuschauen sieht man beide
    f.g.position.set(mine < 0 ? (i ? 2 : -2) : 0, 0.55, -3);
    f.g.visible = i !== mine;
    sc.add(f.g);
    return f;
  });

  st.fit((aspect) => {
    const d = st.fitDistance(7.5, 9.4);
    const wide = aspect > 1.05;
    st.camera.position.set(0, 1.6 + d * (wide ? 0.6 : 0.68), 0.4 + d * (wide ? 0.8 : 0.76));
    st.camera.lookAt(0, wide ? 2.4 : 2.9, wide ? 0 : 0.1);
  });

  const hud = hudTop(st.hud, 0);

  // ---------- Steuerung ----------
  let phase: number = CP.show;
  let half = 0;
  let mixing = false;
  let finding = false;
  let sel = -1;
  let hover = -1;
  let req = 0;
  let pair = -1;
  let choice = -1;
  let told = false;
  const out =
    mine >= 0
      ? sender(ctx, () => (mixing && pair >= 0 ? mixInput(pair, req) : finding && choice >= 0 ? pickInput(choice, half) : null))
      : null;
  const tap =
    mine >= 0
      ? picker(ctx, st, {
          points: () => SLOT.map((x) => [x, TABLE + 0.6, Z] as const),
          reach: 0.24,
          on: () => mixing || (finding && choice < 0),
          hover: (i) => (hover = i),
          pick: (i) => {
            vibrate(12);
            if (finding) {
              choice = i;
              sfx.tap();
            } else if (sel < 0) {
              sel = i;
              sfx.tap();
            } else if (sel !== i) {
              // Der Hut bleibt in der Hand: Jeder weitere Tipp ist gleich der nächste Tausch
              pair = pairOf(sel, i);
              req = (req + 1) % 50;
              sel = i;
              told = true;
            }
            out?.send();
          },
        })
      : null;

  let known = -1;
  let seenPhase = -1;
  let count = 0;
  st.start((dt, t) => {
    fx.update(dt);
    const buf = ctx.rt.snaps();
    const cur = sampleSnap(buf, ctx.rt.delay);
    if (!cur) return;
    const clock = cur.t;
    const { w } = rawSnap(buf, clock)!;
    const order = w.slice(CW.order, CW.order + 3);
    const mix = w[CW.mixer];
    const other = nameOf(ctx, ids[mine === mix ? 1 - mix : mix]);
    if (w[CW.half] !== half || w[CW.phase] !== seenPhase) {
      half = w[CW.half];
      phase = seenPhase = w[CW.phase];
      sel = pair = -1;
      if (phase !== CP.reveal) choice = -1;
      const me = mine >= 0;
      if (phase === CP.show) {
        count = 0;
        told = false;
        const r = (half >> 1) + 1;
        if (clock >= 0) sfx.turn();
        hud.say(!me ? `${nameOf(ctx, ids[mix])} mischt` : mix === mine ? 'Du mischst gleich. Bring den anderen durcheinander!' : `${other} mischt. Merk dir den Stern!`, 2300);
        hud.goal(r > CUPS.rounds ? 'Stechen' : `Runde ${r}/${CUPS.rounds}`);
      } else if (phase === CP.mix) hud.say(!me ? '' : mix === mine ? 'Tipp schnell Hut um Hut an: Jeder Tipp tauscht!' : 'Nicht aus den Augen lassen …', 2600);
      else if (phase === CP.pick) {
        sfx.good();
        if (mix !== mine) vibrate(25);
        hud.say(!me ? `Wo ist der Stern, ${nameOf(ctx, ids[1 - mix])}?` : mix === mine ? `Mal sehen, wohin ${other} zeigt …` : 'Wo ist der Stern?', 5500);
      } else if (phase === CP.reveal) {
        const hit = w[CW.pick] >= 0 && w[CW.pick] === w[CW.star];
        const good = !me || (mix === mine ? !hit : hit);
        fx.burst(new THREE.Vector3(SLOT[w[CW.star]], TABLE + 0.9, Z), hit ? CONF : ['#ffd166', '#ffffff'], hit ? 30 : 10, 4.5, 8);
        if (good) sfx.win();
        else sfx.minus();
        if (me) vibrate(good ? [30, 30, 60] : 50);
        hud.say(!me ? (hit ? 'Gefunden!' : 'Daneben!') : mix === mine ? (hit ? `${other} hat ihn gefunden` : 'Reingelegt!') : hit ? 'Gefunden!' : w[CW.pick] < 0 ? 'Zu langsam!' : 'Daneben!', 1900);
      }
    }
    mixing = mine >= 0 && mix === mine && phase === CP.mix && clock >= 0;
    finding = mine >= 0 && mix !== mine && phase === CP.pick;
    if (w[CW.star] >= 0) known = order[w[CW.star]];
    if (w[CW.count] !== count) {
      count = w[CW.count];
      if (count) sfx.step();
    }

    // Tausch: der eine vorn herum, der andere hinten herum
    const k = w[CW.a] >= 0 ? Math.max(0, Math.min(1, (clock - w[CW.from]) / Math.max(1, w[CW.dur]))) : 0;
    const e = k * k * (3 - 2 * k);
    const [a, b] = w[CW.a] >= 0 ? [w[CW.a], w[CW.b]] : PAIRS[0];
    const pos = order.map((_, s) => [SLOT[s], Z] as [number, number]);
    if (w[CW.a] >= 0) {
      const r = Math.abs(SLOT[b] - SLOT[a]) * 0.36;
      pos[a] = [SLOT[a] + (SLOT[b] - SLOT[a]) * e, Z + Math.sin(e * Math.PI) * r];
      pos[b] = [SLOT[b] + (SLOT[a] - SLOT[b]) * e, Z - Math.sin(e * Math.PI) * r];
    }
    const open = phase === CP.show ? (clock < 0 ? 1 : w[CW.star] >= 0 && clockIn(buf, CW.phase, CP.show, clock) < CUPS.show - 0.45 ? 1 : 0) : 0;
    order.forEach((hat, s) => {
      const h = hats[hat];
      const isStar = hat === known;
      const up = phase === CP.reveal || phase === CP.end ? (s === w[CW.pick] || s === w[CW.star] ? 1 : 0) : isStar ? open : 0;
      h.lift += (up - h.lift) * Math.min(1, dt * 11);
      const hot = (mixing && (sel === s || hover === s)) || (finding && (hover === s || choice === s));
      h.hot += ((hot ? 1 : 0) - h.hot) * Math.min(1, dt * 16);
      h.g.position.set(pos[s][0], TABLE + h.lift * 1.55 + h.hot * 0.22, pos[s][1] - h.lift * 0.35);
      h.g.rotation.z = -h.lift * 0.35 + (sel === s && mixing ? Math.sin(t * 16) * 0.05 : 0);
    });
    const at = order.indexOf(known);
    prize.visible = shine.visible = w[CW.star] >= 0 && at >= 0;
    if (prize.visible) {
      prize.position.set(SLOT[at], TABLE + 0.45, Z);
      prize.rotation.set(-0.4, Math.sin(t * 2) * 0.4, 0);
      const s = Math.min(1, hats[known].lift * 1.4);
      prize.scale.setScalar(Math.max(0.01, s));
      shine.position.set(SLOT[at], TABLE + 0.5, Z + 0.4);
      (shine.material as THREE.SpriteMaterial).opacity = 0.45 * s;
    }
    hint.visible = mine >= 0 && mix === mine && (phase === CP.mix || phase === CP.pick) && at >= 0;
    if (hint.visible) {
      hint.position.set(pos[at][0], TABLE + 1.95 + Math.sin(t * 4) * 0.06, pos[at][1]);
      hint.rotation.set(-0.5, 0, Math.sin(t * 3) * 0.15);
    }
    const mark = finding ? (choice >= 0 ? choice : hover) : mixing ? (sel >= 0 ? sel : hover) : -1;
    aim.visible = mark >= 0;
    if (mark >= 0) aim.position.set(pos[mark][0], TABLE + 0.03, pos[mark][1]);
    figs.forEach((f, i) => {
      const isMixer = i === mix;
      const star = w[CW.star] >= 0 && w[CW.pick] === w[CW.star];
      const happy = phase === CP.reveal && (isMixer ? !star : star);
      f.body.position.y = happy ? Math.abs(Math.sin(t * 9)) * 0.45 : 0;
      // Wer sucht, folgt den Hüten mit dem Blick
      f.body.rotation.y = phase === CP.mix && !isMixer ? Math.sin(t * 5) * 0.25 : 0;
      f.body.rotation.x = phase === CP.mix && isMixer ? 0.12 + Math.sin(t * 7) * 0.05 : 0;
      f.body.rotation.z = phase === CP.reveal && !happy ? Math.sin(t * 6) * 0.08 : 0;
    });
    if (mixing && !told && w[CW.left] < CUPS.mix - 2.2) {
      told = true;
      if (pair < 0) hud.say('Tipp einen Hut an, dann den nächsten, dann wieder einen …', 2200);
    }
    hud.left((phase === CP.mix || phase === CP.pick) && clock >= 0 ? w[CW.left] : null);
  });

  return {
    stop() {
      tap?.destroy();
      out?.stop();
      st.stop();
    },
    score: () => 0,
    live: () => {
      const s = ctx.rt.snaps().at(-1)?.s;
      return Object.fromEntries(ids.map((id) => [id, s?.p[id]?.[0] ?? 0]));
    },
  };
};

/** Seit wann (s) der Zustand schon gilt, soweit die Schnappschüsse zurückreichen */
function clockIn(buf: { s: { t: number; w: number[] } }[], key: number, val: number, now: number) {
  let from = now;
  for (let i = buf.length - 1; i >= 0; i--) {
    if (buf[i].s.t > now) continue;
    if (buf[i].s.w[key] !== val) break;
    from = buf[i].s.t;
  }
  // Der Countdown zählt nicht mit, sonst ginge der Hut gleich beim Start wieder zu
  return (now - Math.max(0, from)) / 1000;
}
