import { BOARD } from '../core/board';
import { makeRng } from '../core/rng';
import type { SpaceType } from '../core/types';

export const SPACE_COLORS: Record<SpaceType, [string, string]> = {
  start: ['#ffd166', '#d9a934'],
  plus: ['#3a86ff', '#2463c9'],
  minus: ['#ef476f', '#bf2f52'],
  event: ['#2bb673', '#1d8a55'],
  item: ['#9b5de5', '#7139b8'],
  duel: ['#ff9f1c', '#d07a0a'],
  shop: ['#14b8a6', '#0e8a7d'],
  bee: ['#ffc23d', '#3a2f1e'],
  ferry: ['#c8955a', '#94643a'],
  cream: ['#ff8fb8', '#d9628e'],
};

const R = 30;

function hex(cx: number, cy: number, r: number, squash = 0.78) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r * squash).toFixed(1)}`);
  }
  return pts.join(' ');
}

function icon(type: SpaceType, x: number, y: number) {
  const w = '#ffffff';
  switch (type) {
    case 'plus':
      return `<path d="M${x - 3} ${y - 11}h6v8h8v6h-8v8h-6v-8h-8v-6h8z" fill="${w}"/>`;
    case 'minus':
      return `<rect x="${x - 11}" y="${y - 3}" width="22" height="6" fill="${w}"/>`;
    case 'event':
      return `<text x="${x}" y="${y + 8}" text-anchor="middle" font-size="24" font-weight="900" fill="${w}" font-family="inherit">?</text>`;
    case 'item':
      return `<rect x="${x - 10}" y="${y - 4}" width="20" height="14" fill="${w}"/><rect x="${x - 12}" y="${y - 9}" width="24" height="6" fill="#f3ecff"/><rect x="${x - 2.5}" y="${y - 9}" width="5" height="19" fill="#ff5d8f"/><polygon fill="#ff5d8f" points="${x},${y - 9} ${x - 10},${y - 16} ${x - 8},${y - 8}"/><polygon fill="#ff5d8f" points="${x},${y - 9} ${x + 10},${y - 16} ${x + 8},${y - 8}"/>`;
    case 'shop':
      return `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" rx="4" fill="${w}"/><circle cx="${x - 4}" cy="${y - 4}" r="2.5" fill="#0e8a7d"/><circle cx="${x + 4}" cy="${y + 4}" r="2.5" fill="#0e8a7d"/>`;
    case 'bee':
      return `<rect x="${x - 12}" y="${y - 8}" width="5" height="16" fill="#2b2340"/><rect x="${x - 2.5}" y="${y - 8}" width="5" height="16" fill="#2b2340"/><rect x="${x + 7}" y="${y - 8}" width="5" height="16" fill="#2b2340"/>`;
    case 'ferry':
      return `<path d="M${x - 12} ${y + 3}h24l-5 7h-14z" fill="${w}"/><path d="M${x} ${y - 13}v14h9z" fill="${w}"/>`;
    case 'cream':
      return `<ellipse cx="${x}" cy="${y + 6}" rx="12" ry="5" fill="${w}"/><ellipse cx="${x}" cy="${y}" rx="8.5" ry="4.5" fill="${w}"/><path d="M${x - 5} ${y - 3}Q${x} ${y - 16} ${x + 3} ${y - 9}Z" fill="${w}"/><circle cx="${x + 6}" cy="${y - 10}" r="4" fill="#d81e5b"/>`;
    case 'start':
      return `<path d="M${x - 8} ${y + 11}V${y - 12}l16 6-12 5" fill="none" stroke="#5a3d00" stroke-width="3" stroke-linejoin="round"/>`;
  }
}

