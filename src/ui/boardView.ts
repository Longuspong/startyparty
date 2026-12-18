import { boardStaticSvg, trophySvg } from '../art/boardArt';
import { charInner } from '../art/chars';
import { BOARD } from '../core/board';
import { CHAR_BY_ID } from '../core/chars';
import type { GameState } from '../core/types';
import { SVGNS, esc } from './dom';

const OFFS: [number, number][][] = [
  [[0, 0]],
  [[-16, 0], [16, 0]],
  [[-18, 6], [18, 6], [0, -12]],
  [[-18, 8], [18, 8], [-18, -14], [18, -14]],
];

const xs = BOARD.spaces.map((s) => s.x);
const ys = BOARD.spaces.map((s) => s.y);
const VB = (() => {
  const x0 = Math.min(...xs) - 70;
  const y0 = Math.min(...ys) - 110;
  return `${x0} ${y0} ${Math.max(...xs) + 70 - x0} ${Math.max(...ys) + 60 - y0}`;
})();

export class BoardView {
  svg: SVGSVGElement;
  private tokens = new Map<string, SVGGElement>();
  private trophy: SVGGElement;
  private choices: SVGGElement;
  private fxLayer: SVGGElement;
  private tokenLayer: SVGGElement;
  onChoose: ((to: number) => void) | null = null;

  constructor(parent: HTMLElement) {
    parent.insertAdjacentHTML(
      'beforeend',
      `<svg class="board" viewBox="${VB}" preserveAspectRatio="xMidYMid meet">
        <rect x="-500" y="-500" width="2000" height="2000" fill="#3d9fcf"/>
        ${boardStaticSvg()}
        <g class="trophy"><g class="spin">${trophySvg(1.25)}</g></g>
        <g class="choices"></g>
        <g class="tokens"></g>
        <g class="fx"></g>
      </svg>`,
    );
    this.svg = parent.lastElementChild as SVGSVGElement;
    this.trophy = this.svg.querySelector('.trophy')!;
    this.choices = this.svg.querySelector('.choices')!;
    this.tokenLayer = this.svg.querySelector('.tokens')!;
    this.fxLayer = this.svg.querySelector('.fx')!;
    this.choices.addEventListener('click', (e) => {
      const g = (e.target as Element).closest('[data-to]') as SVGGElement | null;
      if (g && this.onChoose) this.onChoose(Number(g.dataset.to));
    });
  }

  update(s: GameState, me: string | null) {
    const ph = s.phase;
    const active = 'pid' in ph ? ph.pid : null;
    // Pokal
    const t = BOARD.spaces[s.trophyAt];
    this.trophy.setAttribute('transform', `translate(${t.x},${t.y - 18})`);
    this.trophy.style.display = ph.k === 'lobby' ? 'none' : '';
    // Figuren: wer auf demselben Feld steht, rückt zusammen
    const bySpace = new Map<number, string[]>();
    for (const id of s.order) {
      const p = s.players[id];
      if (!bySpace.has(p.pos)) bySpace.set(p.pos, []);
      bySpace.get(p.pos)!.push(id);
    }
    for (const [pos, ids] of bySpace) {
      const sp = BOARD.spaces[pos];
      // aktiver Spieler oben
      ids.sort((a, b) => (a === active ? 1 : b === active ? -1 : 0));
      ids.forEach((id, i) => {
        const [ox, oy] = ids.length > 1 ? OFFS[Math.min(3, ids.length - 1)][i] : [0, 0];
        const g = this.token(id, s);
        g.style.transform = `translate(${sp.x + ox}px, ${sp.y + oy - 8}px)`;
        g.classList.toggle('active', id === active);
      });
    }
    // aktive Figur ganz nach oben zeichnen
    if (active && this.tokens.has(active)) this.tokenLayer.appendChild(this.tokens.get(active)!);
    for (const [id, g] of this.tokens)
      if (!s.players[id]) {
        g.remove();
        this.tokens.delete(id);
      }
    // Abzweigung
    if (ph.k === 'branch') {
      const mine = ph.pid === me;
      this.choices.innerHTML = ph.options
        .map((o) => {
          const sp = BOARD.spaces[o];
          return `<g data-to="${o}" class="${mine ? 'choice' : ''}" transform="translate(${sp.x},${sp.y})">
            <circle r="46" fill="#fff" opacity=".001"/>
            <polygon points="-34,-26 34,-26 40,0 34,26 -34,26 -40,0" fill="#fff" stroke="#1d1b26" stroke-width="5" transform="translate(0,-62)"/>
            <text y="-54" text-anchor="middle" font-size="22" font-family="Lilita One, sans-serif" fill="#1d1b26">${esc(sp.label ?? '')}</text>
            <polygon points="-14,-36 14,-36 0,-20" fill="#1d1b26"/>
          </g>`;
        })
        .join('');
    } else if (this.choices.firstChild) this.choices.innerHTML = '';
  }

  private token(id: string, s: GameState) {
    let g = this.tokens.get(id);
    const p = s.players[id];
    const key = p.char + p.team + s.settings.mode;
    if (g && g.dataset.key === key) return g;
    if (!g) {
      g = document.createElementNS(SVGNS, 'g');
      g.classList.add('token');
      this.tokenLayer.appendChild(g);
      this.tokens.set(id, g);
    }
    g.dataset.key = key;
    const col =
      s.settings.mode === 'teams' ? (p.team === 0 ? '#3a86ff' : '#ef476f') : CHAR_BY_ID[p.char]?.color ?? '#fff';
    g.innerHTML = `
      <ellipse cx="0" cy="8" rx="24" ry="9" fill="#000" opacity=".25"/>
      <g class="hop">
        <polygon fill="${col}" stroke="#1d1b26" stroke-width="3" points="-16,6 16,6 12,-10 -12,-10"/>
        <g transform="translate(-27,-62) scale(.54)">${charInner(p.char)}</g>
      </g>`;
    return g;
  }

  /** Schwebende Zahl (+3, Pokal!) über einer Figur */
  floatText(pid: string | null, s: GameState, text: string, color: string) {
    let x = BOARD.w / 2;
    let y = BOARD.h / 2;
    if (pid && s.players[pid]) {
      const sp = BOARD.spaces[s.players[pid].pos];
      x = sp.x;
      y = sp.y - 70;
    }
    const tEl = document.createElementNS(SVGNS, 'text');
    tEl.setAttribute('x', String(x));
    tEl.setAttribute('y', String(y));
    tEl.setAttribute('text-anchor', 'middle');
    tEl.setAttribute('class', 'floattxt');
    tEl.setAttribute('fill', color);
    tEl.textContent = text;
    this.fxLayer.appendChild(tEl);
    setTimeout(() => tEl.remove(), 1700);
  }
}
