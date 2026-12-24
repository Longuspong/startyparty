import * as THREE from 'three';
import { BOARD, levelAt, spaceLevel } from '../core/board';
import { CHAR_BY_ID } from '../core/chars';
import type { CharId, EventKind, GameState } from '../core/types';
import { Particles } from '../minigames/stage3d';
import { sfx } from '../ui/sfx';
import {
  animBee,
  animTornado,
  buildBee,
  buildCannon,
  buildChar,
  buildDie,
  buildBridge,
  buildSlab,
  animWaterfall,
  buildFerry,
  buildGift,
  buildJetty,
  buildShopkeeper,
  buildPlatform,
  buildRainCloud,
  buildSpace,
  buildStone,
  buildTornado,
  buildTrophy,
  dieFaceNormal,
  animCake,
  buildCakeModel,
  buildCherry,
  buildStairs,
  buildCakeBridge,
} from './pieces';
import { buildGum, buildLoot, buildPuff, buildTrapMark, buildWhoopee } from './gadgets';
import { DiceShow } from './diceShow';
import { Finale } from './finale';
import { buildMarks, ferryDocks, keepFree, keeperSpot } from './marks';
import { Ghosts } from './ghost';
import { BoardLife } from './life';
import { PLATEAU, Water, boardLook, buildDecor, buildPond, buildSeaFloor, buildTerrain, edgePoints, heightAt, landAt, mesh, pondK, textSprite, wx, wz } from './world';
import { makeRng } from '../core/rng';

/** Dauer eines Zwischenhüpfers (s); passt zu T.hop im Spielablauf */
const HOP_S = 0.44;

const OFFS: [number, number][][] = [
  [[0, 0]],
  [[-0.32, 0], [0.32, 0]],
  [[-0.34, 0.15], [0.34, 0.15], [0, -0.3]],
  [[-0.34, 0.2], [0.34, 0.2], [-0.34, -0.3], [0.34, -0.3]],
];

interface Tok {
  obj: THREE.Group;
  body: THREE.Group;
  /** Ist gerade am Hüpfen (eigener Zug) */
  hopping: boolean;
  /** Wie lange die Figur schon steht (s); erst nach einer Weile dreht sie sich zur Kamera */
  still: number;
  /** Sprungart: Sackhüpfer, Rutschen oder Flugbogen */
  mode: 'hop' | 'slide' | 'fly';
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  start: number;
  dur: number;
  h: number;
  facing: number;
  key: string;
  /** Wirbelt beim Fliegen um die eigene Achse */
  spin: boolean;
  /** Eine Ereignis-Animation steuert die Figur gerade selbst */
  hold: ((now: number) => THREE.Vector3 | null) | null;
  /** Nächster Flug startet hier (z. B. oben aus der Kanone) */
  launch: THREE.Vector3 | null;
  /** Weitere Hüpfer auf einem langen Weg (Zwischenpunkte, zuletzt das Feld) */
  queue: THREE.Vector3[];
  /** Auf welchem Feld die Figur zuletzt stand */
  space: number;
  /** Steht am Souvenirladen (zwischen zwei Feldern) */
  atShop: boolean;
  /** Blickrichtung im Stehen (z. B. zum Händler), sonst null */
  look: number | null;
}

/** Laufende Ereignis-Animation auf dem Brett */
interface BoardEvent {
  kind: EventKind;
  pid: string;
  other?: string;
  start: number;
  resultAt: number;
  at: THREE.Vector3;
  objs: THREE.Object3D[];
  sprites: THREE.Sprite[];
  cannon?: THREE.Group;
  tornado?: THREE.Group;
  cloud?: THREE.Group;
  gift?: THREE.Group;
  /** Pupskissen oder Kaugummi */
  prank?: THREE.Group;
  giftTo?: THREE.Vector3;
  count: number;
}

const easeOutBack = (x: number) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const spacePos = (id: number) => new THREE.Vector3(wx(BOARD.spaces[id].x), PLATEAU + 0.3 + spaceLevel(BOARD, id), wz(BOARD.spaces[id].y));
/** Standhöhe einer Figur an einer beliebigen Stelle (oben auf der Torte höher) */
const groundY = (x: number, z: number) => PLATEAU + 0.3 + levelAt(BOARD, x, z);
/** Neigung der Kamera (wie bisher: etwa 52°), in der Übersicht fast senkrecht von oben */
const CAM_EL = Math.atan2(1.3, 1);
const TOP_EL = 1.5;
/** Nach so vielen ms ohne Berührung kehrt die freie Kamera zum Spielgeschehen zurück */
const FREE_BACK = 4000;
/** Etwas kräftiger als das Fell, damit die Augen gut zu lesen sind */
const DIE_COLORS: Record<CharId, string> = { fox: '#f0702a', frog: '#2f9e3c', penguin: '#3d5a9e', bunny: '#ee6fab', bear: '#9b6239', chick: '#ffcf33' };
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Mittelpunkt, um den die Kamera kreist */
const boardCenter = () => new THREE.Vector3(BOARD.cake?.x ?? 0, PLATEAU, BOARD.cake?.z ?? 0);

