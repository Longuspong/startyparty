import type { Mood, Pose } from '../three/konfetti';
import { el } from './dom';
import { LinePicker, RARE, getTalk, type Occasion } from './lines';
import { mister } from './mister';

export interface Fact {
  title: string;
  text?: string;
  mood?: Mood;
  pose?: Pose;
  tone?: 'blue' | 'red' | 'green' | 'sun' | 'violet';
}

/** Zahl aus Text: Alle Geräte ziehen damit denselben Spruch */
export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Mister Konfetti auf dem Brett: kommt mit seiner Sprechblase von links herein.
 * Ansagen (was gerade passiert) bleiben stehen, solange es passiert. Sprüche verschwinden von selbst.
 */
export class Moderator {
  el = el('div', 'mk');
  readonly lines = new LinePicker();
  private fig = el('div', 'mkfig');
  private bub = el('div', 'bub');
  private title = el('b', 'bubt');
  private text = el('p', 'bubx');
  private key = '';
  private hideT: ReturnType<typeof setTimeout> | null = null;
  private lastQuip = -1e9;

  constructor() {
    this.bub.append(this.title, this.text);
    this.el.append(this.fig, this.bub);
    this.bub.addEventListener('click', () => {
      if (!mister.finish() && !this.key) this.hide();
    });
  }

  private show(title: string, text: string, tone: string, mood: Mood, pose: Pose) {
    if (this.hideT) clearTimeout(this.hideT);
    this.hideT = null;
    this.title.textContent = title;
    this.title.hidden = !title;
    this.text.hidden = !text;
    this.el.dataset.tone = tone;
    if (!this.el.classList.contains('on')) {
      this.el.classList.add('on');
      this.el.style.animation = 'none';
      void this.el.offsetWidth;
      this.el.style.animation = '';
    }
    mister.mount(this.fig, mood, pose);
    if (text) mister.say(this.text, text);
    else mister.stopTalk();
  }

  /** Ansage: bleibt, bis eine andere kommt oder fact(null) */
  fact(f: Fact | null, key = f ? f.title + (f.text ?? '') : '') {
    if (key === this.key) return;
    this.key = key;
    if (!f) {
      this.hide();
      return;
    }
    this.show(f.title, f.text ?? '', f.tone ?? 'sun', f.mood ?? 'talk', f.pose ?? 'show');
  }

  /** Spruch, wenn gerade keine Ansage steht. Nicht zu oft, und je nach Einstellung seltener oder gar nicht. */
  quip(o: Occasion, seed: number, name = ''): boolean {
    const talk = getTalk();
    const now = performance.now();
    if (this.key || talk === 'stumm' || (talk === 'wenig' && !RARE.includes(o)) || (!RARE.includes(o) && now - this.lastQuip < 7000)) return false;
    const l = this.lines.pick(o, seed, name);
    if (!l) return false;
    this.lastQuip = now;
    this.show('', l.text, '', l.mood, l.pose);
    this.hideT = setTimeout(() => this.hide(), 2600 + l.text.length * 70);
    return true;
  }

  hide() {
    this.key = '';
    if (this.hideT) clearTimeout(this.hideT);
    this.hideT = null;
    this.el.classList.remove('on');
    // erst hinausgleiten lassen
    this.hideT = setTimeout(() => mister.leave(this.fig), 400);
  }

  destroy() {
    if (this.hideT) clearTimeout(this.hideT);
    mister.leave(this.fig);
    this.el.remove();
  }
}
