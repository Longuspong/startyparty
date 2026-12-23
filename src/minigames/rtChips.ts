import { charSvg } from '../art/chars';
import { esc } from '../ui/dom';
import type { MgCtx } from './types';

/** Punkteleiste für Echtzeit-Spiele (die normale Leiste oben gibt es dort nicht). Schreibt nur bei Änderungen ins DOM. */
export function rtChips(ctx: MgCtx, box: HTMLElement) {
  let last = '';
  return (text: (id: string) => string) => {
    const html = ctx.teams
      .flat()
      .map((id) => {
        const p = ctx.players[id];
        return `<span class="wchip ${id === ctx.me ? 'me' : ''}">${charSvg(p.char)}<b>${id === ctx.me ? 'Du' : esc(p.name)}</b><small>${text(id)}</small></span>`;
      })
      .join('');
    if (html !== last) box.innerHTML = last = html;
  };
}
