import * as THREE from 'three';
import { BOARD, reach } from '../core/board';
import type { GameState, SpaceType } from '../core/types';
import type { Particles } from '../minigames/stage3d';
import { hash } from '../ui/hash';
import { sfx } from '../ui/sfx';
import { buildDie, dieFaceNormal } from './pieces';
import { textSprite } from './world';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** So hoch über den Füßen liegt der Würfel auf dem Kopf */
const HEAD = 2.02;
const HOLD = 2.45;
/** Flugbahn in Sekunden: hoch, erster Aufprall auf dem Kopf, zwei kleinere Hüpfer */
const FLY = [0.82, 1.16, 1.38];
/** Kippeln vor dem Umfallen */
const TEASE = 0.62;

const CHIP: Partial<Record<SpaceType, string>> = { minus: '#ff9db0', plus: '#a9cdff', event: '#a6ecc6', item: '#d9bcff', duel: '#ffc07a' };
const chips = new Map<string, THREE.Sprite>();
/** Zahlenschild über einem Feld; Kopien teilen sich das Bild */
function chip(text: string, bg: string) {
  const key = text + bg;
  if (!chips.has(key)) chips.set(key, textSprite(text, { bg, size: 56, scale: 0.6 }));
  return chips.get(key)!.clone();
}

type Roll = Extract<GameState['phase'], { k: 'turn' | 'roll' }>;

/**
 * Der Wurf: Wer dran ist, schüttelt den Würfel über dem Kopf und wirft ihn hoch. Er springt der Figur auf den Kopf,
 * kippelt manchmal auf der Kante und bleibt dann liegen. Über den Feldern davor stehen die Zahlen, die dorthin führen.
 */
export class DiceShow {
  private dice: THREE.Group[] = [];
  private key = '';
  private mode: 'off' | 'shake' | 'fly' | 'rest' = 'off';
  private since = 0;
  private power = 0.4;
  private spin: THREE.Vector3[] = [];
  private to: THREE.Quaternion[] = [];
  private tease: THREE.Quaternion[] | null = null;
  private vals: number[] = [];
  private bounces = 0;
  private tick = 0;
  private marks = new THREE.Group();
  private markKey = '';
  private num: THREE.Sprite | null = null;
  /** Stauchung der Figur beim Aufprall (1 = keine) */
  squash = 1;
  /** Zittern der Figur beim Schütteln */
  wiggle = 0;

  constructor(
    private scene: THREE.Scene,
    private fx: Particles,
  ) {
    scene.add(this.marks);
  }

  get active() {
    return this.mode !== 'off' || !!this.markKey;
  }

  /** Wird gerade geschüttelt oder geworfen? Dann geht die Kamera nah ran. */
  get close() {
    return this.mode === 'shake' || this.mode === 'fly' || (this.mode === 'rest' && !this.num);
  }

  update(s: GameState, color: string, now: number) {
    const ph = s.phase;
    const on = ph.k === 'roll' || (ph.k === 'turn' && !!ph.shake);
    if (on) {
      const p = ph as Roll;
      const key = `${p.pid}|${p.dice}|${p.max}|${s.round}`;
      if (key !== this.key || this.mode === 'off') {
        this.clear();
        this.key = key;
        this.dice = Array.from({ length: p.dice }, () => buildDie(p.max, color));
        this.spin = this.dice.map((_, i) => new THREE.Vector3(9 + i, 7 - i * 2, 3));
        this.dice.forEach((d) => this.scene.add(d));
        this.go('shake', now);
      }
      if (ph.k === 'roll') {
        if (this.mode === 'shake') {
          this.power = ph.power ?? 0.4;
          this.bounces = 0;
          this.go('fly', now);
        }
        if (ph.value !== null && !this.vals.length) {
          const a = Math.ceil(ph.value / 2);
          this.vals = ph.dice === 2 ? [a, ph.value - a] : [ph.value];
          this.teaseWith(s, ph);
        }
      }
    } else if (this.mode !== 'off') this.clear();
    this.showReach(s);
  }

  private go(mode: typeof this.mode, now: number) {
    this.mode = mode;
    this.since = now;
  }

