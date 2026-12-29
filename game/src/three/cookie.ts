import * as THREE from 'three';
import type { Mood } from './mood.js';

/**
 * 投影片：聚光灯照射时穿过的「遮罩」。
 * 白天是窗格 + 摇曳的树叶光斑；下雨是檐水流动的光纹；夜里是宫灯的柔光圈。
 */
export class Cookie {
  readonly target = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly u: Record<string, THREE.IUniform>;

  constructor(noise: THREE.Texture) {
    this.u = { uNoise: { value: noise }, uT: { value: 0 }, uDapple: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0 }, uLamp: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: this.u,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
        varying vec2 vU; uniform sampler2D uNoise; uniform float uT, uDapple, uRain, uWind, uLamp;
        float leaf(vec2 p, float t, float k){ vec2 w = vec2(sin(t * .9 + p.y * 5.), cos(t * .7 + p.x * 4.)) * .008 * k;
          float a = texture2D(uNoise, (p + w) * 1.55).r * .60 + texture2D(uNoise, (p + w * 1.8) * 3.7 + .37).g * .40; return smoothstep(.43, .56, a); }
        void main(){
          vec2 p = vU - .5; float r = length(p) * 2.;
          // 树影只落在画面上方与两侧，中间保持明亮，不影响看牌
          float mask = .30 + .70 * smoothstep(.12, .40, length(p * vec2(1.05, 1.2)));
          float L = leaf(vU, uT, .6 + uWind * 1.8);
          float light = mix(1., mix(.34, 1.14, L), uDapple * mask);
          // 雨水顺着檐口流下的光纹
          float s = texture2D(uNoise, vec2(vU.x * 1.7, vU.y * .5 - uT * .075)).r, s2 = texture2D(uNoise, vec2(vU.x * 3.1 + .4, vU.y * .8 - uT * .13)).g;
          light *= mix(1., .80 + .44 * smoothstep(.38, .72, s * .6 + s2 * .4), uRain * .8);
          light *= mix(1., mix(1.10, .46, smoothstep(.15, 1.05, r)), uLamp);
          light *= smoothstep(1.02, .90, r);
          gl_FragColor = vec4(vec3(light) * mix(vec3(1.), vec3(1., .965, .90), uLamp), 1.);
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  }

  apply(m: Mood): void { this.u.uDapple.value = m.dapple; this.u.uRain.value = m.rain; this.u.uWind.value = m.wind; this.u.uLamp.value = m.lamp; }

  render(r: THREE.WebGLRenderer, t: number): void {
    this.u.uT.value = t;
    const old = r.getRenderTarget(); r.setRenderTarget(this.target); r.render(this.scene, this.cam); r.setRenderTarget(old);
  }
}
