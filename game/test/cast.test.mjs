// 换人：谁坐哪里、存档、台词和打法
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as AI from '../src/engine/ai.js';
import * as C from '../src/engine/core.js';
import { load } from './load.mjs';

const disk = new Map(); globalThis.window ??= globalThis; globalThis.localStorage ??= { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), S = await load('src/game/cast.ts'), Y = await load('src/game/style.ts'), P = await load('src/game/profile.ts'), G = await load('src/game/config.ts');
const lines = JSON.parse(fs.readFileSync(path.join(root, 'src/audio/index.gen.json'), 'utf8')).voice, FAMILY = ['xia', 'hong', 'cai', 'zhi', 'qiong', 'zhen', 'min'];
const good = (c) => { assert.equal(c.length, 4); assert.equal(new Set(c).size, 4, String(c)); assert.ok(c[0] === 'me' || S.ROSTER.includes(c[0])); for (const x of c.slice(1)) assert.ok(S.ROSTER.includes(x), String(c)); };

test('牌友名单：后来加入的七位都在，每人都有模型、两张头像、嗓子和打法', () => {
  assert.deepEqual(FAMILY.map((k) => S.PEOPLE[k].name), ['霞女', '红红', '彩姨', '志叔', '琼琼', '珍珍', '敏敏']); good(S.DEFAULT_CAST); assert.equal(S.ROSTER.length, 10);
  for (const [id, p] of Object.entries(S.PEOPLE)) { for (const f of [`models/people/${id}.glb`, `faces/${id}.webp`, `faces/${id}_v.webp`]) assert.ok(fs.existsSync(path.join(root, 'public', f)), f); assert.ok(lines[p.voice].greet && p.rate > 0.8 && p.rate < 1.2 && S.STYLE_NAME[p.style], id); }
});

test('换人画面的次序：志叔、彩姨排最前，虚构的三位单独放在最底下', () => {
  assert.deepEqual(S.ROSTER.map((k) => S.PEOPLE[k].name), ['志叔', '彩姨', '霞女', '珍珍', '红红', '琼琼', '敏敏', '福伯', '彩姐', '阿明']); assert.deepEqual(S.ROSTER.slice(-3), S.EXTRAS);
});

test('琼琼的名字：繁体界面也照样写「琼琼」', async () => {
  const { TC } = await load('src/ui/i18n.gen.ts'); assert.equal(TC['琼琼'], undefined); for (const [k, v] of Object.entries(TC)) assert.ok(!v.includes('瓊'), k); assert.equal(TC['红红'], '紅紅', '其他名字照常转成繁体');
});

test('换人：不管怎么换，四个座位都有人，也没有人坐两个位子', () => {
  const rng = C.createRng(5); let c = [...S.DEFAULT_CAST];
  for (let i = 0; i < 6000; i++) {
    const seat = Math.floor(rng() * 4), pool = seat ? S.ROSTER : ['me', ...S.ROSTER], who = pool[Math.floor(rng() * pool.length)], old = [...c], next = S.swapIn(c, seat, who);
    assert.deepEqual(c, old, '不改动原来的名单'); good(next); assert.equal(next[seat], who); const moved = [0, 1, 2, 3].filter((k) => k !== seat && next[k] !== c[k]); assert.ok(moved.length <= 1); if (!c.includes(who)) assert.equal(moved.length, 0, '没上桌的人坐下来，不影响别人'); c = next;
  }
});

test('换人：两位牌友对调；扮成桌上的人，那个位子就换别人来坐；别人坐了我扮的人，我就变回自己', () => {
  assert.deepEqual(S.swapIn(['me', 'qiong', 'min', 'xia'], 1, 'xia'), ['me', 'xia', 'min', 'qiong']);
  const a = S.swapIn(['me', 'qiong', 'min', 'xia'], 0, 'min'); assert.equal(a[0], 'min'); assert.ok(!['me', 'qiong', 'min', 'xia'].includes(a[2])); assert.deepEqual([a[1], a[3]], ['qiong', 'xia']);
  assert.deepEqual(S.swapIn(['zhi', 'qiong', 'min', 'xia'], 2, 'zhi'), ['me', 'qiong', 'zhi', 'xia']); assert.deepEqual(S.swapIn(['zhi', 'qiong', 'min', 'xia'], 0, 'min'), ['min', 'qiong', 'zhi', 'xia']); assert.deepEqual(S.swapIn(['zhi', 'qiong', 'min', 'xia'], 3, 'me'), ['zhi', 'qiong', 'min', 'xia']);
});

test('随机换对手：我不变，三位都是新面孔', () => {
  const rng = C.createRng(9), seen = new Set(); let c = ['zhi', 'qiong', 'min', 'xia'];
  for (let i = 0; i < 300; i++) { const n = S.shuffleFoes(c, rng); good(n); assert.equal(n[0], 'zhi'); assert.ok(n.slice(1).every((x) => !c.includes(x))); n.slice(1).forEach((x) => seen.add(x)); c = n; } assert.equal(seen.size, 9);
});

