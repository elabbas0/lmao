type Child = Node | string | number | null | undefined | false | Child[];
type Props = { class?: string; style?: Record<string, string>; [key: string]: any };

/** Tiny element builder: h('button.big', { onclick }, 'Play'). Text is always inserted as text, never HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name);
  if (classes.length) el.className = classes.join(' ');
  for (const [key, value] of Object.entries(props ?? {})) {
    if (key === 'class') el.className = `${el.className} ${value}`.trim();
    else if (key === 'style') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, String(v));
    else if (key.includes('-') || key === 'role' || key === 'for') el.setAttribute(key, value);
    else (el as any)[key] = value;
  }
  append(el, children);
  return el as HTMLElementTagNameMap[K];
}
function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else if (c !== null && c !== undefined && c !== false) el.appendChild(document.createTextNode(String(c)));
  }
}
/** Only touch the DOM when something changed. */
export function setText(el: Element, text: string | number) { const s = String(text); if (el.textContent !== s) el.textContent = s; }
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
