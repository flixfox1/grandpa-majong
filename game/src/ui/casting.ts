import { EXTRAS, PEOPLE, ROSTER, SEAT_NAME, STYLE_NAME, nameOf, shuffleFoes, swapIn, type Cast, type PersonId, type Seat } from '../game/cast.js';
import { face } from './art.js';
import { T, h } from './dom.js';

export interface CastingHooks {
  click(): void;
  /** 台前换成这一位；chosen 表示是刚刚点选的，会打个招呼 */
  show(id: PersonId | 'me', chosen: boolean): void;
  changed(cast: Cast): void;
  close(): void;
}
/** 从左到右照着牌桌的样子排：我、左边、对面、右边 */
const ORDER: Seat[] = [0, 3, 2, 1];

/** 换人画面：上面选座位，右边点一张脸，台前的 3D 公仔马上换成那一位 */
export class Casting {
  readonly root = h('div', { class: 'layer cast' });
  open = false;
  private seat: Seat = 3; private cast!: Cast;
  private readonly seats = h('nav', { class: 'seats' }); private readonly who = h('div', { class: 'who-card' }); private readonly tip = h('small'); private readonly grid = h('div', { class: 'picks' }); private readonly title = h('h2'); private readonly foot = h('div', { class: 'row' });
  constructor(private readonly on: CastingHooks) { this.root.append(this.seats, this.who, h('section', { class: 'picker', role: 'dialog' }, h('header', {}, this.title, this.tip), this.grid, this.foot)); }

  start(cast: Cast, seat: Seat): void { this.cast = [...cast]; this.seat = seat; this.open = true; this.draw(); this.on.show(cast[seat], false); }
  close(): void { if (!this.open) return; this.open = false; this.on.close(); }

  /** 点了台前的公仔：打个招呼 */
  hello(): void { this.on.show(this.cast[this.seat], true); }
  private go(seat: Seat): void { this.seat = seat; this.draw(); this.on.show(this.cast[seat], false); }
  private put(c: Cast): void { const same = c.every((x, i) => x === this.cast[i]); this.cast = c; if (!same) this.on.changed([...c]); this.draw(); this.on.show(c[this.seat], true); }

  private draw(): void {
    const c = this.cast, s = this.seat, tap = (f: () => void) => () => { this.on.click(); f(); }, id = c[s], label = (x: PersonId | 'me') => T(x === 'me' ? '我自己' : nameOf(x));
    this.seats.replaceChildren(...ORDER.map((k) => h('button', { class: k === s ? 'on' : '', 'aria-pressed': String(k === s), onclick: tap(() => this.go(k)) }, face(c[k]), h('span', {}, h('small', {}, T(SEAT_NAME[k])), h('b', {}, label(c[k]))))));
    this.title.textContent = T(s === 0 ? '换人' : '换对战人'); this.tip.textContent = s === 0 ? T('你想扮成谁？点一下就换') : T('点一张脸，就坐到{seat}', { seat: T(SEAT_NAME[s]) });
    const cell = (x: PersonId | 'me') => { const at = c.indexOf(x), here = at === s; return h('button', { class: here ? 'on' : '', 'aria-pressed': String(here), onclick: tap(() => this.put(swapIn(c, s, x))) }, face(x), h('b', {}, label(x)), at >= 0 && !here ? h('em', {}, T(SEAT_NAME[at])) : null); };
    const part = (extra: boolean) => ROSTER.filter((x) => EXTRAS.includes(x) === extra).map(cell); this.grid.replaceChildren(...(s === 0 ? [cell('me')] : []), ...part(false), h('hr'), ...part(true));
    this.foot.replaceChildren(h('button', { class: 'btn', onclick: tap(() => { if (this.seat === 0) this.seat = 3; this.put(shuffleFoes(c)); }) }, T('随机换对手')), h('button', { class: 'btn red', onclick: tap(() => this.close()) }, T('坐好了')));
    this.who.replaceChildren(h('b', {}, label(id)), h('span', {}, id === 'me' ? T('不扮别人，就用自己') : s === 0 ? T('吃碰胡都用{name}的声音', { name: label(id) }) : T(STYLE_NAME[PEOPLE[id].style])), ...(id === 'me' ? [] : [h('button', { class: 'btn', onclick: tap(() => this.hello()) }, T('打个招呼'))]));
  }
  relabel(): void { if (this.open) this.draw(); }
}
