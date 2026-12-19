import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtSim, type RtSnap } from './types';

/**
 * Tandem-Tour (Trial-Rennen, von der Seite): Nur zwei Knöpfe, Gas und Bremse.
 * Gas hebt das Vorderrad (am Hang und beim Anfahren stärker), Bremse drückt die Nase runter.
 * In der Luft dreht Gas das Rad nach hinten, Bremse nach vorne. Wer schief landet oder sich
 * überschlägt, stürzt und fängt am letzten Kontrollpunkt wieder an.
 * Im 2 gegen 2 sitzt das Team auf einem Tandem: Einer gibt Gas, der andere bremst.
 */
export const BIKE = {
  len: 200,
  g: 14,
  acc: 7,
  brake: 9,
  drag: 0.35,
  maxSpeed: 9,
  /** Kippen am Boden: Gas hebt die Nase, Feder zieht zurück, Dämpfung */
  lift: 3.4,
  hillLift: 9,
  push: 5,
  spring: 7,
  damp: 3.2,
  /** Drehen in der Luft */
  air: 4.2,
  /** Sturz: zu weit hinten oder schiefe Landung */
  flip: 1.25,
  landBack: 1.0,
  landFront: 0.6,
  crashTime: 1.4,
  checkpoint: 20,
  duration: 50000,
};

/** Hindernis: Schanze (sanft hoch, steil runter) oder Stufe (steil hoch, oben flach, sanft runter) */
export interface Ramp {
  x: number;
  h: number;
  w: number;
  step: boolean;
}

/** Strecke: sanfte Hügel plus Sprungschanzen (für alle gleich, hängt vom Seed ab) */
export function bikeHills(rng: Rng) {
  const p1 = rng.next() * 6;
  const p2 = rng.next() * 6;
  const ramps: Ramp[] = [];
  let k = 0;
  for (let x = 20; x < BIKE.len - 14; x += 14 + rng.next() * 9, k++) {
    const step = k % 2 === 1;
    ramps.push(step ? { x, h: 1.1 + rng.next() * 0.6, w: 1.6 + rng.next() * 0.6, step } : { x, h: 1.1 + rng.next() * 0.9, w: 2.6 + rng.next() * 1.2, step });
  }
  const base = (x: number) => 1.6 * Math.sin(x / 17 + p1) + 0.8 * Math.sin(x / 7.5 + p2);
  const h = (x: number) => {
    if (x < 6) return 0;
    const k = Math.min(1, (x - 6) / 10);
    let y = k * (base(x) - base(6));
    // Schanze: weich ansteigen, dann steil abfallen
    for (const r of ramps) {
      const d = x - r.x;
      if (r.step) {
        // steil hoch, 3 m oben, dann 6 m sanft wieder runter
        if (d > -r.w && d < 0) {
          const u = (d + r.w) / r.w;
          y += r.h * u * u * (3 - 2 * u);
        } else if (d >= 0 && d < 3) y += r.h;
        else if (d >= 3 && d < 9) {
          const u = (d - 3) / 6;
          y += r.h * (1 - u * u * (3 - 2 * u));
        }
      } else if (d > -r.w && d < 0) {
        const u = (d + r.w) / r.w;
        y += r.h * u * u * (3 - 2 * u);
      } else if (d >= 0 && d < 0.6) y += r.h * (1 - d / 0.6);
    }
    return y;
  };
  const slope = (x: number) => (h(x + 0.05) - h(x - 0.05)) / 0.1;
  return { h, slope, ramps };
}

/** Eingabe: Gas (x) und Bremse (Knopf) */
export const bikeInput = (gas: boolean, brake: boolean) => ({ x: gas ? 1 : 0, y: 0, b: brake });

const BOT: Record<Difficulty, { think: number; tol: number; lift: number; err: number }> = {
  easy: { think: 0.34, tol: 0.4, lift: 0.95, err: 0.7 },
  medium: { think: 0.26, tol: 0.32, lift: 0.85, err: 0.55 },
  hard: { think: 0.1, tol: 0.14, lift: 0.65, err: 0.15 },
};

interface Bike {
  ids: string[];
  /** 0 = Boden, 1 = Luft, 2 = gestürzt */
  st: number;
  x: number;
  y: number;
  /** Tempo entlang der Strecke (am Boden) bzw. vx/vy (in der Luft) */
  v: number;
  vx: number;
  vy: number;
  /** Neigung zur Welt und Drehgeschwindigkeit; am Boden p = Neigung zur Strecke */
  a: number;
  p: number;
  w: number;
  crashT: number;
  crashes: number;
  cp: number;
  fin: number;
  gas: boolean;
  brake: boolean;
  bot: { gas: boolean; brake: boolean; think: number; aim: number };
}

