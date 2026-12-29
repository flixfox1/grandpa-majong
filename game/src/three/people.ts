import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHAIR, FLOOR_Y, M, SEAT } from './garden.js';
import type { Mood } from './mood.js';
import { BY_CHEEK, ON_TABLE, Person, SIDEWAYS, TOSS } from './person.js';

/** 镜头：位置、看哪里、视角，以及画面整体挪动多少（占屏宽、屏高的比例） */
export interface CamPose { p: THREE.Vector3; look: THREE.Vector3; fov: number; sx: number; sy: number }
/** 座位 1 在右、2 在对面、3 在左；座位 0 是玩家自己 */
export type Side = 1 | 2 | 3;
export const SIDES: Side[] = [1, 2, 3];
/** 屏幕上的一个位置：中心在哪、每米多少像素 */
export interface Spot { x: number; y: number; px: number }

/** 对局里每个人用自己的镜头：from 是镜头在人的哪一侧（弧度，0 是正面）、俯角、离多远（米） */
const BUST: Record<Side, { from: number; down: number; dist: number }> = { 1: { from: 0.5, down: 0.12, dist: 4.6 }, 2: { from: 0, down: 0.1, dist: 4.6 }, 3: { from: -0.5, down: 0.12, dist: 4.6 } };
/** 眼睛的高度、换人画面里正对镜头的高度（全身的中间，米） */
const HEAD_Y = 1.17, STAR_Y = 0.89;
const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), mix = THREE.MathUtils.lerp, GOLD = new THREE.Color(0xffc24a);

/** 离镜头近的那只手：打牌、举 V 字手都用它，才看得见 */
const near = (s: Side | 'star'): 'L' | 'R' => (s === 1 ? 'L' : 'R');

export const view = (c: THREE.PerspectiveCamera, w: number, h: number, sx: number, sy: number): void => { if (Math.abs(sx) + Math.abs(sy) > 1e-4) c.setViewOffset(w, h, -sx * w, -sy * h, w, h); else c.clearViewOffset(); c.aspect = w / h; c.updateProjectionMatrix(); };
/** 让 at 这一点正好落在屏幕的 spot 处，大小也照 spot */
function aim(c: THREE.PerspectiveCamera, at: THREE.Vector3, dist: number, spot: Spot, W: number, H: number): void { c.up.copy(up); c.lookAt(at); c.fov = (2 * Math.atan(H / spot.px / 2 / dist) * 180) / Math.PI; view(c, W, H, spot.x / W - 0.5, spot.y / H - 0.5); }

/** 椅子上的厚坐垫：绛红锦缎，一圈金色滚边，坐面高 0.535 米 */
function cushion(): THREE.Mesh {
  const w = 0.215, d = 0.195, h = 0.078, y = 0.535 - h / 2, ring = new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 7 + Math.abs(s) ** 7) ** (-1 / 7); return new THREE.Vector3(c * k * w, 0, s * k * d); }), true);
  const tint = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => { const c = new THREE.Color(hex), n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3])), 3)); return g; };
  const pad = new RoundedBoxGeometry(w * 2, h, d * 2, 5, 0.036), trim = new THREE.TubeGeometry(ring, 96, 0.0055, 6, true).toNonIndexed(), m = new THREE.Mesh(mergeGeometries([tint(pad.index ? pad.toNonIndexed() : pad, 0x8f2a26), tint(trim, 0xd0a04a)])!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); m.position.set(0, y, 0.012); return m;
}

/** 一个座位。镜头的远近范围要和牌桌的镜头一样，主菜单里人和桌子才分得清谁前谁后 */
class Seat {
  readonly group = new THREE.Group(); readonly cam = new THREE.PerspectiveCamera(30, 1.5, 1, 400); person: Person | null = null; spot: Spot = { x: 0, y: 0, px: 300 };
  constructor(chair: THREE.Object3D) { this.group.add(chair); }
}

/** 坐在桌边的三位牌友和他们的椅子。主菜单里大家真的围着桌子坐；进了牌局，每人用自己的镜头，露出上半身守在桌边；换人时单独请一位到台前 */
export class People {
  readonly scene = new THREE.Scene(); readonly root = new THREE.Group(); readonly seats: Record<Side, Seat>;
  /** 换人画面里站到台前的那一位：spin 是转了多少（弧度） */
  readonly star = Object.assign(new Seat(new THREE.Group()), { on: false, spin: 0 });
  /** 轮到谁，谁的轮廓就镶一道金边 */
  active: Side | 0 = 0;
  private readonly key = new THREE.DirectionalLight(0xffffff, 1); private readonly rim = new THREE.DirectionalLight(0xffffff, 1); private readonly fill = new THREE.HemisphereLight(0xffffff, 0x6d5136, 1); private readonly rimTint = new THREE.Color(1, 1, 1); private rimK = 1;
  private readonly cache = new Map<string, Promise<Person>>(); private ticket = 0; private k = 0; private W = 1; private H = 1;
  private readonly finger = { x: 0, y: 0, left: 0 }; private readonly busy = new Map<Person, number>(); private later: { t: number; fn: () => void }[] = [];

