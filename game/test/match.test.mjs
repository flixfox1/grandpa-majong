import test from 'node:test';
import assert from 'node:assert/strict';
import { assertInvariants } from './helpers.mjs';
import * as C from '../src/engine/core.js';
import { load } from './load.mjs';

const disk = new Map(); globalThis.window = globalThis; globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const M = await load('src/game/match.ts'), P = await load('src/game/profile.ts'), G = await load('src/game/config.ts');
const N = Number(process.env.HANDS || 40);
const deal = (seed, dealer = seed % 4) => C.createNewHand({ rules: G.rulesFor(G.DEFAULT_SETTINGS, 0), seed, dice: [1 + (seed % 6), 2, 5], dealerSeat: dealer, initialDealerSeat: dealer });
/** 按「提示」打牌的假玩家 */
const hinting = (over = {}) => ({ turn: async (h, acts) => { const z = acts.find((a) => a.type === 'zimo'); return z ? { type: 'self', action: z } : { type: 'discard', uid: M.hintDiscard(h) }; }, claim: async (h) => ({ type: 'claim', claim: M.hintClaim(h) }), ...over });
const silent = (seen = []) => ({ play: async (ev) => void seen.push(...ev), sync: async () => {}, think: async () => {}, turnChanged: () => {} });

test(`对局流程连打 ${N} 局：每个事件只演一次、次序不乱、每家盈亏相抵`, async () => {
  for (let i = 1; i <= N; i++) {
    const seen = [], m = new M.Match(hinting(), silent(seen), () => [2, 4, 6][i % 3], (h) => assertInvariants(h, 144), (s) => ['calm', 'swift', 'grand', 'pong', 'free'][(i + s) % 5]), r = await m.run(deal(i), false, 3);          // 三档水平、五种打法轮着来
    assert.equal(m.h.phase, 'ended'); assert.deepEqual(seen, m.h.log); assert.equal(r.deltas.reduce((a, b) => a + b, 0), 0);
  }
});

test('悔棋：回到上一次自己做决定的时候，次数减一，用完就不能再悔', async () => {
  let step = 0, first = '', undone = 0; const hand = (h) => h.players[0].hand.slice().sort((a, b) => a - b).join();
  const port = hinting({
    turn: async (h, acts, canUndo) => {
      step++; if (step === 1) { assert.equal(canUndo, false); first = hand(h); }
      if (canUndo && undone < 3) { undone++; return { type: 'undo' }; }
      if (undone === 3) assert.equal(canUndo, false);
      if (undone === 1 && step === 3) assert.equal(hand(h), first);
      return { type: 'discard', uid: M.hintDiscard(h) };
    },
    claim: async () => ({ type: 'claim', claim: { type: 'pass' } }),
  });
  const m = new M.Match(port, silent(), () => 2, (h) => assertInvariants(h, 144)); await m.run(deal(4, 0), false, 3); assert.equal(undone, 3); assert.equal(m.undoLeft, 0);
});

test('打到一半存档，读回来牌局一张不差，并能继续打完', async () => {
  for (let i = 1; i <= Math.ceil(N / 4); i++) {
    let turns = 0; const m = new M.Match(hinting({ turn: async (h) => { if (++turns === 5) { m.stop(); return { type: 'auto' }; } return { type: 'discard', uid: M.hintDiscard(h) }; } }), silent(), () => 2, () => {});
    try { await m.run(deal(100 + i, 0), false, 2); } catch (e) { assert.equal(e.constructor.name, 'Aborted'); }
    if (m.h.phase === 'ended') continue;
    const v = new P.Vault(); v.p.session = { table: 0, level: 'easy', dealer: 0, first: 0, wind: 0, streak: 0, handNo: 1, opp: [8000, 8000, 8000], net: 0 }; v.p.live = m.h; v.p.undoLeft = m.undoLeft; v.save(true);
    const back = new P.Vault().p, strip = (h) => ({ ...h, undoStack: [], redoStack: [], processedReqIds: [] }); assert.deepEqual(JSON.parse(JSON.stringify(strip(back.live))), JSON.parse(JSON.stringify(strip(m.h)))); assert.equal(back.undoLeft, 2);
    const go = new M.Match(hinting(), silent(), () => 2, (h) => assertInvariants(h, 144)); const r = await go.run(back.live, true, back.undoLeft); assert.equal(r.deltas.reduce((a, b) => a + b, 0), 0);
  }
});

test('银包：输不会变负数，见底派利是，账簿最多两百行，输光的牌友会再带本钱来', () => {
  disk.clear(); const v = new P.Vault(), lose = { type: 'ron', discarderSeat: 0, deltas: [-5120, 5120, 0, 0], winners: [{ seat: 1, fan: 8, isZimo: false, items: [] }], nextDealerSeat: 1, nextRoundWind: 0, nextStreak: 0, nextHandNumber: 2 };
  assert.equal(v.p.money, 10000); v.p.session = { table: 0, level: 'easy', dealer: 0, first: 0, wind: 0, streak: 0, handNo: 1, opp: [8000, 8000, 300], net: 0 };
  assert.deepEqual([v.settle(lose).delta, v.p.money, v.gift()], [-5120, 4880, 0]); assert.deepEqual([v.settle(lose).delta, v.p.money], [-4880, 0]); assert.equal(v.gift(), 5000); assert.equal(v.p.money, 5000); assert.equal(v.p.session.opp[2], 8000);
  for (let i = 0; i < 250; i++) v.settle({ ...lose, type: 'draw', deltas: [0, 0, 0, 0], winners: [] }); assert.equal(v.p.ledger.length, 200); assert.equal(new P.Vault().p.money, 5000, '重新打开后余额还在');
});

test('存档坏了也不会把钱弄丢：坏掉的部分用默认值，余额照旧', () => {
  const good = { v: 1, money: 8888.4, settings: { voice: '坏', level: 'hard' }, live: { wall: 1 }, session: null, ledger: 'x' }, p = P.parseProfile(JSON.stringify(good));
  assert.deepEqual([p.money, p.settings.voice, p.settings.level, p.settings.weather.mode, p.live, p.ledger.length], [8888, 4, 'hard', 'auto', null, 0]);
  for (const bad of [null, '', '{', '[]', '{"v":2}', '{"v":1,"money":"很多"}']) assert.equal(P.parseProfile(bad), null);
});
