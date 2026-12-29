// 仅供开发调试画面使用，不进入正式包
import { createNewHand } from './engine/core.js';
import { sortTiles } from './engine/tiles.js';
import { loadAssets } from './three/assets.js';
import { layout, type VState } from './three/layout.js';
import { Stage } from './three/stage.js';
import { Presenter } from './three/presenter.js';
import { Clock } from './three/tween.js';
import { Match } from './game/match.js';
import { SKY, type SkyKind, type WeatherNow } from './weather/types.js';

void (async () => {
const q = new URLSearchParams(location.search);
const kind = (q.get('sky') ?? 'clear') as SkyKind, sun = Number(q.get('sun') ?? 45), az = Number(q.get('az') ?? 150);
const w: WeatherNow = { kind, temp: 26, sunElevation: sun, sunAzimuth: az, moonPhase: Number(q.get('moon') ?? 0.4), source: 'manual', ...SKY[kind] };
const a = await loadAssets(() => {});
const st = new Stage(document.getElementById('c') as HTMLCanvasElement, a, w);
st.shot = Number(q.get('shot') ?? 1); st.view = (q.get('view') ?? 'big') as 'big' | 'view';
if (q.get('game')) {
  // 自动对局：由测试脚本推进时间，在关键瞬间截图
  const clock = new Clock(), marks: string[] = []; let result: unknown = null;
  const pr = new Presenter(st, clock, { sfx: (n) => marks.push('sfx:' + n), discard: (a, u) => marks.push(`discard:${a}:${u}`), stamp: (k, a) => marks.push(`stamp:${k}:${a}`), table: () => {} });
  st.resize(innerWidth, innerHeight, devicePixelRatio);
  const m = new Match({ turn: async () => ({ type: 'auto' }), claim: async () => ({ type: 'auto' }) }, { play: (e, h) => pr.play(e, h), sync: (h, a) => pr.sync(h, a), think: () => clock.wait(0.3), turnChanged: (s) => st.table.plate.setTurn(s) }, () => 4, () => {});
  m.auto = true;
  const seed = Number(q.get('seed') ?? 5), h = createNewHand({ rules: { withFlowers: true, minFan: 0, maxFan: 8, basePts: 20 }, seed, dice: [2, 5, 3], dealerSeat: Number(q.get('dealer') ?? 0) });
  void m.run(h, false, 0).then((r) => { result = r; if (r.deltas[0] > 0) pr.celebrate([1, 2, 3].filter((s) => r.deltas[s] < 0), true); }, (e) => { result = String(e); });
  const ch = new MessageChannel(), turn = () => new Promise<void>((r) => { ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
  const advance = async (sec: number, until?: string) => { for (let t = 0; t < sec; t += 1 / 60) { clock.tick(1 / 60); pr.fx.tick(1 / 60, st.renderer.getPixelRatio() * innerHeight / 900); await turn(); if (until && marks.some((x) => x.startsWith(until))) { marks.length = 0; return true; } } return false; };
  const shot = (n = 2) => { for (let i = 0; i < n; i++) st.render(0.2); };
  shot(); (window as unknown as { LAB: unknown }).LAB = { advance, shot, marks, st, pr, clock, get result() { return result; }, get h() { return m.h; }, tris: 0, calls: 0 }; document.title = 'ready'; return;
}
const hand = createNewHand({ rules: {}, seed: 7, dice: [3, 4, 5] });
const v: VState = {
  seats: hand.players.map((p) => ({ hand: p.seat === 0 ? sortTiles(p.hand) : [...p.hand], drawn: null, melds: [], flowers: [...p.flowers], river: [], open: false })),
  wall: [...hand.wall], front: hand.wallStart, back: hand.wall.length - hand.wallEnd, dealer: 0, offset: hand.opening?.offset ?? 0, floating: null, lifted: null, upright: q.get('up') !== '0',
};
const rounds = Number(q.get('n') ?? 9);
for (let i = 0; i < rounds; i++) for (let s = 0; s < 4; s++) { const u = v.wall[v.front++]; if (u < 136) v.seats[s].river.push(u); else v.seats[s].flowers.push(u); }
if (q.get('melds')) {
  const s = v.seats[0]; const take = (t: number, n: number) => { const o: number[] = []; for (let c = 0; c < 4 && o.length < n; c++) { const u = t * 4 + c; for (const x of v.seats) { const i = x.hand.indexOf(u); if (i >= 0) x.hand.splice(i, 1); const j = x.river.indexOf(u); if (j >= 0) x.river.splice(j, 1); } const k = v.wall.indexOf(u, v.front); if (k >= 0) v.wall.splice(k, 1), v.wall.unshift(u), v.front++; o.push(u); } return o; };
  s.hand = s.hand.slice(0, 7); s.melds = [{ kind: 'pong', uids: take(31, 3) }, { kind: 'chi', uids: [...take(3, 1), ...take(4, 1), ...take(5, 1)] }]; v.seats[1].hand.length = 10; v.seats[1].melds = [{ kind: 'pong', uids: take(12, 3) }]; v.seats[2].hand.length = 10; v.seats[2].melds = [{ kind: 'kong', uids: take(28, 4) }]; v.seats[3].hand.length = 7; v.seats[3].melds = [{ kind: 'ankan', uids: take(20, 4) }, { kind: 'pong', uids: take(8, 3) }];
}
v.seats[0].drawn = v.wall[v.front++];
for (const [uid, p] of layout(v)) st.tiles.setPose(uid, p);
const last = v.seats[3].river.at(-1); if (last !== undefined) st.tiles.looks[last].glow = 1;
st.table.plate.draw(0, 0, v.wall.length - v.front - v.back); st.table.plate.setTurn(0);
st.resize(innerWidth, innerHeight, devicePixelRatio);
const steps = Number(q.get('t') ?? 3);
for (let i = 0; i < steps; i++) st.render(0.4);
const info = st.renderer.info.render;
(window as unknown as { LAB: unknown }).LAB = { ok: true, tris: info.triangles, calls: info.calls, st };
document.title = 'ready';
})();
