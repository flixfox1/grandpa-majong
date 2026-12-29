import { TABLES, type Level } from '../game/config.js';
import type { Profile } from '../game/profile.js';
import type { WeatherInfo } from '../weather/service.js';
import { COIN, weatherIcon } from './art.js';
import { T, h, money, sub } from './dom.js';

export interface MenuHooks {
  click(): void; start(): void; resume(): void; tables(): void; teach(): void; fans(): void; ledger(): void; settings(): void; weather(): void; exit(): void;
}
export const LEVEL_NAME: Record<Level, string> = { easy: '轻松', mid: '普通', hard: '高手' };

const ico = (d: string) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  teach: ico('<path d="M24 12c-5-4-11-5-18-4v28c7-1 13 0 18 4 5-4 11-5 18-4V8c-7-1-13 0-18 4zM24 12v28"/>'),
  fans: ico('<rect x="7" y="6" width="34" height="36" rx="5"/><path d="M15 16h18M15 24h18M15 32h10"/>'),
  ledger: ico('<path d="M11 6h24a4 4 0 0 1 4 4v32H15a4 4 0 0 1-4-4zM11 38a4 4 0 0 1 4-4h24"/><path d="M20 15h10M20 23h10"/>'),
  settings: ico('<path d="M8 14h20M36 14h4M8 34h4M20 34h20"/><circle cx="32" cy="14" r="4.500"/><circle cx="16" cy="34" r="4.500"/>'),
};

/** 主菜单：左边是园林和牌桌，右边一列大按钮；最大的那个就是「开始对局」 */
export class Menu {
  readonly root = h('div', { class: 'layer menu' });
  private readonly cash = h('b', { class: 'num' });
  private readonly wx = h('button', { class: 'chip wx', 'aria-label': '天气' });
  private readonly hello = h('p', { class: 'hello' });
  private readonly col = h('div', { class: 'col' });
  constructor(private readonly on: MenuHooks) {
    const tap = (f: () => void) => () => { on.click(); f(); };
    this.wx.onclick = tap(on.weather);
    this.root.append(h('button', { class: 'chip wallet', 'aria-label': '银包', onclick: tap(on.ledger) }, h('i', { class: 'coin', html: COIN }), h('span', {}, this.cash)), h('div', { class: 'top-right' }, this.wx), this.col);
  }
  /** 按存档内容重画（余额、上次坐的台、有没有没打完的牌） */
  draw(p: Profile, canExit: boolean): void {
    const on = this.on, tap = (f: () => void) => () => { on.click(); f(); }, t = TABLES[p.settings.table], live = !!p.live && !!p.session;
    this.cash.textContent = money(p.money); this.col.textContent = '';
    const small = (icon: string, label: string, f: () => void) => h('button', { class: 'btn tool', onclick: tap(f) }, h('i', { html: icon }), h('span', {}, T(label)));
    this.col.append(this.hello);
    if (live) this.col.append(h('button', { class: 'btn red huge resume', onclick: tap(on.resume) }, h('b', {}, T('继续上局')), h('small', {}, T('上次的牌还没打完'))));
    this.col.append(h('button', { class: `btn ${live ? 'second start' : 'red huge start'}`, onclick: tap(on.start) }, h('b', {}, live ? T('重新开局') : T('开始对局'))),
      h('button', { class: 'btn seat', onclick: tap(on.tables) }, h('span', {}, T('{a} · 底{b} · {c}', { a: T(t.name), b: money(t.base), c: T(LEVEL_NAME[p.settings.level]) })), h('u', {}, T('换台'))),
      h('div', { class: 'tools' }, small(ICON.teach, '学打牌', on.teach), small(ICON.fans, '番数表', on.fans), small(ICON.ledger, '我的账簿', on.ledger), small(ICON.settings, '设置', on.settings)));
    if (canExit) this.col.append(h('button', { class: 'btn quiet', onclick: tap(on.exit) }, T('离开游戏')));
  }
  greet(text: string): void { this.hello.textContent = sub(text); this.hello.classList.remove('in'); void this.hello.offsetWidth; this.hello.classList.add('in'); }
  setWeather(w: WeatherInfo): void { this.wx.innerHTML = weatherIcon(w.kind, w.night); this.wx.append(h('span', {}, w.temp === null ? T(w.label) : `${w.temp}°`), h('small', {}, w.temp === null ? T(w.city) : `${T(w.city)} ${T(w.label)}`)); }
}
