import type { Mood, Pose } from '../three/konfetti';

/**
 * Drehbuch von Mister Konfetti. Er lacht mit den Leuten, nie über sie, höchstens zwei kurze Sätze.
 * Keine Zaubersprüche (Hokuspokus und Ähnliches).
 * {n} wird durch den Namen ersetzt.
 */
export type Occasion =
  | 'one' | 'six' | 'red' | 'bought' | 'near' | 'last' | 'lead' | 'bee' | 'event' | 'duel' | 'duelWon' | 'cherry' | 'ferry' | 'shop'
  | 'finale' | 'round' | 'wait' | 'draw' | 'won' | 'close' | 'tie' | 'stand' | 'bonus' | 'over';

export const LINES: Record<Occasion, { mood: Mood; pose?: Pose; t: string[] }> = {
  one: { mood: 'sly', pose: 'shrug', t: ['Eine Eins. Klein, aber … nein, einfach klein.', 'Ein Schritt ist auch ein Schritt. Hat meine Oma gesagt. Die ist gerollt.', 'Eins! Kurze Wege sind gut für die Schuhe.', 'Eine Eins. Der Würfel ist heute schüchtern.'] },
  six: { mood: 'laugh', pose: 'cheer', t: ['Eine Sechs! Hast du geübt?', 'Sechs! Bitte nicht rennen, der Boden ist rutschig. Das bin ich.', 'Sechs! Da hat jemand gut gepustet.', 'Volle Punktzahl! Der Würfel mag dich.'] },
  red: { mood: 'sad', pose: 'shrug', t: ['Autsch. Das waren Verwandte von mir.', 'Rot steht dir. Dem Kontostand weniger.', 'Weg ist es. Ich winke ihm noch kurz nach.', 'Tief durchatmen. Rot ist auch nur eine Farbe.'] },
  bought: { mood: 'laugh', pose: 'cheer', t: ['20 Konfetti für einen Pokal. Faires Geschäft, sage ich als Konfetti.', 'Schau nicht so stolz. Doch, schau so stolz.', 'Ein Pokal! Bitte nicht daraus trinken.', 'Der glänzt ja mehr als ich!'] },
  near: { mood: 'wink', pose: 'point', t: ['Gleich am Pokal! Ganz ohne Druck. Naja. Ein bisschen.', 'Siehst du den Pokal? Der Pokal sieht dich auch.', 'Da vorne glitzert was. Und ausnahmsweise bin das nicht ich.'] },
  last: { mood: 'sad', pose: 'show', t: ['Letzter! Von hinten hat man den besten Überblick.', 'Mein Glückskonfetti fliegt jetzt extra zu dir, {n}.', 'Aufholjagden sind meine Lieblingsjagden. Los, {n}!'] },
  lead: { mood: 'sly', pose: 'point', t: ['{n} liegt vorn. Merkt euch das Gesicht.', 'Ganz vorne weht der Wind, {n}. Halt den Hut fest.', 'Alle schauen auf {n}. Lächeln nicht vergessen.'] },
  bee: { mood: 'wow', pose: 'shrug', t: ['Klauen ist natürlich verboten. Außer hier. Hier kostet es 20 Konfetti.', 'Die Hummel fragt nicht. Die Hummel summt.', 'Ich habe nichts gesehen. Ich habe ja auch nur zwei Augen.'] },
  event: { mood: 'wow', pose: 'show', t: ['Ein Fragezeichen! Ich weiß es auch nicht. Wie aufregend!', 'Oh, das wird gut. Oder schlecht. Eins von beiden.', 'Alle festhalten! Papier zuerst.'] },
  duel: { mood: 'sly', pose: 'point', t: ['Ein Duell! Höflich bleiben. Dann gewinnen.', 'Rücken an Rücken, zehn Schritte … ach nein, falsches Spiel.', 'Duell! Ich halte solange die Jacken.'] },
  duelWon: { mood: 'laugh', pose: 'cheer', t: ['Hand geben, Konfetti geben, fertig. So gehört sich das.', 'Ein sauberes Duell. Ich habe nur einmal weggeguckt.'] },
  cherry: { mood: 'wow', pose: 'shrug', t: ['Die Kirsche hat zugeschnappt! Sie heißt nicht umsonst so.', 'Schnapp! Immer schön auf die Deko achten.'] },
  ferry: { mood: 'happy', pose: 'hello', t: ['Leinen los! Ich bleibe an Land. Nasses Konfetti klebt.', 'Gute Fahrt! Bitte winken.'] },
  shop: { mood: 'happy', pose: 'show', t: ['Umtausch ist ausgeschlossen. Anprobieren auch.', 'Mini-Würfel sind klein. Das ist der ganze Trick.'] },
  finale: { mood: 'wow', pose: 'cheer', t: ['Noch drei Runden! Blau und Rot zählen jetzt doppelt.', 'Endspurt! Drei Runden, und Blau und Rot zählen doppelt.'] },
  round: { mood: 'happy', pose: 'hello', t: ['Neue Runde, neues Glück. Altes Glück geht auch.', 'Weiter geht’s! Ich bin schon ganz fusselig.', 'Frische Runde! Bitte alle einmal strecken.', 'Ich habe die Runden gezählt. Es waren mehr als null.'] },
  wait: { mood: 'sleepy', pose: 'rest', t: ['Lass dir Zeit. Ich bin aus Papier, ich verrotte langsam.', 'Kleiner Tipp: der große bunte Knopf.', 'Ich zähle solange meine Schnipsel. Eins, zwei …'] },
  draw: { mood: 'sly', pose: 'show', t: ['Ich greife in den Hut. Bitte lächeln, das Spiel sieht euch schon.', 'Dieses hier! Nein, dieses. Ja, das war Absicht.', 'Der Hut wackelt … da bewegt sich was!', 'Moment, das ist mein Pausenbrot. So, jetzt aber!'] },
  won: { mood: 'laugh', pose: 'cheer', t: ['Applaus! Ich würde klatschen, aber dann verliere ich Finger.', 'Ganz großes Kino, {n}!', 'Ich habe Gänsehaut. Auf Papier!', '{n} macht das nicht zum ersten Mal. Oder doch?'] },
  close: { mood: 'wow', pose: 'cheer', t: ['So knapp, da passt nicht mal ein Schnipsel dazwischen!', 'Puh, war das eng! Mir ist der Hut hochgeflogen.'] },
  tie: { mood: 'sly', pose: 'shrug', t: ['Unentschieden. Alle gewinnen. Oder keiner. Philosophisch!', 'Gleichstand! Ich teile ungern, aber gut.'] },
  stand: { mood: 'happy', pose: 'point', t: ['Ich habe nachgezählt. Mit Fingern. Mehrmals.', 'Noch ist alles drin. Vor allem ich.', 'Zahlen lügen nicht. Ich manchmal.', 'So steht’s. Wer schaut, ist schlauer.'] },
  bonus: { mood: 'wow', pose: 'show', t: ['Jetzt wird es ernst. Sagt man so. Trommelwirbel, bitte!'] },
  over: { mood: 'laugh', pose: 'cheer', t: ['Ich weine nicht. Das ist Konfetti.', 'Was für eine Party! Wer hilft beim Fegen?', 'Verbeugen, {n}! Und Achtung, der Boden ist bunt.'] },
};

