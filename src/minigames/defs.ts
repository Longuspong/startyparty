import type { Difficulty, MgCat, Player } from '../core/types';
import type { Rng } from '../core/rng';
import { COOKIE, cookieBot } from './cookieShapes';
import { CROSS, crossBotScore } from './crossCourse';
import { catcherBot } from './catcherSim';
import type { TraceFn } from './botTrace';
import { reactionBot } from './sims/reaction';
import { simonBot } from './sims/simon';
import { towerBot } from './sims/tower';
import { stopwatchBot } from './sims/stopwatch';
import { scratchBot } from './sims/scratch';
import { CLIMB, climbBot } from './sims/climb';
import { golfBot } from './sims/golf';
export { CLIMB };
import { GOLF } from './golfCourse';
import { RPS, rpsBotRun, rpsSettle } from './rpsPlan';
import { BIKE, bikeSim } from './rt/bikeSim';
import { frostSim } from './rt/frostSim';
import { HOCKEY, hockeySim } from './rt/hockeySim';
import { iceSim } from './rt/iceSim';
import { ROW, rowSim } from './rt/rowSim';
import { TRAIL, trailSim } from './rt/trailSim';
import { MOLE, moleSim } from './rt/moleSim';
import { PILLOW, pillowSim } from './rt/pillowSim';
import { CURL, curlFmt, curlingSim } from './rt/curlingSim';
import { CHEST, chestSim } from './rt/chestSim';
import { PASS, passSim } from './rt/passSim';
import { DECOY, decoySim } from './rt/decoySim';
import { STATUE, statueSim } from './rt/statueSim';
import { PIN, pinballSim } from './rt/pinballSim';
import { LIFT, liftSim } from './rt/liftSim';
import { LAMP, lampSim } from './rt/lampSim';
import { SEE, seesawSim } from './rt/seesawSim';
import { MEM, memorySim } from './rt/memorySim';
import { CUPS, cupsSim } from './rt/cupsSim';
import { DIG, digSim } from './rt/digSim';
import { FOAM, foamSim } from './rt/foamSim';
import { VOL, volleySim } from './rt/volleySim';
import { PAINT, paintSim } from './rt/paintSim';
import { SNAKE, snakeSim } from './rt/snakeSim';
import { DISC, discBot, discScore } from './sims/disc';
import { FLAP, flapBot } from './sims/flap';
import type { RtFactory } from './rt/types';

/**
 * Reine Spielregeln der Minispiele (ohne Grafik), damit der Host
 * sie auswerten und Bots simulieren kann.
 *
 * Fairness-Prinzip: Jedes Gerät spielt das Minispiel lokal mit demselben
 * Zufalls-Seed (gleiche Abläufe für alle). Gemessen wird auf dem eigenen
 * Gerät, deshalb spielt die Netzwerk-Latenz für das Ergebnis keine Rolle.
 */


/** Rubbel-Rennen: Spielzeit und Anzahl der Lose */
export const SCRATCH = { duration: 30000, cards: 3 };
function scratchFmt(v: number) {
  if (v >= 300) return `alle frei in ${((SCRATCH.duration - (v - 300) * 100) / 1000).toFixed(1).replace('.', ',')} s`;
  return `${Math.round(v / 3)} % freigerubbelt`;
}

export interface MinigameDef {
  id: string;
  name: string;
  cat: MgCat;
  /** Kurze Regel für den Intro-Bildschirm */
  rules: string;
  controls: string;
  /** Spielzeit in ms (ohne 3-2-1-Countdown) */
  duration: number;
  higherBetter: boolean;
  /** Wertung, wenn jemand kein Ergebnis liefert */
  worst: number;
  unit: string;
  /** Live-Spiele schicken während des Spiels Zwischenstände */
  live?: boolean;
  /** Nur spielbar bei genau zwei Teams? */
  needsTwoTeams?: boolean;
  /** Echtzeit-Spiel: der Host rechnet die Physik */
  rt?: RtFactory;
  /** Anzeige eines Ergebnisses (Standard: Zahl + Einheit) */
  fmt?: (v: number) => string;
  /** Kurze Anzeige in der Punkteleiste während des Spiels */
  liveFmt?: (v: number) => string;
  /** Alle sehen dieselbe Szene mit allen Spielern (kein Zuschauen pro Handy nötig) */
  shared?: boolean;
  /** Rundenbasiert: man schießt/spielt abwechselnd und schaut sonst zu */
  turnBased?: boolean;
  /**
   * Wettlauf: Ist der Erste fertig, haben die anderen noch so viele ms. Bots, die bis dahin
   * nicht fertig sind, bekommen ihren Zwischenstand (botLive) zu diesem Zeitpunkt.
   */
  race?: number;
  /** Zwischenstand eines Bots nach ms Spielzeit (Standard: gleichmäßig bis zum Endergebnis) */
  botLive?: (final: number, ms: number) => number;
  bot: (diff: Difficulty, rng: Rng) => number;
  /** Bot-Ergebnis, das vom Seed abhängt (die Spiele rechnen genauso, damit Anzeige und Wertung gleich sind) */
  botRun?: (diff: Difficulty, seed: number, id: string, teams: string[][], players: Record<string, Pick<Player, 'bot'> | undefined>) => number;
  /**
   * Bot spielt das Spiel wirklich durch (gleicher Seed wie alle): Ergebnis, Verlauf und wann er fertig ist.
   * Hat Vorrang vor botRun/bot/botLive. Die Spiele zeigen die Bots nach genau diesem Verlauf.
   */
  botTrace?: TraceFn<any>;
  /** Am Ende Ergebnisse angleichen (z. B. Bot gegen Mensch im Duell: Nullsumme) */
  settle?: (scores: Record<string, number>, teams: string[][], botLike: (id: string) => boolean) => Record<string, number>;
  /** Für Live-Spiele: Zuwachs pro Tick (dt in ms) */
  botTick?: (diff: Difficulty, rng: Rng, dt: number) => number;
}

const pick = <T>(diff: Difficulty, e: T, m: T, h: T) => (diff === 'easy' ? e : diff === 'medium' ? m : h);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const COUNTDOWN_MS = 3000;

