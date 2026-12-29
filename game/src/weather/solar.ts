const RAD = Math.PI / 180;

/** 太阳高度角与方位角（度）。方位角：北 0、东 90、南 180、西 270 */
export function sunPosition(date: Date, lat: number, lon: number): { elevation: number; azimuth: number } {
  const d = date.getTime() / 86400000 - 10957.5;                       // 自 J2000 起的天数
  const g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * RAD - ra, p = lat * RAD;
  const el = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(ha));
  return { elevation: el / RAD, azimuth: (az / RAD + 360) % 360 };
}

/** 月相 0..1：0 新月、0.25 上弦、0.5 满月、0.75 下弦 */
export function moonPhase(date: Date): number {
  const days = date.getTime() / 86400000 - 10962.7597;                 // 2000-01-06 18:14 UTC 新月
  return (((days / 29.530588853) % 1) + 1) % 1;
}
