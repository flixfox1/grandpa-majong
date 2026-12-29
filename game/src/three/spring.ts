import * as THREE from 'three';

/** 一串会飘的骨头：头发、胡子、帽绳。数值的含义照 three-vrm 的 SpringBone：回弹、阻尼、重力、粗细；end 是最后一节的末端，模型坐标，米 */
export interface SpringSpec { bones: string[]; end: number[]; stiff: number; drag: number; grav: number; r: number }
/** 挡住它们的圆球：跟着哪根骨头、圆心、半径 */
export type BallSpec = [bone: string, x: number, y: number, z: number, r: number];
interface Joint { bone: THREE.Object3D; axis: THREE.Vector3; len: number; now: THREE.Vector3; old: THREE.Vector3; at: THREE.Vector3; s: SpringSpec }

const STEP = 1 / 60, dir = new THREE.Vector3(), next = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), sc = new THREE.Vector3();

/** 弹性骨骼：每一节记住末端上一刻的位置，按惯性往前走，再被回弹、重力和长度拉住。每秒固定算 60 步，屏幕刷新快慢摆得都一样 */
export class Springs {
  private readonly joints: Joint[] = []; private readonly balls: { bone: THREE.Object3D; c: THREE.Vector3; r: number; w: THREE.Vector3 }[]; private rest = 0; private fresh = true;

  constructor(find: (n: string) => THREE.Object3D, specs: SpringSpec[], balls: BallSpec[]) {
    const home = (o: THREE.Object3D): THREE.Vector3 => { const v = new THREE.Vector3(); for (let p: THREE.Object3D | null = o; p && (p as THREE.Bone).isBone; p = p.parent) v.add(p.position); return v; };
    for (const s of specs) s.bones.forEach((n, i) => { const bone = find(n), to = i + 1 < s.bones.length ? find(s.bones[i + 1]).position.clone() : new THREE.Vector3(...s.end as [number, number, number]).sub(home(bone)); this.joints.push({ bone, axis: to.clone().normalize(), len: to.length(), now: new THREE.Vector3(), old: new THREE.Vector3(), at: new THREE.Vector3(), s }); });
    this.balls = balls.map(([n, x, y, z, r]) => { const bone = find(n); return { bone, c: new THREE.Vector3(x, y, z).sub(home(bone)), r, w: new THREE.Vector3() }; });
  }

  get count(): number { return this.joints.length; }

  /** 换了位置、换了场景以后叫一声，免得头发从老地方甩过来 */
  reset(): void { this.fresh = true; }

  /** 上层骨头的矩阵要先更新好 */
  update(dt: number): void {
    if (!this.joints.length) return;
    const k = this.joints[0].bone.parent!.getWorldScale(sc).x; for (const b of this.balls) b.w.copy(b.c).applyMatrix4(b.bone.matrixWorld);
    if (this.fresh) { this.fresh = false; this.rest = 0; for (const j of this.joints) { this.base(j); j.now.copy(dir).multiplyScalar(j.len * k).add(j.at); j.old.copy(j.now); this.pose(j, j.now); } return; }
    this.rest = Math.min(this.rest + dt, 0.1);
    while (this.rest >= STEP) { this.rest -= STEP; for (const j of this.joints) this.step(j, k); }
    const t = this.rest / STEP; for (const j of this.joints) { this.base(j); this.pose(j, next.lerpVectors(j.old, j.now, t)); }
  }

  /** 这一节此刻的起点 at，以及不受力时指向哪里 dir */
  private base(j: Joint): void { const m = j.bone.parent!.matrixWorld; j.at.copy(j.bone.position).applyMatrix4(m); dir.copy(j.axis).transformDirection(m); }

  private step(j: Joint, k: number): void {
    this.base(j); const L = j.len * k, s = j.s; next.copy(j.now).addScaledVector(tmp.subVectors(j.now, j.old), 1 - s.drag).addScaledVector(dir, s.stiff * STEP * k); next.y -= s.grav * STEP * k; next.sub(j.at).setLength(L).add(j.at);
    for (const b of this.balls) { tmp.subVectors(next, b.w); const d = tmp.length(), r = (b.r + s.r) * k; if (d < r) { next.addScaledVector(tmp, (r - d) / Math.max(d, 1e-5)); next.sub(j.at).setLength(L).add(j.at); } }
    j.old.copy(j.now); j.now.copy(next); this.pose(j, next);
  }

  private pose(j: Joint, tail: THREE.Vector3): void {
    const m = j.bone.parent!.matrixWorld; m.decompose(tmp, q, sc); tmp.subVectors(tail, j.at).applyQuaternion(qi.copy(q).invert()).normalize();
    j.bone.quaternion.setFromUnitVectors(j.axis, tmp); j.bone.updateMatrix(); j.bone.matrixWorld.multiplyMatrices(m, j.bone.matrix);
  }
}
