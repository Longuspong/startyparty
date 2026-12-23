export type Difficulty = 'easy' | 'medium' | 'hard';
export type GameMode = 'ffa' | 'teams';
export type CharId = 'fox' | 'frog' | 'penguin' | 'bunny' | 'bear' | 'chick';
/** gift = nur Anzeige: ein fremdes Souvenir, von dem man nicht wissen darf, was es ist (siehe secret.ts) */
export type ItemId = 'double' | 'mini' | 'magnet' | 'whoopee' | 'gum' | 'itch' | 'umbrella' | 'gift';
/** Fallen aus dem Souvenirladen: Pupskissen (wer darauf landet, zahlt) und Kaugummi (wer darüber läuft, klebt fest) */
export type TrapKind = 'whoopee' | 'gum';
export type SpaceType = 'start' | 'plus' | 'minus' | 'event' | 'item' | 'duel' | 'ferry' | 'cream';
export type EventKind = 'rain' | 'swap' | 'trophy' | 'donate' | 'cannon' | 'bee' | 'cherry' | 'whoopee' | 'gum';
export type MgCat = 'ffa' | '2v2' | '1v3';
export type SpaceColor = 'blue' | 'red' | 'green';

export interface Space {
  id: number;
  x: number;
  y: number;
  type: SpaceType;
  next: number[];
  /** Kann hier ein Pokal auftauchen? */
  trophy?: boolean;
  /** Name des Weges, wenn dieses Feld hinter einer Abzweigung liegt */
  label?: string;
  /** Steg: Die Fähre bringt einen zu diesem Feld (dem Steg gegenüber) */
  ferry?: number;
  /** Zu welcher Insel (Index in BoardDef.areas) das Feld gehört */
  area?: number;
  /**
   * Wegpunkte (Brettkoordinaten) bis zum jeweiligen Feld in next, gleiche Reihenfolge: Auf langen Wegen hüpft man öfter.
   * Optional dritter Wert: Bodenhöhe dort (z. B. auf einer Rampe oder unter einer Brücke), sonst aus dem Gelände.
   */
  via?: [number, number, number?][][];
  /** Weg ab diesem Feld als Trampelpfad statt Steinplatten */
  dirt?: boolean;
  /** Weg ab diesem Feld läuft auf eigener Bahn (Rutsche, Wendelrampe): keine Wegplatten */
  track?: boolean;
}

/** Aussehen einer Insel: Bodenfarben und Deko */
export type AreaTheme = 'classic' | 'beach' | 'jungle' | 'market' | 'bee' | 'cake';

export interface Decor {
  kind: 'tree' | 'pine' | 'rock' | 'bush';
  x: number;
  y: number;
  s: number;
}

/**
 * Stand am Weg: kein eigenes Feld, sondern ein Halt auf dem Weg von Feld from nach to.
 * Die Figur bleibt am Haltepunkt (Brettkoordinaten, hop = Index im Wegpunkt-Array von from nach to oder -1 für
 * die Wegmitte) stehen und dreht sich zum Stand (Weltkoordinaten, rot = Blickrichtung des Händlers).
 */
export interface Stop {
  from: number;
  to: number;
  at: [number, number];
  hop: number;
  x: number;
  z: number;
  rot: number;
}

export interface BoardDef {
  id: string;
  name: string;
  /** Empfohlene Rundenzahl: So lange dauert es, bis im Schnitt jeder einen Pokal hat und drei von vier mindestens einen */
  rounds: number;
  w: number;
  h: number;
  start: number;
  spaces: Space[];
  /** See bzw. Teiche als Ellipsen in Weltkoordinaten (zusammen eine Wasserfläche) */
  ponds?: { x: number; z: number; rx: number; rz: number }[];
  /** Aussehen der Wege: Trittsteine (Standard), Steinplatten oder bunte Platten */
  paving?: 'stones' | 'slabs' | 'pastel';
  /** Sandstrände in Weltkoordinaten: x, z, Radius */
  sands?: [number, number, number][];
  /** Land als Ellipsen in Weltkoordinaten; area = Index in areas */
  lands: { x: number; z: number; rx: number; rz: number; area: number }[];
  /** Inseln bzw. Gebiete mit Namen und Aussehen */
  areas: { name: string; theme: AreaTheme; /** „zur Startbucht“ */ to?: string }[];
  /** Hügel in Weltkoordinaten: x, z, Radius, Höhe */
  hills: [number, number, number, number][];
  /** Wahrzeichen in Weltkoordinaten */
  marks: { kind: 'hive' | 'market' | 'umbrella' | 'tent' | 'pier' | 'waterfall' | 'bigtree' | 'fence' | 'hut' | 'castle' | 'ruin'; x: number; z: number; rot?: number; len?: number; scale?: number }[];
  /** Hinweis unter der Wegwahl */
  hint?: string;
  /** Souvenirladen von Papagei Pepe */
  shop?: Stop;
  /** Stand der Schummelhummel */
  bee?: Stop;
  /** Halbe Breite der Welt (Standard 10): für Kamera-Übersicht, Gelände und Deko */
  extent?: number;
  /**
   * Begehbare Torte (Weltkoordinaten): Etagen von unten nach oben (Radius, Höhe der Oberseite); r = unterster Radius,
   * h = ganz oben. ramps: Treppen [von x, z, bis x, z, Höhe unten, Höhe oben]. bridge: die Brücke nach unten als
   * Linienzug [x, z, Höhe] vom Gipfel bis auf die Wiese (die Etagenwege laufen darunter durch).
   * helix: Wendelrampe um den Gipfel (Radius, Breite, Winkel in rad von/bis wie ringAt, Höhe von/bis).
   */
  cake?: {
    x: number;
    z: number;
    r: number;
    h: number;
    tiers: { r: number; h: number }[];
    ramps: [number, number, number, number, number, number][];
    bridge: [number, number, number][];
    helix: { r: number; w: number; a0: number; a1: number; h0: number; h1: number };
  };
  /** Der Pokal steht fest auf diesem Feld und wandert nie */
  fixedTrophy?: number;
}

