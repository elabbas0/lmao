/** Hand-drawn 24x24 line icons. `f:` paths are filled, the rest are stroked. */
const PATHS: Record<string, string> = {
  // --- Odrun
  'odrun.p': 'M5 8h14l-2 12H7zM9 8a3 3 0 0 1 6 0M12 12v4', 'odrun.0': 'M12 3v9M8 6h8M3 20l4-6 3 4 2-6 3 6 2-4 4 6', 'odrun.1': 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 10h8M8 14h8',
  'odrun.2': 'M3 12h9M3 7h6M3 17h6M12 5l8 7-8 7z', 'odrun.3': 'M4 4v16M20 4v16M4 8h16M7 13c2-2 3 2 5 0s3 2 5 0M7 18c2-2 3 2 5 0s3 2 5 0',
  // --- Sefa
  'sefa.p': 'M12 2v5l-3 3 4 3-3 4 2 5M5 6l3 2M19 7l-4 3M5 17l4-2', 'sefa.0': 'M4 20L13 4l3 8zM16 12l4 1M15 15l4 3M12 17l2 4', 'sefa.1': 'M4 20h16M6 20c0-4 2-5 2-9 3 2 3 4 4 6 1-3 3-5 2-9 4 3 4 8 4 12',
  'sefa.2': 'M12 3v18M4 7l5-2v14l-5-2zM15 5l5 2v10l-5 2', 'sefa.3': 'M12 2l4 6v13H8V8zM12 8v13M8 13h8M4 21V13l4-3M20 21V13l-4-3',
  // --- Wick
  'wick.p': 'M6 18a5 5 0 1 0 8-6l3-5M17 7l2-3M19 9l2 0M15 5l-1-2', 'wick.0': 'M3 12h12M15 7l6 5-6 5 2-5zM5 8h6M5 16h6', 'wick.1': 'M10 3h4v4l4 6a6 6 0 1 1-12 0l4-6zM7 14h10',
  'wick.2': 'M4 17h16M7 13l5-8 2 5h5M3 20h6M12 20h8', 'wick.3': 'M12 2c4 3 4 8 4 13H8C8 10 8 5 12 2zM8 12l-4 5h4M16 12l4 5h-4M10 18l2 4 2-4',
  // --- Nerrin
  'nerrin.p': 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 15c1 2 3 2 4 2', 'nerrin.0': 'M4 20L17 7M12 6l7-1-1 7M5 12l3 0M12 19v-3', 'nerrin.1': 'M12 12m-3 0a3 3 0 1 0 6 0 6 6 0 1 0-12 0 9 9 0 1 0 18 0',
  'nerrin.2': 'M3 21L16 8M16 8l1-5 4 4zM14 10l-4-1M15 11l1 4', 'nerrin.3': 'M4 8c3-3 5 3 8 0s5 3 8 0M12 10v8M8 15l4 5 4-5',
  // --- Iola
  'iola.p': 'M12 9v6M8 7a7 7 0 0 0 0 10M16 7a7 7 0 0 1 0 10M5 4a11 11 0 0 0 0 16M19 4a11 11 0 0 1 0 16', 'iola.0': 'M6 17c2-2 2-4 2-7a4 4 0 0 1 8 0c0 3 0 5 2 7zM12 17v3M12 6V3', 'iola.1': 'M4 9v6h4l5 4V5L8 9zM17 9l4 6M21 9l-4 6',
  'iola.2': 'M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM9 18V6l10-2v12', 'iola.3': 'M7 13c1-2 1-3 1-5a4 4 0 0 1 8 0c0 2 0 3 1 5zM3 17c3-2 4 2 7 0s4 2 7 0 3 0 4 0M3 21c3-2 4 2 7 0s4 2 7 0 3 0 4 0',
  // --- shared techniques
  tech0: 'M3 18c2-6 5-6 6-1M9 17c2-8 6-8 7-2M16 15c1-5 4-5 5-1M4 21h2M10 21h2M17 21h2', tech1: 'M12 20C5 15 3 11 5 8s6-2 7 1c1-3 5-4 7-1s0 7-7 12zM12 10v5M9.500 12.500h5',
  // --- items
  broth: 'M4 11h16a8 8 0 0 1-16 0zM9 8c-1-2 1-3 0-5M14 8c-1-2 1-3 0-5M8 20h8', gutter: 'M4 20l5-5M8 14C11 8 15 5 20 4c0 5-4 9-10 12z', candle: 'M9 10h6v10H9zM12 10V8M12 2c2 3 2 4 0 6-2-2-2-3 0-6zM6 20h12',
  cork: 'M7 4l3 2h4l3-2 3 4-3 2v10H7V10L4 8zM12 6v14', charm: 'M12 3a4 4 0 0 1 4 4c0 2-4 4-4 4S8 9 8 7a4 4 0 0 1 4-4zM12 11v3M8 14h8l-1 7H9z', keg: 'M7 3h10c2 6 2 12 0 18H7C5 15 5 9 7 3zM6 8h12M6 16h12',
  twine: 'M12 12m-8 0a8 8 0 1 0 16 0 8 8 0 1 0-16 0M6 8c5 0 9 4 10 11M9 5c5 1 9 5 10 10M5 13c3 0 6 3 6 7', boots: 'M8 3h6v10l6 3v4H8zM8 9h6', waders: 'M6 3h4v12l5 2v3H6zM14 3h4v9M3 21c3-2 4 1 7 0s5 1 11 0',
  harpoon: 'M3 21L18 6M18 6V2l4 4h-4zM14 10l-5 0M14 10v5', hook: 'M14 3v11a5 5 0 1 1-10 0l3 2M14 3a2 2 0 1 0 .100 0M17 14c2 2 2 4 0 5-2-1-2-3 0-5z', winch: 'M12 12m-6 0a6 6 0 1 0 12 0 6 6 0 1 0-12 0M12 3v6M12 15v6M3 12h6M15 12h6M12 12h.010',
  signal: 'M3 8h13v4H9l-2 7H4zM18 6l3-2M18 10h4M18 13l3 2', wasp: 'M9 10h6l1 8H8zM12 10V6M7 7c-3-4-5 0-2 3M17 7c3-4 5 0 2 3M8 14h8M12 18v4', lens: 'M12 3c5 3 5 15 0 18-5-3-5-15 0-18zM3 8l4 1M3 16l4-1M21 8l-4 1M21 16l-4-1M12 7v10',
  tidebook: 'M4 4h7a1 1 0 0 1 1 1v15H5l-1-1zM20 4h-7a1 1 0 0 0-1 1v15h7l1-1zM6 9c1-1 2 1 4 0M14 9c1-1 2 1 4 0M6 13c1-1 2 1 4 0', reef: 'M12 21V9M12 14L6 9V5M12 12l6-5V4M12 17l-5-1-3-4M12 16l5-1 3-4', anchor: 'M12 8v13M12 8a2.500 2.500 0 1 0-.100 0M7 11h10M4 14c0 5 4 7 8 7s8-2 8-7M4 14l-1 3M20 14l1 3',
  hull: 'M3 8h18l-4 11H7zM5 12h14M12 8V3l5 5', icon: 'M9 21l1-7-4-3 3-5a3 3 0 1 1 5 1l3 3-3 4 2 7zM11 4.500h.010',
  // --- interface
  gold: 'M12 12m-8 0a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 7v10M9 9.500h4.500a2 2 0 0 1 0 5H9', gear: 'M12 9a3 3 0 1 0 .100 0M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3', unknown: 'M9 9a3 3 0 1 1 4 3c-1 .500-1 1-1 2M12 18h.010',
};

const NAMESPACE = 'http://www.w3.org/2000/svg';
export function icon(name: string, className = 'icon') {
  const svg = document.createElementNS(NAMESPACE, 'svg'), path = document.createElementNS(NAMESPACE, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', className); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', PATHS[name] ?? PATHS.unknown);
  svg.append(path);
  return svg;
}
export const abilityIcon = (champion: string, slot: number | 'p') => (typeof slot === 'number' && slot > 3 ? icon(`tech${slot - 4}`) : icon(`${champion}.${slot}`));
