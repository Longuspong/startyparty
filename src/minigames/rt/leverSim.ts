import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { r2, type RtSim, type RtSnap } from './types';

/**
 * Wipp-Express: Jedes Team steht auf einer Draisine mit einer großen Wippe.
 * Abwechselnd links und rechts auf das hochstehende Ende springen: Jeder Sprung
 * drückt die Wippe runter und schiebt den Wagen an. Wer auf das Ende springt, das
 * schon unten ist, bringt nichts (und stolpert kurz). Im Takt wird man schnell.
 * Im Duell steuert man beide Seiten selbst, im 2 gegen 2 hat jeder seine Seite.
 */
export const LEVER = {
  len: 150,
  /** so schnell kippt die Wippe nach einem Sprung (Einheiten pro Sekunde, Weg -1..1) */
  swing: 7,
  /** Schub bei einem perfekten Sprung (m/s) */
  push: 1.75,
  /** Wippe ganz oben erwischt (Hebel voll ausgenutzt): Extra-Schub */
  top: 0.93,
  topBonus: 1.7,
  /** Darunter ist das Ende noch zu tief: Sprung verpufft, man stolpert */
  minGain: 0.55,
  drag: 0.5,
  air: 0.28,
  stumble: 0.8,
  /** hoch genug, dass sich jeder volle Sprung lohnt (sonst gewinnt Dauer-Tippen) */
  maxSpeed: 14,
  duration: 50000,
};

/** Wer springt auf welcher Seite? 0 = links, 1 = rechts, -1 = beide (allein im Team) */
export const leverSide = (teams: string[][], id: string) => {
  const t = teams.find((tm) => tm.includes(id));
  if (!t) return -1;
  return t.length === 1 ? -1 : t.indexOf(id) % 2;
};

/** Eingabe: Sprungzähler (wie beim Rudern; verlorene Pakete sind egal) */
export const leverInput = (left: number, right: number) => ({ x: (left % 64) / 100, y: (right % 64) / 100, b: false });

const BOT: Record<Difficulty, { wait: number; jitter: number; miss: number }> = {
  easy: { wait: 0.3, jitter: 0.25, miss: 0.12 },
  medium: { wait: 0.3, jitter: 0.24, miss: 0.11 },
  hard: { wait: 0.08, jitter: 0.07, miss: 0.02 },
};

interface Team {
  ids: string[];
  s: number;
  v: number;
  /** Wippe: -1 = rechts unten (links oben), 1 = links unten */
  a: number;
  target: number;
  fin: number;
  /** pro Seite: zuletzt gesehener Zähler, Luftzeit, Stolpern */
  seen: [number, number];
  air: [number, number];
  trip: [number, number];
  bot: [number, number];
  jumps: number;
  /** Sprung in der Luft: Wirkung erst bei der Landung (Richtung, Stärke) */
  land: [number, number];
}