test('存档：旧存档没有名单就用默认的，写坏了也不影响银包', () => {
  const p = P.newProfile(); assert.deepEqual(p.cast, S.DEFAULT_CAST); p.cast = ['cai', 'fuk', 'ming', 'hong']; p.money = 4321; assert.deepEqual(P.parseProfile(JSON.stringify(p)).cast, p.cast);
  const old = { ...p }; delete old.cast; for (const bad of [undefined, null, 'xia', [], ['me', 'xia', 'xia', 'min'], ['me', 'me', 'xia', 'min'], ['me', 'nobody', 'xia', 'min'], ['me', 'toString', 'xia', 'min'], ['me', 'qiong', 'min'], { 0: 'me' }]) { const q = P.parseProfile(JSON.stringify({ ...old, cast: bad })); assert.deepEqual(q.cast, S.DEFAULT_CAST); assert.equal(q.money, 4321); }
  P.newProfile().cast[1] = 'fuk'; assert.equal(P.newProfile().cast[1], 'qiong', '改名单不会改到默认值');
});

test('台词：自报家门的话只有本人说，喊福伯的话要福伯在场', () => {
  const casts = [['me', 'qiong', 'min', 'xia'], ['zhi', 'fuk', 'choi', 'ming'], ['fuk', 'cai', 'zhen', 'hong'], ['me', 'zhi', 'ming', 'choi']], text = (id, k) => lines[S.PEOPLE[id].voice][k]?.[3] ?? '';
  for (const c of casts) for (const s of [1, 2, 3]) {
    const may = Object.keys(lines[S.PEOPLE[c[s]].voice]).filter((k) => !/^t\d/.test(k) && S.canSay(c, s, k)), said = may.map((k) => text(c[s], k));
    for (const t of said) { if (/檔口/.test(t)) assert.equal(c[s], 'choi'); if (/阿彩/.test(t)) assert.ok(['choi', 'cai'].includes(c[s])); if (/阿嫲/.test(t)) assert.equal(c[s], 'ming'); if (/福伯/.test(t)) assert.ok(c.includes('fuk')); }
    for (const k of ['greet', 'dealin', 'think', 'chat_3']) if (!(k === 'chat_3' && S.PEOPLE[c[s]].voice === 'ming')) assert.ok(may.includes(k), `${c[s]} ${k}`); assert.ok(may.some((k) => k.startsWith('win_')) && may.some((k) => k.startsWith('praise_')));
  }
});

/** 让一种打法坐一个位子，其他三家随意打，看这一家的习惯 */
function habit(style, hands, level = 2) {
  const o = { win: 0, fan: 0, melds: 0, pongs: 0, dealt: 0 };
  for (let i = 0; i < hands; i++) {
    const rng = C.createRng(i * 7 + 13), seat = i % 4, st = (s) => (s === seat ? style : 'free'); let h = C.createNewHand({ rules: G.rulesFor(G.DEFAULT_SETTINGS, 0), seed: 100 + i, dice: [1 + (i % 6), 2, 5], dealerSeat: (i >> 2) % 4 });
    while (h.phase === 'playing') {
      if (h.turnPhase === 'discard') { const s = h.currentTurn, v = AI.makePublicView(h, s), a = C.getSelfActions(h, s), act = a.length ? AI.chooseSelfAction(v, a, level, rng) : null; if (act) { h = C.applySelfAction(h, s, act, { skipUndo: true }); continue; } const u = Y.pickDiscard(v, level, st(s), rng); assert.ok(h.players[s].hand.includes(u), `${style} 打出手上没有的牌`); h = C.applyDiscard(h, s, u, { skipUndo: true }); }
      else { const s = Object.keys(h.pendingClaims).map(Number).find((x) => !h.claimDeclarations[x]), all = h.pendingClaims[s], c = Y.chooseClaim(AI.makePublicView(h, s), all, level, st(s), rng); assert.ok(c.type === 'pass' || all.includes(c), `${style} 乱吃乱碰`); if (all.some((x) => x.type === 'hu')) assert.equal(c.type, AI.chooseClaim(AI.makePublicView(h, s), all, level, C.createRng(1)).type, '能胡就胡'); h = C.submitClaimDeclaration(h, s, c, { skipUndo: true }); }
    }
    const r = h.result, me = h.players[seat], w = r.winners.find((x) => x.seat === seat); assert.equal(r.deltas.reduce((a, b) => a + b, 0), 0); o.melds += me.melds.length; o.pongs += me.melds.filter((m) => m.kind === 'pong').length; if (w) { o.win++; o.fan += w.fan; } if (r.type === 'ron' && r.discarderSeat === seat) o.dealt++;
  }
  return o;
}
test('打法：各有各的习惯，水平却差不多，出牌吃碰全部合规矩', () => {
  const N = 240, free = habit('free', N), swift = habit('swift', N), pong = habit('pong', N), grand = habit('grand', N), calm = habit('calm', N), say = JSON.stringify({ free, swift, pong, grand, calm });
  assert.ok(pong.pongs > free.pongs * 1.3, say); assert.ok(swift.melds > free.melds * 1.1 && swift.melds > grand.melds, say); assert.ok(grand.fan / grand.win > free.fan / free.win, say); assert.ok(calm.dealt < free.dealt, say); for (const x of [swift, pong, grand, calm]) assert.ok(x.win > N * 0.14 && x.win < N * 0.42, say);
});
