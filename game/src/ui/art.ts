import type { VoiceId } from '../game/config.js';

const wrap = (id: string, a: string, b: string, inner: string) => `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><radialGradient id="bg-${id}" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient><radialGradient id="sk-${id}" cx="42%" cy="36%" r="70%"><stop offset="0" stop-color="#fbdcbc"/><stop offset=".65" stop-color="#eebd92"/><stop offset="1" stop-color="#d99a6c"/></radialGradient></defs><g><rect width="200" height="200" fill="url(#bg-${id})"/>${inner}</g></svg>`;

const FUK = wrap('fuk', '#cfe6dc', '#5f9486', `
<g stroke="#ffffff" stroke-opacity=".28" stroke-width="3" fill="none"><circle cx="100" cy="82" r="82"/><circle cx="100" cy="82" r="92"/></g>
<path d="M22 212c2-44 30-58 60-62h36c30 4 58 18 60 62z" fill="#40607c"/><path d="M82 148l18 26 18-26 4 6-18 30v32h-8v-32l-18-30z" fill="#2f4a62"/>
<path d="M78 146c6 10 14 18 22 20 8-2 16-10 22-20l6 9c-6 12-18 22-28 24-10-2-22-12-28-24z" fill="#f4efe2"/>
<g fill="#d9b25c"><circle cx="100" cy="188" r="4.5"/></g><path d="M84 128h32v26c-6 8-26 8-32 0z" fill="#dca377"/>
<ellipse cx="52" cy="98" rx="9" ry="14" fill="#e6b084"/><ellipse cx="148" cy="98" rx="9" ry="14" fill="#e6b084"/>
<path d="M54 90C52 50 74 32 100 32s48 18 46 58c0 34-20 60-46 60S54 124 54 90z" fill="url(#sk-fuk)"/>
<path d="M50 96c-6-22 2-40 12-46 0 14-4 26-4 46zM150 96c6-22-2-40-12-46 0 14 4 26 4 46z" fill="#f7f7f4"/><path d="M48 92c-4-14 2-32 12-40-2 12-6 24-6 40zM152 92c4-14-2-32-12-40 2 12 6 24 6 40z" fill="#e3e6e6"/>
<path d="M76 44c10-7 30-9 44-2" stroke="#fff" stroke-opacity=".55" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M78 58c14 3 30 3 44 0M82 66c12 2 24 2 36 0" stroke="#cf8f62" stroke-opacity=".55" stroke-width="2.4" fill="none" stroke-linecap="round"/>
<path d="M64 80c6-8 20-9 27-3l-2 5c-8-4-16-3-24 3zM136 80c-6-8-20-9-27-3l2 5c8-4 16-3 24 3z" fill="#fbfbf8"/>
<path d="M69 96c4-6 14-6 18 0M113 96c4-6 14-6 18 0" stroke="#3a2417" stroke-width="4.4" fill="none" stroke-linecap="round"/>
<g fill="#ffffff" fill-opacity=".16" stroke="#b98a35" stroke-width="3"><circle cx="78" cy="94" r="17"/><circle cx="122" cy="94" r="17"/><path d="M95 92c3-3 7-3 10 0" fill="none"/></g>
<path d="M100 98c-3 8-8 12-4 16 3 2 6 1 8 0" stroke="#c07f52" stroke-width="3.4" fill="none" stroke-linecap="round"/>
<ellipse cx="68" cy="116" rx="10" ry="6" fill="#f08a72" fill-opacity=".38"/><ellipse cx="132" cy="116" rx="10" ry="6" fill="#f08a72" fill-opacity=".38"/>
<path d="M84 128c10 9 22 9 32 0-4 12-10 15-16 15s-12-3-16-15z" fill="#8d2f28"/><path d="M88 130c8 4 16 4 24 0l-2 5c-6 2-14 2-20 0z" fill="#fff"/>
<path d="M74 128c6-10 20-10 26-5 6-5 20-5 26 5-8-2-18-3-26 1-8-4-18-3-26-1z" fill="#fafaf6"/><path d="M90 146c6 3 14 3 20 0-2 12-6 18-10 22-4-4-8-10-10-22z" fill="#f5f5f0"/>`);

