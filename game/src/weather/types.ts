export type SkyKind = 'clear' | 'cloud' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'heavy' | 'thunder' | 'snow';

/** 场景需要的全部天气信息；数值都归一到 0..1，角度用度 */
export interface WeatherNow {
  kind: SkyKind;
  temp: number | null;
  sunElevation: number;
  sunAzimuth: number;
  moonPhase: number;
  cloud: number; rain: number; snow: number; fog: number; thunder: number; wind: number;
  /** live 实时天气；clock 只按本地时间；manual 手动选择 */
  source: 'live' | 'clock' | 'manual';
}

export const SKY: Record<SkyKind, Pick<WeatherNow, 'cloud' | 'rain' | 'snow' | 'fog' | 'thunder' | 'wind'>> = {
  clear: { cloud: 0.18, rain: 0, snow: 0, fog: 0, thunder: 0, wind: 0.25 },
  cloud: { cloud: 0.55, rain: 0, snow: 0, fog: 0, thunder: 0, wind: 0.35 },
  overcast: { cloud: 0.96, rain: 0, snow: 0, fog: 0.08, thunder: 0, wind: 0.35 },
  fog: { cloud: 0.8, rain: 0, snow: 0, fog: 0.85, thunder: 0, wind: 0.1 },
  drizzle: { cloud: 0.9, rain: 0.32, snow: 0, fog: 0.15, thunder: 0, wind: 0.3 },
  rain: { cloud: 0.98, rain: 0.62, snow: 0, fog: 0.2, thunder: 0, wind: 0.45 },
  heavy: { cloud: 1, rain: 1, snow: 0, fog: 0.3, thunder: 0, wind: 0.7 },
  thunder: { cloud: 1, rain: 0.95, snow: 0, fog: 0.25, thunder: 1, wind: 0.8 },
  snow: { cloud: 0.95, rain: 0, snow: 0.8, fog: 0.25, thunder: 0, wind: 0.25 },
};
