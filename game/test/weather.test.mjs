import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './load.mjs';
const S = await load('src/weather/solar.ts'), W = await load('src/weather/service.ts'), C = await load('src/weather/cities.ts');

test('太阳位置：广州夏至正午接近天顶，午夜在地平线下', () => {
  const noon = S.sunPosition(new Date('2026-06-21T04:28:00Z'), 23.13, 113.26); assert.ok(noon.elevation > 88, String(noon.elevation));
  assert.ok(S.sunPosition(new Date('2026-06-21T16:30:00Z'), 23.13, 113.26).elevation < -40);
});
test('太阳位置：广州 2026-12-29 日出约 07:06、日落约 17:51（北京时间）', () => {
  const at = (h, m) => S.sunPosition(new Date(Date.UTC(2026, 11, 29, h - 8, m)), 23.13, 113.26);
  assert.ok(Math.abs(at(7, 6).elevation + 0.83) < 1.2, String(at(7, 6).elevation)); assert.ok(Math.abs(at(17, 51).elevation + 0.83) < 1.2, String(at(17, 51).elevation));
  assert.ok(at(8, 0).azimuth < 180 && at(16, 0).azimuth > 180);
});
test('月相：2026-08-28 满月、2026-08-12 新月附近', () => {
  assert.ok(Math.abs(S.moonPhase(new Date('2026-08-28T04:18:00Z')) - 0.5) < 0.03); const n = S.moonPhase(new Date('2026-08-12T17:37:00Z')); assert.ok(Math.min(n, 1 - n) < 0.03, String(n));
});
test('天气代码映射', () => {
  const m = { 0: 'clear', 2: 'cloud', 3: 'overcast', 45: 'fog', 51: 'drizzle', 61: 'drizzle', 63: 'rain', 65: 'heavy', 75: 'snow', 82: 'heavy', 95: 'thunder', 99: 'thunder' };
  for (const [k, v] of Object.entries(m)) assert.equal(W.kindOfWmo(Number(k)), v, k);
  assert.equal(W.kindOfMet('rainandthunder'), 'thunder'); assert.equal(W.kindOfMet('partlycloudy_night'), 'cloud'); assert.equal(W.kindOfMet('lightrainshowers_day'), 'drizzle'); assert.equal(W.kindOfMet('clearsky_day'), 'clear');
});
test('联网成功用实时天气；两个接口都断开时按时间显示；坏数据不采用', async () => {
  const old = globalThis.fetch; globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} };
  const pref = { mode: 'auto', city: 'hk', kind: 'clear', time: 'auto' };
  try {
    globalThis.fetch = async (u) => { assert.match(String(u), /latitude=22\.32&longitude=114\.17/); return new Response(JSON.stringify({ current: { temperature_2m: 27.6, weather_code: 63, cloud_cover: 96, wind_speed_10m: 18, precipitation: 3.1 } })); };
    const a = new W.WeatherService(pref, null); assert.equal(await a.refresh(), true); const w = a.compute(); assert.deepEqual([w.kind, w.temp, w.source, w.city], ['rain', 28, 'live', '香港']);
    globalThis.fetch = async () => { throw new TypeError('offline'); }; const b = new W.WeatherService(pref, null); assert.equal(await b.refresh(), false); assert.equal(b.compute().source, 'clock');
    globalThis.fetch = async () => new Response('{"current":{}}'); const c = new W.WeatherService(pref, null); assert.equal(await c.refresh(), false); assert.equal(c.compute().source, 'clock');
    const d = new W.WeatherService({ mode: 'manual', city: 'hk', kind: 'snow', time: 'night' }, null).compute(); assert.deepEqual([d.kind, d.night, d.source], ['snow', true, 'manual']);
  } finally { globalThis.fetch = old; }
});
test('连点两个城市：前一个还没查完就换，最后一定显示后一个城市的天气', async () => {
  const old = globalThis.fetch; globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {} };
  try {
    globalThis.fetch = async (u) => { const hk = /latitude=22\.32/.test(String(u)); await new Promise((r) => setTimeout(r, hk ? 40 : 10)); return new Response(JSON.stringify({ current: { temperature_2m: hk ? 27 : 3, weather_code: hk ? 63 : 0 } })); };
    const s = new W.WeatherService({ mode: 'auto', city: 'hk', kind: 'clear', time: 'auto' }, null), first = s.refresh(), second = s.configure({ mode: 'auto', city: 'bj', kind: 'clear', time: 'auto' }, null);
    assert.equal(await second, true); await first; const w = s.compute(); assert.deepEqual([w.city, w.kind, w.temp, w.source], ['北京', 'clear', 3, 'live']);
  } finally { globalThis.fetch = old; }
});
test('定位没给城市名时用附近的城市名，离得远就不乱认', () => {
  assert.equal(C.cityNear(23.05, 113.1), '佛山'); assert.equal(C.cityNear(22.3, 114.2), '香港'); assert.equal(C.cityNear(30.57, 104.07), ''); assert.equal(C.cityNear(0, 0), '');
});
