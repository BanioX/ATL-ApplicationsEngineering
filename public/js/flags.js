import { svg } from './dom.js';

/**
 * Signalflaggen aus dem Internationalen Signalbuch, umgefärbt in die Farben der App.
 * F: manövrierunfähig. X: Absicht zurückstellen und auf Signale achten.
 * E: Kursänderung. C: Bestätigung. P (Blauer Peter): Das Schiff läuft aus.
 */
const DRAWINGS = {
  gemeldet: [
    ['rect', { width: 24, height: 24, class: 'flag-white' }],
    ['path', { d: 'M12 0 24 12 12 24 0 12Z', class: 'flag-red' }],
  ],
  abklaerung: [
    ['rect', { width: 24, height: 24, class: 'flag-white' }],
    ['path', { d: 'M9.5 0h5v9.5H24v5h-9.5V24h-5v-9.5H0v-5h9.5Z', class: 'flag-ink' }],
  ],
  workaround: [
    ['rect', { width: 24, height: 12, class: 'flag-ink' }],
    ['rect', { y: 12, width: 24, height: 12, class: 'flag-gold' }],
  ],
  geloest: [
    ['rect', { width: 24, height: 24, class: 'flag-ink' }],
    ['rect', { y: 4.8, width: 24, height: 14.4, class: 'flag-white' }],
    ['rect', { y: 9.6, width: 24, height: 4.8, class: 'flag-sage' }],
  ],
  version: [
    ['rect', { width: 24, height: 24, class: 'flag-ink' }],
    ['rect', { x: 8, y: 8, width: 8, height: 8, class: 'flag-white' }],
  ],
};

export function flag(name) {
  const shapes = DRAWINGS[name].map(([tag, attributes]) => svg(tag, attributes));
  return svg('svg', { viewBox: '0 0 24 24', class: 'flag', 'aria-hidden': 'true' }, ...shapes);
}
