import type { Mood, Pose } from '../three/konfetti';

/**
 * Drehbuch von Mister Konfetti. Er lacht mit den Leuten, nie über sie, höchstens zwei kurze Sätze.
 * Keine Zaubersprüche (Hokuspokus und Ähnliches). Das prüft lines.test.ts.
 * Wer er ist: aus Papier und leicht, Angst vor Staubsaugern, Vater Locher, Cousin Luftschlange, eine Oma,
 * die gerollt ist. Füße hat er keine, er schwebt.
 * {n} wird durch den Namen ersetzt.
 */
export type Occasion =
  | 'one' | 'six' | 'blue' | 'red' | 'price' | 'buying' | 'bought' | 'near' | 'last' | 'lead' | 'bee' | 'duel' | 'duelWon' | 'cherry' | 'ferry' | 'shop'
  | 'finale' | 'round' | 'wait' | 'draw' | 'won' | 'close' | 'tie' | 'stand' | 'bonus' | 'over' | 'again' | 'home';

export const LINES: Record<Occasion, { mood: Mood; pose?: Pose; t: string[] }> = {
  one: { mood: 'sly', pose: 'shrug', t: [
    'Eine Eins. Der Würfel wollte wohl nicht stören.',
    'Ein Schritt ist auch ein Schritt, sagt Oma. Sie ist gerollt.',
    'Eine Eins! Das schaffst du sogar im Liegen.',
    'Ein Feld weiter. Ich hole schon mal das Zielfoto.',
    'Nur eins? Dreh den Würfel mal um, vielleicht ist hinten mehr.',
    'Eine Eins! So hast du länger was von der Aussicht.',
    'Schnecken nennen das einen Sprint.',
  ] },
  six: { mood: 'laugh', pose: 'cheer', t: [
    'Eine Sechs! Mehr hat er nicht, ich habe nachgeschaut.',
    'Sechs Felder! Soll ich dir ein Brot für unterwegs schmieren?',
    'Sechs! Das war Können, sagen wir einfach.',
    'Eine Sechs! Mir sind vor Freude drei Schnipsel abgefallen.',
    'Volle Punktzahl! Heute Nacht schläft der Würfel gut.',
    'Sechs! Bitte anschnallen und den Hut festhalten.',
    'Eine Sechs! Pusten hilft also doch.',
  ] },
  blue: { mood: 'happy', pose: 'show', t: [
    'Vorsicht mit denen. Das sind meine Neffen.',
    'Konfetti für dich! Einmal im Monat bitte lüften.',
    'Nicht alles auf einmal ausgeben. Doch, eigentlich schon.',
    'Greif zu! Ich war heute ohnehin etwas voll.',
    'Das klebt jetzt bis Ostern in deiner Hosentasche.',
    'Blau! Meine Lieblingsfarbe, gleich nach allen anderen.',
  ] },
  red: { mood: 'sad', pose: 'shrug', t: [
    'Autsch. Das waren Verwandte von mir.',
    'Rot! Das Feld sah von Weitem viel netter aus.',
    'Weg ist es. Ich winke ihm noch kurz nach.',
    'Der Staubsauger war es diesmal nicht. Ich habe gefragt.',
    'Rot steht dir! Deinem Konfetti weniger.',
    'Das Konfetti ist nicht weg. Es gehört jetzt nur dem Boden.',
    'Tief durchatmen. Aber nicht in meine Richtung, ich bin leicht.',
  ] },
  price: { mood: 'talk', pose: 'show', t: [
    'Das ist ungefähr mein linkes Ohr.',
    'Dafür ist er auch frisch poliert.',
    'Billiger wird er nicht, ich habe schon gehandelt.',
    'Überleg in Ruhe, der Pokal schwitzt schon.',
    'Er passt gut neben die Zahnbürsten.',
  ] },
  buying: { mood: 'wow', pose: 'point', t: [
    'Kaufen oder nicht kaufen, das ist hier die Frage.',
    'Alle halten die Luft an. Ich auch, sonst fliege ich weg.',
    'Gleich klimpert es. Nein, bei Konfetti raschelt es.',
    'Der Pokal macht schon mal den Rücken gerade.',
  ] },
  bought: { mood: 'laugh', pose: 'cheer', t: [
    'Ein Pokal! Suppe bitte trotzdem aus dem Teller essen.',
    'Schau nicht so stolz. Doch, schau genau so stolz.',
    'Gekauft! Den Kassenzettel habe ich leider gegessen.',
    'Der glänzt ja mehr als ich! Das muss ich erst verdauen.',
    'Zuschlag! Irgendwo weint gerade ein Sparschwein.',
    'Glückwunsch! Abstauben musst du ihn aber selbst.',
  ] },
  near: { mood: 'wink', pose: 'point', t: [
    'Siehst du den Pokal? Er hat gerade zurückgewinkt.',
    'Gleich am Pokal! Ganz ohne Druck, es schauen nur alle zu.',
    'Da vorne glitzert was. Ausnahmsweise bin das nicht ich.',
    'Genug Konfetti, Pokal in Sicht. Jetzt bitte nicht niesen.',
    'Nur noch ein Hüpfer! Oder drei, ich kann schlecht schätzen.',
  ] },
  last: { mood: 'happy', pose: 'show', t: [
    'Mein Glückskonfetti fliegt jetzt extra zu dir, {n}. Nicht einatmen!',
    '{n} nimmt nur Anlauf. Einen sehr langen.',
    'Filme sind erst gut, wenn jemand aufholt. {n}, Kamera läuft!',
    'Kopf hoch, {n}! Ich wurde mal aufgesaugt und bin auch zurück.',
    'Psst, {n}. Die da vorne werden gleich müde.',
  ] },
  lead: { mood: 'sly', pose: 'point', t: [
    '{n} liegt vorn! Autogramme bitte nicht auf mich schreiben.',
    'Ganz vorne zieht es, {n}. Halt den Hut fest.',
    'Alle schauen auf {n}. Jetzt bloß nicht an die Nase fassen.',
    '{n} führt! Ich habe schon mal den roten Teppich gebügelt.',
    '{n} ist vorn. Die anderen tun so, als wäre es ihnen egal.',
  ] },
  bee: { mood: 'wow', pose: 'shrug', t: [
    'Klauen ist verboten. Aber Hummeln können nicht lesen.',
    'Ich habe nichts gesehen. Ich habe ja auch nur zwei Augen.',
    'Die Hummel nennt es Ausleihen. Für immer.',
    'Sie hat einen Gewerbeschein. Selbst gemalt, aber hübsch.',
    'Bitte alle kurz wegschauen. Das ist hier so üblich.',
  ] },
  duel: { mood: 'sly', pose: 'point', t: [
    'Rücken an Rücken, zehn Schritte … ach nein, falsches Spiel.',
    'Ein Duell! Ich halte solange die Jacken.',
    'Erst höflich verbeugen. Danach nicht mehr.',
    'Zwei gehen rein, zwei kommen raus. Aber einer grinst.',
    'Ein Duell! Endlich darf ich mal wichtig gucken.',
    'Schaut euch tief in die Augen. Wer zuerst lacht, lacht zuerst.',
  ] },
  duelWon: { mood: 'laugh', pose: 'cheer', t: [
    'Hand geben, Konfetti geben, fertig. So gehört sich das.',
    'Ein sauberes Duell. Ich habe nur zweimal weggeguckt.',
    'War das spannend! Ich habe mir fast die Finger abgeknabbert.',
    'Und jetzt sind alle wieder Freunde. Spätestens beim Nachtisch.',
    'Gewonnen ist gewonnen. Die Revanche liegt schon in der Luft.',
  ] },
  cherry: { mood: 'sly', pose: 'show', t: [
    'Die Kirsche sieht lecker aus. Das denkt sie über euch auch.',
    'Frisch gepflanzt! Bitte nicht streicheln.',
    'Merkt euch das Feld. Oder vergesst es, das wird lustiger.',
    'Andere Leute pflanzen Tulpen. Auch schön.',
  ] },
  ferry: { mood: 'happy', pose: 'hello', t: [
    'Ich bleibe an Land. Nasses Konfetti klebt.',
    'Die Schwimmwesten sind unter dem Sitz. Es gibt keinen Sitz.',
    'Schiff ahoi! Mehr Seemannssprache kann ich nicht.',
    'Gute Fahrt! Bitte winken, ich winke mit allem zurück.',
  ] },
  shop: { mood: 'sly', pose: 'show', t: [
    'Was in der Tüte ist, bleibt geheim. Ich habe trotzdem geguckt.',
    'Umtausch ist ausgeschlossen. Anprobieren auch.',
    'Nur mal schauen, sagen alle. Dann werden es drei Tüten.',
    'Achtet auf die Tüte. Sie hat gerade gekichert.',
  ] },
  finale: { mood: 'wow', pose: 'cheer', t: [
    'Noch drei Runden! Blau und Rot zählen jetzt doppelt.',
    'Blau und Rot zählen jetzt doppelt. Ich bin sogar dreifach aufgeregt.',
    'Drei Runden noch, Blau und Rot doppelt. Wer mal muss, geht jetzt schnell.',
  ] },
  round: { mood: 'happy', pose: 'hello', t: [
    'Neue Runde, neues Glück. Altes Glück geht auch.',
    'Weiter geht’s! Ich bin schon ganz fusselig.',
    'Ich habe die Runden gezählt. Es waren mehr als null.',
    'Neue Runde! Wer sucht die Fernbedienung, und wer sitzt drauf?',
    'Die Bahn ist frei! Und wer hat eigentlich die Chips?',
    'Das Publikum tobt! Das Publikum bin ich.',
    'Kurze Durchsage: Im Flur brennt noch Licht.',
    'Weiter! Ich habe extra meinen Mittagsschlaf verschoben.',
    'Neue Runde! Ich habe schon Muskelkater vom Zuschauen.',
    'Alle noch wach? Dann bitte einmal strecken.',
    'Mein Hut sitzt, meine Laune auch. Weiter!',
    'Neue Runde! Oma lässt schön grüßen.',
  ] },
  wait: { mood: 'sleepy', pose: 'rest', t: [
    'Lass dir Zeit. Ich bin aus Papier, ich verrotte langsam.',
    'Kleiner Tipp: der große bunte Knopf.',
    'Huhu! Bist du noch da oder schon Deko?',
    'Ich war kurz Kaffee holen. Habe ich was verpasst?',
    'Der Würfel ist eingeschlafen. Stups ihn mal an.',
    'Psst, du bist dran. Ja, du mit dem Handy.',
    'Dahinten wächst gerade Gras. Sehr spannend.',
    'Ich zähle solange meine Schnipsel. Eins, zwei, ach, jetzt bin ich raus.',
  ] },
  draw: { mood: 'sly', pose: 'show', t: [
    'Ich greife in den Hut. Moment, das ist mein Pausenbrot.',
    'Dieses hier! Nein, doch lieber dieses.',
    'Im Hut ist es dunkel. Hat jemand Licht?',
    'Aua, das hat gebissen! Das nehmen wir.',
    'Oh, hier ist ja mein Schlüssel! Und ein Spiel.',
    'Einmal gut umrühren. Fertig ist der Spielsalat.',
    'Ich ziehe blind. So mache ich auch meine Steuer.',
    'Der Hut wackelt … da will was raus!',
    'Was haben wir denn da? Eine Socke, und dahinter ein Spiel.',
    'Bitte lächeln! Das Spiel sieht euch schon.',
  ] },
  won: { mood: 'laugh', pose: 'cheer', t: [
    'Applaus! Ich würde klatschen, aber dann verliere ich Finger.',
    'Ganz großes Kino, {n}! Wer hat das Popcorn?',
    'Ich habe Gänsehaut. Auf Papier!',
    '{n} macht das nicht zum ersten Mal. Oder doch?',
    '{n} gewinnt! Und das ganz ohne Hut, Respekt.',
    'Stark, {n}! Ich habe nur beim Blinzeln kurz gefehlt.',
    'So geht das also. Ich hätte links und rechts verwechselt.',
    '{n}, gib mir fünf! Aber vorsichtig, ich knicke leicht.',
    'Sauber, {n}! Und ich darf wieder fegen.',
    'Bravo, {n}! Das schreibe ich Oma.',
  ] },
  close: { mood: 'wow', pose: 'cheer', t: [
    'So knapp, da passt kein Schnipsel dazwischen!',
    'Puh, war das eng! Mir ist der Hut hochgeflogen.',
    'Das war knapper als meine Hose. Und ich habe gar keine.',
    'Fotofinish! Ich hatte leider den Daumen vor der Linse.',
  ] },
  tie: { mood: 'sly', pose: 'shrug', t: [
    'Unentschieden. Alle gewinnen oder keiner, je nach Laune.',
    'Gleichstand! Ich teile ungern, aber gut.',
    'Gleich gut! Habt ihr euch abgesprochen?',
    'Keiner verliert! Das hätte Oma gefallen.',
  ] },
  stand: { mood: 'happy', pose: 'point', t: [
    'Ich habe nachgezählt. Mit Fingern, mehrmals.',
    'Noch ist alles drin. Vor allem ich.',
    'Zahlen lügen nicht. Ich nur beim Alter.',
    'Das ist der Zwischenstand. Er steht nur kurz.',
    'Ich habe die Tabelle extra gebügelt. Bitte bewundern.',
    'Mathe war mein Lieblingsfach. Wegen der bunten Stifte.',
    'Nichts ist entschieden! Außer, dass ich gleich Kuchen esse.',
    'Oben ist die Luft dünn. Unten gibt es dafür Kekse.',
  ] },
  bonus: { mood: 'wow', pose: 'show', t: [
    'Jetzt wird es ernst. Trommelwirbel, bitte!',
    'Alle mal leise! Das habe ich vor dem Spiegel geübt.',
    'Der Bonus-Pokal! Wer es schon weiß, tut bitte überrascht.',
  ] },
  over: { mood: 'laugh', pose: 'cheer', t: [
    'Ich weine nicht. Das ist Konfetti.',
    'Was für eine Party! Wer hilft beim Fegen?',
    'Verbeugen, {n}! Und Achtung, der Boden ist bunt.',
    'Ein Hoch auf {n}! Aber nicht zu hoch, ich wehe leicht weg.',
    '{n} gewinnt! Ich gehe jetzt in meinen Karton und bin stolz.',
    'Noch eine Partie? Ich habe heute nichts mehr vor.',
  ] },
  // Begrüßung, wenn man die Eröffnung schon kennt
  again: { mood: 'happy', pose: 'hello', t: [
    'Da seid ihr ja wieder! Ich bin frisch entfusselt.',
    'Ihr schon wieder! Ich freue mich so, dass ich krümele.',
    'Endlich! Ich habe seit dem letzten Mal geübt, und zwar Rumstehen.',
    'Willkommen zurück! Der Staubsauger ist eingesperrt.',
  ] },
  // Auf dem Startbildschirm angetippt
  home: { mood: 'laugh', pose: 'cheer', t: [
    'Hihi, das kitzelt!',
    'Mein Vater ist Locher. Daher die Figur.',
    'Mein Cousin ist eine Luftschlange. Ein ziemlicher Durchhänger.',
    'Füße? Brauche ich nicht, ich schwebe über den Dingen.',
    'Unter dem Hut? Noch ein Hut.',
    'Ich war mal in der Waschmaschine. Seitdem bin ich bunt.',
    'Wenn das Fenster aufgeht, bin ich weg. Wörtlich.',
    'Vor Staubsaugern habe ich Respekt. Vor Laubbläsern Panik.',
    'Ich bestehe aus 600 Schnipseln. Einer fehlt, hast du ihn?',
    'Vorsicht! Ich bin frisch sortiert.',
    'Drück lieber auf den rosa Knopf. Ich bin nur die Deko.',
    'Oma war aus Krepppapier. Eine sehr dehnbare Frau.',
  ] },
};

