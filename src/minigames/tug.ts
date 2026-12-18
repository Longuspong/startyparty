import { charInner } from '../art/chars';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { loop, makeStage, type MgStart } from './types';

const DURATION = 10000;

export const tug: MgStart = (ctx) => {
  const myTeam = ctx.teams.findIndex((t) => t.includes(ctx.me));
  // Eigenes Team immer links
  const left = ctx.teams[myTeam] ?? ctx.teams[0];
  const right = ctx.teams.find((t) => t !== left) ?? [];
  const heads = (ids: string[], x: number, dir: number) =>
    ids
      .map(
        (id, i) =>
          `<g transform="translate(${x + dir * i * 46},${238 - (i % 2) * 8}) scale(.5)"><g transform="translate(-50,-50)">${charInner(ctx.players[id].char)}</g></g>`,
      )
      .join('');
  const svg = makeStage(ctx.root);
  svg.innerHTML = `
    <polygon fill="#7cc464" points="0,300 400,300 400,380 0,380"/>
    <polygon fill="#3d9fcf" points="170,300 230,300 240,380 160,380"/>
    <g id="tRope">
      <line x1="-300" y1="270" x2="700" y2="270" stroke="#c9a46a" stroke-width="10"/>
      <line x1="-300" y1="270" x2="700" y2="270" stroke="#8c6a3a" stroke-width="10" stroke-dasharray="6 10"/>
      <polygon fill="#ef476f" points="190,250 210,250 214,290 186,290"/>
      <g>${heads(left, 60, 1)}</g>
      <g>${heads(right, 340, -1)}</g>
    </g>
    <line x1="200" y1="240" x2="200" y2="300" stroke="#fff" stroke-width="3" stroke-dasharray="4 4"/>
    <text x="20" y="40" class="mg-big" id="tMine">0</text>
    <text x="380" y="40" class="mg-big" text-anchor="end" id="tTime">10</text>
    <text x="200" y="110" class="mg-small" text-anchor="middle">Euer Team ist links</text>
    <g id="tBtn" transform="translate(200,480)">
      <polygon fill="#bf2f52" points="-130,-50 130,-50 150,0 130,70 -130,70 -150,0"/>
      <polygon fill="#ef476f" points="-130,-60 130,-60 150,-10 130,55 -130,55 -150,-10"/>
      <text y="14" class="mg-huge" text-anchor="middle" fill="#fff">ZIEH!</text>
    </g>`;
  const rope = svg.querySelector('#tRope')!;
  const mine = svg.querySelector('#tMine')!;
  const time = svg.querySelector('#tTime')!;
  const btn = svg.querySelector('#tBtn') as SVGGElement;
  let taps = 0;
  let ended = false;
  let lastSent = 0;
  let shown = 0;

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (ended) return;
    taps++;
    mine.textContent = String(taps);
    sfx.tap();
    vibrate(8);
    btn.style.transform = 'translate(200px,484px) scale(.96)';
    setTimeout(() => (btn.style.transform = ''), 60);
  };
  ctx.root.addEventListener('pointerdown', onTap);

  const avg = (ids: string[], live: Record<string, number>) =>
    ids.reduce((s, id) => s + (id === ctx.me ? taps : (live[id] ?? 0)), 0) / Math.max(1, ids.length);

  const stopLoop = loop((_dt, t) => {
    if (ended) return;
    if (t - lastSent > 150) {
      lastSent = t;
      ctx.sendLive(taps);
    }
    const live = ctx.live();
    const diff = avg(left, live) - avg(right, live);
    const target = Math.max(-150, Math.min(150, -diff * 6));
    shown += (target - shown) * 0.15;
    rope.setAttribute('transform', `translate(${shown.toFixed(1)},0)`);
    time.textContent = String(Math.max(0, Math.ceil((DURATION - t) / 1000)));
    if (t >= DURATION) {
      ended = true;
      ctx.sendLive(taps);
      ctx.finish(taps);
    }
  });

  return {
    stop() {
      stopLoop();
      ctx.root.removeEventListener('pointerdown', onTap);
    },
    score: () => taps,
  };
};
