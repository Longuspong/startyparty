import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { loop, makeStage, type MgStart } from './types';

const DURATION = 30000;
const H = 28;
const PALETTE = [
  ['#3a86ff', '#2463c9'],
  ['#ef476f', '#bf2f52'],
  ['#ffd166', '#d9a934'],
  ['#2bd46f', '#17994b'],
  ['#9b5de5', '#7139b8'],
  ['#ff8a1f', '#d66a08'],
];

export const tower: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const startDir = rng.chance(0.5) ? 1 : -1;
  const speedJitter = Array.from({ length: 60 }, () => 0.9 + rng.next() * 0.25);
  const svg = makeStage(ctx.root);
  svg.innerHTML = `
    <g id="wWorld"><polygon fill="#6cb355" points="0,560 400,560 400,640 0,640"/><g id="wStack"></g><g id="wMove"></g></g>
    <text x="20" y="40" class="mg-big" id="wScore">0</text>
    <text x="380" y="40" class="mg-big" text-anchor="end" id="wTime">30</text>
    <text x="200" y="90" class="mg-small" text-anchor="middle" id="wMsg">Tippen zum Fallenlassen</text>`;
  const world = svg.querySelector('#wWorld')!;
  const stack = svg.querySelector('#wStack')!;
  const moving = svg.querySelector('#wMove')!;
  const scoreT = svg.querySelector('#wScore')!;
  const timeT = svg.querySelector('#wTime')!;
  const msgT = svg.querySelector('#wMsg')!;
  const block = (x: number, w: number, y: number, i: number) => {
    const [c, d] = PALETTE[i % PALETTE.length];
    return `<polygon fill="${d}" points="${x},${y + H} ${x + w},${y + H} ${x + w - 4},${y + H + 6} ${x + 4},${y + H + 6}"/><rect x="${x}" y="${y}" width="${w}" height="${H}" fill="${c}"/><polygon fill="#fff" opacity=".25" points="${x},${y} ${x + w},${y} ${x + w - 6},${y + 7} ${x + 6},${y + 7}"/>`;
  };
  let below = { x: 100, w: 200 };
  let level = 0;
  let cur = { x: startDir > 0 ? 0 : 400 - 200, w: 200, dir: startDir };
  let cam = 0;
  let ended = false;
  stack.innerHTML = block(below.x, below.w, 560 - H, 0);
  const yOf = (lvl: number) => 560 - H * (lvl + 2);

  const drop = () => {
    if (ended) return;
    const l = Math.max(cur.x, below.x);
    const r = Math.min(cur.x + cur.w, below.x + below.w);
    if (r - l <= 2) {
      ended = true;
      sfx.bad();
      vibrate(160);
      msgT.textContent = 'Runtergefallen!';
      ctx.finish(level);
      return;
    }
    let nx = l;
    let nw = r - l;
    if (Math.abs(cur.x - below.x) < 5) {
      nx = below.x;
      nw = below.w;
      msgT.textContent = 'Perfekt!';
      sfx.good();
    } else {
      sfx.tap();
      msgT.textContent = '';
    }
    vibrate(15);
    level++;
    stack.insertAdjacentHTML('beforeend', block(nx, nw, yOf(level - 1), level));
    below = { x: nx, w: nw };
    const dir = level % 2 ? -startDir : startDir;
    cur = { x: dir > 0 ? -nw : 400, w: nw, dir };
    scoreT.textContent = String(level);
  };
  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    drop();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') drop();
  };
  ctx.root.addEventListener('pointerdown', onTap);
  addEventListener('keydown', onKey);

  const stopLoop = loop((dt, t) => {
    if (ended) return;
    const speed = (0.17 + level * 0.012) * speedJitter[level % speedJitter.length];
    cur.x += cur.dir * speed * dt;
    if (cur.x > 400 - cur.w + 40) cur.dir = -1;
    if (cur.x < -40) cur.dir = 1;
    moving.innerHTML = block(cur.x, cur.w, yOf(level), level + 1);
    const want = Math.max(0, (level - 9) * H);
    cam += (want - cam) * 0.1;
    world.setAttribute('transform', `translate(0,${cam.toFixed(1)})`);
    timeT.textContent = String(Math.max(0, Math.ceil((DURATION - t) / 1000)));
    if (t >= DURATION) {
      ended = true;
      msgT.textContent = 'Zeit um!';
      ctx.finish(level);
    }
  });

  return {
    stop() {
      stopLoop();
      ctx.root.removeEventListener('pointerdown', onTap);
      removeEventListener('keydown', onKey);
    },
    score: () => level,
  };
};
