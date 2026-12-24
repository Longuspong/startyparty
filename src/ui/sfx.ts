/** Winzige Soundeffekte per WebAudio, ganz ohne Audiodateien. */
let ctx: AudioContext | null = null;
/** Vor dem ersten Antippen gibt der Browser keinen Ton aus */
let unlocked = false;
let muted = false;
try {
  muted = localStorage.getItem('sp_muted') === '1';
} catch {
  /* egal */
}

/** Gemeinsamer Tonausgang für Effekte und Musik */
export function audio() {
  try {
    ctx ??= new AudioContext();
  } catch {
    /* kein Ton auf diesem Gerät */
  }
  return ctx;
}

/** Ist der Ton freigegeben? Vor dem ersten Antippen und nach einem Anruf nicht */
export const audioRunning = () => ctx?.state === 'running';

export function unlockAudio() {
  unlocked = true;
  const c = audio();
  // nicht nur „suspended“: Auf dem iPhone heißt es nach einem Anruf „interrupted“
  if (c && c.state !== 'running') void c.resume().catch(() => {});
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('sp_muted', muted ? '1' : '0');
  } catch {
    /* egal */
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.06, at = 0, slide = 0) {
  if (muted || !ctx || !unlocked) return;
  const t0 = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  tap: () => tone(660, 0.05, 'triangle', 0.05),
  step: () => tone(420, 0.06, 'triangle', 0.04),
  dice: () => [0, 0.06, 0.12, 0.18].forEach((d, i) => tone(300 + i * 90, 0.05, 'square', 0.03, d)),
  plus: () => [0, 0.08].forEach((d, i) => tone(880 + i * 330, 0.12, 'triangle', 0.06, d)),
  minus: () => tone(300, 0.3, 'sawtooth', 0.04, 0, -180),
  item: () => [0, 0.07, 0.14].forEach((d, i) => tone(600 + i * 200, 0.1, 'triangle', 0.05, d)),
  trophy: () => [0, 0.12, 0.24, 0.36].forEach((d, i) => tone([523, 659, 784, 1046][i], 0.22, 'triangle', 0.07, d)),
  turn: () => [0, 0.1].forEach((d, i) => tone(523 + i * 260, 0.12, 'square', 0.04, d)),
  go: () => tone(990, 0.25, 'square', 0.05),
  count: () => tone(520, 0.12, 'square', 0.04),
  /** Schummelhummel: tiefes Summen */
  buzz: () => [0, 0.16, 0.32].forEach((d, i) => tone(150 + i * 25, 0.18, 'sawtooth', 0.035, d, 40)),
  /** Pupskissen: flatternder, absinkender Ton */
  whoopee: () => {
    for (let i = 0; i < 9; i++) tone(150 - i * 9 + (i % 2) * 22, 0.09, 'sawtooth', 0.07 - i * 0.004, i * 0.062, -30);
    tone(95, 0.28, 'sawtooth', 0.045, 0.56, -45);
  },
  /** Kaugummi: ziehen und Plopp */
  gum: () => {
    tone(210, 0.32, 'triangle', 0.08, 0, 260);
    tone(880, 0.07, 'sine', 0.09, 0.34, -500);
  },
  /** Mister Konfetti brabbelt: ein kurzer Laut je Silbe, Vokale klingen heller */
  babble: (ch: string) => {
    const v = 'aeiouäöüy'.indexOf(ch.toLowerCase());
    const f = v >= 0 ? 340 + v * 34 : 250 + (ch.charCodeAt(0) % 9) * 16;
    tone(f, 0.075, 'triangle', 0.05, 0, v % 2 ? 90 : -60);
    tone(f * 2.02, 0.05, 'sine', 0.018, 0.01);
  },
  /** Würfel in der Hand: klappert, je wilder, desto heller */
  rattle: (p: number) => tone(260 + p * 260 + Math.random() * 90, 0.035, 'square', 0.022 + p * 0.014),
  /** Würfel springt auf den Kopf (n = wievielter Hüpfer) */
  bonk: (n: number) => {
    tone(330 - n * 40, 0.12, 'triangle', 0.1 / n, 0, 160);
    tone(120, 0.07, 'square', 0.03 / n);
  },
  /** Der Würfel liegt: je mehr Augen, desto höher */
  settle: (v: number) => [0, 0.07].forEach((d, i) => tone(440 + v * 70 + i * 220, 0.16, 'triangle', 0.07, d)),
  good: () => tone(1046, 0.08, 'triangle', 0.05),
  /** Dumpfer Schlag: etwas Schweres prallt auf */
  thud: () => [170, 95].forEach((f) => tone(f, 0.16, 'triangle', 0.09, 0, -50)),
  bad: () => tone(180, 0.18, 'sawtooth', 0.05),
  win: () => [0, 0.1, 0.2, 0.3, 0.45].forEach((d, i) => tone([523, 659, 784, 1046, 1318][i], 0.25, 'triangle', 0.06, d)),
};
