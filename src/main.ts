import './style.css';
import { boot } from './ui/app';

// Doppeltipp-Zoom und Kontextmenü im Spiel verhindern
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => {
  if ((e.target as Element).closest('.mgstage, .panel, .board')) e.preventDefault();
});

boot();
