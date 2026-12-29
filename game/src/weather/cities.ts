export interface City { id: string; name: string; lat: number; lon: number }
const c = (id: string, name: string, lat: number, lon: number): City => ({ id, name, lat, lon });
export const CITIES: City[] = [
  c('gz', '广州', 23.13, 113.26), c('fs', '佛山', 23.02, 113.12), c('sz', '深圳', 22.54, 114.06), c('dg', '东莞', 23.02, 113.75), c('zs', '中山', 22.52, 113.39), c('zh', '珠海', 22.27, 113.58),
  c('hk', '香港', 22.32, 114.17), c('mo', '澳门', 22.19, 113.54), c('jm', '江门', 22.58, 113.08), c('hz', '惠州', 23.11, 114.42), c('zq', '肇庆', 23.05, 112.47), c('qy', '清远', 23.68, 113.06),
  c('sg', '韶关', 24.81, 113.6), c('zj', '湛江', 21.27, 110.36), c('mm', '茂名', 21.66, 110.93), c('yj', '阳江', 21.86, 111.98), c('st', '汕头', 23.35, 116.68), c('nn', '南宁', 22.82, 108.37),
  c('wz', '梧州', 23.48, 111.28), c('hai', '海口', 20.04, 110.32), c('bj', '北京', 39.9, 116.41), c('sh', '上海', 31.23, 121.47), c('sgp', '新加坡', 1.35, 103.82), c('kl', '吉隆坡', 3.14, 101.69),
  c('syd', '悉尼', -33.87, 151.21), c('mel', '墨尔本', -37.81, 144.96), c('yvr', '温哥华', 49.28, -123.12), c('yyz', '多伦多', 43.65, -79.38), c('sfo', '旧金山', 37.77, -122.42), c('lax', '洛杉矶', 34.05, -118.24), c('nyc', '纽约', 40.71, -74.01), c('ldn', '伦敦', 51.51, -0.13),
];
const ZONES: Record<string, string> = { 'Asia/Shanghai': 'gz', 'Asia/Chongqing': 'gz', 'Asia/Hong_Kong': 'hk', 'Asia/Macau': 'mo', 'Asia/Macao': 'mo', 'Asia/Singapore': 'sgp', 'Asia/Kuala_Lumpur': 'kl', 'Australia/Sydney': 'syd', 'Australia/Melbourne': 'mel', 'America/Vancouver': 'yvr', 'America/Toronto': 'yyz', 'America/Los_Angeles': 'sfo', 'America/New_York': 'nyc', 'Europe/London': 'ldn' };
/** 还没定位、也没选城市时，按平板的时区猜一个 */
export function guessCity(): City { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* 用默认 */ } return CITIES.find((x) => x.id === ZONES[z]) ?? CITIES[0]; }
/** 定位没有给出城市名时，用附近（45 公里内）认识的城市名 */
export function cityNear(lat: number, lon: number): string { let name = '', near = 45; for (const x of CITIES) { const d = 111 * Math.hypot(x.lat - lat, (x.lon - lon) * Math.cos((lat * Math.PI) / 180)); if (d < near) { near = d; name = x.name; } } return name; }
