/*
 * 本文件移植自 peterkuo/hongkong-mahjong（commit 2a7fa6b）的 mahjong-tiles.js
 * MIT License, Copyright (c) 2026 TaiOne —— 完整许可证见 THIRD_PARTY_NOTICES.md
 *
 * 粤韵雀局的改动：
 *   - 改为 ES 模块；去掉 SVG 牌面（本作用 3D 牌面贴图）
 *   - 花牌次序改为实体麻将牌面上的编号：1 梅 2 蘭 3 菊 4 竹
 *   - 「條」统一写作广东叫法「索」
 */
const WAN_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_CN = ['東', '南', '西', '北', '中', '發', '白'];
const HONOR_IDX = ['E', 'S', 'W', 'N', 'C', 'F', 'B'];
const FLOWER_CN = ['春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹'];
const FLOWER_IDX = ['S1', 'S2', 'S3', 'S4', 'F1', 'F2', 'F3', 'F4'];



function tileType(uid) {
  if (uid >= 136 && uid <= 143) return 34 + (uid - 136);
  return Math.floor(uid / 4);
}

function isFlower(uid) {
  return uid >= 136 && uid <= 143;
}

function isFlowerType(t) {
  return t >= 34 && t <= 41;
}

function isHonorType(t) {
  return t >= 27 && t <= 33;
}

function isSuitedType(t) {
  return t >= 0 && t <= 26;
}

function suitOfType(t) {
  if (t >= 0 && t <= 8) return 0;   // 萬 m
  if (t >= 9 && t <= 17) return 1;  // 筒 p
  if (t >= 18 && t <= 26) return 2; // 條 s
  if (t >= 27 && t <= 33) return 3; // 字 z
  return 4;                         // 花 f
}

function rankOfType(t) {
  if (t <= 26) return (t % 9) + 1;
  if (t <= 33) return t - 26; // 1..7
  return ((t - 34) % 4) + 1;  // flower seat number 1..4
}

function flowerGroup(t) {
  // 0 = season (春夏秋冬 34..37), 1 = plant (梅蘭竹菊 38..41)
  return t >= 38 ? 1 : 0;
}

function tileCode(t) {
  if (t <= 8) return (t + 1) + 'm';
  if (t <= 17) return (t - 8) + 'p';
  if (t <= 26) return (t - 17) + 's';
  if (t <= 33) return HONOR_IDX[t - 27];
  if (t <= 41) return FLOWER_IDX[t - 34];
  return '?';
}

function parseTileCode(code) {
  const s = String(code || '').trim();
  const m = /^([1-9])([mps])$/i.exec(s);
  if (m) {
    const r = Number(m[1]) - 1;
    const su = m[2].toLowerCase();
    return su === 'm' ? r : su === 'p' ? 9 + r : 18 + r;
  }
  const u = s.toUpperCase();
  const hi = HONOR_IDX.indexOf(u);
  if (hi >= 0) return 27 + hi;
  const fi = FLOWER_IDX.indexOf(u);
  if (fi >= 0) return 34 + fi;
  const hcn = HONOR_CN.indexOf(s);
  if (hcn >= 0) return 27 + hcn;
  const fcn = FLOWER_CN.indexOf(s);
  if (fcn >= 0) return 34 + fcn;
  return -1;
}

function tileLabel(t, compact) {
  if (t >= 0 && t <= 8) return compact ? (t + 1) + '萬' : WAN_CN[t] + '萬';
  if (t >= 9 && t <= 17) return (t - 8) + '筒';
  if (t >= 18 && t <= 26) return (t - 17) + '索';
  if (t >= 27 && t <= 33) return HONOR_CN[t - 27];
  if (t >= 34 && t <= 41) return FLOWER_CN[t - 34];
  return '?';
}

function tileLabelFromUid(uid, compact) {
  return tileLabel(tileType(uid), compact);
}

function sortTiles(uids) {
  return uids.slice().sort((a, b) => {
    const ta = tileType(a), tb = tileType(b);
    if (ta !== tb) return ta - tb;
    return a - b;
  });
}

function buildDeckUids(withFlowers) {
  const n = withFlowers === false ? 136 : 144;
  const out = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}

export {
  WAN_CN,
  HONOR_CN,
  HONOR_IDX,
  FLOWER_CN,
  FLOWER_IDX,
  tileType,
  isFlower,
  isFlowerType,
  isHonorType,
  isSuitedType,
  suitOfType,
  rankOfType,
  flowerGroup,
  tileCode,
  parseTileCode,
  tileLabel,
  tileLabelFromUid,
  sortTiles,
  buildDeckUids
};
