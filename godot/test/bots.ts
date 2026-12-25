// Läuft über test/bots.mjs: Bots der Web-Version spielen die Solo-Spiele vor. test/bots.gd rechnet sie in Godot nach.
import type { TraceFn } from '../../src/minigames/botTrace';
import { catcherBot } from '../../src/minigames/catcherSim';
import { cookieBot } from '../../src/minigames/cookieShapes';
import { makeRng } from '../../src/core/rng';
import { BOT_DT, CROSS, advanceBot, botRng, crossCourse, newBot, runnerScore } from '../../src/minigames/crossCourse';
import { botPicks } from '../../src/minigames/rpsPlan';
import { golfBot } from '../../src/minigames/sims/golf';
import { MINIGAMES, fmtScore } from '../../src/minigames/defs';
import { climbBot } from '../../src/minigames/sims/climb';
import { flapBot } from '../../src/minigames/sims/flap';
import { reactionBot } from '../../src/minigames/sims/reaction';
import { scratchBot } from '../../src/minigames/sims/scratch';
import { simonBot } from '../../src/minigames/sims/simon';
import { stopwatchBot } from '../../src/minigames/sims/stopwatch';
import { towerBot } from '../../src/minigames/sims/tower';

// Der Parcours hat im Web keinen Verlauf: Takt für Takt mitlaufen und jeden Fortschritt notieren
const crossBot: TraceFn<any> = (diff, seed, id) => {
  const rows = crossCourse(makeRng(seed));
  const b = newBot(0, diff, botRng(seed, id));
  const steps: [number, number][] = [];
  let had = 0;
  while (b.t + BOT_DT <= CROSS.duration / 1000 + 1) {
    advanceBot(rows, b, b.t + BOT_DT * 1.5);
    const s = runnerScore(b.R);
    if (s !== had) steps.push([Math.round(b.t * 1000), (had = s)]);
  }
  return { score: runnerScore(b.R), fin: b.R.fin ?? CROSS.duration, steps };
};
// Schnick-Schnack: die Zeichen der sechs Runden
const rpsBot: TraceFn<any> = (_d, seed, id) => ({ score: 0, fin: 0, steps: botPicks(seed, id).map((s, k) => [k, s] as [number, number]) });

const BOTS: Record<string, TraceFn<any>> = { reaction: reactionBot, catcher: catcherBot, simon: simonBot, tower: towerBot, stopwatch: stopwatchBot, cookie: cookieBot, scratch: scratchBot, climb: climbBot, flap: flapBot, cross: crossBot, rps: rpsBot, golf: golfBot };
export function runden() {
  const out: unknown[] = [];
  for (const [game, fn] of Object.entries(BOTS))
    for (let g = 0; g < 9; g++) {
      const diff = (['easy', 'medium', 'hard'] as const)[g % 3];
      const seed = 500 + g * 131;
      const tr = fn(diff, seed, String(-2 - (g % 3)));
      // Der Verlauf in groben Schritten genügt: Wer am Ende gleich steht, war es auch unterwegs
      const every = Math.max(1, Math.floor(tr.steps.length / 12));
      out.push({ game, diff, seed, id: String(-2 - (g % 3)), score: tr.score, fin: tr.fin, n: tr.steps.length, steps: tr.steps.filter((_, i) => i % every === 0) });
    }
  return out;
}

/** Ergebnistexte aller Spiele für ein paar Werte: [Spiel, Wert, Text] */
export function texte() {
  const whole = [0, 1, 2, 3, 7, 46, 143];
  // Diese Werte gibt es nur in Spielen, die sie auch vergeben: Zeiten, Prozente, Rollen
  const more: Record<string, number[]> = { cookie: [66.8, 71.5], scratch: [82.3, 299.9, 300, 474.5], cross: [1000, 1128], row: [1000, 1391], climb: [32.6, 39.9, 1189], ice: [12.34, 45], trail: [8.25], curling: [0.976, 5.976, 1.402], mole: [1003, 2001, 3012], decoy: [1004, 2011, 3000, 3001], statue: [1002, 2000, 3088, 3999], pinball: [1001, 2003, 3001], lift: [66.7, 1088], flap: [98.5, 7], disc: [1000, 1206], paint: [33.4], foam: [10, 13, 27, 31, 50], bike: [1444] };
  return MINIGAMES.flatMap((m) => [...whole, ...(more[m.id] ?? [])].map((v) => [m.id, v, fmtScore(m, v)]));
}