/** Low-Poly-Pokal (Mittelpunkt unten bei 0,0) */
export function trophySvg(scale = 1) {
  return `<g transform="scale(${scale})">
    <polygon fill="#b9861a" points="-14,0 14,0 10,-7 -10,-7"/>
    <polygon fill="#e0a92a" points="-4,-7 4,-7 3,-18 -3,-18"/>
    <polygon fill="#ffd34d" points="-20,-44 0,-44 0,-18 -12,-24"/>
    <polygon fill="#f0b72f" points="20,-44 0,-44 0,-18 12,-24"/>
    <polygon fill="#ffe58a" points="-20,-44 -8,-44 -12,-30"/>
    <polygon fill="none" stroke="#e0a92a" stroke-width="4" points="-19,-40 -28,-38 -22,-26 -14,-24"/>
    <polygon fill="none" stroke="#c89220" stroke-width="4" points="19,-40 28,-38 22,-26 14,-24"/>
  </g>`;
}

function terrain(): string {
  const rng = makeRng(42);
  const N = 12;
  const step = 1000 / (N - 1);
  const pts: [number, number][][] = [];
  for (let j = 0; j < N; j++) {
    pts.push([]);
    for (let i = 0; i < N; i++) {
      const edge = i === 0 || j === 0 || i === N - 1 || j === N - 1;
      const jx = edge ? 0 : (rng.next() - 0.5) * step * 0.7;
      const jy = edge ? 0 : (rng.next() - 0.5) * step * 0.7;
      pts[j].push([i * step + jx, j * step + jy]);
    }
  }
  const grass = ['#7cc464', '#72bb5a', '#86cc6b', '#6cb355', '#8fd172'];
  const sand = ['#f2dc9b', '#e9d08a', '#f6e4ad'];
  const water = ['#4cb4e0', '#43a8d6', '#58bde6', '#3d9fcf'];
  const out: string[] = [];
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const d = Math.hypot((cx - 500) / 480, (cy - 500) / 470) + Math.sin(cx / 90) * 0.03 + Math.cos(cy / 70) * 0.03;
    const pal = d > 1.04 ? water : d > 0.95 ? sand : grass;
    const col = rng.pick(pal);
    out.push(`<polygon fill="${col}" stroke="${col}" stroke-width="1" points="${a.join(',')} ${b.join(',')} ${c.join(',')}"/>`);
  };
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      const p = pts[j][i];
      const q = pts[j][i + 1];
      const r = pts[j + 1][i];
      const s = pts[j + 1][i + 1];
      if ((i + j) % 2) {
        tri(p, q, s);
        tri(p, s, r);
      } else {
        tri(p, q, r);
        tri(q, s, r);
      }
    }
  return out.join('');
}

function pond() {
  const pd = BOARD.ponds?.[0];
  if (!pd) return '';
  const [x, y, rx, ry] = [pd.x * 50 + 500, pd.z * 50 + 500, pd.rx * 50, pd.rz * 50];
  const rng = makeRng(7);
  const ring = (k: number) =>
    Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      const j = 1 + (rng.next() - 0.5) * 0.15;
      return `${(x + Math.cos(a) * rx * k * j).toFixed(1)},${(y + Math.sin(a) * ry * k * j).toFixed(1)}`;
    }).join(' ');
  return `<polygon fill="#e9d08a" points="${ring(1.18)}"/><polygon fill="#3d9fcf" points="${ring(1)}"/><polygon fill="#58bde6" points="${ring(0.7)}"/>`;
}

