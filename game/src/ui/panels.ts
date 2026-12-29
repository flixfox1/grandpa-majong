import type { HandResult, HandState } from '../engine/core.js';
import { sortTiles, tileType } from '../engine/tiles.js';
import { nameOf, type Cast } from '../game/cast.js';
import { BACK, CLOTH, GIFT, TABLES, type Settings } from '../game/config.js';
import { FAN_TABLE, fanName } from '../game/names.js';
import type { LedgerRow, Profile } from '../game/profile.js';
import { CITIES } from '../weather/cities.js';
import { KIND_NAME, TIMES, type WeatherInfo } from '../weather/service.js';
import type { SkyKind } from '../weather/types.js';
import { assetUrl } from '../three/assets.js';
import { COIN, face, weatherIcon } from './art.js';
import { T, countUp, h, money, sub, tile, wait } from './dom.js';

export interface PauseItem { label: string; note?: string; cls?: string; fn: () => void }
export interface PanelHooks { click(): void; say(key: string): void; stopSay(): void }

/** 弹出的大面板：设置、账簿、番数表、教学、天气、结算 */
export class Panels {
  readonly root = h('div', { class: 'layer panels' });
  private stack: { el: HTMLElement; close: () => void; canClose: boolean }[] = [];
  constructor(private readonly on: PanelHooks) {}

  get open(): boolean { return this.stack.length > 0; }
  /** 平板返回手势：关掉最上面的面板；没有可关的返回 false */
  back(): boolean { const t = this.stack.at(-1); if (!t) return false; if (t.canClose) { this.on.click(); t.close(); } return true; }
  closeAll(): void { while (this.stack.length) this.stack.at(-1)!.close(); }

  private show(title: string | null, body: HTMLElement, o: { cls?: string; canClose?: boolean; onClose?: () => void } = {}): () => void {
    const canClose = o.canClose ?? true; let closed = false;
    const close = () => { if (closed) return; closed = true; this.stack = this.stack.filter((s) => s.el !== el); el.classList.add('out'); setTimeout(() => el.remove(), 220); o.onClose?.(); };
    const box = h('section', { class: `panel ${o.cls ?? ''}`, role: 'dialog' }, title ? h('header', {}, h('h2', {}, title), canClose ? h('button', { class: 'btn close', 'aria-label': T('关闭'), onclick: () => { this.on.click(); close(); } }, h('span', {}, T('关闭'))) : null) : null, body);
    const el = h('div', { class: 'shade' }, box); el.addEventListener('pointerdown', (e) => { if (e.target === el && canClose) { this.on.click(); close(); } });
    this.root.append(el); this.stack.push({ el, close, canClose }); return close;
  }

  /** 问一句，返回选了第几个按钮 */
  confirm(title: string, text: string, btns: { label: string; cls?: string }[], back = -1): Promise<number> {
    return new Promise((res) => {
      let r = back; const row = h('div', { class: 'row' }, ...btns.map((b, i) => h('button', { class: `btn big ${b.cls ?? ''}`, onclick: () => { this.on.click(); r = i; close(); } }, b.label)));
      const close = this.show(title, h('div', { class: 'ask-body' }, ...text.split('\n').map((t) => h('p', {}, t)), row), { cls: 'small', canClose: back >= 0, onClose: () => res(r) });
    });
  }

  /** 牌局中的菜单 */
  pause(items: (PauseItem | PauseItem[])[]): void {
    const one = (i: PauseItem) => h('button', { class: `btn big ${i.cls ?? ''}`, onclick: () => { this.on.click(); close(); i.fn(); } }, h('b', {}, i.label), i.note ? h('small', {}, i.note) : null);
    const close = this.show(T('菜单'), h('div', { class: 'pause' }, ...items.map((i) => (Array.isArray(i) ? h('div', { class: 'pair' }, ...i.map(one)) : one(i)))), { cls: 'small' });
  }

