import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { makeStage, type MgStart } from './types';

const ROUNDS = 3;
const VISIBLE = 1500;
const MAXOVER = 3000;

const fmt = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',');

export const stopwatch: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const targets = Array.from({ length: ROUNDS }, () => rng.int(6, 12) * 500);
  const svg = makeStage(ctx.root);
  svg.innerHTML = `
    <text x="200" y="70" class="mg-big" text-anchor="middle" id="pRound"></text>
    <text x="200" y="150" class="mg-small" text-anchor="middle">Ziel</text>
    <text x="200" y="200" class="mg-big" text-anchor="middle" id="pTarget"></text>
    <g transform="translate(200,340)">
      <polygon fill="#2c3550" points="-140,-60 140,-60 160,0 140,60 -140,60 -160,0"/>
      <polygon fill="#3b4670" points="-140,-60 140,-60 160,0 -160,0"/>
      <text y="22" class="mg-clock" text-anchor="middle" id="pClock">0,00</text>
    </g>
    <text x="200" y="470" class="mg-big" text-anchor="middle" id="pMsg"></text>
    <text x="200" y="520" class="mg-small" text-anchor="middle" id="pSub"></text>`;
  const roundT = svg.querySelector('#pRound')!;
  const targetT = svg.querySelector('#pTarget')!;
  const clock = svg.querySelector('#pClock')!;
  const msg = svg.querySelector('#pMsg')!;
  const sub = svg.querySelector('#pSub')!;
  let round = 0;
  let total = 0;
  let running = false;
  let t0 = 0;
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;

  const frame = () => {
    if (!running) return;
    const el = performance.now() - t0;
    clock.textContent = el < VISIBLE ? fmt(el) : '?,??';
    if (el > targets[round] + MAXOVER) stopIt();
    else raf = requestAnimationFrame(frame);
  };

  const begin = () => {
    if (round >= ROUNDS) {
      done = true;
      msg.textContent = `${total} ms daneben`;
      sub.textContent = 'Summe aller Versuche';
      ctx.finish(total);
      return;
    }
    roundT.textContent = `Versuch ${round + 1}/${ROUNDS}`;
    targetT.textContent = `${fmt(targets[round])} s`;
    clock.textContent = '0,00';
    msg.textContent = 'Gleich geht’s los…';
    sub.textContent = '';
    timer = setTimeout(() => {
      sfx.go();
      msg.textContent = 'Tippe zum Stoppen!';
      running = true;
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    }, 1200);
  };

  const stopIt = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    const el = Math.min(performance.now() - t0, targets[round] + MAXOVER);
    const dev = Math.round(Math.abs(el - targets[round]));
    total += dev;
    clock.textContent = fmt(el);
    msg.textContent = dev < 100 ? 'Volltreffer!' : `${dev} ms daneben`;
    sub.textContent = `Summe: ${total} ms`;
    if (dev < 100) sfx.good();
    else sfx.tap();
    vibrate(25);
    round++;
    timer = setTimeout(begin, 1500);
  };

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (!done) stopIt();
  };
  ctx.root.addEventListener('pointerdown', onTap);
  begin();

  return {
    stop() {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      ctx.root.removeEventListener('pointerdown', onTap);
    },
    score: () => total + (ROUNDS - round) * MAXOVER,
  };
};