export const MINIGAMES: MinigameDef[] = [
  {
    id: 'reaction',
    shared: true,
    name: 'Blitzklatscher',
    cat: 'ffa',
    rules: 'Warte, bis der Kristall grün leuchtet, und tippe dann so schnell du kannst. Drei Durchgänge. Zu früh getippt gibt eine Strafsekunde!',
    controls: 'Tippen',
    duration: 22000,
    higherBetter: false,
    worst: 4500,
    unit: 'ms',
    fmt: (v) => `insgesamt ${v} ms`,
    liveFmt: (v) => `${Math.round(v)} ms`,
    // Bots spielen die drei Durchgänge wirklich (Reaktionszeit, manchmal zu früh = +1 s)
    botTrace: reactionBot,
    bot: (d, r) => {
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        sum += clamp(r.gauss(pick(d, 590, 480, 400), pick(d, 90, 65, 45)), 260, 1100);
        if (r.chance(pick(d, 0.14, 0.08, 0.04))) sum += 1000;
      }
      return Math.round(sum);
    },
  },
  {
    id: 'catcher',
    name: 'Konfetti-Kescher',
    cat: 'ffa',
    rules: 'Fang mit deinem Kescher möglichst viel Konfetti. Finger weg von den grauen Gewitterwolken: Ein Blitz kostet einen Punkt und lähmt dich 1,5 Sekunden lang!',
    controls: 'Finger nach links/rechts ziehen',
    duration: 20000,
    higherBetter: true,
    worst: 0,
    unit: 'Punkte',
    // Bots spielen wirklich mit: dieselben Teile, begrenztes Tempo, Reaktionszeit, übersehene Wolken
    botTrace: catcherBot,
    bot: (d, r) => Math.round(clamp(r.gauss(pick(d, 16, 25, 31), 3), 0, 40)),
  },
  {
    id: 'tug',
    shared: true,
    name: 'Tauziehen',
    cat: '2v2',
    rules: 'Tauziehen! Tippt so schnell ihr könnt auf ZIEH, um das Seil auf eure Seite zu holen. Euer Team-Schnitt zählt.',
    controls: 'Schnell tippen',
    duration: 10000,
    higherBetter: true,
    worst: 0,
    unit: 'Züge',
    live: true,
    needsTwoTeams: true,
    bot: (d, r) => Math.round(pick(d, 45, 62, 76) + r.gauss(0, 4)),
    botTick: (d, r, dt) => (dt / 1000) * pick(d, 4.6, 6.3, 7.7) * (0.75 + r.next() * 0.5),
  },
  {
    id: 'simon',
    name: 'Sternen-Echo',
    cat: 'ffa',
    rules: 'Planet, Mond, Stern und Ufo leuchten in einer Reihenfolge auf. Merk sie dir und tippe sie nach. Jede Runde kommt eins dazu.',
    controls: 'Leuchtende Felder antippen',
    duration: 45000,
    higherBetter: true,
    worst: 0,
    unit: 'Sterne',
    botTrace: simonBot,
    bot: (d, r) => Math.round(clamp(r.gauss(pick(d, 4, 6.5, 8.5), 1.3), 1, 14)),
  },
  {
    id: 'tower',
    name: 'Wackelturm',
    cat: 'ffa',
    rules: 'Ein Block schwebt hin und her. Tippe, um ihn fallen zu lassen. Was übersteht, wird abgeschnitten. Wer stapelt am höchsten?',
    controls: 'Tippen zum Fallenlassen',
    duration: 30000,
    higherBetter: true,
    worst: 0,
    unit: 'Blöcke',
    botTrace: towerBot,
    bot: (d, r) => Math.round(clamp(r.gauss(pick(d, 7, 11, 15), 2), 1, 30)),
  },
  {
    id: 'stopwatch',
    name: 'Punktlandung',
    cat: 'ffa',
    rules: 'Stoppe die Uhr genau bei der Zielzeit. Nach kurzer Zeit wird die Anzeige unsichtbar: Zähl im Kopf mit! Drei Versuche, die Abweichung wird addiert.',
    controls: 'Tippen zum Stoppen',
    duration: 36000,
    higherBetter: false,
    worst: 9000,
    unit: 'ms daneben',
    fmt: (v) => `insgesamt ${v} ms daneben`,
    liveFmt: (v) => `${Math.round(v)} ms`,
    botTrace: stopwatchBot,
    bot: (d, r) => Math.round(clamp(Math.abs(r.gauss(pick(d, 1500, 850, 450), pick(d, 450, 250, 130))), 60, 9000)),
  },
  {
    id: 'cookie',
    name: 'Keks-Ausstecher',
    cat: 'ffa',
    rules: `Ein Keks, eine Form. Zieh deine Linie einmal rundherum, möglichst genau auf dem gestrichelten Umriss: Nur wo sie ihn fast berührt, ist er ausgestochen. Es zählt allein die Genauigkeit. Trifft sich deine Linie wieder, bist du fertig. Sobald der Erste fertig ist, haben alle anderen noch ${COOKIE.race / 1000} Sekunden. Wer dann nicht fertig ist, bekommt nur den geschafften Teil angerechnet.`,
    controls: 'Finger auf den Umriss setzen und die Form freihand nachziehen',
    duration: COOKIE.duration,
    race: COOKIE.race,
    higherBetter: true,
    worst: 0,
    unit: '%',
    fmt: (v) => `${Math.round(v)} % genau`,
    liveFmt: (v) => `${Math.round(v)} %`,
    // Bots stechen wirklich aus (wackelnde Hand, gleiche Wertung)
    botTrace: cookieBot,
    bot: (d, r) => Math.round(clamp(r.gauss(pick(d, 45, 58, 70), pick(d, 9, 7, 5)), 15, 95) * 10) / 10,
  },
  {
    id: 'scratch',
    name: 'Rubbel-Rennen',
    cat: 'ffa',
    rules: 'Drei Rubbellose, so schnell wie möglich freirubbeln! Wer zuerst alle drei frei hat, gewinnt. Wer nicht fertig wird, zählt nach Fortschritt.',
    controls: 'Mit dem Finger über das Los wischen',
    duration: SCRATCH.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    fmt: scratchFmt,
    botLive: (v, ms) => {
      if (v < 300) return (v * Math.min(ms, SCRATCH.duration)) / SCRATCH.duration;
      const t = SCRATCH.duration - (v - 300) * 100;
      return ms >= t ? v : Math.min(299.9, (300 * ms) / t);
    },
    liveFmt: (v) => (v >= 300 ? 'alle frei!' : `${Math.round(v / 3)} %`),
    botTrace: scratchBot,
    bot: (d, r) => {
      // Zeit für alle drei Lose; leichte Bots schaffen es manchmal nicht
      const t = r.gauss(pick(d, 23000, 18000, 13500), pick(d, 3500, 2500, 1500));
      if (t >= SCRATCH.duration) return Math.round(clamp(r.gauss(250, 30), 120, 299) * 10) / 10;
      return Math.round((300 + Math.max(0, SCRATCH.duration - Math.max(9000, t)) / 100) * 10) / 10;
    },
  },
  {
    id: 'cross',
    name: 'Hüpf-Parcours',
    cat: 'ffa',
    shared: true,
    rules: 'Alle hüpfen gleichzeitig los, jeder auf seinem eigenen Spielfeld: über Straßen voller Autos und durch den Fluss auf Baumstämmen und Fässern (die tauchen ab und zu unter!). Tippen oder nach oben wischen = ein Hüpfer vor, nach unten wischen = zurück, nach links/rechts wischen = zur Seite. Auf einem Stamm treibt man mit – nicht vom Rand treiben lassen! Wer angefahren wird oder ins Wasser fällt, muss zurück zur letzten Wiese. Die Leiste am Rand zeigt, wie weit die anderen sind. Wer zuerst im Ziel ist, gewinnt.',
    controls: 'Tippen/hoch = vor · runter = zurück · links/rechts wischen',
    duration: CROSS.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Reihen',
    fmt: (v) => (v >= 1000 ? `im Ziel nach ${((CROSS.duration - (v - 1000) * 100) / 1000).toFixed(1).replace('.', ',')} s` : `${v} ${v === 1 ? 'Reihe' : 'Reihen'} geschafft`),
    liveFmt: (v) => (v >= 1000 ? 'im Ziel!' : `Reihe ${Math.floor(v)}`),
    botLive: (v, ms) => {
      if (v < 1000) return Math.floor(v * Math.min(1, ms / CROSS.duration));
      const fin = CROSS.duration - (v - 1000) * 100;
      return ms >= fin ? v : Math.min(CROSS.rows - 1, Math.floor((CROSS.rows * ms) / fin));
    },
    botRun: (d, seed, id) => crossBotScore(d, seed, id),
    bot: (d, r) => {
      // nur als Ersatz (z. B. Übernahme nach Verbindungsabbruch); sonst spielt der Bot die Strecke wirklich
      const t = r.gauss(pick(d, 35000, 28500, 23000), pick(d, 4500, 3000, 2000));
      if (t >= CROSS.duration) return Math.round(clamp(r.gauss(19, 3), 6, CROSS.rows - 1));
      return 1000 + Math.round((CROSS.duration - Math.max(15000, t)) / 100);
    },
  },
  {
    id: 'golf',
    name: 'Minigolf',
    cat: 'ffa',
    shared: true,
    rules: 'Alle spielen gleichzeitig drei Minigolf-Bahnen, schräg von oben gesehen. Fass irgendwo auf den Bildschirm und zieh zurück wie bei einer Schleuder: Die Punkte zeigen, wohin der Ball rollt, loslassen = Schlag. Pilze federn, Sand bremst, Schnellbänder schieben an, durch ein Rohr geht es abgekürzt, und Wasser kostet einen Strafschlag. Zu schnelle Bälle rollen übers Loch. Nach jedem Loch siehst du den Schlagzettel. Höchstens 6 Schläge pro Loch, sonst zählt es 7. Wer insgesamt die wenigsten Schläge braucht, gewinnt.',
    controls: 'Zurückziehen wie eine Schleuder, loslassen',
    duration: GOLF.duration,
    higherBetter: false,
    worst: GOLF.holes * GOLF.giveUp,
    unit: 'Schläge',
    fmt: (v) => `${v} ${v === 1 ? 'Schlag' : 'Schläge'}`,
    liveFmt: (v) => `${Math.round(v)} Schl.`,
    // Bots planen jeden Schlag und spielen mit derselben Ball-Physik
    botTrace: golfBot,
    bot: (d, r) => Math.round(clamp(r.gauss(pick(d, 12.5, 10.5, 9), pick(d, 1.8, 1.4, 1.1)), 5, GOLF.holes * GOLF.giveUp)),
  },
  {
    id: 'rps',
    name: 'Schnick-Schnack',
    cat: '2v2',
    shared: true,
    rules: 'Das klassische Duell, 1 gegen 1: Schere schlägt Papier, Papier schlägt Stein, Stein schlägt Schere. Best of 3 – wer zuerst zwei Runden gewinnt, hat das Duell gewonnen. In jeder Runde läuft ein Countdown: So lange kannst du wählen und auch noch umentscheiden. Ist er abgelaufen, steht dein Zeichen fest, und bei „Schnick, Schnack, Schnuck!“ zeigen beide gleichzeitig. Gleiches Zeichen? Dann einfach nochmal. Wer nichts wählt, verliert die Runde.',
    controls: 'Stein, Schere oder Papier antippen',
    duration: RPS.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Punkte',
    fmt: (v) => (v >= 2 ? 'Duell gewonnen' : v >= 1 ? 'unentschieden' : 'Duell verloren'),
    liveFmt: (v) => `${Math.round(v)} ${Math.round(v) === 1 ? 'Sieg' : 'Siege'}`,
    botRun: rpsBotRun,
    settle: rpsSettle,
    bot: (_d, r) => r.int(0, 2),
  },
  {
    id: 'hockey',
    name: 'Luft-Hockey',
    cat: '2v2',
    needsTwoTeams: true,
    shared: true,
    rules: `Das klassische Duell am Luftkissen-Tisch! Dein Schläger folgt deinem Finger – schieß den Puck ins Tor der anderen und verteidige dein eigenes. Wer zuerst ${HOCKEY.winGoals} Tore hat oder nach einer Minute vorne liegt, gewinnt. Im 2 gegen 2 spielt einer hinten in der Abwehr, einer vorne im Sturm.`,
    controls: 'Finger aufs Spielfeld legen und den Schläger schieben',
    duration: HOCKEY.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Tore',
    rt: hockeySim,
    fmt: (v) => `${v} ${v === 1 ? 'Tor' : 'Tore'}`,
    bot: () => 0,
  },
  {
    id: 'row',
    name: 'Ruder-Rennen',
    cat: '2v2',
    needsTwoTeams: true,
    shared: true,
    rules: 'Rudert um die Wette den Fluss hinunter! Zum Rudern mit dem Finger nach unten ziehen. Ein Schlag links dreht das Boot nach rechts, ein Schlag rechts nach links – beide zusammen fahren geradeaus. Im 2 gegen 2 hat jeder ein Ruder, also findet euren Takt! Hastiges Wischen bringt wenig: Warte, bis das Ruder wieder bereit ist. Vorsicht vor Felsen und dem Ufer.',
    controls: 'Nach unten ziehen = Ruderschlag (Duell: links und rechts)',
    duration: ROW.duration,
    higherBetter: true,
    worst: 0,
    unit: 'm',
    rt: rowSim,
    fmt: (v) => (v >= 1000 ? `im Ziel nach ${((ROW.duration - (v - 1000) * 100) / 1000).toFixed(1).replace('.', ',')} s` : `${v} m gerudert`),
    bot: () => 0,
  },
  {
    id: 'climb',
    name: 'Seil-Sprint',
    cat: 'ffa',
    shared: true,
    rules: 'Klettert um die Wette am Seil nach oben! Setz einen Daumen in der Mitte auf und zieh das Seil nach unten, dann den anderen Daumen, und so weiter: Hand über Hand. Lass erst los, wenn der andere Daumen schon greift. Wer keinen Daumen auf dem Bildschirm hat, rutscht ab!',
    controls: 'Zwei Daumen abwechselnd von der Mitte nach unten ziehen',
    duration: CLIMB.duration,
    higherBetter: true,
    worst: 0,
    unit: 'm',
    fmt: (v) => (v >= 1000 ? `oben nach ${((CLIMB.duration - (v - 1000) * 100) / 1000).toFixed(1).replace('.', ',')} s` : `${String(v).replace('.', ',')} m geklettert`),
    liveFmt: (v) => (v >= 1000 ? 'oben!' : `${Math.floor(v)} m`),
    botLive: (v, ms) => {
      if (v < 1000) return Math.round(v * Math.min(1, ms / CLIMB.duration) * 10) / 10;
      const fin = CLIMB.duration - (v - 1000) * 100;
      return ms >= fin ? v : Math.min(CLIMB.height - 0.1, Math.round(((CLIMB.height * ms) / fin) * 10) / 10);
    },
    botTrace: climbBot,
    bot: (d, r) => {
      const t = r.gauss(pick(d, 20000, 14500, 12000), pick(d, 3500, 2000, 1500));
      if (t >= CLIMB.duration) return Math.round(clamp(r.gauss(32, 4), 10, CLIMB.height - 1) * 10) / 10;
      return 1000 + Math.round((CLIMB.duration - Math.max(9000, t)) / 100);
    },
  },
  {
    id: 'ice',
    name: 'Eisscholle',
    cat: 'ffa',
    rules: 'Rutschpartie auf einer schrumpfenden Eisscholle! Dein Stoß-Impuls schleudert alle dicht neben dir rundum weg. Mit Anlauf ist er viel stärker: Nimm Schwung, rutsch auf jemanden zu und drück dann. Erwisch sie am Rand und halte dich selbst oben. Wer am längsten durchhält, gewinnt.',
    controls: 'Joystick zum Rutschen, Knopf = Stoß-Impuls rundum',
    duration: 45000,
    higherBetter: true,
    worst: 0,
    unit: 's',
    rt: iceSim,
    fmt: (v) => `${v.toFixed(1).replace('.', ',')} s auf dem Eis`,
    bot: () => 0,
  },
  {
    id: 'trail',
    name: 'Lichtspur',
    cat: 'ffa',
    rules: 'Alle sausen ständig vorwärts und ziehen eine leuchtende Wand hinter sich her. Gefahren wird automatisch, du lenkst nur: Halte den linken Knopf, um nach links zu drehen, den rechten für rechts – so fährst du beliebige Kurven. Fahr nirgends gegen: weder in fremde noch in deine eigene Spur noch an den Rand. Schneide den anderen den Weg ab! Wer am längsten fährt, gewinnt.',
    controls: 'Linker Knopf = links drehen, rechter Knopf = rechts drehen',
    duration: TRAIL.duration,
    higherBetter: true,
    worst: 0,
    unit: 's',
    rt: trailSim,
    fmt: (v) => `${v.toFixed(1).replace('.', ',')} s gefahren`,
    bot: () => 0,
  },
  {
    id: 'curling',
    name: 'Eisstock',
    cat: 'ffa',
    shared: true,
    rules: 'Ihr schießt nacheinander eure Steine auf die Zielscheibe, immer vom selben Punkt. Zieh zurück wie bei einer Schleuder und lass los. Steine der anderen darfst du wegkicken, aber sie sind schwer! Gezählt wird erst, wenn alle Steine liegen: innen 5 Punkte, nach außen 3, 2 und 1. Hinten und an den Seiten prallen die Steine ab. Nur wer nicht über die rote Linie kommt, verliert den Stein. In der nächsten Runde schießt zuerst, wer vorne liegt. Wer hinten liegt, hat den letzten Schuss. Bei Gleichstand zählt der Stein, der am nächsten an der Mitte liegt.',
    controls: 'Zurückziehen wie eine Schleuder, loslassen',
    duration: CURL.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Punkte',
    rt: curlingSim,
    fmt: curlFmt,
    bot: () => 0,
  },
  {
    id: 'chests',
    name: 'Schatztruhen',
    cat: 'ffa',
    shared: true,
    rules: `Eine Truhe pro Spieler, alle offen: Du siehst, wie viele Münzen drin liegen, mal überall gleich viele, mal verschieden. Jeder tippt heimlich eine an. Bist du allein an deiner Truhe, gehören die Münzen dir. Wollten mehrere dieselbe, knallt sie zu und alle dort gehen leer aus! Bis zum Aufdecken darfst du umentscheiden. Drohen, versprechen und lügen ist erlaubt. ${CHEST.rounds} Runden, wer am Ende die meisten Münzen hat, gewinnt.`,
    controls: 'Truhe antippen',
    duration: CHEST.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Münzen',
    rt: chestSim,
    bot: () => 0,
  },
  {
    id: 'pass',
    name: 'Rüber damit!',
    cat: 'ffa',
    shared: true,
    rules: 'In deine Kiste fallen ständig Teile. Jeder sammelt eine Form: Würfel, Pyramide, Kugel oder Zylinder. Deine Form ziehst du nach unten heraus, das gibt einen Punkt. Alles andere schiebst du nach links oder rechts in die Kiste des Nachbarn. Aber Vorsicht: Schiebst du jemandem seine eigene Form zu, schenkst du ihm einen Punkt! Halte deine Kiste leer: An verschüttete Teile kommst du nicht heran, und was über den Rand rollt, ist verloren. Wer am Ende die meisten Punkte hat, gewinnt.',
    controls: 'Eigene Form nach unten, Rest nach links/rechts wischen',
    duration: PASS.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Punkte',
    rt: passSim,
    fmt: (v) => `${v} ${v === 1 ? 'Punkt' : 'Punkte'}`,
    bot: () => 0,
  },
  {
    id: 'mole',
    name: 'Maulwurf-Jagd',
    cat: '1v3',
    rules: 'Die Maulwürfe tauchen aus neun Löchern auf und sammeln Konfetti, solange sie oben sind. Einer hat den Hammer und haut auf die Löcher. Der Schatten zeigt kurz vorher, wo der Hammer landet: schnell in ein anderes Loch umziehen! Im eigenen Loch abtauchen geht nicht. Getroffene sind kurz benommen und verlieren Konfetti. Schaffen die Maulwürfe zusammen das Ziel, gewinnen sie, sonst der Hammer.',
    controls: 'Loch antippen (Maulwurf: in dieses Loch umziehen)',
    duration: MOLE.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: moleSim,
    needsTwoTeams: true,
    fmt: (v) =>
      v >= 3000
        ? `Maulwurf · Team hat das Konfetti-Ziel geschafft · selbst ${v - 3000} gesammelt`
        : v >= 2000
          ? `Hammer · Ziel der Maulwürfe verhindert · ${v - 2000} Treffer`
          : v >= 1000
            ? `Hammer · Maulwürfe haben ihr Ziel geschafft · ${v - 1000} Treffer`
            : `Maulwurf · Konfetti-Ziel verpasst · selbst ${v} gesammelt`,
    bot: () => 0,
  },
  {
    id: 'pillow',
    name: 'Kissen-Kanone',
    cat: '1v3',
    rules: 'Einer sitzt an der Kissen-Kanone und schießt, die anderen stehen in einer Reihe. Kommt ein tiefes Kissen: drüberspringen! Kommt ein hohes Kissen: ducken! Wer getroffen wird, verliert ein Herz, mit zwei Herzen weniger ist man raus. Sind alle raus, gewinnt die Kanone. Steht am Ende noch jemand, gewinnen die anderen.',
    controls: 'Rechter Knopf = springen / hoch schießen · linker Knopf halten = ducken / tief schießen',
    duration: PILLOW.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: pillowSim,
    needsTwoTeams: true,
    fmt: (v) => (v >= 3 ? 'Kanone · alle getroffen!' : v >= 2 ? 'Am Ende noch dabei' : v >= 1 ? 'Raus, aber Team gewinnt' : 'verloren'),
    bot: () => 0,
  },
  {
    id: 'frost',
    name: 'Frostjagd',
    cat: '1v3',
    rules: 'Einer ist der Fänger und friert die anderen per Berührung ein. Wer eingefroren ist, wird von Freunden wieder aufgetaut (kurz danebenstehen). Sind alle gleichzeitig eingefroren, gewinnt der Fänger. Sonst gewinnen die anderen, wer am Ende frei ist, bekommt am meisten.',
    controls: 'Joystick zum Laufen, Knopf zum Sprinten',
    duration: 35000,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: frostSim,
    needsTwoTeams: true,
    fmt: (v) => (v >= 3 ? 'Alle eingefroren!' : v >= 2 ? 'Am Ende frei' : v >= 1 ? 'Eingefroren, Team gewinnt' : 'verloren'),
    bot: () => 0,
  },
  {
    id: 'decoy',
    name: 'Falsche Ente',
    cat: '1v3',
    rules: `Auf dem Teich schwimmen lauter Enten, und eine davon ist falsch: Die steuert ein Spieler. Nur er sieht, welche er ist. Er will ${DECOY.goal} Krümel futtern, ohne aufzufallen. Wer schnell schwimmt oder zu gerade auf die Krümel zuhält, macht sich verdächtig. Die anderen tippen eine Ente an und werfen den Kescher. Zu dritt hat jeder zwei davon. War es eine echte Ente, ist der Kescher weg. Ist die falsche Ente satt oder sind alle Kescher verbraucht, gewinnt sie. Wird sie gefangen oder ist die Zeit um, gewinnen die anderen. Der Krümel-Zähler der anderen geht etwas nach.`,
    controls: 'Ente: Finger ziehen · Die anderen: Ente antippen, dann Kescher werfen',
    duration: DECOY.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: decoySim,
    needsTwoTeams: true,
    fmt: (v) => (v >= 3001 ? 'Hat die falsche Ente gefangen!' : v >= 3000 ? 'Team hat gewonnen' : v >= 2000 ? `Falsche Ente · unerkannt · ${v - 2000} Krümel` : v >= 1000 ? `Falsche Ente · verloren · ${v - 1000} Krümel` : 'Nicht gefangen'),
    liveFmt: (v) => (v >= 100 ? `${v - 100} Netze` : `${v} Krümel`),
    bot: () => 0,
  },
  {
    id: 'statue',
    name: 'Ochs am Berg',
    cat: '1v3',
    rules: 'Einer ist der Ochs und steht mit dem Rücken zu den anderen am Pokal. Die schleichen sich an: Knopf halten und laufen, loslassen und stehen. Dreht sich der Ochs um, muss jeder still sein. Wer dann noch wackelt, muss zurück zum Start. Der Ochs kann sich umdrehen oder es nur antäuschen. Berührt einer den Pokal, gewinnen die Läufer. Hält der Ochs bis zum Ende durch, gewinnt er.',
    controls: 'Läufer: Knopf halten = laufen, loslassen = stehen · Ochs: umdrehen oder antäuschen',
    duration: STATUE.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: statueSim,
    needsTwoTeams: true,
    fmt: (v) =>
      v >= 3999
        ? 'Zuerst am Pokal!'
        : v >= 3000
          ? `Team am Pokal · selbst ${v - 3000} % geschafft`
          : v >= 2000
            ? `Ochs · Pokal bewacht · ${v - 2000}× erwischt`
            : v >= 1000
              ? `Ochs · Pokal verloren · ${v - 1000}× erwischt`
              : `Nicht angekommen · ${v} % geschafft`,
    liveFmt: (v) => (v >= 1000 ? `${v - 1000}×` : `${v} %`),
    bot: () => 0,
  },
  {
    id: 'pinball',
    name: 'Flipper-Trio',
    cat: '1v3',
    rules: `Die anderen spielen zusammen an einem Flippertisch, jeder hat einen eigenen Arm. Leuchten alle ${PIN.stars.length} Sterne, gewinnen sie. Der Einzelne kippt den Tisch nach links oder rechts und lenkt so die Kugel. Kippt er zu lange, sperrt der Tisch kurz. Sind ${PIN.balls} Kugeln verloren oder ist die Zeit um, gewinnt er.`,
    controls: 'Team: Knopf = eigener Arm · Der Einzelne: links oder rechts kippen',
    duration: PIN.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: pinballSim,
    needsTwoTeams: true,
    fmt: (v) => {
      const k = v % 1000;
      const st = `${k} ${k === 1 ? 'Stern' : 'Sterne'} getroffen`;
      const ku = `${k} ${k === 1 ? 'Kugel' : 'Kugeln'} verschluckt`;
      return v >= 3000 ? `Alle Sterne leuchten · selbst ${st}` : v >= 2000 ? `Kipper · gewonnen · ${ku}` : v >= 1000 ? `Kipper · verloren · ${ku}` : `Nicht alle Sterne · selbst ${st}`;
    },
    liveFmt: (v) => (v >= 100 ? `${v - 100}/${PIN.balls} weg` : `${v} ${v === 1 ? 'Stern' : 'Sterne'}`),
    bot: () => 0,
  },
  {
    id: 'lift',
    name: 'Kullerlift',
    cat: '2v2',
    rules: 'Jedes Team hebt eine Stange, auf der eine Kugel rollt. Einer zieht links, einer rechts. Knopf halten: Deine Seite steigt. Loslassen: Sie sinkt langsam. Die Kugel rollt immer zur tieferen Seite. Lenkt sie an den Löchern vorbei nach oben. Fällt sie hinein, geht es unten wieder los. Wer sie zuerst in den Stern rollt, gewinnt. Schafft es keiner, zählt die größte Höhe.',
    controls: 'Knopf halten = deine Seite steigt',
    duration: LIFT.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: liftSim,
    needsTwoTeams: true,
    fmt: (v) => (v >= 1000 ? `Im Ziel nach ${((LIFT.duration - (v - 1000) * 100) / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(v)} % hoch gekommen`),
    liveFmt: (v) => (v >= 1000 ? 'im Ziel!' : `${Math.round(v)} %`),
    bot: () => 0,
  },
  {
    id: 'lamp',
    name: 'Licht an!',
    cat: '2v2',
    rules: 'Stromausfall im Keller! In jedem Team hält einer die Lampe, der andere läuft. Sterne sieht man nur im Licht. Beide Teams suchen im selben Keller, auch das Licht der anderen hilft also. Wer am Ende die meisten Sterne hat, gewinnt.',
    controls: 'Lampe: Lichtkreis ziehen · Läufer: Finger ziehen und laufen',
    duration: LAMP.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Sterne',
    rt: lampSim,
    needsTwoTeams: true,
    liveFmt: (v) => `${v} ${v === 1 ? 'Stern' : 'Sterne'}`,
    bot: () => 0,
  },
  {
    id: 'seesaw',
    name: 'Wippenflug',
    cat: '2v2',
    rules: 'Jedes Team steht auf einer Wippe, und einer fliegt immer. Vor jeder Landung gehen auf dem Knopf nacheinander drei Lichter an, dann wird er grün: Genau da landet einer, und ihr tippt beide einmal kurz. Halten bringt nichts. Je besser ihr zusammen trefft, desto höher geht der nächste Flug und desto mehr Sterne sammelt ihr. Verpatzt ihr es beide, ist die halbe Höhe weg. Die meisten Sterne gewinnen.',
    controls: 'Einmal kurz tippen, wenn der Knopf grün wird',
    duration: SEE.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Sterne',
    rt: seesawSim,
    needsTwoTeams: true,
    liveFmt: (v) => `${v} ${v === 1 ? 'Stern' : 'Sterne'}`,
    bot: () => 0,
  },
  {
    id: 'flap',
    name: 'Flattermann',
    cat: 'ffa',
    shared: true,
    rules: `Alle fliegen gleichzeitig durch dieselben Tore. Einmal tippen ist ein Flügelschlag nach oben, sonst fällst du (bis zum ersten Tipp schwebst du). Stößt du an eine Zuckerstange oder auf den Boden, kostet das ein Herz, und du blinkst kurz: Dann kann dir nichts passieren. Es wird immer schneller und die Lücken werden enger. Du hast ${FLAP.hearts} Herzen. Wer am weitesten fliegt, gewinnt.`,
    controls: 'Kurz tippen = Flügelschlag',
    duration: FLAP.duration,
    higherBetter: true,
    worst: 0,
    unit: 'm',
    fmt: (v) => `${v.toFixed(1).replace('.', ',')} m geflogen`,
    liveFmt: (v) => `${Math.round(v)} m`,
    botTrace: flapBot,
    bot: (d, r) => Math.round(clamp(r.gauss(pick(d, 83, 98, 114), 18), 20, 270)),
  },
  {
    id: 'disc',
    name: 'Kreiselwurf',
    cat: 'ffa',
    rules: 'Fünf Bahnen, auf jeder ein Korb. Geworfen wird immer von derselben Stelle: Triffst du, geht es zur nächsten Bahn, sonst wirfst du noch einmal. Zieh die Scheibe mit dem Finger nach oben und lass los. Sie fliegt genau deine Linie, nur doppelt so weit; ein paar Punkte deuten an, wie es losgeht, und die Spur zeigt dir den letzten Wurf. Ziehst du im Bogen, fliegt sie einen weiten Bogen, außen um Bäume herum. Drehst du sie erst einmal ganz im Kreis und ziehst dann schnell und gerade nach oben, wird es ein straffer Schuss quer über die ganze Wiese, auch durch enge Lücken. Wer zuerst alle fünf Körbe hat, gewinnt.',
    controls: 'Linie ziehen und loslassen = werfen · vorher drehen, dann schnell hoch = straffer Schuss',
    duration: DISC.duration,
    race: DISC.race,
    higherBetter: true,
    worst: 0,
    unit: 'Körbe',
    fmt: (v) => (v >= 1000 ? `alle Körbe in ${((DISC.duration - (v - 1000) * 100) / 1000).toFixed(1).replace('.', ',')} s` : `${v} ${v === 1 ? 'Korb' : 'Körbe'}`),
    liveFmt: (v) => (v >= 1000 ? 'fertig!' : `${Math.floor(v)}/${DISC.lanes}`),
    botTrace: discBot,
    bot: (d, r) => {
      const t = r.gauss(pick(d, 52000, 40000, 28000), pick(d, 9000, 7000, 5000));
      return discScore(DISC.lanes, Math.max(16000, Math.min(DISC.duration, t)));
    },
  },
  {
    id: 'snake',
    name: 'Nimmersatt',
    cat: 'ffa',
    shared: true,
    rules: `Du lenkst eine Schlange, die immer weitergleitet. Friss Streusel, dann wirst du länger; der Stern zählt ${SNAKE.star}. Fährst du mit dem Kopf gegen eine andere Schlange, platzt du: Die Hälfte bleibt als Futter liegen, und du kommst kürzer wieder. Stoßen zwei Köpfe zusammen, platzt die kürzere. Schneide den anderen also den Weg ab! Der Rand und dein eigener Körper tun dir nichts. Mit „Flitzen“ bist du schneller, aber das kostet Länge. Wer nach 60 Sekunden am längsten ist, gewinnt.`,
    controls: 'Finger ziehen = lenken · Flitzen gedrückt halten = schneller',
    duration: SNAKE.duration,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: snakeSim,
    fmt: (v) => `Länge ${v}`,
    liveFmt: (v) => `Länge ${v}`,
    bot: () => 0,
  },
  {
    id: 'paint',
    name: 'Schleuderklecks',
    cat: 'ffa',
    shared: true,
    rules: 'Eine Scheibe voller Nägel dreht sich, und alle werfen Farbballons darauf. Halten: Der Ballon wächst, der Kreis zeigt, wohin er fliegt. Loslassen: Er fliegt los. Trifft er einen Nagel, platzt er und macht einen großen Klecks. Sonst macht es „Boing“, und er hüpft davon. Die Scheibe dreht sich weiter, während er fliegt: Ziel also vor den Nagel! Je voller der Ballon, desto größer der Klecks. Hältst du ihn zu lange, platzt er dir in der Hand. Ein getroffener Nagel versinkt, woanders kommt ein neuer. Zweimal dreht die Scheibe um. Nach 40 Sekunden gewinnt die größte Farbfläche.',
    controls: 'Halten = Ballon wächst · Finger schieben = zielen · loslassen = werfen',
    duration: PAINT.duration,
    higherBetter: true,
    worst: 0,
    unit: '%',
    rt: paintSim,
    fmt: (v) => `${String(v).replace('.', ',')} % bemalt`,
    liveFmt: (v) => `${Math.round(v)} %`,
    bot: () => 0,
  },
  {
    id: 'memory',
    name: 'Memory',
    cat: '2v2',
    shared: true,
    turnBased: true,
    rules: `${MEM.pairs} Paare liegen verdeckt. Wer dran ist, deckt zwei Karten auf. Ein Paar gehört dir, und du darfst gleich noch einmal. Passen sie nicht, ist der andere dran. Merk dir gut, was wo lag. Du hast ${MEM.think} Sekunden pro Karte. Wer am Ende mehr Paare hat, gewinnt.`,
    controls: 'Karte antippen',
    duration: MEM.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Paare',
    rt: memorySim,
    needsTwoTeams: true,
    liveFmt: (v) => `${v} ${v === 1 ? 'Paar' : 'Paare'}`,
    bot: () => 0,
  },
  {
    id: 'cups',
    name: 'Hütchenspieler',
    cat: '2v2',
    shared: true,
    turnBased: true,
    rules: `Unter einem von drei gleichen Hüten liegt ein Stern. Einer mischt: Er tippt schnell Hut um Hut an, und mit jedem Tipp tauschen zwei Hüte die Plätze. Der andere passt auf und zeigt am Ende auf einen Hut. Dann wechselt ihr. ${CUPS.rounds} Runden, und jede ist schneller als die davor. Wer mehr Sterne findet, gewinnt. Bei Gleichstand geht es noch höchstens ${CUPS.extra} Runden weiter.`,
    controls: 'Mischen: Hut um Hut antippen · Suchen: einen Hut antippen',
    duration: CUPS.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Sterne',
    rt: cupsSim,
    needsTwoTeams: true,
    fmt: (v) => `${v} ${v === 1 ? 'Stern' : 'Sterne'} gefunden`,
    liveFmt: (v) => `${v} ${v === 1 ? 'Stern' : 'Sterne'}`,
    bot: () => 0,
  },
  {
    id: 'dig',
    name: 'Buddel-Duell',
    cat: '2v2',
    shared: true,
    turnBased: true,
    rules: `Irgendwo im Sand liegt ein Schatz. Ihr grabt abwechselnd ein Feld auf. Die Zahl im Loch sagt, wie viele Schritte es von dort bis zum Schatz sind: nach oben, unten, links und rechts, nie schräg. Aber Vorsicht, dein Gegner liest deine Zahlen mit! Wer zuerst ${DIG.need} Schätze hat, gewinnt. Nach ${DIG.think} Sekunden gräbt der Zufall für dich.`,
    controls: 'Feld antippen',
    duration: DIG.duration,
    higherBetter: true,
    worst: 0,
    unit: 'Schätze',
    rt: digSim,
    needsTwoTeams: true,
    fmt: (v) => `${v} ${v === 1 ? 'Schatz' : 'Schätze'}`,
    liveFmt: (v) => `${v} von ${DIG.need}`,
    bot: () => 0,
  },
  {
    id: 'foam',
    name: 'Schaumstoff-Duell',
    cat: '2v2',
    shared: true,
    rules: 'Ihr steht auf einem Steg, jeder mit einer Schwimmnudel. Ein Stich schiebt den anderen einen Schritt zurück. Wehrst du ihn ab, taumelt der Angreifer: deine Chance zum Gegenstich! Abwehren ohne Stich geht daneben, dann stehst du offen da, und ein Treffer schiebt dich gleich zwei Schritte zurück. Kleiner Trick: Stechen und sofort abwehren täuscht den Stich nur an und lockt den anderen aus der Deckung. Wer den anderen zweimal ins Wasser schubst, gewinnt. Ist vorher die Zeit um, zählt, wer öfter geschubst hat, dann, wer weiter vorn steht.',
    controls: 'Kurz antippen: links abwehren, rechts stechen',
    duration: FOAM.duration + FOAM.golden,
    higherBetter: true,
    worst: 0,
    unit: '',
    rt: (teams, rng, diffs) => foamSim(teams, rng, diffs, FOAM.duration),
    needsTwoTeams: true,
    fmt: (v) => {
      const adv = (v % 20) - 10;
      const n = Math.abs(adv);
      return `${Math.floor(v / 20)}× ins Wasser geschubst${n ? ` · ${n} ${n === 1 ? 'Schritt' : 'Schritte'} ${adv > 0 ? 'vorn' : 'zurück'}` : ''}`;
    },
    liveFmt: (v) => `${v} von ${FOAM.need}`,
    bot: () => 0,
  },
  {
    id: 'volley',
    name: 'Strandball',
    cat: '2v2',
    shared: true,
    rules: `Kopfball über das Netz! Zieh den Finger nach links und rechts, deine Figur läuft mit. Geköpft wird von allein. Triffst du den Ball mit dem Rand vom Kopf, fliegt er schräg weg. Mit Anlauf wird er schnell und flach. Fällt er bei dir in den Sand, bekommt der andere einen Punkt. Wer zuerst ${VOL.win} Punkte hat oder am Ende führt, gewinnt.`,
    controls: 'Finger nach links und rechts ziehen',
    duration: VOL.duration + VOL.golden,
    higherBetter: true,
    worst: 0,
    unit: 'Punkte',
    rt: (teams, rng, diffs) => volleySim(teams, rng, diffs, VOL.duration),
    needsTwoTeams: true,
    liveFmt: (v) => `${v} P.`,
    bot: () => 0,
  },
];

