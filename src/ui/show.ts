import { artImg } from '../art/img';
import { BONUS, bonusPool } from '../core/bonus';
import { TROPHY_PRICE, type GameState } from '../core/types';
import type { Mood, Pose } from '../three/konfetti';
import { $, el, esc, store } from './dom';
import { hash } from './hash';
import { LINES } from './lines';
import { mister } from './mister';
import { sfx } from './sfx';

interface Opts {
  /** Eigene Spieler-Id (null: Fernseher oder Zuschauer) */
  me: string | null;
  /** Läuft von selbst weiter (Fernseher, Zuschauer) */
  auto: boolean;
  done: () => void;
}

const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Bühne mit Vorhang, Scheinwerfern und Holzboden; Platz für Mister Konfetti in .stfig */
export const stageHtml = (inner = '') =>
  `<div class="stage" aria-hidden="true"><i class="spot l"></i><i class="spot r"></i><div class="floor"><i class="pool"></i></div></div>${inner}`;

/**
 * Eröffnung: Mister Konfetti begrüßt alle, erklärt das Spiel in drei Sätzen und zieht die Kategorie
 * des Bonus-Pokals aus dem Hut. Wer die Show schon kennt, bekommt die kurze Fassung.
 */
export class Show {
  private i = -1;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private over = false;
  private steps: { text?: string; mood: Mood; pose: Pose; label: string; kind?: 'wheel' | 'result' }[];

  constructor(
    private root: HTMLElement,
    private s: GameState,
    private o: Opts,
  ) {
    const first = s.order[0];
    const starter = first === o.me ? 'Du fängst' : `${s.players[first]?.name ?? 'Jemand'} fängt`;
    const known = store.get('seenShow', false);
    const last = { text: `Also los! ${starter} an. Ich drücke allen die Daumen. Ich habe ja nur die zwei.`, mood: 'happy' as Mood, pose: 'cheer' as Pose, label: 'Auf geht’s!' };
    const draw = [
      { mood: 'wow' as Mood, pose: 'show' as Pose, label: 'Mal sehen …', kind: 'wheel' as const },
      { mood: 'laugh' as Mood, pose: 'show' as Pose, label: 'Alles klar', kind: 'result' as const },
    ];
    this.steps = known
      ? [{ text: `${LINES.again.t[Math.abs(hash(s.code + s.order.join())) % LINES.again.t.length]} Mal sehen, wofür es heute den Bonus-Pokal gibt.`, mood: 'happy', pose: 'hello', label: 'Hut auf!' }, ...draw, last]
      : [
          { text: 'Willkommen, willkommen! Ich bin Mister Konfetti. Ich habe alles im Griff. Außer mich.', mood: 'happy', pose: 'hello', label: 'Weiter' },
          { text: 'Würfeln, laufen, Minispiel. Wer am Ende die meisten Pokale hat, gewinnt.', mood: 'talk', pose: 'show', label: 'Weiter' },
          { text: `Ein Pokal kostet ${TROPHY_PRICE} Konfetti. Also Teile von mir. Kein Thema.`, mood: 'wink', pose: 'point', label: 'Verstanden' },
          { text: 'Und dann gibt es noch EINEN Bonus-Pokal. Wofür, das entscheidet mein Hut. Bereit?', mood: 'sly', pose: 'mic', label: 'Hut auf!' },
          ...draw,
          last,
        ];
    root.className = 'full showscreen';
    root.innerHTML = `${stageHtml()}
      <div class="showtop"><div class="dots">${this.steps.map(() => '<i></i>').join('')}</div>${o.auto ? '' : '<button class="skipbtn" data-show="skip">Überspringen</button>'}</div>
      <div class="showbody"></div>
      <div class="stfig"></div>
      <div class="showbtn">${o.auto ? '' : '<button class="btn big sun" data-show="next"></button>'}</div>`;
    root.addEventListener('click', this.onClick);
    this.go(0);
  }

  private onClick = (e: Event) => {
    const t = e.target as Element;
    const b = t.closest('[data-show]') as HTMLElement | null;
    if (b?.dataset.show === 'skip') {
      sfx.tap();
      this.finish();
    } else if (b?.dataset.show === 'next') {
      sfx.tap();
      if (!mister.finish()) this.go(this.i + 1);
    } else if (t.closest('.bub')) mister.finish();
  };

  private later(ms: number, fn: () => void) {
    this.timers.push(setTimeout(fn, ms));
  }

