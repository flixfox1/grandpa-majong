import * as THREE from 'three';
import type { MeldKind } from '../engine/core.js';

/** 牌的尺寸：宽 1 为一个长度单位（约合 3.2 厘米） */
export const TW = 1, TH = 1.34, TD = 0.76;
export const PLATE = 3.3;                  // 中央罗盘半宽
const GAP = 0.03;
export const RIVER_SCALE = 1.15;           // 打出的牌也略微放大
const RIVER0 = 3.62 + (TH * RIVER_SCALE) / 2; // 牌河第一行中心
const WALL_D = 9.36;                       // 牌墙到桌心
const HAND_D = 10.95;                      // 三家电脑手牌到桌心
export const OWN_SCALE = 1.5;              // 自己的手牌放大一半，方便长辈看清
export const OWN_TILT = 0.7;               // 手牌向后仰（弧度）
export const OWN_Z = 11.95;
const OWN_MELD = 1.16;                     // 自己碰、杠出来的牌
/** 十四张手牌排满时的总宽，镜头按它取景 */
export const OWN_WIDTH = 14 * (TW + 0.02) * OWN_SCALE + 0.35;

export interface VMeld { kind: MeldKind; uids: number[] }
export interface VSeat {
  hand: number[];
  /** 刚摸进来的那张，单独摆在最右边 */
  drawn: number | null;
  melds: VMeld[];
  flowers: number[];
  river: number[];
  /** 牌局结束后摊牌 */
  open: boolean;
}
export interface VState {
  seats: VSeat[];
  /** 牌墙：wall[i] 是第 i 张被摸走的牌；front/back 为头尾已摸走的张数 */
  wall: number[];
  front: number;
  back: number;
  dealer: number;
  offset: number;
  /** 悬在桌面上、尚未归属的牌（例如抢杠） */
  floating: number | null;
  /** 当前被点起的手牌 */
  lifted: number | null;
  /** 桌上所有牌都正对着玩家（默认），不必歪着头看；false 则按各家方向摆 */
  upright: boolean;
}

export interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: number; /** 牌面是否应让玩家看见 */ face: boolean }

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const seatQ = [0, 1, 2, 3].map((s) => new THREE.Quaternion().setFromAxisAngle(Y, (s * Math.PI) / 2));
const FLAT_UP = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2);
const FLAT_DOWN = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2);
const OWN_LEAN = new THREE.Quaternion().setFromAxisAngle(X, -OWN_TILT);
const STAND = new THREE.Quaternion();

/** 让每张牌摆放得略有参差，像真人手摆的 */
function jitter(uid: number, k: number): number {
  const v = Math.sin(uid * 127.1 + k * 311.7) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

function local(seat: number, x: number, y: number, z: number, q: THREE.Quaternion, s = 1, face = true): Pose {
  const p = new THREE.Vector3(x, y, z).applyQuaternion(seatQ[seat]);
  return { p, q: seatQ[seat].clone().multiply(q), s, face };
}

/** 牌的位置跟座位走，但牌面朝向玩家 */
function facing(p: Pose, on: boolean, twist = 0): Pose {
  if (on) p.q.copy(p.face ? FLAT_UP : FLAT_DOWN).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, twist));
  return p;
}

export function riverPose(seat: number, i: number, uid: number, upright = true): Pose {
  const k = RIVER_SCALE, twist = jitter(uid, 3) * 0.025, w = TW * k + GAP, h = TH * k + GAP;
  if (upright && seat % 2 === 1) {
    // 左右两家：每列五张，由远到近、由内到外
    const layer = Math.min(3, Math.floor(i / 5)), n = i - layer * 5, side = seat === 1 ? 1 : -1;
    const p = new THREE.Vector3(side * (3.62 + (TW * k) / 2 + layer * w) + jitter(uid, 1) * 0.018, (TD * k) / 2, (n - 2) * h + jitter(uid, 2) * 0.025);
    return { p, q: FLAT_UP.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(Y, twist)), s: k, face: true };
  }
  // 每行六张，第三行放不下就继续往右摆
  const row = Math.min(2, Math.floor(i / 6)), col = i - row * 6, flip = upright && seat === 2 ? -1 : 1;
  const x = flip * (col - 2.5) * w + jitter(uid, 1) * 0.018, z = RIVER0 + row * h + jitter(uid, 2) * 0.025;
  return facing(local(seat, x, (TD * k) / 2, z, new THREE.Quaternion().setFromAxisAngle(Y, twist).multiply(FLAT_UP), k), upright, twist);
}