/** Sprüche zu jedem Minispiel, während er die Regeln zeigt */
export const GAME_QUIPS: Record<string, string[]> = {
  reaction: ['Wer zu früh klatscht, klatscht allein.', 'Nicht blinzeln! Das übernehme ich für euch.', 'Erst gucken, dann klatschen. Ich verwechsle das immer.'],
  catcher: ['Ihr fangt meine Verwandten. Bitte vorsichtig.', 'Was runterfällt, muss ich nachher fegen.', 'Bitte nicht mit dem Mund fangen. Fragt nicht.'],
  tug: ['Wer loslässt, badet.', 'Ziehen, nicht drücken! Wie bei der Tür, an der ich immer hänge.', 'Kräftig ziehen! Das Seil hält mehr aus als ich.'],
  simon: ['Merken, tippen, strahlen. Wie die Sterne.', 'Ich merke mir einfach alles! Worum ging es gerade?', 'Eselsbrücken sind erlaubt. Der Esel weiß Bescheid.'],
  tower: ['Wer wackelt, hat Charakter.', 'Bitte nicht niesen. Bitte, bitte nicht niesen.', 'Schief ist auch eine Richtung.'],
  stopwatch: ['Ich habe keine Uhr. Ich habe ein Gefühl.', 'Zählt im Kopf mit. Meiner ist leider voller Schnipsel.', 'Beim Zahnarzt sind Sekunden länger. Hier nicht.'],
  cookie: ['Krümel zählen nicht. Die esse ich.', 'Ganz ruhige Hand! Der Keks ist nervöser als ihr.', 'Wer seinen Keks zerbricht, hat zwei. So sehe ich das.'],
  scratch: ['Rubbeln! Nicht am Bildschirm knabbern.', 'Nicht zu fest, da drunter wohnt jemand.', 'Ich habe auch mal lange gerubbelt. Es war nur ein Fleck.'],
  cross: ['Erst links, dann rechts, dann rennen.', 'Das Huhn ist auch drüben angekommen. Warum, weiß keiner.', 'Baumstämme fahren ohne Fahrplan. Wie der Bus.'],
  golf: ['Leise jetzt. Beim Golf flüstert sogar der Ball.', 'Der Ball ist rund, das Loch ist klein. Mehr weiß ich auch nicht.', 'Zu fest, zu sanft, zu schief. Ich kann alle drei.'],
  rps: ['Papier gewinnt immer. Ich bin da ganz neutral.', 'Vor Scheren habe ich Angst. Aus Gründen.', 'Der Stein denkt nicht viel nach. Das macht ihn gefährlich.'],
  hockey: ['Der Puck ist rund, damit er nicht aneckt.', 'Luft-Hockey! Endlich ein Sport, bei dem alle schweben wie ich.', 'Finger weg vom Rand! Der Puck hat Vorfahrt.'],
  row: ['Und Schlag, und Schlag! Ich steuere nur.', 'Wer im Kreis fährt, sieht mehr vom See.', 'Rudern ist wie Tanzen. Nur nasser und im Sitzen.'],
  climb: ['Nicht nach unten gucken. Da steht auch nichts.', 'Ich bin mal hochgeweht worden. Geht auch.', 'Oben gibt es frische Luft. Unten gibt es mich.'],
  ice: ['Rutschfeste Socken wären jetzt was.', 'Eis ist Wasser mit Haltung.', 'Schubsen ist hier Höflichkeit.'],
  trail: ['Bitte nicht in fremde Lichter laufen.', 'Bremsen? Haben wir weggelassen.', 'Immer eine klare Linie haben. Und dann nicht dagegenfahren.'],
  curling: ['Schieben, hoffen, so tun, als war es Absicht.', 'Heute muss niemand fegen. Für mich ist das Urlaub.', 'Der Stein rutscht, wohin er will. Ihr dürft ihn nur bitten.'],
  chests: ['In einer Truhe war mal ich. Gemütlich.', 'Wer teilt, bekommt nichts. Oma darf das nie erfahren.', 'Unauffällig gucken! Also nicht pfeifen.'],
  pass: ['Meins, deins, weg damit!', 'Teilen ist schön. Vor allem Sachen, die man nicht will.', 'So räume ich zu Hause auch auf. Alles zum Nachbarn.'],
  mole: ['Die Maulwürfe machen das freiwillig. Sagen sie.', 'Klopf, klopf! Wer da, ist hier die Preisfrage.', 'Die Maulwürfe zahlen keine Miete. Daher der Hammer.'],
  pillow: ['Kissen sind weich. Bis sie ankommen.', 'Danach bitte alles aufschütteln. Auch die Freunde.', 'Ducken oder springen! Hinlegen gilt leider nicht.'],
  frost: ['Bitte warm anziehen! Mein Schal ist leider auch aus Papier.', 'Auftauen dauert sonst länger. Ich kenne das von Erbsen.', 'Wer eingefroren ist, hat wenigstens Pause.'],
  decoy: ['Quak! Das war ich, glaube ich.', 'Eine Ente ist keine Ente. Mehr sage ich nicht.', 'Hier krümelt jemand! Ausnahmsweise bin ich es nicht.'],
  statue: ['Ich kann super stillstehen. Außer es zieht.', 'Nicht lachen! Auch nicht innen.', 'Stillhalten! Jetzt juckt natürlich die Nase.'],
  pinball: ['Wer den Tisch umwirft, räumt ihn auch auf.', 'Drei gegen einen Tisch. Der Tisch ist zuversichtlich.', 'Klingeling! Das Geräusch mache ich selbst.'],
  lift: ['Ganz ruhig heben. Wie eine Suppe, nur mit Kugel.', 'Erst absprechen, dann heben. Oder umgekehrt und lachen.', 'Links und rechts zusammen. Bei mir klappt das nie.'],
  lamp: ['Im Dunkeln bin ich grau. Sagt es keinem.', 'Wer hat den Stecker gezogen? Ich frage für mich.', 'Einer leuchtet, einer läuft. Stolpern dürfen beide.'],
  seesaw: ['Ich durfte nie auf die Wippe. Zu leicht.', 'Kurz tippen, hoch fliegen. Frühstück lieber später.', 'Oben ist die Aussicht toll. Unten auch, nur kürzer.'],
  flap: ['Fliegen kann jeder. Landen auch.', 'Ich fliege ohne Tippen. Fenster auf genügt.', 'Flattern, nicht zappeln! Na gut, zappeln geht auch.'],
  disc: ['Mir wird vom Zusehen schwindelig. Weiter so!', 'Das ist kein Teller. Ich habe es leider getestet.', 'Kreisen, werfen, staunen. Und so tun, als war es geplant.'],
  snake: ['Mit vollem Mund lenkt man nicht. Oder doch?', 'Wer satt ist, spielt falsch.', 'Das sind Streusel. Ich habe extra nachgezählt, ob ich noch ganz bin.'],
  memory: ['Ich kenne alle Karten. Nur nicht, wo sie liegen.', 'Wo war das noch mal? Ich frage für die Karten.', 'Links oben war die Ente. Oder war das gestern?'],
  cups: ['Ich weiß, wo der Stern ist. Ich sag es nur nicht.', 'Drei Hüte, und keiner passt mir.', 'Immer auf die Hände schauen. Nein, auf die andere.'],
  dig: ['Falls ihr Socken findet: nicht meine. Ich habe keine Füße.', 'Tief graben! In Australien winken sie schon.', 'Buddeln wollen alle. Zuschütten will nachher keiner.'],
  foam: ['Bitte nur mit Schaumstoff. Die Ente guckt zu.', 'Das tut nicht weh. Höchstens ein bisschen im Stolz.', 'Wer baden geht, war sowieso mal wieder dran.'],
  volley: ['Immer schön den Kopf hinhalten!', 'Der Sand ist überall. Auch morgen noch.', 'Der Ball ist weich, der Kopf hoffentlich nicht.'],
  paint: ['Mein Hut war früher schwarz. Dann kam dieses Spiel.', 'Boing heißt: knapp vorbei ist auch lustig.', 'Wer zu lange pustet, braucht ein Handtuch.'],
  bike: ['Zu zweit radeln ist wie heiraten, nur mit Klingel.', 'Links Bremse, rechts Gas. Was soll da schiefgehen?', 'Bitte auf den Rädern landen. Die sind dafür da.'],
};