export interface PlayerStats {
  mgWins: number;
  confettiEarned: number;
  /** Gelandet auf grünen Ereignisfeldern */
  events: number;
  /** Gelandet auf roten Feldern */
  reds: number;
  duelWins: number;
  /** Gelaufene Felder (ohne Fähre, Kanone und Co.) */
  steps: number;
}

/** Kategorien für den Bonus-Pokal (Texte und Wertung in bonus.ts) */
export type BonusId = 'mgWins' | 'confetti' | 'reds' | 'events' | 'duels' | 'steps';

export interface Player {
  id: string;
  name: string;
  char: CharId;
  bot: boolean;
  diff: Difficulty;
  connected: boolean;
  team: 0 | 1;
  pos: number;
  confetti: number;
  trophies: number;
  items: ItemId[];
  /** Juckpulver erwischt: Der nächste Wurf zählt nur 1 bis 3 */
  itch?: boolean;
  color: SpaceColor | null;
  stats: PlayerStats;
}

export interface Settings {
  mode: GameMode;
  rounds: number;
  /** Gesamtzahl Spieler (Menschen + Bots), 2–4 */
  total: number;
  botDiff: Difficulty;
  /** Testmodus: kein Brett, nur Minispiele hintereinander */
  mgOnly: boolean;
  /** Im Testmodus: nur dieses Minispiel ('' = alle der Reihe nach) */
  mgPick: string;
  /** Im Testmodus: nur Spiele dieser Kategorie, in ihrer Aufstellung ('' = alle) */
  mgCat?: '' | 'ffa' | 'duel' | '2v2' | '1v3';
  /** Spielbrett (siehe BOARDS) */
  board: string;
}

/**
 * Entscheidungen von Menschen haben kein Zeitlimit: Erst nach einer Weile darf der Host drängeln ('can'),
 * dann läuft beim Spieler ein Countdown ('on'), danach entscheidet das Spiel (wie früher nach dem Zeitlimit).
 */
export type Hurry = 'can' | 'on';

