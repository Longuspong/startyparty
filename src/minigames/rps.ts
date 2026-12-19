import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { CHAR_BY_ID } from '../core/chars';
import type { CharId } from '../core/types';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { figure, islandStage, skyClouds } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import { EARLY, NONE, RPS, SIGN_EMOJI, SIGN_NAMES, planBotRounds, roundPoints, rpsPlan, type Round, type Sign } from './rpsPlan';
import type { MgStart } from './types';

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Low-Poly-Hand von vorn: Finger nach oben, Handfläche zur Kamera */
const makeHand = (kind: Sign | 'fist', color: string) => {
  const g = new THREE.Group();
  const dark = new THREE.Color(color).multiplyScalar(0.75).getStyle();
  const palm = mesh(new THREE.BoxGeometry(0.5, 0.5, 0.22), color);
  const cuff = mesh(new THREE.BoxGeometry(0.4, 0.22, 0.24), dark);
  cuff.position.y = -0.36;
  g.add(palm, cuff);
  const xs = [-0.18, -0.06, 0.06, 0.18];
  const ext = (x: number, rz = 0, len = 0.42) => {
    const f = mesh(new THREE.BoxGeometry(0.11, len, 0.17), color);
    f.position.set(x - Math.sin(rz) * len * 0.5, 0.25 + Math.cos(rz) * len * 0.5, 0);
    f.rotation.z = rz;
    g.add(f);
  };
  const curl = (x: number) => {
    const f = mesh(new THREE.BoxGeometry(0.11, 0.15, 0.2), dark);
    f.position.set(x, 0.24, 0.07);
    g.add(f);
  };
  const thumbAcross = () => {
    const t = mesh(new THREE.BoxGeometry(0.34, 0.11, 0.12), color);
    t.position.set(-0.02, 0.04, 0.15);
    g.add(t);
  };
  if (kind === 0 || kind === 'fist') {
    xs.forEach(curl);
    thumbAcross();
  } else if (kind === 1) {
    ext(-0.13, 0.22, 0.46);
    ext(0.01, -0.16, 0.46);
    curl(0.12);
    curl(0.215);
    thumbAcross();
  } else {
    xs.forEach((x, i) => ext(x, (i - 1.5) * -0.06, i === 0 || i === 3 ? 0.36 : 0.44));
    const t = mesh(new THREE.BoxGeometry(0.11, 0.3, 0.15), color);
    t.position.set(-0.34, 0.02, 0);
    t.rotation.z = 0.55;
    g.add(t);
  }
  return g;
};

/**
 * Schnick-Schnack: Alle spielen gleichzeitig Schere-Stein-Papier gegen den Steinriesen Faustus.
 * Denk-Runden: Faustus denkt an zwei Zeichen, eins nimmt er. Clever wählen = nie verlieren.
 * Schnell-Runden: Faustus zeigt sein Zeichen, schnell das Gegenzeichen tippen.
 * Verlier-Runden: schnell das Zeichen tippen, das verliert.
 */
