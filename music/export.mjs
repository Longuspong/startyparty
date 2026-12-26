// Macht aus einem BeepBox-Song die MP3 fürs Spiel, siehe „Im Spiel“ in README.md.
//   npm i --no-save beepbox@4.2.0        (einmalig, dazu ffmpeg)
//   node music/export.mjs music/<song>.json godot/ton/<name>.mp3
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Song, Synth } from 'beepbox';

const [, , from, to] = process.argv;
const RATE = 44100;
const song = new Song(readFileSync(from, 'utf8'));
const synth = new Synth(song);
synth.samplesPerSecond = RATE;
synth.loopRepeatCount = 1;

// Zwei Takte über das Ende hinaus spielen: Erst dort klingt der Anfang der Schleife mit dem Nachhall vom Schluss
const bar = synth.getSamplesPerBar();
const end = Math.round((song.loopStart + song.loopLength + 2) * bar);
const period = Math.round(song.loopLength * bar);
const len = end + Math.round(RATE * 0.33);
const ch = [new Float32Array(len), new Float32Array(len)];
synth.synthesize(ch[0], ch[1], len, true);

// Ab dort genau dasselbe wie eine Schleife vorher, sanft übergeblendet: Der Sprung zurück darf irgendwo in diesem Stück liegen
// und bleibt unhörbar. Nach HOP Sekunden (wie in godot/sfx.gd) springt Godot und mischt dabei noch ein paar Millisekunden von dem
// dazu, was danach käme: Dort ist Stille
const HOP = 0.23;
const fade = Math.round(RATE * 0.03);
let peak = 0;
for (const c of ch) {
  for (let i = end - fade; i < len; i++) {
    const k = Math.min(1, (i - end + fade) / fade);
    c[i] = c[i] * (1 - k) + c[i - period] * k;
  }
  for (const v of c) peak = Math.max(peak, Math.abs(v));
  c.fill(0, end + Math.round(RATE * HOP) + 3);
}
const pcm = new Float32Array(len * 2);
for (let i = 0; i < len; i++) for (const k of [0, 1]) pcm[2 * i + k] = (ch[k][i] / peak) * 0.9;

execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', `${RATE}`, '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-q:a', '5', '-map_metadata', '-1', to], { input: new Uint8Array(pcm.buffer) });
console.log(`${to}: ${(len / RATE).toFixed(1)} s, Vorlauf ${song.loopStart} Takte, Schleife ${song.loopLength} Takte`);
