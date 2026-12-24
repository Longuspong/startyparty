import { BOARD, distance, spaceLevel } from './board';
import type { Rng } from './rng';
import { BEE_PRICE, BEE_SNACK, CHERRY_PRICE, FERRY_PRICE, MAX_ITEMS, SHOP, TROPHY_PRICE, type Difficulty, type GameState, type ItemId } from './types';

function diffOf(s: GameState, pid: string): Difficulty {
  const p = s.players[pid];
  return p.bot ? p.diff : 'medium';
}

/** Wer kommt für einen Streich infrage? (alle außer mir und meinem Team) */
export function foes(s: GameState, pid: string): string[] {
  const me = s.players[pid];
  return Object.values(s.players)
    .filter((o) => o.id !== pid && (s.settings.mode === 'ffa' || o.team !== me.team))
    .map((o) => o.id);
}

/** Darf hier eine Falle liegen? (Start, Steg und Pokalfeld bleiben frei; eigene Fallen zählen als belegt) */
export function trapOk(s: GameState, pid: string): boolean {
  const at = s.players[pid].pos;
  const type = BOARD.spaces[at].type;
  return type !== 'start' && type !== 'ferry' && at !== s.trophyAt && !s.cherries?.[at] && s.traps?.[at]?.by !== pid;
}

/** Soll der Bot vor dem Würfeln ein Item benutzen? (pid = Ziel beim Juckpulver) */
export function botItem(s: GameState, pid: string, rng: Rng): { item: ItemId; pid?: string } | null {
  const p = s.players[pid];
  const diff = diffOf(s, pid);
  const lay = trapOk(s, pid);
  // Juckpulver: am liebsten für den, der gerade vorn liegt
  const rivals = foes(s, pid)
    .filter((id) => !s.players[id].itch)
    .sort((a, b) => s.players[b].trophies - s.players[a].trophies || s.players[b].confetti - s.players[a].confetti);
  const can = p.items.filter((i) => i !== 'umbrella' && i !== 'gift' && ((i !== 'whoopee' && i !== 'gum') || lay) && (i !== 'itch' || rivals.length));
  if (!can.length) return null;
  const use = (item: ItemId) => ({ item, pid: item === 'itch' ? rivals[0] : undefined });
  if (diff === 'easy') return rng.chance(0.35) ? use(rng.pick(can)) : null;
  const smart = diff === 'hard' ? 1 : 0.65;
  const d = distance(BOARD, p.pos, s.trophyAt);
  const afford = p.confetti >= TROPHY_PRICE;
  const has = (i: ItemId) => can.includes(i);
  const richest = Object.values(s.players)
    .filter((o) => o.id !== pid)
    .reduce((m, o) => Math.max(m, o.confetti), 0);
  if (has('magnet') && richest >= 8 && rng.chance(smart)) return use('magnet');
  if (afford && has('mini') && d <= 3 && rng.chance(smart)) return use('mini');
  if (afford && has('double') && d >= 4 && d <= 12 && rng.chance(smart)) return use('double');
  // Fallen und Streiche, solange man selbst nichts Besseres vorhat
  for (const i of ['whoopee', 'gum', 'itch'] as const) if (has(i) && rng.chance(smart * 0.6)) return use(i);
  if (p.items.length >= MAX_ITEMS && rng.chance(0.5)) return use(rng.pick(can));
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

/** Souvenirladen: Was packt der Bot ein? Er behält genug Konfetti für den Pokal, wenn der nah ist. */
export function botShop(s: GameState, pid: string, rng: Rng): ItemId[] {
  const p = s.players[pid];
  const diff = diffOf(s, pid);
  const near = distance(BOARD, p.pos, s.trophyAt) <= 8;
  const reserve = diff === 'easy' ? 0 : near ? TROPHY_PRICE : diff === 'hard' ? 8 : 5;
  const keen = diff === 'easy' ? 0.25 : diff === 'hard' ? 0.75 : 0.55;
  const bag: ItemId[] = [];
  let left = p.confetti;
  for (const o of rng.shuffle([...SHOP])) {
    if (p.items.length + bag.length >= MAX_ITEMS) break;
    // Was er schon hat, braucht er nicht noch einmal
    if (p.items.includes(o.item) || left - o.price < reserve || !rng.chance(keen)) continue;
    bag.push(o.item);
    left -= o.price;
  }
  return bag;
}

/** Schummelhummel: Wen lässt der Bot bestehlen (oder null = ablehnen)? Pokale zuerst, sonst Konfetti. */
export function botBee(s: GameState, pid: string, options: string[], loot: string[], rng: Rng): { pid: string; what: 'trophy' | 'confetti' } | null {
  const diff = diffOf(s, pid);
  const p = s.players[pid];
  const rich = (a: string, b: string) => s.players[b].confetti - s.players[a].confetti;
  if (options.length && p.confetti >= BEE_PRICE && rng.chance(diff === 'easy' ? 0.5 : diff === 'medium' ? 0.8 : 1))
    return { pid: diff === 'easy' ? rng.pick(options) : [...options].sort((a, b) => s.players[b].trophies - s.players[a].trophies || rich(a, b))[0], what: 'trophy' };
  if (loot.length && p.confetti >= BEE_SNACK && rng.chance(diff === 'easy' ? 0.4 : 0.7))
    return { pid: diff === 'easy' ? rng.pick(loot) : [...loot].sort(rich)[0], what: 'confetti' };
  return null;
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
