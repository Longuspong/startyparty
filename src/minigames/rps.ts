import * as THREE from 'three';
import { CHAR_BY_ID } from '../core/chars';
import type { CharId } from '../core/types';
import { mesh, textSprite } from '../three/world';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { side } from './backdrop';
import { figure } from './kit3d';
import { Particles, Stage3D } from './stage3d';
import { FAUSTUS, NONE, RPS, SIGN_EMOJI, SIGN_NAMES, botPicks, duelScore, pairsOf, roundResult, roundTimes, rpsEnd, type Sign } from './rpsPlan';
import type { MgStart } from './types';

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

/** Kleiner Steinriese für Übrige (ungerade Spielerzahl) */
const miniGolem = () => {
  const g = new THREE.Group();
  const b = mesh(new THREE.DodecahedronGeometry(0.45, 0), '#9aa0b5');
  b.position.y = 0.5;
  const h = mesh(new THREE.DodecahedronGeometry(0.3, 0), '#a9aec1');
  h.position.y = 1.1;
  g.add(b, h);
  for (const x of [-0.11, 0.11]) {
    const e = mesh(new THREE.SphereGeometry(0.06, 8, 6), '#ffffff', false);
    e.position.set(x, 1.15, 0.26);
    g.add(e);
  }
  return g;
};

/**
 * Schnick-Schnack: klassisches Schere-Stein-Papier-Duell, 1 gegen 1, Best of 3.
 * Beide wählen gleichzeitig, solange der Countdown läuft. Danach steht das Zeichen fest,
 * „Schnick, Schnack, Schnuck!“, und beide zeigen.
 * Wer zuerst 2 Runden gewinnt, gewinnt das Duell.
 */
