import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { OBS_NEED, type ObsKind } from './rt/crankSim';

/**
 * Arbeitsfeld des Bauern beim Kurbel-Express (reine Touch-Bedienung):
 * - Felsbrocken: auf den leuchtenden Punkt hauen (3×, Punkt springt jedes Mal woanders hin)
 * - Graben: Bretter vom Stapel über das Wasser ziehen (3×)
 * - Erdhaufen: vom Haufen weg wischen (4×)
 * Meldet den Fortschritt als (Hindernis, erledigte Schritte).
 */
export type WorkView = { k: number; kind: ObsKind } | { k: -1; msg: string };

export function workPanel(root: HTMLElement, report: (k: number, n: number) => void) {
  const el = document.createElement('div');
  el.className = 'cwork';
  el.innerHTML = '<div class="cw-head"><b></b><span></span></div><div class="cw-stage"></div>';
  root.append(el);
  const headB = el.querySelector('b')!;
  const headS = el.querySelector('.cw-head span') as HTMLElement;
  const stage = el.querySelector<HTMLElement>('.cw-stage')!;
  el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  let curK = -2;
  let curKind: ObsKind | null = null;
  let n = 0;
  let msg = '';
  let cleanup: (() => void) | null = null;

  const progress = () => {
    const need = curKind ? OBS_NEED[curKind] : 1;
    headS.textContent = curKind ? `${Math.min(n, need)} / ${need}` : '';
  };
  const done = () => {
    n++;
    report(curK, n);
    progress();
    const need = OBS_NEED[curKind!];
    if (n >= need) {
      sfx.good();
      vibrate([30, 30, 60]);
      headB.textContent = 'Geschafft! Weiter geht’s…';
      stage.classList.add('cw-clear');
      return true;
    }
    return false;
  };
  const rel = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top, r.width, r.height] as const;
  };

  // ---------- Felsbrocken ----------
  function rock() {
    headB.textContent = 'Felsbrocken! Hau auf den Punkt';
    stage.innerHTML = '<div class="cw-rock"><div class="cw-rockin"></div></div>';
    const rk = stage.querySelector<HTMLElement>('.cw-rock')!;
    const inner = stage.querySelector<HTMLElement>('.cw-rockin')!;
    const spot = document.createElement('div');
    spot.className = 'cw-spot';
    spot.innerHTML = '<i></i>';
    rk.append(spot);
    let last = [50, 50];
    const place = () => {
      // jedes Mal deutlich woanders
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 20; tries++) {
        x = 28 + Math.random() * 44;
        y = 30 + Math.random() * 42;
        if (Math.hypot(x - last[0], y - last[1]) > 28) break;
      }
      last = [x, y];
      spot.style.left = `${x}%`;
      spot.style.top = `${y}%`;
      spot.classList.remove('cw-pop');
      void spot.offsetWidth;
      spot.classList.add('cw-pop');
    };
    place();
    const hit = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // Riss und Splitter an der Stelle
      const crack = document.createElement('div');
      crack.className = 'cw-crack';
      crack.style.left = spot.style.left;
      crack.style.top = spot.style.top;
      crack.style.transform = `translate(-50%,-50%) rotate(${Math.random() * 180}deg)`;
      inner.append(crack);
      for (let i = 0; i < 6; i++) {
        const c = document.createElement('div');
        c.className = 'cw-chip';
        c.style.left = spot.style.left;
        c.style.top = spot.style.top;
        const a = Math.random() * Math.PI * 2;
        c.style.setProperty('--dx', `${Math.cos(a) * (40 + Math.random() * 50)}px`);
        c.style.setProperty('--dy', `${Math.sin(a) * (40 + Math.random() * 50) - 30}px`);
        rk.append(c);
        setTimeout(() => c.remove(), 600);
      }
      rk.classList.remove('cw-shake');
      void rk.offsetWidth;
      rk.classList.add('cw-shake');
      sfx.tap();
      vibrate(25);
      if (done()) {
        spot.remove();
        rk.classList.add('cw-break');
      } else {
        rk.style.setProperty('--s', `${1 - n * 0.1}`);
        place();
      }
    };
    spot.addEventListener('pointerdown', hit);
    // daneben gehauen: kleines Wackeln
    const miss = () => {
      if (n >= OBS_NEED.rock) return;
      spot.classList.remove('cw-hint');
      void spot.offsetWidth;
      spot.classList.add('cw-hint');
    };
    stage.addEventListener('pointerdown', miss);
    return () => stage.removeEventListener('pointerdown', miss);
  }

  // ---------- Graben: Bretter ziehen ----------
  function gap() {
    const need = OBS_NEED.gap;
    headB.textContent = 'Graben! Zieh Bretter übers Wasser';
    stage.innerHTML = `<div class="cw-bank cw-far"></div><div class="cw-water">${Array.from({ length: need }, (_, i) => `<div class="cw-slot" style="left:${22 + i * 22}%"></div>`).join('')}</div><div class="cw-bank cw-near"><div class="cw-stack"><i></i><i></i><i></i></div></div>`;
    const slots = [...stage.querySelectorAll<HTMLElement>('.cw-slot')];
    const stack = stage.querySelector<HTMLElement>('.cw-stack')!;
    const water = stage.querySelector<HTMLElement>('.cw-water')!;
    let drag: HTMLElement | null = null;
    let pid = -1;
    const hintNext = () => {
      const free = slots.find((s) => !s.classList.contains('full'));
      slots.forEach((s) => s.classList.toggle('next', s === free));
    };
    hintNext();
    const down = (e: PointerEvent) => {
      if (drag || n >= need) return;
      e.preventDefault();
      pid = e.pointerId;
      stack.setPointerCapture(e.pointerId);
      drag = document.createElement('div');
      drag.className = 'cw-plank cw-drag';
      stage.append(drag);
      move(e);
      sfx.tap();
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== pid) return;
      const [x, y] = rel(e);
      drag.style.left = `${x}px`;
      drag.style.top = `${y}px`;
      const free = nearest(e);
      slots.forEach((s) => s.classList.toggle('hot', s === free));
    };
    const nearest = (e: PointerEvent) => {
      const wr = water.getBoundingClientRect();
      // großzügig: irgendwo über dem Wasser (oder knapp daneben) zählt
      if (e.clientY < wr.top - 50 || e.clientY > wr.bottom + 40) return null;
      let best: HTMLElement | null = null;
      let bd = 1e9;
      for (const s of slots) {
        if (s.classList.contains('full')) continue;
        const r = s.getBoundingClientRect();
        const d = Math.abs(e.clientX - (r.left + r.width / 2));
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      return best;
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== pid) return;
      const slot = nearest(e);
      slots.forEach((s) => s.classList.remove('hot'));
      const d = drag;
      drag = null;
      if (slot) {
        d.remove();
        slot.classList.add('full');
        vibrate(20);
        sfx.plus();
        stack.children[n]?.classList.add('gone');
        done();
        hintNext();
      } else {
        // fällt zurück auf den Stapel
        d.classList.add('cw-back');
        setTimeout(() => d.remove(), 250);
      }
    };
    stack.addEventListener('pointerdown', down);
    stack.addEventListener('pointermove', move);
    stack.addEventListener('pointerup', up);
    stack.addEventListener('pointercancel', up);
    return null;
  }

  // ---------- Erdhaufen: wegschaufeln ----------
  function mound() {
    const need = OBS_NEED.mound;
    headB.textContent = 'Erdhaufen! Wisch ihn weg';
    stage.innerHTML = '<div class="cw-mound"><div class="cw-dirt"></div><div class="cw-shovel">⟵ ⟶</div></div>';
    const md = stage.querySelector<HTMLElement>('.cw-mound')!;
    const dirt = stage.querySelector<HTMLElement>('.cw-dirt')!;
    let start: [number, number] | null = null;
    let pid = -1;
    const down = (e: PointerEvent) => {
      if (n >= need) return;
      e.preventDefault();
      pid = e.pointerId;
      const [x, y] = rel(e);
      start = [x, y];
      md.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== pid) return;
      const [x, y] = rel(e);
      const dx = x - start[0];
      const dy = y - start[1];
      if (Math.hypot(dx, dy) < 70) return;
      // eine Schaufel voll: fliegt in Wischrichtung weg
      start = null;
      const l = Math.hypot(dx, dy);
      for (let i = 0; i < 5; i++) {
        const c = document.createElement('div');
        c.className = 'cw-clod';
        c.style.left = `${x - dx * 0.6}px`;
        c.style.top = `${y - dy * 0.6}px`;
        c.style.setProperty('--dx', `${(dx / l) * (120 + i * 25) + (Math.random() - 0.5) * 40}px`);
        c.style.setProperty('--dy', `${(dy / l) * (120 + i * 25) - 40 + (Math.random() - 0.5) * 40}px`);
        stage.append(c);
        setTimeout(() => c.remove(), 650);
      }
      sfx.tap();
      vibrate(20);
      if (done()) md.classList.add('cw-gone');
      else dirt.style.setProperty('--s', `${1 - (n / need) * 0.7}`);
      md.querySelector('.cw-shovel')?.remove();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === pid) start = null;
    };
    md.addEventListener('pointerdown', down);
    md.addEventListener('pointermove', move);
    md.addEventListener('pointerup', up);
    md.addEventListener('pointercancel', up);
    return null;
  }

  return {
    /** Jedes Bild aufrufen: was der Bauer gerade tun kann */
    set(v: WorkView) {
      if ('msg' in v) {
        const m = v.msg;
        if (curK !== -1 || m !== msg) {
          // Fortschritt erst verwerfen, wenn das Hindernis wirklich weg ist
          if (curK >= 0 && curKind && n < OBS_NEED[curKind]) return;
          cleanup?.();
          cleanup = null;
          curK = -1;
          curKind = null;
          msg = m;
          stage.className = 'cw-stage cw-idle';
          stage.innerHTML = `<div class="cw-hop">${m}</div>`;
          headB.textContent = '';
          progress();
        }
        return;
      }
      if (v.k === curK) return;
      cleanup?.();
      curK = v.k;
      curKind = v.kind;
      n = 0;
      stage.className = 'cw-stage';
      cleanup = (v.kind === 'rock' ? rock : v.kind === 'gap' ? gap : mound)();
      progress();
      sfx.go();
      vibrate(30);
    },
    /** Aktuellen Stand erneut melden (falls ein Paket verloren ging) */
    resend() {
      if (curK >= 0 && n > 0) report(curK, n);
    },
    destroy() {
      cleanup?.();
      el.remove();
    },
  };
}
