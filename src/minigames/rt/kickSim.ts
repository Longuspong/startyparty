import type { Difficulty } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { RtInput, RtSim, RtSnap } from './types';

/**
 * Elfmeter-König (Einer gegen alle): Einer hält, die anderen schießen nacheinander.
 * Schütze und Torwart wählen gleichzeitig eine Ecke (links, Mitte, rechts).
 * Gleiche Ecke = gehalten. Schüsse in die Ecken können auch mal an den Pfosten gehen.
 * Hält der Torwart genug, gewinnt er, sonst die Schützen.
 */
export const KICK = {
  lead: 1.2,
  choose: 2.6,
  fly: 1.0,
  show: 1.3,
  /** Schüsse pro Schütze */
  each: 3,
  /** Pfosten-Chance bei Schüssen in die Ecke */
  post: 0.12,
};
export const kickStep = () => KICK.choose + KICK.fly + KICK.show;
export const kickShots = (shooters: number) => Math.max(5, shooters * KICK.each);
/** Torwart gewinnt, wenn er so viele Schüsse abwehrt (oder sie danebengehen) */
export const kickNeed = (shots: number) => Math.ceil(shots * 0.4);
export const kickDuration = (shooters: number) => Math.round((KICK.lead + kickShots(shooters) * kickStep() + 0.8) * 1000);

/** Eingabe: Ecke -1/0/1 für Schuss Nummer n */
export const kickInput = (zone: number, shot: number): RtInput => ({ x: (zone + 2) / 10, y: (shot % 60) / 100, b: true });

const BOT: Record<Difficulty, { read: number }> = {
  easy: { read: 0 },
  medium: { read: 0.08 },
  hard: { read: 0.16 },
};

export function kickSim(teams: string[][], rng: Rng, diffs: Record<string, Difficulty>, _duration: number): RtSim {
  const keeper = teams[0][0];
  const shooters = teams.slice(1).flat();
  const shots = kickShots(shooters.length);
  const need = kickNeed(shots);
  const goals: Record<string, number> = Object.fromEntries(shooters.map((s) => [s, 0]));
  /** pro Schuss: Ecke Schütze, Ecke Torwart, Ergebnis (0 = Tor, 1 = gehalten, 2 = Pfosten) */
  const hist: [number, number, number][] = [];
  let t = 0;
  let saves = 0;
  let cur = -1;
  let pick = { s: 0, k: 0, sSet: false, kSet: false };
  // Torwart-Bots merken sich, wohin jeder Schütze gern schießt
  const habit: Record<string, number[]> = Object.fromEntries(shooters.map((s) => [s, [1, 1, 1]]));
  const shooterOf = (i: number) => shooters[i % shooters.length];
  const decided = () => saves >= need || hist.length - saves > shots - need;

  const shotAt = (sec: number) => Math.floor((sec - KICK.lead) / kickStep());
  const phaseAt = (sec: number) => {
    const k = sec - KICK.lead - shotAt(sec) * kickStep();
    return k < KICK.choose ? 0 : k < KICK.choose + KICK.fly ? 1 : 2;
  };

  function botPick(id: string, isKeeper: boolean, sh: string) {
    if (isKeeper) {
      const h = habit[sh];
      const P = BOT[diffs[id] ?? 'medium'];
      if (rng.chance(P.read * 3)) return h.indexOf(Math.max(...h)) - 1;
      return rng.int(-1, 1);
    }
    // Schützen-Bots: meist Ecken, selten Mitte
    const r = rng.next();
    return r < 0.4 ? -1 : r < 0.8 ? 1 : 0;
  }

  return {
    step(dt, inputs, bots) {
      t += dt;
      if (t < KICK.lead || decided()) return;
      const n = shotAt(t);
      if (n >= shots) return;
      if (n !== cur) {
        cur = n;
        pick = { s: 0, k: 0, sSet: false, kSet: false };
      }
      const sh = shooterOf(n);
      const ph = phaseAt(t);
      if (ph === 0) {
        for (const [id, isK] of [
          [sh, false],
          [keeper, true],
        ] as const) {
          let z: number | null = null;
          if (bots.has(id)) {
            // Bots entscheiden sich irgendwann in der Wahlzeit
            if (!(isK ? pick.kSet : pick.sSet) && rng.chance(dt * 1.2)) z = botPick(id, isK, sh);
          } else {
            const inp = inputs[id];
            if (inp?.b && Math.round(inp.y * 100) === n % 60) z = Math.round(inp.x * 10) - 2;
          }
          if (z !== null && z >= -1 && z <= 1) {
            if (isK) {
              pick.k = z;
              pick.kSet = true;
            } else {
              pick.s = z;
              pick.sSet = true;
            }
          }
        }
      } else if (hist.length === n) {
        // Schuss! (Wer nichts gewählt hat: Mitte)
        let res = pick.s === pick.k ? 1 : 0;
        if (res === 0 && pick.s !== 0 && rng.chance(KICK.post)) res = 2;
        hist.push([pick.s, pick.k, res]);
        habit[sh][pick.s + 1] += 1;
        if (res) saves++;
        else goals[sh]++;
      }
    },
    snap(): RtSnap {
      const p: RtSnap['p'] = {};
      const n = Math.max(0, cur);
      const ph = t < KICK.lead ? 0 : phaseAt(t);
      const last = hist[n];
      // Torwart: [gewählt?, Ecke (erst beim Schuss sichtbar), Schussnummer, Phase, Paraden]
      p[keeper] = [pick.kSet ? 1 : 0, last ? last[1] : 0, n, ph, saves];
      for (const s of shooters) p[s] = [shooterOf(n) === s ? 1 : 0, s === shooterOf(n) && last ? last[0] : 0, n, s === shooterOf(n) && pick.sSet ? 1 : 0, goals[s]];
      return { t: Math.round(t * 1000), p, w: [n, ph, last ? last[2] : -1, saves, hist.length - saves, shots, need, decided() ? 1 : 0, Math.max(0, t - KICK.lead - n * kickStep())] };
    },
    done() {
      if (t < KICK.lead) return false;
      // nach der Entscheidung noch den letzten Schuss zu Ende zeigen
      if (decided()) return t >= KICK.lead + hist.length * kickStep();
      return t >= KICK.lead + shots * kickStep();
    },
    /** Wie bei der Maulwurf-Jagd: Schützen gewinnen 3000 + Tore, sonst Tore; Torwart gewinnt 2000 + Paraden, sonst 1000 + Paraden */
    scores() {
      const kWon = saves >= need;
      const out: Record<string, number> = { [keeper]: (kWon ? 2000 : 1000) + saves };
      for (const s of shooters) out[s] = (kWon ? 0 : 3000) + goals[s];
      return out;
    },
  };
}