export const rps: MgStart = (ctx) => {
  const ids = ctx.teams.flat();
  const pup = ctx.watch;
  const me = pup ? '' : ctx.me;
  const t0 = ctx.start ?? performance.now();
  const gms = () => performance.now() - t0;
  const pairs = pairsOf(ctx.teams);
  // eigenes Duell zuerst, eigene Figur links
  const ordered = pairs
    .map((p) => (p[1] === me ? ([p[1], p[0]] as [string, string]) : p))
    .sort((a, b) => (a[0] === me ? -1 : b[0] === me ? 1 : 0));
  const isBot = (id: string) => id === FAUSTUS || !!ctx.players[id]?.bot || (ctx.bots?.[id] !== undefined && !ctx.players[id]);
  const fixed: Record<string, Sign[]> = {};
  for (const id of [...ids, FAUSTUS]) if (id !== me && isBot(id)) fixed[id] = botPicks(ctx.seed, id);
  const myPicks: number[] = Array(RPS.rounds).fill(NONE);
  let myLocked = 0;
  const nameOf = (id: string) => (id === FAUSTUS ? 'Faustus' : id === me ? 'Du' : (ctx.players[id]?.name ?? '?'));

  /** Zeichen in Runde k, oder undefined = (noch) unbekannt */
  const pickOf = (id: string, k: number): number | undefined => {
    // Erst wenn beide zeigen: Die Zeichen kommen schon beim Festlegen an, sonst verrät der Punktestand den Sieger
    if (gms() < roundTimes(k).close) return undefined;
    if (id === me) return myLocked > k ? myPicks[k] : undefined;
    if (fixed[id]) return fixed[id][k];
    const m = ctx.mirror.get(id)?.d as { p?: number[]; n?: number } | undefined;
    if (m && (m.n ?? 0) > k) return m.p?.[k] ?? NONE;
    // wer nach langer Zeit nichts geschickt hat, hat nichts gewählt
    return gms() > roundTimes(k).end + 6000 ? NONE : undefined;
  };
  const known = (id: string) => Array.from({ length: RPS.rounds }, (_, k) => pickOf(id, k));
  const tally = (a: string, b: string) => {
    let w = 0;
    let l = 0;
    /** Runde, in der das Duell entschieden wurde (-1 = noch offen) */
    let done = -1;
    for (let k = 0; k < RPS.rounds; k++) {
      const x = pickOf(a, k);
      const y = pickOf(b, k);
      if (x === undefined || y === undefined) break;
      const r = roundResult(x, y);
      if (r > 0) w++;
      else if (r < 0) l++;
      if (w >= RPS.need || l >= RPS.need) {
        done = k;
        break;
      }
    }
    return { w, l, done };
  };
  const send = (force: boolean) => {
    if (!me) return;
    const opp = ordered[0][1];
    ctx.mirror.send({ sc: tally(me, opp).w, p: myPicks, n: myLocked }, force);
  };

  // ---------- Szene ----------
  const st = new Stage3D(ctx.root, { bg: '#b9e3f7', shadow: 9, fov: 40 });
  const sc = st.scene;
  side(st, 'zelt', { back: 0.5, tall: 11, front: 2.6 });
  const fx = new Particles();
  sc.add(fx.group);
  const SP = 4.6;
  type Side = { id: string; g: THREE.Group; home: THREE.Vector3; hand: THREE.Group; color: string; shown: string; tag: THREE.Sprite | null; jump: number };
  type Duel = { a: Side; b: Side; x: number; score: THREE.Sprite | null; scoreText: string; rev: number };
  const duels: Duel[] = ordered.map((p, j) => {
    // Zuschauer: alle nebeneinander; Handy: eigenes Duell in der Mitte, die anderen links/rechts daneben
    const x = pup ? (j - (ordered.length - 1) / 2) * SP : j === 0 ? 0 : (j % 2 ? 1 : -1) * Math.ceil(j / 2) * SP;
    const mk = (id: string, side: -1 | 1): Side => {
      let g: THREE.Group;
      let color = '#b4b9ca';
      if (id === FAUSTUS) g = miniGolem();
      else {
        const f = figure((ctx.players[id]?.char ?? 'fox') as CharId, id === me ? 0.95 : 0.85);
        g = f.g;
        color = CHAR_BY_ID[(ctx.players[id]?.char ?? 'fox') as CharId]?.color ?? '#ffffff';
      }
      const home = new THREE.Vector3(x + side * 1.05, 0, 0);
      g.position.copy(home);
      // schauen sich an, leicht zur Kamera gedreht
      g.rotation.y = side < 0 ? Math.PI / 2 - 0.45 : -Math.PI / 2 + 0.45;
      sc.add(g);
      const name = textSprite(id === me ? 'DU' : nameOf(id), { size: 44, bg: id === me ? '#ffd166' : '#ffffff', scale: 0.36 });
      name.position.set(home.x, 0.12, 0.75);
      sc.add(name);
      const hand = new THREE.Group();
      hand.position.set(x + side * 0.85, 1.95, 0.3);
      hand.scale.setScalar(0.9);
      sc.add(hand);
      return { id, g, home, hand, color, shown: '', tag: null, jump: 0 };
    };
    const stump = mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.5, 8), '#a8743f');
    stump.position.set(x, 0.25, 0);
    sc.add(stump);
    return { a: mk(p[0], -1), b: mk(p[1], 1), x, score: null, scoreText: '', rev: -1 };
  });
  const setHand = (s: Side, k: number | 'fist' | null) => {
    const key = String(k);
    if (s.shown === key) return;
    s.shown = key;
    s.hand.clear();
    if (k === null || (typeof k === 'number' && k < 0)) return;
    const h = makeHand(k as Sign | 'fist', s.color);
    // Hand zeigt zur Mitte hin
    h.rotation.z = s.home.x < s.hand.position.x ? -0.25 : 0.25;
    s.hand.add(h);
  };
  const setTag = (s: Side, text: string | null, bg = '#ffffff') => {
    if (s.tag) sc.remove(s.tag);
    s.tag = null;
    if (text === null) return;
    s.tag = textSprite(text, { size: 50, bg, scale: 0.4 });
    s.tag.position.set(s.hand.position.x, 3.15, 0.3);
    sc.add(s.tag);
  };
  const setScore = (d: Duel, text: string) => {
    if (d.scoreText === text) return;
    d.scoreText = text;
    if (d.score) sc.remove(d.score);
    d.score = textSprite(text, { size: 56, bg: '#1d1b26', color: '#ffffff', scale: 0.42 });
    d.score.position.set(d.x, 1.0, 0.1);
    sc.add(d.score);
  };

  st.fit((aspect) => {
    // quer stehen die Knöpfe mitten im Bild: Figuren kleiner und darüber
    const wide = aspect > 1 && !pup;
    const w = pup ? ordered.length * SP + 0.6 : SP + 0.8;
    const d = st.fitDistance(w, wide ? 7.4 : 4.2);
    st.camera.position.set(0, 2.2 + d * 0.18, d + 0.6);
    st.camera.lookAt(0, wide ? -0.35 : 1.35, 0);
  });

  // ---------- HUD ----------
  st.hud.innerHTML = `<div class="hudtitle" data-title></div><div class="hudrow" style="justify-content:center;align-self:start;margin-top:6px"><span class="hudpill" data-score></span></div><div class="hudbottom"><div class="hudbig" data-chant style="font-size:clamp(30px,9vw,52px)"></div><div class="rpsbar" style="visibility:hidden"><i data-timer></i></div><div class="hudsub" data-sub></div><div class="rpsbtns" data-btns>${[0, 1, 2]
    .map((s) => `<button class="rpsbtn" data-s="${s}"><b>${SIGN_EMOJI[s]}</b><span>${SIGN_NAMES[s]}</span></button>`)
    .join('')}</div></div>`;
  const q = (k: string) => st.hud.querySelector<HTMLElement>(`[data-${k}]`)!;
  const titleEl = q('title');
  const scoreEl = q('score');
  const chantEl = q('chant');
  const subEl = q('sub');
  const btnsEl = q('btns');
  const timerEl = q('timer');
  const btns = [...btnsEl.querySelectorAll<HTMLButtonElement>('.rpsbtn')];
  if (!me) btnsEl.style.display = 'none';
  const setBtns = (on: boolean, sel = NONE) => {
    btnsEl.classList.toggle('off', !on);
    btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
  };
  setBtns(false);

  let cur = -1;
  let revealed = -1;
  let finished = false;
  const choose = (s: number) => {
    if (!me || cur < 0 || myLocked > cur || finished) return;
    const { open, lock } = roundTimes(cur);
    const now = gms();
    // Die Knöpfe gehen kurz vor dem Rundenstart an: ab da zählt jedes Tippen
    if (now < open - 450 || now >= lock) return;
    myPicks[cur] = s;
    setBtns(true, s);
    sfx.tap();
    vibrate(12);
  };
  const onBtn = (e: Event) => {
    const b = (e.target as Element).closest('.rpsbtn') as HTMLElement | null;
    if (!b) return;
    e.preventDefault();
    choose(Number(b.dataset.s));
  };
  btnsEl.addEventListener('pointerdown', onBtn);
  const onKey = (e: KeyboardEvent) => {
    const k = ({ '1': 0, '2': 1, '3': 2 } as Record<string, number>)[e.key];
    if (k !== undefined) choose(k);
  };
  if (me) addEventListener('keydown', onKey);

  const finalScore = () => {
    if (!me) return 0;
    const opp = ordered[0][1];
    const o = known(opp).map((x) => x ?? NONE);
    return duelScore(myPicks, o).score;
  };

  st.start((dt) => {
    fx.update(dt);
    const now = gms();
    // aktuelle Runde
    let k = -1;
    for (let i = 0; i < RPS.rounds; i++) if (now >= roundTimes(i).open - 400) k = i;
    if (k !== cur && k >= 0 && !finished && !duels.every((d) => tally(d.a.id, d.b.id).done >= 0)) {
      cur = k;
      titleEl.textContent = `Runde ${k + 1} · wer zuerst 2 gewinnt`;
      if (me) {
        setBtns(true, NONE);
        subEl.textContent = 'Wähle dein Zeichen! Bis der Balken leer ist, kannst du noch wechseln.';
      } else subEl.textContent = '';
      for (const d of duels)
        for (const s of [d.a, d.b]) {
          setHand(s, 'fist');
          setTag(s, null);
        }
    }
    if (cur >= 0 && !finished) {
      const { open, lock, close } = roundTimes(cur);
      // Erst der Countdown zum Wählen, dann Schnick … Schnack … Schnuck!
      const left = close - now;
      const third = RPS.chant / 3;
      if (now < lock) {
        const sec = Math.ceil((lock - Math.max(now, open)) / 1000);
        chantEl.textContent = `${sec}`;
        chantEl.classList.add('rpstime');
        chantEl.classList.toggle('hurry', sec <= 3);
        timerEl.style.transform = `scaleX(${Math.max(0, Math.min(1, (lock - now) / RPS.choose))})`;
        timerEl.parentElement!.style.visibility = 'visible';
      } else {
        chantEl.classList.remove('rpstime', 'hurry');
        timerEl.parentElement!.style.visibility = 'hidden';
        chantEl.textContent = left <= 0 ? '' : left > third * 2 ? 'Schnick …' : left > third ? 'Schnack …' : 'Schnuck!';
      }
      if (me && myLocked <= cur && now >= lock) {
        // festlegen und verschicken
        myLocked = cur + 1;
        setBtns(false, myPicks[cur]);
        subEl.textContent = myPicks[cur] >= 0 ? `Du zeigst ${SIGN_NAMES[myPicks[cur]]}!` : 'Nichts gewählt!';
        send(true);
      }
      // Zeigen, sobald beide Zeichen bekannt sind
      if (now >= close) {
        for (const d of duels) {
          const x = pickOf(d.a.id, cur);
          const y = pickOf(d.b.id, cur);
          setHand(d.a, x === undefined ? 'fist' : x);
          setHand(d.b, y === undefined ? 'fist' : y);
          if (x === undefined || y === undefined) {
            if (!d.a.tag && x === undefined) setTag(d.a, '…');
            if (!d.b.tag && y === undefined) setTag(d.b, '…');
            continue;
          }
          const r = roundResult(x, y);
          if (d.rev === cur) continue;
          d.rev = cur;
          setTag(d.a, r > 0 ? 'Sieg!' : r === 0 ? 'gleich' : x < 0 ? 'nichts' : null, r > 0 ? '#2bd46f' : '#ffffff');
          setTag(d.b, r < 0 ? 'Sieg!' : r === 0 ? 'gleich' : y < 0 ? 'nichts' : null, r < 0 ? '#2bd46f' : '#ffffff');
          if (r > 0) d.a.jump = 0.8;
          if (r < 0) d.b.jump = 0.8;
          // eigenes Duell: Ton und Text
          if (d === duels[0] && me && revealed < cur) {
            revealed = cur;
            if (r > 0) {
              sfx.good();
              fx.burst(d.a.hand.position.clone(), ['#ffd166', '#ffffff', '#2bd46f'], 16, 2.5, 5);
            } else if (r < 0) sfx.bad();
            else sfx.plus();
            subEl.textContent =
              x < 0 && y < 0 ? 'Keiner hat gewählt – unentschieden' : x < 0 ? 'Nichts gewählt – Runde verloren!' : y < 0 ? `${nameOf(d.b.id)} hat nichts gewählt – Punkt für dich!` : r > 0 ? `${SIGN_NAMES[x]} schlägt ${SIGN_NAMES[y]} – Punkt für dich!` : r < 0 ? `${SIGN_NAMES[y]} schlägt ${SIGN_NAMES[x]} – Punkt für ${nameOf(d.b.id)}` : 'Gleiches Zeichen – unentschieden';
          }
        }
      }
    }
    // Spielstände
    for (const d of duels) {
      const { w, l } = tally(d.a.id, d.b.id);
      setScore(d, `${w} : ${l}`);
    }
    if (me) {
      const d = duels[0];
      const { w, l } = tally(me, d.b.id);
      scoreEl.textContent = `Du ${w} : ${l} ${nameOf(d.b.id)}`;
    } else scoreEl.textContent = '';
    // Ende: sobald jemand 2 Runden gewonnen hat (nach dem Zeigen), spätestens nach der letzten Runde
    if (!finished) {
      const decided = duels.every((d) => {
        const t = tally(d.a.id, d.b.id);
        return t.done >= 0 && now >= roundTimes(t.done).end;
      });
      const allKnown = duels.every((d) => known(d.a.id).every((v) => v !== undefined) && known(d.b.id).every((v) => v !== undefined));
      if (decided || (now >= rpsEnd() && (allKnown || now > rpsEnd() + 6000))) {
        finished = true;
        chantEl.textContent = '';
        titleEl.textContent = 'Duell vorbei!';
        const texts = duels.map((d) => {
          const { w, l } = tally(d.a.id, d.b.id);
          return w === l ? `${nameOf(d.a.id)} und ${nameOf(d.b.id)}: unentschieden` : `${nameOf(w > l ? d.a.id : d.b.id)} ${w > l && d.a.id === me ? 'gewinnst' : 'gewinnt'} ${Math.max(w, l)}:${Math.min(w, l)}`;
        });
        subEl.textContent = texts.join(' · ');
        setBtns(false);
        if (me) {
          const s = finalScore();
          if (s === 2) sfx.win();
          send(true);
          ctx.finish(s);
        }
      }
    }
    // Animation
    const pump = cur >= 0 && now < roundTimes(cur).close && now >= roundTimes(cur).lock;
    const bob = pump ? Math.abs(Math.sin(((roundTimes(cur).close - now) / (RPS.chant / 3)) * Math.PI)) * 0.3 : 0;
    for (const d of duels)
      for (const s of [d.a, d.b]) {
        s.hand.position.y = 1.95 + bob;
        s.jump = Math.max(0, s.jump - dt);
        s.g.position.y = s.jump > 0 ? Math.abs(Math.sin(s.jump * 12)) * 0.25 : 0;
      }
  });

  return {
    stop() {
      btnsEl.removeEventListener('pointerdown', onBtn);
      removeEventListener('keydown', onKey);
      st.stop();
    },
    score: finalScore,
    live: () => {
      const out: Record<string, number> = {};
      for (const d of duels) {
        const { w, l } = tally(d.a.id, d.b.id);
        if (d.a.id !== FAUSTUS) out[d.a.id] = w;
        if (d.b.id !== FAUSTUS) out[d.b.id] = l;
      }
      return out;
    },
  };
};
