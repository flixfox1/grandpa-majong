import * as THREE from 'three';

type V = readonly [number, number, number];
/** 每根骨头在 t（0–1）时转多少度；名字带 * 的是缩放 */
type Moves = Record<string, (t: number) => V>;

const D = Math.PI / 180, TAU = Math.PI * 2, smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** 折线：在 [时刻, 数值] 之间平滑过渡 */
const path = (...p: [number, number][]) => (t: number): number => { let i = 1; while (i < p.length - 1 && t > p[i][0]) i++; const [a, x] = p[i - 1], [b, y] = p[i]; return x + (y - x) * smooth((t - a) / (b - a)); };

/** 做成 Three.js 的 AnimationClip。全部是叠加动画：在原来的姿势上再加一点，几段可以同时播 */
function clip(name: string, sec: number, moves: Moves, n = 24): THREE.AnimationClip {
  const times = Array.from({ length: n + 1 }, (_, i) => (i / n) * sec), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion();
  const tracks = Object.entries(moves).map(([bone, f]) => {
    const size = bone.endsWith('*'), vals = times.flatMap((t) => { const v = f(t / sec); if (size) return v.map((x) => x - 1); q.setFromEuler(e.set(v[0] * D, v[1] * D, v[2] * D)); return [q.x, q.y, q.z, q.w]; });
    return size ? new THREE.VectorKeyframeTrack(`${bone.slice(0, -1)}.scale`, times, vals) : new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, vals);
  });
  return new THREE.AnimationClip(name, sec, tracks, THREE.AdditiveAnimationBlendMode);
}

/** 呼吸：吸气四成时间、呼气六成；胸口鼓起一点，肩膀跟着抬，脖子往回让，头基本不动 */
const puff = (t: number): number => (t < 0.4 ? smooth(t / 0.4) : 1 - smooth((t - 0.4) / 0.6)), size = (k: number): V => [k, k, k];
const wave = (t: number, k: number, ph: number): number => Math.sin(TAU * (t * k) + ph);

export type Act = 'nod' | 'tilt' | 'settle' | 'shrug' | 'perk';
export const CLIPS = {
  breathe: clip('breathe', 4.2, { chest: (t) => [-2.0 * puff(t), 0, 0], 'chest*': (t) => size(1 + 0.018 * puff(t)), 'neck*': (t) => size(1 / (1 + 0.018 * puff(t))), 'armL*': (t) => size(1 / (1 + 0.018 * puff(t))), 'armR*': (t) => size(1 / (1 + 0.018 * puff(t))), neck: (t) => [1.5 * puff(t), 0, 0], armL: (t) => [0, 0, 1.3 * puff(t)], armR: (t) => [0, 0, -1.3 * puff(t)] }),
  /** 坐着时身体很慢地晃：重心左右换，头往反方向摆一点 */
  sway: clip('sway', 13, { spine: (t) => [0.5 * wave(t, 2, 0.4), 1.2 * wave(t, 1, 0.9), 1.2 * wave(t, 1, 0)], chest: (t) => [0, 0.8 * wave(t, 2, 2.1), -0.5 * wave(t, 1, 0.5)], neck: (t) => [0.6 * wave(t, 3, 1.2), 0.8 * wave(t, 2, 0.3), -0.9 * wave(t, 1, 0.3)], head: (t) => [0.5 * wave(t, 2, 1.9), 0, 0.8 * wave(t, 3, 0.8)], foreL: (t) => [0.8 * wave(t, 2, 0.7), 0, 0], foreR: (t) => [0.8 * wave(t, 2, 2.6), 0, 0] }, 52),
} as const;
/** 待机时偶尔做一下的小动作 */
export const ACTS: Record<Act, THREE.AnimationClip> = {
  nod: clip('nod', 1.25, { head: (t) => [path([0, 0], [0.22, 7.5], [0.45, -1.5], [0.68, 5], [1, 0])(t), 0, 0], neck: (t) => [path([0, 0], [0.24, 2.5], [0.7, 1.6], [1, 0])(t), 0, 0] }),
  tilt: clip('tilt', 3.0, { head: (t) => [0, 0, path([0, 0], [0.22, 7], [0.72, 6.4], [1, 0])(t)], neck: (t) => [0, 0, path([0, 0], [0.25, 3], [0.72, 2.8], [1, 0])(t)] }),
  settle: clip('settle', 2.4, { spine: (t) => [path([0, 0], [0.25, 2.4], [0.6, -1.2], [1, 0])(t), 0, path([0, 0], [0.3, 1.8], [0.7, -0.8], [1, 0])(t)], neck: (t) => [path([0, 0], [0.28, -1.8], [0.62, 0.9], [1, 0])(t), 0, 0], armL: (t) => [0, 0, path([0, 0], [0.3, 3], [1, 0])(t)], armR: (t) => [0, 0, path([0, 0], [0.34, -3], [1, 0])(t)] }),
  shrug: clip('shrug', 1.6, { armL: (t) => [0, 0, path([0, 0], [0.28, 9], [0.6, 8], [1, 0])(t)], armR: (t) => [0, 0, path([0, 0], [0.28, -9], [0.6, -8], [1, 0])(t)], head: (t) => [path([0, 0], [0.3, -2.5], [1, 0])(t), 0, path([0, 0], [0.3, 4], [0.65, 3.5], [1, 0])(t)] }),
  perk: clip('perk', 1.8, { spine: (t) => [path([0, 0], [0.22, -2.6], [0.6, -1.8], [1, 0])(t), 0, 0], neck: (t) => [path([0, 0], [0.2, -2.4], [0.6, -1.6], [1, 0])(t), 0, 0] }),
};