/**
 * Vorerst aus dem Spiel genommen (kommt in keinem Rad und nicht in der Testauswahl vor).
 * Code und Simulation bleiben, damit die Idee später wieder einsetzbar ist.
 */
export const PARKED: MinigameDef[] = [
  {
    id: 'bike',
    name: 'Tandem-Tour',
    cat: 'ffa',
    shared: true,
    rules: 'Trial-Rennen über Hügel, Stufen und Schanzen! Es gibt nur Gas und Bremse. Gas hebt das Vorderrad (bergauf und beim Anfahren stark), Bremse drückt es wieder runter. In der Luft kippt Gas das Rad nach hinten und Bremse nach vorne: Lande möglichst gerade auf beiden Rädern. Wer sich überschlägt oder schief landet, stürzt und fährt ab dem letzten gelben Fähnchen weiter. Im 2 gegen 2 fahrt ihr Tandem: Einer gibt Gas, der andere bremst.',
    controls: 'Gas halten (rechts) · Bremse halten (links); im Tandem nur deine Rolle',
    duration: BIKE.duration,
    higherBetter: true,
    worst: 0,
    unit: 'm',
    rt: bikeSim,
    fmt: (v) => (v >= 1000 ? `im Ziel nach ${((BIKE.duration - (v - 1000) * 100) / 1000).toFixed(1).replace('.', ',')} s` : `${v} m geradelt`),
    bot: () => 0,
  },
];