  // —— 设置 ——
  settings(s: Settings, changed: (k: keyof Settings) => void, inHand: boolean): void {
    const row = (label: string, note: string, ...c: Node[]) => h('div', { class: 'set' }, h('div', { class: 'lab' }, h('b', {}, label), note ? h('small', {}, note) : null), h('div', { class: 'ctl' }, ...c));
    const pick = <K extends keyof Settings>(k: K, opts: [Settings[K], string][]) => { const g = h('div', { class: 'seg' }); for (const [v, l] of opts) { const b = h('button', { class: s[k] === v ? 'on' : '', onclick: () => { this.on.click(); s[k] = v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); changed(k); } }, l); g.append(b); } return g; };
    const vol = (k: 'voice' | 'music' | 'sfx') => { const dots = h('span', { class: 'dots' }), put = () => { dots.textContent = ''; for (let i = 1; i <= 5; i++) dots.append(h('i', { class: i <= s[k] ? 'on' : '' })); }, by = (d: number) => () => { s[k] = Math.max(0, Math.min(5, s[k] + d)); put(); changed(k); this.on.click(); }; put(); return h('div', { class: 'vol' }, h('button', { class: 'btn sq', 'aria-label': T('小声点'), onclick: by(-1) }, '−'), dots, h('button', { class: 'btn sq', 'aria-label': T('大声点'), onclick: by(1) }, '+')); };
    const swatch = <K extends 'cloth' | 'back'>(k: K, map: Record<string, string>) => { const g = h('div', { class: 'seg swatch' }); for (const [v, c] of Object.entries(map)) { const b = h('button', { class: s[k] === v ? 'on' : '', style: `--c:${c}`, 'aria-label': v, onclick: () => { this.on.click(); (s[k] as string) = v; g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); changed(k); } }); g.append(b); } return g; };
    const onOff = (k: 'callTiles' | 'rest' | 'chiPrompt') => pick(k, [[true, T('开')], [false, T('关')]]);
    const tabs: [string, () => Node[]][] = [
      [T('常用'), () => [
        row(T('打牌方法'), T('点两下比较稳，不怕手误'), pick('tap', [['double', T('点两下打出')], ['single', T('点一下打出')]])),
        row(T('打牌快慢'), '', pick('speed', [['slow', T('慢')], ['mid', T('适中')], ['fast', T('快')]])),
        row(T('电脑水平'), inHand ? T('下一张牌起生效') : '', pick('level', [['easy', T('轻松')], ['mid', T('普通')], ['hard', T('高手')]])),
        row(T('提醒吃牌'), T('关掉就只提醒碰、杠、胡'), onOff('chiPrompt')), row(T('休息提醒'), T('玩满一小时提醒起身走走'), onOff('rest')),
        row(T('文字'), '', pick('lang', [['sc', '简体'], ['tc', '繁體']])),
      ]],
      [T('画面'), () => [
        row(T('牌的大小'), T('牌大一点，还是多看风景'), pick('view', [['big', T('牌大')], ['view', T('风景多')]])),
        row(T('桌布颜色'), '', swatch('cloth', CLOTH)), row(T('牌背颜色'), '', swatch('back', BACK)),
        row(T('别家的牌'), T('全部朝向自己，不用歪头看'), pick('upright', [[true, T('朝向我')], [false, T('按座位')]])),
        row(T('画质'), T('平板发热或卡顿就调低'), pick('quality', [['auto', T('自动')], ['high', T('高')], ['mid', T('中')], ['low', T('低')]])),
      ]],
      [T('声音'), () => [
        row(T('人声'), T('粤语报牌和讲解'), vol('voice')), row(T('音乐'), '', vol('music')), row(T('打牌声'), T('打牌、碰杠胡、雨声'), vol('sfx')),
        row(T('报牌名'), T('打出每张牌都读出来'), onOff('callTiles')),
      ]],
      [T('规则'), () => [
        inHand ? h('p', { class: 'note' }, T('改了规则，从下一局开始算')) : h('p', { class: 'note' }, T('默认是鸡胡可以胡、八番封顶，最容易赢')),
        row(T('几番起胡'), T('零番就是鸡胡也能胡'), pick('minFan', [[0, T('零番')], [1, T('一番')], [3, T('三番')]])),
        row(T('最多算几番'), '', pick('maxFan', [[8, T('八番')], [10, T('十番')], [13, T('十三番')]])),
        row(T('放炮怎么赔'), T('全铳：放炮的一个人赔；半铳：三家分'), pick('pay', [['full', T('全铳')], ['half', T('半铳')]])),
        row(T('花牌'), '', pick('flowers', [[true, T('有花')], [false, T('没有花')]])),
      ]],
      [T('关于'), () => [h('div', { class: 'about' },
        h('div', { class: 'app' }, h('img', { src: assetUrl('icon.png'), alt: '' }), h('div', {}, h('b', {}, T('粤韵雀局')), h('small', {}, T('版本 1.0.0')))),
        ...['单机游戏，不用登录，没有广告；牌局和银包都存在这台平板上。', '这里的钱只是游戏积分，不能兑换真钱。', '粤语配音由电脑合成。福伯、彩姐、阿明是虚构人物；其他牌友是照着亲友做的公仔，声音和打法都不是本人的。', '天气资料来自 Open-Meteo.com，备用来源是挪威气象局（MET Norway）。'].map((t) => h('p', {}, T(t))),
        h('button', { class: 'btn', onclick: () => { this.on.click(); void this.credits(); } }, T('素材与开源鸣谢')))]],
    ];
    const body = h('div', { class: 'list' }), bar = h('nav', { class: 'tabs' });
    const go = (i: number) => { bar.childNodes.forEach((c, j) => (c as HTMLElement).classList.toggle('on', i === j)); body.textContent = ''; body.append(...tabs[i][1]()); body.scrollTop = 0; };
    tabs.forEach(([l], i) => bar.append(h('button', { onclick: () => { this.on.click(); go(i); } }, l))); go(0);
    this.show(T('设置'), h('div', { class: 'tabbed' }, bar, body), { cls: 'large' });
  }

  private async credits(): Promise<void> {
    const text = await fetch(assetUrl('licenses.txt')).then((r) => (r.ok ? r.text() : '')).catch(() => ''); this.show(T('素材与开源鸣谢'), h('div', { class: 'list' }, h('pre', { class: 'credits' }, text || 'peterkuo/hongkong-mahjong (MIT) · three.js (MIT) · Ce/Est1al · Poly Haven (CC0) · LXGW WenKai (OFL) · Freesound (CC0) · FluidR3 (MIT) · Koelony Pica (Apache-2.0) · Open-Meteo.com')), { cls: 'large' });
  }

  // —— 天气 ——
  weather(s: Settings, now: WeatherInfo, act: { changed(): Promise<boolean>; locate(): Promise<string>; retry(): Promise<boolean> }, note = ''): void {
    const body = h('div', { class: 'list' }), w = s.weather; let msg = note;
    const draw = () => {
      const info = this.nowInfo ?? now, y = body.scrollTop, src = info.source === 'live' ? T('跟着本地天气走') : info.source === 'clock' ? T('暂时没连上网，先按时间显示白天黑夜') : T('自己选的天气'); body.textContent = '';
      body.append(h('div', { class: 'wx-now' }, h('i', { html: weatherIcon(info.kind, info.night) }), h('div', {}, h('b', {}, `${T(info.city)} ${T(info.label)}${info.temp === null ? '' : ` ${info.temp}°`}`), h('small', {}, msg || src)), info.source === 'clock' && !msg ? h('button', { class: 'btn', onclick: () => { this.on.click(); void load(act.retry(), T('还是连不上，稍后会自动再试')); } }, T('再试一次')) : null));
      const seg = (cur: string, opts: [string, string][], set: (v: string) => void, cls = '') => h('div', { class: `seg wrap ${cls}` }, ...opts.map(([v, l]) => h('button', { class: v === cur ? 'on' : '', onclick: () => { this.on.click(); set(v); void load(act.changed()); } }, l)));
      body.append(h('div', { class: 'set' }, h('div', { class: 'lab' }, h('b', {}, T('游戏里的天气'))), h('div', { class: 'ctl' }, seg(w.mode, [['auto', T('跟随本地')], ['manual', T('自己选')]], (v) => { w.mode = v as 'auto' | 'manual'; }))));
      if (w.mode === 'auto') body.append(h('h3', {}, T('我在哪里')), h('div', { class: 'seg wrap cities' }, h('button', { class: w.city === 'gps' ? 'on' : '', onclick: async () => { this.on.click(); msg = T('正在找你在哪里…'); draw(); msg = await act.locate(); draw(); } }, T('自动定位')), ...CITIES.map((c) => h('button', { class: w.city === c.id || (w.city === 'auto' && info.city === c.name) ? 'on' : '', onclick: () => { this.on.click(); w.city = c.id; void load(act.changed()); } }, T(c.name)))), h('p', { class: 'note' }, T('只用城市或大概位置查天气，不会记下你的住址')));
      else body.append(h('h3', {}, T('天气')), seg(w.kind, (Object.keys(KIND_NAME) as SkyKind[]).map((k) => [k, T(KIND_NAME[k])]), (v) => { w.kind = v; }), h('h3', {}, T('时间')), seg(w.time, Object.entries(TIMES).map(([k, v]) => [k, T(v)]), (v) => { w.time = v; })); body.scrollTop = y;
    };
    /** 等网络的时候说「正在连接」，连不上再说连不上 */
    const load = async (job: Promise<boolean>, fail = '') => { msg = w.mode === 'auto' && this.nowInfo?.source !== 'live' ? T('正在连接…') : ''; draw(); const ok = await job; msg = ok || w.mode === 'manual' ? '' : fail; draw(); };
    this.nowInfo = now; draw(); this.redraw = draw; this.show(T('天气'), body, { cls: 'large', onClose: () => { this.redraw = null; } });
  }
  private nowInfo: WeatherInfo | null = null; private redraw: (() => void) | null = null;
  /** 天气有变化：开着的天气面板跟着更新 */
  weatherNow(w: WeatherInfo): void { this.nowInfo = w; this.redraw?.(); }

  // —— 番数表 ——
  fans(maxFan: number): void {
    const body = h('div', { class: 'list fans' }, h('p', { class: 'note' }, T('每多一番，赢的钱就翻一倍；最多算{n}番', { n: maxFan })), ...FAN_TABLE.map((f) => h('div', { class: 'fan' }, h('b', { class: 'n' }, T(f.name)), h('span', { class: 'f' }, T('{n}番', { n: Math.min(Number(f.fan), maxFan) })), h('div', {}, h('p', {}, T(f.note)), f.ex.length ? h('div', { class: 'tiles' }, ...f.ex.map((t) => tile(t))) : null))));
    this.show(T('番数表'), body, { cls: 'large' });
  }

  // —— 账簿 ——
  ledger(p: Profile): void {
    const st = p.stats, label: Record<LedgerRow['kind'], string> = { zimo: '自摸', ron: '胡牌', lose: '放炮或被自摸', none: '别家胡，没输钱', draw: '流局', gift: '财神派利是' };
    const day = (t: number) => { const d = new Date(t), n = new Date(), same = d.toDateString() === n.toDateString(), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return same ? `${T('今天')} ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`; };
    const rows = p.ledger.map((r) => h('div', { class: `led ${r.delta > 0 ? 'plus' : r.delta < 0 ? 'minus' : ''}` }, h('span', { class: 't' }, day(r.t)), h('span', { class: 'k' }, T(label[r.kind]), r.keys.length && (r.kind === 'zimo' || r.kind === 'ron') ? h('small', {}, r.keys.slice(0, 4).map((k) => T(fanName(k))).join('、') + ` · ${T('{n}番', { n: r.fan })}`) : null), h('b', { class: 'num d' }, r.delta === 0 ? '$0' : money(r.delta, true)), h('span', { class: 'num b' }, money(r.bal))));
    this.show(T('我的账簿'), h('div', { class: 'list' }, h('div', { class: 'purse' }, h('i', { class: 'coin', html: COIN }), h('div', {}, h('small', {}, T('银包里现在有')), h('b', { class: 'num' }, money(p.money)))),
      h('p', { class: 'note' }, st.hands ? T('一共打了{a}局，赢了{b}局；最大一次赢了{c}（{d}番）', { a: st.hands, b: st.wins, c: money(st.bestWin), d: st.bestFan }) : T('还没有打过牌，开一局试试吧')), ...(rows.length ? [h('div', { class: 'led head' }, h('span', { class: 't' }, T('时间')), h('span', { class: 'k' }, T('结果')), h('b', { class: 'd' }, T('这局')), h('span', { class: 'b' }, T('银包')))] : []), ...rows, h('p', { class: 'note' }, T('这里的钱只是游戏积分，不能兑换真钱'))), { cls: 'large' });
  }

  // —— 选台 ——
  tables(p: Profile, chosen: (i: 0 | 1 | 2) => void): void {
    const close = this.show(T('选一张台'), h('div', { class: 'tables' }, ...TABLES.map((t, i) => { const ok = p.money >= t.need, on = p.settings.table === i; return h('button', { class: `btn tcard ${on ? 'on' : ''} ${ok ? '' : 'lock'}`, disabled: !ok, onclick: () => { this.on.click(); chosen(i as 0 | 1 | 2); close(); } }, h('b', {}, T(t.name)), h('span', { class: 'num' }, `${T('底')} ${money(t.base)}`), h('small', {}, ok ? T(t.note) : T('银包有{m}才能坐', { m: money(t.need) })), on ? h('em', {}, T('现在这张')) : null); })));
  }

  // —— 教学 ——
  teach(cast: Cast, sayText: (key: string) => string): Promise<void> {
    const t = (...n: number[]) => h('div', { class: 'tiles lg' }, ...n.map((x) => tile(x))), grp = (...g: number[][]) => h('div', { class: 'grps' }, ...g.map((x) => t(...x)));
    const btn = (cls: string, s: string) => h('span', { class: `btn act demo ${cls}` }, h('b', {}, T(s)));
    const sum = (have: number[], got: number, cls: string, label: string) => h('div', { class: 'sum' }, t(...have), h('p', { class: 'plus' }, '+'), t(got), h('p', { class: 'plus' }, '→'), btn(cls, label));
    const pages: [string, () => Node[]][] = [
      ['欢迎来学打麻雀', () => [h('div', { class: 'faces' }, face(cast[3]), face(cast[2]), face(cast[1])), h('p', {}, T('{a}、{b}、{c}陪你打。没有时间限制，慢慢来。', { a: T(nameOf(cast[3])), b: T(nameOf(cast[2])), c: T(nameOf(cast[1])) }))]],
      ['摸一张，打一张', () => [h('p', {}, T('一共有三种花色和字牌')), grp([0, 1, 2, 3, 4], [9, 10, 11, 12, 13], [18, 19, 20, 21, 22]), grp([27, 28, 29, 30], [31, 32, 33], [34, 35, 38, 39])]],
      ['刻子和顺子', () => [h('p', {}, T('三张一样，叫刻子')), grp([31, 31, 31], [12, 12, 12]), h('p', {}, T('三张连着，叫顺子')), grp([2, 3, 4], [23, 24, 25])]],
      ['四组加一对，就能胡', () => [grp([0, 1, 2], [13, 13, 13], [23, 24, 25], [27, 27, 27]), h('p', {}, T('再加一对眼')), grp([32, 32])]],
      ['碰和杠', () => [h('p', {}, T('你手上有一对，别人打出第三张，就可以碰')), sum([31, 31], 31, 'pong', '碰'), h('p', {}, T('手上有三张，来了第四张，就可以杠')), sum([13, 13, 13], 13, 'kong', '杠')]],
      ['吃', () => [h('p', {}, T('只有左手边那家打出的牌，才可以吃')), sum([3, 5], 4, 'chi', '吃'), h('p', {}, T('粤语把“吃”叫做“上”'))]],
      ['怎么出牌', () => [h('p', {}, T('点一下，牌会升高；再点一下，就打出去')), h('div', { class: 'tiles lg liftdemo' }, tile(3), tile(4), tile(28, 'up'), tile(31), tile(31)), h('p', {}, T('点错了不要紧，按“悔棋”可以拿回来'))]],
      ['不会打？按提示', () => [h('p', {}, T('按一下“提示”，会告诉你打哪张最好')), btn('hintdemo', '提示')]],
      ['番数越多，赢得越多', () => [h('div', { class: 'money-steps' }, ...[0, 1, 2, 3].map((n) => h('div', {}, h('span', {}, T('{n}番', { n })), h('b', { class: 'num' }, money(20 * 2 ** n))))), h('p', {}, T('赢了会清楚显示加了多少钱，银包会一直帮你记着'))]],
    ];
    return new Promise((res) => {
      const body = h('div', { class: 'teach' }); let i = 0;
      const go = () => {
        const [title, mk] = pages[i], last = i === pages.length - 1; body.textContent = ''; const cap = sayText(`teach_${i + 1}`);
        body.append(h('h3', {}, T(title)), h('div', { class: 'show' }, ...mk()), h('p', { class: 'cap' }, sub(cap)), h('div', { class: 'row' }, h('button', { class: 'btn big', disabled: i === 0, onclick: () => { this.on.click(); i--; go(); } }, T('上一页')), h('span', { class: 'num' }, `${i + 1} / ${pages.length}`), h('button', { class: 'btn big gold', onclick: () => { this.on.click(); if (last) close(); else { i++; go(); } } }, last ? T('学会了') : T('下一页')))); this.on.say(`teach_${i + 1}`);
      };
      const close = this.show(T('学打牌'), body, { cls: 'large', onClose: () => { this.on.stopSay(); res(); } }); go();
    });
  }

  // —— 结算 ——
  result(cast: Cast, hs: HandState, r: HandResult, m: { before: number; after: number; delta: number }, base: number): Promise<'next' | 'home'> {
    return new Promise((res) => {
      const w = r.winners[0], me = w?.seat === 0, draw = r.type === 'draw', name = (s: number) => (s === 0 ? T('我') : T(nameOf(cast[s])));
      const title = draw ? T('流局') : me ? (r.type === 'zimo' ? T('自摸！你赢了') : T('胡了！你赢了')) : r.type === 'zimo' ? T('{who}自摸', { who: name(w.seat) }) : T('{who}胡了', { who: name(w.seat) });
      const amount = h('b', { class: 'num amount' }, money(0)), bal = h('b', { class: 'num' }, money(m.before));
      // 标题下面说清楚钱是怎么来、怎么去的
      const zimo = r.type === 'zimo', payers = [0, 1, 2, 3].filter((s) => r.deltas[s] < 0), all = payers.length > 1, by = name(zimo ? payers[0] ?? 0 : r.discarderSeat ?? 0);
      const how = draw ? T('牌摸完了，大家都不用给钱')
        : me ? (zimo ? (all ? T('三家都给你钱') : T('{who}包牌，给你钱', { who: by })) : all ? T('{who}放炮，三家给你钱', { who: by }) : T('{who}放炮，给你钱', { who: by }))
        : r.deltas[0] < 0 ? (!zimo && r.discarderSeat === 0 ? T('这张牌是你打出的') : all ? T('三家都要给钱') : T('这局由你包牌'))
        : zimo ? T('这局你不用给钱') : T('{who}放炮，你不用给钱', { who: by });
      const body = h('div', { class: `res ${m.delta > 0 ? 'win' : m.delta < 0 ? 'lose' : 'even'}` }, h('div', { class: 'top' }, w ? face(cast[w.seat], true) : null, h('div', {}, h('h2', { class: w && !me ? 'plain' : '' }, title), h('p', {}, how)), h('div', { class: 'cash' }, amount, h('div', { class: 'bal' }, h('i', { class: 'coin', html: COIN }), h('span', {}, T('银包')), bal))));
      if (w) {
        const p = hs.players[w.seat], hand = sortTiles(p.hand.filter((u) => u !== w.winUid));
        body.append(h('div', { class: 'whand' }, ...p.melds.map((x) => h('span', { class: 'g' }, ...x.uids.map((u) => tile(tileType(u))))), h('span', { class: 'g' }, ...hand.map((u) => tile(tileType(u)))), h('span', { class: 'g last' }, tile(tileType(w.winUid)), h('small', {}, r.type === 'zimo' ? T('自摸') : T('胡这张')))));
        body.append(h('div', { class: 'cols' }, h('div', { class: 'fanlist' }, ...w.items.map((i) => h('div', {}, h('span', {}, T(fanName(i.key))), h('b', {}, T('{n}番', { n: i.fan })))), h('div', { class: 'sum' }, h('span', {}, w.capped ? T('封顶') : T('一共')), h('b', {}, T('{n}番', { n: w.fan })))),
          h('div', { class: 'pays' }, ...[0, 1, 2, 3].map((s) => { const d = s === 0 ? m.delta : r.deltas[s]; return h('div', { class: d > 0 ? 'plus' : d < 0 ? 'minus' : '' }, face(cast[s]), h('span', {}, name(s), r.type === 'ron' && r.discarderSeat === s ? h('small', {}, T('放炮')) : null), h('b', { class: 'num' }, d === 0 ? '$0' : money(d, true))); }), h('p', { class: 'note' }, (w.fan ? T('底{b}，{n}番就是翻{k}倍', { b: money(base), n: w.fan, k: 2 ** w.fan }) : T('底{b}，没有番就收一份底', { b: money(base) })) + (zimo && all ? T('；自摸三家各付一半') : '')))));
      } else body.append(h('p', { class: 'note big' }, T('没有人胡牌，庄家不变，再来一局')));
      let out: 'next' | 'home' = 'next';
      body.append(h('div', { class: 'row' }, h('button', { class: 'btn big', onclick: () => { this.on.click(); out = 'home'; close(); } }, T('回主页')), h('button', { class: 'btn big red go', onclick: () => { this.on.click(); close(); } }, T('下一局'))));
      const close = this.show(null, body, { cls: 'result', canClose: false, onClose: () => res(out) });
      void (async () => { await wait(260); await countUp(amount, 0, m.delta, m.delta ? 1000 : 1, (v) => (v === 0 ? '$0' : money(v, true))); await countUp(bal, m.before, m.after, m.delta ? 700 : 1, (v) => money(v)); })();
    });
  }
  /** 财神派利是 */
  gift(after: number): Promise<number> { return this.confirm(T('财神到'), T('银包快空了，财神送你一封{g}利是。\n现在银包里有{m}，继续开心打牌！', { g: money(GIFT), m: money(after) }), [{ label: T('多谢财神'), cls: 'red' }]); }
}
