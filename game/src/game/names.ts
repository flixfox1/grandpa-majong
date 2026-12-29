/** 番种：名称、番数、说明与示例牌（用于番数表与结算） */
export interface FanInfo { key: string; name: string; fan: string; note: string; ex: number[] }
const W = 0, P = 9, S = 18, E = 27, SO = 28, X = 29, N = 30, Z = 31, F = 32, B = 33;
export const FAN_TABLE: FanInfo[] = [
  { key: 'jihu', name: '鸡胡', fan: '0', note: '凑齐四组牌加一对眼就能胡，没有番也赢一份底', ex: [W + 1, W + 2, W + 3, P + 4, P + 4, P + 4, S + 5, S + 6, S + 7, E, E, E, F, F] },
  { key: 'pinghu', name: '平胡', fan: '1', note: '四组都是顺子', ex: [W, W + 1, W + 2, W + 4, W + 5, W + 6, P + 2, P + 3, P + 4, S + 5, S + 6, S + 7, P + 7, P + 7] },
  { key: 'menqing', name: '门前清', fan: '1', note: '没有吃、碰、明杠过', ex: [] },
  { key: 'zimo', name: '自摸', fan: '1', note: '自己摸到胡的那张牌', ex: [] },
  { key: 'noFlower', name: '无花', fan: '1', note: '整局没有摸到花牌', ex: [] },
  { key: 'seatFlower', name: '正花', fan: '1', note: '花牌的号数和自己的座位相同，每张一番', ex: [34, 38] },
  { key: 'oneSetFlower', name: '一台花', fan: '2', note: '集齐春夏秋冬，或者梅兰菊竹', ex: [34, 35, 36, 37] },
  { key: 'sanyuan', name: '番子', fan: '1', note: '中、发、白凑成三张，每组一番', ex: [Z, Z, Z] },
  { key: 'roundWind', name: '圈风', fan: '1', note: '当前是哪个风圈，就凑三张哪个风', ex: [E, E, E] },
  { key: 'seatWind', name: '门风', fan: '1', note: '自己坐哪个风位，就凑三张哪个风', ex: [SO, SO, SO] },
  { key: 'duiduihu', name: '对对胡', fan: '3', note: '四组都是三张一样的', ex: [W + 1, W + 1, W + 1, P + 4, P + 4, P + 4, S + 6, S + 6, S + 6, N, N, N, B, B] },
  { key: 'hunyise', name: '混一色', fan: '3', note: '只有一种花色，再加上字牌', ex: [P, P + 1, P + 2, P + 4, P + 4, P + 4, P + 6, P + 7, P + 8, E, E, E, Z, Z] },
  { key: 'huayaojiu', name: '花幺九', fan: '4', note: '全部是一、九和字牌凑成的刻子（已含对对胡）', ex: [W, W, W, W + 8, W + 8, W + 8, P, P, P, N, N, N, F, F] },
  { key: 'xiaosanyuan', name: '小三元', fan: '5', note: '中发白有两组三张，另一种做眼', ex: [Z, Z, Z, F, F, F, B, B, W + 2, W + 3, W + 4, S + 6, S + 6, S + 6] },
  { key: 'xiaosixi', name: '小四喜', fan: '6', note: '四种风有三组三张，另一种做眼', ex: [E, E, E, SO, SO, SO, X, X, X, N, N, P + 2, P + 3, P + 4] },
  { key: 'qingyise', name: '清一色', fan: '7', note: '整副牌只有一种花色，没有字牌', ex: [S, S + 1, S + 2, S + 2, S + 3, S + 4, S + 5, S + 5, S + 5, S + 6, S + 7, S + 8, S + 8, S + 8] },
  { key: 'dasanyuan', name: '大三元', fan: '8', note: '中、发、白三组全齐', ex: [Z, Z, Z, F, F, F, B, B, B, W + 3, W + 4, W + 5, P + 7, P + 7] },
  { key: 'kankanhu', name: '坎坎胡', fan: '8', note: '四组三张都是自己摸齐的，没有碰过', ex: [] },
  { key: 'eightFlowers', name: '八仙过海', fan: '8', note: '八张花牌全部摸齐', ex: [34, 35, 36, 37, 38, 39, 40, 41] },
  { key: 'ziyise', name: '字一色', fan: '10', note: '全部都是字牌', ex: [E, E, E, SO, SO, SO, N, N, N, Z, Z, Z, B, B] },
  { key: 'qingyaojiu', name: '清幺九', fan: '10', note: '全部是一和九的刻子', ex: [W, W, W, W + 8, W + 8, W + 8, P, P, P, S + 8, S + 8, S + 8, S, S] },
  { key: 'jiulianbaodeng', name: '九子连环', fan: '10', note: '同一花色 1112345678999 再加任意一张', ex: [W, W, W, W + 1, W + 2, W + 3, W + 4, W + 5, W + 6, W + 7, W + 8, W + 8, W + 8, W + 4] },
  { key: 'dasixi', name: '大四喜', fan: '13', note: '东南西北四组全齐', ex: [E, E, E, SO, SO, SO, X, X, X, N, N, N, F, F] },
  { key: 'shibaluohan', name: '十八罗汉', fan: '13', note: '四副杠再加一对眼', ex: [] },
  { key: 'shisanyao', name: '十三幺', fan: '13', note: '十三种一、九、字牌各一张，再加其中一张', ex: [W, W + 8, P, P + 8, S, S + 8, E, SO, X, N, Z, F, B, B] },
  { key: 'gangshangkaihua', name: '杠上开花', fan: '1', note: '开杠之后补到的牌正好胡', ex: [] },
  { key: 'qianggang', name: '抢杠', fan: '1', note: '别人加杠的那张正好是你要的', ex: [] },
  { key: 'haidi', name: '海底捞月', fan: '1', note: '最后一张牌胡', ex: [] },
  { key: 'tianhu', name: '天胡', fan: '13', note: '庄家一开局就胡', ex: [] },
  { key: 'dihu', name: '地胡', fan: '13', note: '闲家第一次摸牌就胡', ex: [] },
  { key: 'renhu', name: '人胡', fan: '10', note: '庄家打出第一张就胡', ex: [] },
];
const BY = new Map(FAN_TABLE.map((f) => [f.key, f]));
export function fanName(key: string): string { return BY.get(key)?.name ?? key; }

const NUM = '一二三四五六七八九', HON = ['东风', '南风', '西风', '北风', '红中', '发财', '白板', '春', '夏', '秋', '冬', '梅', '兰', '菊', '竹'];
export function tileName(t: number): string { return t < 27 ? NUM[t % 9] + '万筒索'[Math.floor(t / 9)] : HON[t - 27]; }
