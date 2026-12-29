import * as AI from '../engine/ai.js';
import { countsFromUids, type Claim } from '../engine/core.js';
import { suitOfType, tileType, type Uid } from '../engine/tiles.js';
import type { Style } from './cast.js';

type View = AI.PublicView;
/** 现在手上每种牌几张；哪门花色最多，连字牌、副露一共几张 */
const hold = (v: View): Int8Array => countsFromUids(v.myHand);
function mainSuit(v: View): { suit: number; n: number } {
  const n = [0, 0, 0, 0]; hold(v).forEach((c, t) => { if (t < 34) n[suitOfType(t)] += c; }); for (const m of v.players[v.seat].melds) n[suitOfType(m.tile)] += 3;
  const suit = [0, 1, 2].reduce((a, b) => (n[b] > n[a] ? b : a)); return { suit, n: n[suit] + n[3] };
}
/** 吃碰之后（再打掉最没用的一张）离听牌近了几步 */
function gain(v: View, c: Claim): number {
  const n = hold(v), melds = v.players[v.seat].melds.length, before = AI.calculateShanten(n, melds), t = c.tileType!;
  if (c.type === 'pong') n[t] -= 2; else if (c.type === 'chi') for (const u of c.useUids!) n[tileType(u)]--; else return 0;
  let best = 99; for (let i = 0; i < 34; i++) if (n[i]) { n[i]--; best = Math.min(best, AI.calculateShanten(n, melds + 1)); n[i]++; } return before - best;
}

/** 这张牌有多危险：刚有人打过、没人要的是熟张；外面剩得越少越安全；中间的数字比边张危险 */
function risk(v: View, t: number, seen: Int8Array): number {
  const left = Math.max(0, 4 - seen[t]), r = t % 9, shape = t >= 27 ? 0.2 * left : 0.2 * left + (r === 0 || r === 8 ? 0.2 : r === 1 || r === 7 ? 0.35 : 0.5), known = v.players.some((p) => p.seat !== v.seat && p.discards.slice(-2).some((d) => tileType(d.uid) === t));
  return known ? shape * 0.15 : shape;
}

/**
 * 打牌的性格。先照「电脑水平」想好打哪张，再在和它差不多好的几张里按各人的喜好挑：
 * 打得稳的到了后半局专挑熟张，爱大牌的留住同一门花色，爱碰牌的舍不得拆对子。水平本身不变。
 */
export function pickDiscard(v: View, level: number, style: Style, rng: () => number = Math.random): Uid {
  const first = AI.pickDiscard(v, level, rng); if (style === 'free' || style === 'swift') return first;
  const all = AI.evaluateDiscards(v, level).candidates, base = all.find((c) => c.tileType === tileType(first)); if (!base || base.shanten < 0) return first;
  const n = hold(v), foes = v.players.filter((p) => p.seat !== v.seat), top = Math.max(1, base.ukeireCount); let like: (c: AI.Candidate) => number, back = 0;
  if (style === 'calm') {
    const late = Math.max(...foes.map((p) => p.melds.length / 3 + p.discards.length / 14)), seen = AI.getVisibleCounts(v), care = Math.max(0, late - 0.46) * (base.shanten + 0.5) * 1.4; back = late > 1.05 && base.shanten > 1 ? 1 : 0;
    like = (c) => c.ukeireCount / top - (c.shanten - base.shanten) * 1.2 - care * risk(v, c.tileType, seen);
  } else if (style === 'grand') { const big = mainSuit(v); like = (c) => (c.ukeireCount / top) * 0.6 + (big.n < 8 ? 0 : suitOfType(c.tileType) === big.suit ? -1 : suitOfType(c.tileType) === 3 ? -0.5 : 0.5); } else like = (c) => (c.ukeireCount / top) * 0.8 - (n[c.tileType] >= 2 ? 1 : 0);
  return all.filter((c) => c.shanten <= base.shanten + back && (back || c.ukeireCount >= top * (style === 'calm' ? 0.4 : 0.72))).reduce((a, b) => (like(b) > like(a) + 1e-9 ? b : a), base).sampleUid;
}

/** 要不要吃、碰：手快的见牌就要，爱碰的有得碰就碰，爱大牌的宁愿等，打得稳的别家快胡了就不凑热闹 */
export function chooseClaim(v: View, claims: Claim[], level: number, style: Style, rng: () => number = Math.random): Claim {
  const first = AI.chooseClaim(v, claims, level, rng), pass: Claim = { type: 'pass' }; if (style === 'free' || first.type === 'hu' || first.type === 'kong' || v.rules.minFan > 0) return first;
  const step = first.type === 'pass' ? 0 : gain(v, first);
  if (style === 'swift') {
    // 有进张一定要；没有进张，但离听牌还远，也有一半机会先拿了再说
    if (first.type !== 'pass') return first; const open = claims.filter((c) => c.type === 'pong' || c.type === 'chi').map((c) => ({ c, g: gain(v, c) })).sort((a, b) => b.g - a.g)[0];
    return open && (open.g > 0 || (open.g === 0 && AI.calculateShanten(hold(v), v.players[v.seat].melds.length) > 1 && rng() < 0.5)) ? open.c : first;
  }
  if (style === 'pong') return claims.find((c) => c.type === 'pong' && gain(v, c) >= 0) ?? first;
  if (first.type === 'pass') return first;
  if (style === 'grand') { const big = mainSuit(v), s = suitOfType(first.tileType!), fits = s === big.suit || s === 3; return fits || step > 0 && v.players[v.seat].melds.length > 0 ? first : rng() < 0.5 ? pass : first; }
  return step <= 0 && v.players.some((p) => p.seat !== v.seat && p.melds.length > 1) ? pass : first;
}
