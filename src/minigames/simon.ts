import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { gem, makeStage, type MgStart } from './types';

const DURATION = 45000;
const GEMS = [
  { c: '#ef476f', d: '#a82346', l: '#ff9ab2', x: 120, y: 250, f: 330 },
  { c: '#3a86ff', d: '#1f56b5', l: '#9cc3ff', x: 280, y: 250, f: 440 },
  { c: '#ffd166', d: '#c99a22', l: '#fff0b8', x: 120, y: 430, f: 550 },
  { c: '#2bd46f', d: '#17994b', l: '#8cf5b6', x: 280, y: 430, f: 660 },
];

export const simon: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const seq = Array.from({ length: 40 }, () => rng.int(0, 3));
  const svg = makeStage(ctx.root);
  svg.innerHTML = `
    <text x="200" y="70" class="mg-big" text-anchor="middle" id="sMsg">Pass auf…</text>
    <text x="200" y="120" class="mg-small" text-anchor="middle" id="sSub"></text>
    ${GEMS.map((g, i) => `<g class="sgem" data-i="${i}" transform="translate(${g.x},${g.y})" opacity=".45">${gem(g.c, g.d, g.l, 66)}</g>`).join('')}
    <text x="380" y="40" class="mg-big" text-anchor="end" id="sTime">45</text>`;
  const gemsEl = [...svg.querySelectorAll<SVGGElement>('.sgem')];
  const msg = svg.querySelector('#sMsg')!;
  const sub = svg.querySelector('#sSub')!;
  const time = svg.querySelector('#sTime')!;
  let level = 1;
  let best = 0;
  let pos = 0;
  let mode: 'show' | 'input' | 'done' = 'show';
  const timers: ReturnType<typeof setTimeout>[] = [];
  const t0 = performance.now();
  const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

  const flash = (i: number, ms = 380) => {
    const g = gemsEl[i];
    g.setAttribute('opacity', '1');
    g.style.transform = `translate(${GEMS[i].x}px,${GEMS[i].y}px) scale(1.12)`;
    later(ms, () => {
      g.setAttribute('opacity', '.45');
      g.style.transform = '';
    });
  };

  const show = () => {
    mode = 'show';
    msg.textContent = 'Pass auf…';
    sub.textContent = `Länge ${level}`;
    const speed = Math.max(260, 560 - level * 25);
    for (let k = 0; k < level; k++)
      later(500 + k * speed, () => {
        flash(seq[k], speed * 0.7);
        sfx.count();
      });
    later(500 + level * speed, () => {
      mode = 'input';
      pos = 0;
      msg.textContent = 'Du bist dran!';
    });
  };

  const end = () => {
    if (mode === 'done') return;
    mode = 'done';
    msg.textContent = `${best} geschafft`;
    sub.textContent = 'Warte auf die anderen…';
    ctx.finish(best);
  };

  const onTap = (e: PointerEvent) => {
    const g = (e.target as Element).closest('.sgem') as SVGGElement | null;
    if (!g || mode !== 'input') return;
    e.preventDefault();
    const i = Number(g.dataset.i);
    flash(i, 160);
    if (i === seq[pos]) {
      sfx.tap();
      pos++;
      if (pos >= level) {
        best = level;
        level++;
        sfx.good();
        msg.textContent = 'Richtig!';
        mode = 'show';
        later(600, show);
      }
    } else {
      sfx.bad();
      vibrate(150);
      msg.textContent = 'Daneben!';
      end();
    }
  };
  svg.addEventListener('pointerdown', onTap);
  const tick = setInterval(() => {
    const left = DURATION - (performance.now() - t0);
    time.textContent = String(Math.max(0, Math.ceil(left / 1000)));
    if (left <= 0) end();
  }, 250);
  show();

  return {
    stop() {
      timers.forEach(clearTimeout);
      clearInterval(tick);
    },
    score: () => best,
  };
};