export type Phase =
  | { k: 'lobby' }
  | {
      k: 'order';
      /** Würfe pro Spieler (bei Gleichstand wird nachgewürfelt, die Würfe hängen hinten an) */
      rolls: Record<string, number[]>;
      /** Wer gerade (noch) würfeln muss */
      need: string[];
      tie?: boolean;
      /** Fertige Reihenfolge */
      ranking?: string[];
      hurry?: Hurry;
    }
  /** Eröffnung: Mister Konfetti begrüßt alle und zieht die Bonus-Kategorie (ok = wer fertig geschaut hat) */
  | { k: 'show'; ok?: string[] }
  | { k: 'roundIntro' }
  /** shake = der Würfel wird gerade geschüttelt; power = Schwung beim Loslassen (0 bis 1, nur fürs Auge) */
  | { k: 'turn'; pid: string; usedItem: boolean; dice: number; max: number; shake?: boolean; hurry?: Hurry }
  | { k: 'roll'; pid: string; value: number | null; dice: number; max: number; power?: number }
  | { k: 'move'; pid: string; left: number }
  | { k: 'branch'; pid: string; left: number; options: number[]; hurry?: Hurry }
  | { k: 'trophy'; pid: string; left: number; canBuy: boolean; hurry?: Hurry }
  /** Sahnetupfer: hier eine Schnapp-Kirsche pflanzen? (Feld = aktuelles Feld des Spielers) */
  | { k: 'plant'; pid: string; left: number; hurry?: Hurry }
  /** Souvenirladen: beim Vorbeilaufen einkaufen, jedes Teil höchstens einmal (to = nächstes Feld, der Schritt dorthin zählt erst danach) */
  | { k: 'shop'; pid: string; left: number; to: number; hurry?: Hurry }
  /** Fähre am Steg: gegen Konfetti zur gegenüberliegenden Insel (ride = gerade unterwegs) */
  | { k: 'ferry'; pid: string; left: number; from: number; to: number; ride?: boolean; hurry?: Hurry }
  /** Stand der Schummelhummel: Sie klaut für dich (options = wem sie einen Pokal, loot = wem sie Konfetti klauen kann) */
  | { k: 'bee'; pid: string; left: number; to: number; options: string[]; loot: string[]; hurry?: Hurry }
  | {
      k: 'event';
      pid: string;
      text: string;
      tone: SpaceColor;
      title?: string;
      stage?: 'announce' | 'result';
      /** Welche Animation das Brett zeigt */
      kind?: EventKind;
      /** Zweiter beteiligter Spieler (Platztausch, Geschenk) */
      other?: string;
      /** Einfache Meldung (z. B. „+3 Konfetti“): geht auch mit Menschen von selbst weiter */
      quick?: boolean;
      /** Schnapp-Kirsche und Hummel: Es wandert ein Pokal (sonst Konfetti) */
      loot?: 'trophy';
      /** Danach geht der Zug weiter (Halt am Stand der Hummel) statt zu enden */
      then?: { to: number; left: number };
    }
  | {
      k: 'duel';
      pid: string;
      options: string[];
      /** Einsatz in Konfetti (beim Pokal-Duell: Ersatz, falls der Verlierer keinen Pokal hat) */
      stake: number;
      /** Es geht um einen Pokal */
      trophy?: boolean;
      /** Einträge auf dem Einsatz-Rad */
      stakes: string[];
      /** Rad ist fertig gedreht, jetzt wird der Gegner gewählt */
      spun?: boolean;
      hurry?: Hurry;
    }
  | {
      k: 'mgIntro';
      game: string;
      teams: string[][];
      ready: string[];
      /** Spiele auf dem zweiten Slot-Rad */
      pool: string[];
      /** Modi auf dem ersten Slot-Rad und der gezogene Modus */
      modes?: string[];
      mode?: string;
      /** Einsatz, falls es ein Duell ist */
      duel?: number;
      /** Duell um einen Pokal */
      trophy?: boolean;
      /** Wer gerade übt (dann startet das Spiel nicht automatisch) */
      practicing?: string[];
      /** Wer geübt hat und noch nicht „Bereit“ getippt hat: ohne ihn geht es nicht von allein los */
      practiced?: string[];
    }
  | {
      k: 'mgPlay';
      game: string;
      teams: string[][];
      seed: number;
      scores: Record<string, number>;
      live: Record<string, number>;
      /** Endergebnisse der Bots (stehen vorab fest), damit man sie im Spiel mitlaufen sehen kann */
      bots?: Record<string, number>;
      duel?: number;
      trophy?: boolean;
    }
  | {
      k: 'mgResult';
      game: string;
      /** Seed des Minispiels (z. B. um die Kekse der Bots nachzuzeichnen) */
      seed?: number;
      teams: string[][];
      scores: Record<string, number>;
      winners: string[];
      rewards: Record<string, number>;
      duel?: number;
      trophy?: boolean;
      /** Pokal-Duell: Wer hat wem einen Pokal abgenommen */
      trophyMove?: { from: string; to: string };
      /** Erst das Ergebnis, dann (step 'stand') der Zwischenstand */
      step?: 'stand';
      /** Wer schon auf Weiter getippt hat */
      ok?: string[];
    }
  | { k: 'final'; awards: { title: string; text: string; pids: string[] }[] }
  | { k: 'over'; ranking: string[] };

export type FxKind = 'confetti' | 'trophy' | 'item' | 'info';

export interface Fx {
  id: number;
  kind: FxKind;
  pid: string | null;
  amount: number;
  text: string;
}

export interface GameState {
  code: string;
  display: 'tv' | 'player';
  hostPid: string | null;
  settings: Settings;
  round: number;
  order: string[];
  turnIdx: number;
  players: Record<string, Player>;
  trophyAt: number;
  /** Fester Pokal (Riesentorte) gerade weg: in dieser Runde steht ein neuer da */
  trophyBack?: number;
  /** Schnapp-Kirschen auf Sahnetupfern: Feld-ID → Besitzer */
  cherries?: Record<number, string>;
  /** Heimliche Fallen: Feld-ID → Art und Besitzer. Nur der Besitzer sieht sie (siehe secret.ts) */
  traps?: Record<number, { kind: TrapKind; by: string }>;
  /** Wofür es am Ende den einen Bonus-Pokal gibt (zu Beginn ausgelost) */
  bonus?: BonusId;
  phase: Phase;
  fx: Fx[];
  lastGames: string[];
  /** steigt bei jeder Änderung */
  rev: number;
  /** Der Host hat angehalten: keine Züge, keine Timer, bis er weitermacht */
  paused?: boolean;
  /** Pause gewünscht, greift nach dem laufenden Minispiel */
  pauseNext?: boolean;
}