const curls = (pts: [number, number, number][], c: string) => pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');
const CHOI = wrap('choi', '#ffe1d6', '#d9776c', `
<g fill="#fff" fill-opacity=".3"><circle cx="30" cy="40" r="9"/><circle cx="172" cy="54" r="12"/><circle cx="24" cy="120" r="7"/><circle cx="180" cy="128" r="8"/></g>
${curls([[62, 62, 26], [138, 62, 26], [50, 90, 24], [150, 90, 24], [52, 120, 22], [148, 120, 22], [82, 42, 26], [118, 42, 26], [100, 36, 26], [62, 142, 16], [138, 142, 16]], '#4a2a20')}
<path d="M18 214c2-42 32-56 62-62h40c30 6 60 20 62 62z" fill="#b8325e"/>
<g fill="#ffd9e4"><circle cx="48" cy="186" r="6"/><circle cx="70" cy="196" r="5"/><circle cx="150" cy="184" r="6"/><circle cx="130" cy="197" r="5"/><circle cx="164" cy="200" r="4"/></g><g fill="#ffcf5a"><circle cx="48" cy="186" r="2.4"/><circle cx="150" cy="184" r="2.4"/></g>
<path d="M76 152l24 34 24-34-8-10H84z" fill="#e9b48a"/><path d="M84 130h32v24c-6 10-26 10-32 0z" fill="#dca377"/>
<path d="M60 92c0-34 18-50 40-50s40 16 40 50c0 32-18 54-40 54S60 124 60 92z" fill="url(#sk-choi)"/>
<path d="M58 92c0-30 14-52 44-52 28 0 42 22 40 50-6-14-16-26-30-32-14 14-36 18-54 34z" fill="#573326"/>${curls([[74, 54, 14], [94, 46, 15], [116, 48, 14], [132, 60, 12], [62, 72, 11]], '#5f382a')}
<path d="M66 82c6-5 14-6 21-3M113 79c7-3 15-2 21 3" stroke="#4a2a20" stroke-width="3.6" fill="none" stroke-linecap="round"/>
<g><ellipse cx="78" cy="96" rx="7.5" ry="8.5" fill="#2b1610"/><ellipse cx="122" cy="96" rx="7.5" ry="8.5" fill="#2b1610"/><circle cx="81" cy="92.500" r="2.800" fill="#fff"/><circle cx="125" cy="92.500" r="2.800" fill="#fff"/></g>
<path d="M66 92c4-8 18-9 24-1l3-3M134 92c-4-8-18-9-24-1l-3-3" stroke="#2b1610" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M100 98c-2 7-5 10-2 13 2 1 4 1 6 0" stroke="#c07f52" stroke-width="3" fill="none" stroke-linecap="round"/>
<ellipse cx="68" cy="113" rx="10" ry="6" fill="#f0606a" fill-opacity=".42"/><ellipse cx="132" cy="113" rx="10" ry="6" fill="#f0606a" fill-opacity=".42"/>
<path d="M80 120c6-3 12-4 20-1 8-3 14-2 20 1-4 14-12 18-20 18s-16-4-20-18z" fill="#c8242f"/><path d="M86 122c8 3 20 3 28 0-2 7-6 8-14 8s-12-1-14-8z" fill="#fff"/>
<g fill="#fdf6e8" stroke="#d8c8a8" stroke-width="1"><circle cx="57" cy="118" r="6"/><circle cx="143" cy="118" r="6"/></g><path d="M82 156c6 14 12 20 18 22 6-2 12-8 18-22" stroke="#e8c98a" stroke-width="2" fill="none"/><ellipse cx="100" cy="181" rx="6" ry="8" fill="#3da06c" stroke="#e8c98a" stroke-width="2"/>
<g transform="translate(142 50)">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-12" rx="8" ry="12" fill="#ff4f5e" transform="rotate(${a})"/>`).join('')}<circle r="6" fill="#ffd45e"/></g>`);

const MING = wrap('ming', '#d6ecfb', '#5b93c4', `
<path d="M0 150l60-60M20 190L150 40M120 210L220 90" stroke="#fff" stroke-opacity=".16" stroke-width="10"/>
<path d="M18 214c2-44 32-58 60-64h44c28 6 58 20 60 64z" fill="#2f8f6b"/><path d="M78 148c4 14 12 22 22 22s18-8 22-22l10 6c-4 20-16 32-32 32s-28-12-32-32z" fill="#24745a"/><path d="M92 176v26M108 176v26" stroke="#f3f3ec" stroke-width="4" stroke-linecap="round"/>
<path d="M84 128h32v26c-6 10-26 10-32 0z" fill="#d99f72"/><ellipse cx="56" cy="98" rx="8" ry="13" fill="#e6b084"/><ellipse cx="144" cy="98" rx="8" ry="13" fill="#e6b084"/>
<path d="M58 88c0-36 18-50 42-50s42 14 42 50c0 34-20 60-42 60S58 122 58 88z" fill="url(#sk-ming)"/>
<path d="M52 92c-6-34 8-64 46-66 40-2 56 26 50 66-4-10-8-18-10-26-8 2-14 0-20-6-4 6-14 8-22 4-4 6-14 10-24 8-8 4-14 10-20 20z" fill="#221c1f"/><path d="M70 44c10-10 30-14 46-8" stroke="#5a5058" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M66 82c6-4 14-5 21-2M113 80c7-3 15-2 21 2" stroke="#221c1f" stroke-width="5" fill="none" stroke-linecap="round"/>
<g><ellipse cx="78" cy="98" rx="6.5" ry="7.500" fill="#221c1f"/><ellipse cx="122" cy="98" rx="6.5" ry="7.500" fill="#221c1f"/><circle cx="80.500" cy="95" r="2.500" fill="#fff"/><circle cx="124.500" cy="95" r="2.500" fill="#fff"/></g>
<g fill="#fff" fill-opacity=".14" stroke="#2a2a30" stroke-width="4"><rect x="60" y="85" width="35" height="27" rx="9"/><rect x="105" y="85" width="35" height="27" rx="9"/><path d="M95 95c3-3 7-3 10 0" fill="none"/></g>
<path d="M100 100c-2 8-6 11-2 14 2 1 4 1 6 0" stroke="#c07f52" stroke-width="3" fill="none" stroke-linecap="round"/>
<ellipse cx="68" cy="120" rx="9" ry="5" fill="#f08a72" fill-opacity=".36"/><ellipse cx="132" cy="120" rx="9" ry="5" fill="#f08a72" fill-opacity=".36"/>
<path d="M80 122c12 6 28 6 40 0-3 14-11 19-20 19s-17-5-20-19z" fill="#8d2f28"/><path d="M83 124c10 4 24 4 34 0l-2 6c-9 3-21 3-30 0z" fill="#fff"/>
<path d="M60 150c-6 10-4 24 2 30M140 150c6 10 4 24-2 30" stroke="#f3f3ec" stroke-width="7" fill="none" stroke-linecap="round"/><rect x="52" y="170" width="17" height="26" rx="8" fill="#33343c"/><rect x="131" y="170" width="17" height="26" rx="8" fill="#33343c"/>`);

const ME = wrap('me', '#e4574a', '#8f1d18', `<g stroke="#ffd98a" stroke-opacity=".5" stroke-width="4" fill="none"><circle cx="100" cy="100" r="80"/><circle cx="100" cy="100" r="70"/></g><g stroke="#ffd98a" stroke-opacity=".34" stroke-width="4" fill="none" stroke-linecap="round"><path d="M34 128c10-12 24-6 22 6-2 8-12 8-14 2M166 72c-10 12-24 6-22-6 2-8 12-8 14-2"/></g><text x="100" y="138" font-size="104" font-weight="700" text-anchor="middle" fill="#ffe9b8" font-family="'Yueyun Title','HarmonyOS Sans SC',serif">我</text>`);

export const AVATAR: Record<VoiceId | 'me', string> = { fuk: FUK, choi: CHOI, ming: MING, narr: ME, me: ME };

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
