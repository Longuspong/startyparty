import * as THREE from "three";
import { makeRng } from "../core/rng";
import { sfx } from "../ui/sfx";
import { vibrate } from "../ui/dom";
import { textSprite } from "../three/world";
import { Crystal, figure, islandStage, pedestal, skyClouds } from "./kit3d";
import { Particles, Stage3D } from "./stage3d";
import type { MgStart } from "./types";

const ROUNDS = 3;
const MISS = 1500;
const EARLY = 1000;
/** Pause nach jedem Durchgang und Vorlauf am Anfang */
const PAUSE = 1400;
const LEAD = 700;
const COL = { idle: "#9aa0b5", wait: "#ef476f", go: "#2bd46f" };
/** Zu früh getippt (wird als Strafe gezählt) */
const EARLY_MARK = -1;

const cost = (v: number) => (v === EARLY_MARK ? EARLY : v);

/** Kleine Prüfsumme, damit jeder Bot seine eigenen (aber auf allen Geräten gleichen) Zeiten bekommt */
const hash = (s: string) =>
  [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Blitzklatscher: Alle stehen um denselben Kristall. Er wird für alle gleichzeitig grün,
 * und man sieht, wer wann draufhaut. Die Zeit misst jedes Handy selbst (fair bei Funklöchern).
 */
export const reaction: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const delays = Array.from({ length: ROUNDS }, () => 1500 + rng.next() * 2600);
  // Fester Ablauf für alle: wann es rot wird, wann grün, wann der Durchgang endet
  const sched: { w: number; g: number; end: number }[] = [];
  let at = LEAD;
  for (const d of delays) {
    sched.push({ w: at, g: at + d, end: at + d + MISS });
    at += d + MISS + PAUSE;
  }
  const pup = ctx.watch;
  const me = pup ? "" : ctx.me;
  const ids = ctx.teams.flat();
  const start = ctx.start ?? performance.now();

  // Ergebnisse pro Spieler und Durchgang (ms, EARLY_MARK oder MISS)
  const res: Record<string, (number | undefined)[]> = Object.fromEntries(
    ids.map((id) => [id, []]),
  );
  // Bots: Endergebnis steht vorab fest, wird gleichmäßig-zufällig auf die Durchgänge verteilt
  const botPlan: Record<string, number[]> = {};
  const planBots = () => {
    for (const id of ids) {
      const total = ctx.bots?.[id];
      if (total === undefined || id === me || botPlan[id]) continue;
      const r = makeRng((ctx.seed ^ hash(id)) >>> 0);
      const w = Array.from({ length: ROUNDS }, () => 0.75 + r.next() * 0.5);
      const sum = w.reduce((a, b) => a + b, 0);
      const parts = w.map((x) => Math.round((total * x) / sum));
      parts[ROUNDS - 1] += total - parts.reduce((a, b) => a + b, 0);
      botPlan[id] = parts.map((p) => Math.min(MISS, Math.max(150, p)));
    }
  };

  const st = new Stage3D(ctx.root, { bg: "#9fd8f5", shadow: 6 });
  const sc = st.scene;
  sc.add(islandStage(4.4), skyClouds(4, 16, 6, -9));
  const ped = pedestal(0.9, 0.7);
  const crystal = new Crystal(0.85, COL.idle);
  crystal.group.position.set(0, 2.2, 0);
  const fx = new Particles();
  sc.add(ped, crystal.group, fx.group);

  // Figuren im Bogen um den Kristall, die eigene vorne in der Mitte
  const order = [...ids].sort((a, b) => (a === me ? -1 : b === me ? 1 : 0));
  const n = order.length;
  const slots = Array.from({ length: n }, (_, i) =>
    n === 1 ? 0 : -1.9 + (3.8 * i) / (n - 1),
  );
  // Mitte zuerst vergeben
  const byCenter = slots
    .map((a, i) => ({ a, i }))
    .sort((x, y) => Math.abs(x.a) - Math.abs(y.a));
  const R = 2.3;
  const figs = new Map<
    string,
    {
      g: THREE.Group;
      body: THREE.Group;
      home: THREE.Vector3;
      slap: number;
      shake: number;
      tag: THREE.Sprite | null;
      name: THREE.Sprite;
      shown: Set<number>;
    }
  >();
  order.forEach((id, k) => {
    const a = byCenter[k].a;
    const f = figure(ctx.players[id]?.char ?? "fox", id === me ? 0.95 : 0.85);
    const home = new THREE.Vector3(Math.sin(a) * R, 0, Math.cos(a) * R);
    f.g.position.copy(home);
    f.g.rotation.y = Math.atan2(-home.x, -home.z);
    const name = textSprite(id === me ? "DU" : (ctx.players[id]?.name ?? "?"), {
      bg: id === me ? "#ffd166" : "#ffffff",
      size: 44,
      scale: 0.42,
    });
    name.position.set(home.x, 0.12, home.z + 0.55);
    sc.add(f.g, name);
    figs.set(id, {
      ...f,
      home,
      slap: -1,
      shake: 0,
      tag: null,
      name,
      shown: new Set(),
    });
  });

  const camAt = new THREE.Vector3(0, 1.4, 0);
  st.fit(() => {
    const d = st.fitDistance(7.6, 6);
    st.camera.position.set(0, 3.2 + d * 0.22, d + 2.2);
    st.camera.lookAt(camAt);
  });

  st.hud.innerHTML = `<div class="hudtitle" data-title>Gleich geht’s los</div><div class="hudbottom"><div class="hudbig" data-msg></div><div class="hudsub" data-sub></div></div>`;
  const title = st.hud.querySelector<HTMLElement>("[data-title]")!;
  const msg = st.hud.querySelector<HTMLElement>("[data-msg]")!;
  const sub = st.hud.querySelector<HTMLElement>("[data-sub]")!;

  const tagFor = (id: string, text: string, bg: string, color = "#1d1b26") => {
    const f = figs.get(id)!;
    if (f.tag) sc.remove(f.tag);
    f.tag = textSprite(text, { bg, size: 52, scale: 0.5, color });
    f.tag.position.set(f.home.x, 2.05, f.home.z);
    sc.add(f.tag);
  };
  const clearTags = () => {
    for (const f of figs.values()) {
      if (f.tag) sc.remove(f.tag);
      f.tag = null;
    }
  };

  /** Eine Figur haut auf den Kristall (oder zuckt zu früh) */
  const showResult = (id: string, r: number, v: number) => {
    const f = figs.get(id);
    if (!f || f.shown.has(r)) return;
    f.shown.add(r);
    if (v === EARLY_MARK) {
      f.shake = 0.5;
      tagFor(id, "Zu früh!", "#ef476f", "#ffffff");
    } else if (v >= MISS) {
      tagFor(id, "Zu langsam", "#d8d2c4");
    } else {
      f.slap = 0;
      fx.burst(
        crystal.group.position.clone(),
        ["#2bd46f", "#ffd166", "#ffffff"],
        id === me ? 26 : 10,
        3.5,
        5,
      );
      // Wer in diesem Durchgang am schnellsten war, bekommt ein goldenes Schild
      const best = Math.min(
        ...ids
          .map((o) => res[o][r])
          .filter((x): x is number => x !== undefined && x >= 0),
      );
      tagFor(id, `${v} ms`, v <= best ? "#ffd166" : "#ffffff");
      if (id !== me) sfx.tap();
    }
  };

  const total = () =>
    (res[me] ?? []).reduce<number>(
      (a, v) => a + (v === undefined ? 0 : cost(v)),
      0,
    );
  const mir = () => ctx.mirror.send({ sc: total(), rt: res[me] }, true);

  let finished = false;
  let round = -1;
  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    const t = performance.now() - start;
    const r = sched.findIndex((x) => t >= x.w && t < x.end);
    if (r < 0 || res[me][r] !== undefined) return;
    if (t < sched[r].g) {
      res[me][r] = EARLY_MARK;
      sfx.bad();
      vibrate(120);
      msg.textContent = "Zu früh! +1000 ms";
    } else {
      const ms = Math.round(t - sched[r].g);
      res[me][r] = ms;
      sfx.good();
      vibrate(20);
      msg.textContent = `${ms} ms`;
    }
    sub.textContent = `Bisher: ${total()} ms`;
    showResult(me, r, res[me][r]!);
    mir();
  };
  if (me) ctx.root.addEventListener("pointerdown", onTap);

  st.start((dt) => {
    fx.update(dt);
    const t = performance.now() - start;
    const r = sched.findIndex((x) => t < x.end + PAUSE);
    // Neuer Durchgang: Schilder weg
    if (r !== round && r >= 0 && t >= sched[r].w) {
      round = r;
      clearTags();
      title.textContent = `Durchgang ${r + 1}/${ROUNDS}`;
      if (me) {
        msg.textContent = "Warte…";
        sub.textContent = "Noch nicht tippen!";
      }
    }
    // Kristall
    let look: keyof typeof COL = "idle";
    if (r >= 0 && t >= sched[r].w && t < sched[r].end) {
      const green = t >= sched[r].g;
      look = green ? "go" : "wait";
      if (
        green &&
        me &&
        res[me][r] === undefined &&
        msg.textContent !== "JETZT!"
      ) {
        msg.textContent = "JETZT!";
        sub.textContent = "";
        sfx.go();
      }
    }
    // Durchgang vorbei: wer nicht getippt hat, war zu langsam
    for (const [k, x] of sched.entries()) {
      if (t < x.end || !me || res[me][k] !== undefined) continue;
      res[me][k] = MISS;
      msg.textContent = "Zu langsam!";
      sub.textContent = `Bisher: ${total()} ms`;
      showResult(me, k, MISS);
      mir();
    }
    // Die anderen: Bots nach Plan, Menschen sobald ihr Ergebnis da ist
    planBots();
    for (const id of ids) {
      if (id === me) continue;
      const known =
        botPlan[id] ??
        (ctx.mirror.get(id)?.d?.rt as (number | null)[] | undefined);
      if (!known) continue;
      for (let k = 0; k < ROUNDS; k++) {
        const v = known[k];
        if (
          v === undefined ||
          v === null ||
          (res[id][k] !== undefined && figs.get(id)!.shown.has(k))
        )
          continue;
        const x = sched[k];
        // erst dann zeigen, wenn es im gemeinsamen Ablauf so weit ist
        const when = v === EARLY_MARK ? x.w + 300 : v >= MISS ? x.end : x.g + v;
        if (t < when) continue;
        res[id][k] = v;
        showResult(id, k, v);
      }
    }
    // Fertig, sobald der letzte Durchgang vorbei ist
    if (me && !finished && t >= sched[ROUNDS - 1].end + 300) {
      finished = true;
      msg.textContent = `${total()} ms`;
      sub.textContent = "Summe der Reaktionszeiten";
      mir();
      ctx.finish(total());
    }

    crystal.set(COL[look], look === "go" ? 0.6 : look === "wait" ? 0.15 : 0);
    crystal.gem.rotation.y += dt * (look === "go" ? 4 : 0.8);
    crystal.group.position.y = 2.2 + Math.sin(t / 500) * 0.08;
    const s = look === "go" ? 1.12 : 1;
    crystal.group.scale.lerp(new THREE.Vector3(s, s, s), Math.min(1, dt * 10));
    // Figuren: Klatschen = kurz zum Kristall springen
    for (const f of figs.values()) {
      if (f.slap >= 0) {
        f.slap += dt / 0.45;
        const k = Math.sin(Math.min(1, f.slap) * Math.PI);
        f.g.position.lerpVectors(
          f.home,
          new THREE.Vector3(f.home.x * 0.55, 0, f.home.z * 0.55),
          k,
        );
        f.g.position.y = k * 0.7;
        f.body.rotation.x = k * 0.6;
        if (f.slap >= 1) f.slap = -1;
      } else {
        f.g.position.copy(f.home);
        f.body.rotation.x = 0;
      }
      f.shake = Math.max(0, f.shake - dt);
      f.g.position.x += Math.sin(t / 15) * f.shake * 0.25;
      f.body.scale.y =
        (f.body.scale.x || 1) * (1 + Math.sin(t / 300 + f.home.x) * 0.03);
    }
  });

  return {
    stop() {
      if (me) ctx.root.removeEventListener("pointerdown", onTap);
      st.stop();
    },
    score: () =>
      total() +
      sched.filter((_, k) => res[me]?.[k] === undefined).length * MISS,
    live: () =>
      Object.fromEntries(
        ids.map((id) => [
          id,
          res[id].reduce<number>(
            (a, v) => a + (v === undefined ? 0 : cost(v)),
            0,
          ),
        ]),
      ),
  };
};