export const MG_BY_ID: Record<string, MinigameDef> = Object.fromEntries([...MINIGAMES, ...PARKED].map((m) => [m.id, m]));

/** Die vier Kategorien: Jeder gegen jeden (3–4), Duell (1 gegen 1), 2 gegen 2, 1 gegen 3 (bzw. 1 gegen 2) */
export type Slot = 'ffa' | 'duel' | '2v2' | '1v3';
export const SLOT_LABEL: Record<Slot, string> = { ffa: 'Jeder gegen jeden', duel: 'Duell', '2v2': '2 gegen 2', '1v3': '1 gegen 3' };

/**
 * Welches Spiel in welcher Kategorie vorkommt. Ein Spiel steht nur dort, wo es Sinn ergibt:
 * - Jeder gegen jeden / Duell: alle machen dasselbe, wer am besten ist, gewinnt.
 * - 2 gegen 2: man spielt wirklich zusammen (gemeinsam ziehen, Arbeit teilen, gemeinsamer Tisch).
 * - 1 gegen 3: ungleiche Rollen (einer gegen alle).
 */
export const SLOTS: Record<string, Slot[]> = {
  reaction: ['ffa', 'duel'],
  catcher: ['ffa', 'duel'],
  simon: ['ffa', 'duel'],
  tower: ['ffa', 'duel'],
  stopwatch: ['ffa', 'duel'],
  scratch: ['ffa', 'duel'],
  cookie: ['ffa', 'duel'],
  cross: ['ffa', 'duel'],
  golf: ['ffa', 'duel'],
  climb: ['ffa', 'duel'],
  ice: ['ffa', 'duel', '2v2'],
  trail: ['ffa', 'duel'],
  flap: ['ffa', 'duel'],
  snake: ['ffa', 'duel'],
  disc: ['ffa', 'duel'],
  paint: ['ffa', 'duel'],
  curling: ['ffa', 'duel'],
  // zu zweit gibt es nichts zu bluffen: lebt davon, dass sich mehrere in die Quere kommen
  chests: ['ffa'],
  // braucht zwei verschiedene Nachbarn
  pass: ['ffa'],
  // leben davon, dass genau ein Mensch gegenübersitzt
  rps: ['duel'],
  memory: ['duel'],
  cups: ['duel'],
  dig: ['duel'],
  foam: ['duel'],
  volley: ['duel'],
  hockey: ['duel', '2v2'],
  row: ['duel', '2v2'],
  tug: ['duel', '2v2'],
  frost: ['1v3'],
  mole: ['1v3'],
  pillow: ['1v3'],
  decoy: ['1v3'],
  statue: ['1v3'],
  pinball: ['1v3'],
  lift: ['2v2'],
  lamp: ['2v2'],
  seesaw: ['2v2'],
};
export const slotsOf = (m: MinigameDef): Slot[] => SLOTS[m.id] ?? [m.cat];

