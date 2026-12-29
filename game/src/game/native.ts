/** HarmonyOS 原生壳注入的能力；在普通浏览器里不存在，一律走降级方案 */
interface NativeApi {
  getEnv(): string; ready(): void; loadSave(): string; saveSave(json: string): void; loadWallet(): string; saveWallet(json: string): void;
  requestCity(): void; vibrate(kind: string): void; exitApp(): void; log(m: string): void;
}
export interface CityFix { ok: boolean; reason: string; lat: number; lon: number; city: string }
type NativeEvent = 'back' | 'pause' | 'resume' | 'city';

const w = globalThis as unknown as { YueyunNative?: NativeApi; YueyunGame?: { onNative(e: NativeEvent, p: unknown): void } };
const handlers = new Map<NativeEvent, Set<(p: unknown) => void>>();

export const native = {
  get on(): boolean { return !!w.YueyunNative; },
  call<K extends keyof NativeApi>(fn: K, ...a: Parameters<NativeApi[K]>): ReturnType<NativeApi[K]> | undefined {
    try { return (w.YueyunNative?.[fn] as ((...x: unknown[]) => ReturnType<NativeApi[K]>) | undefined)?.call(w.YueyunNative, ...a); } catch { return undefined; }
  },
  listen(e: NativeEvent, fn: (p: unknown) => void): () => void { if (!handlers.has(e)) handlers.set(e, new Set()); handlers.get(e)!.add(fn); return () => handlers.get(e)!.delete(fn); },
  /** 请求大概位置；没有原生壳时用浏览器定位。等得久一点：老人可能要慢慢看完系统的授权提示 */
  city(): Promise<CityFix> {
    const fail = (reason: string): CityFix => ({ ok: false, reason, lat: 0, lon: 0, city: '' });
    if (w.YueyunNative) return new Promise((res) => { const off = native.listen('city', (p) => { off(); clearTimeout(t); res(p as CityFix); }); const t = setTimeout(() => { off(); res(fail('failed')); }, 120000); native.call('requestCity'); });
    if (!navigator.geolocation) return Promise.resolve(fail('failed'));
    return new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res({ ok: true, reason: '', lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100, city: '' }), (e) => res(fail(e.code === 1 ? 'denied' : 'failed')), { timeout: 12000, maximumAge: 3600e3 }));
  },
};
w.YueyunGame = { onNative: (e, p) => handlers.get(e)?.forEach((f) => f(p)) };
