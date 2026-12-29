import * as THREE from 'three';
import type { WeatherNow } from '../weather/types.js';

/** 一份「气氛」：由太阳高度 + 天气算出，天空、池水、灯光、雨雪全部读它 */
export interface Mood {
  top: THREE.Color; mid: THREE.Color; low: THREE.Color;   // 天顶 / 中段 / 天际（显示色）
  cloudLit: THREE.Color; cloudShade: THREE.Color;
  sun: THREE.Vector3; moon: THREE.Vector3; moonPhase: number;
  sunGlow: THREE.Color; sunDisc: number; stars: number; moonLit: number;
  cloud: number; rain: number; snow: number; fog: number; thunder: number; wind: number; wet: number;
  /** 环境亮度，用于花园 */
  ambient: THREE.Color; ambientK: number; direct: THREE.Color; directK: number; lightDir: THREE.Vector3;
  /** 牌桌灯光 */
  key: THREE.Color; keyK: number; keyDir: THREE.Vector3; sky: THREE.Color; ground: THREE.Color; hemiK: number;
  /** 枱面上的树影 / 窗花影强度 */
  dapple: number;
  /** 灯笼亮度 0..1 */
  lamp: number;
  exposure: number;
}

const c = (h: string) => new THREE.Color().setStyle(h, THREE.SRGBColorSpace);
/** 显示色：保持 sRGB 数值不转线性，天空着色器直接输出 */
const d = (h: string) => { const v = parseInt(h.slice(1), 16); return new THREE.Color().setRGB((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, THREE.LinearSRGBColorSpace); };

interface SkyKey { e: number; top: string; mid: string; low: string; lit: string; shade: string; glow: string; amb: string; ambK: number; dir: string; dirK: number }
const KEYS: SkyKey[] = [
  { e: -18, top: '#050b1f', mid: '#0c1b3a', low: '#1b3050', lit: '#2b3d5c', shade: '#0d1830', glow: '#000000', amb: '#5b78b8', ambK: 0.36, dir: '#a9c3ff', dirK: 0.42 },
  { e: -7, top: '#0d1b42', mid: '#2a3a6c', low: '#6d5a7c', lit: '#5a5a86', shade: '#22284e', glow: '#5b3040', amb: '#7484bd', ambK: 0.46, dir: '#b0b4e8', dirK: 0.4 },
  { e: -1, top: '#2a4483', mid: '#8b6a9c', low: '#ff9a5c', lit: '#ff9f7a', shade: '#5b4a7c', glow: '#ff7a3a', amb: '#b79bb4', ambK: 0.72, dir: '#ff9a5a', dirK: 0.9 },
  { e: 6, top: '#3d74c0', mid: '#a9bfe0', low: '#ffd29a', lit: '#fff0d8', shade: '#a58fa8', glow: '#ffb060', amb: '#cfc9d6', ambK: 0.95, dir: '#ffc07a', dirK: 2.0 },
  { e: 22, top: '#2c74cc', mid: '#74b0e8', low: '#cbe5f5', lit: '#ffffff', shade: '#b8c8da', glow: '#ffe6b0', amb: '#cfe2f6', ambK: 1.15, dir: '#fff0d2', dirK: 2.8 },
  { e: 60, top: '#1d6bcb', mid: '#62a8ea', low: '#bfe1f6', lit: '#ffffff', shade: '#bccde0', glow: '#fff3cf', amb: '#d3e6fa', ambK: 1.25, dir: '#fff8e8', dirK: 3.0 },
];

const mixD = (a: string, b: string, k: number) => d(a).lerp(d(b), k);
const mixC = (a: string, b: string, k: number) => c(a).lerp(c(b), k);
const lum = (x: THREE.Color) => x.r * 0.3 + x.g * 0.59 + x.b * 0.11;

export function computeMood(w: WeatherNow): Mood {
  const e = THREE.MathUtils.clamp(w.sunElevation, -18, 60);
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].e < e) i++;
  const A = KEYS[i], B = KEYS[i + 1], k = THREE.MathUtils.clamp((e - A.e) / (B.e - A.e), 0, 1);
  const n = (f: 'ambK' | 'dirK') => A[f] + (B[f] - A[f]) * k;
  const day = THREE.MathUtils.smoothstep(e, -6, 10);
  const overcast = w.cloud ** 2;                      // 云多到遮住太阳才明显变灰
  const dark = Math.max(w.rain * 0.55, w.thunder * 0.62, w.snow * 0.3);

  const grey = d('#222f47').lerp(d('#9db0bd'), day), greyLow = d('#42536f').lerp(d('#c9d4da'), day);
  const g = Math.max(overcast * 0.94, w.rain > 0 ? 0.9 : 0, w.fog * 0.95);
  const tint = (a: THREE.Color, b: THREE.Color) => a.lerp(b, g).multiplyScalar(1 - dark * 0.55);
  const top = tint(mixD(A.top, B.top, k), grey.clone().multiplyScalar(0.86)), mid = tint(mixD(A.mid, B.mid, k), grey), low = tint(mixD(A.low, B.low, k), greyLow);

  const az = (w.sunAzimuth * Math.PI) / 180, se = (Math.max(w.sunElevation, -12) * Math.PI) / 180;
  // 游戏里园景朝南：太阳从左边升起、右边落下，始终在画面里可见
  const side = THREE.MathUtils.clamp((w.sunAzimuth - 180) / 90, -1, 1);
  const sun = new THREE.Vector3(side * 0.62, Math.sin(se) * 0.8 + 0.02, -0.9).normalize();
  const moon = new THREE.Vector3(0.13, 0.088, -1).normalize();   // 月亮低低挂在湖面上方，对局时也看得到
  const night = 1 - day;
  const lightDir = new THREE.Vector3().copy(night > 0.6 ? new THREE.Vector3(0.45, 0.8, -0.5) : new THREE.Vector3(Math.sin(az) * -0.7 || 0.3, Math.max(0.28, Math.sin(se)), -0.55)).normalize();
  if (!Number.isFinite(lightDir.x)) lightDir.set(0.4, 0.8, -0.4);

  const clear = 1 - Math.max(overcast, w.rain > 0 ? 0.92 : 0, w.fog * 0.8);
  const lamp = THREE.MathUtils.clamp(Math.max(1 - THREE.MathUtils.smoothstep(e, -3, 9), dark * 0.75, w.fog * 0.35, overcast * 0.18), 0, 1);
  const warm = c('#ffc27a'), dayKey = mixC(A.dir, B.dir, k).lerp(c('#dfe9f2'), 1 - clear);
  const keyDay = 2.5 + 1.0 * clear - dark * 0.7, keyNight = 2.75;

  return {
    top, mid, low,
    cloudLit: tint(mixD(A.lit, B.lit, k), greyLow.clone().multiplyScalar(0.98)), cloudShade: tint(mixD(A.shade, B.shade, k), grey.clone().multiplyScalar(0.8)),
    sun, moon, moonPhase: w.moonPhase, sunGlow: mixD(A.glow, B.glow, k).multiplyScalar(clear), sunDisc: clear * THREE.MathUtils.smoothstep(e, -3, 1), stars: night * clear, moonLit: night * (0.25 + 0.75 * clear) * (w.rain > 0 ? 0.1 : 1),
    cloud: w.cloud, rain: w.rain, snow: w.snow, fog: w.fog, thunder: w.thunder, wind: w.wind, wet: Math.min(1, w.rain * 1.6),
    ambient: mixC(A.amb, B.amb, k).lerp(c('#b9c6d0'), g * 0.7), ambientK: n('ambK') * (1 - dark * 0.4) * (1 + g * 0.12 * day),
    direct: mixC(A.dir, B.dir, k), directK: n('dirK') * (0.12 + 0.88 * clear) * (1 - dark * 0.5), lightDir,
    // 牌桌：白天是斜照进来的日光，入夜换成头顶的宫灯；任何天气都保证牌面看得清
    key: dayKey.lerp(warm, lamp * 0.9), keyK: THREE.MathUtils.lerp(keyDay, keyNight, lamp),
    keyDir: new THREE.Vector3(side * 0.55 + 0.22, 1, -0.62).lerp(new THREE.Vector3(-0.16, 1, -0.2), lamp).normalize(),
    sky: mixC(A.amb, B.amb, k).lerp(c('#fff6e6'), 0.55).lerp(c('#ffe2ba'), lamp * 0.6), ground: c('#6d5136'), hemiK: THREE.MathUtils.lerp(1.55, 1.1, night) * (1 - dark * 0.12),
    dapple: clear * day * 0.85 + night * 0.18, lamp, exposure: 1 + lum(top) * 0,
  };
}

/** 平滑过渡：天气变化时用几秒钟慢慢换过去 */
export function lerpMood(a: Mood, b: Mood, k: number, out: Mood): void {
  for (const key of Object.keys(a) as (keyof Mood)[]) {
    const x = a[key], y = b[key];
    if (typeof x === 'number') (out[key] as number) = x + ((y as number) - x) * k;
    else if (x instanceof THREE.Color) (out[key] as THREE.Color).lerpColors(x, y as THREE.Color, k);
    else (out[key] as THREE.Vector3).lerpVectors(x as THREE.Vector3, y as THREE.Vector3, k).normalize();
  }
}

export function cloneMood(m: Mood): Mood {
  const o = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(m)) o[k] = typeof v === 'number' ? v : (v as THREE.Color | THREE.Vector3).clone();
  return o as unknown as Mood;
}
