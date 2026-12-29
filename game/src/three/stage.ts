import * as THREE from 'three';
import type { Assets } from './assets.js';
import { Cookie } from './cookie.js';
import { Garden, FLOOR_Y, M } from './garden.js';
import { cloneMood, computeMood, lerpMood, type Mood } from './mood.js';
import { makeNoiseTexture } from './noise.js';
import { OWN_WIDTH, OWN_Z } from './layout.js';
import { People, view as viewOf, type CamPose } from './people.js';
import { Table, TABLE_HALF } from './table.js';
import { TileSet } from './tiles.js';
import type { WeatherNow } from '../weather/types.js';

export type Quality = 'high' | 'mid' | 'low';
/** menu 主菜单远景；play 对局视角 */
export type Shot = 'menu' | 'play';
/** 对局视角：big 牌大；view 风景多 */
export type PlayView = 'big' | 'view';

const mix = THREE.MathUtils.lerp;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly table: Table;
  readonly tiles: TileSet;
  readonly garden: Garden;
  readonly people: People;
  readonly tableScene = new THREE.Scene();
  /** 牌桌相机与园景相机：对局时俯看牌桌、平看园景，主菜单时两者重合 */
  readonly camT = new THREE.PerspectiveCamera(45, 1.5, 1, 400);
  readonly camE = new THREE.PerspectiveCamera(45, 1.5, 2, 6000);
  mood: Mood;
  /** 0 = 主菜单镜头，1 = 对局镜头 */
  shot = 0;
  view: PlayView = 'big';
  quality: Quality = 'high';
  /** 顶部留给园景的比例，会随平板长宽比调整 */
  private from: Mood; private to: Mood; private blend = 1; private blendDur = 1;
  private readonly key = new THREE.SpotLight(0xffffff, 1);
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0x6d5136, 1);
  private readonly rim = new THREE.DirectionalLight(0xffffff, 0.35);
  private readonly cookie: Cookie;
  private bg: THREE.FramebufferTexture | null = null; private bgK = 0; private bgScene = new THREE.Scene(); private bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private bgMat!: THREE.ShaderMaterial; private lastBg = -1; private bgFrames = 0;
  private readonly pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private envScene = new THREE.Scene(); private envSky!: THREE.Mesh; private envLamp!: THREE.Mesh; private envFloor!: THREE.Mesh;
  private envKey = '';
  private t = 0; private flashT = -1; private nextFlash = 4;
  private w = 1; private h = 1; private lastCookie = -1; private lastShadow = -1;
  /** 打雷时回调，用来播放雷声 */
  onThunder: ((delay: number, power: number) => void) | null = null;
  /** 换人画面：桌子收起来，只留一位牌友在台前 */
  get casting(): boolean { return this.people.star.on; }
  /** 对局镜头被外界轻微推动（胡牌时拉近等） */
  readonly nudge = { dolly: 0, yaw: 0, lift: 0 };
  private readonly probe = new THREE.PerspectiveCamera();

  constructor(canvas: HTMLCanvasElement, assets: Assets, w: WeatherNow) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.NeutralToneMapping; r.autoClear = false;
    const noise = makeNoiseTexture(256);
    this.table = new Table(assets); this.tiles = new TileSet(assets.atlas, assets.atlasN);
    this.garden = new Garden(assets, noise); this.people = new People(assets.models.chinese_armchair);
    this.cookie = new Cookie(noise);
    this.tableScene.add(this.table.group, this.tiles.mesh, this.tiles.contact);

    const k = this.key; k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.bias = -0.0007; k.shadow.normalBias = 0.022; k.shadow.radius = 3.2;
    k.angle = 0.42; k.penumbra = 0.5; k.decay = 0; k.map = this.cookie.target.texture; k.shadow.camera.near = 20; k.shadow.camera.far = 90;
    this.tableScene.add(k, k.target, this.fill, this.rim);
    this.rim.position.set(-6, 26, 40);

    this.bgMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { uMap: { value: null }, uPx: { value: new THREE.Vector2() }, uBlur: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      // 景深：园景在焦外，柔一点，注意力留给牌桌
      fragmentShader: `varying vec2 vU; uniform sampler2D uMap; uniform vec2 uPx; uniform float uBlur;
        void main(){ vec3 c = texture2D(uMap, vU).rgb * 1.4; float w = 1.4;
          for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / 12.) * uBlur; c += texture2D(uMap, vU + vec2(cos(a), sin(a)) * r * uPx).rgb; w += 1.; }
          c /= w; vec2 q = vU - .5; c *= 1. - dot(q, q) * .30 * step(.01, uBlur); gl_FragColor = vec4(c, 1.); }`,
    });
    this.bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMat));
    this.pmrem = new THREE.PMREMGenerator(r); this.buildEnv();
    this.mood = computeMood(w); this.from = cloneMood(this.mood); this.to = cloneMood(this.mood);
    this.applyMood(true);
  }

  // —— 牌面反光用的小环境 ——
  private buildEnv(): void {
    this.envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uGround: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uTop, uLow, uGround; void main(){ vec3 d = normalize(vD); float roof = smoothstep(.45, .75, d.y) * .82;
        vec3 c = mix(uLow, uTop, smoothstep(0., .6, d.y)); c = mix(c, uGround, smoothstep(.03, -.12, d.y)); c = mix(c, uGround * .45, roof); c *= .55 + .75 * smoothstep(.4, -.6, d.z); gl_FragColor = vec4(c, 1.); }`,
    }));
    this.envLamp = new THREE.Mesh(new THREE.SphereGeometry(4.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.envLamp.position.set(-5, 21, -7);
    this.envFloor = new THREE.Mesh(new THREE.PlaneGeometry(7, 13), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); this.envFloor.position.set(16, 17, -24); this.envFloor.lookAt(0, 0, 0);
    this.envScene.add(this.envSky, this.envLamp, this.envFloor);
  }

  private bakeEnv(): void {
    const m = this.mood, lin = (c: THREE.Color) => c.clone().convertSRGBToLinear();
    const key = [m.top, m.low, m.key].map((c) => [c.r, c.g, c.b].map((v) => Math.round(v * 24)).join()).join('|') + Math.round(m.lamp * 10);
    if (key === this.envKey) return;
    this.envKey = key;
    const u = (this.envSky.material as THREE.ShaderMaterial).uniforms;
    u.uTop.value.copy(lin(m.top)).lerp(new THREE.Color(0.5, 0.5, 0.5), 0.12); u.uLow.value.copy(lin(m.low)).multiplyScalar(1.25); u.uGround.value.set(0.17, 0.10, 0.06).multiplyScalar(0.5 + 0.6 * Math.min(1, m.ambientK));
    (this.envLamp.material as THREE.MeshBasicMaterial).color.set(0xffc98a).multiplyScalar(0.3 + 9 * m.lamp);
    (this.envFloor.material as THREE.MeshBasicMaterial).color.copy(m.key).multiplyScalar(0.6 + 5 * (1 - m.lamp));
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0.02, 1, 100);
    this.tableScene.environment = this.env.texture; this.garden.scene.environment = this.env.texture;
    this.garden.scene.environmentIntensity = 0.5;
    old?.dispose();
  }

  /** 换天气：sec 秒内平滑过渡；0 表示立即 */
  setWeather(w: WeatherNow, sec = 6): void {
    this.from = cloneMood(this.mood); this.to = computeMood(w); this.blend = sec <= 0 ? 1 : 0; this.blendDur = Math.max(sec, 0.01);
    if (sec <= 0) { this.mood = cloneMood(this.to); this.applyMood(true); }
  }

  private applyMood(env: boolean): void {
    const m = this.mood, k = this.key;
    this.garden.apply(m); this.cookie.apply(m);
    k.color.copy(m.key); k.intensity = m.keyK; k.position.copy(m.keyDir).multiplyScalar(52); k.target.position.set(0, 0, 0.6); k.map = this.cookie.target.texture;
    this.fill.color.copy(m.sky); this.fill.groundColor.copy(m.ground); this.fill.intensity = m.hemiK;
    this.rim.color.set(0xfff3e0); this.rim.intensity = mix(1.42, 1.1, m.lamp);
    this.tableScene.environmentIntensity = mix(0.62, 0.5, m.lamp);
    if (env) this.bakeEnv();
    this.people.apply(m, this.env?.texture ?? null);
    this.tiles.moved = true;
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w; this.h = h;
    const cap = this.quality === 'high' ? 2 : this.quality === 'mid' ? 1.5 : 1.1;
    this.renderer.setPixelRatio(Math.min(dpr, cap)); this.renderer.setSize(w, h, false);
    this.placeCameras();
  }

  /**
   * 对局镜头：给定「手牌占屏宽」「桌子远端高度」「手牌底边高度」三个条件，反解俯角、距离与画面平移。
   * 这样 3:2、16:10、16:9 的平板都能让手牌尽量大，又看得到窗外天气。
   */
  private playPose(): CamPose {
    const a = this.w / this.h, big = this.view === 'big', fov = 30, tf = Math.tan((fov * Math.PI) / 360);
    const yFar = big ? 0.185 : 0.25, yNear = 0.985;
    const row = { y: 0.9, z: OWN_Z - 0.4 }, near = { y: 0.25, z: OWN_Z + 0.75 }, far = { y: 0.45, z: -TABLE_HALF };
    const solve = (fill: number): { p: number; d: number; sy: number } => {
      const depthRow = OWN_WIDTH / (2 * fill * a * tf);
      const at = (p: number) => {
        const sn = Math.sin(p), cs = Math.cos(p), d = depthRow + row.y * sn + row.z * cs;
        const y = (q: { y: number; z: number }) => (0.5 * (q.y * cs - q.z * sn)) / ((d - q.y * sn - q.z * cs) * tf);
        return { d, sy: yNear - (0.5 - y(near)), far: yNear - (0.5 - y(near)) + 0.5 - y(far) };
      };
      let lo = 0.4, hi = 1.12;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(m).far > yFar) lo = m; else hi = m; }
      const p = (lo + hi) / 2, r = at(p); return { p, d: r.d, sy: r.sy };
    };
    // 先让手牌占 80% 屏宽；若俯角太平（宽屏）就略微缩小手牌，保证牌河看得清
    let fill = big ? 0.8 : 0.74, r = solve(fill);
    for (; r.p < (big ? 0.66 : 0.6) && fill > 0.5; fill -= 0.01) r = solve(fill);
    return { p: new THREE.Vector3(0, Math.sin(r.p) * r.d, Math.cos(r.p) * r.d), look: new THREE.Vector3(), fov, sx: 0, sy: r.sy };
  }

  /** 主菜单镜头：坐在水榭里平视湖景，牌桌在前景；画面左移，右边留给按钮 */
  private menuPose(): CamPose {
    const a = this.w / this.h, back = Math.max(0, 1.5 - a) * 40;
    const p = new THREE.Vector3(0, FLOOR_Y + 1.62 * M, 3.05 * M + back);
    return { p, look: p.clone().add(new THREE.Vector3(0, -Math.sin(0.1), -Math.cos(0.1)).multiplyScalar(100)), fov: 41, sx: -0.15, sy: 0 };
  }

  /** 对局时三位牌友露脸的位置：两边的人贴着桌子的斜边，对面的人刚好高出桌沿 */
  private seatSpots(B: CamPose): void {
    const c = this.probe, W = this.w, H = this.h, rem = this.rem, at = (x: number, z: number) => { const q = new THREE.Vector3(x * TABLE_HALF, 0.45, z * TABLE_HALF).project(c); return { x: (q.x * 0.5 + 0.5) * W, y: (-q.y * 0.5 + 0.5) * H }; };
    c.position.copy(B.p); c.lookAt(B.look); c.fov = B.fov; viewOf(c, W, H, B.sx, B.sy); c.updateMatrixWorld(); const far = at(-1, -1), near = at(-1, 1), y = far.y + 6.2 * rem, edge = far.x + ((near.x - far.x) * (y - far.y)) / (near.y - far.y), x = Math.min(edge * 0.43, 13 * rem);
    const s = this.people.seats; s[3].spot = { x, y, px: 37 * rem }; s[1].spot = { x: W - x, y, px: 37 * rem }; s[2].spot = { x: W / 2, y: far.y - 8.2 * rem, px: 29.5 * rem }; this.people.star.spot = { x: 0.357 * W, y: H * 0.486, px: 56 * rem };
  }
  /** 界面的基本单位（和网页的 rem 一致），人物大小跟着它走 */
  get rem(): number { return 10 * Math.min(2, Math.max(0.5, Math.min(this.w / 1440, this.h / 960))); }

  placeCameras(): void {
    const A = this.menuPose(), B = this.playPose(), k = this.casting ? 0 : this.shot, n = this.nudge;
    const sway = 1 - k, sx = Math.sin(this.t * 0.13) * 1.6 * sway, sy = Math.sin(this.t * 0.17 + 1) * 0.5 * sway;
    const p = A.p.clone().lerp(B.p, k), look = A.look.clone().lerp(B.look, k); p.x += sx; p.y += sy;
    if (n.dolly || n.yaw || n.lift) { const d = p.clone().sub(look); d.applyAxisAngle(new THREE.Vector3(0, 1, 0), n.yaw).multiplyScalar(1 - n.dolly); p.copy(look).add(d); p.y += n.lift; }
    const T = this.camT; T.position.copy(p); T.lookAt(look); T.fov = mix(A.fov, B.fov, k); viewOf(T, this.w, this.h, mix(A.sx, B.sx, k), mix(A.sy, B.sy, k));

    // 园景镜头：站在桌边平视，水平线落在画面高处；与牌桌镜头分开取景，两边都好看
    const pitch = this.view === 'big' ? 0.272 : 0.235;
    const E = this.camE, ep = new THREE.Vector3(0, FLOOR_Y + 1.7 * M, 2.2 * M), el = ep.clone().add(new THREE.Vector3(0, -Math.sin(pitch), -Math.cos(pitch)).multiplyScalar(100));
    E.position.copy(A.p).lerp(ep, k); E.position.x += sx; E.position.y += sy; E.lookAt(A.look.clone().lerp(el, k)); E.fov = mix(A.fov, 44, k); viewOf(E, this.w, this.h, mix(A.sx, 0, k), 0);
    A.p.x += sx; A.p.y += sy; this.seatSpots(B); this.people.frame(A, k, this.w, this.h);
  }

  /** 把牌的位置换算成屏幕像素（给飘字、箭头等界面元素定位） */
  project(v: THREE.Vector3): { x: number; y: number } {
    const q = v.clone().project(this.camT); return { x: (q.x * 0.5 + 0.5) * this.w, y: (-q.y * 0.5 + 0.5) * this.h };
  }

  private thunder(dt: number): void {
    const m = this.mood, g = this.garden;
    if (m.thunder > 0.4) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) { this.nextFlash = 9 + Math.random() * 16; this.flashT = 0; const d = 0.7 + Math.random() * 1.8; this.onThunder?.(d, 1 - d / 4); }
    }
    if (this.flashT >= 0) {
      this.flashT += dt; const f = this.flashT;
      // 柔和的两次闪光，避免强烈频闪刺激眼睛
      g.flash = 0.55 * Math.exp(-Math.max(0, f) * 5) + (f > 0.22 ? 0.4 * Math.exp(-(f - 0.22) * 4) : 0);
      if (f > 1.6) { this.flashT = -1; g.flash = 0; }
    }
  }

  render(dt: number): void {
    this.t += dt; const r = this.renderer;
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDur); const e = this.blend * this.blend * (3 - 2 * this.blend);
      lerpMood(this.from, this.to, e, this.mood); this.applyMood(this.blend >= 1 || Math.floor(this.blend * 8) !== Math.floor((this.blend - dt / this.blendDur) * 8));
    }
    this.thunder(dt);
    const cast = this.casting; this.placeCameras(); this.garden.setShot(cast ? 0 : this.shot);
    this.garden.tick(this.t, this.h / 900 * r.getPixelRatio()); this.table.plate.tick(this.t); this.tiles.time.value = this.t;
    if (this.t - this.lastCookie > 1 / 31) { this.lastCookie = this.t; this.cookie.render(r, this.t); }
    this.tiles.sync(); this.people.tick(dt);

    const s = r.shadowMap, play = cast || this.shot > 0.995; r.setRenderTarget(null);
    const shadowE = this.garden.shadowDirty && (!play || this.bgFrames === 0);
    if (!play) {
      this.bgFrames = 0; this.bgK = 0; r.clear(); s.needsUpdate = shadowE; if (shadowE) this.garden.shadowDirty = false; r.render(this.garden.scene, this.camE); r.clearDepth();
    } else {
      // 对局中和换人时：园景以较低分辨率、每秒约 30 帧更新，再虚化铺底，省电又有景深
      const pr = r.getPixelRatio(), k = this.quality === 'low' ? 0.5 : 0.66, W = Math.floor(this.w * pr * k), H = Math.floor(this.h * pr * k);
      if (!this.bg || this.bg.image.width !== W || this.bg.image.height !== H) { this.bg?.dispose(); this.bg = new THREE.FramebufferTexture(W, H); this.bg.minFilter = this.bg.magFilter = THREE.LinearFilter; this.bgMat.uniforms.uMap.value = this.bg; this.lastBg = -1; }
      this.bgK = Math.min(1, this.bgK + dt * 1.6);
      if (this.t - this.lastBg > 1 / 31) {
        this.lastBg = this.t; this.bgFrames++;
        r.setViewport(0, 0, W / pr, H / pr); r.clear(); s.needsUpdate = this.garden.shadowDirty; this.garden.shadowDirty = false;
        r.render(this.garden.scene, this.camE); r.copyFramebufferToTexture(this.bg); r.setViewport(0, 0, this.w, this.h);
      }
      const u = this.bgMat.uniforms; u.uPx.value.set(1 / W, 1 / H); u.uBlur.value = (H / 640) * 2.1 * this.bgK;
      r.clear(); s.needsUpdate = false; r.render(this.bgScene, this.bgCam);
    }
    // 主菜单里人和桌子共用一套前后关系，手才搭得上桌面；镜头动起来以后，人画在桌子后面
    s.needsUpdate = false; this.people.draw(r); if (cast) return; if (this.shot > 0.001) r.clearDepth();
    s.needsUpdate = this.tiles.moved || this.t - this.lastShadow > 2; if (s.needsUpdate) { this.lastShadow = this.t; this.tiles.moved = false; }
    r.render(this.tableScene, this.camT);
  }
}
