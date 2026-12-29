import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets } from './assets.js';
import type { Mood } from './mood.js';
import { SKY_GLSL, applySky, makeSkyDome, makeSkyUniforms, type SkyUniforms } from './sky.js';

/** 1 米 = 31 个牌宽单位；桌面离地 0.75 米 */
export const M = 31;
export const FLOOR_Y = -0.755 * M;
/** 三位牌友的座位：1 在右、2 在对面、3 在左。离桌心多远（米）、朝向；turn 是主菜单里往镜头这边侧过来多少 */
export const SEAT: Record<1 | 2 | 3, { x: number; z: number; yaw: number; turn: number }> = { 1: { x: 0.71, z: -0.03, yaw: -Math.PI / 2, turn: 0.32 }, 2: { x: 0, z: -0.74, yaw: 0, turn: 0 }, 3: { x: -0.71, z: -0.03, yaw: Math.PI / 2, turn: -0.32 } };
/** 椅子多高、往后让开多少（米）。公仔腿短，坐在厚坐垫的前沿，小腿才垂得下来 */
export const CHAIR = { high: 1.02, z: -0.095 };

let seed = 20260718;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a: number, b: number) => a + (b - a) * rnd();

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const TEX = {
  brick: () => canvasTex(256, 256, (g) => {
    g.fillStyle = '#c3c7c4'; g.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 16; r++) for (let i = -1; i < 9; i++) {
      const v = 112 + rnd() * 34; g.fillStyle = `rgb(${v - 8},${v + 2},${v + 6})`; g.fillRect(i * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14);
    }
  }, true),
  bamboo: () => canvasTex(256, 256, (g) => {
    for (let i = 0; i < 60; i++) {
      const x = 128 + (rnd() - 0.5) * 60, y = 40 + rnd() * 60, a = (rnd() - 0.5) * 2.4 + Math.PI / 2, L = 60 + rnd() * 80, w = 6 + rnd() * 5;
      const k = 0.55 + rnd() * 0.6; g.fillStyle = `rgb(${112 * k},${142 * k},${66 * k})`;
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.4, -w, L, 0); g.quadraticCurveTo(L * 0.4, w, 0, 0); g.fill(); g.restore();
    }
  }),
  banana: () => canvasTex(128, 512, (g) => {
    const gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#4a6d38'); gr.addColorStop(0.5, '#7f9c56'); gr.addColorStop(1, '#456835');
    g.fillStyle = gr; g.beginPath(); g.moveTo(64, 0); g.bezierCurveTo(140, 60, 134, 380, 72, 512); g.lineTo(56, 512); g.bezierCurveTo(-6, 380, -12, 60, 64, 0); g.fill();
    g.strokeStyle = 'rgba(30,80,30,.35)'; g.lineWidth = 1.5;
    for (let y = 10; y < 500; y += 9) { g.beginPath(); g.moveTo(64, y + 16); g.lineTo(2, y - 8); g.moveTo(64, y + 16); g.lineTo(126, y - 8); g.stroke(); }
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9; i++) { const y = 50 + rnd() * 400, l = rnd() < 0.5; g.beginPath(); const x = l ? 0 : 128, k = l ? 1 : -1; g.moveTo(x, y - 7); g.lineTo(x + k * (26 + rnd() * 26), y + 10); g.lineTo(x, y + 9); g.fill(); }
    g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#c3cf95'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 6); g.lineTo(64, 512); g.stroke();
  }),
  leaves: () => canvasTex(256, 256, (g) => {
    for (let i = 0; i < 260; i++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 104, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, k = 0.42 + (i / 260) * 0.5 + rnd() * 0.28 - (y - 128) / 700;
      g.fillStyle = `rgb(${96 * k + 6},${126 * k + 4},${58 * k + 4})`; g.save(); g.translate(x, y); g.rotate(rnd() * 6.28); g.beginPath(); g.ellipse(0, 0, 11, 5.2, 0, 0, 7); g.fill(); g.restore();
    }
  }),
  kapok: () => canvasTex(128, 128, (g) => {
    for (let i = 0; i < 9; i++) {
      const x = 22 + rnd() * 84, y = 22 + rnd() * 84;
      for (let k = 0; k < 5; k++) { g.save(); g.translate(x, y); g.rotate((k * 6.28) / 5 + i); g.fillStyle = k % 2 ? '#d9532f' : '#bb3a22'; g.beginPath(); g.ellipse(0, -8, 5, 9, 0, 0, 7); g.fill(); g.restore(); }
      g.fillStyle = '#ffce54'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
    }
  }),
  /** 挂落：步步锦木格 */
  lattice: () => canvasTex(512, 128, (g) => {
    g.strokeStyle = '#5a2417'; g.lineWidth = 9; g.strokeRect(4, 4, 504, 120); g.lineWidth = 6;
    for (let i = 0; i < 4; i++) {
      const x = i * 128;
      g.strokeRect(x + 14, 16, 100, 96); g.strokeRect(x + 34, 34, 60, 60); g.beginPath();
      g.moveTo(x + 64, 4); g.lineTo(x + 64, 34); g.moveTo(x + 64, 94); g.lineTo(x + 64, 124); g.moveTo(x, 64); g.lineTo(x + 34, 64); g.moveTo(x + 94, 64); g.lineTo(x + 128, 64); g.stroke();
      g.beginPath(); g.arc(x + 64, 64, 17, 0, 7); g.stroke();
    }
  }),
  /** 满洲窗：西关大屋的彩色玻璃 */
  glass: () => canvasTex(1024, 192, (g) => {
    const col = ['#c22f2f', '#2b63b8', '#1f8a55', '#e0a02a', '#7a3a9a', '#f2efe2'];
    g.fillStyle = '#4a1d13'; g.fillRect(0, 0, 1024, 192);
    for (let i = 0; i < 8; i++) {
      const x = i * 128 + 7;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 5; b++) {
        const mid = a === 1 && b > 0 && b < 4; g.fillStyle = mid ? '#f4efdc' : col[(a * 2 + b * 3 + i) % 5]; g.fillRect(x + 4 + a * 37, 9 + b * 35, 33, 31);
      }
      g.fillStyle = col[(i + 1) % 5]; g.save(); g.translate(x + 57, 97); g.rotate(Math.PI / 4); g.fillRect(-15, -15, 30, 30); g.restore();
    }
  }),
};

