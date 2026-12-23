import * as THREE from 'three';
import { artUrl } from '../art/img';
import { Konfetti, type Mood, type Pose } from '../three/konfetti';
import { getTalk } from './lines';
import { sfx } from './sfx';

const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Mister Konfetti auf der Oberfläche: eine einzige kleine 3D-Bühne mit durchsichtigem Hintergrund,
 * die in das Element wandert, in dem er gerade gebraucht wird. Gezeichnet wird nur, solange man ihn sieht.
 */
class Mister {
  private r: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  private fig: Konfetti | null = null;
  private img: HTMLImageElement | null = null;
  private raf = 0;
  private last = 0;
  private t = 0;
  private skip = false;
  private size = '';
  private talkT: ReturnType<typeof setInterval> | null = null;
  private finishTalk: (() => void) | null = null;

  private build() {
    if (this.r || this.img) return;
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      r.setClearColor(0, 0);
      r.domElement.className = 'mkcanvas';
      r.domElement.setAttribute('role', 'img');
      r.domElement.setAttribute('aria-label', 'Mister Konfetti');
      r.domElement.addEventListener('webglcontextlost', (e) => {
        // Handy hat zu wenig Speicher: Standbild statt Figur, das Spiel läuft weiter
        e.preventDefault();
        const at = r.domElement.parentElement;
        this.fallback();
        at?.append(this.img!);
        r.domElement.remove();
      });
      this.r = r;
      this.fig = new Konfetti();
      this.scene.add(this.fig.group, new THREE.HemisphereLight('#f3f6ff', '#d9b59a', 2.1));
      const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
      sun.position.set(-3, 5, 6);
      const rim = new THREE.DirectionalLight('#cfe0ff', 1);
      rim.position.set(4, 3, -4);
      this.scene.add(sun, rim);
      this.cam.position.set(0, 1.35, 7.1);
      this.cam.lookAt(0, 1.18, 0);
    } catch {
      this.fallback();
    }
  }

  private fallback() {
    this.r = null;
    this.fig = null;
    this.img = Object.assign(document.createElement('img'), { src: artUrl('konfetti'), className: 'mkcanvas', alt: 'Mister Konfetti' });
  }

  private get el(): HTMLElement | null {
    return this.r?.domElement ?? this.img;
  }

  /** In dieses Element stellen (nimmt ihn, falls nötig, woanders weg) */
  mount(parent: HTMLElement, mood: Mood = 'happy', pose: Pose = 'hello') {
    this.build();
    const el = this.el!;
    if (el.parentElement !== parent) parent.append(el);
    this.set(mood, pose);
    if (this.fig && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  set(mood: Mood, pose?: Pose) {
    if (!this.fig) return;
    if (this.fig.mood !== mood || (pose && this.fig.pose !== pose)) this.fig.hop();
    this.fig.mood = mood;
    if (pose) this.fig.pose = pose;
  }

  hop() {
    this.fig?.hop();
  }

  /** Wegnehmen, aber nur, wenn er gerade dort steht */
  leave(parent: Element) {
    if (!this.el || !parent.contains(this.el)) return;
    this.stopTalk();
    this.el.remove();
  }

  private frame = (now: number) => {
    this.raf = 0;
    const el = this.r?.domElement;
    if (!el?.isConnected || !this.fig || !this.r) return;
    this.raf = requestAnimationFrame(this.frame);
    // Klein neben dem Brett reicht die halbe Bildrate, das Brett braucht die Zeit
    const box = el.parentElement!;
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h) return;
    this.skip = !this.skip;
    if (w < 170 && this.skip) return;
    const dt = Math.min(0.06, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    const key = `${w}x${h}`;
    if (key !== this.size) {
      this.size = key;
      this.r.setPixelRatio(Math.min(devicePixelRatio, 2, 900 / Math.max(w, h)));
      this.r.setSize(w, h, false);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
    }
    this.fig.update(dt, this.t);
    this.r.render(this.scene, this.cam);
  };

  /**
   * Text Buchstabe für Buchstabe in die Blase schreiben, dazu Gebrabbel und Mundbewegung.
   * Der Platz für den ganzen Text ist von Anfang an da, damit nichts springt.
   */
  say(bubble: HTMLElement, text: string, done?: () => void) {
    this.stopTalk();
    const end = () => {
      if (this.talkT) clearInterval(this.talkT);
      this.talkT = null;
      this.finishTalk = null;
      if (this.fig) this.fig.talking = false;
      bubble.textContent = text;
      done?.();
    };
    if (calm()) return end();
    const a = document.createElement('span');
    const b = document.createElement('span');
    b.className = 'unsaid';
    b.setAttribute('aria-hidden', 'true');
    bubble.replaceChildren(a, b);
    if (this.fig) this.fig.talking = true;
    const quiet = getTalk() === 'stumm';
    let i = 0;
    this.finishTalk = end;
    this.talkT = setInterval(() => {
      if (!bubble.isConnected) return this.stopTalk();
      i += 1;
      a.textContent = text.slice(0, i);
      b.textContent = text.slice(i);
      const ch = text[i - 1];
      // Satzzeichen machen eine Pause, sonst brabbelt er bei jedem dritten Buchstaben
      const letter = !!ch && /[a-zäöüß0-9]/i.test(ch);
      if (this.fig) this.fig.talking = letter || ch === ' ';
      if (letter && i % 3 === 1 && !quiet) sfx.babble(ch);
      if (i >= text.length) end();
    }, 30);
  }

  /** Redet gerade noch? Dann Text sofort fertig zeigen */
  finish(): boolean {
    if (!this.finishTalk) return false;
    this.finishTalk();
    return true;
  }

  stopTalk() {
    if (this.talkT) clearInterval(this.talkT);
    this.talkT = null;
    this.finishTalk = null;
    if (this.fig) this.fig.talking = false;
  }
}

export const mister = new Mister();