  constructor(chair: THREE.Object3D) {
    const b = new THREE.Box3().setFromObject(chair), size = CHAIR.high / b.max.y, pad = cushion(); this.root.scale.setScalar(M); this.root.position.y = FLOOR_Y; this.scene.add(this.root, this.key, this.key.target, this.rim, this.rim.target, this.fill);
    const make = (seat = new Seat(new THREE.Group())): Seat => { const c = chair.clone(), s = new THREE.Group(); c.scale.setScalar(size); s.add(c, pad.clone()); s.position.z = CHAIR.z; seat.group.add(s); this.root.add(seat.group); return seat; }; this.seats = { 1: make(), 2: make(), 3: make() }; make(this.star);
  }

  // —— 入座 ——
  /** 取一位牌友的模型；看过的留着，下次不用再载 */
  person(id: string): Promise<Person> { let p = this.cache.get(id); if (!p) { p = Person.load(id); this.cache.set(id, p); p.catch(() => this.cache.delete(id)); } return p; }
  private place(seat: Seat, p: Person | null): void {
    if (seat.person && seat.person !== p && seat.person.root.parent === seat.group) seat.group.remove(seat.person.root); seat.person = p; if (!p || p.root.parent === seat.group) return;
    seat.group.add(p.root); this.relax(p, true); p.springs.reset();
  }
  /** 换人入座：依次是右、对面、左。哪位的模型载不到，那个座位就空着，别的照常；最后把错误抛出去记下来 */
  async sit(ids: readonly [string, string, string]): Promise<void> {
    const t = ++this.ticket, got = await Promise.allSettled(ids.map((id) => this.person(id))); if (t !== this.ticket) return;
    SIDES.forEach((s, i) => { const g = got[i]; this.place(this.seats[s], g.status === 'fulfilled' ? g.value : null); }); this.sights(); for (const g of got) if (g.status === 'rejected') throw g.reason;
  }
  /** 请一位到台前给大家看；null 只剩一张空椅子 */
  async show(id: string | null): Promise<Person | null> {
    const t = ++this.ticket, p = id ? await this.person(id) : null; if (t !== this.ticket) return null; this.star.on = true; this.place(this.star, p); if (p) p.sights = [this.star.cam.position]; return p;
  }
  /** 换人画面收起来 */
  leave(): void { this.star.on = false; this.star.spin = 0; this.place(this.star, null); }
  /** 只留下 keep 里的人，其他模型放掉，省内存 */
  trim(keep: readonly string[]): void { for (const [id, p] of this.cache) if (!keep.includes(id)) { this.cache.delete(id); void p.then((x) => { x.root.removeFromParent(); this.busy.delete(x); x.dispose(); }, () => {}); } }

  /** 没事的时候看哪里：桌上的牌、另外两位、对着屏幕的你 */
  private sights(): void {
    const own: Record<Side, [number, number, number]> = { 1: [12, 0.8, 0], 2: [0, 0.8, -12], 3: [-12, 0.8, 0] };
    for (const s of SIDES) { const p = this.seats[s].person; if (p) p.sights = [new THREE.Vector3(0, 0.6, 1.5), new THREE.Vector3(...own[s]), ...SIDES.filter((o) => o !== s).map((o) => this.head(o, new THREE.Vector3())), this.seats[s].cam.position]; }
  }
  /** 某个座位上那个人的头在哪（世界坐标） */
  head(s: Side, out: THREE.Vector3): THREE.Vector3 { const a = SEAT[s]; return out.set(a.x * M, FLOOR_Y + HEAD_Y * M, a.z * M); }
  /** 主菜单里头顶名牌该放的位置（屏幕像素） */
  tag(s: Side): { x: number; y: number } { const c = this.seats[s].cam; this.head(s, v); v.y += 0.305 * M; c.updateMatrixWorld(); v.project(c); return { x: (v.x * 0.5 + 0.5) * this.W, y: (-v.y * 0.5 + 0.5) * this.H }; }

  /** 主菜单里点到了哪位（屏幕像素） */
  hit(x: number, y: number): Side | null {
    for (const s of SIDES) { const c = this.seats[s].cam, at = (dy: number): { x: number; y: number } => { this.head(s, v); v.y += dy * M; v.project(c); return { x: (v.x * 0.5 + 0.5) * this.W, y: (-v.y * 0.5 + 0.5) * this.H }; }, top = at(0.28), low = at(-0.4), wide = (low.y - top.y) * 0.38; if (y > top.y && y < low.y && Math.abs(x - top.x) < wide) return s; } return null;
  }

