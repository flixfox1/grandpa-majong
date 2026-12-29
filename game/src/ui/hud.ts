import type { Claim, HandState, SelfAction } from '../engine/core.js';
import { tileType } from '../engine/tiles.js';
import { nameOf, type Cast } from '../game/cast.js';
import type { ClaimChoice, TurnChoice, Wait } from '../game/match.js';
import { tileName } from '../game/names.js';
import type { Side, Spot } from '../three/people.js';
import type { StampKind } from '../three/presenter.js';
import type { WeatherInfo } from '../weather/service.js';
import { COIN, face, weatherIcon } from './art.js';
import { T, countUp, h, money, sub, tile } from './dom.js';

export interface HudHooks {
  menu(): void; weather(): void; wallet(): void; click(): void;
  /** 玩家点了「提示」 */
  hint(): void;
  stopAuto(): void;
}
const WIND = ['东', '南', '西', '北'];
const STAMP: Record<StampKind, string> = { chi: '吃', pong: '碰', kong: '杠', ankan: '暗杠', kakan: '杠', flower: '补花', ron: '胡', zimo: '自摸', robkong: '抢杠', draw_game: '流局' };
const STAMP_POS: [number, number][] = [[50, 60], [79, 40], [50, 27], [21, 40]], BIG_POS: [number, number][] = [[50, 60], [66, 44], [50, 36], [34, 44]];          // 胡牌的大字往桌子中间放，别挡住赢家的脸和手势

type Pending<R> = { done: (r: R) => void; reject: (e: unknown) => void } | null;

/** 牌局中的界面：银包、三家牌友、天气、操作按钮。字够大、按钮够大、没有时间限制 */
export class Hud {
  readonly root = h('div', { class: 'layer hud' });
  private readonly cash = h('b', { class: 'num' }, '$0');
  private readonly wx = h('button', { class: 'chip wx', 'aria-label': '天气' });
  private readonly bar = h('div', { class: 'actions' });
  private readonly play = h('button', { class: 'btn play hide' });
  private readonly undoBtn = h('button', { class: 'btn side undo' });
  private readonly hintBtn = h('button', { class: 'btn side hint' });
  private readonly waits = h('div', { class: 'waits hide' });
  private readonly prompt = h('div', { class: 'prompt hide' });
  private readonly auto = h('button', { class: 'btn autobar hide' });
  private readonly foes: Partial<Record<number, { box: HTMLElement; name: HTMLElement; cash: HTMLElement; wind: HTMLElement; bubble: HTMLElement; t: number }>> = {};
  private readonly mine = h('span', { class: 'mine' }); private cast!: Cast;
  private turnP: Pending<TurnChoice> = null; private claimP: Pending<ClaimChoice> = null;
  private shown = 0; private promptT = 0;
  /** 当前能不能出牌 */
  get canDiscard(): boolean { return this.turnP !== null; }
  get waiting(): boolean { return this.turnP !== null || this.claimP !== null; }

  constructor(private readonly on: HudHooks) {
    const wallet = h('button', { class: 'chip wallet', 'aria-label': '银包', onclick: () => { on.click(); on.wallet(); } }, this.mine, h('span', {}, this.cash));
    this.wx.onclick = () => { on.click(); on.weather(); };
    const menu = h('button', { class: 'btn menu-btn', onclick: () => { on.click(); on.menu(); } }, h('span', { class: 'bars' }), h('span', { 'data-t': '菜单' }, T('菜单')));
    this.root.append(wallet, h('div', { class: 'top-right' }, this.wx, menu), this.bar, this.play, this.undoBtn, this.hintBtn, this.waits, this.prompt, this.auto);
    for (const s of [1, 2, 3] as const) {
      const name = h('strong'), cash = h('span', { class: 'num' }), wind = h('em'), bubble = h('div', { class: `bubble b-${s}` }), box = h('div', { class: `foe foe-${s}` }, name, wind, cash);
      this.foes[s] = { box, name, cash, wind, bubble, t: 0 }; this.root.append(box, bubble);
    }
    this.undoBtn.onclick = () => { on.click(); this.finish({ type: 'undo' }); };
    this.hintBtn.onclick = () => { on.click(); on.hint(); };
    this.auto.onclick = () => { on.click(); on.stopAuto(); };
    this.relabel();
  }
  relabel(): void {
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach((e) => { e.textContent = T(e.dataset.t!); });
    this.undoBtn.textContent = ''; this.undoBtn.append(h('b', {}, T('悔棋')), h('small')); this.hintBtn.textContent = ''; this.hintBtn.append(h('b', {}, T('提示')), h('small', {}, T('打哪张')));
    if (this.cast) this.setCast(this.cast); this.play.textContent = T('打出'); this.auto.textContent = ''; this.auto.append(T('正在请人代打…'), h('u', {}, T('点这里自己打')));
  }

