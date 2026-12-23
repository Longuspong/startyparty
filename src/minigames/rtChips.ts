import { charHead } from '../art/img';
import { esc } from '../ui/dom';
import type { MgCtx } from './types';

/** Punkteleiste für Echtzeit-Spiele (die normale Leiste oben gibt es dort nicht). Schreibt nur bei Änderungen ins DOM. */
export function rtChips(ctx: MgCtx, box: HTMLElement) {
  let last = '';
  // Diese Spiele zeigen die Köpfe selbst, die Leiste rutscht dafür ganz nach oben
  box.closest('.mghud')?.classList.add('ownchips');
  return (text: (id: string) => string) => {
    const html = ctx.teams
      .flat()
      .map((id) => {
        const p = ctx.players[id];
        return `<span class="wchip ${id === ctx.me ? 'me' : ''}">${charHead(p.char)}<b>${id === ctx.me ? 'Du' : esc(p.name)}</b><small>${text(id)}</small></span>`;
      })
      .join('');
    if (html !== last) box.innerHTML = last = html;
  };
}