  private teaseVal = 0;
  /** Spannung nur, wenn es um etwas geht (oder ab und zu): Der Würfel kippelt erst auf der Nachbarzahl */
  private teaseWith(s: GameState, ph: Extract<Roll, { k: 'roll' }>) {
    this.teaseVal = 0;
    if (ph.dice !== 1 || ph.value === null) return;
    const v = ph.value;
    const cup = s.trophyBack ? undefined : reach(BOARD, s.players[ph.pid].pos, ph.max).find((r) => r.id === s.trophyAt)?.n;
    if (cup) this.teaseVal = v >= cup ? cup - 1 : cup;
    else if (hash(`${s.code}${s.round}${ph.pid}${v}`) % 3 === 0) this.teaseVal = v === ph.max ? v - 1 : v + 1;
    if (this.teaseVal === v) this.teaseVal = 0;
  }

  /** Zahlen über den Feldern vor der Figur; nach dem Wurf bleibt nur das Ziel */
  private showReach(s: GameState) {
    const ph = s.phase;
    const on = (ph.k === 'turn' || ph.k === 'roll') && !!s.players[ph.pid];
    const key = on ? `${ph.pid}|${s.players[ph.pid].pos}|${ph.dice}|${ph.max}|${s.trophyAt}|${s.trophyBack ?? ''}` : '';
    if (key !== this.markKey) {
      this.markKey = key;
      this.marks.clear();
      if (on)
        for (const r of reach(BOARD, s.players[ph.pid].pos, ph.max * ph.dice)) {
          if (r.n < ph.dice) continue;
          const cup = r.id === s.trophyAt && !s.trophyBack;
          const g = chip(cup ? `${r.n} Pokal!` : String(r.n), cup ? '#ffd166' : (CHIP[BOARD.spaces[r.id].type] ?? '#fffaf0'));
          const taken = Object.values(s.players).some((p) => p.pos === r.id);
          g.userData = { n: r.n, id: r.id, w: g.scale.x, h: g.scale.y, up: cup ? 2.1 : taken ? 2 : 0.95, k: 0 };
          this.marks.add(g);
        }
    }
    this.marks.userData.hit = ph.k === 'roll' ? ph.value : null;
  }

  /** Felder, zu denen der nächste Wurf führen kann (nach dem Wurf nur das Ziel) */
  get goals(): number[] {
    const hit = this.marks.userData.hit as number | null | undefined;
    return this.marks.children.filter((m) => (hit ? m.userData.n === hit : m.userData.n <= 6)).map((m) => m.userData.id as number);
  }