export function flowerPose(seat: number, i: number, upright = true): Pose {
  const s = 0.94, col = i % 4, row = Math.floor(i / 4), side = upright && seat % 2 === 1;
  const a = 4.9 + col * ((side ? TH : TW) * s + 0.06), b = 5.0 + row * ((side ? TW : TH) * s + 0.08);
  return facing(local(seat, a, (TD * s) / 2, b, FLAT_UP, s), upright);
}

/** 自己的手牌：x 居中，张数越少越靠中间 */
export function ownRow(count: number, meldCount: number, hasDrawn: boolean): { x0: number; step: number; drawnX: number; meldRight: number } {
  const step = (TW + 0.02) * OWN_SCALE;
  const meldW = meldCount * (3 * (TW + 0.02) * OWN_MELD + 0.28);
  const handW = count * step + (hasDrawn ? step + 0.35 : 0);
  const total = handW + (meldCount ? meldW + 0.35 : 0);
  const x0 = -total / 2 + step / 2;
  return { x0, step, drawnX: x0 + count * step + 0.35, meldRight: total / 2 };
}

const ownUp = new THREE.Vector3(0, 1, 0).applyQuaternion(OWN_LEAN);
const ownOut = new THREE.Vector3(0, 0, 1).applyQuaternion(OWN_LEAN);
/** 手牌底边贴着木牌架，沿仰面抬起 lift */
export function ownPose(x: number, lift: number): Pose {
  const c = new THREE.Vector3(x, 0.2, OWN_Z)
    .addScaledVector(ownUp, (TH * OWN_SCALE) / 2 + lift)
    .addScaledVector(ownOut, (TD * OWN_SCALE) / 2);
  return { p: c, q: OWN_LEAN.clone(), s: OWN_SCALE, face: true };
}

function ownMelds(melds: VMeld[], right: number, out: Map<number, Pose>): void {
  const k = OWN_MELD, step = (TW + 0.02) * k, w = 3 * step, tilt = 0.36, z = OWN_Z - 0.3;
  const q = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2 + tilt), up = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  for (const m of melds) {
    m.uids.forEach((uid, i) => {
      const four = m.uids.length === 4 && i === 3, col = four ? 1 : i;      // 杠的第四张叠在中间
      const hidden = m.kind === 'ankan' && !four && col !== 1;              // 暗杠：两边盖住，中间亮出
      const base = new THREE.Vector3(right - w + step / 2 + col * step + jitter(uid, 4) * 0.012, (TD * k) / 2 + 0.2, z).addScaledVector(up, four ? TD * k + 0.005 : 0);
      out.set(uid, { p: base, q: hidden ? q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI)) : q.clone(), s: k, face: !hidden });
    });
    right -= w + 0.28;
  }
}

const meldStep = (seat: number, upright: boolean) => (upright && seat % 2 === 1 ? TH : TW) + 0.02;

function aiMelds(seat: number, melds: VMeld[], right: number, z: number, out: Map<number, Pose>, upright: boolean): void {
  const step = meldStep(seat, upright), w = 3 * step, rev = upright && seat !== 3;
  for (const m of melds) {
    m.uids.forEach((uid, i) => {
      const four = m.uids.length === 4 && i === 3, col = four ? 1 : rev ? 2 - i : i, hidden = m.kind === 'ankan' && !four && col !== 1;
      const x = right - w + step / 2 + col * step + jitter(uid, 4) * 0.012;
      out.set(uid, facing(local(seat, x, TD / 2 + (four ? TD + 0.005 : 0), z, hidden ? FLAT_DOWN : FLAT_UP, 1, !hidden), upright));
    });
    right -= w + 0.28;
  }
}

