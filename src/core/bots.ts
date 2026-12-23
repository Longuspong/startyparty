import { BOARD, distance, spaceLevel } from './board';
import type { Rng } from './rng';
import { CHERRY_PRICE, FERRY_PRICE, MAX_ITEMS, SHOP, TROPHY_PRICE, type Difficulty, type GameState, type ItemId } from './types';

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
  // Gerade erst abgeholt (Torte): bis man oben ist, steht noch kein neuer Pokal da
  const wantsTrophy = p.confetti >= TROPHY_PRICE - 6 && !(s.trophyBack && s.trophyBack > s.round + 1);
  if (!wantsTrophy) {
    // ohne Geld lieber den sicheren Weg (der erste Ausgang ist der Außenweg)
    return diff === 'hard' ? options[0] : rng.pick(options);
  }
  let best = options[0];
  let bestD = Infinity;
  // Mit genug Konfetti zählt die Fähre am Steg mit
  const ferry = p.confetti >= FERRY_PRICE + TROPHY_PRICE - 6;
  for (const o of options) {
    const d = distance(BOARD, o, s.trophyAt, ferry);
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

/** Geschenkeladen: Kauft der Bot etwas? Er behält genug Konfetti für den Pokal, wenn der nah ist. */
export function botShop(s: GameState, pid: string, rng: Rng): ItemId | null {
  const p = s.players[pid];
  if (p.items.length >= MAX_ITEMS) return null;
  const diff = diffOf(s, pid);
  const afford = SHOP.filter((o) => p.confetti >= o.price);
  if (!afford.length) return null;
  if (diff === 'easy') return rng.chance(0.4) ? rng.pick(afford).item : null;
  const near = distance(BOARD, p.pos, s.trophyAt) <= 8;
  const reserve = near ? TROPHY_PRICE : diff === 'hard' ? 8 : 5;
  const want: ItemId = p.items.includes('double') ? 'mini' : 'double';
  const o = afford.find((x) => x.item === want) ?? afford[0];
  if (p.confetti - o.price < reserve) return null;
  return diff === 'hard' || rng.chance(0.7) ? o.item : null;
}

/** Schummelhummel: Wen lässt der Bot bestehlen (oder null = ablehnen)? */
export function botBee(s: GameState, pid: string, options: string[], rng: Rng): string | null {
  if (!options.length) return null;
  const diff = diffOf(s, pid);
  if (diff === 'easy') return rng.chance(0.5) ? rng.pick(options) : null;
  if (diff === 'medium' && !rng.chance(0.8)) return null;
  return [...options].sort((a, b) => s.players[b].trophies - s.players[a].trophies || s.players[b].confetti - s.players[a].confetti)[0];
}

/** Fähre: Setzt der Bot über? Nur wenn es zum Pokal kürzer ist und danach noch Geld für den Pokal bleibt. */
export function botFerry(s: GameState, pid: string, to: number, rng: Rng): boolean {
  const p = s.players[pid];
  if (p.confetti < FERRY_PRICE) return false;
  const diff = diffOf(s, pid);
  if (diff === 'easy') return rng.chance(0.4);
  const here = BOARD.spaces[p.pos];
  const stay = Math.min(...here.next.map((n) => distance(BOARD, n, s.trophyAt) + 1));
  const go = distance(BOARD, to, s.trophyAt);
  const rich = p.confetti - FERRY_PRICE >= TROPHY_PRICE;
  if (go + 2 >= stay) return false;
  return rich || (diff === 'medium' ? rng.chance(0.35) : p.confetti - FERRY_PRICE >= TROPHY_PRICE - 6);
}

/** Wo landet man, wenn man von `from` aus noch `steps` Schritte geht (an Abzweigungen der erste Weg)? */
function landing(board: typeof BOARD, from: number, steps: number) {
  let at = from;
  for (let i = 0; i < steps; i++) at = board.spaces[at].next[0];
  return at;
}

/** Würde p auf der Kirsche eines Gegners landen? */
function foreignCherry(s: GameState, pid: string, at: number) {
  const owner = s.cherries?.[at];
  if (!owner || owner === pid) return false;
  return !(s.settings.mode === 'teams' && s.players[owner]?.team === s.players[pid].team);
}

/** Abzweigung: Wege meiden, auf denen man genau auf einer fremden Schnapp-Kirsche landen würde */
export function botAvoidCherries(s: GameState, pid: string, options: number[], left: number, rng: Rng): number[] {
  const diff = diffOf(s, pid);
  if (diff === 'easy' || (diff === 'medium' && rng.chance(0.3))) return options;
  const safe = options.filter((o) => !foreignCherry(s, pid, landing(BOARD, o, left - 1)));
  return safe.length ? safe : options;
}

/** Schnapp-Kirsche pflanzen? Nur wenn danach genug für den nächsten Pokal übrig bleibt bzw. der Pokal weit weg ist. */
export function botPlant(s: GameState, pid: string, rng: Rng): boolean {
  const p = s.players[pid];
  if (p.confetti < CHERRY_PRICE) return false;
  const diff = diffOf(s, pid);
  if (diff === 'easy') return rng.chance(0.45);
  const near = distance(BOARD, p.pos, s.trophyAt) <= 7;
  const reserve = near ? TROPHY_PRICE : diff === 'hard' ? 6 : 3;
  if (p.confetti - CHERRY_PRICE < reserve) return false;
  // Auf der Torte (am Pokal) lohnt es sich am meisten
  const onCake = spaceLevel(BOARD, p.pos) > 0;
  return rng.chance(onCake ? (diff === 'hard' ? 0.95 : 0.8) : diff === 'hard' ? 0.6 : 0.5);
}
