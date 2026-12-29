import type { Rules } from '../engine/core.js';

export type VoiceId = 'narr' | 'fuk' | 'choi' | 'ming';
export interface Opponent { id: VoiceId; name: string; note: string }
/** 座位 1 在右、2 在对面、3 在左；座位 0 是玩家 */
export const OPPONENTS: Record<1 | 2 | 3, Opponent> = {
  1: { id: 'ming', name: '阿明', note: '来帮忙的大学生' },
  2: { id: 'fuk', name: '福伯', note: '茶楼老街坊' },
  3: { id: 'choi', name: '彩姐', note: '开花档的' },
};

export interface TableSpec { name: string; base: number; need: number; note: string }
/** 底：0 番赢多少钱；每多一番翻一倍 */
export const TABLES: TableSpec[] = [
  { name: '街坊台', base: 20, need: 0, note: '小小意思，轻松打' },
  { name: '茶楼台', base: 100, need: 5000, note: '有点刺激' },
  { name: '豪客台', base: 500, need: 30000, note: '手气旺才来' },
];
export const START_MONEY = 10000;
/** 银包少于这个数，财神就来派利是 */
export const GIFT_BELOW = 1000;
export const GIFT = 5000;
export const UNDO_PER_HAND = 3;

export type Level = 'easy' | 'mid' | 'hard';
export const AI_LEVEL: Record<Level, number> = { easy: 2, mid: 4, hard: 6 };
export type Speed = 'slow' | 'mid' | 'fast';
export const CLOCK_SPEED: Record<Speed, number> = { slow: 0.78, mid: 1, fast: 1.5 };
export const THINK: Record<Speed, [number, number]> = { slow: [1.0, 1.8], mid: [0.6, 1.2], fast: [0.25, 0.55] };

export interface WeatherPref { mode: 'auto' | 'manual'; city: string; kind: string; time: string }
export interface Settings {
  voice: number; music: number; sfx: number; callTiles: boolean;
  tap: 'double' | 'single'; speed: Speed; level: Level; table: 0 | 1 | 2;
  view: 'big' | 'view'; cloth: 'green' | 'blue' | 'red'; back: 'green' | 'blue' | 'amber'; upright: boolean;
  lang: 'sc' | 'tc'; minFan: 0 | 1 | 3; maxFan: 8 | 10 | 13; pay: 'full' | 'half'; flowers: boolean; chiPrompt: boolean;
  quality: 'auto' | 'high' | 'mid' | 'low'; rest: boolean; weather: WeatherPref;
}
export const DEFAULT_SETTINGS: Settings = {
  voice: 4, music: 3, sfx: 4, callTiles: true, tap: 'double', speed: 'mid', level: 'easy', table: 0, view: 'big', cloth: 'green', back: 'green', upright: true,
  lang: 'sc', minFan: 0, maxFan: 8, pay: 'full', flowers: true, chiPrompt: true, quality: 'auto', rest: true, weather: { mode: 'auto', city: 'auto', kind: 'clear', time: 'auto' },
};
export const CLOTH = { green: '#1d6a58', blue: '#23537f', red: '#7c2b2e' } as const;
export const BACK = { green: '#1f8a5b', blue: '#2a62a8', amber: '#c98a2b' } as const;

export function rulesFor(s: Settings, table: 0 | 1 | 2): Partial<Rules> {
  return { withFlowers: s.flowers, minFan: s.minFan, maxFan: s.maxFan, payMode: s.pay, basePts: TABLES[table].base, winds: 4, ironWall: 0, allowBaoZimo: true, multiRon: false, streakOnDraw: true, flowerCountsForMinFan: true, allowRenhu: true };
}