/** So viele müssen mitspielen: „Jeder gegen jeden“ allein (Schatztruhen, Rüber damit!) und „Einer gegen alle“ (Maulwurf-Jagd …) brauchen drei, 2 gegen 2 vier. Gilt auch im Testmodus. */
export const NEED: Record<Slot, number> = { duel: 2, '1v3': 3, ffa: 3, '2v2': 4 };
export const fitsPlayers = (m: MinigameDef, players: number) => !SLOTS[m.id] || SLOTS[m.id].some((s) => players >= NEED[s]);

/** Kategorie einer Aufstellung */
export function slotOfTeams(teams: string[][]): Slot {
  if (teams.length === 2 && teams[0].length === 1 && teams[1].length === 1) return 'duel';
  if (teams.every((t) => t.length === 1)) return 'ffa';
  if (teams.length === 2 && teams[0].length === teams[1].length) return '2v2';
  return '1v3';
}

export function catOfTeams(teams: string[][], playerCount: number): MgCat {
  if (teams.length === playerCount) return 'ffa';
  if (teams.length === 2 && teams[0].length === teams[1].length) return '2v2';
  return '1v3';
}

/** Alle Minispiele, die zu dieser Aufstellung passen (für das Glücksrad). */
export function minigamePool(cat: MgCat | 'any', teams: string[][]): MinigameDef[] {
  // Die Aufstellung bestimmt die Kategorie (cat bleibt nur als Hinweis für alte Aufrufe)
  void cat;
  const slot = slotOfTeams(teams);
  const ok = (m: MinigameDef) => !m.needsTwoTeams || teams.length === 2;
  const pool = MINIGAMES.filter((m) => ok(m) && slotsOf(m).includes(slot));
  return pool.length ? pool : MINIGAMES.filter((m) => ok(m) && slotsOf(m).includes('ffa'));
}

