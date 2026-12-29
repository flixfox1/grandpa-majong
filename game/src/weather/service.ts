import type { WeatherPref } from '../game/config.js';
import { CITIES, guessCity, type City } from './cities.js';
import { moonPhase, sunPosition } from './solar.js';
import { SKY, type SkyKind, type WeatherNow } from './types.js';

export interface Live { kind: SkyKind; temp: number; cloud: number; wind: number; at: number; lat: number; lon: number }
export interface WeatherInfo extends WeatherNow { city: string; label: string; night: boolean; phase: 'dawn' | 'day' | 'dusk' | 'night' }

export const KIND_NAME: Record<SkyKind, string> = { clear: '晴', cloud: '多云', overcast: '阴', fog: '有雾', drizzle: '小雨', rain: '下雨', heavy: '大雨', thunder: '雷雨', snow: '下雪' };
export const TIMES = { auto: '跟时间走', dawn: '清晨', noon: '中午', dusk: '黄昏', night: '夜晚' } as const;
const TIME_SUN: Record<string, [number, number]> = { dawn: [4, 95], noon: [58, 180], dusk: [2.2, 262], night: [-18, 300] };

/** WMO 天气代码 → 游戏里的九种天气 */
export function kindOfWmo(code: number): SkyKind {
  if (code <= 1) return 'clear'; if (code === 2) return 'cloud'; if (code === 3) return 'overcast'; if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'; if (code >= 95) return 'thunder';
  if (code === 65 || code === 82) return 'heavy'; if (code === 63 || code === 66 || code === 67 || code === 81) return 'rain';
  return 'drizzle';
}
/** 挪威气象局 symbol_code → 九种天气 */
export function kindOfMet(sym: string): SkyKind {
  if (/thunder/.test(sym)) return 'thunder'; if (/snow|sleet/.test(sym)) return 'snow'; if (/heavyrain/.test(sym)) return 'heavy'; if (/lightrain/.test(sym)) return 'drizzle'; if (/rain/.test(sym)) return 'rain';
  if (/fog/.test(sym)) return 'fog'; if (/^cloudy/.test(sym)) return 'overcast'; if (/partlycloudy/.test(sym)) return 'cloud'; return 'clear';
}

async function json(url: string): Promise<unknown> {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 9000);
  try { const r = await fetch(url, { signal: ac.signal, cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); return await r.json(); } finally { clearTimeout(t); }
}

export async function fetchOpenMeteo(lat: number, lon: number): Promise<Live> {
  const o = await json(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,precipitation&timezone=auto`) as { current?: Record<string, number> };
  const c = o.current; if (!c || typeof c.weather_code !== 'number' || typeof c.temperature_2m !== 'number') throw new Error('bad data');
  return { kind: kindOfWmo(c.weather_code), temp: Math.round(c.temperature_2m), cloud: (c.cloud_cover ?? 50) / 100, wind: Math.min(1, (c.wind_speed_10m ?? 8) / 45), at: Date.now(), lat, lon };
}
export async function fetchMetNo(lat: number, lon: number): Promise<Live> {
  const o = await json(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`) as { properties?: { timeseries?: { data: { instant: { details: Record<string, number> }; next_1_hours?: { summary: { symbol_code: string } } } }[] } };
  const d = o.properties?.timeseries?.[0]?.data; if (!d?.next_1_hours) throw new Error('bad data'); const i = d.instant.details;
  return { kind: kindOfMet(d.next_1_hours.summary.symbol_code), temp: Math.round(i.air_temperature), cloud: (i.cloud_area_fraction ?? 50) / 100, wind: Math.min(1, ((i.wind_speed ?? 2) * 3.6) / 45), at: Date.now(), lat, lon };
}

const CACHE = 'yueyun.weather', FRESH = 3 * 3600e3;

