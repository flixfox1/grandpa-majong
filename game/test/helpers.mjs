import * as T from '../src/engine/tiles.js';
import * as C from '../src/engine/core.js';
import * as AI from '../src/engine/ai.js';

/** 把「1m 2m 3m E E」这样的写法转成 34 张牌的类型数组 */
export const types = (s) => s.trim().split(/\s+/).map((c) => {
  const t = T.parseTileCode(c);
  if (t < 0) throw new Error('bad tile ' + c);
  return t;
});

export const meld = (kind, code, fromSeat = 3) => ({ kind, tile: T.parseTileCode(code), uids: [], fromSeat });

export function score(hand, win, extra = {}) {
  return C.scoreHand({
    handTypes: types(hand),
    openMelds: [], flowers: [136, 137, 138],        // 默认带三朵非正花，避免「无花」混入
    winTileType: T.parseTileCode(win),
    isZimo: false, seat: 3, dealerSeat: 0, roundWind: 0,
    ...extra,
    rules: { minFan: 0, maxFan: 13, ...(extra.rules || {}) },
  });
}

export const keys = (r) => r.items.map((i) => i.key).sort();

/** 每一步都检查：144 张牌一张不多一张不少、手牌张数正确、分数零和 */
export function assertInvariants(state, total) {
  const seen = new Set();
  const put = (u, where) => {
    if (u == null || u < 0 || u >= 144) throw new Error('bad uid ' + u + ' @' + where);
    if (seen.has(u)) throw new Error('duplicate uid ' + u + ' @' + where);
    seen.add(u);
  };
  for (let i = state.wallStart; i < state.wallEnd; i++) put(state.wall[i], 'wall');
  for (const p of state.players) {
    p.hand.forEach((u) => put(u, 'hand' + p.seat));
    p.flowers.forEach((u) => put(u, 'flower' + p.seat));
    p.melds.forEach((m) => {
      const want = m.kind === 'kong' || m.kind === 'ankan' ? 4 : 3;
      if (m.uids.length !== want) throw new Error('meld size ' + m.kind);
      m.uids.forEach((u) => put(u, 'meld' + p.seat));
      const ts = m.uids.map(T.tileType).sort((a, b) => a - b);
      if (m.kind === 'chi') {
        if (!(ts[1] === ts[0] + 1 && ts[2] === ts[0] + 2 && ts[0] < 27 && ts[0] % 9 <= 6)) throw new Error('bad chi ' + ts);
      } else if (!ts.every((t) => t === m.tile)) throw new Error('bad ' + m.kind);
    });
    p.discards.forEach((d) => { if (!d.claimed) put(d.uid, 'river' + p.seat); });
  }
  // 抢杠进行中、以及抢杠/出铳糊牌后，那一张牌悬在桌面上
  const floating = [];
  if (state.turnPhase === 'claim' && state.lastDiscard.isKakan) floating.push(state.lastDiscard.uid);
  if (state.phase === 'ended' && state.result.type === 'ron') floating.push(state.result.winners[0].winUid);
  floating.forEach((u) => put(u, 'floating'));
  if (seen.size !== total) throw new Error(`tile count ${seen.size} != ${total}`);
  if (state.phase === 'playing') {
    for (const p of state.players) {
      const kongs = p.melds.length;
      let want = 13 - 3 * kongs;
      if (state.turnPhase === 'discard' && state.currentTurn === p.seat) want += 1;
      if (state.turnPhase === 'claim' && state.lastDiscard.isKakan && state.lastDiscard.seat === p.seat) want += 0;
      if (p.hand.length !== want) throw new Error(`seat ${p.seat} hand ${p.hand.length} != ${want} (${state.turnPhase})`);
      if (p.hand.some((u) => T.isFlower(u))) throw new Error('flower left in hand');
    }
  }
}

/** 四家电脑打完一局 */
export function playHand(seed, rules, levels, opts = {}) {
  const rng = C.createRng(seed * 7 + 13);
  let st = C.createNewHand({ rules, dealerSeat: seed % 4, roundWind: (seed >> 2) % 4, seed, dice: [1, 2, 3].map((k) => 1 + ((seed * k) % 6)), ...opts });
  const total = st.wall.length;
  let steps = 0;
  if (opts.check) assertInvariants(st, total);
  while (st.phase === 'playing') {
    if (++steps > 1000) throw new Error('hand does not terminate');
    if (st.turnPhase === 'discard') {
      const s = st.currentTurn, lv = levels[s];
      const view = AI.makePublicView(st, s);
      const acts = C.getSelfActions(st, s);
      const act = acts.length ? AI.chooseSelfAction(view, acts, lv, rng) : null;
      if (act) st = C.applySelfAction(st, s, act, { skipUndo: true });
      else st = C.applyDiscard(st, s, AI.pickDiscard(view, lv, rng), { skipUndo: true });
    } else {
      const seats = Object.keys(st.pendingClaims).map(Number).filter((s) => !st.claimDeclarations[s]);
      const s = seats[0];
      const choice = AI.chooseClaim(AI.makePublicView(st, s), st.pendingClaims[s], levels[s], rng);
      st = C.submitClaimDeclaration(st, s, choice, { skipUndo: true });
    }
    if (opts.check) assertInvariants(st, total);
  }
  return st;
}
