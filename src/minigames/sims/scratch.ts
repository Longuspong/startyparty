import type { Difficulty } from '../../core/types';
import { bySkill, simRng, type BotTrace } from '../botTrace';

export const SCR = { duration: 30000, cards: 3, tw: 256, th: 160, gx: 32, gy: 20, brush: 19, need: 0.86, swap: 650 };

/** Fortschritt wie im Spiel: 100 je fertigem Los, alle fertig = 300 + Restzeit/100 */
export const scratchDone = (finMs: number) => Math.round((300 + Math.max(0, SCR.duration - finMs) / 100) * 10) / 10;

/**
 * Ein Bot rubbelt wirklich: Er wischt in Zickzack-Bahnen über das Los (mit Wackeln und Lücken),
 * auf demselben Raster wie das Spiel. Ist das Los frei, kommt nach kurzer Pause das nächste.
 */
export function scratchBot(diff: Difficulty, seed: number, id: string): BotTrace {
  const rng = simRng(seed, `scratch:${id}`);
  const speed = bySkill(diff, 0.2, 0.34, 0.62); // px pro ms
  const gap = bySkill(diff, 1.55, 1.25, 1.1); // Bahnabstand in Pinselradien
  const wob = bySkill(diff, 9, 6, 3.5);
  const { gx, gy, tw, th, brush } = SCR;
  const cw = tw / gx;
  const ch = th / gy;
  const cells = new Uint8Array(gx * gy);
  let cleared = 0;
  const stamp = (x: number, y: number) => {
    for (let j = Math.max(0, Math.floor((y - brush) / ch)); j <= Math.min(gy - 1, Math.floor((y + brush) / ch)); j++)
      for (let i = Math.max(0, Math.floor((x - brush) / cw)); i <= Math.min(gx - 1, Math.floor((x + brush) / cw)); i++) {
        const dx = (i + 0.5) * cw - x;
        const dy = (j + 0.5) * ch - y;
        if (dx * dx + dy * dy > brush * brush) continue;
        const k = j * gx + i;
        if (!cells[k]) {
          cells[k] = 1;
          cleared++;
        }
      }
  };
  const steps: [number, number][] = [];
  let t = 0;
  let card = 0;
  let lastStep = -1000;
  const prog = () => Math.min(299.9, card * 100 + Math.min(99, (cleared / (gx * gy) / SCR.need) * 100));
  // eine Bahn nach der anderen; neue Durchgänge versetzt
  for (let pass = 0; t < SCR.duration; pass++) {
    const step = brush * gap;
    const off = brush * 0.6 + rng.next() * step * (pass ? 1 : 0.3);
    for (let y = off, dir = pass % 2 ? -1 : 1; y < th + brush * 0.3 && t < SCR.duration; y += step, dir = -dir) {
      const yy = y + rng.gauss(0, wob);
      for (let s = 0; s <= tw + 20; s += 6) {
        const x = dir > 0 ? -10 + s : tw + 10 - s;
        stamp(x, yy + rng.gauss(0, wob * 0.3));
        t += 6 / speed;
        if (t - lastStep >= 200) {
          lastStep = t;
          steps.push([Math.round(t), Math.round(prog() * 10) / 10]);
        }
        if (cleared / (gx * gy) >= SCR.need) {
          if (card + 1 >= SCR.cards) {
            const fin = Math.round(t);
            if (fin > SCR.duration) break;
            return { score: scratchDone(fin), fin, steps };
          }
          card++;
          cells.fill(0);
          cleared = 0;
          t += SCR.swap;
          steps.push([Math.round(t), card * 100]);
          pass = -1;
          y = th * 9; // neue Karte: von vorn
          break;
        }
        if (t >= SCR.duration) break;
      }
      // kleine Pause zum Ansetzen
      t += 120 + rng.next() * 160;
    }
  }
  const score = Math.round(Math.min(299.9, card * 100 + Math.min(99, (cleared / (gx * gy) / SCR.need) * 100)) * 10) / 10;
  return { score, fin: SCR.duration, steps };
}
