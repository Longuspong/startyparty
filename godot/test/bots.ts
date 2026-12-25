// Läuft über test/bots.mjs: Bots der Web-Version spielen die Solo-Spiele vor. test/bots.gd rechnet sie in Godot nach.
import type { TraceFn } from '../../src/minigames/botTrace';
import { catcherBot } from '../../src/minigames/catcherSim';
import { cookieBot } from '../../src/minigames/cookieShapes';
import { climbBot } from '../../src/minigames/sims/climb';
import { flapBot } from '../../src/minigames/sims/flap';
import { reactionBot } from '../../src/minigames/sims/reaction';
import { scratchBot } from '../../src/minigames/sims/scratch';
import { simonBot } from '../../src/minigames/sims/simon';
import { stopwatchBot } from '../../src/minigames/sims/stopwatch';
import { towerBot } from '../../src/minigames/sims/tower';

const BOTS: Record<string, TraceFn<any>> = { reaction: reactionBot, catcher: catcherBot, simon: simonBot, tower: towerBot, stopwatch: stopwatchBot, cookie: cookieBot, scratch: scratchBot, climb: climbBot, flap: flapBot };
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
