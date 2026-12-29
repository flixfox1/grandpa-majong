import * as THREE from 'three';
import { AudioBox, type Amb, type Track } from './audio/audio.js';
import { createNewHand, type Claim, type HandResult, type HandState, type LogEvent, type SelfAction } from './engine/core.js';
import { tileType } from './engine/tiles.js';
import { PEOPLE, ROSTER, canSay, type PersonId, type Seat } from './game/cast.js';
import { AI_LEVEL, BACK, CLOCK_SPEED, CLOTH, TABLES, THINK, UNDO_PER_HAND, rulesFor, type Settings } from './game/config.js';
import { Aborted, Match, hintClaim, hintDiscard, waitsFor, type ClaimChoice, type HumanPort, type TurnChoice } from './game/match.js';
import { tileName } from './game/names.js';
import { native } from './game/native.js';
import { Vault, opponentStake, type Session } from './game/profile.js';
import { loadAssets } from './three/assets.js';
import { OWN_Z } from './three/layout.js';
import { SIDES, type Side } from './three/people.js';
import { Presenter, type StampKind } from './three/presenter.js';
import { Stage, type Quality } from './three/stage.js';
import { Clock, ease } from './three/tween.js';
import { Casting } from './ui/casting.js';
import { T, h as el, isTrad, setLang } from './ui/dom.js';
import { Hud } from './ui/hud.js';
import { Menu } from './ui/menu.js';
import { Panels } from './ui/panels.js';
import { cityNear } from './weather/cities.js';
import { WeatherService, type WeatherInfo } from './weather/service.js';
import type { SkyKind } from './weather/types.js';

const pickOne = <X>(a: X[]): X => a[Math.floor(Math.random() * a.length)];
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 四个座位说话时偏左还是偏右 */
const PAN = [0, 0.55, 0, -0.55];
/** 同一句闲话隔多久才能再说 */
const REPEAT_MS = 240_000;
const REST_SEC = 3600, IDLE_1 = 25, IDLE_2 = 70;