  // —— 反应 ——
  private who(s: Side | 'star'): Person | null { return s === 'star' ? this.star.person : this.seats[s].person; }
  private after(sec: number, fn: () => void): void { this.later.push({ t: sec, fn }); }
  /** 看着某处，过一会儿再自己东张西望 */
  private glance(p: Person | null, at: THREE.Vector3, sec: number): void { if (!p) return; p.look(at); this.busy.set(p, sec); }
  /** 手放回原位，表情放松。坐在桌边时两只手搭在桌上 */
  private relax(p: Person, snap = false): void { const t = p.root.parent === this.star.group ? null : ON_TABLE; p.sign(false); p.reach('L', t, snap); p.reach('R', t, snap); p.feel('smile', 0); p.feel('lift', 0); }
  /** 说话 sec 秒，看着你；joy 是笑意 */
  speak(s: Side | 'star', sec: number, joy = 0.5): void { const p = this.who(s), seat = s === 'star' ? this.star : this.seats[s]; if (!p) return; p.talk(sec); p.feel('smile', joy); this.glance(p, seat.cam.position, sec + 0.6); this.after(sec + 0.5, () => p.feel('smile', 0)); }
  /** 打出一张牌：手往前一送，嘴里报牌名（sec 秒），大家都看看打的是什么 */
  toss(s: Side | 0, sec: number): void {
    const at = new THREE.Vector3(...([[0, 0.6, 5], [5, 0.6, 0], [0, 0.6, -5], [-5, 0.6, 0]] as const)[s]);
    for (const o of SIDES) { const p = this.seats[o].person; if (p && o !== s) this.after(0.12 + Math.random() * 0.25, () => this.glance(p, at, 1.1 + Math.random())); } if (!s) return;
    const p = this.seats[s].person; if (!p) return; if (sec) p.talk(sec); this.glance(p, at, 0.9); const k = near(s); p.reach(k, TOSS); this.after(0.34, () => p.reach(k, ON_TABLE));
  }
  /** 吃碰杠：精神一振，别家看过来 */
  claim(s: Side | 0, sec: number): void { for (const o of SIDES) { const p = this.seats[o].person; if (!p) continue; if (o === s) { p.act('perk'); this.speak(s, sec, 0.8); } else this.glance(p, s ? this.head(s, v) : this.seats[o].cam.position, 1.6); } }
  /** 胡牌：笑开了，举起 V 字手；star 是换人画面里打招呼 */
  cheer(s: Side | 'star', sec = 4): void { const p = this.who(s); if (!p) return; p.act('perk'); p.feel('smile', 1); p.feel('lift', 0.6); const k = near(s); p.sign(true, k); p.reach(k, s === 1 || s === 3 ? SIDEWAYS : BY_CHEEK); this.glance(p, (s === 'star' ? this.star : this.seats[s]).cam.position, sec); this.after(sec, () => this.relax(p)); }
  /** 别人胡了：点点头，或者耸耸肩 */
  concede(s: Side, to: Side | 0): void { const p = this.seats[s].person; if (!p) return; this.glance(p, to ? this.head(to, v) : this.seats[s].cam.position, 3); this.after(0.3 + Math.random() * 0.5, () => { p.act(Math.random() < 0.5 ? 'nod' : 'shrug'); p.feel('smile', 0.45); }); this.after(3, () => p.feel('smile', 0)); }
  /** 轮到谁：自己低头看牌，别人看着这位 */
  turn(s: Side | 0): void { this.active = s; if (!s) return; const p = this.seats[s].person; if (p?.sights[1]) this.glance(p, p.sights[1], 1.4); for (const o of SIDES) if (o !== s && Math.random() < 0.4) this.glance(this.seats[o].person, this.head(s, v), 1.2); }
  /** 收起所有动作（离开牌局、悔棋时） */
  calm(): void { this.later = []; this.active = 0; for (const s of SIDES) { const p = this.seats[s].person; if (p) { this.relax(p); p.look(null); } } this.busy.clear(); }

  /** 鼠标或手指移到了屏幕的哪里：大家都望过去，几秒不动就各看各的 */
  point(x: number, y: number): void { this.finger.x = x; this.finger.y = y; this.finger.left = 3.2; }
  private follow(p: Person, c: THREE.PerspectiveCamera): void {
    p.bones.head.getWorldPosition(w); v.copy(w).project(c); const dx = (this.finger.x - (v.x * 0.5 + 0.5) * this.W) / this.H, dy = ((-v.y * 0.5 + 0.5) * this.H - this.finger.y) / this.H, e = c.matrixWorld.elements;
    v.copy(c.position).sub(w).normalize().multiplyScalar(M); v.x += (e[0] * dx + e[4] * dy) * 1.5 * M; v.y += (e[1] * dx + e[5] * dy) * 1.5 * M; v.z += (e[2] * dx + e[6] * dy) * 1.5 * M; p.look(v.add(w));
  }

