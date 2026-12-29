import type { FanItem, HandResult, HandState } from '../engine/core.js';
import { DEFAULT_CAST, parseCast, type Cast } from './cast.js';
import { DEFAULT_SETTINGS, GIFT, GIFT_BELOW, START_MONEY, TABLES, type Level, type Settings } from './config.js';
import { native } from './native.js';

export interface LedgerRow { t: number; kind: 'zimo' | 'ron' | 'lose' | 'none' | 'draw' | 'gift'; delta: number; bal: number; fan: number; keys: string[]; who: number }
export interface Stats { hands: number; wins: number; zimo: number; bestFan: number; bestWin: number; run: number; bestRun: number }
export interface Session { table: 0 | 1 | 2; level: Level; dealer: number; first: number; wind: number; streak: number; handNo: number; opp: [number, number, number]; net: number }
export interface Profile {
  v: 1; money: number; stats: Stats; ledger: LedgerRow[]; settings: Settings; cast: Cast; session: Session | null; live: HandState | null; undoLeft: number; taught: boolean; tips: number; city: { name: string; lat: number; lon: number } | null; cityAsked: boolean;
}

const KEY = 'yueyun.save.v1', LEDGER_MAX = 200;

export function newProfile(): Profile {
  return { v: 1, money: START_MONEY, stats: { hands: 0, wins: 0, zimo: 0, bestFan: 0, bestWin: 0, run: 0, bestRun: 0 }, ledger: [], settings: structuredClone(DEFAULT_SETTINGS), cast: [...DEFAULT_CAST], session: null, live: null, undoLeft: 0, taught: false, tips: 0, city: null, cityAsked: false };
}

/** 三位牌友带来的本钱，随台的大小变 */
export function opponentStake(table: 0 | 1 | 2): number { return TABLES[table].base * 400; }

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** 读档时逐项校验：坏掉的部分用默认值补上，绝不让存档问题把余额清零或卡住开局 */
export function parseProfile(text: string | null | undefined): Profile | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Partial<Profile>; if (!o || o.v !== 1 || !isNum(o.money)) return null;
    const d = newProfile(), s = { ...d.settings, ...o.settings, weather: { ...d.settings.weather, ...o.settings?.weather } };
    for (const k of Object.keys(d.settings) as (keyof Settings)[]) if (typeof s[k] !== typeof d.settings[k]) (s[k] as unknown) = d.settings[k];
    const live = o.live && Array.isArray(o.live.wall) && Array.isArray(o.live.players) && o.live.phase === 'playing' ? o.live : null;
    return { ...d, ...o, v: 1, money: Math.max(0, Math.round(o.money)), stats: { ...d.stats, ...o.stats }, ledger: Array.isArray(o.ledger) ? o.ledger.slice(0, LEDGER_MAX) : [], settings: s, cast: parseCast(o.cast), session: o.session ?? null, live: o.session ? live : null } as Profile;
  } catch { return null; }
}

/** 永久存档：原生壳里写首选项 + 防卸载的银包；浏览器里写 localStorage */
export class Vault {
  readonly p: Profile;
  /** 这次是不是老朋友回来 */
  readonly returning: boolean;
  private timer = 0;

  constructor() {
    let local: string | null = null; try { local = localStorage.getItem(KEY); } catch { /* 无痕模式等 */ }
    const saved = parseProfile(native.call('loadSave')) ?? parseProfile(local);
    this.returning = !!saved; this.p = saved ?? newProfile();
    if (!saved) {
      // 重装之后：完整存档没了，但银包余额还在
      try { const w = JSON.parse(native.call('loadWallet') || 'null') as { money?: number; stats?: Stats } | null; if (w && isNum(w.money)) { this.p.money = Math.max(0, Math.round(w.money)); if (w.stats) Object.assign(this.p.stats, w.stats); this.p.taught = true; (this as { returning: boolean }).returning = true; } } catch { /* 忽略损坏的银包备份 */ }
    }
  }

  /** 牌局中频繁调用，合并写入；now=true 立即落盘 */
  save(now = false): void {
    clearTimeout(this.timer); if (!now) { this.timer = window.setTimeout(() => this.save(true), 250); return; }
    const text = JSON.stringify(this.p, (k, v: unknown) => (k === 'undoStack' || k === 'redoStack' || k === 'processedReqIds' ? [] : v));
    try { localStorage.setItem(KEY, text); } catch { /* 空间不足或被禁用 */ }
    native.call('saveSave', text); native.call('saveWallet', JSON.stringify({ v: 1, money: this.p.money, stats: this.p.stats }));
  }

  private log(row: LedgerRow): void { this.p.ledger.unshift(row); this.p.ledger.length = Math.min(this.p.ledger.length, LEDGER_MAX); }

  /** 结算一局：返回银包实际变动。输的钱不会超过银包里有的 */
  settle(r: HandResult): { before: number; after: number; delta: number; fan: number; items: FanItem[] } {
    const p = this.p, before = p.money, win = r.winners.find((w) => w.seat === 0), delta = Math.max(r.deltas[0], -before), s = p.stats;
    p.money = before + delta; s.hands++;
    if (win) { s.wins++; s.run++; if (win.isZimo) s.zimo++; s.bestFan = Math.max(s.bestFan, win.fan); s.bestWin = Math.max(s.bestWin, delta); s.bestRun = Math.max(s.bestRun, s.run); } else if (r.type !== 'draw') s.run = 0;
    const w = win ?? r.winners[0];
    this.log({ t: Date.now(), kind: win ? r.type as 'zimo' | 'ron' : r.type === 'draw' ? 'draw' : delta < 0 ? 'lose' : 'none', delta, bal: p.money, fan: w?.fan ?? 0, keys: w?.items.map((i) => i.key) ?? [], who: w?.seat ?? -1 });
    const ses = p.session;
    if (ses) { ses.net += delta; // 牌友输光了就再去拿一笔，牌局可以一直打下去
      const stake = opponentStake(ses.table); ses.opp = ses.opp.map((m, i) => { const n = m + r.deltas[i + 1]; return n < stake / 20 ? stake : n; }) as Session['opp']; ses.dealer = r.nextDealerSeat; ses.wind = r.nextRoundWind; ses.streak = r.nextStreak; ses.handNo = r.nextHandNumber; }
    p.live = null; this.save(true);
    return { before, after: p.money, delta, fan: win?.fan ?? 0, items: win?.items ?? [] };
  }

  /** 银包见底时财神派利是；返回派了多少 */
  gift(): number {
    if (this.p.money >= GIFT_BELOW) return 0;
    this.p.money += GIFT; this.log({ t: Date.now(), kind: 'gift', delta: GIFT, bal: this.p.money, fan: 0, keys: [], who: -1 }); this.save(true); return GIFT;
  }
}
