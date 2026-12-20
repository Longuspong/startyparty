/**
 * Misst die Bildrate während eines Minispiels auf diesem Gerät.
 * Ergebnis: Anzahl Bilder, Dauer, längstes Bild und Ruckler (Bilder über 100 ms).
 */

export function deviceInfo() {
  const ua = navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 160);
  return `${ua} | ${screen.width}x${screen.height}@${Math.round(devicePixelRatio * 100) / 100}`;
}

export interface PerfSummary {
  game: string;
  frames: number;
  ms: number;
  worst: number;
  hitches: number;
}

export class PerfTracker {
  private game = '';
  private raf = 0;
  private last = 0;
  private frames = 0;
  private ms = 0;
  private worst = 0;
  private hitches = 0;

  begin(game: string) {
    if (this.game) this.end();
    this.game = game;
    this.frames = this.ms = this.worst = this.hitches = 0;
    this.last = 0;
    const tick = (t: number) => {
      if (this.last) {
        const d = t - this.last;
        // Riesige Lücken heißen: Tab war im Hintergrund, nicht mitzählen
        if (d < 1000) {
          this.frames++;
          this.ms += d;
          if (d > this.worst) this.worst = d;
          if (d > 100) this.hitches++;
        }
      }
      this.last = t;
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  get running() {
    return this.game;
  }

  end(): PerfSummary | null {
    if (!this.game) return null;
    cancelAnimationFrame(this.raf);
    const r = { game: this.game, frames: this.frames, ms: Math.round(this.ms), worst: Math.round(this.worst), hitches: this.hitches };
    this.game = '';
    return r.frames ? r : null;
  }
}
