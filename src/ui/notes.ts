import { esc } from './dom';

/** Schnell-Notizen während des Spiels: ein paar Stichworte plus optional Freitext */
export const NOTE_TAGS = ['Lustig', 'Nochmal!', 'Unklar', 'Steuerung hakt', 'Unfair', 'Zu lang', 'Langweilig', 'Bug'];

export function noteSheet(onSend: (tags: string[], text: string) => void) {
  if (document.querySelector('.notesheet')) return;
  const d = document.createElement('div');
  d.className = 'overlay modal notesheet';
  d.innerHTML = `<div class="banner">
    <h2>Notiz</h2>
    <p>Was ist dir gerade aufgefallen?</p>
    <div class="row tags">${NOTE_TAGS.map((t) => `<button class="btn white small" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <textarea class="txt" maxlength="300" rows="3" placeholder="Optional: ein paar Worte…"></textarea>
    <div class="row"><button class="btn green" data-send>Speichern</button><button class="btn white" data-cancel>Abbrechen</button></div>
  </div>`;
  const picked = new Set<string>();
  const ta = d.querySelector('textarea')!;
  d.addEventListener('click', (e) => {
    const t = e.target as Element;
    const tag = t.closest<HTMLElement>('[data-tag]');
    if (tag) {
      const v = tag.dataset.tag!;
      if (picked.has(v)) picked.delete(v);
      else picked.add(v);
      tag.classList.toggle('on', picked.has(v));
    } else if (t.closest('[data-send]')) {
      const text = ta.value.trim();
      if (!picked.size && !text) return d.remove();
      onSend([...picked], text);
      d.remove();
    } else if (t.closest('[data-cancel]') || t === d) d.remove();
  });
  // Tastatur-Eingaben nicht ans Spiel weiterreichen
  d.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(d);
}
