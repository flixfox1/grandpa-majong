import type { VoiceId } from './config.js';

/** 牌友的代号，也是模型 models/people/<代号>.glb 和头像 faces/<代号>.webp 的文件名 */
export type PersonId = 'xia' | 'hong' | 'cai' | 'zhi' | 'qiong' | 'zhen' | 'min' | 'fuk' | 'choi' | 'ming';
/** 打法：只在差不多好的选择里各有偏好，水平高低仍然由「电脑水平」决定 */
export type Style = 'calm' | 'swift' | 'grand' | 'pong' | 'free';
/** voice 用哪一把嗓子、rate 是音调高低（1 为原声） */
export interface PersonSpec { name: string; voice: Exclude<VoiceId, 'narr'>; rate: number; style: Style }

/** 所有能坐上牌桌的人，换人画面就照这个次序排。改名字、换嗓子、换打法都在这里 */
export const PEOPLE: Record<PersonId, PersonSpec> = {
  zhi: { name: '志叔', voice: 'fuk', rate: 1.04, style: 'grand' },
  cai: { name: '彩姨', voice: 'choi', rate: 0.9, style: 'pong' },
  xia: { name: '霞女', voice: 'choi', rate: 0.96, style: 'calm' },
  zhen: { name: '珍珍', voice: 'choi', rate: 1, style: 'grand' },
  hong: { name: '红红', voice: 'choi', rate: 1.03, style: 'swift' },
  qiong: { name: '琼琼', voice: 'choi', rate: 1.1, style: 'swift' },
  min: { name: '敏敏', voice: 'choi', rate: 1.06, style: 'pong' },
  fuk: { name: '福伯', voice: 'fuk', rate: 1, style: 'calm' },
  choi: { name: '彩姐', voice: 'choi', rate: 1, style: 'free' },
  ming: { name: '阿明', voice: 'ming', rate: 1, style: 'free' },
};
export const ROSTER = Object.keys(PEOPLE) as PersonId[];
/** 虚构的三位：换人画面里单独放在最底下一排 */
export const EXTRAS: readonly PersonId[] = ['fuk', 'choi', 'ming'];
export const STYLE_NAME: Record<Style, string> = { calm: '打得稳，少放炮', swift: '手快，见牌就要', grand: '爱等大牌', pong: '最爱碰牌', free: '随意打' };

/** 座位 0 是玩家自己，1 在右、2 在对面、3 在左 */
export type Seat = 0 | 1 | 2 | 3;
export const SEAT_NAME = ['我', '右边', '对面', '左边'] as const;
/** 四个座位上坐的是谁；玩家可以不扮别人，就是「我自己」 */
export type Cast = [PersonId | 'me', PersonId, PersonId, PersonId];
export const DEFAULT_CAST: Cast = ['me', 'qiong', 'min', 'xia'];

const known = (x: unknown): x is PersonId => typeof x === 'string' && Object.hasOwn(PEOPLE, x);
/** 读档时检查：四个位置都有人，而且没有人坐两个位置；不对就用默认的 */
export function parseCast(x: unknown): Cast {
  const ok = Array.isArray(x) && x.length === 4 && (x[0] === 'me' || known(x[0])) && x.slice(1).every(known) && new Set(x).size === 4; return [...(ok ? (x as Cast) : DEFAULT_CAST)];
}

/** 让 who 坐到 seat。两位牌友之间直接对调；牵涉到「我」的时候，空出来的位子由没上桌的人补上 */
export function swapIn(cast: Cast, seat: Seat, who: PersonId | 'me'): Cast {
  const c: (PersonId | 'me')[] = [...cast], out = c[seat], from = c.indexOf(who); if (out === who || (who === 'me' && seat !== 0)) return [...cast];
  c[seat] = who; if (from === 0) c[0] = 'me'; else if (from > 0) c[from] = out !== 'me' ? out : ROSTER.find((p) => !c.includes(p))!; return c as Cast;
}

/** 随便换三位对手，我不变；尽量不和刚才一样 */
export function shuffleFoes(cast: Cast, rng: () => number = Math.random): Cast {
  const pool = ROSTER.filter((p) => p !== cast[0]); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const fresh = pool.filter((p) => !cast.includes(p)), old = pool.filter((p) => cast.includes(p)); return [cast[0], ...[...fresh, ...old].slice(0, 3)] as Cast;
}

export const nameOf = (id: PersonId | 'me'): string => (id === 'me' ? '我' : PEOPLE[id].name);

/** 有些台词说到了具体的人，只有合适的时候才能说：阿彩自报名字、花档、阿嬷，或者喊坐在旁边的福伯 */
export function canSay(cast: Cast, seat: Seat, key: string): boolean {
  const id = cast[seat]; if (id === 'me') return true; const v = PEOPLE[id].voice, fuk = cast.includes('fuk');
  if (v === 'choi') return key === 'win_2' ? id === 'choi' || id === 'cai' : key === 'chat_1' ? id === 'choi' : key === 'chat_2' ? fuk : true;
  if (v === 'ming') return key === 'chat_2' ? fuk : key === 'chat_3' ? id === 'ming' : true;
  return true;
}