/** Wählt ein passendes Minispiel; vermeidet kürzlich gespielte. */
export function chooseMinigame(cat: MgCat | 'any', teams: string[][], recent: string[], rng: Rng): MinigameDef {
  const pool = minigamePool(cat, teams);
  const fresh = pool.filter((m) => !recent.includes(m.id));
  return rng.pick(fresh.length ? fresh : pool);
}

/** Ergebnis lesbar machen */
const SINGULAR: Record<string, string> = { Punkte: 'Punkt', Züge: 'Zug', Sterne: 'Stern', Blöcke: 'Block', Reihen: 'Reihe', Paare: 'Paar' };

export function fmtScore(def: MinigameDef, v: number | undefined) {
  if (v === undefined) return '–';
  if (def.fmt) return def.fmt(v);
  return `${v} ${v === 1 ? (SINGULAR[def.unit] ?? def.unit) : def.unit}`;
}

export interface MgOutcome {
  winners: string[];
  rewards: Record<string, number>;
  /** Platz pro Team (0 = erster) */
  teamRank: number[];
  teamScore: number[];
}

/** Konfetti bei 1 gegen 3 */
export const SOLO_PRIZE = { solo: 15, best: 10, rest: 4 };

/**
 * Auswertung: Team-Wert = Durchschnitt der Mitglieder (so ist 1 gegen 3 fair).
 * Jeder gegen jeden: 10 / 5 / 2 / 0 Konfetti. 2 gegen 2: Sieger je 10 Konfetti.
 * 1 gegen 3: Gewinnt der Einzelne, bekommt er 15. Gewinnt das Dreierteam, bekommen
 * die Besten darin 10 und die anderen aus dem Team 4. Wer verliert, bekommt nichts.
 */
