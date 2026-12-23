/** Kleine Linien-Zeichen im selben Strich */
export const svg = (d: string, s = 24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const st = (d: string, w = 2.6, c = '#1d1b26') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const ICON = {
  trophy: `<svg viewBox="0 0 24 24" aria-label="Pokale"><path d="M6 3h12v5c0 4-2.600 6-6 6s-6-2-6-6z" fill="#ffb800" stroke="#1d1b26" stroke-width="2" stroke-linejoin="round"/>${st('M6 5H3c0 3 1 4.600 3.400 5M18 5h3c0 3-1 4.600-3.400 5', 2)}<path d="M12 14v3M8 20.500h8v-3.200H8z" fill="#9b5de5" stroke="#1d1b26" stroke-width="2" stroke-linejoin="round"/></svg>`,
  confetti: `<svg viewBox="0 0 24 24" aria-label="Konfetti"><path fill="#ef476f" d="M2 6l7-3 1 6-7 2z"/><path fill="#3a86ff" d="M13 2l8 2-3 6z"/><path fill="#e0a100" d="M5 15l7-2 1 8-7 1z"/><path fill="#2bb673" d="M16 13l6 3-5 5z"/></svg>`,
  menu: svg(st('M4 7h16M4 12h16M4 17h16')),
  back: svg(st('M14.500 5L8 12l6.500 7', 3)),
  next: svg(st('M9.500 5l6.500 7-6.500 7', 3)),
  plus: svg(st('M12 5v14M5 12h14', 3)),
  check: svg(st('M5 12.500l4.500 4.500L19 7', 4, '#fff')),
  gear: svg(st('M12 2.800v18.400M2.800 12h18.400M5.500 5.500l13 13M18.500 5.500l-13 13', 4.2) + '<circle cx="12" cy="12" r="6.600" fill="#1d1b26"/><circle cx="12" cy="12" r="3" fill="#fffaf0"/>'),
  sound: `<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z" fill="#1d1b26"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" stroke="#1d1b26" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`,
  mute: `<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z" fill="#1d1b26"/><path d="M16 9l6 6M22 9l-6 6" stroke="#1d1b26" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  exit: `<svg viewBox="0 0 24 24"><path d="M14 4h6v16h-6M10 8l-4 4 4 4M6 12h10" stroke="#1d1b26" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  music: `<svg viewBox="0 0 24 24" aria-hidden="true"><g class="n">${st('M9 17.5V6l11-2.4v11.4', 2.8)}<ellipse cx="6.3" cy="17.7" rx="3.7" ry="3" fill="#1d1b26"/><ellipse cx="17.3" cy="15.3" rx="3.7" ry="3" fill="#1d1b26"/></g><g class="no">${st('M3.5 3.5l17 17', 5.4, '#fff')}${st('M3.5 3.5l17 17', 2.8, '#ef476f')}</g></svg>`,
  note: `<svg viewBox="0 0 24 24"><path d="M5 19l1-4L16 5l3 3L9 18z" fill="#ffd166" stroke="#1d1b26" stroke-width="2.2" stroke-linejoin="round"/><path d="M14 7l3 3" stroke="#1d1b26" stroke-width="2.2"/></svg>`,
  pause: `<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="#1d1b26"/><rect x="14" y="5" width="4" height="14" rx="1" fill="#1d1b26"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="#1d1b26" stroke="#1d1b26" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  full: `<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="#1d1b26" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`,
};
