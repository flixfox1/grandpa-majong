import test from 'node:test';
import assert from 'node:assert/strict';
import { score, keys, meld, types } from './helpers.mjs';
import * as C from '../src/engine/core.js';
import * as T from '../src/engine/tiles.js';

const has = (r, ...ks) => ks.forEach((k) => assert.ok(keys(r).includes(k), `缺 ${k}: ${keys(r)}`));
const hasNot = (r, ...ks) => ks.forEach((k) => assert.ok(!keys(r).includes(k), `不该有 ${k}: ${keys(r)}`));

test('鸡糊：0 番也可以食糊', () => {
  const r = score('4m 5m 6m 7p 8p 9p 2s 2s 2s 5s 5s', '5s', { openMelds: [meld('chi', '1m')] });
  assert.equal(r.valid, true); assert.equal(r.rawFan, 0); assert.deepEqual(keys(r), ['jihu']);
});
test('平糊 + 门前清 = 2 番', () => {
  const r = score('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s', '4s');
  assert.equal(r.rawFan, 2); has(r, 'pinghu', 'menqing');
});
test('自摸加 1 番', () => {
  const r = score('1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s', '4s', { isZimo: true });
  assert.equal(r.rawFan, 3); has(r, 'zimo');
});
test('对对糊 3 番；中发白刻子各加 1 番', () => {
  const r = score('9p 9p 9p 3s 3s', '3s', { openMelds: [meld('pong', '2m'), meld('pong', '5p'), meld('pong', 'C')] });
  assert.equal(r.rawFan, 4); has(r, 'duiduihu', 'sanyuan');
});
test('混一色 3 番', () => {
  const r = score('1m 2m 3m 4m 5m 6m 7m 8m 9m E E', 'E', { openMelds: [meld('pong', 'N', 1)], seat: 0, flowers: [137] });
  has(r, 'hunyise'); assert.equal(r.rawFan, 3);
});
test('清一色 7 番 + 平糊 + 门前清 = 9 番', () => {
  const r = score('1m 2m 3m 2m 3m 4m 4m 5m 6m 6m 7m 8m 9m 9m', '9m');
  has(r, 'qingyise', 'pinghu', 'menqing'); assert.equal(r.rawFan, 9);
});
test('小三元 5 番，大三元 8 番', () => {
  const small = score('1m 2m 3m 4p 5p 6p B B', 'B', { openMelds: [meld('pong', 'C'), meld('pong', 'F')] });
  has(small, 'xiaosanyuan'); assert.equal(small.rawFan, 5);
  const big = score('1m 2m 3m 5p 5p', '5p', { openMelds: [meld('pong', 'C'), meld('pong', 'F'), meld('pong', 'B')] });
  has(big, 'dasanyuan'); assert.equal(big.rawFan, 8);
});
test('小四喜 6 番，大四喜例牌', () => {
  const small = score('1m 2m 3m N N', 'N', { openMelds: [meld('pong', 'E'), meld('pong', 'S'), meld('pong', 'W')] });
  has(small, 'xiaosixi', 'hunyise'); assert.equal(small.rawFan, 9);
  const big = score('5m 5m', '5m', { openMelds: ['E', 'S', 'W', 'N'].map((c) => meld('pong', c)) });
  has(big, 'dasixi'); assert.ok(big.rawFan >= 13);
});
test('十三么、九子连环、字一色、清么九、坎坎糊', () => {
  has(score('1m 9m 1p 9p 1s 9s E S W N C F B B', 'B'), 'shisanyao');
  has(score('1m 1m 1m 2m 3m 4m 5m 6m 7m 8m 9m 9m 9m 5m', '5m'), 'jiulianbaodeng');
  has(score('E E E C C C F F F B B B S S', 'S', { isZimo: true }), 'ziyise');
  has(score('1m 1m 1m 9m 9m 9m 1p 1p 1p 9s 9s 9s 1s 1s', '1s'), 'qingyaojiu');
  has(score('2m 2m 2m 5p 5p 5p 7s 7s 7s 8s 8s 8s 3s 3s', '3s'), 'kankanhu');
});
test('食出铳的刻子不算暗刻，因此不是坎坎糊', () => {
  const r = score('2m 2m 2m 5p 5p 5p 7s 7s 7s 8s 8s 8s 3s 3s', '8s');
  hasNot(r, 'kankanhu'); has(r, 'duiduihu', 'menqing');
});
test('十八罗汉：四个槓例牌封顶', () => {
  const r = score('3s 3s', '3s', { openMelds: ['2m', '5p', '7s', '8m'].map((c) => meld('kong', c)) });
  has(r, 'shibaluohan'); hasNot(r, 'duiduihu'); assert.ok(r.rawFan >= 13);
});
test('花牌：正花 1 番、无花 1 番、一台花 2 番、八仙过海 8 番', () => {
  const h = '1m 2m 3m 4m 5m 6m 7p 8p 9p 2s 3s 4s 5s 5s';
  assert.equal(score(h, '4s', { flowers: [] }).rawFan, 3);                          // 无花
  assert.equal(score(h, '4s', { seat: 0, flowers: [136, 140] }).rawFan, 4);          // 庄家：春、梅都是正花
  assert.equal(score(h, '4s', { seat: 1, flowers: [136, 140] }).rawFan, 2);          // 南家：春、梅都不是
  assert.equal(score(h, '4s', { flowers: [136, 137, 138, 139] }).rawFan, 4);         // 春夏秋冬齐
  assert.equal(score(h, '4s', { flowers: [136, 137, 138, 139, 140, 141, 142, 143] }).rawFan, 10);
});
test('花牌编号与实体牌一致：1梅 2兰 3菊 4竹', () => {
  assert.deepEqual([140, 141, 142, 143].map((u) => T.tileLabelFromUid(u)), ['梅', '蘭', '菊', '竹']);
  assert.deepEqual([140, 141, 142, 143].map((u) => T.rankOfType(T.tileType(u))), [1, 2, 3, 4]);
});
test('圈风、门风', () => {
  const r = score('1m 2m 3m 4p 5p 6p 7s 8s 9s 5s 5s', '5s', { openMelds: [meld('pong', 'E')], seat: 0, dealerSeat: 0, roundWind: 0, flowers: [137] });
  has(r, 'roundWind', 'seatWind'); assert.equal(r.rawFan, 2);
});
test('金额：底 $20，按番数翻倍；全铳一人付清，自摸三家齐付', () => {
  const rules = { basePts: 20, maxFan: 8, payMode: 'full', minFan: 0 };
  assert.deepEqual(C.computePointDeltas([{ seat: 0, fan: 3, isZimo: false }], 2, rules), [160, 0, -160, 0]);
  assert.deepEqual(C.computePointDeltas([{ seat: 0, fan: 3, isZimo: true }], null, rules), [240, -80, -80, -80]);
  assert.deepEqual(C.computePointDeltas([{ seat: 1, fan: 8, isZimo: false }], 0, rules), [-5120, 5120, 0, 0]);
  assert.deepEqual(C.computePointDeltas([{ seat: 1, fan: 13, isZimo: false }], 0, rules), [-5120, 5120, 0, 0]); // 8 番封顶
  assert.deepEqual(C.computePointDeltas([{ seat: 0, fan: 3, isZimo: false }], 2, { ...rules, payMode: 'half' }), [160, -40, -80, -40]);
  assert.deepEqual(C.computePointDeltas([{ seat: 0, fan: 7, isZimo: true, baoSeat: 1 }], null, rules), [3840, -3840, 0, 0]);
});
test('叫糊（听牌）判断', () => {
  const waits = (s) => C.getWaitsForCounts(C.countsFromTypes(types(s)), 0).map((t) => T.tileCode(t));
  assert.deepEqual(waits('2m 3m 4m 5m 6m 7m 8m 3p 4p 5p C C C'), ['2m', '5m', '8m']);
  assert.deepEqual(waits('1m 9m 1p 9p 1s 9s E S W N C F B').length, 13);
});
