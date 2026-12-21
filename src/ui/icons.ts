import { trophySvg } from '../art/boardArt';

export const ICON = {
  trophy: `<svg viewBox="-30 -50 60 54" aria-label="Pokale">${trophySvg(1)}</svg>`,
  confetti: `<svg viewBox="0 0 24 24" aria-label="Konfetti"><polygon fill="#ef476f" points="2,6 9,3 10,9 3,11"/><polygon fill="#3a86ff" points="13,2 21,4 18,10"/><polygon fill="#ffd166" points="5,15 12,13 13,21 6,22"/><polygon fill="#2bb673" points="15,13 22,14 20,21 14,19"/></svg>`,
  sound: `<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z" fill="#1d1b26"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" stroke="#1d1b26" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`,
  mute: `<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z" fill="#1d1b26"/><path d="M16 9l6 6M22 9l-6 6" stroke="#1d1b26" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  exit: `<svg viewBox="0 0 24 24"><path d="M14 4h6v16h-6M10 8l-4 4 4 4M6 12h10" stroke="#1d1b26" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  note: `<svg viewBox="0 0 24 24"><path d="M5 19l1-4L16 5l3 3L9 18z" fill="#ffd166" stroke="#1d1b26" stroke-width="2.2" stroke-linejoin="round"/><path d="M14 7l3 3" stroke="#1d1b26" stroke-width="2.2"/></svg>`,
  pause: `<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="#1d1b26"/><rect x="14" y="5" width="4" height="14" rx="1" fill="#1d1b26"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#1d1b26" stroke="#1d1b26" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  full: `<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="#1d1b26" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`,
};

export function diceSvg(v: number | null, cls = 'dice') {
  const pips: Record<number, [number, number][]> = {
    1: [[50, 50]],
    2: [[30, 30], [70, 70]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[30, 30], [70, 30], [30, 70], [70, 70]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]],
  };
  const face =
    v == null
      ? ''
      : v <= 6
        ? pips[v].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="#1d1b26"/>`).join('')
        : `<text x="50" y="68" text-anchor="middle" font-size="52" font-family="Lilita One, sans-serif" fill="#1d1b26">${v}</text>`;
  return `<svg class="${cls}" viewBox="-6 -6 112 118">
    <polygon fill="#1d1b26" points="0,8 8,0 92,0 100,8 100,100 92,108 8,108 0,100"/>
    <polygon fill="#d8d2c4" points="4,12 12,4 88,4 96,12 96,96 88,104 12,104 4,96"/>
    <polygon fill="#fff" points="4,12 12,4 88,4 96,12 96,90 88,96 12,96 4,90"/>
    <polygon fill="#f2ede2" points="50,50 96,12 96,90 88,96"/>
    ${face}
  </svg>`;
}