/** Spruch zu jedem Minispiel, während er die Regeln zeigt */
export const GAME_QUIPS: Record<string, string> = {
  reaction: 'Wer zu früh klatscht, klatscht allein.',
  catcher: 'Ihr fangt meine Verwandten. Bitte vorsichtig.',
  tug: 'Wer loslässt, badet.',
  simon: 'Merken, tippen, strahlen. Wie die Sterne.',
  tower: 'Wer wackelt, hat Charakter.',
  stopwatch: 'Ich habe keine Uhr. Ich habe ein Gefühl.',
  cookie: 'Krümel zählen nicht. Die esse ich.',
  scratch: 'Rubbeln! Nicht am Bildschirm knabbern.',
  cross: 'Erst links, dann rechts, dann rennen.',
  golf: 'Leise jetzt. Beim Golf flüstert sogar der Ball.',
  rps: 'Papier gewinnt immer. Ich bin da ganz neutral.',
  hockey: 'Der Puck ist rund, damit er nicht aneckt.',
  row: 'Und Schlag! Und Schlag! Ich steuere nur.',
  climb: 'Nicht nach unten gucken. Da steht auch nichts.',
  ice: 'Rutschfeste Socken wären jetzt was.',
  trail: 'Bitte nicht in fremde Lichter laufen.',
  curling: 'Schieben, hoffen, so tun, als war es Absicht.',
  chests: 'In einer Truhe war mal ich. Gemütlich.',
  pass: 'Heiß! Kalt! Weg damit!',
  mole: 'Die Maulwürfe machen das freiwillig. Sagen sie.',
  pillow: 'Kissen sind weich. Bis sie ankommen.',
  frost: 'Wer friert, ist es nicht. Oder doch?',
  decoy: 'Quak. Das war ich. Oder doch nicht?',
  statue: 'Ich kann super stillstehen. Außer es zieht.',
  pinball: 'Wer den Tisch umwirft, räumt ihn auch auf.',
  lift: 'Ganz ruhig heben. Wie eine Suppe, nur mit Kugel.',
  lamp: 'Wer hat den Stecker gezogen? Ich frage für mich.',
  seesaw: 'Oben ist die Aussicht toll. Unten auch, nur kürzer.',
  flap: 'Fliegen kann jeder. Landen auch.',
  disc: 'Mir wird vom Zusehen schwindelig. Weiter so!',
  snake: 'Mit vollem Mund lenkt man nicht. Oder doch?',
  memory: 'Wo war das noch mal? Ich frage für die Karten.',
  cups: 'Ich weiß, wo der Stern ist. Ich sag es nur nicht.',
  dig: 'Wer hier meine Socken findet: bitte melden.',
  foam: 'Bitte nur mit Schaumstoff. Die Ente guckt zu.',
  volley: 'Immer schön den Kopf hinhalten!',
  paint: 'Schuhe ausziehen? Heute mal nicht.',
  bike: 'Zu zweit radeln ist wie heiraten, nur mit Klingel.',
};