function decor(): string {
  const rng = makeRng(99);
  const sp = BOARD.spaces;
  const edges: [number, number, number, number][] = [];
  for (const s of sp) for (const n of s.next) edges.push([s.x, s.y, sp[n].x, sp[n].y]);
  const distSeg = (px: number, py: number, [ax, ay, bx, by]: [number, number, number, number]) => {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const items: { x: number; y: number; k: string; s: number }[] = [];
  for (let tries = 0; tries < 900 && items.length < 34; tries++) {
    const x = 60 + rng.next() * 880;
    const y = 60 + rng.next() * 880;
    if (Math.hypot((x - 500) / 470, (y - 500) / 460) > 0.92) continue;
    if (edges.some((e) => distSeg(x, y, e) < 62)) continue;
    if ((BOARD.ponds ?? []).some((p) => Math.hypot((x - (p.x * 50 + 500)) / (p.rx * 50 + 40), (y - (p.z * 50 + 500)) / (p.rz * 50 + 40)) < 1)) continue;
    if (items.some((o) => Math.hypot(o.x - x, o.y - y) < 46)) continue;
    items.push({ x, y, k: rng.pick(['pine', 'pine', 'tree', 'rock', 'bush']), s: 0.8 + rng.next() * 0.5 });
  }
  items.sort((a, b) => a.y - b.y);
  return items
    .map(({ x, y, k, s }) => {
      const g = (inner: string) => `<g transform="translate(${x.toFixed(0)},${y.toFixed(0)}) scale(${s.toFixed(2)})">${inner}</g>`;
      const shadow = '<ellipse cx="0" cy="2" rx="18" ry="6" fill="#000" opacity=".15"/>';
      if (k === 'pine')
        return g(
          `${shadow}<rect x="-3" y="-10" width="6" height="12" fill="#7a4a2a"/><polygon fill="#2f8f4e" points="0,-62 -20,-10 0,-14"/><polygon fill="#24733e" points="0,-62 20,-10 0,-14"/><polygon fill="#3aa35b" points="0,-70 -14,-36 0,-38"/><polygon fill="#2c8048" points="0,-70 14,-36 0,-38"/>`,
        );
      if (k === 'tree')
        return g(
          `${shadow}<rect x="-3" y="-16" width="6" height="18" fill="#7a4a2a"/><polygon fill="#58b04a" points="0,-58 -22,-40 -18,-18 0,-14"/><polygon fill="#469a3b" points="0,-58 22,-40 18,-18 0,-14"/><polygon fill="#6cc45b" points="0,-58 -22,-40 0,-36"/>`,
        );
      if (k === 'rock')
        return g(
          `${shadow}<polygon fill="#a7a9b4" points="-18,0 -12,-18 4,-22 18,-8 14,0"/><polygon fill="#8a8c98" points="4,-22 18,-8 14,0 2,-6"/><polygon fill="#c3c5cf" points="-12,-18 4,-22 2,-6"/>`,
        );
      return g(
        `${shadow}<polygon fill="#4fa844" points="-18,0 -16,-14 -4,-20 8,-18 18,-6 16,0"/><polygon fill="#3d9035" points="8,-18 18,-6 16,0 4,-6"/><circle cx="-6" cy="-12" r="2.5" fill="#ff6b8b"/><circle cx="6" cy="-8" r="2.5" fill="#ffd166"/>`,
      );
    })
    .join('');
}

let cached = '';

/** Statischer Teil des Bretts (Terrain, Wege, Felder, Deko) */
export function boardStaticSvg(): string {
  if (cached) return cached;
  const sp = BOARD.spaces;
  const paths: string[] = [];
  for (const s of sp)
    for (const n of s.next) {
      const t = sp[n];
      paths.push(`M${s.x} ${s.y}L${t.x} ${t.y}`);
    }
  const d = paths.join('');
  const spaces = sp
    .map((s) => {
      const [top, side] = SPACE_COLORS[s.type];
      return `<g class="space" data-id="${s.id}">
        <polygon fill="#000" opacity=".18" points="${hex(s.x + 3, s.y + 12, R + 2)}"/>
        <polygon fill="${side}" points="${hex(s.x, s.y + 8, R)}"/>
        <polygon fill="${top}" points="${hex(s.x, s.y, R)}"/>
        <polygon fill="#fff" opacity=".22" points="${hex(s.x, s.y, R).split(' ').slice(3, 6).join(' ')} ${s.x},${s.y}"/>
        ${icon(s.type, s.x, s.y)}
      </g>`;
    })
    .join('');
  cached = `
    <g class="terrain">${terrain()}</g>
    ${pond()}
    <path d="${d}" stroke="#6b5532" stroke-width="30" stroke-linecap="round" fill="none" opacity=".55"/>
    <path d="${d}" stroke="#f3e3bd" stroke-width="20" stroke-linecap="round" fill="none"/>
    <path d="${d}" stroke="#e2cd9d" stroke-width="20" stroke-linecap="round" stroke-dasharray="2 26" fill="none"/>
    <g class="decor">${decor()}</g>
    <g class="spaces">${spaces}</g>`;
  return cached;
}
