/**
 * Musik im Menü und in der Lobby. Die Dateien sind aus den BeepBox-Songs in music/ gerechnet (siehe music/README.md).
 * Geladen wird ein Stück erst, wenn es gebraucht wird; im Spiel ist Ruhe und der Speicher wieder frei.
 */
import lobbyUrl from '../audio/lobby.mp3';
import startUrl from '../audio/start.mp3';
import { store } from './dom';
import { audio, audioRunning, isMuted, setMuted } from './sfx';

export type Track = 'start' | 'lobby';

/** Ein Takt in Sekunden: beide Stücke laufen mit 132 Schlägen pro Minute */
export const BAR = 240 / 132;
/** intro und bars in Takten wie im Song: Gespielt wird von vorn, wiederholt wird ab intro */
export const SONGS: Record<Track, { url: string; intro: number; bars: number; vol: number }> = {
  start: { url: startUrl, intro: 10, bars: 86, vol: 0.6 },
  lobby: { url: lobbyUrl, intro: 0, bars: 32, vol: 0.4 },
};
/** Die Dateien laufen etwas über das Ende hinaus. Dort klingt alles wie eine Schleife vorher, der Sprung zurück ist nicht zu hören. */
export const OVER = 2 * BAR + 0.25;

let want: Track | null = null;
let now: { track: Track; src: AudioBufferSourceNode; gain: GainNode } | null = null;
let file: { track: Track; data: Promise<AudioBuffer | null>; cancel: AbortController } | null = null;
let on = store.get('music', true);
let queued = false;
let wired = false;
let changed = () => {};

/**
 * Welches Stück zu welchem Bildschirm gehört. In der Lobby spielt nur das Gerät, das die Party eröffnet hat:
 * Sonst dudeln in einem Raum mehrere Handys durcheinander. Aus demselben Grund ist beim Beitreten Ruhe.
 */
export function trackFor(screen: string, hosting: boolean): Track | null {
  if (screen === 'lobby') return hosting ? 'lobby' : null;
  if (screen === 'wait') return hosting ? 'start' : null;
  return screen === 'join' || screen === 'game' ? null : 'start';
}

export function playMusic(track: Track | null) {
  if (track === want) return;
  want = track;
  later();
}

/** 2 = alles, 1 = ohne Musik, 0 = aus */
export const soundLevel = () => (isMuted() ? 0 : on ? 2 : 1);

export function setSoundLevel(level: number) {
  setMuted(level === 0);
  if (level) store.set('music', (on = level === 2));
  later();
}

/** wait: Musik ist an, aber der Browser gibt erst nach dem ersten Antippen Ton aus */
export const musicState = () => (soundLevel() < 2 ? 'off' : audioRunning() ? 'on' : 'wait');
export const onMusic = (f: () => void) => void (changed = f);

/** Allein geht es beim Start in einem Rutsch durch die Lobby: erst reagieren, wenn der Bildschirm feststeht */
function later() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    void update();
  });
}

const target = () => (soundLevel() === 2 ? want : null);

async function update() {
  changed();
  const track = target();
  if (!track) {
    stop();
    drop();
    return;
  }
  if (now?.track === track) return;
  const ctx = audio();
  if (!ctx) return;
  if (!wired) {
    wired = true;
    ctx.addEventListener('statechange', later);
    // App im Hintergrund: anhalten und beim Zurückkommen an derselben Stelle weiterspielen
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void ctx.resume().catch(() => {});
      else if (now) void ctx.suspend().catch(() => {});
      later();
    });
  }
  const data = await load(ctx, track);
  // Beim Laden kann sich alles geändert haben. Vor dem ersten Antippen bleibt es still, danach meldet sich statechange.
  if (track !== target() || now?.track === track || ctx.state !== 'running' || document.hidden) return;
  const pause = stop();
  if (!data) return;
  const { intro, bars, vol } = SONGS[track];
  // auf ganze Abtastwerte runden, sonst rechnet der Browser jeden Ton um
  const at = (bar: number) => Math.round((bar * BAR + OVER) * data.sampleRate) / data.sampleRate;
  const src = new AudioBufferSourceNode(ctx, { buffer: data, loop: true, loopStart: at(intro), loopEnd: at(bars) });
  const gain = new GainNode(ctx, { gain: vol });
  src.connect(gain).connect(ctx.destination);
  src.start(ctx.currentTime + pause);
  now = { track, src, gain };
}

/** Ausblenden; gibt zurück, wie lange das nächste Stück wartet */
function stop() {
  if (!now) return 0;
  const t = now.gain.context.currentTime;
  now.gain.gain.setTargetAtTime(0, t, 0.15);
  now.src.stop(t + 1);
  now = null;
  return 0.35;
}

function load(ctx: AudioContext, track: Track) {
  if (file?.track === track) return file.data;
  drop();
  const cancel = new AbortController();
  const data = fetchSong(ctx, SONGS[track].url, cancel.signal).catch(() => {
    // kein Netz: ohne Musik geht es auch. Beim nächsten Wechsel oder Tipp auf die Note wird es noch einmal versucht
    if (file?.cancel === cancel) file = null;
    return null;
  });
  file = { track, data, cancel };
  return data;
}

async function fetchSong(ctx: AudioContext, url: string, signal: AbortSignal) {
  // Erst die Seite, dann die Musik: Bei langsamem Netz sollen Bilder und Schrift nicht warten
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  const r = await fetch(url, { signal, priority: 'low' });
  if (!r.ok) throw new Error(String(r.status));
  return ctx.decodeAudioData(await r.arrayBuffer());
}

/** Speicher freigeben. Lädt die Datei noch, bricht das den Rest ab. */
function drop() {
  file?.cancel.abort();
  file = null;
}