export type Talk = 'viel' | 'wenig' | 'stumm';
export const TALK_NAMES: Record<Talk, string> = { viel: 'Redet viel', wenig: 'Wenig', stumm: 'Stumm' };
/** Bei „Wenig“ meldet er sich nur, wenn wirklich etwas passiert */
export const RARE: Occasion[] = ['bought', 'bee', 'finale', 'draw', 'won', 'close', 'tie', 'bonus', 'over', 'duelWon'];

export function getTalk(): Talk {
  try {
    const t = localStorage.getItem('sp_talk');
    return t === 'wenig' || t === 'stumm' ? t : 'viel';
  } catch {
    return 'viel';
  }
}
export function setTalk(t: Talk) {
  try {
    localStorage.setItem('sp_talk', t);
  } catch {
    /* egal */
  }
}

/** Sucht einen Spruch aus, den es in dieser Partie noch nicht gab. Gleicher Moment = gleicher Spruch auf allen Geräten. */
export class LinePicker {
  private used = new Set<string>();
  pick(o: Occasion, seed: number, name = ''): { text: string; mood: Mood; pose: Pose } | null {
    const l = LINES[o];
    const ok = l.t.map((_, i) => i).filter((i) => name || !l.t[i].includes('{n}'));
    const free = ok.filter((i) => !this.used.has(o + i));
    if (!free.length) return null;
    const i = free[Math.abs(Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 8) % free.length];
    this.used.add(o + i);
    return { text: l.t[i].replaceAll('{n}', name), mood: l.mood, pose: l.pose ?? 'hello' };
  }
  reset() {
    this.used.clear();
  }
}
