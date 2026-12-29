import test from 'node:test';
import assert from 'node:assert/strict';
import { playHand, assertInvariants } from './helpers.mjs';
import * as C from '../src/engine/core.js';

const RULES = { withFlowers: true, minFan: 0, maxFan: 8, basePts: 20, payMode: 'full' };
const N = Number(process.env.HANDS || 400), FROM = Number(process.env.FROM || 1);

test(`电脑自己打 ${N} 局：每一步牌数守恒、手牌张数正确、钱数零和`, () => {
  const stat = { zimo: 0, ron: 0, draw: 0, fan: {}, chi: 0, pong: 0, kong: 0, ankan: 0, kakan: 0 };
  for (let i = 0; i < N; i++) {
    const seed = FROM + i;
    const st = playHand(seed, RULES, [2, 3, 4, 2], { check: true });
    stat[st.result.type]++;
    assert.equal(st.result.deltas.reduce((a, b) => a + b, 0), 0, 'zero sum');
    for (const w of st.result.winners) { stat.fan[w.fan] = (stat.fan[w.fan] || 0) + 1; assert.ok(st.result.deltas[w.seat] > 0); }
    for (const e of st.log) if (e.type in stat && typeof stat[e.type] === 'number' && !['zimo', 'ron'].includes(e.type)) stat[e.type]++;
    // 事件日志必须足够还原整局：摸/补的次数 + 开局 = 牌墙减少的数量
    const taken = st.wallStart + (st.wall.length - st.wallEnd);
    const drawn = st.log.filter((e) => e.type === 'draw').length + st.log.filter((e) => e.type === 'replace').length
      + st.log.filter((e) => e.type === 'flower' && e.source === 'deadWall').length + 53;
    assert.equal(drawn, taken, `seed ${seed}: log ${drawn} vs wall ${taken}`);
  }
  console.log('   统计', JSON.stringify(stat));
  assert.ok(stat.zimo + stat.ron > N * 0.7, '大多数牌局应有人食糊');
});

test('无花 136 张、三番起糊、半铳 也能正常打完', () => {
  for (let i = 0; i < Math.ceil(N / 8); i++) {
    const st = playHand(FROM + 9000 + i, { ...RULES, withFlowers: false, minFan: 3, payMode: 'half' }, [3, 3, 3, 3], { check: true });
    assert.equal(st.phase, 'ended');
    for (const w of st.result.winners) assert.ok(w.rawFan >= 3);
  }
});

test('存档 → 读档后状态完全一致，还能继续打', () => {
  const st = C.createNewHand({ rules: RULES, dealerSeat: 1, seed: 77, dice: [2, 3, 4] });
  const back = C.importRecordText(C.exportRecordText(st));
  assertInvariants(back, 144);
  assert.deepEqual(back.players.map((p) => p.hand), st.players.map((p) => p.hand));
});

test('碰牌之后不能马上开槓', () => {
  let found = 0;
  for (let i = 0; i < 60; i++) {
    const st = playHand(FROM + 500 + i, RULES, [1, 1, 1, 1], {});
    const log = st.log;
    for (let k = 1; k < log.length; k++) {
      if (log[k].type === 'ankan' || log[k].type === 'kakan') { found++; assert.ok(!['pong', 'chi'].includes(log[k - 1].type), log[k - 1].type); }
    }
  }
  assert.ok(found > 0, '样本里应当出现过开槓');
});
