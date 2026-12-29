import type { PersonId } from '../game/cast.js';
import { assetUrl } from '../three/assets.js';
import { h } from './dom.js';

const ME = `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><radialGradient id="bg-me" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#e4574a"/><stop offset="1" stop-color="#8f1d18"/></radialGradient></defs><rect width="200" height="200" fill="url(#bg-me)"/><g stroke="#ffd98a" stroke-opacity=".5" stroke-width="4" fill="none"><circle cx="100" cy="100" r="80"/><circle cx="100" cy="100" r="70"/></g><g stroke="#ffd98a" stroke-opacity=".34" stroke-width="4" fill="none" stroke-linecap="round"><path d="M34 128c10-12 24-6 22 6-2 8-12 8-14 2M166 72c-10 12-24 6-22-6 2-8 12-8 14-2"/></g><text x="100" y="138" font-size="104" font-weight="700" text-anchor="middle" fill="#ffe9b8" font-family="'Yueyun Title','HarmonyOS Sans SC',serif">我</text></svg>`;

/** 每个人的头像底色 */
const TINT: Record<PersonId, [string, string]> = { xia: ['#d5ecf2', '#5f9db4'], hong: ['#fdeac2', '#d9a04a'], cai: ['#dfe6fb', '#7488c8'], zhi: ['#efe2c8', '#a98852'], qiong: ['#fbdde3', '#cf7f93'], zhen: ['#dff0d6', '#79a763'], min: ['#ecdff8', '#9a7cc0'], fuk: ['#cfe6dc', '#5f9486'], choi: ['#ffe1d6', '#d9776c'], ming: ['#d6ecfb', '#5b93c4'] };
/** 头像：牌友是 3D 公仔的定妆照（tools/people/view.mjs faces 生成），vee 是举 V 字手的那张；「我自己」是一方红印 */
export function face(id: PersonId | 'me', vee = false): HTMLElement {
  return id === 'me' ? h('i', { class: 'face', html: ME }) : h('i', { class: 'face', style: `background:radial-gradient(circle at 50% 32%,${TINT[id][0]},${TINT[id][1]})` }, h('img', { src: assetUrl(`faces/${id}${vee ? '_v' : ''}.webp`), alt: '', draggable: 'false' }));
}

const sun = (x: number, y: number, r: number) => `<g transform="translate(${x} ${y})">${Array.from({ length: 8 }, (_, i) => `<rect x="${-r * 0.1}" y="${-r * 1.75}" width="${r * 0.2}" height="${r * 0.42}" rx="${r * 0.1}" fill="#ffb52e" transform="rotate(${i * 45})"/>`).join('')}<circle r="${r}" fill="#ffc93c"/><circle r="${r * 0.72}" cx="${-r * 0.12}" cy="${-r * 0.12}" fill="#ffdf7a"/></g>`;
const moon = (x: number, y: number, r: number) => `<path transform="translate(${x} ${y})" d="M${r * 0.35} ${-r * 0.92}A${r} ${r} 0 1 0 ${r * 0.92} ${r * 0.35}A${r * 0.8} ${r * 0.8} 0 1 1 ${r * 0.35} ${-r * 0.92}z" fill="#ffe59a"/>`;
const cloud = (x: number, y: number, k: number, c = '#f4f7fa') => `<g transform="translate(${x} ${y}) scale(${k})" fill="${c}"><circle cx="16" cy="22" r="12"/><circle cx="32" cy="15" r="15"/><circle cx="47" cy="23" r="11"/><rect x="14" y="20" width="35" height="14" rx="7"/></g>`;
const drops = (n: number, c = '#7cc4ff') => Array.from({ length: n }, (_, i) => `<path d="M${17 + i * (32 / Math.max(1, n - 1))} 45l-3 10" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`).join('');
const svg = (s: string) => `<svg viewBox="0 0 64 64" aria-hidden="true">${s}</svg>`;
export function weatherIcon(kind: string, night: boolean): string {
  const orb = night ? moon : sun;
  switch (kind) {
    case 'clear': return svg(orb(32, 32, night ? 21 : 15));
    case 'cloud': return svg(orb(23, 22, night ? 14 : 11) + cloud(8, 18, 0.95));
    case 'overcast': return svg(cloud(14, 6, 0.8, '#aab7c4') + cloud(3, 18, 0.95, '#e3eaf0'));
    case 'fog': return svg(cloud(3, 6, 0.95, '#dfe6ec') + '<g stroke="#c4d0da" stroke-width="4.500" stroke-linecap="round"><path d="M10 46h44M16 55h34"/></g>');
    case 'drizzle': return svg(cloud(3, 6, 0.95) + drops(2));
    case 'rain': return svg(cloud(3, 6, 0.95, '#dbe4ec') + drops(3));
    case 'heavy': return svg(cloud(3, 6, 0.95, '#aebccb') + drops(5, '#59b0ff'));
    case 'thunder': return svg(cloud(3, 5, 0.95, '#a5b1c4') + '<path d="M35 34L24 49h8l-4 12 14-17h-8l5-10z" fill="#ffd23e"/>');
    case 'snow': return svg(cloud(3, 6, 0.95) + '<g fill="#bfe2ff"><circle cx="18" cy="48" r="3.500"/><circle cx="32" cy="54" r="3.500"/><circle cx="46" cy="48" r="3.500"/></g>');
    default: return svg(orb(32, 32, 15));
  }
}

export const COIN = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="coin-g" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#ffeaa0"/><stop offset=".55" stop-color="#f2b933"/><stop offset="1" stop-color="#b77812"/></radialGradient></defs><path fill-rule="evenodd" d="M32 3a29 29 0 1 1 0 58 29 29 0 0 1 0-58zM23 23v18h18V23z" fill="url(#coin-g)"/><circle cx="32" cy="32" r="24.500" fill="none" stroke="#9a6410" stroke-width="2.200"/><rect x="21.500" y="21.500" width="21" height="21" fill="none" stroke="#9a6410" stroke-width="2.200"/></svg>';