export function bikeSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const hills = bikeHills(rng);
  const bikes: Bike[] = teams.map((ids) => ({
    ids,
    st: 0,
    x: 0,
    y: 0,
    v: 0,
    vx: 0,
    vy: 0,
    a: 0,
    p: 0,
    w: 0,
    crashT: 0,
    crashes: 0,
    cp: 0,
    fin: 0,
    gas: false,
    brake: false,
    bot: { gas: false, brake: false, think: 0, aim: 0 },
  }));
  let t = 0;
  const ang = (x: number) => Math.atan(hills.slope(x));

  function botThink(b: Bike, dt: number) {
    const P = BOT[diffs[b.ids.find((id) => diffs[id]) ?? ''] ?? 'medium'];
    const o = b.bot;
    o.think -= dt;
    if (o.think > 0) return;
    o.think = P.think * (0.6 + rng.next() * 0.8);
    if (b.st === 0) {
      // Vorderrad nicht zu hoch kommen lassen
      o.gas = b.p < P.lift + (rng.next() - 0.5) * P.err;
      o.brake = b.p > P.lift + 0.35;
    } else if (b.st === 1) {
      // Lage an die Landestelle anpassen
      const land = ang(b.x + b.vx * 0.35) + 0.12 + o.aim;
      const err = land - (b.a + b.w * 0.25);
      o.gas = err > P.tol;
      o.brake = err < -P.tol;
    } else {
      o.gas = o.brake = false;
      o.aim = (rng.next() - 0.5) * P.err * 2;
    }
  }

  function crash(b: Bike) {
    b.st = 2;
    b.crashT = BIKE.crashTime;
    b.crashes++;
  }

  function stepBike(b: Bike, dt: number) {
    const gas = b.gas ? 1 : 0;
    const brk = b.brake ? 1 : 0;
    if (b.st === 2) {
      b.crashT -= dt;
      if (b.crashT <= 0) {
        b.st = 0;
        b.x = b.cp;
        b.y = hills.h(b.x);
        b.v = b.vx = b.vy = 0;
        b.p = b.w = 0;
        b.a = ang(b.x);
      }
      return;
    }
    if (b.fin) {
      b.v *= Math.exp(-2 * dt);
      b.vx *= Math.exp(-2 * dt);
    }
    if (b.st === 0) {
      const sa = ang(b.x);
      let acc = (b.fin ? 0 : gas * BIKE.acc) - BIKE.g * Math.sin(sa) - BIKE.drag * b.v;
      if (brk && b.v > 0) acc -= BIKE.brake;
      b.v = Math.max(-3, Math.min(BIKE.maxSpeed, b.v + acc * dt));
      if (brk && Math.abs(b.v) < 0.3) b.v = 0;
      // Neigung: Gas hebt die Nase (beim Anfahren und bergauf mehr), Bremse drückt sie runter
      const torque = gas * (BIKE.lift * Math.max(0, 1 - b.v / BIKE.maxSpeed) + BIKE.hillLift * Math.max(0, Math.sin(sa))) - brk * BIKE.push - BIKE.spring * b.p - BIKE.damp * b.w;
      b.w += torque * dt;
      b.p += b.w * dt;
      if (b.p < -0.3) {
        b.p = -0.3;
        b.w = Math.max(0, b.w);
      }
      if (b.p > BIKE.flip) return crash(b);
      const x2 = b.x + b.v * Math.cos(sa) * dt;
      const vy = b.v * Math.sin(sa);
      const yb = b.y + vy * dt - 0.5 * BIKE.g * dt * dt;
      if (yb > hills.h(x2) + 0.03 && b.v > 1) {
        // Boden fällt schneller ab als die Flugbahn: abheben
        b.st = 1;
        b.vx = b.v * Math.cos(sa);
        b.vy = vy;
        b.a = sa + b.p;
        b.x = x2;
        b.y = yb;
      } else {
        b.x = Math.max(0, x2);
        b.y = hills.h(b.x);
        b.a = ang(b.x) + b.p;
      }
    } else {
      b.w += (gas - brk) * BIKE.air * dt;
      b.w *= Math.exp(-0.6 * dt);
      b.a += b.w * dt;
      b.vy -= BIKE.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const gy = hills.h(b.x);
      if (b.y <= gy) {
        const sa = ang(b.x);
        const rel = b.a - sa;
        b.y = gy;
        if (rel > BIKE.landBack || rel < -BIKE.landFront) return crash(b);
        b.st = 0;
        b.v = Math.max(0, b.vx * Math.cos(sa) + b.vy * Math.sin(sa));
        b.p = Math.max(-0.3, rel);
        b.w *= 0.3;
      }
    }
    if (b.x > b.cp + BIKE.checkpoint && b.st === 0) b.cp = Math.floor(b.x / BIKE.checkpoint) * BIKE.checkpoint;
    if (!b.fin && b.x >= BIKE.len) b.fin = Math.max(1, Math.round(t * 1000));
  }

  return {
    step(dt, inputs, bots) {
      t += dt;
      for (const b of bikes) {
        const anyBot = b.ids.some((id) => bots.has(id));
        if (anyBot) botThink(b, dt);
        // Rollen: allein beides; im Tandem gibt der Erste Gas, der Zweite bremst
        let gas = false;
        let brake = false;
        b.ids.forEach((id, k) => {
          const inp = inputs[id];
          const g = bots.has(id) ? b.bot.gas : !!inp && inp.x > 0.3;
          const br = bots.has(id) ? b.bot.brake : !!inp?.b;
          if (b.ids.length === 1) {
            gas = g;
            brake = br;
          } else if (k === 0) gas = g;
          else brake = br;
        });
        b.gas = gas;
        b.brake = brake;
        // kleine Teilschritte für stabile Landungen
        for (let k = 0; k < 2; k++) stepBike(b, dt / 2);
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      bikes.forEach((b, i) => {
        b.ids.forEach((id, k) => (p[id] = [r2(b.x), i, k, b.crashes, r2(b.st === 0 ? b.v : Math.hypot(b.vx, b.vy))]));
      });
      const w: number[] = [];
      for (const b of bikes) w.push(r2(b.x), r2(b.y), r2(b.a), b.st, b.fin ? 1 : 0, (b.gas ? 1 : 0) + (b.brake ? 2 : 0));
      return { t: Math.round(t * 1000), p, w };
    },
    done() {
      return t * 1000 >= duration || bikes.every((b) => b.fin);
    },
    scores() {
      const out: Record<string, number> = {};
      for (const b of bikes) {
        const v = b.fin ? 1000 + Math.round((duration - b.fin) / 100) : Math.round(Math.min(b.x, BIKE.len - 1));
        for (const id of b.ids) out[id] = v;
      }
      return out;
    },
  };
}