/** 总控：把牌局、3D 画面、界面、声音、天气、存档接在一起 */
export class App {
  readonly vault = new Vault();
  readonly audio = new AudioBox();
  readonly clock = new Clock();
  readonly panels: Panels; readonly hud: Hud; readonly menu: Menu; readonly casting: Casting; readonly weather: WeatherService;
  stage!: Stage; show!: Presenter; match!: Match;
  mode: 'menu' | 'play' = 'menu';
  private wx!: WeatherInfo;
  private last = 0; private slow = 0; private frames = 0; private autoQ: Quality = 'high';
  private press: { uid: number; id: number; y: number; lifted: boolean; drag: boolean } | null = null;
  private twirl: { id: number; x: number; spin: number; moved: boolean } | null = null;
  private idle = 0; private idleStep = 0; private waiting = false;
  private playSec = 0; private chatIn = 50; private readonly said = new Map<string, number>(); private greeted = false; private turnsSeen = 0; private wasTenpai = '';
  private fast = false;
  /** 平板上第一次打开、还没问过城市：先不播报按时区猜来的天气 */
  private askingCity = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly ui: HTMLElement) {
    const p = this.vault.p, click = () => { void this.audio.unlock(); this.audio.sfx('click'); };
    setLang(p.settings.lang);
    this.panels = new Panels({ click, say: (k) => void this.audio.say('narr', k), stopSay: () => this.audio.hush('narr') });
    this.hud = new Hud({ click, menu: () => this.openPause(), weather: () => this.openWeather(), wallet: () => this.panels.ledger(p), hint: () => this.hint(), stopAuto: () => this.setAuto(false) });
    this.menu = new Menu({ click, start: () => void this.start(), resume: () => void this.enter(true), tables: () => this.panels.tables(p, (i) => { p.settings.table = i; this.vault.save(); this.menu.draw(p, native.on); }), teach: () => void this.teach(), fans: () => this.panels.fans(p.settings.maxFan), ledger: () => this.panels.ledger(p), settings: () => this.openSettings(), weather: () => this.openWeather(), exit: () => void this.askExit(), cast: (s) => this.openCast(s) });
    this.casting = new Casting({ click, show: (id, chosen) => void this.present(id, chosen), changed: (c) => { p.cast = c; this.vault.save(); }, close: () => void this.endCast() });
    this.weather = new WeatherService(p.settings.weather, p.city);
  }

  // —— 启动 ——
  async load(progress: (k: number) => void): Promise<void> {
    const p = this.vault.p, fonts = document.fonts ? Promise.race([document.fonts.load('700 60px "Yueyun Title"', T('粤韵雀局东南西北')), pause(5000)]).catch(() => {}) : Promise.resolve();
    const sound = this.audio.preload().catch(() => {}); const assets = await loadAssets((k) => progress(k * 0.8)); await fonts; progress(0.86);
    this.wx = this.weather.compute(); this.stage = new Stage(this.canvas, assets, this.wx); this.show = new Presenter(this.stage, this.clock, { sfx: (n, pan, g) => this.audio.sfx(n, pan, g), discard: (s, u) => this.onDiscard(s, u), stamp: (k, s) => this.onStamp(k, s), table: () => {} });
    this.stage.onThunder = (d, pw) => this.audio.thunder(d, pw); await this.seatAll();
    this.match = new Match(this.human, { play: (e, h) => this.play(e, h), sync: (h, a) => this.resync(h, a), think: (s, h) => this.think(s, h), turnChanged: (s, h) => this.turnChanged(s, h) }, () => AI_LEVEL[p.settings.level], (h, undoLeft) => { p.live = h; p.undoLeft = undoLeft; this.vault.save(); }, (s) => PEOPLE[p.cast[s] as PersonId].style);
    this.ui.append(this.menu.root, this.hud.root, this.casting.root, this.panels.root); this.applyAll(); progress(0.92);
    await this.show.sync(p.live ?? this.demoHand(), false); this.resize(); addEventListener('resize', () => this.resize());
    await Promise.race([sound, pause(6000)]); progress(1); this.bind();
    this.weather.onChange = (w, first) => this.onWeather(w, first);
  }
  /** 第一帧画好之后：主菜单、问候、背景音乐 */
  async begin(): Promise<void> {
    const p = this.vault.p, w = p.settings.weather; this.askingCity = native.on && !p.cityAsked && w.mode === 'auto' && w.city === 'auto'; this.last = performance.now(); requestAnimationFrame(this.frame); this.weather.start(); this.toMenu(false); native.call('ready');
    const line = this.greeting(); this.menu.greet(line.text); if (await this.audio.unlock()) void this.greetAloud(this.askingCity ? [...line.keys, 'ask_city'] : line.keys);
    this.hud.setMoney(p.money); void this.askCity(false);
  }
  private greetAloud(keys: string[]): Promise<boolean> { this.greeted = true; return this.audio.seq(keys, 260); }
  private demoHand(): HandState { return createNewHand({ rules: { withFlowers: false }, seed: 20260, dice: [3, 4, 5] }); }

  /** 按时段和天气挑问候语 */
  private greeting(): { keys: string[]; text: string } {
    const p = this.vault.p, H = new Date().getHours(), w = this.wx, hi = p.live ? 'hi_back' : H < 5 || H >= 22 ? 'hi_night' : H < 11 ? 'hi_morning' : H < 14 ? 'hi_noon' : H < 18 ? 'hi_afternoon' : 'hi_evening', keys = [hi];
    if (w.source === 'live' && !this.askingCity) {
      const wet: Partial<Record<SkyKind, string>> = { cloud: 'wx_cloud', overcast: 'wx_overcast', fog: 'wx_fog', drizzle: 'wx_rain', rain: 'wx_rain', heavy: 'wx_heavy', thunder: 'wx_thunder', snow: 'wx_snow' };
      const k = (w.kind === 'clear' || w.kind === 'cloud') && w.temp !== null && w.temp >= 33 ? 'wx_hot' : (w.kind === 'clear' || w.kind === 'cloud') && w.temp !== null && w.temp <= 10 ? 'wx_cold' : w.kind === 'clear' ? (w.night ? 'wx_clear_night' : w.phase === 'dusk' ? null : 'wx_clear') : w.kind === 'cloud' && w.night ? null : wet[w.kind];
      if (k) keys.push(k);
    }
    const fallback = T(H < 5 || H >= 22 ? '夜深了，打一会儿就早点休息' : H < 11 ? '早上好，坐下来打几圈吧' : H < 18 ? '下午好，坐下来打几圈吧' : '晚上好，坐下来打几圈吧');
    return { keys, text: keys.map((k) => this.audio.text('narr', k)).join('') || fallback };
  }

  // —— 设置生效 ——
  private applyAll(): void { const s = this.vault.p.settings; setLang(s.lang); this.audio.setVolumes(s.voice, s.music, s.sfx); this.clock.speed = CLOCK_SPEED[s.speed]; this.applyLook(); this.applyQuality(); this.relabel(); }
  private applyLook(): void { const s = this.vault.p.settings, st = this.stage; st.table.feltColor.value.set(CLOTH[s.cloth]); st.tiles.backColor.value.set(BACK[s.back]); document.documentElement.style.setProperty('--back', BACK[s.back]); st.view = s.view; this.show.v.upright = s.upright; this.plates(); }
  private applyQuality(): void { const q = this.vault.p.settings.quality; if (q === 'auto') { try { this.autoQ = (localStorage.getItem('yueyun.quality') as Quality | null) ?? 'high'; } catch { /* 用高画质 */ } } this.stage.quality = q === 'auto' ? this.autoQ : q; this.resize(); }
  private relabel(): void { this.show.trad = isTrad(); this.stage.garden.drawPlaque(T('粤韵雀局')); this.show.refreshPlate(); this.hud.relabel(); this.casting.relabel(); this.menu.draw(this.vault.p, native.on); if (this.wx) { this.hud.setWeather(this.wx); this.menu.setWeather(this.wx); } document.title = T('粤韵雀局'); }
  private openSettings(): void {
    const p = this.vault.p, s = p.settings;
    this.panels.settings(s, (k: keyof Settings) => {
      if (k === 'voice' || k === 'music' || k === 'sfx') { this.audio.setVolumes(s.voice, s.music, s.sfx); if (k === 'voice') void this.audio.say('narr', 'ui_saved'); }
      if (k === 'speed') this.clock.speed = CLOCK_SPEED[s.speed];
      if (k === 'cloth' || k === 'back' || k === 'view' || k === 'upright') { this.applyLook(); if (k === 'upright') this.show.release(); }
      if (k === 'quality') this.applyQuality();
      if (k === 'lang') { setLang(s.lang); this.relabel(); this.panels.closeAll(); this.openSettings(); if (this.mode === 'play') this.refreshHud(); }
      if (k === 'level' && p.session) p.session.level = s.level;
      this.vault.save(); if (this.mode === 'menu') this.menu.draw(p, native.on);
    }, this.mode === 'play');
  }

  // —— 天气 ——
  private onWeather(w: WeatherInfo, first: boolean): void {
    const was = this.wx; this.wx = w; this.panels.weatherNow(w); this.stage.setWeather(w, first ? 0 : 5); this.hud.setWeather(w); this.menu.setWeather(w);
    const wet = w.rain > 0.05, amb: Amb = w.rain > 0.85 ? 'heavy' : w.rain > 0.45 ? 'rain' : wet ? 'drizzle' : w.snow > 0 ? null : w.night ? 'crickets' : w.kind === 'overcast' || w.kind === 'fog' ? null : 'birds'; this.audio.ambience(amb);
    const track: Track = wet || w.kind === 'overcast' || w.kind === 'fog' ? 'rain' : w.night ? 'night' : 'day'; this.audio.music(track);
    if (!first && this.mode === 'menu' && !this.askingCity && was?.source !== 'live' && w.source === 'live') this.greetWeather();
  }
  /** 天气定下来之后换上带天气的问候；前面已经问过好，就只补说天气那一句 */
  private greetWeather(): void { const g = this.greeting(); this.menu.greet(g.text); if (this.greeted && this.mode === 'menu' && !this.panels.open && g.keys[1]) void this.audio.say('narr', g.keys[1]); }
  /** 平板上第一次打开时问一声：要不要让天气跟着本地走。不问的话只能按时区猜，外地的老人看到的就不是窗外的天气 */
  private async askCity(aloud: boolean): Promise<void> {
    await pause(900); const p = this.vault.p; if (!this.askingCity || this.mode !== 'menu' || this.panels.open) return;
    if (aloud) void this.audio.say('narr', 'ask_city');
    const r = await this.panels.confirm(T('天气跟着本地走'), T('你那里下雨，游戏里也下雨；\n你那里天黑，游戏里也天黑。\n要不要自动找一下你在哪个城市？'), [{ label: T('自己选城市') }, { label: T('自动找'), cls: 'red' }], 2);
    p.cityAsked = true; this.vault.save(true); this.audio.hush(); const free = () => this.mode === 'menu' && !this.panels.open;
    if (r === 1) {
      this.menu.greet(T('正在找你在哪里…')); const f = await this.locate();
      if (f.ok) { this.menu.greet(f.text); await Promise.all([free() ? this.audio.say('narr', 'city_ok') : null, this.weather.refresh()]); } else if (free()) { void this.audio.say('narr', 'city_fail'); this.openWeather(f.text); }
    } else if (r === 0) this.openWeather();
    this.askingCity = false; this.greetWeather();
  }
  /** 找大概位置，改用它查天气；text 是给老人看的结果 */
  private async locate(): Promise<{ ok: boolean; text: string }> {
    const p = this.vault.p, w = p.settings.weather, f = await native.city(); if (!f.ok) return { ok: false, text: T(f.reason === 'denied' ? '没有得到位置许可，请直接点选城市' : f.reason === 'off' ? '平板的定位没有打开，请直接点选城市' : '暂时找不到位置，请直接点选城市') };
    p.city = { name: f.city.replace(/市$/, '') || cityNear(f.lat, f.lon) || '我这里', lat: f.lat, lon: f.lon }; w.mode = 'auto'; w.city = 'gps'; void this.weather.configure(w, p.city); this.vault.save(true); return { ok: true, text: T('找到了：{c}', { c: T(p.city.name) }) };
  }
  private openWeather(note = ''): void {
    const p = this.vault.p, s = p.settings;
    this.panels.weather(s, this.wx, {
      changed: () => { this.vault.save(); return this.weather.configure(s.weather, p.city); },
      retry: () => this.weather.refresh(),
      locate: async () => (await this.locate()).text,
    }, note);
  }

  // —— 换人 ——
  /** 照存档里的名单请三位牌友入座 */
  private async seatAll(): Promise<void> { const c = this.vault.p.cast, who = this.stage.people; this.hud.setCast(c); try { await who.sit([c[1], c[2], c[3]]); } catch (e) { console.error(e); native.call('log', String(e)); } if (!this.casting.open) who.trim(c); }
  /** 打开换人画面；牌局先停住，换好了接着打，新来的人接手原来的牌和钱 */
  private openCast(seat: Seat): void {
    if (this.casting.open) return; this.audio.hush(); document.body.classList.add('at-cast'); this.casting.start(this.vault.p.cast, seat);
    void (async () => { for (const id of ROSTER) { if (!this.casting.open) return; await this.stage.people.person(id).catch(() => {}); await pause(80); } })();     // 其他人悄悄先载好，点了马上就换
  }
  /** 请一位到台前；刚点选的会举手打个招呼 */
  private async present(id: PersonId | 'me', chosen: boolean): Promise<void> {
    const who = this.stage.people, p = await who.show(id === 'me' ? null : id).catch(() => null); this.audio.hush('star'); who.star.spin = 0; if (!chosen || !p || id === 'me' || !this.casting.open) return;
    const s = PEOPLE[id]; who.cheer('star', 3); who.speak('star', this.audio.length(s.voice, 'greet') / s.rate, 1); void this.audio.say(s.voice, 'greet', 0.95, { who: 'star', rate: s.rate });
  }
  private async endCast(): Promise<void> { this.audio.hush('star'); await this.seatAll(); if (this.casting.open) return; this.stage.people.leave(); this.menu.draw(this.vault.p, native.on); document.body.classList.remove('at-cast'); this.vault.save(true); }

  // —— 场景切换 ——
  private toMenu(animate: boolean): void {
    this.mode = 'menu'; document.body.className = 'at-menu'; this.menu.draw(this.vault.p, native.on); if (this.wx) this.menu.setWeather(this.wx);
    void this.dolly(0, animate ? 1.6 : 0); if (animate) void this.askCity(true);
  }
  private async dolly(to: number, sec: number): Promise<void> { const st = this.stage, from = st.shot; if (!sec) { st.shot = to; return; } await this.clock.run(sec, (k) => { st.shot = from + (to - from) * k; }, ease.inOut, 0, true); }

  private async start(): Promise<void> {
    const p = this.vault.p; void this.audio.unlock();
    if (p.live && p.session) { const r = await this.panels.confirm(T('重新开局'), T('上次的牌还没打完，重新开局的话，那一局就不算了。'), [{ label: T('接着打'), cls: 'red' }, { label: T('重新开局') }], 2); if (r === 2) return; if (r === 0) return void this.enter(true); }
    if (!p.taught) { const r = await this.panels.confirm(T('第一次来打牌'), T('要不要先花一分钟，看看怎么打？'), [{ label: T('先学一下') }, { label: T('直接开始'), cls: 'red' }], 2); if (r === 2) return; p.taught = true; this.vault.save(); if (r === 0) await this.teach(); }
    await this.enter(false);
  }
  private teach(): Promise<void> { this.vault.p.taught = true; this.vault.save(); this.audio.hush(); return this.panels.teach(this.vault.p.cast, (k) => this.audio.text('narr', k)); }

  private newSession(): Session {
    const p = this.vault.p, s = p.settings; while (s.table > 0 && p.money < TABLES[s.table].need) s.table--;
    const dealer = Math.floor(Math.random() * 4), m = opponentStake(s.table); return { table: s.table, level: s.level, dealer, first: dealer, wind: 0, streak: 0, handNo: 1, opp: [m, m, m], net: 0 };
  }

  /** 进入牌局，直到玩家回主页 */
  private async enter(resume: boolean): Promise<void> {
    if (this.mode === 'play') return; const p = this.vault.p; this.audio.hush(); resume = resume && !!p.live && !!p.session; if (!resume) { p.session = this.newSession(); p.live = null; }
    this.mode = 'play'; document.body.className = 'at-play'; this.turnsSeen = 0; this.hud.setMoney(p.money); this.refreshHud(); if (resume) await this.show.sync(p.live!, false); const go = this.dolly(1, 1.7);
    void this.audio.say('narr', resume ? 'resume' : 'start'); let first = !resume; if (resume) await go; else await pause(900);
    if (first) { first = false; const s = pickOne(SIDES); void pause(1500).then(() => this.chat(s, ['greet'])); }
    try {
      for (;;) {
        const ses = p.session!, h = resume && p.live ? p.live : this.deal(ses), undo = resume ? p.undoLeft : UNDO_PER_HAND; this.wasTenpai = ''; this.hud.setWaits(null); this.refreshHud();
        const r = await this.match.run(h, resume, undo); resume = false; if ((await this.finish(r)) === 'home') break;
      }
    } catch (e) { if (!(e instanceof Aborted)) { console.error(e); native.call('log', String((e as Error).stack ?? e)); if (this.mode === 'play') await this.panels.confirm(T('出了点小问题'), T('这一局没能继续，银包里的钱不受影响。'), [{ label: T('回主页'), cls: 'red' }]); p.live = null; } }
    this.leave();
  }
  private deal(ses: Session): HandState {
    const d = () => 1 + Math.floor(Math.random() * 6); return createNewHand({ rules: rulesFor(this.vault.p.settings, ses.table), seed: Math.floor(Math.random() * 2 ** 31), dice: [d(), d(), d()], dealerSeat: ses.dealer, initialDealerSeat: ses.first, roundWind: ses.wind, streak: ses.streak, handNumber: ses.handNo });
  }
  private leave(): void { this.idleOff(); this.setAuto(false); this.hud.cancel(new Aborted()); this.hud.setWaits(null); this.hud.setTurn(-1); this.stage.people.calm(); this.show.lift(null); this.show.fx.clear(); this.stage.nudge.dolly = 0; this.fast = false; this.clock.speed = CLOCK_SPEED[this.vault.p.settings.speed]; this.vault.save(true); this.audio.hush(); if (!this.vault.p.live) void this.show.sync(this.demoHand(), false); this.toMenu(true); }
  /** 中途回主页：牌局已自动存好 */
  private quit(): void { this.match.stop(); this.hud.cancel(new Aborted()); this.clock.flush(); }

  private refreshHud(): void { const s = this.vault.p.session; if (s) this.hud.setFoes(s.opp, s.dealer); }

  // —— 牌局演出 ——
  private async play(ev: LogEvent[], h: HandState): Promise<void> {
    if (ev[0]?.type === 'deal') { this.refreshHud(); this.hud.setTurn(-1); const wind = ['e', 's', 'w', 'n'][h.roundWind]; if (h.handNumber > 1 && h.dealerSeat === h.initialDealerSeat && h.streak === 0) void this.audio.say('narr', `wind_${wind}`); }
    this.hud.showPlay(null); await this.show.play(ev, h); if (this.fast) { this.fast = false; this.clock.speed = CLOCK_SPEED[this.vault.p.settings.speed]; }
    if (h.phase === 'playing') this.checkWaits(h);
  }
  private async resync(h: HandState, animate: boolean): Promise<void> { this.hud.showPlay(null); this.stage.people.calm(); this.show.v.upright = this.vault.p.settings.upright; this.wasTenpai = ''; await this.show.sync(h, animate); this.checkWaits(h, true); }
  /** 手上是 13 张时：如果已经听牌，把等的牌和剩余张数挂在左边 */
  private checkWaits(h: HandState, quiet = false): void {
    if (h.players[0].hand.length % 3 !== 1) { this.hud.setWaits(null); return; } const w = waitsFor(h, null); this.hud.setWaits(w); const k = w.map((x) => x.type).join();
    if (k && k !== this.wasTenpai && !quiet && !this.match.auto) void this.audio.seq(['tenpai', ...w.slice(0, 3).map((x) => `t${x.type}`)], 60); this.wasTenpai = k;
  }
  private turnChanged(seat: number, h: HandState): void { this.stage.table.plate.setTurn(seat); this.hud.setTurn(seat); this.stage.people.turn(seat as Side | 0); const left = h.wallEnd - h.wallStart; if (left === 8 && seat === 0) void this.audio.say('narr', 'last_tiles'); }
  private async think(seat: number, _h: HandState): Promise<void> {
    const [a, b] = THINK[this.vault.p.settings.speed]; let t = a + Math.random() * (b - a);
    if (seat > 0 && this.chatIn <= 0 && !this.audio.busy) { this.chatIn = 45 + Math.random() * 50; const deep = Math.random() < 0.35; if (this.chat(seat as Side, deep ? ['think'] : ['chat_1', 'chat_2', 'chat_3', 'chat_4'], true) && deep) t += 1.2; }
    await this.clock.wait(t);
  }
  /** 某个座位上的人开口；返回大约几秒。我没扮别人的时候由旁白代劳 */
  private voice(seat: number, key: string, gain = 1): number {
    const id = this.vault.p.cast[seat]; if (id === 'me') { void this.audio.say('narr', key, gain); return 0; }
    const s = PEOPLE[id]; void this.audio.say(s.voice, key, gain, { who: `seat${seat}`, rate: s.rate, pan: PAN[seat] }); return this.audio.length(s.voice, key) / s.rate;
  }
  /** 牌友搭话：从几句里挑一句这个人说得出口、最近没听过的；idle 表示只是闲聊，都听过就不说了 */
  private chat(seat: Side, keys: string[], idle = false): boolean {
    const c = this.vault.p.cast, v = PEOPLE[c[seat] as PersonId].voice, now = performance.now(), ok = keys.filter((k) => this.audio.has(v, k) && canSay(c, seat, k)), fresh = ok.filter((k) => now - (this.said.get(v + k) ?? -1e9) > REPEAT_MS), from = fresh.length || idle ? fresh : ok;
    if (!from.length) return false; const key = pickOne(from); this.said.set(v + key, now); this.hud.bubble(seat, this.audio.text(v, key), 3600); this.stage.people.speak(seat, this.voice(seat, key, 0.95)); return true;
  }

  private onDiscard(seat: number, uid: number): void {
    const s = this.vault.p.settings, t = tileType(uid); if (seat === 0) { native.call('vibrate', 'hard'); if (s.callTiles && (s.tap === 'single' || this.match.auto)) void this.audio.say('narr', `t${t}`, 0.85); this.stage.people.toss(0, 0); return; }
    this.hud.bubble(seat, T(tileName(t)), 1500); this.stage.people.toss(seat as Side, s.callTiles ? this.voice(seat, `t${t}`) : 0);
  }
  private onStamp(kind: StampKind, seat: number): void {
    this.hud.stamp(kind, seat); if (kind === 'draw_game') return; const win = kind === 'ron' || kind === 'zimo' || kind === 'robkong', who = this.stage.people, s = seat as Side | 0;
    const key = kind === 'ron' || kind === 'robkong' ? 'hu' : kind === 'kakan' || kind === 'ankan' ? 'kong' : kind, sec = this.voice(seat, key, 1.1); if (seat === 0 && kind !== 'flower') native.call('vibrate', win ? 'win' : 'hard');
    if (win) { who.turn(0); if (s) who.cheer(s); for (const o of SIDES) if (o !== s) who.concede(o, s); } else if (kind !== 'flower') who.claim(s, sec);
  }

  // —— 玩家决定 ——
  private readonly human: HumanPort = {
    turn: async (h: HandState, acts: SelfAction[], canUndo: boolean): Promise<TurnChoice> => {
      const zimo = acts.some((a) => a.type === 'zimo'); this.turnsSeen++; this.audio.sfx(zimo ? 'alert' : 'turn');
      const opening = h.players.every((p) => p.discards.length === 0) && h.dealerSeat === 0;
      if (zimo) void this.audio.say('narr', 'can_zimo'); else if (acts.length) void this.audio.say('narr', 'can_kong'); else if (this.turnsSeen <= 2) void this.audio.say('narr', opening ? 'dealer_you' : 'your_turn');
      const p = this.vault.p; if (!acts.length) this.hud.say(p.tips < 6 && p.settings.tap === 'double' ? T('轮到你了，点一张牌，再点一下就打出去') : T('轮到你了，请出牌'), p.tips < 6 ? 5200 : 2200); p.tips++;
      this.idleOn(); try { return await this.hud.askTurn(acts, canUndo, this.match.undoLeft); } finally { this.idleOff(); this.hud.showPlay(null); }
    },
    claim: async (h: HandState, claims: Claim[], canUndo: boolean): Promise<ClaimChoice> => {
      const s = this.vault.p.settings, live = s.chiPrompt ? claims : claims.filter((c) => c.type !== 'chi'), real = live.filter((c) => c.type !== 'pass');
      if (!real.length) return { type: 'claim', claim: { type: 'pass' } };
      const top = (['hu', 'kong', 'pong', 'chi'] as const).find((t) => real.some((c) => c.type === t))!; this.audio.sfx('alert', 0, top === 'hu' ? 1 : 0.7); this.show.setMatch(tileType(h.lastDiscard!.uid)); void this.audio.say('narr', `can_${top}`);
      this.idleOn(); try { return await this.hud.askClaim(h, live, canUndo, this.match.undoLeft); } finally { this.idleOff(); this.show.setMatch(null); this.audio.hush('narr'); }
    },
  };
  private idleOn(): void { this.idle = 0; this.idleStep = 0; this.waiting = true; }
  private idleOff(): void { this.waiting = false; }

  private hint(): void {
    const h = this.match.h; if (!this.hud.waiting) return; this.idle = 0;
    if (h.turnPhase === 'claim') { const c = hintClaim(h); this.hud.recommend(c.type); return; }
    const u = hintDiscard(h), t = tileType(u); this.raise(u, true); this.hud.say(T('可以考虑打{t}', { t: T(tileName(t)) }), 4200); void this.audio.seq(['hint', `t${t}`], 40);
  }
  private setAuto(on: boolean): void { this.match.auto = on; this.hud.setAuto(on); if (on) { this.show.lift(null); this.hud.showPlay(null); this.hud.autoNow(); } }

  // —— 点牌、拖牌 ——
  private raise(uid: number | null, silent = false): void {
    this.show.lift(uid); if (uid === null) { this.hud.showPlay(null); if (this.hud.canDiscard) this.hud.setWaits(null); return; }
    const t = tileType(uid), s = this.vault.p.settings; if (!silent && s.callTiles && s.tap === 'double') void this.audio.say('narr', `t${t}`, 0.9);
    if (this.hud.canDiscard) { this.hud.setWaits(waitsFor(this.match.h, uid)); const x = this.stage.tiles.poses[uid].p.x; this.hud.showPlay(this.stage.project(new THREE.Vector3(x, 4.1, OWN_Z - 1.5)), uid); }
  }
  private bind(): void {
    const c = this.canvas, k = () => innerHeight / 960;
    c.addEventListener('pointerdown', (e) => {
      void this.audio.unlock().then((ok) => { if (ok && !this.greeted && this.mode === 'menu') void this.greetAloud(this.greeting().keys); });
      if (this.casting.open) { this.twirl = { id: e.pointerId, x: e.clientX, spin: this.stage.people.star.spin, moved: false }; try { c.setPointerCapture(e.pointerId); } catch { /* 指针已离开 */ } return; }
      if (this.mode === 'menu') { const s = this.panels.open ? null : this.stage.people.hit(e.clientX, e.clientY); if (s) { this.audio.sfx('click'); this.openCast(s); } return; }
      if (this.panels.open || this.press) return; if (this.show.skippable) { this.fast = true; this.clock.speed = 7; return; }
      const uid = this.show.pick(e.clientX, e.clientY); if (uid === null) { this.raise(null); return; }
      this.idle = 0; this.press = { uid, id: e.pointerId, y: e.clientY, lifted: this.show.v.lifted === uid, drag: false }; try { c.setPointerCapture(e.pointerId); } catch { /* 指针已离开 */ } if (!this.press.lifted) this.raise(uid);
    });
    addEventListener('pointermove', (e) => this.stage.people.point(e.clientX, e.clientY), { passive: true }); addEventListener('pointerdown', (e) => this.stage.people.point(e.clientX, e.clientY), { capture: true, passive: true });
    c.addEventListener('pointermove', (e) => { const t = this.twirl; if (t && t.id === e.pointerId) { const d = e.clientX - t.x; if (Math.abs(d) > 8 * k()) t.moved = true; if (t.moved) this.stage.people.star.spin = t.spin + (d / innerHeight) * 4.4; } });
    c.addEventListener('pointermove', (e) => { const p = this.press; if (!p || p.id !== e.pointerId || !this.hud.canDiscard) return; const dy = (p.y - e.clientY) / k(); if (dy > 22) p.drag = true; if (p.drag) { this.hud.showPlay(null); this.show.drag(p.uid, Math.min(5, 0.9 + dy / 62)); } });
    const up = (e: PointerEvent, ok: boolean) => {
      const t = this.twirl; if (t && t.id === e.pointerId) { this.twirl = null; if (ok && !t.moved && this.casting.open) this.casting.hello(); return; }
      const p = this.press; if (!p || p.id !== e.pointerId) return; this.press = null; const can = this.hud.canDiscard, dy = (p.y - e.clientY) / k();
      if (p.drag) { if (ok && can && dy > 96) this.hud.discard(p.uid); else { this.show.release(); this.raise(null); } return; }
      if (ok && can && (p.lifted || this.vault.p.settings.tap === 'single')) this.hud.discard(p.uid);
    };
    c.addEventListener('pointerup', (e) => up(e, true)); c.addEventListener('pointercancel', (e) => up(e, false));
    addEventListener('pointerdown', () => void this.audio.unlock(), { capture: true, passive: true }); addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.back(); });
    native.listen('back', () => this.back()); native.listen('pause', () => this.sleep()); native.listen('resume', () => this.wake()); document.addEventListener('visibilitychange', () => (document.hidden ? this.sleep() : this.wake()));
    addEventListener('pagehide', () => this.vault.save(true));
  }

  // —— 菜单、返回键、离开 ——
  private back(): void { if (this.panels.back()) return; if (this.casting.open) { this.audio.sfx('click'); this.casting.close(); return; } if (this.mode === 'play') this.openPause(); else void this.askExit(); }
  private openPause(): void {
    this.panels.pause([
      { label: T('继续打牌'), cls: 'red', fn: () => {} }, [{ label: T('换人'), note: T('自己扮谁'), fn: () => this.openCast(0) }, { label: T('换对战人'), note: T('接着这一局打'), fn: () => this.openCast(3) }], { label: this.match.auto ? T('自己打') : T('请人代打'), note: this.match.auto ? T('不用代打了') : T('去倒杯茶，电脑先帮你打'), fn: () => this.setAuto(!this.match.auto) },
      [{ label: T('番数表'), fn: () => this.panels.fans(this.vault.p.settings.maxFan) }, { label: T('设置'), fn: () => this.openSettings() }], { label: T('回主页'), note: T('这局会帮你存好，下次接着打'), fn: () => this.quit() },
    ]);
  }
  private async askExit(): Promise<void> { if (!native.on) return; const r = await this.panels.confirm(T('要离开吗'), T('银包和牌局都已经帮你存好了。'), [{ label: T('再玩一会'), cls: 'red' }, { label: T('离开') }], 0); if (r !== 1) return; this.vault.save(true); await Promise.race([this.audio.say('narr', 'bye'), pause(4200)]); native.call('exitApp'); }
  private asleep = false;
  private sleep(): void { if (this.asleep) return; this.asleep = true; this.vault.save(true); this.audio.sleep(); }
  private wake(): void { if (!this.asleep) return; this.asleep = false; this.last = performance.now(); this.audio.wake(); void this.weather.refresh(); }

  // —— 结算 ——
  private async finish(r: HandResult): Promise<'next' | 'home'> {
    const p = this.vault.p, ses = p.session!, h = this.match.h, base = TABLES[ses.table].base, run0 = p.stats.run; this.setAuto(false); this.hud.setTurn(-1); this.stage.people.turn(0); this.hud.setWaits(null);
    const m = this.vault.settle(r), w = r.winners[0], me = w?.seat === 0, keys: string[] = []; this.refreshHud(); this.hud.setMoney(m.after, true);
    if (me) {
      this.audio.sfx('win'); this.show.celebrate([1, 2, 3].filter((s) => r.deltas[s] < 0), w.fan >= 5);
      keys.push(w.fan >= 6 ? 'win_big' : r.type === 'zimo' ? 'win_zimo' : pickOne(['win_1', 'win_2']), ...w.items.filter((i) => i.key !== 'zimo').slice(0, 5).map((i) => `fan_${i.key}`), ...(w.fan > 0 ? [w.capped ? 'f_max' : `f${w.fan}`] : []), `won_${m.delta}`); if (run0 >= 2) keys.push('streak_3'); else if (run0 === 1) keys.push('streak_2');
    } else if (r.type === 'draw') keys.push('draw'); else { this.audio.sfx('lose'); if (m.delta < 0) keys.push(pickOne(['lose_1', 'lose_2', 'lose_3'])); }
    await pause(me ? 1500 : r.type === 'draw' ? 500 : 1300);
    void (async () => {
      const said = keys.filter((k) => this.audio.has('narr', k));
      if (w && !me) { this.chat(w.seat as Side, ['win_1', 'win_2']); await pause(2600); if (r.type === 'ron' && r.discarderSeat) { this.chat(r.discarderSeat as Side, ['dealin']); await pause(1500); } }
      if (!this.panels.open) return; const ok = await this.audio.seq(said, 110); if (ok && this.panels.open && (me || r.type === 'draw')) this.chat(pickOne(SIDES), me ? ['praise_1', 'praise_2'] : ['draw']);
    })();
    const next = await this.panels.result(p.cast, h, r, m, base); this.audio.hush(); this.show.endCelebrate();
    if (this.vault.gift()) { this.audio.sfx('gift'); void this.audio.say('narr', 'gift'); this.show.celebrate([], false); await this.panels.gift(p.money); this.hud.setMoney(p.money, true); this.show.endCelebrate(); this.audio.hush('narr'); }
    if (next === 'next' && p.settings.rest && this.playSec > REST_SEC) { this.playSec = 0; void this.audio.say('narr', 'rest'); const c = await this.panels.confirm(T('休息一下'), T('已经玩了一个钟头，起身走走、喝口水，再接着打。'), [{ label: T('回主页休息') }, { label: T('继续打牌'), cls: 'red' }], 1); if (c === 0) return 'home'; }
    return next;
  }

  // —— 每一帧 ——
  resize(): void {
    const W = innerWidth, H = innerHeight, k = Math.min(2, Math.max(0.5, Math.min(W / 1440, H / 960))); document.documentElement.style.fontSize = `${10 * k}px`; this.stage.resize(W, H, devicePixelRatio); this.plates(); document.body.classList.toggle('portrait', H > W * 1.05);
  }
  /** 牌友的名牌跟着人摆好 */
  private plates(): void { const st = this.stage, s = st.people.seats; st.placeCameras(); this.hud.place({ 1: s[1].spot, 2: s[2].spot, 3: s[3].spot }, innerWidth, st.rem); }
  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame); if (this.asleep) { this.last = now; return; }
    const raw = (now - this.last) / 1000, open = this.casting.open, busy = open || this.clock.busy || this.show.fx.active || !!this.press; if (raw < (busy ? 1 / 76 : 1 / 34)) return; this.last = now; const dt = Math.min(raw, 0.05);
    if (!open) this.clock.tick(dt); this.show.fx.tick(dt, (this.stage.renderer.getPixelRatio() * innerHeight) / 900); this.stage.render(dt); this.tune(raw, busy);
    if (this.mode === 'menu' && !open) this.menu.place(SIDES.map((s) => this.stage.people.tag(s)));
    if (this.mode === 'play' && !open) {
      this.playSec += dt; if (!this.panels.open) this.chatIn -= dt;
      if (this.waiting && !this.panels.open) { this.idle += dt; if (this.idleStep === 0 && this.idle > IDLE_1) { this.idleStep = 1; void this.audio.say('narr', 'take_time'); this.hud.say(T('慢慢想，不着急')); } else if (this.idleStep === 1 && this.idle > IDLE_2) { this.idleStep = 2; void this.audio.say('narr', 'your_turn'); } }
    }
  };
  /** 自动画质：连续卡顿就降一档，并记住，下次直接用 */
  private tune(raw: number, busy: boolean): void {
    if (this.vault.p.settings.quality !== 'auto' || raw > 0.5) return; this.frames++; if (raw > (busy ? 0.029 : 0.05)) this.slow++;
    if (this.frames < 150) return; const bad = this.slow / this.frames > 0.6; this.frames = this.slow = 0; if (!bad || this.autoQ === 'low') return;
    this.autoQ = this.autoQ === 'high' ? 'mid' : 'low'; this.stage.quality = this.autoQ; this.resize(); try { localStorage.setItem('yueyun.quality', this.autoQ); } catch { /* 忽略 */ }
  }
}

/** 浏览器里若还不能出声，盖一层「点一下开始」 */
export function tapGate(app: App, root: HTMLElement): void {
  if (app.audio.running || native.on) return; const g = el('button', { class: 'gate' }, el('b', {}, T('粤韵雀局')), el('span', {}, T('点一下屏幕，开始'))); g.onclick = () => { void app.audio.unlock(); g.classList.add('out'); setTimeout(() => g.remove(), 500); }; root.append(g);
}