/** 天气来源的优先次序：手动 → 实时（开放气象接口）→ 三小时内的缓存 → 只看时间 */
export class WeatherService {
  live: Live | null = null;
  onChange: ((w: WeatherInfo, first: boolean) => void) | null = null;
  private pref: WeatherPref; private fix: { name: string; lat: number; lon: number } | null; private key = ''; private job: Promise<boolean> | null = null; private timer = 0;

  constructor(pref: WeatherPref, fix: { name: string; lat: number; lon: number } | null) {
    this.pref = pref; this.fix = fix;
    try { const c = JSON.parse(localStorage.getItem(CACHE) ?? 'null') as Live | null; if (c && c.kind in SKY && Date.now() - c.at < FRESH) this.live = c; } catch { /* 无缓存 */ }
  }
  get place(): City { if (this.pref.city === 'gps' && this.fix) return { id: 'gps', ...this.fix }; return CITIES.find((c) => c.id === this.pref.city) ?? guessCity(); }

  start(): void { this.emit(true); void this.refresh(); clearInterval(this.timer); this.timer = window.setInterval(() => { this.emit(false); if (!this.live || Date.now() - this.live.at > 20 * 60e3) void this.refresh(); }, 60e3); }
  configure(pref: WeatherPref, fix: { name: string; lat: number; lon: number } | null): Promise<boolean> { this.pref = pref; this.fix = fix; const p = this.place; if (this.live && (this.live.lat !== p.lat || this.live.lon !== p.lon)) this.live = null; this.emit(false); return this.refresh(); }

  /** 同一时间只有一个请求在跑；途中换了城市，就接着查新的城市 */
  refresh(): Promise<boolean> { if (this.pref.mode === 'manual') return Promise.resolve(false); return (this.job ??= this.pull().finally(() => { this.job = null; })); }
  private async pull(): Promise<boolean> {
    for (let i = 0; i < 8 && this.pref.mode === 'auto'; i++) {
      const p = this.place, same = () => this.place.lat === p.lat && this.place.lon === p.lon;
      try {
        const l = await fetchOpenMeteo(p.lat, p.lon).catch(() => fetchMetNo(p.lat, p.lon)); if (!same()) continue;
        this.live = l; try { localStorage.setItem(CACHE, JSON.stringify(l)); } catch { /* 忽略 */ } this.emit(false); return true;
      } catch { if (same()) return false; }
    }
    return false;
  }

  compute(date = new Date()): WeatherInfo {
    const p = this.place, m = this.pref.mode === 'manual', live = !m && this.live && Date.now() - this.live.at < FRESH && this.live.lat === p.lat && this.live.lon === p.lon ? this.live : null;
    let { elevation, azimuth } = sunPosition(date, p.lat, p.lon); if (m && TIME_SUN[this.pref.time]) [elevation, azimuth] = TIME_SUN[this.pref.time];
    const kind = (m && this.pref.kind in SKY ? this.pref.kind : live?.kind ?? 'clear') as SkyKind, s = { ...SKY[kind] };
    if (live) { if (kind === 'clear' || kind === 'cloud') s.cloud = Math.min(0.72, Math.max(s.cloud * 0.6, live.cloud * 0.8)); s.wind = Math.max(s.wind * 0.6, live.wind); }
    const phase = elevation < -7 ? 'night' : elevation < 9 ? (azimuth < 180 ? 'dawn' : 'dusk') : 'day';
    const src = m ? 'manual' : live ? 'live' : 'clock', name = kind === 'clear' && elevation < -3 ? '晴夜' : KIND_NAME[kind];
    return { kind, temp: live?.temp ?? null, sunElevation: elevation, sunAzimuth: azimuth, moonPhase: moonPhase(date), ...s, source: src, city: p.name, label: name, night: elevation < -3, phase };
  }
  private emit(first: boolean): void { const w = this.compute(), k = `${w.kind}/${w.temp}/${Math.round(w.sunElevation * 2)}/${Math.round(w.cloud * 10)}/${w.source}/${w.city}`; if (k === this.key && !first) return; this.key = k; this.onChange?.(w, first); }
}
