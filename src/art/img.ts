import type { CharId } from '../core/types';

/** Fertige Bilder (aus den 3D-Modellen gerendert); Vite hängt einen Prüfwert an den Namen, alte Versionen bleiben nicht im Cache hängen */
const urls = import.meta.glob<string>('./img/*.webp', { eager: true, import: 'default', query: '?url' });
export const artUrl = (name: string) => urls[`./img/${name}.webp`] ?? '';

/** Kopf einer Figur im runden Rahmen */
export const charHead = (id: CharId, cls = '') => `<span class="head h-${id} ${cls}"><img src="${artUrl('head_' + id)}" alt="" draggable="false"></span>`;
/** Ganze Figur, steht oder jubelt */
export const charFig = (id: CharId, cheer = false, cls = '') => `<img class="fig ${cls}" src="${artUrl((cheer ? 'cheer_' : 'fig_') + id)}" alt="" draggable="false">`;
export const artImg = (name: string, cls = '', alt = '') => `<img class="${cls}" src="${artUrl(name)}" alt="${alt}" draggable="false">`;
