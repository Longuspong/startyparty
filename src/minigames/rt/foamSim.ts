import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import { bySkill } from '../botTrace';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Schaumstoff-Duell (1 gegen 1): Zwei stehen auf einem Steg, jeder mit einer Schwimmnudel.
 * Ein Treffer schiebt den anderen einen Schritt zurück. Wer genau im richtigen Moment abwehrt, schiebt den
 * Angreifer gleich zwei Schritte zurück. Zu früh abgewehrt steht man kurz offen da.
 * Wer den anderen zweimal ins Wasser schubst, gewinnt.
 * Aus dem Ausholen heraus darf man noch abwehren: So täuscht man einen Stich an.
 */
export const FOAM = {
  /** So viele Schritte sind es von der Mitte bis ins Wasser */
  steps: 4,
  /** So oft muss der andere baden gehen */
  need: 2,
  /** Ausholen (s) und etwas Zugabe, damit die Abwehr eines anderen Handys noch ankommt */
  wind: 0.42,
  grace: 0.1,
  /** So lange schützt die Abwehr, danach steht man offen da */
  guard: 0.34,
  open: 0.45,
  rest: 0.5,
  hurt: 0.5,
  /** Abgewehrt: Der Angreifer taumelt */
  stun: 0.75,
  fall: 1.9,
  duration: 50000,
  /** Steht es am Ende gleich, zählt der nächste Treffer (höchstens so lange) */
  golden: 12000,
};
/** Zustand einer Figur */
export const FS = { idle: 0, wind: 1, rest: 2, guard: 3, open: 4, hurt: 5, stun: 6, fall: 7, win: 8 } as const;
/** w: Stand (Schritte, positiv = Spieler 0 vorn), Sieger dieses Durchgangs (-1 = läuft noch), letztes Ereignis (1 Treffer, 2 Abwehr, 3 Zusammenprall), dessen Nummer, wer es ausgelöst hat */
export const FW = { pos: 0, over: 1, ev: 2, seq: 3, who: 4 } as const;
export const foamInput = (stab: boolean, press: number): RtInput => ({ x: stab ? 0.5 : -0.5, y: (press % 50) / 100, b: true });