  // —— 信息 ——
  /** 四个座位上是谁 */
  setCast(c: Cast): void { this.cast = c; for (const s of [1, 2, 3] as const) this.foes[s]!.name.textContent = T(nameOf(c[s])); this.mine.replaceChildren(c[0] === 'me' ? h('i', { class: 'coin', html: COIN }) : face(c[0])); }
  /** 名牌和说话的气泡跟着人走 */
  place(at: Record<Side, Spot>, W: number, rem: number): void {
    const put = (e: HTMLElement, x: number, y: number): void => { e.style.left = `${x}px`; e.style.top = `${y}px`; }, f = this.foes, side = Math.max(at[3].x, 8.2 * rem);
    put(f[3]!.box, side, at[3].y + 15.6 * rem); put(f[1]!.box, W - side, at[1].y + 15.6 * rem); put(f[2]!.box, at[2].x - 9.6 * rem, at[2].y - 0.6 * rem);
    put(f[3]!.bubble, at[3].x + 9 * rem, at[3].y - 5 * rem); put(f[1]!.bubble, at[1].x - 9 * rem, at[1].y - 5 * rem); put(f[2]!.bubble, at[2].x + 8.6 * rem, at[2].y + 1 * rem);
  }
  setMoney(n: number, animate = false): void { if (animate) void countUp(this.cash, this.shown, n, 900, (v) => money(v)); else this.cash.textContent = money(n); this.shown = n; }
  setWeather(w: WeatherInfo): void {
    this.wx.innerHTML = weatherIcon(w.kind, w.night); this.wx.append(h('span', {}, w.temp === null ? T(w.label) : `${w.temp}°`), h('small', {}, w.temp === null ? T(w.city) : `${T(w.city)} ${T(w.label)}`));
  }
  setFoes(opp: number[], dealer: number): void { for (const s of [1, 2, 3]) { const f = this.foes[s]!; f.cash.textContent = money(opp[s - 1]); f.wind.textContent = T(WIND[(s - dealer + 4) % 4]); f.wind.classList.toggle('east', s === dealer); } }
  setTurn(seat: number): void { for (const s of [1, 2, 3]) this.foes[s]!.box.classList.toggle('on', s === seat); }
  bubble(seat: number, text: string, ms = 2600): void {
    const f = this.foes[seat]; if (!f) return; clearTimeout(f.t); f.bubble.textContent = sub(text); f.bubble.classList.add('show'); f.t = window.setTimeout(() => f.bubble.classList.remove('show'), ms);
  }
  say(text: string, ms = 2600): void { clearTimeout(this.promptT); this.prompt.textContent = text; this.prompt.classList.remove('hide'); this.promptT = window.setTimeout(() => this.prompt.classList.add('hide'), ms); }
  hushPrompt(): void { this.prompt.classList.add('hide'); }
  stamp(kind: StampKind, seat: number): void {
    const big = kind === 'ron' || kind === 'zimo' || kind === 'robkong', [x, y] = kind === 'draw_game' ? [50, 45] : (big ? BIG_POS : STAMP_POS)[seat];
    const e = h('div', { class: `stamp ${kind} ${big ? 'big' : ''}`, style: `left:${x}%;top:${y}%` }, h('span', {}, T(STAMP[kind]))); this.root.append(e); setTimeout(() => e.remove(), big ? 1900 : 1300);
  }
  setWaits(list: Wait[] | null): void {
    this.waits.classList.toggle('hide', !list || !list.length); if (!list?.length) return;
    this.waits.textContent = ''; this.waits.append(h('b', {}, T('听牌')), h('div', {}, ...list.slice(0, 7).map((w) => h('span', { class: w.left ? '' : 'none' }, tile(w.type), h('small', {}, T('剩{n}张', { n: w.left }))))));
  }
  setAuto(on: boolean): void { this.auto.classList.toggle('hide', !on); }

  // —— 等玩家决定 ——
  private finish(r: TurnChoice): void { const p = this.turnP, c = this.claimP; if (r.type === 'undo' && c) { this.clearAsk(); c.done({ type: 'undo' }); return; } if (!p) return; this.clearAsk(); p.done(r); }
  private clearAsk(): void { this.turnP = null; this.claimP = null; this.bar.textContent = ''; this.bar.className = 'actions'; this.play.classList.add('hide'); this.undoBtn.classList.remove('on'); this.hintBtn.classList.remove('on'); this.hushPrompt(); }
  /** 离开牌局时放弃等待 */
  cancel(e: unknown): void { const p = this.turnP, c = this.claimP; this.clearAsk(); p?.reject(e); c?.reject(e); }
  autoNow(): void { const p = this.turnP, c = this.claimP; this.clearAsk(); p?.done({ type: 'auto' }); c?.done({ type: 'auto' }); }
  discard(uid: number): void { this.finish({ type: 'discard', uid }); }

