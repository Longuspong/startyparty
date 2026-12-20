import { BOARD, distance } from './board';
import type { Rng } from './rng';
import { MAX_ITEMS, TROPHY_PRICE, type Difficulty, type GameState, type ItemId } from './types';

function diffOf(s: GameState, pid: string): Difficulty {
  const p = s.players[pid];
  return p.bot ? p.diff : 'medium';
}

/** Soll der Bot vor dem Würfeln ein Item benutzen? */
export function botItem(s: GameState, pid: string, rng: Rng): ItemId | null {
  const p = s.players[pid];
  if (!p.items.length) return null;
  const diff = diffOf(s, pid);
  if (diff === 'easy') return rng.chance(0.35) ? rng.pick(p.items) : null;
  const smart = diff === 'hard' ? 1 : 0.65;
  const d = distance(BOARD, p.pos, s.trophyAt);
  const afford = p.confetti >= TROPHY_PRICE;
  const has = (i: ItemId) => p.items.includes(i);
  const richest = Object.values(s.players)
    .filter((o) => o.id !== pid)
    .reduce((m, o) => Math.max(m, o.confetti), 0);
  if (has('magnet') && richest >= 8 && rng.chance(smart)) return 'magnet';
  if (afford && has('mini') && d <= 3 && rng.chance(smart)) return 'mini';
  if (afford && has('double') && d >= 4 && d <= 12 && rng.chance(smart)) return 'double';
  if (p.items.length >= MAX_ITEMS && rng.chance(0.5)) return rng.pick(p.items);
  return null;
}

export function botBranch(s: GameState, pid: string, options: number[], rng: Rng): number {
  const diff = diffOf(s, pid);
  const p = s.players[pid];
  if (diff === 'easy' || (diff === 'medium' && rng.chance(0.35))) return rng.pick(options);
  const wantsTrophy = p.confetti >= TROPHY_PRICE - 6;
  if (!wantsTrophy) {
    // ohne Geld lieber den sicheren Weg (der erste Ausgang ist der Außenweg)
    return diff === 'hard' ? options[0] : rng.pick(options);
  }
  let best = options[0];
  let bestD = Infinity;
  for (const o of options) {
    const d = distance(BOARD, o, s.trophyAt);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export function botBuy(s: GameState, pid: string, rng: Rng): boolean {
  return diffOf(s, pid) === 'easy' ? rng.chance(0.85) : true;
}

/** Wen fordert der Bot zum Duell? Am liebsten jemanden mit viel Konfetti. */
export function botDuel(s: GameState, pid: string, options: string[], rng: Rng, trophy = false): string {
  if (diffOf(s, pid) === 'easy') return rng.pick(options);
  // Pokal-Duell: wer am meisten Pokale hat, ist das lohnendste Ziel
  if (trophy) {
    const best = [...options].sort((a, b) => s.players[b].trophies - s.players[a].trophies || s.players[b].confetti - s.players[a].confetti)[0];
    if (s.players[best].trophies > 0) return best;
  }
  return [...options].sort((a, b) => s.players[b].confetti - s.players[a].confetti)[0];
}