export const rps: MgStart = (ctx) => {
  const rounds = rpsPlan(makeRng(ctx.seed));
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const t0 = ctx.start ?? performance.now();
  const gms = () => performance.now() - t0;

  // Wahl je Spieler und Runde
  const picks: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, rounds.map(() => NONE)]));
  const times: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, rounds.map(() => 0)]));
  const isBot = (id: string) => !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const botPlans: Record<string, ReturnType<typeof planBotRounds>> = {};
  for (const id of ids)
    if (id !== me && isBot(id)) botPlans[id] = planBotRounds(rounds, ctx.bots?.[id] ?? 10, makeRng((ctx.seed ^ hash(id)) >>> 0));
  /** Wahl eines anderen in Runde k (Bots: Plan, Menschen: Spiegel) */
  const pickOf = (id: string, k: number): [number, number] => {
    if (id === me) return [picks[me][k], times[me][k]];
    if (botPlans[id]) return [botPlans[id][k].pick, botPlans[id][k].ms];
    const m = ctx.mirror.get(id)?.d as { p?: number[]; t?: number[] } | undefined;
    return [m?.p?.[k] ?? NONE, m?.t?.[k] ?? 0];
  };
  const revealedUpTo = () => {
    const now = gms();
    let n = 0;
    for (const r of rounds) if (now >= r.reveal) n++;
    return n;
  };
  const totalOf = (id: string, upto = revealedUpTo()) => {
    if (id !== me && !botPlans[id]) {
      const m = ctx.mirror.get(id)?.d as { sc?: number } | undefined;
      return m?.sc ?? 0;
    }
    let s = 0;
    for (let k = 0; k < upto; k++) {
      const [p, ms] = pickOf(id, k);
      s += roundPoints(rounds[k], p, ms);
    }
    return s;
  };
  const myTotal = () => (me ? totalOf(me) : 0);
  const send = (force: boolean) => {
    if (!me) return;
    ctx.mirror.send({ sc: myTotal(), p: picks[me], t: times[me].map((x) => Math.round(x)) }, force);
  };

  // ---------- Szene ----------
  const st = new Stage3D(ctx.root, { bg: '#b9e3f7', shadow: 8, fov: 42 });
  const sc = st.scene;
  sc.add(islandStage(5.2), skyClouds(4, 16, 7, -10));
  const fx = new Particles();
  sc.add(fx.group);

  // Faustus, der Steinriese
  const giant = new THREE.Group();
  const stone = '#9aa0b5';
  const body = mesh(new THREE.DodecahedronGeometry(1.25, 0), stone);
  body.scale.set(1.1, 1.05, 0.9);
  body.position.y = 1.5;
  const head = mesh(new THREE.DodecahedronGeometry(0.72, 0), '#a9aec1');
  head.position.y = 3.05;
  const brow = mesh(new THREE.BoxGeometry(0.9, 0.14, 0.2), '#7c8196');
  brow.position.set(0, 3.32, 0.55);
  giant.add(body, head, brow);
  const eyes: THREE.Mesh[] = [];
  for (const x of [-0.26, 0.26]) {
    const w = mesh(new THREE.SphereGeometry(0.16, 10, 8), '#ffffff', false);
    w.position.set(x, 3.12, 0.58);
    const p = mesh(new THREE.SphereGeometry(0.08, 8, 6), '#1d1b26', false);
    p.position.set(x, 3.1, 0.71);
    giant.add(w, p);
    eyes.push(p);
  }
  const mouth = mesh(new THREE.BoxGeometry(0.42, 0.07, 0.1), '#4a4858', false);
  mouth.position.set(0, 2.78, 0.62);
  giant.add(mouth);
  for (const [x, y] of [
    [-0.9, 2.2],
    [0.8, 0.8],
    [-0.4, 0.6],
  ]) {
    const moss = mesh(new THREE.IcosahedronGeometry(0.18, 0), '#6fb95a', false);
    moss.position.set(x, y, 0.95);
    giant.add(moss);
  }
  const giantNameTag = textSprite('Faustus', { size: 44, bg: '#ffffff', scale: 0.4 });
  giantNameTag.position.set(0, 4.1, 0);
  giant.add(giantNameTag);
  giant.position.set(0, 0, -2.6);
  sc.add(giant);
  // große Hand des Riesen (wird je nach Zeichen ausgetauscht)
  const gHandHolder = new THREE.Group();
  gHandHolder.position.set(1.25, 2.1, -1.4);
  gHandHolder.scale.setScalar(1.7);
  sc.add(gHandHolder);
  const setGiantHand = (k: Sign | 'fist') => {
    gHandHolder.clear();
    gHandHolder.add(makeHand(k, '#b4b9ca'));
  };
  setGiantHand('fist');
  // Denkblase mit zwei Zeichen
  const bubble = new THREE.Group();
  const cloudM = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  for (const [x, y, r] of [
    [0, 0, 0.75],
    [-0.75, -0.05, 0.55],
    [0.75, -0.05, 0.55],
    [-0.35, 0.35, 0.5],
    [0.4, 0.38, 0.5],
  ]) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudM);
    s.position.set(x, y, -0.25);
    s.scale.z = 0.4;
    bubble.add(s);
  }
  for (const [x, y, r] of [
    [-1.05, -0.85, 0.16],
    [-1.35, -1.15, 0.1],
  ]) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudM);
    s.position.set(x, y, 0);
    bubble.add(s);
  }
  const bubbleHands = new THREE.Group();
  bubble.add(bubbleHands);
  const orTag = textSprite('oder', { size: 36, bg: '#ffffff', scale: 0.2 });
  orTag.position.set(0, -0.1, 0.2);
  bubble.add(orTag);
  bubble.position.set(1.5, 4.3, -2.3);
  bubble.visible = false;
  sc.add(bubble);
  const showBubble = (r: Round) => {
    bubbleHands.clear();
    r.bubble.forEach((s, i) => {
      const h = makeHand(s, '#b4b9ca');
      h.scale.setScalar(0.62);
      h.position.set(i ? 0.5 : -0.5, 0.05, 0.1);
      bubbleHands.add(h);
    });
    bubble.visible = true;
    bubble.scale.setScalar(0.01);
  };

  // Spieler in einer Reihe vor dem Riesen (eigene Figur in der Mitte vorn)
  const order = [...ids].sort((a, b) => (a === me ? -1 : b === me ? 1 : 0));
  const n = order.length;
  const slotX = (k: number) => {
    // Mitte zuerst, dann abwechselnd links/rechts
    const pos = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -1.35 * ((n - 1) / 2) + 1.35 * i));
    return pos.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)[k];
  };
  type Fig = { g: THREE.Group; home: THREE.Vector3; hand: THREE.Group; tag: THREE.Sprite | null; color: string; shown: number };
  const figs = new Map<string, Fig>();
  order.forEach((id, k) => {
    const f = figure((ctx.players[id]?.char ?? 'fox') as CharId, id === me ? 0.9 : 0.8);
    const home = new THREE.Vector3(slotX(k), 0, 1.9 + Math.abs(slotX(k)) * 0.12);
    f.g.position.copy(home);
    f.g.rotation.y = Math.PI;
    sc.add(f.g);
    const name = textSprite(id === me ? 'DU' : (ctx.players[id]?.name ?? '?'), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: 0.34 });
    name.position.set(home.x, 0.12, home.z + 0.6);
    sc.add(name);
    const hand = new THREE.Group();
    hand.position.set(home.x, 1.85, home.z);
    hand.scale.setScalar(0.85);
    sc.add(hand);
    const color = CHAR_BY_ID[(ctx.players[id]?.char ?? 'fox') as CharId]?.color ?? '#ffffff';
    figs.set(id, { g: f.g, home, hand, tag: null, color, shown: -9 });
  });
  const setFigHand = (id: string, k: number | 'fist' | null) => {
    const f = figs.get(id)!;
    f.hand.clear();
    f.shown = k === null ? -9 : k === 'fist' ? -3 : k;
    if (k === null) return;
    if (typeof k === 'number' && k < 0) return;
    f.hand.add(makeHand(k as Sign | 'fist', f.color));
  };
  const setTag = (id: string, text: string | null, bg = '#ffffff') => {
    const f = figs.get(id)!;
    if (f.tag) sc.remove(f.tag);
    f.tag = null;
    if (text === null) return;
    f.tag = textSprite(text, { size: 50, bg, scale: 0.42 });
    f.tag.position.set(f.home.x, 2.75, f.home.z);
    sc.add(f.tag);
  };

  // Kamera von hinten über die Spieler auf den Riesen
  st.fit(() => {
    const d = st.fitDistance(Math.max(5.4, n * 1.35 + 1.3), 6);
    st.camera.position.set(0, 2.6 + d * 0.16, 2 + d);
    st.camera.lookAt(0, 2.1, -1);
  });

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudtitle" data-title></div><div class="hudrow" style="justify-content:center;align-self:start;margin-top:6px"><span class="hudpill" data-score></span></div><div class="hudbottom"><div class="hudsub" data-sub></div><div class="rpsbtns" data-btns>${[0, 1, 2]
    .map((s) => `<button class="rpsbtn" data-s="${s}"><b>${SIGN_EMOJI[s]}</b><span>${SIGN_NAMES[s]}</span></button>`)
    .join('')}</div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const titleEl = q('title');
  const scoreEl = q('score');
  const subEl = q('sub');
  const btnsEl = q('btns');
  const btns = [...btnsEl.querySelectorAll<HTMLButtonElement>('.rpsbtn')];
  if (!me) btnsEl.style.display = 'none';

  // ---------- Ablauf ----------
  let cur = -1;
  let stage: 'intro' | 'open' | 'pump' | 'reveal' | 'done' = 'intro';
  let finished = false;
  const kindTitle = (r: Round) => (r.kind === 'think' ? 'Denk-Runde' : r.kind === 'fast' ? 'Schnell-Runde: Schlag ihn!' : 'Verlier-Runde: Verliere!');
  const setBtns = (on: boolean, sel = NONE) => {
    btnsEl.classList.toggle('off', !on);
    btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
  };
  const choose = (s: number) => {
    if (!me || cur < 0) return;
    const r = rounds[cur];
    const now = gms();
    if (r.kind === 'think') {
      if (now < r.open || now >= r.close) return;
      picks[me][cur] = s;
      setBtns(true, s);
      sfx.tap();
      send(true);
    } else {
      if (picks[me][cur] !== NONE || now < r.at + RPS.intro || now >= r.close) return;
      if (now < r.open) {
        picks[me][cur] = EARLY;
        subEl.textContent = 'Zu früh! Diese Runde zählt nicht.';
        sfx.bad();
        vibrate(60);
        setBtns(false);
      } else {
        picks[me][cur] = s;
        times[me][cur] = now - r.open;
        setBtns(false, s);
        sfx.tap();
        vibrate(15);
        subEl.textContent = `${SIGN_NAMES[s]}! (${((now - r.open) / 1000).toFixed(2).replace('.', ',')} s)`;
      }
      send(true);
    }
  };
  const onBtn = (e: Event) => {
    const b = (e.target as Element).closest('.rpsbtn') as HTMLElement | null;
    if (!b) return;
    e.preventDefault();
    choose(Number(b.dataset.s));
  };
  btnsEl.addEventListener('pointerdown', onBtn);
  const onKey = (e: KeyboardEvent) => {
    const k = { '1': 0, '2': 1, '3': 2, s: 0, x: 1, p: 2 }[e.key];
    if (k !== undefined) choose(k);
  };
  if (me) addEventListener('keydown', onKey);
  setBtns(false);

  const enterRound = (k: number) => {
    cur = k;
    stage = 'intro';
    const r = rounds[k];
    titleEl.textContent = `Runde ${k + 1}/${rounds.length} · ${kindTitle(r)}`;
    subEl.textContent =
      r.kind === 'think' ? 'Faustus überlegt…' : r.kind === 'fast' ? 'Gleich zeigt Faustus sein Zeichen – dann sofort das Gegenzeichen!' : 'Gleich zeigt Faustus sein Zeichen – tipp das, was verliert!';
    bubble.visible = false;
    setGiantHand('fist');
    for (const id of ids) {
      setFigHand(id, null);
      setTag(id, null);
    }
    setBtns(false);
    if (me && k === 0) sfx.go();
  };
  const reveal = (k: number) => {
    stage = 'reveal';
    const r = rounds[k];
    setGiantHand(r.sign);
    bubble.visible = false;
    setBtns(false, me ? picks[me][k] : NONE);
    let mine = 0;
    for (const id of ids) {
      const [p, ms] = pickOf(id, k);
      showResult(id, k, p, ms);
      if (id === me) mine = roundPoints(r, p, ms);
    }
    if (me) {
      if (mine >= 2) {
        sfx.good();
        fx.burst(figs.get(me)!.hand.position.clone(), ['#ffd166', '#ffffff', '#2bd46f'], 16, 2.5, 5);
      } else if (mine === 1) sfx.plus();
      else sfx.bad();
      const p = picks[me][k];
      subEl.textContent =
        p === EARLY
          ? 'Zu früh getippt!'
          : p === NONE
            ? r.kind === 'think'
              ? 'Nichts gewählt!'
              : 'Zu langsam!'
            : r.kind === 'think'
              ? mine === 2
                ? 'Gewonnen!'
                : mine === 1
                  ? 'Unentschieden'
                  : 'Verloren!'
              : mine === 3
                ? 'Blitzschnell!'
                : mine === 2
                  ? 'Richtig!'
                  : 'Falsches Zeichen!';
    }
    send(true);
  };
  const showResult = (id: string, k: number, p: number, ms: number) => {
    const r = rounds[k];
    if (p === NONE && id !== me && !botPlans[id] && gms() < r.end - 300) {
      // Mensch: Wahl ist noch unterwegs
      setTag(id, '…');
      return;
    }
    setFigHand(id, p >= 0 ? p : null);
    const pts = roundPoints(r, p, ms);
    const extra = r.kind !== 'think' && p >= 0 && pts > 0 ? ` · ${(ms / 1000).toFixed(2).replace('.', ',')} s` : '';
    setTag(id, p === EARLY ? 'zu früh' : p === NONE ? (r.kind === 'think' ? '–' : 'zu langsam') : `+${pts}${extra}`, pts >= 2 ? '#2bd46f' : pts === 1 ? '#ffd166' : '#ffffff');
  };

  st.start((dt, t) => {
    fx.update(dt);
    const now = gms();
    // aktuelle Runde
    let k = rounds.findIndex((r) => now < r.end);
    if (k < 0) k = rounds.length;
    if (k < rounds.length && k !== cur && now >= rounds[k].at) enterRound(k);
    if (k >= rounds.length && stage !== 'done') {
      stage = 'done';
      cur = rounds.length - 1;
      const best = [...ids].sort((a, b) => totalOf(b, rounds.length) - totalOf(a, rounds.length));
      titleEl.textContent = 'Geschafft!';
      subEl.textContent = best.map((id) => `${id === me ? 'Du' : (ctx.players[id]?.name ?? '?')}: ${totalOf(id, rounds.length)}`).join(' · ');
      setBtns(false);
      if (me && !finished) {
        finished = true;
        send(true);
        ctx.finish(totalOf(me, rounds.length));
      }
    }
    if (cur >= 0 && stage !== 'done') {
      const r = rounds[cur];
      if (stage === 'intro' && now >= r.open) {
        stage = 'open';
        if (r.kind === 'think') {
          showBubble(r);
          subEl.textContent = 'Er nimmt eins von beiden. Wähle so, dass du nicht verlieren kannst!';
          setBtns(true);
        } else {
          setGiantHand(r.sign);
          gHandHolder.scale.setScalar(2.1);
          sfx.go();
          if (me && picks[me][cur] !== EARLY) {
            setBtns(true);
            subEl.textContent = r.kind === 'fast' ? 'Jetzt! Was schlägt das?' : 'Jetzt! Was verliert dagegen?';
          }
        }
      } else if (stage === 'intro' && r.kind !== 'think' && now >= r.at + RPS.intro && me && picks[me][cur] === NONE) {
        setBtns(true);
        btnsEl.classList.add('wait');
      }
      if (stage === 'open' && now >= r.close) {
        btnsEl.classList.remove('wait');
        if (r.kind === 'think') {
          stage = 'pump';
          setBtns(false, me ? picks[me][cur] : NONE);
          subEl.textContent = 'Schnick … Schnack … Schnuck!';
          for (const id of ids) setFigHand(id, 'fist');
          bubble.visible = false;
        } else reveal(cur);
      }
      if (stage === 'pump' && now >= r.reveal) reveal(cur);
      // spät eintreffende Wahl anderer Menschen nachtragen
      if (stage === 'reveal')
        for (const id of ids) {
          if (id === me || botPlans[id]) continue;
          const [p, ms] = pickOf(id, cur);
          if (figs.get(id)!.shown !== p && p >= 0) showResult(id, cur, p, ms);
        }
    }
    if (stage === 'open' && cur >= 0 && rounds[cur].kind !== 'think') btnsEl.classList.remove('wait');
    // Animation
    const pumping = stage === 'pump' && cur >= 0;
    const ph = pumping ? (now - rounds[cur].close) / RPS.pump : 0;
    const bob = pumping ? Math.abs(Math.sin(ph * Math.PI * 3)) * 0.35 : 0;
    gHandHolder.position.y = 2.1 + bob;
    gHandHolder.scale.setScalar(gHandHolder.scale.x + ((stage === 'reveal' || (stage === 'open' && cur >= 0 && rounds[cur].kind !== 'think') ? 2.1 : 1.7) - gHandHolder.scale.x) * Math.min(1, dt * 8));
    for (const f of figs.values()) f.hand.position.y = 1.85 + bob * 0.6;
    if (bubble.visible) bubble.scale.setScalar(Math.min(1.3, bubble.scale.x + dt * 5) * (1 + Math.sin(t * 3) * 0.02));
    giant.position.y = Math.sin(t * 1.6) * 0.05;
    head.rotation.y = Math.sin(t * 0.7) * 0.15;
    for (const e of eyes) e.position.y = 3.1 + (stage === 'reveal' ? 0.03 : 0);
    // HUD
    scoreEl.textContent = me ? `${myTotal()} ${myTotal() === 1 ? 'Punkt' : 'Punkte'}` : '';
  });

  return {
    stop() {
      btnsEl.removeEventListener('pointerdown', onBtn);
      removeEventListener('keydown', onKey);
      st.stop();
    },
    score: () => (me ? totalOf(me, rounds.length) : 0),
    live: () => Object.fromEntries(ids.map((id) => [id, totalOf(id)])),
  };
};