  private ready(canUndo: boolean, undoLeft: number, hint: boolean): void {
    this.undoBtn.classList.toggle('on', canUndo); this.undoBtn.querySelector('small')!.textContent = T('还有{n}次', { n: undoLeft }); this.hintBtn.classList.toggle('on', hint);
  }
  /** 「打出」按钮跟着点起的牌走 */
  showPlay(at: { x: number; y: number } | null, uid = 0): void {
    this.play.classList.toggle('hide', !at || !this.canDiscard); if (!at) return;
    this.play.style.left = `${Math.min(innerWidth - this.play.offsetWidth / 2 - 8, Math.max(this.play.offsetWidth / 2 + 8, at.x))}px`; this.play.style.top = `${at.y}px`; this.play.onclick = () => { this.on.click(); this.discard(uid); };
  }

  askTurn(acts: SelfAction[], canUndo: boolean, undoLeft: number): Promise<TurnChoice> {
    return new Promise((done, reject) => {
      this.turnP = { done, reject }; this.ready(canUndo, undoLeft, true); if (!acts.length) return;
      const zimo = acts.find((a) => a.type === 'zimo'), kongs = acts.filter((a) => a.type !== 'zimo');
      const b: HTMLElement[] = []; if (zimo) b.push(this.act('hu', T('胡'), () => this.finish({ type: 'self', action: zimo })));
      for (const k of kongs) b.push(this.act('kong', T('杠'), () => this.finish({ type: 'self', action: k }), [k.tileType!]));
      b.push(this.act('pass', T('不用'), () => { if (zimo) this.sure(T('自摸了，真的不胡吗？'), b, () => this.hideBar()); else this.hideBar(); }));
      this.ask(zimo ? T('自摸！可以胡了') : T('可以开杠'), null, b, !!zimo);
    });
  }
  private hideBar(): void { this.bar.textContent = ''; this.bar.className = 'actions'; }

  askClaim(hs: HandState, claims: Claim[], canUndo: boolean, undoLeft: number): Promise<ClaimChoice> {
    return new Promise((done, reject) => {
      this.claimP = { done, reject }; this.ready(canUndo, undoLeft, true);
      const end = (c: Claim) => { const p = this.claimP; if (!p) return; this.clearAsk(); p.done({ type: 'claim', claim: c }); };
      const by = (t: Claim['type']) => claims.filter((c) => c.type === t), b: HTMLElement[] = [], type = tileType(hs.lastDiscard!.uid), hu = by('hu')[0];
      if (hu) b.push(this.act('hu', T('胡'), () => end(hu)));
      for (const c of by('kong')) b.push(this.act('kong', T('杠'), () => end(c)));
      for (const c of by('pong')) b.push(this.act('pong', T('碰'), () => end(c)));
      const chi = by('chi'); for (const c of chi) b.push(this.act('chi', T('吃'), () => end(c), [...c.combo!, type].sort((x, y) => x - y)));
      b.push(this.act('pass', T('过'), () => { if (hu) this.sure(T('可以胡，真的不要吗？'), b, () => end({ type: 'pass' })); else end({ type: 'pass' }); }));
      const who = T(nameOf(this.cast[hs.lastDiscard!.seat as Side])); this.ask(hs.lastDiscard!.isKakan ? T('{who}加杠', { who }) : T('{who}打出', { who }), type, b, !!hu);
    });
  }
  private act(cls: string, label: string, fn: () => void, tiles?: number[]): HTMLElement {
    return h('button', { class: `btn act ${cls} ${tiles && tiles.length > 1 ? 'wide' : ''}`, onclick: () => { this.on.click(); fn(); } }, h('b', {}, label), tiles ? h('span', { class: 'mini' }, ...tiles.map((t) => tile(t))) : null);
  }
  private ask(title: string, type: number | null, btns: HTMLElement[], hot: boolean): void {
    this.bar.textContent = ''; this.bar.className = `actions show ${hot ? 'hot' : ''}`; this.bar.append(h('div', { class: 'ask' }, h('span', {}, title), type === null ? null : tile(type), type === null ? null : h('span', {}, T(tileName(type)))), h('div', { class: 'row' }, ...btns));
  }
  /** 有得胡却点了「过」：再确认一次，免得手误 */
  private sure(title: string, back: HTMLElement[], yes: () => void): void {
    const old = [...this.bar.childNodes]; this.bar.textContent = '';
    this.bar.append(h('div', { class: 'ask' }, h('span', {}, title)), h('div', { class: 'row' }, back[0], h('button', { class: 'btn act pass wide', onclick: () => { this.on.click(); yes(); } }, h('b', {}, T('真的不胡'))), h('button', { class: 'btn act pass wide', onclick: () => { this.on.click(); this.bar.textContent = ''; this.bar.append(...old); old.forEach((o) => { if ((o as HTMLElement).className === 'row') (o as HTMLElement).prepend(back[0]); }); } }, h('b', {}, T('返回')))));
  }
  /** 提示：把建议的那个按钮圈出来 */
  recommend(type: Claim['type']): void { const cls = type === 'hu' ? 'hu' : type; this.bar.querySelectorAll('.act').forEach((b) => b.classList.toggle('rec', b.classList.contains(cls))); }
}
