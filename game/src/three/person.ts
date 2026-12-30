import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from './assets.js';
import { ACTS, CLIPS, type Act } from './clips.js';
import { Springs, type BallSpec, type SpringSpec } from './spring.js';

/** 表情变形的名字，和模型里的 Morph Targets 对应：眨眼、笑、张嘴、合上嘴、挑眉 */
export type Feel = 'blink' | 'smile' | 'open' | 'shut' | 'lift';
const FEELS: Feel[] = ['blink', 'smile', 'open', 'shut', 'lift'];

const { damp, clamp, randFloat: rnd } = THREE.MathUtils, D = Math.PI / 180;
/** 六成以内照转，再往外越来越转不动，到 max 为止（作用同 three-vrm 的 LookAtRangeMap，只是到头时更柔和） */
const reach = (x: number, max: number): number => { const a = Math.abs(x) / max; return Math.sign(x) * max * (a < 0.6 ? a : 0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4)); };
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), mat = new THREE.Matrix4();
const S = new THREE.Vector3(), T = new THREE.Vector3(), E = new THREE.Vector3(), nx = new THREE.Vector3(), ny = new THREE.Vector3(), nz = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
/** 以 x 为主轴、y 为辅轴搭一个直角坐标，返回它的朝向 */
const frame = (x: THREE.Vector3, y: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion => { nx.copy(x).normalize(); nz.crossVectors(nx, y).normalize(); ny.crossVectors(nz, nx); return out.setFromRotationMatrix(mat.makeBasis(nx, ny, nz)); };

/** 手的去处：手腕位置（模型坐标，米，按右手写，左手自动镜像）、手掌朝向 */
export interface Reach { at: readonly [number, number, number]; turn: readonly [number, number, number] }
/** 手掌平放在牌桌边；伸出去打一张牌；举到脸旁边；侧身坐的时候举到胸前、手心朝旁边（右手的数值，左手自动对称） */
export const ON_TABLE: Reach = { at: [-0.150, 0.808, 0.218], turn: [-3, 14, 0] }, TOSS: Reach = { at: [-0.112, 0.845, 0.240], turn: [12, 6, 0] }, BY_CHEEK: Reach = { at: [-0.208, 0.908, 0.152], turn: [-80, 0, 12] }, SIDEWAYS: Reach = { at: [-0.165, 0.935, 0.215], turn: [-80, 0, -40] };
interface Arm { side: 'L' | 'R'; to: Reach; k: Glide; want: number; at: THREE.Vector3; turn: THREE.Quaternion; fresh: boolean; rest: THREE.Quaternion[]; axis: [THREE.Quaternion, THREE.Quaternion]; len: [number, number] }

/** 带惯性的跟随：起步和停下都是慢的，不会过头 */
class Glide {
  x = 0; private s = 0;
  constructor(private readonly quick: number) {}
  set(x: number): void { this.x = x; this.s = 0; }
  to(goal: number, dt: number): number { const o = this.quick, a = o * dt, k = 1 / (1 + a + 0.48 * a * a + 0.235 * a * a * a), d = this.x - goal, t = (this.s + o * d) * dt; this.s = (this.s - o * t) * k; return this.x = goal + (d + t) * k; }
}

/** 牌桌边的一个人。造型、骨架、表情变形都在 GLB 里，这里只管让人活起来：呼吸、待机、眨眼、看人、头发摆动 */
export class Person {
  readonly bones: Record<string, THREE.Object3D> = {};
  readonly mixer: THREE.AnimationMixer;
  readonly springs: Springs;
  /** 没有别的东西可看时，在这些地方之间看来看去（世界坐标）；空着就随便看看前方 */
  sights: THREE.Vector3[] = [];
  /** 关掉后不再自己做小动作、东张西望（截图、测试用） */
  lively = true;
  private readonly skins: THREE.Mesh[] = []; private readonly eyes: THREE.Object3D[];
  private readonly want: Record<Feel, number> = { blink: 0, smile: 0, open: 0, shut: 0, lift: 0 }; private readonly now = { ...this.want };
  private readonly acts = new Map<Act, THREE.AnimationAction>();
  private readonly rest = { neck: new THREE.Quaternion(), head: new THREE.Quaternion() }; private readonly arms: Arm[];
  private goal: THREE.Vector3 | null = null; private readonly spot = new THREE.Vector3(); private spotLeft = 0;
  private yaw = new Glide(6.5); private pitch = new Glide(6.5); private eyeYaw = 0; private eyePitch = 0; private jit = [0, 0]; private jitLeft = 0; private lastYaw = 0;
  private lid = 0; private blinkT = -1; private blinkLeft = rnd(0.6, 3); private again = false; private actLeft = rnd(3, 9); private talkLeft = 0; private talkT = 0; private grin = 0;

  constructor(readonly id: string, readonly root: THREE.Object3D) {
    root.traverse((o) => {
      this.bones[o.name] ??= o; const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.frustumCulled = false; if (m.morphTargetDictionary) this.skins.push(m); const t = m.material as THREE.MeshStandardMaterial; if (t.transparent) t.depthWrite = false;
    });
    this.eyes = [this.bones.eyeL, this.bones.eyeR]; this.sign(false); this.mixer = new THREE.AnimationMixer(root);
    // 每个人的节奏错开一点，几个人坐在一起才不像在做操
    for (const c of [CLIPS.breathe, CLIPS.sway]) { const a = this.mixer.clipAction(c); a.timeScale = rnd(0.88, 1.12); a.time = rnd(0, c.duration); a.play(); }
    this.arms = (['R', 'L'] as const).map((side) => {
      const u = this.bones[`fore${side}`].position, f = this.bones[`hand${side}`].position, n = new THREE.Vector3().crossVectors(u, f);
      return { side, to: ON_TABLE, k: new Glide(7), want: 0, at: new THREE.Vector3(), turn: new THREE.Quaternion(), fresh: true, rest: [0, 1, 2].map(() => new THREE.Quaternion()), axis: [frame(u, n, new THREE.Quaternion()).invert(), frame(f, n, new THREE.Quaternion()).invert()], len: [u.length(), f.length()] };
    });
    const x = root.userData as { springs?: SpringSpec[]; balls?: BallSpec[] }; this.springs = new Springs((n) => this.bones[n], x.springs ?? [], x.balls ?? []);
  }

  static async load(id: string): Promise<Person> { const g = await new GLTFLoader().loadAsync(assetUrl(`models/people/${id}.glb`)); g.scene.userData = { ...g.scene.userData }; return new Person(id, g.scene); }

  /** 手换成 V 字手势，或者换回平放的手；不说哪只就两只一起 */
  sign(vee: boolean, side?: 'L' | 'R'): void { for (const k of side ? [side] : (['L', 'R'] as const)) for (const o of this.bones[`hand${k}`].children) if (o.name.startsWith('hand_')) o.visible = o.name.startsWith('hand_v') === vee; }

  /** 慢慢变成某个表情，k 是 0–1 */
  feel(f: Exclude<Feel, 'blink'>, k: number): void { this.want[f] = k; }

  /** 看向某处（世界坐标）；null 表示没有特别要看的，自己东张西望 */
  look(at: THREE.Vector3 | null): void { if (at) { this.goal ??= new THREE.Vector3(); this.goal.copy(at); } else if (this.goal) { this.goal = null; this.spotLeft = 0; } }

  blink(): void { if (this.blinkT < 0) this.blinkT = 0; }

  /** 做一个小动作 */
  act(a: Act, weight = 1): void { let x = this.acts.get(a); if (!x) { x = this.mixer.clipAction(ACTS[a]); x.loop = THREE.LoopOnce; x.clampWhenFinished = false; this.acts.set(a, x); } x.reset().setEffectiveWeight(weight).fadeIn(0.08).play(); }

  /** 手伸到某处；null 就放回身前。snap 立即到位 */
  reach(side: 'L' | 'R', to: Reach | null, snap = false): void { const a = this.arms[side === 'R' ? 0 : 1]; a.want = to ? 1 : 0; if (to) a.to = to; if (snap) { a.k.set(a.want); a.fresh = true; } }

  /** 说话：嘴一张一合 sec 秒 */
  talk(sec: number): void { this.talkLeft = Math.max(this.talkLeft, sec); }

  update(dt: number): void {
    dt = Math.min(dt, 0.1); const { neck, head } = this.bones;
    // 混合器只写有变化的骨头，所以先还原，再叠上视线和手的位置，免得一帧帧累加
    neck.quaternion.copy(this.rest.neck); head.quaternion.copy(this.rest.head); for (const a of this.arms) this.links(a).forEach((b, i) => b.quaternion.copy(a.rest[i]));
    this.mixer.update(dt); this.rest.neck.copy(neck.quaternion); this.rest.head.copy(head.quaternion); for (const a of this.arms) this.links(a).forEach((b, i) => a.rest[i].copy(b.quaternion));
    if (this.lively) this.idle(dt);
    this.root.updateWorldMatrix(true, true); for (const a of this.arms) this.stretch(a, dt); this.gaze(dt); this.lids(dt); this.mouth(dt);
    for (const m of this.skins) { const d = m.morphTargetDictionary!, k = m.morphTargetInfluences!; for (const f of FEELS) if (d[f] !== undefined) k[d[f]] = f === 'blink' ? this.lid : this.now[f]; }
    this.springs.update(dt);
  }

  /** 隔几秒做点小动作：歪头、点头、挪一挪，有时笑一笑 */
  private idle(dt: number): void {
    if ((this.actLeft -= dt) > 0 || this.talkLeft > 0) return; this.actLeft = rnd(5, 13); const r = Math.random(); this.act(r < 0.34 ? 'tilt' : r < 0.6 ? 'settle' : r < 0.78 ? 'nod' : r < 0.9 ? 'perk' : 'shrug', rnd(0.6, 1)); if (Math.random() < 0.45) this.grin = rnd(1.6, 3.2);
  }

  private links(a: Arm): THREE.Object3D[] { return [this.bones[`arm${a.side}`], this.bones[`fore${a.side}`], this.bones[`hand${a.side}`]]; }

  /** 两节手臂的反向运动学：给定手腕的位置，算出肩和肘该怎么转；肘总是朝外朝下 */
  private stretch(a: Arm, dt: number): void {
    const k = a.k.to(a.want, dt); if (k < 0.002) { a.fresh = true; return; } const m = a.side === 'R' ? 1 : -1, t = a.to, B = this.links(a), size = this.root.getWorldScale(v).x;
    T.set(t.at[0] * m, t.at[1], t.at[2]); qa.setFromEuler(e.set(t.turn[0] * D, t.turn[1] * D * m, t.turn[2] * D * m)); if (a.fresh) { a.fresh = false; a.at.copy(T); a.turn.copy(qa); } else { const s = 1 - Math.exp(-7 * dt); a.at.lerp(T, s); a.turn.slerp(qa, s); }
    T.copy(a.at).applyMatrix4(this.root.matrixWorld); B[0].getWorldPosition(S); T.sub(S); const la = a.len[0] * size, lb = a.len[1] * size, d = clamp(T.length(), la * 0.4, (la + lb) * 0.995); T.normalize(); const root = this.root.getWorldQuaternion(q), c = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
    E.set(-0.62 * m, -0.78, -0.25).applyQuaternion(root); E.addScaledVector(T, -E.dot(T)).normalize().multiplyScalar(la * Math.sqrt(1 - c * c)).addScaledVector(T, la * c); T.multiplyScalar(d).sub(E); v.crossVectors(E, T);          // E 是肩到肘，T 是肘到腕，v 是弯折的轴
    const up = frame(E, v, qa).multiply(a.axis[0]), low = frame(T, v, qb).multiply(a.axis[1]), hand = q.multiply(a.turn); let above = B[0].parent!.getWorldQuaternion(new THREE.Quaternion());
    for (const [i, g] of [up, low, hand].entries()) { B[i].quaternion.slerp(above.invert().multiply(g), k); above = g; } B[0].updateWorldMatrix(false, true);
  }

  /** 视线：眼睛先到，头随后跟上，身体再让一点；头在晃的时候眼睛反着转，始终盯住同一处。低头只低一点点，剩下的交给眼睛：镜头比人略高，头一低就只剩头顶，笑眼也会变成吊眼 */
  private gaze(dt: number): void {
    const { neck, head, chest } = this.bones; let at = this.goal;
    if (!at) { if ((this.spotLeft -= dt) <= 0) this.wander(); at = this.spot; }
    head.getWorldPosition(w); v.subVectors(at, w).applyQuaternion(chest.getWorldQuaternion(q).invert()); const far = v.length() || 1, yaw = Math.atan2(v.x, v.z), pitch = Math.asin(clamp(v.y / far, -1, 1));
    if (Math.abs(yaw - this.lastYaw) > 0.35 && Math.random() < 0.6) this.blink(); this.lastYaw = yaw;
    const y = this.yaw.to(reach(yaw * 0.78, 48 * D), dt), p = this.pitch.to(reach(pitch * 0.62, (pitch < 0 ? 14 : 24) * D), dt);
    neck.quaternion.multiply(q.setFromEuler(e.set(-p * 0.35, y * 0.38, -y * 0.05))); head.quaternion.multiply(q.setFromEuler(e.set(-p * 0.65, y * 0.62, -y * 0.10))); neck.updateWorldMatrix(false, true);
    if ((this.jitLeft -= dt) <= 0) { this.jitLeft = rnd(0.5, 1.7); this.jit = [rnd(-0.7, 0.7) * D, rnd(-0.5, 0.5) * D]; }
    v.copy(at); head.worldToLocal(v).sub(w.addVectors(this.eyes[0].position, this.eyes[1].position).multiplyScalar(0.5)); const ey = Math.atan2(v.x, Math.max(v.z, 0.02)) + this.jit[0], ep = Math.atan2(v.y, Math.hypot(v.x, v.z)) + this.jit[1];
    this.eyeYaw = damp(this.eyeYaw, ey, 26, dt); this.eyePitch = damp(this.eyePitch, ep, 26, dt); const up = reach(this.eyePitch, this.eyePitch > 0 ? 7 * D : 9 * D);
    this.eyes.forEach((o, i) => { const out = i ? -this.eyeYaw : this.eyeYaw; o.rotation.set(-up, (i ? -1 : 1) * reach(out, out > 0 ? 13 * D : 11 * D), 0); });
  }

  private wander(): void {
    this.spotLeft = rnd(1.1, 3.8); if (this.sights.length && Math.random() < 0.8) { this.spot.copy(this.sights[Math.floor(Math.random() * this.sights.length)]); return; }
    const { head, chest } = this.bones, k = head.getWorldScale(v).x; v.set(Math.sin(rnd(-0.5, 0.5)), rnd(-0.28, 0.12), 1).multiplyScalar(1.6 * k).applyQuaternion(chest.getWorldQuaternion(q)); this.spot.copy(v).add(head.getWorldPosition(w));
  }

  /** 眨眼：平均几秒一次，偶尔连眨两下；往下看时眼皮跟着垂下来一点 */
  private lids(dt: number): void {
    if (this.lively && this.blinkT < 0 && (this.blinkLeft -= dt) <= 0) this.blink();
    let k = 0; if (this.blinkT >= 0) { const t = this.blinkT += dt; k = t < 0.07 ? t / 0.07 : t < 0.11 ? 1 : t < 0.27 ? 1 - ((t - 0.11) / 0.16) ** 0.7 : 0; if (t >= 0.27) { this.blinkT = -1; this.again = !this.again && Math.random() < 0.14; this.blinkLeft = this.again ? 0.09 : rnd(1.6, 5.8); } }
    const low = clamp(-this.eyePitch / (9 * D), 0, 1) * 0.18; this.lid = low + (1 - low) * k;
  }

  /** 嘴和眉：说话时嘴形让位给一张一合，笑意收住一半 */
  private mouth(dt: number): void {
    const n = this.now, g = this.want; this.grin = Math.max(0, this.grin - dt); let open = g.open, shut = g.shut, smile = Math.max(g.smile, this.grin > 0 ? 0.65 : 0);
    if (this.talkLeft > 0) { this.talkLeft -= dt; this.talkT += dt; const a = 0.5 + 0.5 * Math.sin(this.talkT * 27 + 2.2 * Math.sin(this.talkT * 9.3)), b = a * (0.62 + 0.38 * Math.sin(this.talkT * 5.1)); open = b * 0.6; shut = (1 - a) * 0.75; smile *= 0.5; }
    const quick = this.talkLeft > 0 ? 30 : 9; n.open = damp(n.open, open, quick, dt); n.shut = damp(n.shut, shut, quick, dt); n.smile = damp(n.smile, smile, 7, dt); n.lift = damp(n.lift, g.lift, 9, dt);
  }

  dispose(): void { this.mixer.stopAllAction(); this.root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const t = m.material as THREE.MeshStandardMaterial; t.map?.dispose(); t.normalMap?.dispose(); t.dispose(); }); }
}