export function leverSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const T: Team[] = teams.map((ids) => ({
    ids,
    s: 0,
    v: 0,
    a: 1,
    target: 1,
    fin: 0,
    seen: [-1, -1],
    air: [0, 0],
    trip: [0, 0],
    bot: [0.5 + rng.next() * 0.3, 0.5 + rng.next() * 0.3],
    jumps: 0,
    land: [0, 0],
  }));
  let t = 0;
  const sideOwner = (tm: Team, side: number) => (tm.ids.length === 1 ? tm.ids[0] : tm.ids[side] ?? tm.ids[0]);

  function jump(tm: Team, side: number) {
    if (tm.air[side] > 0 || tm.trip[side] > 0 || tm.fin) return;
    tm.air[side] = LEVER.air;
    // Seite 0 (links) drückt die Wippe Richtung +1, Seite 1 Richtung -1
    const dir = side === 0 ? 1 : -1;
    const gain = Math.max(0, (1 - dir * tm.a) / 2);
    if (gain < LEVER.minGain) {
      // Ende war noch nicht oben: stolpern (Dauer-Springen lohnt sich nicht)
      tm.trip[side] = LEVER.stumble;
      tm.v *= 0.85;
      return;
    }
    // Wirkung erst, wenn die Figur aufkommt
    tm.land[side] = gain;
    tm.jumps++;
  }

  function landed(tm: Team, side: number) {
    const gain = tm.land[side];
    tm.land[side] = 0;
    if (tm.fin) return;
    tm.target = side === 0 ? 1 : -1;
    // Je höher das Ende stand, desto mehr Hebel: ganz oben gibt es extra Schub
    const k = gain >= LEVER.top ? LEVER.topBonus : gain * gain * gain;
    tm.v = Math.min(LEVER.maxSpeed, tm.v + LEVER.push * k);
  }

  return {
    step(dt, inputs, bots) {
      t += dt;
      for (const tm of T) {
        for (const side of [0, 1]) {
          if (tm.air[side] > 0) {
            tm.air[side] = Math.max(0, tm.air[side] - dt);
            if (tm.air[side] <= 0 && tm.land[side] > 0) landed(tm, side);
          }
          tm.trip[side] = Math.max(0, tm.trip[side] - dt);
          const id = sideOwner(tm, side);
          if (bots.has(id)) {
            // Bot springt, wenn seine Seite (fast) oben ist
            const P = BOT[diffs[id] ?? 'medium'];
            const dir = side === 0 ? 1 : -1;
            const up = (1 - dir * tm.a) / 2;
            if (up > 0.9 && tm.target !== dir) {
              tm.bot[side] -= dt;
              if (tm.bot[side] <= 0) {
                tm.bot[side] = P.wait + rng.next() * P.jitter;
                if (!rng.chance(P.miss)) jump(tm, side);
              }
            } else tm.bot[side] = Math.max(tm.bot[side], P.wait * 0.5);
          } else {
            const inp = inputs[id];
            if (!inp) continue;
            const solo = tm.ids.length === 1;
            const v = Math.round(((solo ? (side === 0 ? inp.x : inp.y) : inp.x) * 100 + 6400) % 64);
            if (tm.seen[side] < 0) tm.seen[side] = v;
            const d = (v - tm.seen[side] + 64) % 64;
            if (d > 0 && d < 8) {
              // höchstens ein Sprung pro Schritt; ein zweiter kurz danach zählt beim nächsten Mal
              tm.seen[side] = (tm.seen[side] + 1) % 64;
              jump(tm, side);
            } else if (d >= 8) tm.seen[side] = v;
          }
        }
        // Wippe kippt zum Ziel
        const da = tm.target - tm.a;
        tm.a += Math.sign(da) * Math.min(Math.abs(da), LEVER.swing * dt);
        if (tm.fin) {
          tm.v *= Math.exp(-3 * dt);
        } else {
          tm.v *= Math.exp(-LEVER.drag * dt);
        }
        tm.s += tm.v * dt;
        if (!tm.fin && tm.s >= LEVER.len) tm.fin = Math.max(1, Math.round(t * 1000));
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      T.forEach((tm, i) => {
        for (const id of tm.ids) {
          const side = tm.ids.length === 1 ? -1 : tm.ids.indexOf(id) % 2;
          const air = side < 0 ? Math.max(tm.air[0], tm.air[1]) : tm.air[side];
          const trip = side < 0 ? Math.max(tm.trip[0], tm.trip[1]) : tm.trip[side];
          const land = side < 0 ? Math.max(tm.land[0], tm.land[1]) : tm.land[side];
          // 3 = in der Luft mit vollem Hebel (gibt gleich Extra-Schub)
          p[id] = [r2(tm.s), i, r2(tm.a), trip > 0 ? 2 : air > 0 ? (land >= LEVER.top ? 3 : 1) : 0, r2(tm.v)];
        }
      });
      // pro Team: Strecke, Tempo, Wippe, Ziel, Luft links, Luft rechts
      const w: number[] = [];
      for (const tm of T) w.push(r2(tm.s), r2(tm.v), r2(tm.a), tm.fin ? 1 : 0, r2(tm.air[0]), r2(tm.air[1]));
      return { t: Math.round(t * 1000), p, w };
    },
    done() {
      return t * 1000 >= duration || T.every((tm) => tm.fin);
    },
    scores() {
      const out: Record<string, number> = {};
      for (const tm of T) {
        const v = tm.fin ? 1000 + Math.round((duration - tm.fin) / 100) : Math.round(Math.min(tm.s, LEVER.len - 1));
        for (const id of tm.ids) out[id] = v;
      }
      return out;
    },
  };
}
