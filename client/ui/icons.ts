import { GLYPHS } from './glyphs';
import { h } from './dom';

const NAMESPACE = 'http://www.w3.org/2000/svg';
/** Small single-colour interface symbol. */
export function glyph(name: string, className = '') {
  const svg = document.createElementNS(NAMESPACE, 'svg'), path = document.createElementNS(NAMESPACE, 'path');
  svg.setAttribute('viewBox', '0 0 512 512'); svg.setAttribute('class', `glyph ${className}`); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', GLYPHS[name]);
  svg.append(path);
  return svg;
}
export const itemIcon = (id: string) => h('img', { src: `./icons/items/${id}.webp`, alt: '', draggable: false });
export const abilityIcon = (champion: string, slot: number | 'p') =>
  h('img', { src: `./icons/abilities/${typeof slot === 'number' && slot > 3 ? `tech${slot - 4}` : `${champion}.${slot}`}.webp`, alt: '', draggable: false });