type Glow = { m: THREE.MeshBasicMaterial | THREE.SpriteMaterial; base: THREE.Color; night: number; day: number };

export class Garden {
  readonly scene = new THREE.Scene();
  readonly root = new THREE.Group();
  readonly sky: SkyUniforms;
  /** 闪电亮度，由外部每帧写入 */
  flash = 0;
  shadowDirty = true;
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x54604a, 1);
  private readonly lamps: THREE.PointLight[] = [];
  private readonly glows: Glow[] = [];
  private readonly lampMats: THREE.MeshStandardMaterial[] = [];
  private readonly hills: { m: THREE.MeshBasicMaterial; k: number }[] = [];
  private readonly wind = { value: 0 };
  private readonly time = { value: 0 };
  private readonly water: THREE.ShaderMaterial;
  private readonly rain: THREE.InstancedMesh; private readonly rainU: Record<string, THREE.IUniform>;
  private readonly snow: THREE.Points; private readonly snowU: Record<string, THREE.IUniform>;
  private readonly flies: THREE.Points; private readonly fliesU: Record<string, THREE.IUniform>;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshBasicMaterial;
  private readonly plaqueTex: THREE.CanvasTexture;
  private readonly board: THREE.Group;
  private ambientK = 1; private directK = 1;

  constructor(a: Assets, noise: THREE.Texture) {
    this.root.scale.setScalar(M); this.root.position.y = FLOOR_Y; this.scene.add(this.root);
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.0002);
    this.sky = makeSkyUniforms(noise);
    this.scene.add(makeSkyDome(this.sky, 5200));
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1536, 1536); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.4; this.sun.shadow.radius = 2.5;
    Object.assign(this.sun.shadow.camera, { left: -5.2 * M, right: 5.2 * M, top: 5 * M, bottom: -4.2 * M, near: 10, far: 17 * M });
    this.scene.add(this.sun, this.sun.target, this.hemi);

    const lacquer = new THREE.MeshStandardMaterial({ color: 0x6d2216, roughness: 0.36 });
    const darkWood = new THREE.MeshStandardMaterial({ map: a.woodD, color: 0x8c5a48, roughness: 0.5 });
    const stone = new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.85 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, cast = true) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; this.root.add(o); return o;
    };

    // —— 水榭：大阶砖地面、朱漆柱、挂落、满洲窗、栏杆 ——
    for (const t of [a.floorD, a.floorN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4.6, 3.6); t.anisotropy = 8; }
    a.floorD.colorSpace = THREE.SRGBColorSpace;
    this.floorMat = new THREE.MeshStandardMaterial({ map: a.floorD, normalMap: a.floorN, roughness: 0.62, color: 0xe6c4ae });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 7.2), this.floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0.95); floor.receiveShadow = true; this.root.add(floor);
    add(new THREE.BoxGeometry(9.4, 0.62, 0.24), stone, 0, -0.31, -2.72, false);
    const col = new THREE.CylinderGeometry(0.105, 0.112, 3.1, 20), drum = new THREE.CylinderGeometry(0.15, 0.185, 0.24, 20);
    for (const x of [-2.55, 2.55, -4.3, 4.3]) { add(col, lacquer, x, 1.7, -2.42); add(drum, stone, x, 0.12, -2.42); }
    add(new THREE.BoxGeometry(9.2, 0.2, 0.18), lacquer, 0, 3.08, -2.42);
    add(new THREE.BoxGeometry(9.2, 0.09, 0.12), lacquer, 0, 2.52, -2.42);
    const lat = new THREE.MeshStandardMaterial({ map: TEX.lattice(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 });
    lat.map!.wrapS = THREE.RepeatWrapping; lat.map!.repeat.set(2, 1);
    for (const [x, w] of [[0, 4.9], [-3.43, 1.55], [3.43, 1.55]]) {
      const m = lat.clone(); m.map = lat.map!.clone(); m.map.repeat.set(w / 1.25, 1); m.map.needsUpdate = true;
      add(new THREE.PlaneGeometry(w, 0.3), m, x, 2.33, -2.42);
    }
    const glass = TEX.glass(); this.glassMat = new THREE.MeshBasicMaterial({ map: glass, toneMapped: false, side: THREE.DoubleSide });
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.44), this.glassMat); gl.position.set(0, 2.78, -2.44); this.root.add(gl);
    // 栏杆：中间留口
    const rail: THREE.BufferGeometry[] = [];
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); rail.push(g); };
    for (const [x0, x1] of [[-4.2, 4.2]]) {
      box(x1 - x0, 0.07, 0.1, (x0 + x1) / 2, 0.86, -2.5); box(x1 - x0, 0.045, 0.06, (x0 + x1) / 2, 0.68, -2.5); box(x1 - x0, 0.05, 0.07, (x0 + x1) / 2, 0.16, -2.5);
      for (let x = x0 + 0.06; x < x1; x += 0.14) box(0.03, 0.52, 0.035, x, 0.42, -2.5);
    }
    add(mergeGeometries(rail)!, lacquer, 0, 0, 0);

    // —— 匾额 ——
    this.plaqueTex = canvasTex(1024, 288, () => {});
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 0.06), new THREE.MeshStandardMaterial({ color: 0x8a5a1c, metalness: 0.75, roughness: 0.36 }));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.47), new THREE.MeshStandardMaterial({ map: this.plaqueTex, roughness: 0.42, emissiveMap: this.plaqueTex, emissive: 0xffffff, emissiveIntensity: 0.32 })); face.position.z = 0.034;
    const board = new THREE.Group(); board.add(frame, face); board.position.set(0, 2.36, -2.24); board.rotation.x = 0.1; this.root.add(board);
    this.board = board; this.drawPlaque('粤韵雀局');

    // —— 宫灯 ——
    const lampModel = a.models.chinese_chandelier;
    const halo = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,214,140,.95)'); r.addColorStop(0.35, 'rgba(255,170,80,.34)'); r.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    lampModel.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) { const m = mesh.material as THREE.MeshStandardMaterial; m.emissiveMap = m.map; m.emissive = new THREE.Color(1, 0.62, 0.28); m.emissiveIntensity = 0; m.metalness = Math.min(m.metalness, 0.4); this.lampMats.push(m); }
    });
    for (const [x, y, z, s] of [[-1.42, 1.98, -2.15, 0.62], [1.42, 1.98, -2.15, 0.62]]) {
      const o = lampModel.clone(); const b = new THREE.Box3().setFromObject(lampModel); o.scale.setScalar(s); o.position.set(x, y - b.max.y * s + 0.45, z); this.root.add(o);
      const sp = new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
      const h = new THREE.Sprite(sp); h.scale.setScalar(1.5); h.position.set(x, y + 0.12, z + 0.05); this.root.add(h); this.glows.push({ m: sp, base: new THREE.Color(0.9, 0.62, 0.36), night: 0.85, day: 0 });
      const p = new THREE.PointLight(0xffb670, 0, 5.4 * M, 1.6); p.position.set(x, y, z + 0.2); this.root.add(p); this.lamps.push(p);
      add(new THREE.CylinderGeometry(0.008, 0.008, 1.2, 6), darkWood, x, y + 0.95, z, false);
    }

    // —— 池塘 ——
    this.water = new THREE.ShaderMaterial({
      uniforms: { ...this.sky, uRain: { value: 0 }, uBank: { value: new THREE.Color() }, uLampK: { value: 0 }, uFogC: { value: new THREE.Color() }, uFogD: { value: 0 } },
      vertexShader: 'varying vec3 vW; varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vP = position.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${SKY_GLSL} varying vec3 vW; varying vec2 vP; uniform float uRain, uLampK, uFogD; uniform vec3 uBank, uFogC;
        vec2 rings(vec2 p, float s, float t){ vec2 id = floor(p * s), f = fract(p * s) - .5; float r = h21(id + floor(t + h21(id)) * 3.1), k = fract(t + h21(id)); f -= (vec2(r, fract(r * 17.)) - .5) * .5;
          float d = length(f), w = sin((d - k * .42) * 60.) * smoothstep(.09, .0, abs(d - k * .42)) * (1. - k) * step(.35, r); return f / max(d, .001) * w; }
        void main(){
          vec2 p = vP; vec3 V = normalize(vW - cameraPosition);
          float dist = length(vW - cameraPosition) / ${M.toFixed(1)};
          vec2 n = (texture2D(uNoise, p * .11 + uT * vec2(.006, .010)).rg + texture2D(uNoise, p * .29 - uT * vec2(.011, .007)).gr - 1.) * (.10 + .10 * uWind);
          if (uRain > .01) n += (rings(p, 2.3, uT * 1.1) + rings(p + 3.7, 3.4, uT * 1.35)) * .22 * uRain * smoothstep(12., 3., dist);
          vec3 N = normalize(vec3(n.x, 1., n.y)); vec3 R = reflect(V, N); R.y = abs(R.y) + .002;
          vec3 c = skyBase(R); float cl = clouds(R.xz / (R.y + .1) * 1.35, uT); c = mix(c, mix(uShade, uLit, .6), smoothstep(mix(.74, .18, uCloud), 1., cl) * .7);
          float el = R.y, edge = .035 + .05 * texture2D(uNoise, vec2(R.x * .8 + .13, .2)).r + .02 * texture2D(uNoise, vec2(R.x * 4., .7)).g + .10 * smoothstep(.30, .55, abs(R.x));
          c = mix(uBank * (.75 + .5 * texture2D(uNoise, R.xz * 1.4).g), c, smoothstep(edge - .03, edge + .03, el));
          c += uGlow * pow(max(dot(R, uSun), 0.), 90.) * 1.2 + vec3(1., .85, .6) * uDisc * smoothstep(.9965, .9995, dot(R, uSun)) * .7;
          c += vec3(.8, .86, 1.) * uMoonLit * smoothstep(.988, .9996, dot(R, uMoon)) * .9;
          c += vec3(1., .55, .2) * uLampK * .32 * smoothstep(.17, .0, abs(abs(p.x) - 1.5 - n.x * 2.)) * smoothstep(22., 29., vP.y * -1.);
          float F = .34 + .66 * pow(1. - max(dot(-V, N), 0.), 3.);
          vec3 deep = uBank * .55 + uMid * .05; c = mix(deep, c, clamp(F, 0., 1.));
          c = mix(c, uFogC, 1. - exp(-pow(dist * uFogD, 2.)));
          gl_FragColor = vec4(c + uFlash * .25, 1.);
        }`,
    });
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(150, 60), this.water); pond.rotation.x = -Math.PI / 2; pond.position.set(0, -0.46, -32.7); this.root.add(pond);

    this.buildLotus(); this.buildBank(a); this.buildPlants(); this.buildHills();
    this.buildFurniture(a);

    // —— 雨、雪、萤火虫 ——
    const rg = new THREE.PlaneGeometry(1, 1), N = 2200, off = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const near = i % 7 === 0;                 // 七分之一是檐口滴水，成一排雨帘
      off[i * 4] = near ? Math.round(rr(-34, 34)) * 0.13 : rr(-9.5, 9.5); off[i * 4 + 1] = rnd(); off[i * 4 + 2] = near ? -2.86 : -3.1 - rnd() ** 1.5 * 9.5; off[i * 4 + 3] = rnd();
    }
    rg.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 4));
    this.rainU = { uT: this.sky.uT, uK: { value: 0 }, uWind: this.sky.uWind, uC: { value: new THREE.Color() }, uFlash: this.sky.uFlash };
    this.rain = new THREE.InstancedMesh(rg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.rainU,
      vertexShader: `attribute vec4 aO; uniform float uT, uK, uWind; varying float vA; varying vec2 vU;
        void main(){ float drip = step(-2.9, aO.z); float sp = mix(1.5, 1.05, drip) + aO.w * .5; float y = mix(5.2, 3.0, drip) * (1. - fract(aO.y + uT * sp)) - .45;
          float L = mix(.44, .13, drip) * (.7 + .6 * aO.w) * (.6 + .6 * uK), W = mix(.0062, .0074, drip);
          float slant = (uWind * .32 - .04) * (1. - drip); vec3 p = vec3(aO.x + position.x * W + (position.y * L + y) * -slant, y + position.y * L, aO.z);
          vU = uv; vA = step(aO.w, uK * 1.05) * mix(.6, .85, drip) * smoothstep(-13., -4., aO.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: 'uniform vec3 uC; uniform float uFlash; varying float vA; varying vec2 vU; void main(){ gl_FragColor = vec4(uC + uFlash * .4, vA * smoothstep(0., .3, vU.y) * smoothstep(1., .55, vU.y)); }',
    }), N); this.rain.frustumCulled = false; this.rain.renderOrder = 6; this.root.add(this.rain);

    const pts = (n: number, fn: (i: number) => [number, number, number]) => { const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p.set(fn(i), i * 3); s[i] = rnd(); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1)); return g; };
    this.snowU = { uT: this.sky.uT, uK: { value: 0 }, uP: { value: 1 } };
    this.snow = new THREE.Points(pts(1300, () => [rr(-10, 10), rnd(), rr(-13, -2.9)]), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.snowU,
      vertexShader: 'attribute float aS; uniform float uT, uK, uP; varying float vA; void main(){ float y = 5. * (1. - fract(position.y + uT * (.10 + aS * .07))) - .45; vec3 p = vec3(position.x + sin(uT * .7 + aS * 40.) * .25, y, position.z); vec4 m = modelViewMatrix * vec4(p, 1.); vA = step(aS, uK) * .96; gl_PointSize = uP * (34. + 48. * fract(aS * 9.)) * 31. / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(1., 1., 1., vA * smoothstep(.5, .18, d)); }',
    })); this.snow.frustumCulled = false; this.root.add(this.snow);
    this.fliesU = { uT: this.sky.uT, uK: { value: 0 }, uP: { value: 1 } };
    this.flies = new THREE.Points(pts(30, () => [rr(-6, 6), rr(-0.1, 1.7), rr(-10, -3.2)]), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.fliesU,
      vertexShader: 'attribute float aS; uniform float uT, uK, uP; varying float vA; void main(){ vec3 p = position + vec3(sin(uT * .5 + aS * 60.), sin(uT * .8 + aS * 90.) * .5, cos(uT * .4 + aS * 30.)) * .5; vec4 m = modelViewMatrix * vec4(p, 1.); vA = uK * pow(max(0., sin(uT * 1.6 + aS * 50.)), 3.); gl_PointSize = uP * 46. * 31. / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.8, 1., .35) * (exp(-d * d * 9.) * 1.2 + exp(-d * 3.) * .25) * vA, 1.); }',
    })); this.flies.frustumCulled = false; this.root.add(this.flies);
  }

  /** 匾额题字（字体载入后、切换简繁时重画） */
  drawPlaque(text: string): void {
    const c = this.plaqueTex.image as HTMLCanvasElement, g = c.getContext('2d')!, W = c.width, H = c.height;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a0f0b'); bg.addColorStop(1, '#170705'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c9973f'; g.lineWidth = 6; g.strokeRect(16, 16, W - 32, H - 32); g.lineWidth = 2; g.strokeRect(28, 28, W - 56, H - 56);
    g.font = '700 196px "Yueyun Title","HarmonyOS Sans SC","Noto Serif CJK SC",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const gold = g.createLinearGradient(0, 40, 0, H - 40); gold.addColorStop(0, '#ffe9a8'); gold.addColorStop(0.5, '#f1c25a'); gold.addColorStop(1, '#c8912e');
    [...text].forEach((ch, i, a) => { const x = W / 2 + (i - (a.length - 1) / 2) * 226; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(ch, x + 5, H / 2 + 13); g.fillStyle = gold; g.fillText(ch, x, H / 2 + 6); });
    this.plaqueTex.needsUpdate = true;
  }

  /** 会随风摆动的植物材质 */
  private plant(map: THREE.Texture, color = 0xffffff, sway = 0.12): THREE.MeshLambertMaterial {
    const m = new THREE.MeshLambertMaterial({ map, color, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT2 = this.time; sh.uniforms.uW2 = this.wind;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aSway; uniform float uT2, uW2;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = position.x * 1.7 + position.z * 2.3; float g = (sin(uT2 * 1.3 + ph) + .5 * sin(uT2 * 2.9 + ph * 1.7)) * (.25 + uW2) * aSway * ${sway.toFixed(3)};
          transformed.x += g; transformed.y -= abs(g) * .3; transformed.z += g * .4;`);
    };
    return m;
  }

  private buildLotus(): void {
    const leaf = new THREE.CircleGeometry(0.5, 22, 0.16, 5.96); leaf.rotateX(-Math.PI / 2);
    const p = leaf.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, r * r * 0.34 + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 7) * 0.02 * r); }
    leaf.computeVertexNormals();
    const n = 86, im = new THREE.InstancedMesh(leaf, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), col = new THREE.Color();
    const spot = (): [number, number] => { const k = rnd(); return k < 0.44 ? [rr(-6.4, -1.5), rr(-8.6, -3.3)] : k < 0.84 ? [rr(1.8, 6.8), rr(-9, -3.4)] : [rnd() < 0.5 ? rr(-9, -3) : rr(3.5, 9), rr(-12, -8)]; };
    for (let i = 0; i < n; i++) {
      const [x, z] = spot(), up = rnd() < 0.42 ? rr(0.08, 0.4) : 0.012, k = rr(0.42, 0.95);
      m.compose(v.set(x, -0.45 + up, z), q.setFromEuler(new THREE.Euler(rr(-0.16, 0.16), rr(0, 6.28), rr(-0.16, 0.16))), s.set(k, k, k)); im.setMatrixAt(i, m);
      im.setColorAt(i, col.setHSL(rr(0.26, 0.36), rr(0.26, 0.38), rr(0.2, 0.34)));
    }
    this.root.add(im);
    // 荷花
    const petals: THREE.BufferGeometry[] = [];
    for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 7; k++) {
      const g = new THREE.SphereGeometry(0.075, 6, 5); g.scale(0.62, 1.35, 0.26); g.translate(0, 0.085, 0); g.rotateX(0.28 + ring * 0.36); g.rotateY((k / 7) * 6.283 + ring * 0.45); petals.push(g);
    }
    const f = mergeGeometries(petals)!, cnt = 11, fl = new THREE.InstancedMesh(f, new THREE.MeshLambertMaterial({ emissive: 0x3a1420 }), cnt);
    for (let i = 0; i < cnt; i++) { const [x, z] = spot(), k = rr(0.95, 1.5); m.compose(v.set(x, -0.2 + rr(0, 0.25), z), q.setFromEuler(new THREE.Euler(rr(-0.2, 0.2), rr(0, 6), 0)), s.set(k, k, k)); fl.setMatrixAt(i, m); fl.setColorAt(i, col.setHSL(rr(0.92, 0.97), 0.72, rr(0.68, 0.82))); }
    this.root.add(fl);
  }

  private buildBank(a: Assets): void {
    const grass = new THREE.MeshLambertMaterial({ color: 0x66744a });
    const kerbM = new THREE.MeshLambertMaterial({ color: 0x8f8d80 });
    const shore = (pts: [number, number][]) => {
      const mk = (grow: number) => { const sh = new THREE.Shape(); const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
        pts.forEach(([x, z], i) => { const X = cx + (x - cx) * grow, Z = cz + (z - cz) * grow; if (i) sh.lineTo(X, -Z); else sh.moveTo(X, -Z); }); return sh; };
      for (const [grow, top, m] of [[1, -0.12, kerbM], [0.985, -0.08, grass]] as const) { const g = new THREE.ExtrudeGeometry(mk(grow), { depth: 0.5, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, top - 0.5, 0); this.root.add(new THREE.Mesh(g, m)); }
    };
    shore([[-34, -12.6], [-6.4, -12.9], [-5.0, -13.7], [-4.6, -15.4], [-5.4, -18.5], [-7.6, -24], [-12, -31], [-20, -37], [-34, -39]]);
    shore([[34, -12.6], [8.4, -12.9], [7.0, -13.6], [6.5, -15.2], [7.2, -18.5], [9.6, -24], [14, -31], [22, -37], [34, -39]]);
    shore([[-75, -47], [-20, -46.5], [-6, -45], [8, -46], [24, -47], [75, -47], [75, -62], [-75, -62]]);

    // 镬耳屋：山墙朝向水面，层层「镬耳」是岭南民居的标志
    const brick = TEX.brick(); brick.repeat.set(0.5, 0.86);
    const wall = new THREE.MeshLambertMaterial({ map: brick }), white = new THREE.MeshLambertMaterial({ color: 0xe9e6dc }), dark = new THREE.MeshLambertMaterial({ color: 0x3b4145 });
    for (const t of [a.roofD, a.roofN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); } a.roofD.colorSpace = THREE.SRGBColorSpace;
    const roof = new THREE.MeshLambertMaterial({ map: a.roofD, color: 0xa9b0b2 });
    const ear = (D: number, H: number, e: number) => {
      const s = new THREE.Shape(), h = D / 2 + e, y = H + e * 0.6, w = D * 0.235 + e, t = 1.62 + e;
      s.moveTo(-h, 0); s.lineTo(-h, y); s.quadraticCurveTo(-h * 0.8, y + 0.2, -w - 0.2, y + 0.36); s.bezierCurveTo(-w + 0.06, y + 0.55, -w - 0.18, H + t, 0, H + t);
      s.bezierCurveTo(w + 0.18, H + t, w - 0.06, y + 0.55, w + 0.2, y + 0.36); s.quadraticCurveTo(h * 0.8, y + 0.2, h, y); s.lineTo(h, 0); return s;
    };
    const lit = canvasTex(64, 64, (g) => { g.fillStyle = '#ffcf7a'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#5b2c18'; g.lineWidth = 5; g.strokeRect(3, 3, 58, 58); g.lineWidth = 3; g.beginPath(); for (const k of [21, 42]) { g.moveTo(k, 0); g.lineTo(k, 64); g.moveTo(0, k); g.lineTo(64, k); } g.stroke(); });
    const house = (x: number, z: number, rot: number, D: number, H: number, L: number) => {
      const o = new THREE.Group(); o.position.set(x, -0.18, z); o.rotation.y = rot; this.root.add(o);
      for (const end of [0, -L]) {
        const layers: [number, THREE.Material, number][] = [[0.13, dark, 0.3], [0.03, white, 0.36], [-0.07, wall, 0.42]];
        for (const [e, m, t] of layers) { const g = new THREE.ExtrudeGeometry(ear(D, H, e), { depth: t, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 0, end - t / 2); o.add(new THREE.Mesh(g, m)); }
      }
      const bg = new THREE.BoxGeometry(D - 0.1, H, L), bu = bg.attributes.uv, bp = bg.attributes.position, bn = bg.attributes.normal;
      for (let i = 0; i < bu.count; i++) bu.setXY(i, Math.abs(bn.getX(i)) > 0.5 ? bp.getZ(i) : bp.getX(i), bp.getY(i));
      const body = new THREE.Mesh(bg, wall); body.position.set(0, H / 2, -L / 2); o.add(body);
      const slope = Math.hypot(D / 2, 1.1), ang = Math.atan2(1.1, D / 2);
      for (const k of [-1, 1]) { const r = new THREE.Mesh(new THREE.PlaneGeometry(L, slope + 0.2), roof); r.rotation.set(-Math.PI / 2, 0, 0); const h = new THREE.Group(); h.rotation.z = -k * ang; r.rotation.z = Math.PI / 2; h.add(r); h.position.set((k * D) / 4, H + 0.55, -L / 2); r.material = roof; o.add(h); }
      for (const wx of [-D * 0.24, D * 0.24]) {
        const wm = new THREE.MeshBasicMaterial({ map: lit, toneMapped: false }), w = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.78), wm); w.position.set(wx, H * 0.6, 0.23); o.add(w); this.glows.push({ m: wm, base: new THREE.Color(1, 1, 1), night: 1, day: 0.22 });
        const eave = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.07, 0.2), dark); eave.position.set(wx, H * 0.6 + 0.5, 0.28); o.add(eave);
      }
      const deco = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), white); deco.position.set(0, H + 0.95, 0.225); o.add(deco);
    };
    house(-8.6, -15.8, 0.42, 3.7, 2.5, 6); house(-12.9, -16.6, 0.5, 3.7, 2.7, 6); house(-8.9, -23.4, 0.36, 3.7, 2.6, 6); house(12.2, -20.4, -0.42, 3.8, 2.6, 6);
    this.pagoda(-2.6, -50, 8.4, white, dark);

    // 白墙月洞门
    const ws = new THREE.Shape(); ws.moveTo(-3.6, 0); ws.lineTo(3.6, 0); ws.lineTo(3.6, 2.3); ws.lineTo(-3.6, 2.3); ws.closePath();
    const hole = new THREE.Path(); hole.absarc(0, 1.02, 0.92, 0, Math.PI * 2, true); ws.holes.push(hole);
    const mw = new THREE.Group(); mw.position.set(10.9, -0.18, -14.4); mw.rotation.y = -0.42; this.root.add(mw);
    const wg = new THREE.ExtrudeGeometry(ws, { depth: 0.24, bevelEnabled: false, curveSegments: 30 }); mw.add(new THREE.Mesh(wg, white));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.16, 0.6), dark); cap.position.set(0, 2.38, 0.12); mw.add(cap);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 40), dark); rim.position.set(0, 1.02, 0.25); mw.add(rim);

    // 岸边奇石与蕨草（Poly Haven CC0 模型）
    const rocks = a.models.rock_moss_set_02;
    const put = (src: THREE.Object3D, x: number, y: number, z: number, s: number, ry: number) => { const o = src.clone(); o.scale.setScalar(s); o.position.set(x, y, z); o.rotation.y = ry; this.root.add(o); };
    put(rocks, -5.7, -0.5, -12.9, 0.5, 0.5); put(rocks, 7.6, -0.5, -13.0, 0.55, 2.6);
    for (const [x, z] of [[-6.9, -13.3], [-5.2, -14.3], [6.9, -14.4], [8.8, -13.4], [-9.8, -13.3], [-4.9, -16.2]]) put(a.models.fern_02, x, -0.05, z, rr(0.8, 1.15), rr(0, 6));
    for (const [x, z, s] of [[-3.55, -1.75, 0.62], [3.55, -1.75, 0.62]]) put(a.models.potted_plant_01, x, 0, z, s * 1.15, x);
  }

  private quad(w: number, h: number, sway: [number, number]): THREE.BufferGeometry {
    const g = new THREE.PlaneGeometry(w, h); const s = new Float32Array(g.attributes.position.count); const uv = g.attributes.uv; for (let i = 0; i < s.length; i++) s[i] = sway[0] + (sway[1] - sway[0]) * uv.getY(i); g.setAttribute('aSway', new THREE.BufferAttribute(s, 1)); Garden.shade(g, rr(0.62, 1.12)); return g;
  }

  private static shade(g: THREE.BufferGeometry, k: number): void {
    const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(k); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }

  private buildPlants(): void {
    // 竹丛
    const culm = new THREE.CylinderGeometry(0.028, 0.042, 1, 6), n = 64, cm = new THREE.InstancedMesh(culm, new THREE.MeshLambertMaterial(), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color(), leafs: THREE.BufferGeometry[] = [];
    const groves: [number, number, number][] = [[-10.9, -14.2, 0.9], [-6.2, -19.6, 0.7], [9.3, -17.6, 1.1], [14.6, -16.4, 1.4]];
    for (let i = 0; i < n; i++) {
      const [gx, gz, gr] = groves[i % groves.length], x = gx + rr(-gr, gr), z = gz + rr(-0.8, 0.8), h = rr(3.2, 5.0), lx = rr(-0.09, 0.09), lz = rr(-0.05, 0.05);
      q.setFromEuler(new THREE.Euler(lz, 0, lx)); m.compose(v.set(x, h / 2 - 0.2, z), q, s.set(1, h, 1)); cm.setMatrixAt(i, m); cm.setColorAt(i, col.setHSL(rr(0.21, 0.27), 0.42, rr(0.34, 0.46)));
      for (let k = 0; k < 7; k++) { const g = this.quad(1.5, 1.5, [1, 0.5]); g.rotateY(rr(0, 3.14)); g.rotateZ(rr(-0.5, 0.5)); const t = rr(0.42, 1.02); g.translate(x - lx * h * (t - 0.5) * 2, h * t - 0.2, z + rr(-0.3, 0.3)); leafs.push(g); }
    }
    this.root.add(cm, new THREE.Mesh(mergeGeometries(leafs)!, this.plant(TEX.bamboo(), 0xffffff, 0.16)));
    // 芭蕉：雨打芭蕉
    const ban: THREE.BufferGeometry[] = [];
    const banana = (x: number, z: number, h: number) => {
      for (let i = 0; i < 9; i++) {
        const L = rr(1.5, 2.2), W = rr(0.5, 0.66), g = new THREE.PlaneGeometry(W, L, 2, 9), p = g.attributes.position, sw = new Float32Array(p.count), lift = rr(0.5, 1.25), droop = rr(0.9, 1.6);
        for (let j = 0; j < p.count; j++) { const t = 0.5 - p.getY(j) / L, u = 1 - t, a = lift - droop * u * u, y = u * L * Math.sin(Math.max(a, -0.9)), z2 = u * L * Math.cos(a) * 0.9; p.setXYZ(j, p.getX(j), y - Math.abs(p.getX(j)) * -0.35, z2); sw[j] = u * u; }
        const uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j));
        g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1)); g.rotateY((i / 9) * 6.283 + rr(-0.3, 0.3)); g.translate(x, h + rr(-0.15, 0.1), z); g.computeVertexNormals(); Garden.shade(g, rr(0.7, 1.05)); ban.push(g);
      }
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, h + 0.2, 8), new THREE.MeshLambertMaterial({ color: 0x8a9a58 })); trunk.position.set(x, h / 2 - 0.1, z); this.root.add(trunk);
    };
    banana(-6.5, -14.2, 1.3); banana(-7.3, -13.6, 0.8); banana(8.3, -14.6, 1.25); banana(7.5, -15.2, 0.8); banana(-5.55, -4.2, 0.25); banana(5.75, -4.0, 0.2);
    this.root.add(new THREE.Mesh(mergeGeometries(ban)!, this.plant(TEX.banana(), 0xffffff, 0.14)));
    // 大树与木棉
    const tree = (x: number, z: number, h: number, r: number, tex: THREE.Texture, color: number, clumps: number, cards: number, size: number) => {
      const out: THREE.BufferGeometry[] = [];
      for (let c = 0; c < clumps; c++) {
        const cx = x + rr(-r, r), cy = h + rr(-r * 0.55, r * 0.6), cz = z + rr(-r * 0.6, r * 0.6);
        for (let k = 0; k < cards; k++) {
          const g = this.quad(size, size, [0.4, 0.7]), d = new THREE.Vector3(rr(-1, 1), rr(-0.7, 1), rr(-1, 1)).normalize(); g.rotateY(rr(0, 6)); g.rotateX(rr(-0.7, 0.7)); g.translate(cx + d.x * r * 0.42, cy + d.y * r * 0.36, cz + d.z * r * 0.42);
          const nn = g.attributes.normal; for (let j = 0; j < nn.count; j++) nn.setXYZ(j, d.x * 0.7, 0.5 + d.y * 0.7, d.z * 0.7 + 0.3); out.push(g);
        }
      }
      this.root.add(new THREE.Mesh(mergeGeometries(out)!, this.plant(tex, color, 0.05)));
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, h, 8), new THREE.MeshLambertMaterial({ color: 0x5d4b3c })); t.position.set(x, h / 2 - 0.2, z); this.root.add(t);
    };
    const leaf = TEX.leaves();
    tree(-15.4, -21, 4.4, 2.2, leaf, 0xffffff, 9, 13, 1.6); tree(16.6, -22, 4.8, 2.4, leaf, 0xf0ffe0, 9, 13, 1.7); tree(-10.8, -27.5, 4.2, 2.0, leaf, 0xe4f2d0, 8, 12, 1.6); tree(11.6, -26.5, 4.0, 1.9, leaf, 0xdcecc8, 8, 12, 1.5);
    tree(9.0, -21.4, 4.1, 1.35, TEX.kapok(), 0xffffff, 10, 6, 0.8);
    // 岸边灌木
    for (const [x, z] of [[-7.9, -14.4], [-10.4, -13.4], [-13.4, -13.4], [-16, -14], [12.8, -13.3], [15.6, -13.4], [-6.0, -17.6], [8.0, -17.4], [-7.6, -21.6], [10.2, -23.6]]) tree(x, z, 0.2, 0.55, leaf, 0xe8f6d4, 4, 6, 0.85);
    // 对岸的树影
    const far: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 150; i++) { const w = rr(2.4, 4.4), g = this.quad(w, w * rr(0.7, 0.95), [0, 0]); g.translate(-58 + i * 0.78 + rr(-0.6, 0.6), rr(0.5, 1.5) + Math.abs(-58 + i * 0.78) * 0.02, rr(-51, -47)); far.push(g); }
    this.root.add(new THREE.Mesh(mergeGeometries(far)!, this.plant(leaf, 0xc4d4b8, 0)));
  }

  /** 对岸的古塔剪影 */
  private pagoda(x: number, z: number, H: number, wall: THREE.Material, roof: THREE.Material): void {
    const o = new THREE.Group(); o.position.set(x, -0.1, z); this.root.add(o);
    let y = 0; const n = 7;
    for (let i = 0; i < n; i++) {
      const r = H * (0.115 - i * 0.0098), h = H * (0.128 - i * 0.006);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, h, 8), wall); b.position.y = y + h / 2;
      const e = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 1.5, h * 0.24, 8), roof); e.position.y = y + h; o.add(b, e); y += h * 1.06;
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(H * 0.055, H * 0.15, 8), roof); tip.position.y = y + H * 0.08; o.add(tip);
  }

  private buildHills(): void {
    for (const [z, h, k, sd] of [[-150, 17, 0.30, 3], [-115, 11, 0.44, 11], [-82, 5.6, 0.6, 23]] as const) {
      const s = new THREE.Shape(); s.moveTo(-170, -2);
      for (let x = -170; x <= 170; x += 3) s.lineTo(x, h * (0.45 + 0.3 * Math.sin(x * 0.035 + sd) + 0.17 * Math.sin(x * 0.083 + sd * 2) + 0.06 * Math.sin(x * 0.27 + sd)));
      s.lineTo(170, -2); const m = new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }), o = new THREE.Mesh(new THREE.ShapeGeometry(s), m); o.position.z = z; this.root.add(o); this.hills.push({ m, k });
    }
  }

  private buildFurniture(a: Assets): void {
    // 椅子、牌友和牌桌都在别的场景里绘制，这里只放看不见的替身，负责在地上留下影子
    const none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), ghost = (o: THREE.Object3D): void => o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.material = none; m.castShadow = true; m.receiveShadow = false; } });
    const chair = a.models.chinese_armchair.clone(), b = new THREE.Box3().setFromObject(chair); ghost(chair); chair.scale.setScalar(CHAIR.high / b.max.y); const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.24, 4, 10)), head = new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 8)), board = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.08, 0.91)); body.position.y = 0.72; head.position.y = 1.2; chair.position.z = CHAIR.z; board.position.y = 0.72; ghost(body); ghost(head); ghost(board); this.root.add(board);
    for (const s of Object.values(SEAT)) { const c = new THREE.Group(); c.add(chair.clone(), body.clone(), head.clone()); c.position.set(s.x, 0, s.z); c.rotation.y = s.yaw + s.turn; this.root.add(c); }
    const t = a.models.chinese_tea_table.clone(); t.position.set(2.5, 0, -1.25); this.root.add(t);
    const vb = new THREE.Box3().setFromObject(a.models.antique_ceramic_vase_01), v = a.models.antique_ceramic_vase_01.clone(), vk = 0.34 / vb.max.y; v.scale.setScalar(vk); v.position.set(2.5, 0.5, -1.25); this.root.add(v);
    const sc = a.models.chinese_screen_panels.clone(); sc.position.set(-3.6, 0, -0.6); sc.rotation.y = 0.95; sc.scale.setScalar(1.1); this.root.add(sc);
    // 桌椅下的柔和暗影
    const sh = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.72)'); r.addColorStop(0.55, 'rgba(0,0,0,.42)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    const bs = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false })); bs.rotation.x = -Math.PI / 2; bs.position.y = 0.008; this.root.add(bs);
  }

  apply(m: Mood): void {
    applySky(this.sky, m);
    const low = m.low.clone().convertSRGBToLinear(), fog = this.scene.fog as THREE.FogExp2;
    const haze = 0.0095 + 0.03 * m.fog + 0.004 * m.rain + 0.005 * m.snow; fog.color.copy(low); fog.density = haze / M; // 远山要比近树更淡，层次才对
    const dir = m.lightDir; this.sun.position.copy(dir).multiplyScalar(9 * M); this.sun.target.position.set(0, FLOOR_Y, 0); this.sun.color.copy(m.direct); this.directK = m.directK; this.shadowDirty = true;
    this.hemi.color.copy(m.ambient); this.hemi.groundColor.set(0x5a6048).lerp(m.ambient, 0.25); this.ambientK = m.ambientK * 1.55;
    for (const l of this.lamps) l.intensity = m.lamp * 3200;
    for (const mt of this.lampMats) mt.emissiveIntensity = m.lamp * 2.6;
    for (const g of this.glows) g.m.color.copy(g.base).multiplyScalar(g.day + (g.night - g.day) * m.lamp);
    const bank = m.mid.clone().lerp(new THREE.Color(0.17, 0.26, 0.17), 0.82).multiplyScalar(0.3 + 0.7 * Math.min(1, m.ambientK));
    for (const h of this.hills) { const base = new THREE.Color(0.16, 0.29, 0.27).multiplyScalar(0.18 + 0.85 * Math.min(1, m.ambientK * 0.85)); h.m.color.copy(m.low).lerp(base, h.k * (1 - m.fog * 0.95) * (1 - m.rain * 0.35)).convertSRGBToLinear(); }
    const w = this.water.uniforms; w.uRain.value = m.rain; w.uBank.value.copy(bank); w.uLampK.value = m.lamp; w.uFogC.value.copy(m.low); w.uFogD.value = haze;
    this.rainU.uK.value = m.rain; this.rainU.uC.value.copy(m.low).lerp(new THREE.Color(1, 1, 1), 0.62); this.rain.visible = m.rain > 0.01;
    this.snowU.uK.value = m.snow; this.snow.visible = m.snow > 0.01; this.fliesU.uK.value = m.rain > 0.05 ? 0 : m.lamp * m.stars; this.flies.visible = this.fliesU.uK.value > 0.05;
    this.wind.value = m.wind; this.floorMat.roughness = 0.62 - 0.3 * m.wet;
    const g = 0.16 + 0.84 * Math.min(1, m.ambientK * 0.9); this.glassMat.color.setRGB(g, g, g).lerp(new THREE.Color(0.95, 0.72, 0.46), m.lamp * 0.35);
  }

  /** k = 0 主菜单，1 对局：匾额向上收起，让出天空 */
  setShot(k: number): void { this.board.position.y = 2.36 + 0.9 * k * k; }

  tick(t: number, pixel: number): void {
    this.sky.uT.value = t; this.time.value = t; this.sky.uFlash.value = this.flash;
    this.sun.intensity = this.directK; this.hemi.intensity = this.ambientK + this.flash * 3;
    this.snowU.uP.value = pixel; this.fliesU.uP.value = pixel;
    const f = 1 + 0.05 * Math.sin(t * 7.3) * Math.sin(t * 3.1); for (const l of this.lamps) l.intensity = this.lampMats[0].emissiveIntensity * 1250 * f;
  }
}
