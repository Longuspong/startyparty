// Läuft über test/spiele.mjs: spielt jedes Echtzeit-Spiel der Web-Version mit festen Eingaben vor.
// test/spiele.gd rechnet dieselben Runden in Godot nach.
import { makeRng } from '../../src/core/rng';
import { MINIGAMES } from '../../src/minigames/defs';
import type { RtInput } from '../../src/minigames/rt/types';

const TEAMS: Record<string, string[][][]> = {
  ffa: [[['1'], ['2'], ['3'], ['4']], [['1'], ['2'], ['3']]],
  duel: [[['1'], ['2']]],
  '2v2': [[['1', '2'], ['3', '4']]],
  '1v3': [[['1'], ['2', '3', '4']], [['1'], ['2', '3']]],
};
const HZ = 30;

export function runden(slots: Record<string, string[]>, nur?: string, dicht = false) {
  const out: unknown[] = [];
  for (const def of MINIGAMES) {
    if (!def.rt || ['ice', 'hockey'].includes(def.id) || (nur && nur !== def.id)) continue;
    const setups = slots[def.id].flatMap((s) => TEAMS[s]);
    for (let g = 0; g < 4; g++) {
      const teams = setups[g % setups.length];
      const ids = teams.flat();
      const seed = 1000 + g * 77;
      const diffs = Object.fromEntries(ids.map((id, i) => [id, (['easy', 'medium', 'hard'] as const)[(g + i) % 3]]));
      // Runde 0 und 2 nur Bots, sonst zwei Menschen mit wilden Eingaben
      const bots = new Set(g % 2 ? ids.slice(2) : ids);
      const r = makeRng(seed + 5);
      const inputs: Record<string, RtInput> = Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0, b: false }]));
      const log: [number, number, number, number, number][] = [];
      const sim = def.rt(teams, makeRng(seed), diffs, def.duration);
      const snaps: unknown[] = [];
      const keep = () => {
        const s = sim.snap();
        snaps.push([Object.entries(s.p).map(([id, e]) => [Number(id), ...e]), s.w]);
      };
      keep();
      let k = 0;
      while (!sim.done() && k < HZ * 200) {
        k++;
        for (const id of ids)
          if (!bots.has(id) && r.next() < 0.12) {
            const [x, y] = [Math.round((r.next() * 2 - 1) * 70) / 100, Math.round((r.next() * 2 - 1) * 70) / 100];
            const b = r.next() < 0.5;
            inputs[id] = { x, y, b };
            log.push([k, Number(id), x, y, b ? 1 : 0]);
          }
        sim.step(1 / HZ, inputs, bots);
        if (dicht ? k < 1800 : k % 45 === 0) keep();
      }
      keep();
      out.push({ game: def.id, seed, teams: teams.map((t) => t.map(Number)), diffs: Object.values(diffs), bots: [...bots].map(Number), dur: def.duration, log, snaps, steps: k, scores: ids.map((id) => sim.scores()[id]) });
    }
  }
  return out;
}
