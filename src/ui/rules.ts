import { st, svg } from './icons';

/** Bildzeichen für die Regel-Zeilen: was man tut, worauf man achtet, wie man gewinnt */
const PIC = {
  tap: st('M9 11V5.5a1.9 1.9 0 0 1 3.8 0V11l4.6 1.2c1.4.4 2 1.4 1.8 2.8l-.7 5.5H11L6.4 15c-1-1.3.6-2.8 1.9-1.9z', 2.1) + st('M5.5 6.5C5.5 3.7 7.6 2 10.9 2s5.4 1.7 5.4 4.500', 1.8),
  hold: st('M9 11V5.5a1.9 1.9 0 0 1 3.8 0V11l4.6 1.2c1.4.4 2 1.4 1.8 2.8l-.7 5.5H11L6.4 15c-1-1.3.6-2.8 1.9-1.9z', 2.1) + `<circle cx="10.900" cy="5" r="4" fill="none" stroke="#ef476f" stroke-width="2"/>`,
  side: st('M3 12h18M7 7.500L2.500 12 7 16.500M17 7.500l4.500 4.500-4.500 4.500'),
  down: st('M12 3v17M6 14.500l6 6 6-6'),
  sling: st('M19 5L7 17M7 9.500V17h7.500') + `<circle cx="18.500" cy="5.500" r="3" fill="#ef476f" stroke="#1d1b26" stroke-width="2"/>`,
  stick: `<circle cx="12" cy="12" r="9" fill="#fffaf0" stroke="#1d1b26" stroke-width="2.200"/><circle cx="14.500" cy="10" r="4.500" fill="#ffd166" stroke="#1d1b26" stroke-width="2.200"/>`,
  eye: `<path d="M2 12c3-5 6.500-7 10-7s7 2 10 7c-3 5-6.500 7-10 7s-7-2-10-7z" fill="#fff" stroke="#1d1b26" stroke-width="2.200" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.400" fill="#1d1b26"/>`,
  warn: `<path d="M12 3l10 17H2z" fill="#ffd166" stroke="#1d1b26" stroke-width="2.200" stroke-linejoin="round"/>` + st('M12 9.500v4.500M12 17.200v.1', 2.6),
  clock: `<circle cx="12" cy="12" r="9" fill="#fff" stroke="#1d1b26" stroke-width="2.200"/>` + st('M12 7v5l3.500 2'),
  cup: `<path d="M6 3h12v5c0 4-2.600 6-6 6s-6-2-6-6z" fill="#ffb800" stroke="#1d1b26" stroke-width="2" stroke-linejoin="round"/>` + st('M6 5H3c0 3 1 4.600 3.400 5M18 5h3c0 3-1 4.600-3.400 5', 2) + `<path d="M12 14v3M8 20.500h8v-3.200H8z" fill="#9b5de5" stroke="#1d1b26" stroke-width="2" stroke-linejoin="round"/>`,
  heart: `<path d="M12 20.500C5 15.500 2.500 12 2.500 8.600a4.900 4.900 0 0 1 9.500-1.700 4.900 4.900 0 0 1 9.500 1.700c0 3.400-2.500 6.900-9.500 11.900z" fill="#ef476f" stroke="#1d1b26" stroke-width="2.200" stroke-linejoin="round"/>`,
  team: `<circle cx="8" cy="8" r="4" fill="#3a86ff" stroke="#1d1b26" stroke-width="2"/><circle cx="16" cy="8" r="4" fill="#ef476f" stroke="#1d1b26" stroke-width="2"/>` + st('M3 20c0-4 2-6 5-6s4 1 4 1 1-1 4-1 5 2 5 6', 2),
  pen: `<path d="M4 20l1.500-5L16 4.500l3.500 3.500L9 18.500z" fill="#ffd166" stroke="#1d1b26" stroke-width="2.200" stroke-linejoin="round"/>`,
} as const;
type Pic = keyof typeof PIC;
type Step = [Pic, string];