export type Action =
  | { t: 'join'; name: string; char: CharId }
  | { t: 'leave' }
  | { t: 'setChar'; char: CharId }
  | { t: 'settings'; patch: Partial<Settings> }
  | { t: 'setTeam'; pid: string; team: 0 | 1 }
  | { t: 'start' }
  /** Würfel schütteln (Knopf gehalten) und werfen */
  | { t: 'shake'; on: boolean }
  | { t: 'roll'; power?: number }
  /** Item benutzen (pid = Ziel beim Juckpulver) */
  | { t: 'item'; item: ItemId; pid?: string }
  | { t: 'branch'; to: number }
  | { t: 'buy'; yes: boolean }
  /** Souvenirladen: alles aus der Tüte kaufen (leer = nichts) und weitergehen */
  | { t: 'shop'; items: ItemId[] }
  /** Nur der Host: Wer bei einer Entscheidung trödelt, bekommt einen Countdown */
  | { t: 'hurry' }
  /** Fähre nehmen oder weiterlaufen */
  | { t: 'ferry'; yes: boolean }
  /** Schnapp-Kirsche pflanzen oder weitergehen */
  | { t: 'plant'; yes: boolean }
  /** Schummelhummel: Wem soll sie einen Pokal oder Konfetti klauen? (null = nichts) */
  | { t: 'bee'; pid: string | null; what?: 'trophy' | 'confetti' }
  | { t: 'ready' }
  /** Übungsrunde vor dem Minispiel an/aus */
  | { t: 'practice'; on: boolean }
  | { t: 'score'; value: number }
  | { t: 'live'; value: number }
  | { t: 'duel'; pid: string }
  /** Steuerung in Echtzeit-Spielen: Richtung (-1..1) und Aktionsknopf */
  | { t: 'input'; x: number; y: number; b: boolean }
  | { t: 'skip' }
  /** Gelesen, weiter (Textboxen, Auswertung) */
  | { t: 'ok' }
  | { t: 'lobby' }
  /** Nur der Host: anhalten bzw. weitermachen */
  | { t: 'pause'; on: boolean };

export const TROPHY_PRICE = 20;
export const START_CONFETTI = 10;
export const MAX_ITEMS = 6;
export const DUEL_STAKE = 10;
/** Angebot im Souvenirladen: jedes Teil höchstens einmal pro Besuch */
export const SHOP: { item: ItemId; price: number }[] = [
  { item: 'mini', price: 10 },
  { item: 'double', price: 15 },
  { item: 'whoopee', price: 8 },
  { item: 'gum', price: 6 },
  { item: 'itch', price: 8 },
  { item: 'umbrella', price: 8 },
];
/** Souvenirs sind geheim: Die anderen sehen nur ein Päckchen */
export const SECRET_ITEMS: ItemId[] = ['whoopee', 'gum', 'itch', 'umbrella'];
/** Wer auf einem Pupskissen landet, zahlt dem Besitzer so viel */
export const WHOOPEE_FINE = 10;
/** Entscheidungen ohne Zeitlimit: Nach so vielen ms darf der Host drängeln, dann bleibt noch der Countdown */
export const HURRY_MS = 15000;
export const RUSH_MS = 10000;
/** Der Händler am Souvenirladen */
export const SHOPKEEPER = 'Papagei Pepe';
/** Die Schummelhummel klaut für diesen Preis einen Pokal … */
export const BEE_PRICE = 20;
/** … oder für diesen Preis Konfetti (zufällig zwischen den beiden Mengen) */
export const BEE_SNACK = 5;
export const BEE_LOOT: [number, number] = [6, 14];
/** Schnapp-Kirsche: Preis, höchstens so viele je Spieler, Ersatz in Konfetti, wenn das Opfer keinen Pokal hat */
export const CHERRY_PRICE = 10;
export const CHERRY_MAX = 2;
export const CHERRY_FINE = 10;
/** Überfahrt mit der Fähre zur gegenüberliegenden Insel */
export const FERRY_PRICE = 10;
/** Einsatz-Rad beim Duell: 10 oder 20 Konfetti oder ein Pokal (Gewichte für die Ziehung) */
export const DUEL_STAKES: { label: string; stake: number; trophy?: boolean; w: number }[] = [
  { label: '10 Konfetti', stake: 10, w: 45 },
  { label: '20 Konfetti', stake: 20, w: 35 },
  { label: 'Pokal', stake: 20, trophy: true, w: 20 },
];