  frame(dt: number, now: number, at: THREE.Vector3 | null, camera: THREE.Camera, spaceAt: (id: number) => THREE.Vector3) {
    this.squash = 1;
    this.wiggle = 0;
    const e = (now - this.since) / 1000;
    const settled = this.mode === 'rest' && !!this.num;
    // Zahlenschilder poppen nacheinander auf
    this.marks.children.forEach((m, i) => {
      const u = m.userData;
      const hit = settled ? (this.marks.userData.hit as number) : 0;
      const want = hit ? (u.n === hit ? 1.45 + Math.sin(now / 130) * 0.12 : 0) : 1;
      u.k += (want - u.k) * (1 - Math.exp(-dt * (hit ? 10 : Math.max(2, 9 - i))));
      m.scale.set(u.w * u.k, u.h * u.k, 1);
      m.position.copy(spaceAt(u.id)).setY(spaceAt(u.id).y + u.up);
    });
    if (this.mode === 'off' || !at) return;
    if (this.mode === 'shake') {
      const p = clamp01(e / 1.3);
      this.wiggle = 0.3 + p * 0.7;
      if (now > this.tick) {
        this.tick = now + 150 - p * 85;
        sfx.rattle(p);
      }
      this.dice.forEach((d, i) => {
        const a = 0.05 + p * 0.2;
        d.position.set(at.x + this.off(i) + Math.sin(now / 23 + i) * a, at.y + HOLD + Math.sin(now / 17 + i * 2) * a * 0.7, at.z + Math.cos(now / 29) * a * 0.5);
        d.rotation.x += dt * (6 + p * 16);
        d.rotation.y += dt * (5 + p * 13);
        d.scale.setScalar(Math.min(1, 0.3 + e * 5) * (1 + p * 0.14));
      });
      return;
    }
    if (this.mode === 'fly') {
      const top = 1.5 + this.power * 2.4;
      const hop = e < FLY[0] ? 0 : e < FLY[1] ? 1 : e < FLY[2] ? 2 : 3;
      let y = HEAD;
      if (hop === 0) {
        const u = e / FLY[0];
        // Hochwerfen, oben kurz stehen, herunterfallen
        y = HOLD + (HEAD - HOLD) * u + 4 * top * u * (1 - u);
      } else if (hop < 3) {
        const u = (e - FLY[hop - 1]) / (FLY[hop] - FLY[hop - 1]);
        y = HEAD + 4 * (hop === 1 ? 0.62 : 0.24) * u * (1 - u);
      }
      if (hop > this.bounces) {
        this.bounces = hop;
        sfx.bonk(hop);
        this.tick = now;
      }
      if (this.bounces) this.squash = 1 - Math.max(0, 0.32 / this.bounces - ((now - this.tick) / 1000) * 1.6);
      const slow = hop === 0 ? 1 : hop === 1 ? 0.8 : 0.55;
      this.dice.forEach((d, i) => {
        d.scale.setScalar(1);
        d.position.set(at.x + this.off(i), at.y + y, at.z);
        d.rotation.x += dt * this.spin[i].x * slow * 1.6;
        d.rotation.y += dt * this.spin[i].y * slow * 1.6;
      });
      if (hop === 3 && this.vals.length) {
        const face = (d: THREE.Group, v: number) => new THREE.Quaternion().setFromUnitVectors(dieFaceNormal(v, (this.key.split('|')[2] as unknown as number) * 1), camera.position.clone().sub(d.position).normalize());
        this.to = this.dice.map((d, i) => face(d, this.vals[i]));
        this.tease = this.teaseVal ? [face(this.dice[0], this.teaseVal)] : null;
        this.go('rest', now);
      }
      return;
    }
    // Liegenbleiben: erst auf der Kante kippeln, dann umfallen
    const wait = this.tease ? TEASE : 0;
    const tip = e >= wait;
    this.dice.forEach((d, i) => {
      const q = tip || !this.tease ? this.to[i] : this.tease[i];
      d.quaternion.slerp(q, 1 - Math.exp(-dt * (tip ? 16 : 11)));
      if (!tip) d.rotateZ(Math.sin(e * 21) * 0.13 * (0.5 + e));
      const h = tip ? 4 * 0.2 * clamp01((e - wait) / 0.24) * (1 - clamp01((e - wait) / 0.24)) : 0;
      d.position.set(at.x + this.off(i) + (tip ? 0 : Math.sin(e * 21) * 0.05), at.y + HEAD + h + (settled ? Math.sin(now / 260) * 0.03 : 0), at.z);
      const pop = this.num ? 1 + 0.3 * Math.max(0, 1 - (now - this.tick) / 260) : 1;
      d.scale.setScalar(pop);
    });
    if (!this.num && e > wait + 0.26) {
      const sum = this.vals.reduce((a, b) => a + b, 0);
      this.num = textSprite(String(sum), { bg: '#ffd166', size: 110, scale: 1.15 });
      this.scene.add(this.num);
      this.tick = now;
      this.fx.burst(new THREE.Vector3(at.x, at.y + HEAD, at.z), ['#ffd166', '#ef476f', '#3a86ff', '#2bb673', '#ffffff'], 26, 3.2, 7, 0.8);
      sfx.settle(sum);
    }
    if (this.num) {
      const u = clamp01((now - this.tick) / 220);
      const k = 1.15 * (u < 1 ? 0.4 + u * 0.85 : 1.25 - Math.min(0.25, (now - this.tick - 220) / 700));
      const ratio = this.num.scale.x / this.num.scale.y || 1;
      this.num.scale.set(ratio * k, k, 1);
      this.num.position.set(at.x, at.y + HEAD + 1.15, at.z);
    }
  }

  private off(i: number) {
    return this.dice.length === 2 ? (i ? 0.46 : -0.46) : 0;
  }

  private clear() {
    this.dice.forEach((d) => this.scene.remove(d));
    if (this.num) this.scene.remove(this.num);
    this.dice = [];
    this.num = null;
    this.vals = [];
    this.tease = null;
    this.mode = 'off';
  }
}