/** 牌墙第 k 张（按洗好未切的顺序）在桌上的位置：每家 18 墩，两张一墩 */
export function wallPose(slot: number, dealer: number, perSide: number): Pose {
  const stack = Math.floor(slot / 2), under = slot % 2 === 1;
  const sideIdx = Math.floor(stack / perSide) % 4;
  const seat = (dealer + [0, 3, 2, 1][sideIdx]) % 4;
  const i = stack % perSide;                  // 从这一家的右手边数起
  const step = TW + 0.006, len = perSide * step;
  const left = -(WALL_D - TH / 2) + (18 * step - len) / 2;
  const x = left + len - step / 2 - i * step;
  return local(seat, x, under ? TD / 2 : TD * 1.5 + 0.004, WALL_D, FLAT_DOWN, 1, false);
}

/**
 * 剩下的每张牌各在哪一格（2×墩号 + 0 上层 / 1 下层）。
 * 牌头先拿上层再拿下层；牌尾十墩用来补花补槓，也是先拿上层；一墩只剩一张时必在下层。
 */
export function wallSlots(total: number, front: number, back: number): number[] {
  const end = total - back, deadFrom = total / 2 - 10, out: number[] = [];
  for (let i = front; i < end; i++) {
    const stack = i >> 1, first = i % 2 === 0;
    const paired = first ? i + 1 < end : i - 1 >= front;
    const under = !paired || (stack >= deadFrom ? first : !first);
    out.push(2 * stack + (under ? 1 : 0));
  }
  return out;
}

/** 由牌局状态算出 144 张牌应在的位置（纯函数，动画只负责在两次结果之间过渡） */
export function layout(v: VState): Map<number, Pose> {
  const out = new Map<number, Pose>();
  const total = v.wall.length, perSide = total / 8;
  // 牌墙：剩下的牌依次填进剩下的格子（牌背朝上，谁是谁玩家看不出）
  const slots = wallSlots(total, v.front, v.back);
  for (let i = 0; i < slots.length; i++) {
    out.set(v.wall[v.front + i], wallPose((slots[i] + v.offset) % total, v.dealer, perSide));
  }
  v.seats.forEach((st, seat) => {
    st.river.forEach((uid, i) => out.set(uid, riverPose(seat, i, uid, v.upright)));
    st.flowers.forEach((uid, i) => out.set(uid, flowerPose(seat, i, v.upright)));
    if (seat === 0) {
      const row = ownRow(st.hand.length, st.melds.length, st.drawn !== null);
      st.hand.forEach((uid, i) => out.set(uid, ownPose(row.x0 + i * row.step, v.lifted === uid ? 0.62 : 0)));
      if (st.drawn !== null) out.set(st.drawn, ownPose(row.drawnX, v.lifted === st.drawn ? 0.62 : 0));
      ownMelds(st.melds, row.meldRight, out);
    } else {
      const n = st.hand.length, step = TW + 0.012;
      const meldW = st.melds.length * (3 * meldStep(seat, v.upright) + 0.28);
      const totalW = n * step + (st.melds.length ? meldW + 0.2 : 0);
      const x0 = -totalW / 2 + step / 2;
      if (st.open) {
        // 电脑胡牌：整副牌升到桌子上空、正对玩家，一眼看清胡的是什么
        const k = 1.42, w = (TW + 0.03) * k, all = st.drawn === null ? st.hand : [...st.hand, st.drawn], total = all.length * w + (st.drawn === null ? 0 : 0.5);
        all.forEach((uid, i) => out.set(uid, { p: new THREE.Vector3(-total / 2 + w / 2 + i * w + (uid === st.drawn ? 0.5 : 0), 3.3, 1.4), q: new THREE.Quaternion().setFromAxisAngle(X, -0.76), s: k, face: true }));
      } else {
        st.hand.forEach((uid, i) => out.set(uid, local(seat, x0 + i * step, TH / 2, HAND_D, STAND, 1, false)));
        if (st.drawn !== null) out.set(st.drawn, local(seat, x0 + n * step + 0.3, TH / 2, HAND_D, STAND, 1, false));
      }
      aiMelds(seat, st.melds, totalW / 2 + (st.drawn !== null && st.melds.length ? step + 0.35 : 0), HAND_D - 0.1, out, v.upright);
    }
  });
  if (v.floating !== null) out.set(v.floating, { p: new THREE.Vector3(0, 3.2, 3), q: FLAT_UP.clone(), s: 1.3, face: true });
  return out;
}

export { FLAT_UP, FLAT_DOWN, Z as AXIS_Z };