  private go(i: number) {
    if (this.over) return;
    if (i >= this.steps.length) return this.finish();
    this.i = i;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    const st = this.steps[i];
    const body = $('.showbody', this.root)!;
    this.root.querySelectorAll('.dots i').forEach((d, k) => {
      d.className = k < i ? 'past' : k === i ? 'now' : '';
    });
    const btn = $<HTMLButtonElement>('.showbtn .btn', this.root);
    if (btn) {
      btn.textContent = st.label;
      btn.disabled = st.kind === 'wheel';
    }
    mister.mount($('.stfig', this.root)!, st.mood, st.pose);
    mister.hop();
    if (st.kind === 'wheel') this.wheel(body);
    else if (st.kind === 'result') {
      const b = BONUS[this.s.bonus!];
      body.innerHTML = `<div class="paper bonuscard pop"><small>Bonus-Pokal in diesem Spiel</small><div class="bonusrow">${artImg('bonus_' + this.s.bonus)}<div><h2>${esc(b.title)}</h2><p>${esc(b.rule)}</p></div></div><p class="quote"></p></div>`;
      sfx.trophy();
      mister.say($('.quote', body)!, b.quip, () => this.auto(2600));
    } else {
      body.innerHTML = '<div class="bub down big"><p class="bubx"></p></div>';
      mister.say($('.bubx', body)!, st.text!, () => this.auto(1500 + st.text!.length * 18));
    }
  }

  private auto(ms: number) {
    if (this.o.auto) this.later(ms, () => this.go(this.i + 1));
  }

  /** Der Hut wählt: Das Licht springt über die Kategorien und wird langsamer */
  private wheel(body: HTMLElement) {
    const ids = bonusPool();
    const pick = Math.max(0, ids.indexOf(this.s.bonus!));
    body.innerHTML = `<div class="paper"><h3>Welcher Bonus-Pokal wird es?</h3><div class="tiles">${ids.map((id) => `<div class="tile">${artImg('bonus_' + id)}<span>${esc(BONUS[id].title)}</span></div>`).join('')}</div></div>`;
    const tiles = [...body.querySelectorAll('.tile')];
    if (calm()) return this.later(900, () => this.go(this.i + 1));
    const total = ids.length * 3 + pick;
    let n = 0;
    const step = () => {
      tiles.forEach((t, k) => t.classList.toggle('hot', k === n % ids.length));
      sfx.tap();
      if (n >= total) return this.later(900, () => this.go(this.i + 1));
      n++;
      this.later(60 + Math.pow(n / total, 3) * 340, step);
    };
    step();
  }

  private finish() {
    if (this.over) return;
    this.over = true;
    this.timers.forEach(clearTimeout);
    store.set('seenShow', true);
    mister.stopTalk();
    // Andere schauen noch: warten, bis alle so weit sind
    const body = $('.showbody', this.root);
    if (body) body.innerHTML = '<div class="bub down big"><p>Gleich geht es los!</p></div><p class="showwait"></p>';
    $('.showbtn', this.root)!.innerHTML = '';
    $('.skipbtn', this.root)?.remove();
    this.waiting(this.s);
    // Zuletzt: Allein wechselt das Spiel sofort zum Brett und baut diese Seite ab
    this.o.done();
  }

  /** Wer schaut noch zu? */
  waiting(s: GameState) {
    this.s = s;
    const w = $('.showwait', this.root);
    if (!w || s.phase.k !== 'show') return;
    const ok = s.phase.ok ?? [];
    const names = Object.values(s.players).filter((p) => !p.bot && p.connected && !ok.includes(p.id) && p.id !== this.o.me);
    w.textContent = names.length ? `Warte auf ${names.map((p) => p.name).join(', ')}` : '';
  }

  destroy() {
    this.over = true;
    this.timers.forEach(clearTimeout);
    this.root.removeEventListener('click', this.onClick);
    mister.stopTalk();
  }
}

/** Kleiner Hinweis auf dem Controller-Handy, während der Fernseher die Show zeigt */
export function showOnTv(root: HTMLElement) {
  root.className = 'full showscreen';
  root.innerHTML = `${stageHtml()}<div class="showtop"></div><div class="showbody"><div class="bub down big"><p>Schaut auf den großen Bildschirm! Da stehe ich. Ich winke gerade.</p></div></div><div class="stfig"></div><div class="showbtn"><button class="btn paper" data-act="ok">Überspringen</button></div>`;
  mister.mount($('.stfig', root)!, 'happy', 'hello');
}

export const rain = (n = 40) =>
  el(
    'div',
    'rain',
    Array.from({ length: n }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f', '#9b5de5', '#ff9a3c'][i % 6]};animation-delay:-${((i * 53) % 60) / 10}s;animation-duration:${5 + ((i * 29) % 30) / 10}s"></i>`).join(''),
  );