export function evaluate(def: MinigameDef, teams: string[][], scores: Record<string, number>): MgOutcome {
  const val = (pid: string) => (pid in scores ? scores[pid] : def.worst);
  const teamScore = teams.map((t) => t.reduce((s, p) => s + val(p), 0) / t.length);
  const better = (a: number, b: number) => (def.higherBetter ? a > b : a < b);
  const teamRank = teamScore.map((s) => teamScore.filter((o) => better(o, s)).length);
  const rewards: Record<string, number> = {};
  const winners: string[] = [];
  const ffa = teams.every((t) => t.length === 1);
  const prize = ffa ? (teams.length === 2 ? [10, 0] : teams.length === 3 ? [10, 5, 0] : [10, 5, 2, 0]) : [10, 0];
  teams.forEach((t, i) => {
    const r = teamRank[i];
    for (const p of t) {
      rewards[p] = prize[Math.min(r, prize.length - 1)] ?? 0;
      if (r === 0) winners.push(p);
    }
  });
  // Wenn alle gleich gut waren, gewinnt niemand
  if (winners.length === teams.flat().length && teams.length > 1) {
    for (const p of winners) rewards[p] = 3;
    winners.length = 0;
  }
  // 1 gegen 3: Im Siegerteam bekommen nur die Besten den vollen Preis
  const uneven = teams.length === 2 && teams[0].length !== teams[1].length;
  if (uneven && winners.length) {
    const wt = teams[teamRank.indexOf(0)];
    if (wt.length === 1) rewards[wt[0]] = SOLO_PRIZE.solo;
    else {
      const best = wt.reduce((b, p) => (better(val(p), b) ? val(p) : b), val(wt[0]));
      winners.length = 0;
      for (const p of wt) {
        const top = val(p) === best;
        rewards[p] = top ? SOLO_PRIZE.best : SOLO_PRIZE.rest;
        if (top) winners.push(p);
      }
    }
  }
  return { winners, rewards, teamRank, teamScore };
}
