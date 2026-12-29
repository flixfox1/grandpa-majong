import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tileType } from '../engine/tiles.js';
import { TD, TH, TW, type Pose } from './layout.js';

export const TILE_COUNT = 144;
const COLS = 8, ROWS = 6;

export interface TileLook {
  /** 0..1 金色提示（刚打出的牌、可吃碰的牌） */
  glow: number;
  /** 0..1 同类牌提示（点起手牌时，桌面上相同的牌微微发亮） */
  match: number;
  /** 0..1 压暗（此刻不能打的牌） */
  dim: number;
}

/** 144 张麻将牌：一次绘制全部，牌面取自贴图，刻痕由法线图表现 */
export class TileSet {
  readonly mesh: THREE.InstancedMesh;
  /** 贴桌的接触阴影，让牌「坐」在桌上 */
  readonly contact: THREE.InstancedMesh;
  readonly poses: Pose[] = [];
  readonly looks: TileLook[] = [];
  readonly backColor = { value: new THREE.Color('#1f8a5b') };
  readonly time = { value: 0 };
  dirty = true;
  /** 有牌移动过，需要重画阴影 */
  moved = true;
  private readonly aTile: THREE.InstancedBufferAttribute;
  private readonly aContact: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly e = new THREE.Euler();

  constructor(atlas: THREE.Texture, normals: THREE.Texture) {
    atlas.colorSpace = THREE.SRGBColorSpace;
    for (const t of [atlas, normals]) { t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.flipY = true; }
    const geo = new RoundedBoxGeometry(TW, TH, TD, 3, 0.105);
    this.aTile = new THREE.InstancedBufferAttribute(new Float32Array(TILE_COUNT * 4), 4);
    this.aTile.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aTile', this.aTile);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0, envMapIntensity: 1 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uAtlas: { value: atlas }, uNormals: { value: normals }, uBack: this.backColor, uTime: this.time });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aTile; varying vec4 vTile; varying vec3 vLP; varying vec3 vLN; varying vec3 vTx; varying vec3 vTy;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vTile = aTile; vLP = position; vLN = normal;
          mat3 iM = mat3(instanceMatrix);
          vTx = normalize(normalMatrix * (iM * vec3(1.,0.,0.))); vTy = normalize(normalMatrix * (iM * vec3(0.,1.,0.)));`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uAtlas; uniform sampler2D uNormals; uniform vec3 uBack; uniform float uTime;
          varying vec4 vTile; varying vec3 vLP; varying vec3 vLN; varying vec3 vTx; varying vec3 vTy;
          vec3 gFace; float gInk; float gOnFace; float back;`)
        .replace('#include <map_fragment>', `
          const vec3 IVORY = vec3(0.982, 0.948, 0.855);
          back = smoothstep(-0.112, -0.124, vLP.z);
          vec3 body = mix(IVORY, uBack, back);
          body *= 1. - 0.35 * exp(-pow((vLP.z + 0.118) / 0.012, 2.));      // 两色之间的胶合缝
          gOnFace = step(0.97, vLN.z) * step(0., vTile.x); gInk = 0.;
          vec2 fuv = vLP.xy / vec2(${TW.toFixed(3)}, ${TH.toFixed(3)}) + .5;
          vec2 cell = vec2(mod(vTile.x + .5, ${COLS}.) - .5, floor((vTile.x + .5) / ${COLS}.));
          vec2 auv = vec2((cell.x + fuv.x) / ${COLS}., 1. - (cell.y + 1. - fuv.y) / ${ROWS}.);
          vec3 art = texture2D(uAtlas, auv).rgb; gFace = texture2D(uNormals, auv).rgb;
          gInk = gFace.b * gOnFace;
          body = mix(body, art, gOnFace);
          body = mix(body, body * vec3(.46, .47, .5), vTile.w * .9);
          diffuseColor.rgb = body;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(mix(roughnessFactor, .5, gInk), .46, back);`)
        .replace('#include <normal_fragment_maps>', `
          vec2 dent = (gFace.xy * 255. - 128.) / 127. * gOnFace;
          normal = normalize(normal + (vTx * dent.x + vTy * dent.y) * .85);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float edge = smoothstep(.30, .5, max(abs(vLP.x) / ${TW.toFixed(3)}, abs(vLP.y) / ${TH.toFixed(3)}));
          float pulse = .72 + .28 * sin(uTime * 4.2);
          totalEmissiveRadiance += vec3(1., .62, .10) * vTile.y * pulse * (.10 + .75 * edge);
          totalEmissiveRadiance += vec3(.10, .62, 1.) * vTile.z * (.05 + .55 * edge);`);
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, TILE_COUNT);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const cg = new THREE.PlaneGeometry(1, 1);
    cg.rotateX(-Math.PI / 2);
    this.aContact = new THREE.InstancedBufferAttribute(new Float32Array(TILE_COUNT * 2), 2);
    cg.setAttribute('aA', this.aContact);
    this.contact = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uTime: this.time },
      vertexShader: `attribute vec2 aA; varying vec2 vA; varying vec2 vP; varying vec2 vS;
        void main(){ vA = aA; mat3 m = mat3(instanceMatrix); vS = vec2(length(m[0]), length(m[2])); vP = position.xz * vS;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec2 vA; varying vec2 vP; varying vec2 vS; uniform float uTime;
        void main(){ vec2 h = vS * .5 - .62; vec2 d = abs(vP) - h; float r = length(max(d, 0.)) + min(max(d.x, d.y), 0.);
          float a = smoothstep(.38, -.05, r); a = a * a * .62 * vA.x;
          // 刚打出的牌：桌面上一圈金色光晕
          float g = smoothstep(.62, .06, r) * vA.y * (.78 + .22 * sin(uTime * 4.2));
          gl_FragColor = vec4(mix(vec3(.01, .015, .012), vec3(1., .74, .22), clamp(g * 1.6, 0., 1.)), max(a, g * .92)); }`,
    }), TILE_COUNT);
    this.contact.frustumCulled = false;
    this.contact.renderOrder = 1;

    for (let i = 0; i < TILE_COUNT; i++) {
      this.poses.push({ p: new THREE.Vector3(0, -50, 0), q: new THREE.Quaternion(), s: 1, face: false });
      this.looks.push({ glow: 0, match: 0, dim: 0 });
      this.aTile.setX(i, tileType(i));
    }
  }

  /** 把 poses / looks 写进显存 */
  sync(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const flat = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let i = 0; i < TILE_COUNT; i++) {
      const o = this.poses[i], l = this.looks[i];
      this.m.compose(o.p, o.q, sc.setScalar(o.s));
      this.mesh.setMatrixAt(i, this.m);
      this.aTile.setXYZW(i, tileType(i), l.glow, l.match, l.dim);
      // 接触阴影：取牌在桌面上的投影矩形；离桌越高越淡
      const ax = Math.abs(this.v.set(1, 0, 0).applyQuaternion(o.q).y), ay = Math.abs(this.v.set(0, 1, 0).applyQuaternion(o.q).y);
      const flatness = 1 - Math.max(ax, ay);          // 1 平放，0 直立
      const h = o.p.y - (flatness > 0.5 ? TD : TH) * 0.5 * o.s;
      this.e.setFromQuaternion(o.q, 'YXZ');
      flat.setFromAxisAngle(this.v.set(0, 1, 0), this.e.y);
      const deep = flatness > 0.5 ? TH : TD;
      this.m.compose(this.v.set(o.p.x, 0.012, o.p.z), flat, sc.set(TW * o.s + 1.02, 1, deep * o.s + 1.02));
      this.contact.setMatrixAt(i, this.m);
      this.aContact.setXY(i, o.p.y < -5 ? 0 : THREE.MathUtils.clamp(1 - h / 1.6, 0, 1), o.p.y < -5 ? 0 : l.glow);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.contact.instanceMatrix.needsUpdate = true;
    this.aTile.needsUpdate = true;
    this.aContact.needsUpdate = true;
  }

  setPose(uid: number, p: Pose): void {
    const o = this.poses[uid];
    o.p.copy(p.p); o.q.copy(p.q); o.s = p.s; o.face = p.face;
    this.dirty = this.moved = true;
  }
}