/** Kurzfassung in drei Zeilen: worum es geht, was man tut, wie man gewinnt. Ausführlich steht es in defs.ts. */
export const STEPS: Record<string, [Step, Step, Step]> = {
  reaction: [['eye', 'Warte, bis der Kristall grün leuchtet.'], ['tap', 'Dann sofort tippen. Zu früh kostet eine Sekunde.'], ['cup', 'Drei Durchgänge, der Schnellste gewinnt.']],
  catcher: [['side', 'Zieh den Kescher hin und her.'], ['warn', 'Graue Wolken meiden: Der Blitz lähmt dich.'], ['cup', 'Wer am meisten Konfetti fängt, gewinnt.']],
  tug: [['tap', 'Tippt so schnell ihr könnt auf ZIEH.'], ['team', 'Der Schnitt eures Teams zählt.'], ['cup', 'Zieht das Seil auf eure Seite.']],
  simon: [['eye', 'Vier Felder leuchten der Reihe nach auf.'], ['tap', 'Tipp sie genauso nach. Jede Runde kommt eins dazu.'], ['cup', 'Wer sich am meisten merkt, gewinnt.']],
  tower: [['eye', 'Der Block schwebt hin und her.'], ['tap', 'Tippen, dann fällt er. Was übersteht, ist weg.'], ['cup', 'Der höchste Turm gewinnt.']],
  stopwatch: [['clock', 'Die Uhr läuft und wird bald unsichtbar.'], ['tap', 'Zähl mit und stopp genau bei der Zielzeit.'], ['cup', 'Drei Versuche. Wer am nächsten dran ist, gewinnt.']],
  cookie: [['pen', 'Zieh mit dem Finger die gestrichelte Form nach.'], ['clock', 'Ist einer fertig, läuft für alle anderen die Uhr.'], ['cup', 'Der genaueste Keks gewinnt.']],
  scratch: [['side', 'Rubbel drei Lose mit dem Finger frei.'], ['clock', 'So schnell es geht!'], ['cup', 'Wer zuerst alle drei frei hat, gewinnt.']],
  cross: [['tap', 'Tippen: vor. Wischen: zur Seite oder zurück.'], ['warn', 'Achtung, Autos! Im Fluss auf den Stämmen bleiben.'], ['cup', 'Wer am weitesten kommt, gewinnt.']],
  golf: [['sling', 'Zieh zurück wie eine Schleuder und lass los.'], ['warn', 'Wasser kostet einen Strafschlag.'], ['cup', 'Drei Bahnen. Die wenigsten Schläge gewinnen.']],
  rps: [['tap', 'Wähl Stein, Schere oder Papier.'], ['clock', 'Bis die Zeit um ist, darfst du dich umentscheiden.'], ['cup', 'Wer zuerst zwei Runden gewinnt.']],
  hockey: [['stick', 'Der Schläger folgt deinem Finger.'], ['warn', 'Tor schießen und das eigene bewachen.'], ['cup', 'Wer zuerst genug Tore hat oder am Ende führt.']],
  row: [['down', 'Zieh nach unten: ein Ruderschlag.'], ['side', 'Links dreht nach rechts, rechts nach links.'], ['cup', 'Wer zuerst im Ziel ist, gewinnt.']],
  climb: [['down', 'Zieh das Seil mit dem Daumen nach unten.'], ['hold', 'Immer abwechselnd. Ohne Daumen rutschst du ab!'], ['cup', 'Wer zuerst oben ist, gewinnt.']],
  ice: [['stick', 'Rutsch mit dem Joystick über das Eis.'], ['tap', 'Der Knopf stößt alle weg. Mit Anlauf viel stärker!'], ['cup', 'Wer am längsten oben bleibt, gewinnt.']],
  trail: [['hold', 'Halte links oder rechts, um zu lenken.'], ['warn', 'Fahr nirgends gegen, auch nicht in deine Spur.'], ['cup', 'Wer am längsten fährt, gewinnt.']],
  curling: [['sling', 'Zieh zurück wie eine Schleuder und lass los.'], ['warn', 'Fremde Steine darfst du wegkicken.'], ['cup', 'Je näher an der Mitte, desto mehr Punkte.']],
  chests: [['tap', 'Tipp heimlich eine Truhe an.'], ['warn', 'Wollen mehrere dieselbe, bekommt keiner etwas.'], ['cup', 'Wer die meisten Münzen hat, gewinnt.']],
  pass: [['down', 'Deine eigene Form ziehst du nach unten: ein Punkt.'], ['side', 'Alles andere schiebst du zum Nachbarn.'], ['cup', 'Wer die meisten Punkte sammelt, gewinnt.']],
  mole: [['team', 'Einer hat den Hammer, die anderen sind Maulwürfe.'], ['tap', 'Tipp ein Loch an: hauen oder dorthin umziehen.'], ['cup', 'Schaffen die Maulwürfe das Ziel, gewinnen sie.']],
  pillow: [['team', 'Einer schießt Kissen, die anderen weichen aus.'], ['tap', 'Tiefes Kissen: springen. Hohes Kissen: ducken.'], ['heart', 'Ohne Herzen ist man raus. Bleibt jemand stehen, gewinnt das Team.']],
  frost: [['team', 'Einer friert die anderen durch Berühren ein.'], ['stick', 'Lauf weg und taue deine Freunde wieder auf.'], ['cup', 'Sind alle gefroren, gewinnt der Fänger.']],
  decoy: [['eye', 'Eine Ente ist falsch und futtert heimlich Krümel.'], ['tap', 'Ente antippen, Kescher werfen. Jeder hat nur wenige.'], ['cup', 'Ist sie satt, bevor ihr sie fangt, gewinnt sie.']],
  statue: [['hold', 'Halten: laufen. Loslassen: stehen bleiben.'], ['eye', 'Dreht sich der Ochs um, darf keiner wackeln.'], ['cup', 'Berührt einer den Pokal, gewinnt das Team.']],
  pinball: [['tap', 'Jeder im Team hat einen Arm am Flippertisch.'], ['side', 'Der Einzelne kippt den Tisch.'], ['cup', 'Alle Sterne an: Das Team gewinnt. Kugeln weg: der Einzelne.']],
  lift: [['hold', 'Halten: Deine Seite der Stange steigt.'], ['warn', 'Die Kugel darf in kein Loch rollen.'], ['cup', 'Wer sie zuerst in den Stern rollt, gewinnt.']],
  lamp: [['team', 'Einer hält die Lampe, der andere läuft.'], ['eye', 'Sterne sieht man nur im Licht.'], ['cup', 'Das Team mit den meisten Sternen gewinnt.']],
  seesaw: [['eye', 'Drei Lichter auf dem Knopf zählen jede Landung an.'], ['tap', 'Wird er grün, tippt ihr beide einmal kurz. Nicht halten!'], ['cup', 'Gut getroffen fliegt ihr höher. Die meisten Sterne gewinnen.']],
  flap: [['tap', 'Kurz tippen: ein Flügelschlag nach oben.'], ['warn', 'Anstoßen kostet ein Herz. Du hast drei.'], ['cup', 'Wer am weitesten fliegt, gewinnt.']],
  disc: [['sling', 'Zieh eine Linie nach oben: Genau so fliegt die Scheibe, nur doppelt so weit.'], ['stick', 'Einmal drehen, dann schnell gerade hoch: ein straffer Schuss.'], ['cup', 'Triff den Korb, dann kommt die nächste Bahn. Wer zuerst alle fünf hat, gewinnt.']],
  snake: [['stick', 'Zieh und lenk. Friss Streusel und werde länger.'], ['warn', 'Kopf gegen eine andere Schlange: Du platzt!'], ['cup', 'Wer am Ende am längsten ist, gewinnt.']],
  memory: [['tap', 'Deck zwei Karten auf.'], ['eye', 'Passen sie, darfst du nochmal. Sonst ist der andere dran.'], ['cup', 'Wer mehr Paare findet, gewinnt.']],
  cups: [['tap', 'Einer mischt: schnell Hut um Hut antippen, jeder Tipp tauscht.'], ['eye', 'Der andere behält den Stern im Blick und zeigt darauf.'], ['cup', 'Wer mehr Sterne findet, gewinnt.']],
  dig: [['tap', 'Grabt abwechselnd ein Feld auf.'], ['eye', 'Die Zahl sagt, wie viele Schritte es zum Schatz sind.'], ['cup', 'Wer zuerst zwei Schätze hat, gewinnt.']],
  foam: [['tap', 'Stich: Der andere muss einen Schritt zurück.'], ['warn', 'Abwehren ohne Stich: Du stehst offen da, und ein Treffer zählt doppelt!'], ['cup', 'Wer den anderen zweimal ins Wasser schubst, gewinnt.']],
  volley: [['side', 'Zieh den Finger, deine Figur läuft mit.'], ['eye', 'Stell dich unter den Ball. Köpfen geht von allein.'], ['cup', 'Fünf Punkte gewinnen.']],
  paint: [['hold', 'Halten: Der Ballon wächst. Loslassen: Er fliegt. Zu lange: Er platzt in der Hand!'], ['eye', 'Nur ein Nagel lässt ihn platzen. Ziel vor den Nagel, die Scheibe dreht sich!'], ['cup', 'Wer am Ende die größte Farbfläche hat, gewinnt.']],
  bike: [['hold', 'Rechts Gas, links Bremse. Mehr gibt es nicht.'], ['warn', 'Lande gerade auf beiden Rädern.'], ['cup', 'Wer zuerst im Ziel ist, gewinnt.']],
};

export const stepsHtml = (game: string) =>
  `<ol class="steps">${(STEPS[game] ?? []).map(([p, t]) => `<li><span class="pic">${svg(PIC[p], 34)}</span><span>${t}</span></li>`).join('')}</ol>`;
