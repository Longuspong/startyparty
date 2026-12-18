import { makeRng } from '../core/rng';
import { sfx } from '../ui/sfx';
import { vibrate } from '../ui/dom';
import { gem, makeStage, type MgStart } from './types';

const ROUNDS = 3;
const MISS = 1500;
const EARLY = 1000;

export const reaction: MgStart = (ctx) => {
  const rng = makeRng(ctx.seed);
  const delays = Array.from({ length: ROUNDS }, () => 1500 + rng.next() * 2600);
  const svg = makeStage(ctx.root);
  svg.innerHTML = `
    <text x="200" y="70" class="mg-big" text-anchor="middle" id="rTitle">Durchgang 1/3</text>
    <g id="rGem" transform="translate(200,300)"></g>
    <text x="200" y="470" class="mg-huge" text-anchor="middle" id="rMsg">Warte…</text>
    <text x="200" y="530" class="mg-small" text-anchor="middle" id="rSub"></text>`;
  const gemG = svg.querySelector('#rGem')!;
  const msg = svg.querySelector('#rMsg')!;
  const sub = svg.querySelector('#rSub')!;
  const title = svg.querySelector('#rTitle')!;
  const setGem = (state: 'wait' | 'go' | 'idle') => {
    gemG.innerHTML =
      state === 'go'
        ? gem('#2bd46f', '#17994b', '#8cf5b6', 110)
        : state === 'wait'
          ? gem('#ef476f', '#a82346', '#ff9ab2', 110)
          : gem('#9aa0b5', '#6d7286', '#cfd3e0', 110);
  };
  let round = 0;
  let total = 0;
  let state: 'wait' | 'go' | 'pause' | 'done' = 'pause';
  let t0 = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const next = () => {
    if (round >= ROUNDS) {
      state = 'done';
      msg.textContent = `${total} ms`;
      sub.textContent = 'Summe deiner Reaktionszeiten';
      ctx.finish(total);
      return;
    }
    title.textContent = `Durchgang ${round + 1}/${ROUNDS}`;
    state = 'wait';
    setGem('wait');
    msg.textContent = 'Warte…';
    sub.textContent = 'Noch nicht tippen!';
    timer = setTimeout(() => {
      state = 'go';
      setGem('go');
      msg.textContent = 'JETZT!';
      sub.textContent = '';
      t0 = performance.now();
      sfx.go();
      timer = setTimeout(() => end(MISS, 'Zu langsam!'), MISS);
    }, delays[round]);
  };

  const end = (ms: number, text: string) => {
    clearTimeout(timer);
    total += Math.round(ms);
    round++;
    state = 'pause';
    setGem('idle');
    msg.textContent = text;
    sub.textContent = `Bisher: ${total} ms`;
    timer = setTimeout(next, 1100);
  };

  const onTap = (e: PointerEvent) => {
    e.preventDefault();
    if (state === 'wait') {
      sfx.bad();
      vibrate(120);
      end(EARLY, 'Zu früh! +1000 ms');
    } else if (state === 'go') {
      const ms = performance.now() - t0;
      sfx.good();
      vibrate(20);
      end(ms, `${Math.round(ms)} ms`);
    }
  };
  ctx.root.addEventListener('pointerdown', onTap);
  setGem('idle');
  timer = setTimeout(next, 400);

  return {
    stop() {
      clearTimeout(timer);
      ctx.root.removeEventListener('pointerdown', onTap);
    },
    score: () => total + (ROUNDS - round) * MISS,
  };
};
