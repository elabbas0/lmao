export interface Settings { quality: 'auto' | 'high' | 'low'; volume: number; lockCamera: boolean; quickCast: boolean; edgePan: boolean }

const DEFAULTS: Settings = { quality: 'auto', volume: 0.5, lockCamera: true, quickCast: true, edgePan: true };

function load(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('lmao-settings') ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
export const settings = load();
export function saveSettings() { try { localStorage.setItem('lmao-settings', JSON.stringify(settings)); } catch { /* storage may be blocked */ } }
