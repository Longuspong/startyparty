import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { svgPoint, vibrate } from '../ui/dom';
import { loop, makeStage, type MgStart } from './types';

const DURATION = 20000;
const COLORS = ['#ff5d8f', '#ffd166', '#3a86ff', '#2bd46f', '#9b5de5', '#ff8a1f'];

interface Drop {
  at: number;
  x: number;
  v: number;
  bad: boolean;
  color: string;
  spin: number;
  el?: SVGGElement;
  y: number;
  done: boolean;
}

export const catcher: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const drops: Drop[] = [];
  const N = 58;
  for (let i = 0; i < N; i++) {
    const at = (i / N) * (DURATION - 2200) + rng.next() * 250;
    drops.push({
      at,
      x: 30 + rng.next() * 340,
      v: 210 + (at / DURATION) * 190 + rng.next() * 60,
      bad: rng.next() < 0.2,
      color: rng.pick(COLORS),
      spin: rng.next() * 360,
      y: -30,
      done: false,
    });
  }
  const svg = makeStage(ctx.root);
  svg.innerHTML = `
    <rect x="0" y="0" width="400" height="600" fill="#bfe6ff" opacity=".35"/>
    <g id="cDrops"></g>
    <g id="cNet" transform="translate(200,560)">
      <polygon fill="#7a4a2a" points="-6,0 6,0 4,40 -4,40"/>
      <polygon fill="#ffd166" points="-48,-18 48,-18 36,4 -36,4"/>
      <polygon fill="#f0b72f" points="0,-18 48,-18 36,4 0,4"/>
      <polygon fill="#fff" opacity=".5" points="-44,-16 -10,-16 -14,-8 -40,-8"/>
    </g>
    <text x="20" y="40" class="mg-big" id="cScore">0</text>
    <text x="380" y="40" class="mg-big" text-anchor="end" id="cTime">20</text>`;
  const dropsG = svg.querySelector('#cDrops')!;
  const net = svg.querySelector('#cNet')!;
  const scoreT = svg.querySelector('#cScore')!;
  const timeT = svg.querySelector('#cTime')!;
  let bx = 200;
  let target = 200;
  let score = 0;
  let ended = false;
  const keys = { l: false, r: false };

  const onMove = (e: PointerEvent) => {
    e.preventDefault();
    target = Math.max(40, Math.min(360, svgPoint(svg, e.clientX, e.clientY).x));
  };
  const onKey = (e: KeyboardEvent) => {
    const down = e.type === 'keydown';
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = down;
    if (e.key === 'ArrowRight' || e.key === 'd') keys.r = down;
  };
  svg.addEventListener('pointerdown', onMove);
  svg.addEventListener('pointermove', onMove);
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);

  const stopLoop = loop((dt, t) => {
    if (ended) return;
    if (keys.l) target = Math.max(40, target - dt * 0.6);
    if (keys.r) target = Math.min(360, target + dt * 0.6);
    bx += (target - bx) * Math.min(1, dt / 45);
    net.setAttribute('transform', `translate(${bx.toFixed(1)},560)`);
    for (const d of drops) {
      if (d.done || t < d.at) continue;
      if (!d.el) {
        d.el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        d.el.innerHTML = d.bad
          ? `<polygon fill="#6b7080" points="-20,4 -14,-10 0,-16 14,-10 20,4"/><polygon fill="#4c505e" points="-20,4 20,4 10,12 -10,12"/><polygon fill="#ffe14d" points="-2,12 4,12 -1,24 6,24 -6,40 -2,26 -7,26"/>`
          : `<polygon fill="${d.color}" points="-10,-6 10,-9 9,6 -9,8"/><polygon fill="#fff" opacity=".35" points="-10,-6 10,-9 0,-2"/>`;
        dropsG.appendChild(d.el);
      }
      d.y += (d.v * dt) / 1000;
      const rot = d.bad ? 0 : d.spin + d.y * 1.5;
      d.el.setAttribute('transform', `translate(${d.x.toFixed(1)},${d.y.toFixed(1)}) rotate(${rot.toFixed(0)})`);
      if (d.y > 535 && d.y < 575 && Math.abs(d.x - bx) < 50) {
        d.done = true;
        d.el.remove();
        if (d.bad) {
          score = Math.max(0, score - 2);
          sfx.bad();
          vibrate(80);
        } else {
          score++;
          sfx.good();
        }
        scoreT.textContent = String(score);
      } else if (d.y > 640) {
        d.done = true;
        d.el.remove();
      }
    }
    timeT.textContent = String(Math.max(0, Math.ceil((DURATION - t) / 1000)));
    if (t >= DURATION) {
      ended = true;
      ctx.finish(score);
    }
  });

  return {
    stop() {
      stopLoop();
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
    },
    score: () => score,
  };
};
