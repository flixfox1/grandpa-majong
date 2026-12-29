import { TC, T2S } from './i18n.gen.js';

export type Lang = 'sc' | 'tc';
let lang: Lang = 'sc';
export function setLang(l: Lang): void { lang = l; document.documentElement.lang = l === 'tc' ? 'zh-Hant-HK' : 'zh-Hans'; }
export function isTrad(): boolean { return lang === 'tc'; }

/** 界面文字：源码写简体，切到繁体时查表（表由 tools/gen_i18n.py 生成） */
export function T(s: string, vars?: Record<string, string | number>): string {
  let r = lang === 'tc' ? TC[s] ?? s : s;
  if (vars) for (const [k, v] of Object.entries(vars)) r = r.replaceAll(`{${k}}`, String(v));
  return r;
}
/** 配音字幕本来是繁体粤语；简体界面下逐字转换 */
export function sub(s: string): string { return lang === 'tc' ? s : [...s].map((c) => T2S[c] ?? c).join(''); }

export function money(n: number, sign = false): string { const a = Math.abs(Math.round(n)).toLocaleString('en-US'); return (n < 0 ? '−' : sign && n > 0 ? '+' : '') + '$' + a; }

type Kid = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: { class?: string; html?: string; onclick?: (e: MouseEvent) => void; [k: string]: unknown } = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = String(v); else if (k === 'html') e.innerHTML = String(v); else if (k === 'style') e.setAttribute('style', String(v)); else if (k === 'onclick') e.addEventListener('click', v as EventListener); else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}

/** 牌面小图：与 3D 牌共用同一张贴图 */
export function tile(type: number, cls = ''): HTMLElement {
  return h('span', { class: `tile ${cls}`, role: 'img', style: `--x:${((type % 8) / 7) * 100}%;--y:${(Math.floor(type / 8) / 5) * 100}%` });
}
export function wait(ms: number): Promise<void> { return new Promise((r) => setTimeout(r, ms)); }

/** 数字滚动 */
export function countUp(e: HTMLElement, from: number, to: number, ms: number, fmt: (n: number) => string): Promise<void> {
  return new Promise((done) => {
    const t0 = performance.now(), step = () => { const k = Math.min(1, (performance.now() - t0) / ms), v = from + (to - from) * (1 - (1 - k) ** 3); e.textContent = fmt(k >= 1 ? to : Math.round(v)); if (k < 1) requestAnimationFrame(step); else done(); }; step();
  });
}
