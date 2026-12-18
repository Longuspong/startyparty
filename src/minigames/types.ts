import type { Player } from '../core/types';
import type { RtInput, RtSnap } from './rt/types';

export interface MgCtx {
  root: HTMLElement;
  seed: number;
  me: string;
  teams: string[][];
  players: Record<string, Player>;
  /** Endergebnis melden (nur einmal) */
  finish(score: number): void;
  /** Zwischenstand für Live-Spiele */
  sendLive(v: number): void;
  /** Letzte Live-Stände aller Spieler vom Host */
  live(): Record<string, number>;
  /** Echtzeit-Spiele: Schnappschüsse vom Host und eigene Steuerung */
  rt: {
    snaps(): { at: number; s: RtSnap }[];
    input(i: RtInput): void;
    /** Wie weit die Darstellung hinter dem neuesten Schnappschuss liegt (ms) */
    delay: number;
  };
}

export interface MgRun {
  /** Aufräumen (Timer, Listener) */
  stop(): void;
  /** Aktueller Punktestand, falls die Zeit abläuft */
  score(): number;
}

export type MgStart = (ctx: MgCtx) => MgRun;
