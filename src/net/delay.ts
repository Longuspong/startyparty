/**
 * Wie weit hinter dem Host die Darstellung laufen soll. Bei guter Verbindung so knapp wie bisher (MIN),
 * bei schwankender etwas mehr, damit das Bild gleichmäßig läuft statt zu stottern.
 */
const MIN = 110;
const MAX = 280;
const WINDOW = 60;

export class RtDelay {
  value = MIN;
  private list: { off: number; gap: number }[] = [];
  private lastT: number | null = null;

  /** at = Ankunft (lokale Uhr), t = Spielzeit des Hosts */
  push(at: number, t: number) {
    // Neues Spiel oder lange Pause: Abstand sagt nichts aus
    const gap = this.lastT === null || t < this.lastT || t - this.lastT > 1000 ? 33 : t - this.lastT;
    if (this.lastT !== null && (t < this.lastT || t - this.lastT > 1000)) this.list = [];
    this.lastT = t;
    this.list.push({ off: at - t, gap });
    if (this.list.length > WINDOW) this.list.shift();
    if (this.list.length < 10) return;
    const best = Math.min(...this.list.map((l) => l.off));
    // Nötig ist: Verspätung plus Abstand zum vorigen Bild; einzelne Ausreißer zählen nicht
    const need = this.list.map((l) => l.off - best + l.gap).sort((a, b) => a - b);
    const want = Math.max(MIN, Math.min(MAX, need[Math.floor(need.length * 0.95)] + 15));
    // Langsam nachführen, sonst springt das Bild selbst
    this.value += Math.max(-1, Math.min(5, want - this.value));
  }
}