export function foamSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, duration: number): RtSim {
  const ids = teams.map((x) => x[0]);
  const f = ids.map(() => ({ st: FS.idle as number, t: 0, seen: 0, want: 0, wantT: 0, next: 0.8 + rng.next(), react: -1, fake: false }));
  let t = 0;
  let pos = 0;
  const dunks = [0, 0];
  /** Sieger des laufenden Durchgangs, solange der andere im Wasser liegt */
  let over = -1;
  let end = false;
  let overT = 0;
  let ev = 0;
  let evSeq = 0;
  let evWho = 0;
  const set = (i: number, st: number) => {
    f[i].st = st;
    f[i].t = 0;
  };
  const event = (k: number, who: number) => {
    ev = k;
    who >= 0 && (evWho = who);
    evSeq++;
  };
  /** Verschiebt i um n Schritte nach hinten */
  const push = (i: number, n: number) => {
    pos += i === 0 ? -n : n;
    pos = Math.max(-FOAM.steps, Math.min(FOAM.steps, pos));
    if (Math.abs(pos) < FOAM.steps) return;
    over = pos > 0 ? 0 : 1;
    overT = 0;
    dunks[over]++;
    set(1 - over, FS.fall);
    set(over, FS.win);
  };
  const act = (i: number, stab: boolean) => {
    const me = f[i];
    if (stab ? me.st === FS.idle : me.st === FS.idle || me.st === FS.wind) {
      set(i, stab ? FS.wind : FS.guard);
      return true;
    }
    return false;
  };
  const bot = (i: number, dt: number) => {
    const me = f[i];
    const ot = f[1 - i];
    const D = diffs[ids[i]] ?? 'medium';
    me.next -= dt;
    // Holt der andere aus, entscheidet sich der Bot einmal: abwehren, und wie spät
    if (ot.st === FS.wind && ot.t < dt * 1.5) me.react = rng.chance(bySkill(D, 0.3, 0.5, 0.68)) ? Math.max(0.05, rng.gauss(bySkill(D, 0.3, 0.27, 0.27), bySkill(D, 0.13, 0.1, 0.07))) : -1;
    if (me.react >= 0 && ot.st === FS.wind && ot.t >= me.react) {
      me.react = -1;
      act(i, false);
      return;
    }
    if (me.fake && me.st === FS.wind && me.t > 0.2) {
      me.fake = false;
      act(i, false);
      return;
    }
    if (me.st !== FS.idle) return;
    // Der andere steht offen da: sofort zustechen
    if ((ot.st === FS.open || ot.st === FS.stun) && ot.t < 0.2 && rng.chance(dt * bySkill(D, 1.5, 5, 12))) me.next = 0;
    if (me.next <= 0) {
      act(i, true);
      me.fake = rng.chance(bySkill(D, 0, 0.08, 0.2));
      me.next = bySkill(D, 1.9, 1.5, 1.2) * (0.4 + rng.next() * 1.2);
    }
  };

  return {
    step(dt, inputs, bots) {
      t += dt * 1000;
      if (end) return;
      if (over >= 0) {
        overT += dt;
        f.forEach((k) => (k.t += dt));
        if (overT < FOAM.fall) return;
        if (dunks[over] >= FOAM.need) {
          end = true;
          return;
        }
        // Raus aus dem Wasser, zurück in die Mitte
        over = -1;
        pos = 0;
        f.forEach((k, i) => {
          set(i, FS.idle);
          k.next = 0.9 + rng.next();
          k.want = 0;
        });
      }
      f.forEach((k) => (k.t += dt));
      ids.forEach((id, i) => {
        const me = f[i];
        if (bots.has(id)) return bot(i, dt);
        const inp = inputs[id];
        const n = Math.round((inp?.y ?? 0) * 100);
        if (inp?.b && n !== me.seen) {
          me.seen = n;
          me.want = inp.x > 0 ? 1 : 2;
          me.wantT = 0.22;
        }
        // Ein etwas zu früher Druck gilt noch, sobald man wieder kann
        if (me.want) {
          if (act(i, me.want === 1)) me.want = 0;
          else if ((me.wantT -= dt) <= 0) me.want = 0;
        }
      });
      // Stiche kommen an
      const land = [0, 1].filter((i) => f[i].st === FS.wind && f[i].t >= FOAM.wind + FOAM.grace);
      if (land.length === 2) {
        event(3, -1);
        set(0, FS.rest);
        set(1, FS.rest);
      } else if (land.length) {
        const i = land[0];
        const o = 1 - i;
        if (f[o].st === FS.guard) {
          event(2, o);
          set(i, FS.stun);
          set(o, FS.idle);
          push(i, 2);
        } else {
          event(1, i);
          set(i, FS.rest);
          set(o, FS.hurt);
          push(o, 1);
        }
      }
      if (over >= 0) return;
      f.forEach((k, i) => {
        if (k.st === FS.guard && k.t >= FOAM.guard + FOAM.grace) set(i, FS.open);
        else if ((k.st === FS.open && k.t >= FOAM.open) || (k.st === FS.rest && k.t >= FOAM.rest) || (k.st === FS.hurt && k.t >= FOAM.hurt) || (k.st === FS.stun && k.t >= FOAM.stun)) set(i, FS.idle);
      });
      // Zeit um: Steht es ganz gleich, entscheidet der nächste Treffer
      if (t >= duration && (dunks[0] !== dunks[1] || pos !== 0)) end = true;
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      ids.forEach((id, i) => (p[id] = [f[i].st, Math.round(f[i].t * 100) / 100, 0, i, dunks[i]]));
      return { t: Math.round(t), p, w: [pos, over, ev, evSeq, evWho] };
    },
    done: () => end || t >= duration + FOAM.golden,
    // 20 je Bad des anderen, dazu 10 plus Vorsprung in Schritten (nur, wenn die Zeit ausging)
    scores: () => Object.fromEntries(ids.map((id, i) => [id, dunks[i] * 20 + 10 + (over >= 0 ? 0 : i ? -pos : pos)])),
  };
}