  // —— 绘制 ——
  apply(m: Mood, env: THREE.Texture | null): void {
    // 天色只轻轻染一点颜色，脸始终照得亮亮的，夜里也看得清是谁
    const day = 1 - m.lamp, white = new THREE.Color(0xfff6ee); this.scene.environment = env; this.scene.environmentIntensity = 0.3; this.key.color.copy(m.key).lerp(white, 0.72); this.key.intensity = mix(1.2, 1.25, day); this.rimTint.copy(m.sky).lerp(new THREE.Color(0xffffff), 0.35); this.rimK = 0.9; this.fill.color.copy(m.sky).lerp(white, 0.86); this.fill.groundColor.set(0xf0d2bc); this.fill.intensity = mix(1.8, 1.85, day);
  }

  /** 每帧先摆好镜头。k = 0 主菜单，1 对局；中间把每个人从座位上平移到桌边 */
  frame(menu: CamPose, k: number, W: number, H: number): void {
    this.k = k; this.W = W; this.H = H;
    for (const s of SIDES) {
      const { group, cam, spot } = this.seats[s], a = SEAT[s], b = BUST[s]; group.position.set(a.x, 0, a.z); group.rotation.y = a.yaw + a.turn * (1 - k); this.head(s, w);
      const yaw = a.yaw + b.from, d = b.dist * M, fov = (2 * Math.atan(H / spot.px / 2 / b.dist) * 180) / Math.PI; v.set(Math.sin(yaw) * Math.cos(b.down), Math.sin(b.down), Math.cos(yaw) * Math.cos(b.down)).multiplyScalar(d).add(w);
      cam.position.copy(menu.p).lerp(v, k); v.copy(menu.look).sub(menu.p).normalize().multiplyScalar(menu.p.distanceTo(w)).add(menu.p).lerp(w, k); cam.up.copy(up); cam.lookAt(v); cam.fov = mix(menu.fov, fov, k); view(cam, W, H, mix(menu.sx, spot.x / W - 0.5, k), mix(menu.sy, spot.y / H - 0.5, k));
    }
    const s = this.star; if (!s.on) return; s.group.position.set(0, 0, 1.2); s.group.rotation.y = s.spin; w.set(0, FLOOR_Y + STAR_Y * M, 1.2 * M); s.cam.position.copy(w).add(v.set(0, 0.24 * M, 3 * M)); aim(s.cam, w, 3, s.spot, W, H);
  }

  tick(dt: number): void {
    const due = this.later.filter((x) => (x.t -= dt) <= 0); if (due.length) { this.later = this.later.filter((x) => x.t > 0); for (const x of due) x.fn(); }
    const hot = (this.finger.left -= dt) > 0;
    for (const s of this.star.on ? [this.star] : SIDES.map((x) => this.seats[x])) {
      const p = s.person; if (!p) continue; const left = this.busy.get(p); if (left !== undefined) { if (left - dt > 0) this.busy.set(p, left - dt); else { this.busy.delete(p); p.look(null); } } else if (hot) this.follow(p, s.cam); else if (this.finger.left > -dt * 1.5) p.look(null);
      p.update(dt);
    }
  }

  /** 主菜单里三个人用同一个镜头一次画完；对局里一人一个镜头，灯光跟着镜头走，每张脸都亮堂 */
  draw(r: THREE.WebGLRenderer): void {
    const show = (on: Seat[]): void => { for (const s of [...SIDES.map((x) => this.seats[x]), this.star]) s.group.visible = on.includes(s); }, all = SIDES.map((x) => this.seats[x]);
    const shoot = (c: THREE.PerspectiveCamera, at: THREE.Vector3, gold: boolean): void => {
      c.updateMatrixWorld(); this.key.target.position.copy(at); this.rim.target.position.copy(at); this.key.position.set(-0.5, 0.65, 1).transformDirection(c.matrixWorld).multiplyScalar(100).add(at); this.rim.position.set(0.9, 0.5, -0.8).transformDirection(c.matrixWorld).multiplyScalar(100).add(at);
      this.rim.color.copy(gold ? GOLD : this.rimTint); this.rim.intensity = gold ? 3.2 : this.rimK; r.render(this.scene, c);
    };
    if (this.star.on) { show([this.star]); shoot(this.star.cam, w.set(0, 0, 1.2 * M), false); }
    else if (this.k < 0.001) { show(all); shoot(this.seats[2].cam, w.set(0, 0, 0), false); }
    else for (const s of SIDES) { show([this.seats[s]]); shoot(this.seats[s].cam, this.head(s, w), this.active === s); }
  }
}