export class BoardView3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private water: Water;
  /** Wolken, Boote, Möwen, Enten, Ballons */
  private life = new BoardLife();
  /** Bäume und Berge, die gerade im Weg stehen, werden durchsichtig */
  private ghosts = new Ghosts();
  /** Felder (in der Übersicht größer, damit man sie erkennt) */
  private spaces: THREE.Group[] = [];
  private spaceK = 1;
  private tokens = new Map<string, Tok>();
  private trophy: THREE.Group;
  private trophyTo = new THREE.Vector3();
  private trophyAt = -1;
  /** Pokal fliegt (Pokal-Wanderung) oder wird eingesammelt und taucht neu auf */
  private trophyAnim: { mode: 'fly' | 'collect' | 'grow'; from: THREE.Vector3; via?: THREE.Vector3; start: number; dur: number } | null = null;
  /** Fester Pokal gerade weg (kommt erst in einer späteren Runde wieder) */
  private trophyGone = false;
  private trophyShake = false;
  private ev: BoardEvent | null = null;
  private evKey = '';
  private fx = new Particles();
  private ring: THREE.Mesh;
  private rollDice: DiceShow;
  private finale: Finale;
  private tmp = new THREE.Vector3();
  /** Reihenfolge der Plätze, wenn mehrere auf einem Feld stehen (Wirbelwind tauscht auch hier) */
  private slotOrder: string[] = [];
  /** Startwürfeln: ein Würfel pro Figur, danach die Platzierung */
  private orderDice = new Map<string, { die: THREE.Group; val: number | null; n: number; since: number; rank: THREE.Sprite | null }>();
  private stepSprite: THREE.Sprite | null = null;
  private stepVal = -1;
  private choices = new THREE.Group();
  /** Schummelhummel: wohnt im Nest, fliegt zum Kunden, zum Opfer und mit dem Pokal zurück */
  private bee: THREE.Group | null = null;
  private beeHome = new THREE.Vector3();
  private beeTo: { pid: string; carry: boolean } | null = null;
  private beeLoot = new THREE.Group();
  /** Nach der Lieferung verschwindet sie in einer Konfettiwolke (bis die Szene vorbei ist) */
  private beeGone = false;
  private beeBack = 1;
  private beeBubble: THREE.Sprite | null = null;
  /** Eigene Fallen auf dem Brett (fremde kennt die Anzeige gar nicht) */
  private traps = new Map<number, { g: THREE.Group; key: string }>();
  /** Händler am Souvenirladen mit Sprechblase */
  private keeper: THREE.Group | null = null;
  private keeperBubble: THREE.Sprite | null = null;
  private shopOn = false;
  /** Fähren je Steg: liegen am Anleger, fahren beim Übersetzen hinüber und danach zurück */
  private ferries = new Map<
    number,
    { boat: THREE.Group; home: THREE.Vector3; dock: THREE.Vector3; homeRot: number; ride: { pid: string; from: THREE.Vector3; to: THREE.Vector3; start: number; wait: number; dur: number; back: boolean } | null }
  >();
  /** Wer gerade mit der Fähre übersetzt (Figur fährt auf dem Boot mit) */
  private rider: string | null = null;
  /** Ruderboot am Steg (Small Lake Island) */
  private boat: THREE.Object3D | null = null;
  private falls: THREE.Group[] = [];
  private fog: THREE.Fog;
  private raf = 0;
  private ro: ResizeObserver;
  private paused = false;
  private glStopped = false;
  private overview = false;
  private camLook = new THREE.Vector3(0, 0, 0);
  /** Kamera gerade (geglättet): Richtung um die Mitte, Neigung, Abstand */
  private cam = { az: 0, el: CAM_EL, dist: 30 };
  /** Selbst umschauen (ziehen, zoomen, drehen); null = Kamera folgt dem Spiel */
  private free: { look: THREE.Vector3; az: number; el: number; dist: number } | null = null;
  /** Letzte Berührung beim Umschauen (ms); ein paar Sekunden ohne Eingabe, und die Kamera folgt wieder */
  private freeAt = 0;
  private pointers = new Map<number, { x: number; y: number; button: number }>();
  private drag: { moved: boolean; x: number; y: number; pinch?: { d: number; a: number; mx: number; my: number } } | null = null;
  private followBtn: HTMLButtonElement;
  private turnKey = '';
  /** Zeichen auf den Feldern, die sich mit der Kamera drehen */
  private icons: THREE.Object3D[] = [];
  /** Riesentorte: Modell (Kerzen flackern) und Schnapp-Kirschen je Feld */
  private cake: THREE.Group | null = null;
  private cherries = new Map<number, { g: THREE.Group; owner: string; born: number; snap: number; gone: number; at: THREE.Vector3 }>();
  /** Pokal, der von der Kirsche zum Besitzer fliegt */
  private loot: { g: THREE.Group; from: string; to: string; start: number } | null = null;
  private lootDone = '';
  /** Fester Pokal: Wer stand zuletzt am Pokal (mit wie vielen Pokalen)? Für die Kauf-Animation */
  private atTrophy: { pid: string; n: number } | null = null;
  /** Nach dem Spendieren: Kamera bleibt beim Beschenkten, bis die Textbox weg ist */
  private giftHold: THREE.Vector3 | null = null;
  private last = performance.now();
  private time = 0;
  private meId: string | null = null;
  private wrap: HTMLElement;
  private mapBtn: HTMLButtonElement;
  onChoose: ((to: number) => void) | null = null;

  constructor(parent: HTMLElement) {
    this.wrap = parent;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!this.glStopped) dispatchEvent(new Event('sp-gl-lost'));
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = 'board3d';
    parent.append(this.renderer.domElement);

    this.mapBtn = document.createElement('button');
    this.mapBtn.className = 'mapbtn';
    this.mapBtn.textContent = 'Karte';
    this.mapBtn.addEventListener('click', () => {
      this.overview = !this.overview;
      this.free = null;
      this.syncButtons();
    });
    this.followBtn = document.createElement('button');
    this.followBtn.className = 'mapbtn followbtn';
    this.followBtn.textContent = 'Kamera folgt';
    this.followBtn.hidden = true;
    this.followBtn.addEventListener('click', () => {
      this.free = null;
      this.overview = false;
      this.syncButtons();
    });
    parent.append(this.mapBtn, this.followBtn);

    const sc = this.scene;
    this.rollDice = new DiceShow(sc, this.fx);
    const lk = boardLook();
    const sky = lk.sky;
    sc.background = new THREE.Color(sky);
    this.fog = new THREE.Fog(sky, 30, 70);
    sc.fog = this.fog;
    const hemi = new THREE.HemisphereLight(...lk.hemi);
    sc.add(hemi);
    const sun = new THREE.DirectionalLight(...lk.sun);
    sun.position.set(-8, 16, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const ext = BOARD.extent ?? 10;
    Object.assign(sun.shadow.camera, { left: -ext * 1.3, right: ext * 1.3, top: ext * 1.3, bottom: -ext * 1.3, near: 1, far: 40 + ext });
    sun.shadow.bias = -0.0015;
    sc.add(sun);

    this.water = new Water(90, 40, lk.water, 0, 0.68);
    sc.add(this.water.mesh, buildSeaFloor(), buildTerrain(), buildPond());
    const marks = buildMarks();
    const decor = buildDecor(keepFree(marks));
    sc.add(decor, this.life.group);
    decor.children.forEach((c) => this.ghosts.add(c));
    this.finale = new Finale(sc, { hemi, sun, fog: this.fog, water: this.water, fx: this.fx, spaceAt: spacePos, taken: () => [...decor.children, ...marks.map((k) => k.o)].map((o) => o.position) });

    // Wahrzeichen
    for (const { m, o } of marks) {
      if (m.kind === 'waterfall') this.falls.push(o as THREE.Group);
      if (m.kind === 'pier') this.boat = o.userData.boat;
      sc.add(o);
      if (m.kind !== 'pier') this.ghosts.add(o);
      // Sie schwebt über ihrem Stand, etwas zum Weg hin
      if (m.kind === 'hive') this.beeHome.set(m.x + Math.sin(m.rot ?? 0) * 0.35, o.position.y + 1.5, m.z + Math.cos(m.rot ?? 0) * 0.35);
    }
    // Souvenirladen: Der Papagei spricht Vorbeikommende an
    const shop = BOARD.shop;
    if (shop) {
      const k = buildShopkeeper();
      k.scale.setScalar(0.85);
      const [bx, bz] = keeperSpot()!;
      k.position.set(bx, heightAt(bx, bz) - 0.05, bz);
      k.rotation.y = Math.atan2(wx(shop.at[0]) - bx, wz(shop.at[1]) - bz);
      sc.add(k);
      this.keeper = k;
      const bubble = textSprite('Möchtest du was kaufen?', { bg: '#ffffff', size: 56, scale: 0.45 });
      bubble.position.set(bx, k.position.y + 1.6, bz);
      bubble.visible = false;
      sc.add(bubble);
      this.keeperBubble = bubble;
    }
    // Riesentorte mit Sahnetreppen, Wendelrampe und der Brücke nach unten
    const cake = BOARD.cake;
    if (cake) {
      const ang = (x: number, z: number) => Math.atan2(x - cake.x, z - cake.z);
      const skip = [...cake.ramps.map(([, , bx, bz]) => ang(bx, bz)), ang(cake.bridge[1][0], cake.bridge[1][1])];
      this.cake = buildCakeModel(cake.tiers, skip, cake.helix);
      this.cake.position.set(cake.x, PLATEAU - 0.05, cake.z);
      sc.add(this.cake);
      for (const [ax, az, bx, bz, h0, h1] of cake.ramps) {
        const st = buildStairs(ax, az, bx, bz, h1, 0.55, h0);
        st.position.y = PLATEAU - 0.05;
        sc.add(st);
      }
      const br = buildCakeBridge(cake.bridge, (x, z) => levelAt(BOARD, x, z));
      br.position.y = PLATEAU - 0.05;
      sc.add(br);
    }
    // Schummelhummel an ihrem Stand
    if (BOARD.bee) {
      this.bee = buildBee();
      this.bee.position.copy(this.beeHome);
      // Beute: ein Pokal oder ein Beutel voll Konfetti
      const cup = buildTrophy();
      cup.scale.setScalar(0.45);
      this.beeLoot.add(cup, buildLoot());
      this.beeLoot.position.set(0, -0.62, 0.25);
      this.beeLoot.visible = false;
      this.bee.add(this.beeLoot);
      const pst = textSprite('Pssst …', { bg: '#ffc23d', size: 56, scale: 0.42 });
      pst.position.copy(this.beeHome).add(new THREE.Vector3(0, 1.15, 0));
      pst.visible = false;
      sc.add(this.bee, pst);
      this.beeBubble = pst;
    }

    // Fähranleger: vom Steg-Feld nach innen ins Wasser, dort liegt die Fähre
    const ferryCols = ['#ef476f', '#3a86ff', '#9b5de5', '#ff9f1c'];
    ferryDocks().forEach(({ id, start, inward, len }, i) => {
      const jetty = buildJetty(len);
      jetty.position.set(start.x, PLATEAU - 0.02, start.z);
      jetty.rotation.y = Math.atan2(inward.x, inward.z);
      sc.add(jetty);
      const side = new THREE.Vector3(inward.z, 0, -inward.x);
      const end = start.clone().addScaledVector(inward, len - 0.5);
      const home = end.clone().addScaledVector(side, 0.95).setY(0.05);
      const boat = buildFerry(ferryCols[i % 4]);
      const homeRot = Math.atan2(inward.x, inward.z);
      boat.position.copy(home);
      boat.rotation.y = homeRot;
      sc.add(boat);
      const dock = end.clone().addScaledVector(side, -0.95).setY(0.05);
      this.ferries.set(id, { boat, home, dock, homeRot, ride: null });
    });

    // Wegsteine, Brücken und Felder
    const wet = (v: THREE.Vector3) => landAt(v.x, v.z).d > 0.9 || pondK(v.x, v.z) < 1.12;
    const slabs = BOARD.paving === 'slabs' || BOARD.paving === 'pastel';
    const PASTEL = ['#f7c6d9', '#fde3a7', '#c9e4ff', '#d9f2c4', '#ead7f7', '#f6e4ad', '#f6e4ad'];
    const prng = makeRng(17);
    for (const s of BOARD.spaces) {
      if (wet(spacePos(s.id))) {
        const pl = buildPlatform();
        pl.position.set(wx(s.x), PLATEAU - 0.12, wz(s.y));
        sc.add(pl);
      }
      s.next.forEach((_, k) => {
        // Rutsche, Brücke und Wendelrampe sind selbst der Weg
        if (s.track) return;
        const pts = edgePoints(s.id, k).map(([x, z]) => new THREE.Vector3(x, PLATEAU, z));
        // Weg als Folge von Stücken; Anfang und Ende bleiben fürs Feld frei
        const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
        const total = lens.reduce((a, b) => a + b, 0);
        const at = (d: number) => {
          let i = 0;
          while (i < lens.length - 1 && d > lens[i]) d -= lens[i++];
          return { p: pts[i].clone().lerp(pts[i + 1], Math.min(1, d / lens[i])), dir: pts[i + 1].clone().sub(pts[i]).normalize() };
        };
        // Führt ein Stück übers Wasser, wird es zur Brücke
        const bridged: [number, number][] = [];
        let d0 = -1;
        for (let d = 0.6; d <= total - 0.6 + 1e-6; d += 0.15) {
          const w = wet(at(d).p);
          if (w && d0 < 0) d0 = d;
          if (!w && d0 >= 0) {
            bridged.push([d0, d]);
            d0 = -1;
          }
        }
        if (d0 >= 0) bridged.push([d0, total - 0.6]);
        for (const [a, b] of bridged) {
          const br = buildBridge(at(Math.max(0.5, a - 0.5)).p.setY(PLATEAU - 0.06), at(Math.min(total - 0.5, b + 0.5)).p.setY(PLATEAU - 0.06));
          sc.add(br);
        }
        const onBridge = (d: number) => bridged.some(([a, b]) => d > a - 0.6 && d < b + 0.6);
        const gap = slabs ? 0.4 : 0.5;
        const inner = total - (slabs ? 1.0 : 1.2);
        const steps = Math.floor(inner / gap);
        for (let i = 1; i <= steps; i++) {
          const d = (slabs ? 0.5 : 0.6) + inner * (i / (steps + 1));
          if (onBridge(d)) continue;
          const { p, dir } = at(d);
          // Auf der Torte und den Treppen liegen die Platten höher
          p.y = PLATEAU + levelAt(BOARD, p.x, p.z);
          const st = slabs ? buildSlab(!!s.dirt, () => prng.next(), BOARD.paving === 'pastel' ? PASTEL[Math.floor(prng.next() * PASTEL.length)] : undefined) : buildStone();
          st.position.copy(p);
          st.rotation.y = slabs ? Math.atan2(dir.x, dir.z) + (prng.next() - 0.5) * 0.12 : i;
          sc.add(st);
        }
      });
      const sp = buildSpace(s.type);
      sp.position.set(wx(s.x), PLATEAU - 0.05 + spaceLevel(BOARD, s.id), wz(s.y));
      this.icons.push(sp.userData.icon);
      this.spaces.push(sp);
      sc.add(sp);
    }

    this.trophy = buildTrophy();
    sc.add(this.trophy);
    this.ring = mesh(new THREE.TorusGeometry(0.62, 0.06, 4, 16), '#ffd166', false, { emissive: '#7a5a00' });
    this.ring.rotation.x = -Math.PI / 2;
    sc.add(this.ring, this.choices, this.fx.group);

    this.bindPointer(this.renderer.domElement);
    // Für automatische Tests: ?debug macht die Figurenhöhen auslesbar
    if (location.search.includes('debug')) (window as unknown as { __tok: () => unknown[] }).__tok = () => [...this.tokens.entries()].map(([id, t]) => ({ id, y: t.obj.position.y, ground: t.to.y, x: t.obj.position.x, z: t.obj.position.z, t: t.t, h: t.h, dur: t.dur }));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(parent);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.renderer.dispose();
    this.glStopped = true;
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.mapBtn.remove();
    this.followBtn.remove();
  }

  setPaused(p: boolean) {
    this.paused = p;
  }

  /** Von Anzeigen verdeckte Ränder (Pixel): Die Kamera richtet sich nach dem freien Teil dazwischen */
  private inset = { top: 0, bottom: 0, toTop: 0, toBottom: 0, left: 0, right: 0 };
  setInsets(top: number, bottom: number, left = 0, right = 0) {
    const i = this.inset;
    [i.left, i.right] = [left, right];
    const first = !i.toTop && !i.toBottom;
    [i.toTop, i.toBottom] = [top, bottom];
    if (first) [i.top, i.bottom] = [top, bottom];
    this.frustum();
  }

  /** Freie Bildhöhe zwischen den Anzeigen */
  private get freeH() {
    const h = this.wrap.clientHeight || 1;
    return Math.max(h * 0.35, h - this.inset.top - this.inset.bottom);
  }

  private frustum() {
    const w = this.wrap.clientWidth || 1;
    const h = this.wrap.clientHeight || 1;
    const { top, left, right } = this.inset;
    const free = Math.max(w * 0.4, w - left - right);
    this.camera.aspect = free / this.freeH;
    this.camera.setViewOffset(free, this.freeH, -left, -top, w, h);
  }

  private easeInsets(dt: number) {
    const i = this.inset;
    if (Math.abs(i.toTop - i.top) + Math.abs(i.toBottom - i.bottom) < 0.5) return;
    const k = 1 - Math.exp(-dt * 6);
    i.top += (i.toTop - i.top) * k;
    i.bottom += (i.toBottom - i.bottom) * k;
    this.frustum();
  }

  private resize() {
    const w = this.wrap.clientWidth || 1;
    const h = this.wrap.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.frustum();
    this.syncButtons();
  }

  /** Übersicht-Knopf für alle, die mitspielen; „Kamera folgt“, solange man sich selbst umschaut */
  private syncButtons() {
    const w = this.wrap.clientWidth || 1;
    const h = this.wrap.clientHeight || 1;
    // Am Fernseher drückt niemand Knöpfe
    this.mapBtn.hidden = !this.meId && (w / h >= 1.15 || w >= 700);
    this.mapBtn.textContent = this.overview ? 'Nah ran' : 'Karte';
    this.followBtn.hidden = !this.free;
  }

  // ---------- Zustand übernehmen ----------

  update(s: GameState, me: string | null) {
    if (s.phase.k !== 'event') this.giftHold = null;
    if (this.meId !== me) {
      this.meId = me;
      this.syncButtons();
    }
    const ph = s.phase;
    const active = 'pid' in ph ? ph.pid : null;
    const now = performance.now();
    // Letzte drei Runden: Finale (wer neu dazukommt, sieht es sofort)
    this.finale.set(s.round > 0 && s.round > s.settings.rounds - 3, !this.tokens.size);
    // Wer sich gerade selbst umschaut, wird zum eigenen Zug zurückgeholt
    const turnK = ph.k === 'turn' ? `${s.round}:${s.turnIdx}:${ph.pid}` : '';
    if (turnK && turnK !== this.turnKey && ph.k === 'turn' && ph.pid === me && this.free) {
      this.free = null;
      this.syncButtons();
    }
    this.turnKey = turnK || this.turnKey;
    this.updateCherries(s, now);
    this.updateTraps(s);
    // Fester Pokal: nach dem Kauf wird er eingesammelt, und ein neuer wächst an derselben Stelle
    if (BOARD.fixedTrophy !== undefined) {
      if (ph.k === 'trophy') this.atTrophy = { pid: ph.pid, n: s.players[ph.pid]?.trophies ?? 0 };
      else if (this.atTrophy) {
        const buyer = this.atTrophy;
        this.atTrophy = null;
        const tok = this.tokens.get(buyer.pid);
        if ((s.players[buyer.pid]?.trophies ?? 0) > buyer.n && tok)
          this.trophyAnim = { mode: 'collect', from: this.trophy.position.clone(), via: tok.obj.position.clone(), start: now, dur: 2.4 };
      }
    }

    // Fester Pokal kommt nach einer vollen Runde zurück: wächst wieder aus der Torte
    const gone = !!s.trophyBack;
    if (this.trophyGone && !gone) this.trophyAnim = { mode: 'grow', from: this.trophyTo.clone(), start: now, dur: 1.6 };
    this.trophyGone = gone;

    // Ereignis-Animationen zuerst: sie bestimmen, wie die Figuren gleich losfliegen
    this.updateEvent(s, now);

    // Pokal: wandert nur beim Ereignis; nach dem Kauf wird er eingesammelt und taucht woanders neu auf
    if (s.trophyAt !== this.trophyAt) {
      const first = this.trophyAt < 0;
      this.trophyAt = s.trophyAt;
      const to = spacePos(s.trophyAt);
      if (first) this.trophy.position.copy(to);
      else if (ph.k === 'event' && ph.kind === 'trophy') this.trophyAnim = { mode: 'fly', from: this.trophy.position.clone(), start: now, dur: 2.6 };
      else {
        const tk = active ? this.tokens.get(active) : undefined;
        this.trophyAnim = { mode: 'collect', from: this.trophy.position.clone(), via: (tk ? tk.obj.position : to).clone(), start: now, dur: 2.4 };
      }
      this.trophyTo.copy(to);
    }
    this.trophyShake = ph.k === 'event' && ph.kind === 'trophy' && ph.stage === 'announce';

    // Schummelhummel: Wohin fliegt sie gerade?
    const beeTo =
      ph.k === 'event' && ph.kind === 'bee' ? (ph.other && ph.stage === 'announce' ? { pid: ph.other, carry: false } : { pid: ph.pid, carry: !!ph.other }) : null;
    if (!beeTo && this.beeGone) {
      // Szene vorbei: zurück ins Nest, dort taucht sie wieder auf
      this.beeGone = false;
      this.bee?.position.copy(this.beeHome);
      this.beeBack = 0;
    }
    if (beeTo?.carry && !this.beeTo?.carry && !this.beeGone) {
      const cup = ph.k === 'event' && ph.loot === 'trophy';
      this.beeLoot.children[0].visible = cup;
      this.beeLoot.children[1].visible = !cup;
      this.beeLoot.visible = true;
    }
    if (this.beeBubble) this.beeBubble.visible = ph.k === 'bee';
    this.beeTo = beeTo;

    // Fähre: Figur steigt ein und fährt auf dem Boot mit
    const riding = ph.k === 'ferry' && ph.ride ? ph : null;
    if (riding && this.rider !== riding.pid) {
      this.rider = riding.pid;
      const f = this.ferries.get(riding.from);
      const dest = this.ferries.get(riding.to);
      const tk = this.tokens.get(riding.pid);
      if (f && dest && tk) {
        const from = f.boat.position.clone();
        // Fahrzeit nach Strecke, passt in die Überfahrt der Engine (4,6 s)
        const ride = { pid: riding.pid, from, to: dest.dock.clone(), start: now, wait: 0.7, dur: Math.min(3.6, Math.max(2.2, from.distanceTo(dest.dock) / 3.6)), back: false };
        f.ride = ride;
        const board = tk.obj.position.clone();
        const boat = f.boat;
        tk.hold = (n) => {
          const e = (n - ride.start) / 1000;
          const deck = boat.position.clone().setY(boat.position.y + 0.16);
          if (e >= 0.55) return deck;
          // aufs Boot hüpfen
          const u = e / 0.55;
          const p = board.clone().lerp(deck, u);
          p.y += Math.sin(Math.PI * u) * 0.7;
          return p;
        };
        sfx.go();
      }
    }
    if (!riding) this.rider = null;

    this.updateOrder(s, now);
    // Beim Startwürfeln stehen alle nebeneinander am Start
    const lineup = new Map<string, THREE.Vector3>();
    if (ph.k === 'order') {
      const ids = Object.keys(ph.rolls);
      const base = spacePos(BOARD.start);
      ids.forEach((id, i) => lineup.set(id, base.clone().add(new THREE.Vector3((i - (ids.length - 1) / 2) * 1.05, 0, 0.35))));
    }

    // Figuren
    this.slotOrder = this.slotOrder.filter((id) => s.players[id]);
    for (const id of s.order) if (!this.slotOrder.includes(id)) this.slotOrder.push(id);
    const bySpace = new Map<number, string[]>();
    for (const id of this.slotOrder) {
      const p = s.players[id];
      if (!bySpace.has(p.pos)) bySpace.set(p.pos, []);
      bySpace.get(p.pos)!.push(id);
    }
    const walkPhase = ph.k === 'move' || ph.k === 'branch' || ph.k === 'trophy' || ph.k === 'shop' || ph.k === 'bee' || ph.k === 'ferry' || ph.k === 'plant' || (ph.k === 'event' && ph.kind === 'gum');
    // Souvenirladen und Hummel: Wer dort hält, steht auf dem Weg vor dem Stand und schaut zum Händler
    const atBee = ph.k === 'bee' || (ph.k === 'event' && !!ph.then);
    const shop = atBee ? BOARD.bee : BOARD.shop;
    const shopper = shop && (ph.k === 'shop' || atBee) ? ph.pid : null;
    const shopStop = shop ? new THREE.Vector3(wx(shop.at[0]), groundY(wx(shop.at[0]), wz(shop.at[1])), wz(shop.at[1])) : null;
    this.shopOn = !!shopper && !atBee;
    if (this.keeperBubble) this.keeperBubble.visible = this.shopOn;
    for (const [pos, ids] of bySpace) {
      const base = spacePos(pos);
      ids.forEach((id, i) => {
        // Wer auf der Fähre steht, bleibt auf dem Boot, bis sie angelegt hat
        if (id === this.rider) return;
        const [ox, oz] = ids.length > 1 ? OFFS[Math.min(3, ids.length - 1)][i] : [0, 0];
        const atShop = id === shopper && !!shopStop;
        const target = atShop ? shopStop.clone() : (lineup.get(id) ?? base.clone().add(new THREE.Vector3(ox, 0, oz)));
        const tok = this.token(id, s);
        const wasAtShop = tok.atShop;
        tok.atShop = atShop;
        tok.look = atShop ? Math.atan2(shop!.x - shopStop.x, shop!.z - shopStop.z) : null;
        tok.hopping = walkPhase && ph.pid === id;
        const prev = tok.space;
        tok.space = pos;
        const goal = tok.queue.length ? tok.queue[tok.queue.length - 1] : tok.to;
        if (goal.distanceTo(target) > 0.01) {
          tok.queue = [];
          const dist = Math.hypot(tok.obj.position.x - target.x, tok.obj.position.z - target.z);
          // Start immer am Boden, nie mitten in der Luft (sonst schrauben sich Sprünge hoch)
          tok.from.set(tok.obj.position.x, groundY(tok.obj.position.x, tok.obj.position.z), tok.obj.position.z);
          tok.to.copy(target);
          tok.t = 0;
          tok.start = now;
          tok.spin = ph.k === 'event' && ph.kind === 'swap';
          const walking = walkPhase && ph.pid === id;
          if (tok.launch) {
            // Aus der Kanone geschossen: hoher Bogen quer über die Insel
            tok.from.copy(tok.launch);
            tok.launch = null;
            tok.hold = null;
            tok.mode = 'fly';
            tok.dur = Math.min(2.2, 1.2 + dist * 0.07);
            tok.h = 4 + dist * 0.12;
          } else if (tok.hold) {
            // vom Wirbelwind in der Luft gehalten: von dort aus weiterfliegen
            tok.from.copy(tok.obj.position);
            tok.hold = null;
            tok.mode = 'fly';
            tok.dur = Math.min(2, 1.1 + dist * 0.06);
            tok.h = 1.6;
          } else if (walking && dist > 0.8) {
            // Ein Zug-Schritt ist ein Sackhüpfer; auf langen Wegen hüpft man über die Zwischenpunkte mehrmals
            tok.mode = 'hop';
            tok.dur = 0.56;
            tok.h = 0.55;
            const k = BOARD.spaces[prev]?.next.indexOf(pos) ?? -1;
            let via = k >= 0 ? BOARD.spaces[prev].via?.[k] : undefined;
            const stop = [BOARD.shop, BOARD.bee].find((o) => o && o.from === prev);
            if (stop && (atShop || wasAtShop)) {
              // Zum Stand nur die Zwischenhüpfer davor, danach nur die dahinter
              const all = BOARD.spaces[stop.from].via?.[0] ?? [];
              const cut = stop.hop >= 0 ? stop.hop : all.length / 2;
              via = atShop ? all.slice(0, cut) : all.slice(stop.hop >= 0 ? stop.hop + 1 : cut);
            }
            if (via?.length) {
              tok.queue = [...via.map(([x, y, h]) => new THREE.Vector3(wx(x), h === undefined ? groundY(wx(x), wz(y)) : PLATEAU + 0.3 + h, wz(y))), target.clone()];
              tok.to.copy(tok.queue.shift()!);
              tok.dur = HOP_S;
              tok.h = 0.45;
            }
          } else if (tok.spin) {
            // Wirbelwind auf demselben Feld: im Bogen drehend auf den anderen Platz
            tok.mode = 'fly';
            tok.dur = 1;
            tok.h = 1.1;
          } else if (dist < 1.6) {
            // Zusammenrücken auf einem Feld: nur rutschen
            tok.mode = 'slide';
            tok.dur = 0.3;
            tok.h = 0.05;
          } else {
            tok.mode = 'fly';
            tok.dur = Math.min(1.8, 0.8 + dist * 0.07);
            tok.h = Math.min(2.2, 0.6 + dist * 0.12);
          }
          if (dist > 0.05) tok.facing = Math.atan2(tok.to.x - tok.from.x, tok.to.z - tok.from.z);
        }
      });
    }
    // Wurde jemand vom Ereignis festgehalten, ohne das Feld zu wechseln: sanft absetzen
    if (this.ev && this.ev.resultAt > 0)
      for (const tk of this.tokens.values())
        if (tk.hold && this.ev.kind !== 'cannon' && tk !== (this.rider ? this.tokens.get(this.rider) : undefined)) {
          tk.hold = null;
          tk.from.copy(tk.obj.position);
          tk.t = 0;
          tk.start = now;
          tk.mode = 'fly';
          tk.dur = 0.7;
          tk.h = 0.3;
        }
    for (const [id, t] of this.tokens)
      if (!s.players[id]) {
        this.scene.remove(t.obj);
        this.tokens.delete(id);
      }
    this.ring.visible = !!active && ['turn', 'roll', 'move', 'branch', 'trophy', 'shop', 'ferry', 'bee', 'plant', 'event', 'duel'].includes(ph.k);
    this.ring.userData.pid = active;

    // Würfel in der Farbe der Figur, die ihn wirft (im Team-Modus die Teamfarbe)
    if (this.rollDice.active || ph.k === 'turn' || ph.k === 'roll') this.rollDice.update(s, 'pid' in ph ? this.dieColor(s, ph.pid) : '#ffffff', now);
    this.plan(s, me);

    // Schrittzähler über der Figur
    // Am Souvenirladen spricht der Händler: dort keine Schrittzahl (sie käme seiner Sprechblase in die Quere)
    const left = ph.k === 'move' || ph.k === 'branch' || ph.k === 'trophy' || ph.k === 'plant' || (ph.k === 'ferry' && !ph.ride) ? ph.left : -1;
    if (left !== this.stepVal) {
      this.stepVal = left;
      if (this.stepSprite) this.scene.remove(this.stepSprite);
      this.stepSprite = left > 0 ? textSprite(String(left), { bg: '#ffd166', size: 72, scale: 0.8 }) : null;
      if (this.stepSprite) this.scene.add(this.stepSprite);
    }

    // Abzweigung
    const choiceKey = ph.k === 'branch' ? ph.options.join(',') + (ph.pid === me) : '';
    if (this.choices.userData.key !== choiceKey) {
      this.choices.userData.key = choiceKey;
      this.choices.clear();
      if (ph.k === 'branch') {
        for (const o of ph.options) {
          const g = new THREE.Group();
          g.userData.to = o;
          const arrow = mesh(new THREE.ConeGeometry(0.32, 0.6, 4), ph.pid === me ? '#ffd166' : '#ffffff', false, { emissive: '#554400' });
          arrow.rotation.x = Math.PI;
          arrow.position.y = 1.2;
          const label = textSprite(BOARD.spaces[o].label ?? '', { bg: '#ffffff', size: 56, scale: 0.6 });
          label.position.y = 2.0;
          const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2.6, 6), new THREE.MeshBasicMaterial({ visible: false }));
          hit.position.y = 1.2;
          g.add(arrow, label, hit);
          g.position.copy(spacePos(o));
          this.choices.add(g);
        }
      }
    }
  }

  private token(id: string, s: GameState): Tok {
    const p = s.players[id];
    const key = p.char + p.team + s.settings.mode;
    let t = this.tokens.get(id);
    if (t && t.key === key) return t;
    if (t) this.scene.remove(t.obj);
    const obj = new THREE.Group();
    const col = s.settings.mode === 'teams' ? (p.team === 0 ? '#3a86ff' : '#ef476f') : (CHAR_BY_ID[p.char]?.color ?? '#fff');
    const base = mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 8), col, false);
    base.position.y = 0.04;
    const body = buildChar(p.char);
    body.scale.setScalar(0.85);
    obj.add(base, body);
    const start = spacePos(p.pos);
    obj.position.copy(start);
    this.scene.add(obj);
    t = {
      obj,
      body,
      hopping: false,
      still: 0,
      mode: 'slide',
      from: start.clone(),
      to: start.clone(),
      t: 1,
      start: 0,
      dur: 0.3,
      h: 0,
      facing: 0,
      key,
      spin: false,
      hold: null,
      launch: null,
      queue: [],
      space: s.players[id]?.pos ?? BOARD.start,
      atShop: false,
      look: null,
    };
    this.tokens.set(id, t);
    return t;
  }

  private updateOrder(s: GameState, now: number) {
    const ph = s.phase;
    if (ph.k !== 'order') {
      for (const d of this.orderDice.values()) {
        this.scene.remove(d.die);
        if (d.rank) this.scene.remove(d.rank);
      }
      this.orderDice.clear();
      return;
    }
    for (const id of Object.keys(ph.rolls)) {
      let d = this.orderDice.get(id);
      if (!d) {
        d = { die: buildDie(6, this.dieColor(s, id)), val: null, n: -1, since: 0, rank: null };
        this.scene.add(d.die);
        this.orderDice.set(id, d);
      }
      const rolls = ph.rolls[id];
      const pending = ph.need.includes(id);
      const val = pending ? null : (rolls.at(-1) ?? null);
      if (val !== d.val || rolls.length !== d.n) {
        d.val = val;
        d.n = rolls.length;
        d.since = now;
      }
      const place = ph.ranking ? ph.ranking.indexOf(id) : -1;
      if (place >= 0 && !d.rank) {
        d.rank = textSprite(`${place + 1}.`, { bg: place === 0 ? '#ffd166' : '#ffffff', size: 60, scale: place === 0 ? 0.8 : 0.6 });
        this.scene.add(d.rank);
      } else if (place < 0 && d.rank) {
        this.scene.remove(d.rank);
        d.rank = null;
      }
    }
  }

  private dieColor(s: GameState, pid: string) {
    const p = s.players[pid];
    return s.settings.mode === 'teams' ? (p.team === 0 ? '#3a86ff' : '#ef476f') : DIE_COLORS[p.char];
  }

  /** Eigene Pupskissen und Kaugummis, mit einem kleinen Pfeil darüber */
  private updateTraps(s: GameState) {
    const want = s.traps ?? {};
    for (const [at, t] of this.traps)
      if (!want[at] || t.key !== want[at].kind) {
        this.scene.remove(t.g);
        this.traps.delete(at);
      }
    for (const [k, t] of Object.entries(want)) {
      const at = Number(k);
      if (this.traps.has(at)) continue;
      const g = new THREE.Group();
      const thing = t.kind === 'whoopee' ? buildWhoopee() : buildGum();
      thing.scale.setScalar(0.8);
      thing.rotation.y = 0.5;
      const mark = buildTrapMark();
      mark.position.y = 1.0;
      g.add(thing, mark);
      g.userData.mark = mark;
      g.position.copy(spacePos(at)).add(new THREE.Vector3(0, 0.02, 0));
      this.scene.add(g);
      this.traps.set(at, { g, key: t.kind });
    }
  }

  // ---------- Ereignisse ----------

  private updateEvent(s: GameState, now: number) {
    const ph = s.phase;
    const key = ph.k === 'event' && ph.kind ? `${ph.kind}|${ph.pid}|${ph.stage}` : '';
    if (key === this.evKey) return;
    this.evKey = key;
    if (ph.k !== 'event' || !ph.kind) return; // Ende: Animationen laufen selbst aus
    if (ph.stage === 'announce' || !this.ev || this.ev.pid !== ph.pid || this.ev.kind !== ph.kind) {
      this.clearEvent();
      this.startEvent(ph.kind, ph.pid, ph.other, s, now);
    }
    if (ph.stage === 'result' && this.ev && !this.ev.resultAt) this.eventResult(s, now);
  }

  private clearEvent() {
    if (!this.ev) return;
    for (const o of [...this.ev.objs, ...this.ev.sprites]) this.scene.remove(o);
    const tk = this.tokens.get(this.ev.pid);
    if (tk) tk.hold = null;
    this.ev = null;
  }

  private startEvent(kind: EventKind, pid: string, other: string | undefined, s: GameState, now: number) {
    const tk = this.token(pid, s);
    const at = tk.to.clone();
    const ev: BoardEvent = { kind, pid, other, start: now, resultAt: 0, at, objs: [], sprites: [], count: 0 };
    this.ev = ev;
    const add = (o: THREE.Object3D) => {
      ev.objs.push(o);
      this.scene.add(o);
    };
    if (kind === 'cannon') {
      const c = buildCannon();
      c.position.set(at.x, at.y - 2, at.z);
      ev.cannon = c;
      add(c);
      const side = at.clone().add(new THREE.Vector3(0.15, 0, 0.9));
      const top = at.clone().add(new THREE.Vector3(0, 1.15, 0));
      tk.hold = (n) => {
        const e = (n - ev.start) / 1000;
        if (e < 0.45) {
          // zur Seite hüpfen, damit die Kanone Platz hat
          const u = e / 0.45;
          return at.clone().lerp(side, u).setY(at.y + Math.sin(Math.PI * u) * 0.45);
        }
        if (e < 1.5) return side.clone();
        if (e < 2.2) {
          // hinauf auf den Rand der Kanone
          const u = (e - 1.5) / 0.7;
          const p = side.clone().lerp(top, u);
          p.y = side.y + (top.y + 0.25 - side.y) * u + Math.sin(Math.PI * u) * 0.9;
          return p;
        }
        // und hinein
        const u = clamp01((e - 2.2) / 0.4);
        return top.clone().setY(top.y + 0.25 - u * 1.25);
      };
    } else if (kind === 'swap') {
      const tor = buildTornado();
      tor.position.copy(at);
      tor.scale.setScalar(0.01);
      ev.tornado = tor;
      add(tor);
      tk.spin = true;
      tk.hold = (n) => {
        const e = (n - ev.start) / 1000;
        if (e < 0.9) return null;
        const u = clamp01((e - 0.9) / 1.6);
        return new THREE.Vector3(at.x + Math.sin(e * 7) * 0.3 * u, at.y + 1.7 * u + Math.sin(e * 5) * 0.08, at.z + Math.cos(e * 7) * 0.3 * u);
      };
    } else if (kind === 'rain') {
      const c = buildRainCloud();
      c.position.copy(at).add(new THREE.Vector3(0, 2.5, 0));
      c.scale.setScalar(0.01);
      ev.cloud = c;
      add(c);
    } else if (kind === 'whoopee') {
      // Das Kissen taucht unter der Figur auf; sie setzt sich, es macht Pfffft und schleudert sie hoch
      const w = buildWhoopee();
      w.position.copy(at);
      w.rotation.y = 0.4;
      ev.prank = w;
      add(w);
      tk.hold = (n) => {
        const e = (n - ev.start) / 1000;
        if (e < 0.7) return at.clone().setY(at.y + 0.28);
        if (e < 1.5) return new THREE.Vector3(at.x + Math.sin(e * 60) * 0.05, at.y + 0.28 - (e - 0.7) * 0.25, at.z);
        const u = clamp01((e - 1.5) / 0.55);
        return at.clone().setY(at.y + 0.08 * (1 - u) + Math.sin(Math.PI * u) * 1.2);
      };
    } else if (kind === 'gum') {
      const w = buildGum();
      w.position.copy(at);
      w.visible = false;
      ev.prank = w;
      add(w);
    } else if (kind === 'donate') {
      const g = buildGift();
      g.position.copy(at).add(new THREE.Vector3(0, 1.9, 0));
      g.scale.setScalar(0.01);
      ev.gift = g;
      add(g);
    }
  }

  private eventResult(s: GameState, now: number) {
    const ev = this.ev!;
    ev.resultAt = now;
    if (ev.kind === 'cannon' && ev.cannon) {
      const rim = ev.cannon.position.clone().add(new THREE.Vector3(0, 1.45, 0));
      const tk = this.tokens.get(ev.pid);
      if (tk) tk.launch = rim.clone();
      this.fx.burst(rim, ['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f', '#9b5de5'], 60, 7, 7);
      this.showSprite(ev, 'WUMMS!', rim.clone().add(new THREE.Vector3(0, 1, 0)), '#ff5d8f');
      sfx.trophy();
    } else if (ev.kind === 'rain') {
      this.fx.burst(ev.at.clone().add(new THREE.Vector3(0, 1.2, 0)), ['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f'], 40, 4, 6);
    } else if (ev.kind === 'donate' && ev.other) {
      const o = this.tokens.get(ev.other);
      ev.giftTo = (o ? o.to : spacePos(s.players[ev.other].pos)).clone().add(new THREE.Vector3(0, 0.9, 0));
    } else if (ev.kind === 'swap' && ev.other) {
      const o = this.tokens.get(ev.other);
      if (o) o.spin = true;
      // Stehen beide auf demselben Feld, tauschen sie dort wenigstens die Plätze
      if (s.players[ev.pid]?.pos === s.players[ev.other]?.pos) {
        const a = this.slotOrder.indexOf(ev.pid);
        const b = this.slotOrder.indexOf(ev.other);
        if (a >= 0 && b >= 0) [this.slotOrder[a], this.slotOrder[b]] = [this.slotOrder[b], this.slotOrder[a]];
      }
    }
  }

  private showSprite(ev: BoardEvent, text: string, at: THREE.Vector3, bg = '#ffd166') {
    for (const sp of ev.sprites) this.scene.remove(sp);
    ev.sprites = [];
    const sp = textSprite(text, { bg, size: 90, scale: text.length > 2 ? 1.1 : 1.2, color: bg === '#ffd166' ? '#1d1b26' : '#ffffff' });
    sp.position.copy(at);
    sp.userData.born = performance.now();
    ev.sprites.push(sp);
    this.scene.add(sp);
  }

  private animEvent(now: number, dt: number, t: number) {
    const ev = this.ev;
    if (!ev) return;
    const e = (now - ev.start) / 1000;
    const r = ev.resultAt ? (now - ev.resultAt) / 1000 : -1;
    for (const sp of ev.sprites) {
      const a = (now - sp.userData.born) / 1000;
      const k = a < 0.15 ? a / 0.15 : 1;
      const img = sp.material.map!.image as HTMLCanvasElement;
      sp.scale.set((img.width / img.height) * 1.2 * k, 1.2 * k, 1);
      sp.position.y += dt * 0.3;
    }
    let done = r > 2.5 || e > 16;
    if (ev.cannon) {
      const c = ev.cannon;
      const outY = ev.at.y - 0.3;
      if (r < 0) {
        const u = clamp01((e - 0.5) / 0.9);
        c.position.y = ev.at.y - 2 + (outY - (ev.at.y - 2)) * easeOutBack(u);
        // Countdown 3-2-1, die Kanone bebt immer stärker
        const n = e > 4.3 ? 1 : e > 3.4 ? 2 : e > 2.5 ? 3 : 0;
        if (n && n !== ev.count) {
          ev.count = n;
          this.showSprite(ev, String(n), ev.at.clone().add(new THREE.Vector3(0, 2.6, 0)));
          sfx.count();
        }
        const shake = n ? (4 - n) * 0.02 : 0;
        c.position.x = ev.at.x + Math.sin(t * 40) * shake;
        c.scale.set(1, 1 - (n ? Math.abs(Math.sin(t * 9)) * 0.06 : 0), 1);
      } else {
        // Rückstoß, dann wieder im Boden verschwinden
        c.position.x = ev.at.x;
        c.scale.set(1 + Math.max(0, 0.25 - r) * 0.8, 1 - Math.max(0, 0.25 - r) * 1.2, 1 + Math.max(0, 0.25 - r) * 0.8);
        if (r > 1.4) c.position.y = outY - (r - 1.4) * 2.4;
        done = r > 2.4;
      }
    }
    if (ev.tornado) {
      const tor = ev.tornado;
      animTornado(tor, t);
      const grow = clamp01(e / 0.8);
      const fade = r > 1.6 ? clamp01(1 - (r - 1.6) / 0.6) : 1;
      tor.scale.setScalar(Math.max(0.01, grow * fade));
      const tk = this.tokens.get(ev.pid);
      if (tk && r > 0) tor.position.set(tk.obj.position.x, ev.at.y, tk.obj.position.z);
    }
    if (ev.cloud) {
      const c = ev.cloud;
      const grow = clamp01(e / 0.6);
      const fade = r > 0.4 ? clamp01(1 - (r - 0.4) / 0.6) : 1;
      c.scale.setScalar(Math.max(0.01, grow * fade));
      c.position.y = ev.at.y + 2.5 + Math.sin(t * 2) * 0.1;
      c.rotation.y = t * 0.4;
      // bunter Niesel aus der Wolke
      if (r < 0.4 && e > 0.5 && Math.random() < dt * 25) {
        const p = c.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, -0.4, (Math.random() - 0.5) * 0.8));
        this.fx.burst(p, [['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f'][Math.floor(Math.random() * 4)]], 1, 0.3, 3);
      }
    }
    if (ev.prank) {
      const w = ev.prank;
      const tk = this.tokens.get(ev.pid);
      if (ev.kind === 'whoopee') {
        // Luft raus, dabei steigen grüne Wölkchen auf
        const u = clamp01((e - 0.7) / 0.8);
        (w.userData.body as THREE.Object3D).scale.set(1 + u * 0.15, 1 - u * 0.7, 1 + u * 0.15);
        const n = Math.min(4, Math.floor((e - 0.7) / 0.18) + 1);
        while (e > 0.7 && ev.count < n) {
          const p = buildPuff();
          p.scale.setScalar(0.01);
          p.position.copy(ev.at).add(new THREE.Vector3(Math.sin(ev.count * 2.1) * 0.35, 0.3, 0.45 + (ev.count % 2) * 0.2));
          p.userData.born = now;
          p.userData.puff = true;
          ev.count++;
          ev.objs.push(p);
          this.scene.add(p);
          if (ev.count === 1) this.showSprite(ev, 'PFFFFT!', ev.at.clone().add(new THREE.Vector3(0, 2.3, 0)), '#6fae2a');
        }
        for (const p of ev.objs)
          if (p.userData.puff) {
            const a = (now - p.userData.born) / 1000;
            p.position.y += dt * 0.55;
            p.scale.setScalar(Math.max(0.01, Math.min(1, a * 4) * clamp01(2 - a)));
          }
        if (r > 0.4) w.scale.setScalar(Math.max(0.01, 1 - (r - 0.4) * 2));
      } else {
        // Kaugummi: sichtbar, sobald die Figur darauf steht; Fäden ziehen beim vergeblichen Hüpfen
        const there = !!tk && tk.t >= 1 && !tk.queue.length;
        if (there && !w.visible) {
          w.visible = true;
          ev.count = now;
          this.showSprite(ev, 'Klebt!', ev.at.clone().add(new THREE.Vector3(0, 2.3, 0)), '#e2479c');
        }
        if (w.visible) {
          const a = (now - ev.count) / 1000;
          const pull = a < 1.8 ? Math.abs(Math.sin(a * 6)) : 0;
          w.scale.set(1 - pull * 0.12, 1 + pull * 1.4, 1 - pull * 0.12);
          if (tk && a < 1.8) tk.obj.position.y = tk.to.y + pull * 0.3;
        }
        if (this.evKey === '' && w.visible) done = true;
      }
    }
    if (ev.gift) {
      const g = ev.gift;
      g.rotation.y = t * 2;
      if (r < 0 || !ev.giftTo) {
        g.scale.setScalar(clamp01(e / 0.4));
        g.position.y = ev.at.y + 1.9 + Math.sin(t * 4) * 0.12;
      } else {
        const u = clamp01(r / 1.1);
        const from = ev.at.clone().add(new THREE.Vector3(0, 1.9, 0));
        g.position.lerpVectors(from, ev.giftTo, u);
        g.position.y += Math.sin(Math.PI * u) * 1.6;
        if (u >= 1 && g.visible) {
          g.visible = false;
          this.fx.burst(ev.giftTo, ['#3a86ff', '#ffd166', '#ffffff'], 24, 3, 6);
          this.giftHold = ev.giftTo.clone();
          sfx.good();
        }
      }
    }
    if (done) {
      for (const o of [...ev.objs, ...ev.sprites]) this.scene.remove(o);
      for (const tk of this.tokens.values()) tk.spin = false;
      this.ev = null;
    }
  }

  // ---------- Animation ----------

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    // Unsichtbar (Controller-Handy ohne Karte, Minispiel): nichts rechnen
    if (this.paused || !this.wrap.clientWidth) return;
    const t = this.time;
    this.water.update(t);
    this.fx.update(dt);
    this.life.update(t, dt);
    this.finale.update(t, dt, this.camera);
    // Übersicht: Felder und Figuren wachsen, damit sie auch auf dem Handy erkennbar bleiben
    this.spaceK += ((this.overview ? 1.5 : 1) - this.spaceK) * Math.min(1, dt * 6);
    for (const sp of this.spaces) sp.scale.set(this.spaceK, 1, this.spaceK);
    this.animTrophy(now, dt, t);
    this.animEvent(now, dt, t);

    const activeId = this.ring.userData.pid as string | null;
    for (const [id, tk] of this.tokens) {
      const held = tk.hold?.(now);
      const sc = 0.85 * this.spaceK;
      if (!held && tk.t >= 1 && tk.queue.length) {
        // nächster Hüpfer auf dem langen Weg
        tk.from.copy(tk.to);
        tk.to.copy(tk.queue.shift()!);
        tk.t = 0;
        tk.start = now;
        tk.mode = 'hop';
        tk.dur = HOP_S;
        tk.h = 0.45;
        tk.facing = Math.atan2(tk.to.x - tk.from.x, tk.to.z - tk.from.z);
      }
      if (held) {
        tk.obj.position.copy(held);
        tk.body.scale.setScalar(sc);
      } else if (tk.t < 1) {
        // Echtzeit statt Bild-Takt: auch auf langsamen Handys pünktlich fertig
        tk.t = Math.min(1, (now - tk.start) / 1000 / tk.dur);
        const e = tk.t;
        if (tk.mode === 'hop') {
          // Sackhüpfen: in die Knie gehen, hochschnellen, platt landen
          const A = 0.2;
          const L = 0.84;
          const u = clamp01((e - A) / (L - A));
          const ease = u * u * (3 - 2 * u);
          tk.obj.position.lerpVectors(tk.from, tk.to, ease);
          // Treppe hinauf oder hinunter: Höhe mitnehmen
          tk.obj.position.y = tk.from.y + (tk.to.y - tk.from.y) * ease + Math.sin(Math.PI * u) * tk.h;
          let sy = 1;
          if (e < A) sy = 1 - Math.sin((e / A) * Math.PI * 0.5) * 0.24;
          else if (e < L) sy = 1 + Math.sin(u * Math.PI) * 0.16;
          else sy = 1 - Math.sin(((e - L) / (1 - L)) * Math.PI) * 0.2;
          tk.body.scale.set(sc * (1 + (1 - sy) * 0.6), sc * sy, sc * (1 + (1 - sy) * 0.6));
          tk.body.rotation.x = e > A && e < L ? Math.sin(u * Math.PI * 2) * 0.12 : 0;
        } else {
          tk.obj.position.lerpVectors(tk.from, tk.to, e);
          tk.obj.position.y += Math.sin(Math.PI * e) * tk.h;
          tk.body.scale.set(sc, sc * (1 + Math.sin(Math.PI * e) * 0.15), sc);
          tk.body.rotation.x = 0;
        }
      } else {
        // Zwischen den Hüpfern wartet man nicht still, sondern wippt
        const bob = tk.hopping ? Math.abs(Math.sin(t * 6)) * 0.08 : id === activeId ? Math.abs(Math.sin(t * 4)) * 0.12 : 0;
        tk.obj.position.y = tk.to.y + bob;
        tk.body.scale.setScalar(sc);
        tk.body.rotation.x = 0;
      }
      // Blick: beim Laufen in Laufrichtung, sonst leicht zur Kamera; im Wirbelwind dreht man sich
      if (tk.spin && (tk.t < 1 || held)) tk.obj.rotation.y += dt * 14;
      else {
        // Zwischen zwei Hüpfern weiter in Laufrichtung schauen, erst nach einer Pause zur Kamera drehen
        tk.still = tk.t < 1 || tk.hopping ? 0 : tk.still + dt;
        const toCam = tk.still > 1.2;
        const arrived = tk.t >= 1 && !tk.queue.length;
        const want =
          tk.look !== null && arrived
            ? tk.look
            : toCam
              ? Math.atan2(this.camera.position.x - tk.obj.position.x, this.camera.position.z - tk.obj.position.z)
              : tk.facing;
        let d = want - tk.obj.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        tk.obj.rotation.y += d * Math.min(1, dt * (toCam ? 4 : 10));
      }
    }
    const act = activeId ? this.tokens.get(activeId) : undefined;
    if (act) {
      // Auf der Fähre fährt der Ring mit
      const rp = act.hold ? act.obj.position : act.to;
      this.ring.position.set(rp.x, act.hold ? rp.y - 0.05 : act.to.y + 0.02, rp.z);
      this.ring.scale.setScalar(1 + Math.sin(t * 5) * 0.06);
    }
    // Würfel: springt der Figur auf den Kopf, die geht dabei in die Knie
    this.rollDice.frame(dt, now, act ? this.tmp.set(act.to.x, act.to.y, act.to.z) : null, this.camera, spacePos);
    if (act && act.t >= 1 && !act.hold) {
      if (this.rollDice.squash < 1) {
        const q = this.rollDice.squash;
        act.body.scale.set(act.body.scale.x * (1 + (1 - q) * 0.6), act.body.scale.y * q, act.body.scale.z * (1 + (1 - q) * 0.6));
      }
      if (this.rollDice.close) act.obj.position.y = act.to.y;
      act.body.rotation.z = this.rollDice.wiggle ? Math.sin(now / 31) * 0.07 * this.rollDice.wiggle : 0;
    }
    // Startwürfeln: Würfel über jeder Figur, erst wirbelnd, dann mit der Zahl zur Kamera
    for (const [id, d] of this.orderDice) {
      const tk = this.tokens.get(id);
      if (!tk) continue;
      const p = tk.obj.position;
      d.die.position.set(p.x, tk.to.y + 2.1, p.z);
      if (d.val === null || now - d.since < 550) {
        d.die.rotation.x += dt * 9;
        d.die.rotation.y += dt * 7;
        d.die.position.y += Math.abs(Math.sin(t * 9 + p.x)) * 0.25;
      } else {
        const toCam = this.camera.position.clone().sub(d.die.position).normalize();
        d.die.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(dieFaceNormal(d.val, 6), toCam), 1 - Math.exp(-dt * 14));
      }
      if (d.rank) d.rank.position.set(p.x, tk.to.y + 3.05 + Math.sin(t * 4 + p.x) * 0.06, p.z);
    }
    for (const { g } of this.traps.values()) {
      const k = g.userData.mark as THREE.Object3D;
      k.position.y = 1.0 + Math.sin(t * 3) * 0.07;
      k.rotation.y = t * 1.5;
    }
    if (this.beeBubble) this.beeBubble.position.y = this.beeHome.y + 1.15 + Math.sin(t * 3) * 0.05;
    if (this.stepSprite && act) this.stepSprite.position.set(act.obj.position.x, act.obj.position.y + 2.0, act.obj.position.z);
    this.choices.children.forEach((g, i) => (g.children[0].position.y = 1.2 + Math.sin(t * 5 + i) * 0.15));

    // Kamera: beim Pokal-Ereignis auf den Pokal schauen
    const watchTrophy = this.trophyShake || this.trophyAnim?.mode === 'fly' || this.trophyAnim?.mode === 'grow';
    // Beim Spendieren fliegt die Kamera mit dem Geschenk zum Beschenkten
    const gift = this.ev?.gift && this.ev.giftTo && this.ev.gift.visible ? this.ev.gift.position : (this.giftHold ?? undefined);
    // Die Hummel auf dem Weg zum Opfer und zurück: Kamera fliegt mit
    const beeFly = this.animBee(dt, t, activeId);
    this.animFerries(now, t);
    this.animKeeper(t);
    for (const f of this.falls) animWaterfall(f, t);
    if (this.cake) animCake(this.cake, t);
    const lootAt = this.animCherries(now, dt, t);
    const look = this.orderDice.size ? spacePos(BOARD.start) : watchTrophy ? this.trophy.position : (gift ?? beeFly ?? lootAt);
    this.easeInsets(dt);
    this.updateCamera(dt, act, look);
    for (const ic of this.icons) ic.rotation.y = this.cam.az;
    this.ghosts.update(dt, this.camera.position, () => this.mustSee(act));
    this.renderer.render(this.scene, this.camera);
  }

  /** Was frei sichtbar sein muss: Figuren, der Pokal und die nächsten Felder; in der Übersicht alle Felder */
  private mustSee(act?: Tok) {
    const up = (v: THREE.Vector3, h: number) => v.clone().setY(v.y + h);
    const out = [...this.tokens.values()].map((tk) => up(tk.obj.position, 0.6));
    out.push(up(this.trophy.position, 0.5));
    if (this.overview) return out.concat(BOARD.spaces.map((sp) => spacePos(sp.id)));
    const me = act ?? (this.meId ? this.tokens.get(this.meId) : undefined);
    if (!me) return out;
    // Kopf, Füße und die nächsten vier Schritte (an Abzweigungen beide Wege)
    out.push(up(me.obj.position, 1.1), up(me.obj.position, 0.1));
    let ids = [me.space];
    for (let k = 0; k < 4; k++) {
      ids = ids.flatMap((id) => BOARD.spaces[id]?.next ?? []);
      out.push(...ids.map(spacePos));
    }
    return out;
  }

  /** Fähren schaukeln am Anleger, fahren beim Übersetzen hinüber und kehren danach leer zurück */
  private animFerries(now: number, t: number) {
    if (this.boat) {
      this.boat.position.y = -0.36 + Math.sin(t * 1.3) * 0.04;
      this.boat.rotation.z = Math.sin(t * 1.1) * 0.05;
    }
    const ease = (u: number) => u * u * (3 - 2 * u);
    let i = 0;
    for (const f of this.ferries.values()) {
      const b = f.boat;
      const bob = Math.sin(t * 1.3 + i) * 0.04;
      i++;
      const r = f.ride;
      let wantRot = f.homeRot;
      if (r) {
        const e = (now - r.start) / 1000;
        const u = clamp01((e - r.wait) / r.dur);
        if (u > 0 && u < 1) {
          b.position.lerpVectors(r.from, r.to, ease(u));
          wantRot = Math.atan2(r.to.x - r.from.x, r.to.z - r.from.z);
        } else wantRot = u >= 1 && !r.back ? Math.atan2(r.to.x - r.from.x, r.to.z - r.from.z) : b.rotation.y;
        if (u >= 1) {
          if (r.back) f.ride = null;
          // angelegt: sobald die Figur ausgestiegen ist, leer zurück zum eigenen Anleger
          else if (this.rider !== r.pid) f.ride = { pid: '', from: b.position.clone(), to: f.home.clone(), start: now, wait: 1.2, dur: 3.2, back: true };
        }
      }
      let d = wantRot - b.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      b.rotation.y += d * 0.08;
      b.position.y = 0.05 + bob;
      b.rotation.z = Math.sin(t * 1.1 + i) * 0.04;
    }
  }

  /** Bewegt die Hummel; gibt ihre Position zurück, wenn die Kamera ihr folgen soll */
  /** Papagei: wippt leicht, winkt mit dem Flügel und spricht, solange jemand am Laden steht */
  private animKeeper(t: number) {
    const k = this.keeper;
    if (!k) return;
    const wing = k.getObjectByName('wave');
    if (wing) wing.rotation.z = this.shopOn ? 2.2 + Math.sin(t * 10) * 0.45 : 0;
    const base = k.userData.y ?? (k.userData.y = k.position.y);
    k.position.y = base + (this.shopOn ? Math.abs(Math.sin(t * 5)) * 0.08 : Math.abs(Math.sin(t * 1.6)) * 0.02);
    if (this.keeperBubble) {
      this.keeperBubble.position.y = base + 1.6 + Math.sin(t * 3) * 0.05;
      const sc = 0.45 * (1 + Math.sin(t * 4) * 0.03);
      const sp = this.keeperBubble;
      sp.scale.set((sp.scale.x / sp.scale.y) * sc, sc, 1);
    }
  }

  private animBee(dt: number, t: number, activeId: string | null): THREE.Vector3 | undefined {
    const b = this.bee;
    if (!b) return undefined;
    animBee(b, t);
    if (this.beeGone) {
      b.visible = false;
      return undefined;
    }
    b.visible = true;
    this.beeBack = Math.min(1, this.beeBack + dt * 1.5);
    b.scale.setScalar(Math.max(0.01, easeOutBack(this.beeBack)) * 1.3);
    const tk = this.beeTo ? this.tokens.get(this.beeTo.pid) : undefined;
    const target = tk ? tk.to.clone().add(new THREE.Vector3(0.55, 1.35, 0.25)) : this.beeHome.clone().add(new THREE.Vector3(Math.sin(t * 0.7) * 0.5, 0, Math.cos(t * 0.9) * 0.35));
    const prev = b.position.clone();
    const d = b.position.distanceTo(target);
    // schnell, aber nicht ruckartig; auf langen Wegen leicht im Bogen
    const k = 1 - Math.exp(-dt * (d > 3 ? 2.2 : 3.2));
    b.position.lerp(target, k);
    b.position.y += Math.min(1, d / 6) * dt * 2;
    const v = b.position.clone().sub(prev);
    const want = v.lengthSq() > 1e-6 ? Math.atan2(v.x, v.z) : Math.atan2(this.camera.position.x - b.position.x, this.camera.position.z - b.position.z);
    let dr = want - b.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    b.rotation.y += dr * Math.min(1, dt * 6);
    // Lieferung: beim Auftraggeber angekommen, Pokal abgeben und in einer Konfettiwolke verschwinden
    if (this.beeTo?.carry && tk && d < 0.35) {
      this.beeLoot.visible = false;
      this.beeGone = true;
      this.fx.burst(b.position.clone(), ['#ffc23d', '#2b2340', '#ff5d8f', '#ffd166', '#ffffff'], 50, 4, 6);
      sfx.trophy();
      return undefined;
    }
    const flying = !!this.beeTo && (this.beeTo.pid !== activeId || this.beeTo.carry) && d > 0.5;
    return flying ? b.position : undefined;
  }

  private animTrophy(now: number, dt: number, t: number) {
    const tr = this.trophy;
    const hover = (p: THREE.Vector3) => p.y + 0.35 + Math.sin(t * 2) * 0.12;
    const a = this.trophyAnim;
    tr.rotation.z = this.trophyShake ? Math.sin(t * 30) * 0.12 : 0;
    tr.visible = !this.trophyGone || !!a;
    if (!a) {
      tr.position.set(this.trophyTo.x, hover(this.trophyTo), this.trophyTo.z);
      tr.rotation.y += dt * 1.2;
      tr.scale.setScalar(1);
      return;
    }
    const e = (now - a.start) / 1000 / a.dur;
    if (a.mode === 'grow') {
      const u = clamp01(e);
      if (!a.via) {
        // erstes Bild: Funkenregen, dann wächst der Pokal
        this.fx.burst(this.trophyTo.clone().setY(this.trophyTo.y + 0.6), ['#ffd166', '#fff3b0', '#ffffff'], 36, 3.5, 5);
        a.via = this.trophyTo;
      }
      tr.position.set(this.trophyTo.x, hover(this.trophyTo), this.trophyTo.z);
      tr.scale.setScalar(Math.max(0.011, easeOutBack(u)));
      tr.rotation.y += dt * 6;
    } else if (a.mode === 'fly') {
      // Pokal-Wanderung: hoher Bogen zum neuen Platz
      const u = clamp01(e);
      const ease = u * u * (3 - 2 * u);
      tr.position.lerpVectors(a.from, this.trophyTo, ease);
      tr.position.y = a.from.y + (hover(this.trophyTo) - a.from.y) * ease + Math.sin(Math.PI * u) * 4.5;
      tr.rotation.y += dt * 8;
    } else {
      // Eingesammelt: schrumpft in die Figur, ein neuer Pokal wächst woanders aus dem Boden
      const u1 = clamp01(e / 0.3);
      if (e < 0.3) {
        tr.position.lerpVectors(a.from, a.via!.clone().setY(a.via!.y + 0.8), u1);
        tr.scale.setScalar(1 - u1 * 0.9);
      } else if (e < 0.55 || this.trophyGone) {
        // Ist der Pokal erst mal weg (Torte), wächst hier noch kein neuer
        tr.scale.setScalar(0.001);
      } else {
        if (tr.scale.x < 0.01) this.fx.burst(this.trophyTo.clone().setY(this.trophyTo.y + 0.6), ['#ffd166', '#fff3b0', '#ffffff'], 30, 3.5, 5);
        const u = clamp01((e - 0.55) / 0.45);
        tr.position.set(this.trophyTo.x, hover(this.trophyTo), this.trophyTo.z);
        tr.scale.setScalar(Math.max(0.011, easeOutBack(u)));
      }
      tr.rotation.y += dt * 6;
    }
    if (e >= 1) {
      if (a.mode === 'grow') sfx.trophy();
      this.trophyAnim = null;
      tr.scale.setScalar(1);
      tr.visible = !this.trophyGone;
    }
  }

  // ---------- Schnapp-Kirschen ----------

  /** Kirschen aus dem Spielstand übernehmen: neue wachsen, verschwundene schnappen zu bzw. welken */
  private updateCherries(s: GameState, now: number) {
    const want = s.cherries ?? {};
    const ph = s.phase;
    const snapping = ph.k === 'event' && ph.kind === 'cherry';
    for (const [k, owner] of Object.entries(want)) {
      const id = Number(k);
      const have = this.cherries.get(id);
      if (have && have.owner === owner && !have.gone) continue;
      if (have) this.scene.remove(have.g);
      const p = s.players[owner];
      const col = !p ? '#d81e5b' : s.settings.mode === 'teams' ? (p.team === 0 ? '#3a86ff' : '#ef476f') : (CHAR_BY_ID[p.char]?.color ?? '#d81e5b');
      const g = buildCherry(col);
      // Am Feldrand, nach außen (zur Kamera hin), damit Figuren auf dem Feld Platz haben
      const at = spacePos(id);
      const c = boardCenter();
      const out = new THREE.Vector3(at.x - c.x, 0, at.z - c.z);
      if (out.lengthSq() < 0.01) out.set(0, 0, 1);
      out.normalize().multiplyScalar(0.55);
      at.add(out).setY(at.y - 0.28);
      g.position.copy(at);
      g.scale.setScalar(0.01);
      this.scene.add(g);
      this.cherries.set(id, { g, owner, born: now, snap: 0, gone: 0, at });
      this.fx.burst(at.clone().setY(at.y + 0.5), ['#ff5d8f', '#ffffff', col, '#3aa35b'], 26, 3, 4);
      sfx.item();
    }
    for (const [id, c] of this.cherries) {
      if (want[id] === c.owner || c.gone) continue;
      // Weg: beim Zuschnappen erst noch schnappen, sonst gleich welken
      if (snapping && ph.stage === 'announce') c.snap = now;
      c.gone = now + (c.snap ? 1700 : 0);
    }
    // Pokal fliegt von der Kirsche zum Besitzer
    if (snapping && ph.stage === 'result' && ph.loot === 'trophy' && ph.other && !this.loot && this.lootDone !== ph.pid + ph.other + s.round) {
      this.lootDone = ph.pid + ph.other + s.round;
      const g = buildTrophy();
      g.scale.setScalar(0.5);
      this.scene.add(g);
      this.loot = { g, from: ph.pid, to: ph.other, start: now };
    }
  }

  /** Kirschen wippen, schauen zur Kamera, schnappen zu; gibt die Position des fliegenden Pokals zurück */
  private animCherries(now: number, dt: number, t: number): THREE.Vector3 | undefined {
    for (const [id, c] of this.cherries) {
      const body = c.g.userData.body as THREE.Group;
      const mouth = c.g.userData.mouth as THREE.Group;
      const age = (now - c.born) / 1000;
      let sc = Math.max(0.01, easeOutBack(clamp01(age / 0.6)));
      body.position.y = Math.abs(Math.sin(t * 3 + id)) * 0.08;
      mouth.scale.y = 1;
      if (c.snap) {
        // Zuschnappen: hochspringen, Mund auf und zu
        const e = (now - c.snap) / 1000;
        body.position.y = Math.sin(Math.min(1, e / 0.5) * Math.PI) * 0.7;
        mouth.scale.y = 1 + Math.abs(Math.sin(e * 14)) * 3.5;
        sc *= 1 + Math.sin(Math.min(1, e / 0.5) * Math.PI) * 0.35;
      }
      if (c.gone && now >= c.gone) {
        // Welken: schrumpfen und in einer Wolke verschwinden
        const e = (now - c.gone) / 1000;
        sc *= Math.max(0, 1 - e / 0.45);
        if (e >= 0.45) {
          this.fx.burst(c.at.clone().setY(c.at.y + 0.5), ['#ff5d8f', '#ffffff', '#3aa35b'], 20, 2.5, 3);
          this.scene.remove(c.g);
          this.cherries.delete(id);
          continue;
        }
      }
      c.g.scale.setScalar(sc);
      const want = Math.atan2(this.camera.position.x - c.g.position.x, this.camera.position.z - c.g.position.z);
      c.g.rotation.y += angDiff(want, c.g.rotation.y) * Math.min(1, dt * 5);
    }
    const l = this.loot;
    if (!l) return undefined;
    const a = this.tokens.get(l.from);
    const b = this.tokens.get(l.to);
    const e = (now - l.start) / 1000 / 1.5;
    if (!a || !b || e >= 1) {
      if (b) this.fx.burst(b.obj.position.clone().setY(b.obj.position.y + 1.2), ['#ffd166', '#fff3b0', '#ffffff'], 30, 3.5, 5);
      this.scene.remove(l.g);
      this.loot = null;
      return undefined;
    }
    const u = e * e * (3 - 2 * e);
    l.g.position.lerpVectors(a.obj.position, b.obj.position, u);
    l.g.position.y += 1.2 + Math.sin(Math.PI * e) * 2.5;
    l.g.rotation.y += dt * 8;
    return l.g.position;
  }

  // ---------- Kamera ----------

  /** Einstellung der Kamera: was im Bild sein soll und wie nah sie herangeht */
  private view: { k: 'follow' | 'plan' | 'spot' | 'board'; key: string; since: number; pts: THREE.Vector3[]; min: number; max: number; lift: number; side: number } = {
    k: 'follow', key: '', since: 0, pts: [], min: 12, max: 20, lift: 0, side: 0,
  };

  /** Regie: Jede Phase bekommt ihre Einstellung. So sehen auch die, die gerade warten, worum es geht. */
  private plan(s: GameState, me: string | null) {
    const ph = s.phase;
    const pid = 'pid' in ph ? ph.pid : null;
    const at = pid ? this.tokens.get(pid) : undefined;
    const set = (k: typeof this.view.k, key: string, pts: THREE.Vector3[], min: number, max: number, lift = 0, side = 0) => {
      if (this.view.key === key) Object.assign(this.view, { pts });
      else this.view = { k, key, since: performance.now(), pts, min, max, lift, side };
    };
    const up = (id: number) => spacePos(id);
    const id = `${s.round}:${s.turnIdx}:${pid}`;
    switch (ph.k) {
      case 'order':
        return set('plan', 'order', [...this.tokens.values()].map((t) => t.to.clone()), 10, 16, 0.8);
      case 'show':
      case 'lobby':
        return set('board', ph.k, [], 0, 0);
      case 'roundIntro':
        // Rundenanfang: Da steht der Pokal!
        return s.trophyBack || s.trophyAt < 0 ? set('board', `r${s.round}`, [], 0, 0) : set('spot', `r${s.round}`, [up(s.trophyAt)], 13, 13, -2.2);
      case 'turn':
        // Wer ist dran, wo geht es lang, was liegt in Reichweite?
        return set('plan', `turn${id}`, [at!.to.clone(), ...this.rollDice.goals.map(up)], 11.5, 19);
      case 'roll':
        return set('plan', `roll${id}`, [at!.to.clone(), ...this.rollDice.goals.map(up)], 11.5, 19);
      case 'branch':
        return set('plan', `branch${id}${ph.options}`, [at!.to.clone(), ...ph.options.map(up)], 11.5, 18, 0.4);
      case 'shop':
      case 'bee': {
        const st = ph.k === 'shop' ? BOARD.shop : BOARD.bee;
        return set('plan', ph.k + id, [new THREE.Vector3(wx(st!.at[0]), PLATEAU, wz(st!.at[1])), new THREE.Vector3(st!.x, PLATEAU, st!.z)], 9.5, 12, 0.7, 0.8);
      }
      case 'trophy':
      case 'plant':
      case 'ferry':
        return ph.k === 'ferry' && ph.ride ? set('follow', 'ride' + id, [], 14, 14) : set('spot', ph.k + id, [at!.to.clone()], 11.5, 11.5, 0.5);
      case 'event':
        // Ereignisse mit Weitblick (Kanone, Wirbelwind, Pokal-Wanderung) brauchen mehr Platz als Streiche
        return set('follow', `ev${id}${ph.kind}`, [], ph.kind && ['cannon', 'swap', 'trophy'].includes(ph.kind) ? 15 : 11.5, 0, 0.6);
      default:
        void me;
        return set('follow', ph.k + id, [], 12.5, 12.5, 0.2);
    }
  }

  /** Abstand und Blickpunkt, damit alle Punkte ins Bild passen */
  private frameOf(pts: THREE.Vector3[], az: number, el: number, tanH: number, aspect: number) {
    const [rx, rz, ux, uz] = [Math.cos(az), -Math.sin(az), -Math.sin(az), -Math.cos(az)];
    const xs = pts.map((p) => p.x * rx + p.z * rz);
    const ys = pts.map((p) => p.x * ux + p.z * uz);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
    return {
      look: new THREE.Vector3(mx * rx + my * ux, PLATEAU, mx * rz + my * uz),
      // vorn im Bild ist alles größer, dafür ein kleiner Zuschlag
      dist: Math.max(((x1 - x0) / 2 + 1.3) / (tanH * aspect), (((y1 - y0) / 2) * Math.sin(el) + 1.6) / tanH) + ((y1 - y0) / 2) * Math.cos(el),
    };
  }

  /**
   * Kamera: folgt dem, der dran ist (bzw. dem Ereignis). Sie kreist dabei um die Brettmitte,
   * sodass sie immer von außen auf das Geschehen schaut und die Torte nichts verdeckt.
   * Vor dem Wurf zeigt sie die Felder in Reichweite, beim Wurf geht sie nah heran, beim Laufen schaut sie voraus.
   * Übersicht: das ganze Brett von oben. Selbst umschauen: ziehen, zoomen, drehen (siehe bindPointer).
   */
  private updateCamera(dt: number, act?: Tok, look?: THREE.Vector3) {
    const aspect = this.camera.aspect;
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const me = this.meId ? this.tokens.get(this.meId) : undefined;
    const focus = act ?? me;
    const pos = look ?? focus?.obj.position;
    const c = boardCenter();
    const v = this.view;
    const now = performance.now();
    // Schmales Bild (Handy hochkant): etwas mehr Abstand; großer Bildschirm: man sitzt weiter weg, also ruhig nah
    const narrow = 1 / Math.max(0.6, Math.min(1, aspect * 1.3));
    let target: THREE.Vector3;
    let dist: number;
    let el = CAM_EL;
    let az = this.cam.az;
    /** Blickrichtung von der Mitte zum Geschehen */
    const azTo = (p: THREE.Vector3) => (Math.hypot(p.x - c.x, p.z - c.z) < 1 ? this.cam.az : Math.atan2(p.x - c.x, p.z - c.z));
    if (this.free && !this.pointers.size && now - this.freeAt > FREE_BACK) {
      this.free = null;
      this.syncButtons();
    }
    let ease = 3;
    if (this.free) {
      target = this.free.look.clone();
      dist = this.free.dist;
      az = this.free.az;
      el = this.free.el;
    } else if (this.overview) {
      const fit = this.topFit();
      target = fit.look.clone();
      el = TOP_EL;
      dist = fit.dist;
      az = fit.az;
    } else if ((!look && v.k === 'board') || !pos) {
      target = new THREE.Vector3(c.x, 0, c.z);
      dist = Math.min(this.topDist(), 44);
    } else if (look) {
      target = pos.clone();
      dist = 13.5 * narrow;
      az = azTo(pos);
    } else if (this.rollDice.close) {
      // Der Wurf: ganz nah ran
      target = focus!.to.clone().setY(0);
      target.y = 1.1;
      dist = 9.2 * narrow;
      el = 0.8;
      az = azTo(pos);
      ease = 4.5;
    } else if (v.k !== 'follow' && v.pts.length) {
      // An den Ständen von der Seite: So steht niemand vor dem anderen
      az = azTo(v.k === 'spot' ? v.pts[0] : pos) + v.side;
      const f = this.frameOf(v.pts, az, el, tanH, aspect);
      target = f.look;
      // Sehr weit weg wird alles winzig: lieber nah bei der Figur bleiben
      const max = v.max * narrow;
      if (v.k === 'plan' && f.dist > max) target.lerp(v.pts[0], Math.min(0.75, (f.dist / max - 1) * 1.6));
      dist = Math.max(v.min * narrow, Math.min(max, f.dist));
      // Zugwechsel: erst kurz von weiter oben, dann heran
      if (v.key.startsWith('turn') && now - v.since < 700) dist = Math.max(dist, 20 * narrow);
    } else {
      target = pos.clone();
      // Beim Laufen schaut die Kamera ein Stück voraus
      if (focus && focus.hopping) target.add(new THREE.Vector3(Math.sin(focus.facing) * 1.4, 0, Math.cos(focus.facing) * 1.4));
      dist = v.min * narrow;
      az = azTo(pos);
    }
    if (!this.free) {
      if (!this.rollDice.close || this.overview) target.y = PLATEAU;
      target.y += this.overview ? 0 : v.lift;
    }
    const moving = !!look || (!!focus && focus.t < 1);
    const k = 1 - Math.exp(-dt * (this.free ? 14 : moving ? 6 : ease));
    // Drehen langsamer als Folgen, damit einem nicht schwindlig wird
    const kAz = 1 - Math.exp(-dt * (this.free ? 14 : 1.8));
    const kD = 1 - Math.exp(-dt * (this.free ? 14 : ease * 0.85));
    this.camLook.lerp(target, k);
    this.cam.az += angDiff(az, this.cam.az) * kAz;
    this.cam.el += (el - this.cam.el) * kD;
    this.cam.dist += (dist - this.cam.dist) * kD;
    const { az: a, el: e, dist: d } = this.cam;
    // In der Übersicht kein Nebel (die Kamera ist weit weg); nah dran blendet er den Horizont weich aus
    const far = this.overview || d > 20;
    this.fog.near = far ? 400 : 30;
    this.fog.far = far ? 500 : 70;
    this.camera.position.set(this.camLook.x + Math.sin(a) * Math.cos(e) * d, this.camLook.y + Math.sin(e) * d, this.camLook.z + Math.cos(a) * Math.cos(e) * d);
    this.camera.lookAt(this.camLook);
  }

  private fit: { key: string; look: THREE.Vector3; az: number; dist: number } | null = null;
  /** Übersicht: das Brett so drehen, dass es den Bildschirm am besten ausfüllt */
  private topFit() {
    const { aspect } = this.camera;
    const key = `${BOARD.id}:${aspect.toFixed(2)}`;
    if (this.fit?.key === key) return this.fit;
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const ps = BOARD.spaces.map((sp) => spacePos(sp.id));
    let best = { key, look: boardCenter(), az: 0, dist: Infinity };
    for (let i = 0; i < 36; i++) {
      const az = (i / 36) * Math.PI * 2;
      // Achsen des Bildschirms auf dem Boden: rechts (rx, rz) und nach oben (ux, uz)
      const [rx, rz, ux, uz] = [Math.cos(az), -Math.sin(az), -Math.sin(az), -Math.cos(az)];
      const xs = ps.map((p) => p.x * rx + p.z * rz);
      const ys = ps.map((p) => p.x * ux + p.z * uz);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const dist = Math.max(((x1 - x0) / 2 + 2.2) / (tanH * aspect), ((y1 - y0) / 2 + 2.6) / tanH);
      // ein kleiner Vorteil für die gewohnte Richtung, damit sich das Bild nicht ohne Grund dreht
      if (dist * (i ? 1.03 : 1) >= best.dist) continue;
      const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
      best = { key, look: new THREE.Vector3(mx * rx + my * ux, PLATEAU, mx * rz + my * uz), az, dist };
    }
    return (this.fit = best);
  }

  /** Abstand, aus dem das ganze Brett von oben ins Bild passt */
  private topDist() {
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return ((BOARD.extent ?? 10) * 1.05) / (tanH * Math.min(1, this.camera.aspect));
  }

  // ---------- Eingabe ----------

  /**
   * Selbst umschauen: Ein Finger (oder die Maus) verschiebt die Karte, zwei Finger zoomen und drehen,
   * das Mausrad zoomt, rechte Maustaste dreht und neigt. Ein kurzes Antippen wählt an Abzweigungen den Weg.
   */
  private bindPointer(cv: HTMLCanvasElement) {
    const startFree = () => {
      this.freeAt = performance.now();
      if (this.free) return this.free;
      this.free = { look: this.camLook.clone(), az: this.cam.az, el: this.cam.el, dist: this.cam.dist };
      this.overview = false;
      this.syncButtons();
      return this.free;
    };
    const clampLook = (f: NonNullable<BoardView3D['free']>) => {
      const c = boardCenter();
      const r = (BOARD.extent ?? 10) * 1.05;
      const dx = f.look.x - c.x;
      const dz = f.look.z - c.z;
      const l = Math.hypot(dx, dz);
      if (l > r) {
        f.look.x = c.x + (dx / l) * r;
        f.look.z = c.z + (dz / l) * r;
      }
      f.dist = Math.max(4.5, Math.min(this.topDist() * 1.15, f.dist));
      f.el = Math.max(0.55, Math.min(TOP_EL, f.el));
    };
    const pan = (dx: number, dy: number) => {
      const f = startFree();
      const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const per = (2 * f.dist * tanH) / this.freeH;
      const right = new THREE.Vector3(Math.cos(f.az), 0, -Math.sin(f.az));
      const fwd = new THREE.Vector3(-Math.sin(f.az), 0, -Math.cos(f.az));
      f.look.addScaledVector(right, -dx * per).addScaledVector(fwd, (dy * per) / Math.max(0.5, Math.sin(f.el)));
      clampLook(f);
    };
    const pinchOf = () => {
      const [p, q] = [...this.pointers.values()];
      return { d: Math.hypot(q.x - p.x, q.y - p.y), a: Math.atan2(q.y - p.y, q.x - p.x), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
    };
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      if (this.pointers.size === 1) this.drag = { moved: false, x: e.clientX, y: e.clientY };
      else if (this.pointers.size === 2 && this.drag) {
        this.drag.moved = true;
        this.drag.pinch = pinchOf();
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      const d = this.drag;
      if (!p || !d) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.moved = true;
      if (this.pointers.size >= 2 && d.pinch) {
        const now = pinchOf();
        const f = startFree();
        f.dist *= d.pinch.d / Math.max(10, now.d);
        f.az += angDiff(now.a, d.pinch.a);
        clampLook(f);
        pan(now.mx - d.pinch.mx, now.my - d.pinch.my);
        d.pinch = now;
      } else if (p.button === 2 || e.shiftKey) {
        // Maus: rechts ziehen dreht (waagrecht) und neigt (senkrecht)
        const f = startFree();
        f.az -= dx * 0.008;
        f.el += dy * 0.005;
        clampLook(f);
      } else pan(dx, dy);
    });
    const up = (e: PointerEvent) => {
      const d = this.drag;
      const tap = !!d && !d.moved && this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2 && d) d.pinch = undefined;
      if (!this.pointers.size) this.drag = null;
      if (tap && e.type === 'pointerup') this.pick(e);
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const f = startFree();
        f.dist *= Math.exp(e.deltaY * 0.0015);
        clampLook(f);
      },
      { passive: false },
    );
  }

  private pick(e: PointerEvent) {
    if (!this.choices.children.length || !this.onChoose) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObjects(this.choices.children, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && o.userData.to === undefined) o = o.parent;
    if (o) this.onChoose(o.userData.to as number);
  }

  /** Schwebender Text (+3, Pokal!) über einer Figur, als HTML */
  floatText(pid: string | null, _s: GameState, text: string, color: string) {
    const tk = pid ? this.tokens.get(pid) : undefined;
    const p = tk ? tk.to.clone().add(new THREE.Vector3(0, 1.8, 0)) : new THREE.Vector3(0, 2, 0);
    p.project(this.camera);
    const el = document.createElement('div');
    el.className = 'float3d';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${((p.x + 1) / 2) * 100}%`;
    el.style.top = `${((1 - p.y) / 2) * 100}%`;
    this.wrap.append(el);
    setTimeout(() => el.remove(), 1700);
  }
}