/** Spruch zum Minispiel: gleicher Moment = gleicher Spruch auf allen Geräten */
export const gameQuip = (id: string, seed: number) => {
  const l = GAME_QUIPS[id] ?? ['Viel Spaß! Ich schaue zu.'];
  return l[Math.abs(seed) % l.length];
};

export type Talk = 'viel' | 'wenig' | 'stumm';
export const TALK_NAMES: Record<Talk, string> = { viel: 'Redet viel', wenig: 'Wenig', stumm: 'Stumm' };
/** Bei „Wenig“ meldet er sich nur, wenn wirklich etwas passiert */
export const RARE: Occasion[] = ['bought', 'price', 'buying', 'bee', 'finale', 'draw', 'won', 'close', 'tie', 'bonus', 'over', 'duelWon'];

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

/** Sucht einen Spruch aus, den es in dieser Partie noch nicht gab (erst wenn alle dran waren, geht es von vorn los). Gleicher Moment = gleicher Spruch auf allen Geräten. */
export class LinePicker {
  private used = new Set<string>();
  pick(o: Occasion, seed: number, name = ''): { text: string; mood: Mood; pose: Pose } | null {
    const l = LINES[o];
    const ok = l.t.map((_, i) => i).filter((i) => name || !l.t[i].includes('{n}'));
    if (!ok.length) return null;
    let free = ok.filter((i) => !this.used.has(o + i));
    if (!free.length) {
      for (const i of ok) this.used.delete(o + i);
      free = ok;
    }
    const i = free[Math.abs(Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 8) % free.length];
    this.used.add(o + i);
    return { text: l.t[i].replaceAll('{n}', name), mood: l.mood, pose: l.pose ?? 'hello' };
  }
  reset() {
    this.used.clear();
  }
}
