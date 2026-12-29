import * as THREE from 'three';
import type { Mood } from './mood.js';

/** 天空公式：天穹与池水倒影共用同一段 GLSL，保证倒影和天色一致 */
export const SKY_GLSL = /* glsl */`
  uniform vec3 uTop, uMid, uLow, uGlow, uLit, uShade, uSun, uMoon;
  uniform float uCloud, uStars, uMoonLit, uDisc, uPhase, uT, uFlash, uWind;
  uniform sampler2D uNoise;
  float h21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  vec3 skyBase(vec3 d){
    float h = clamp(d.y, 0., 1.);
    vec3 c = mix(uLow, uMid, smoothstep(-.01, .15, h)); c = mix(c, uTop, smoothstep(.09, .62, h));
    float s = max(dot(d, uSun), 0.);
    c += uGlow * (.55 * pow(s, 7.) + .5 * pow(s, 60.)) * (1. - .45 * h);
    return c;
  }
  float clouds(vec2 p, float t){
    float a = texture2D(uNoise, p * .055 + vec2(t * .0016, t * .0004)).r, b = texture2D(uNoise, p * .15 + vec2(-t * .0011, t * .0013) + a * .12).g;
    return a * .66 + b * .34;
  }
  vec3 skyFull(vec3 d){
    vec3 c = skyBase(d);
    float up = max(d.y, .0);
    if (uStars > .01 && d.y > 0.) {
      vec2 g = vec2(atan(d.x, -d.z) * 60., asin(d.y) * 62.), id = floor(g), f = fract(g) - .5;
      float r = h21(id); vec2 o = vec2(h21(id + 7.1), h21(id + 3.7)) - .5;
      float tw = .65 + .35 * sin(uT * (1.2 + r * 2.) + r * 40.);
      c += vec3(.85, .9, 1.) * step(.80, r) * smoothstep(.13, .0, length(f - o * .7)) * tw * (r - .72) * 4.2 * uStars * smoothstep(.0, .25, d.y);
    }
    // 太阳与月亮
    float s = dot(d, uSun); c = mix(c, vec3(1., .97, .88), smoothstep(.99935, .99965, s) * uDisc);
    if (uMoonLit > .01) {
      vec3 R = normalize(cross(uMoon, vec3(0., 1., 0.))), U = cross(R, uMoon); vec2 q = vec2(dot(d, R), dot(d, U)) / .034;
      float m = length(q); float disc = smoothstep(1., .94, m) * step(0., dot(d, uMoon));
      float ph = cos(uPhase * 6.28318); float term = q.x * (uPhase < .5 ? 1. : -1.) - ph * sqrt(max(0., 1. - q.y * q.y));
      float lit = mix(.05, 1., smoothstep(-.06, .06, term)); float mare = texture2D(uNoise, q * .22 + .3).r;
      c = mix(c, vec3(1., .97, .87) * (.80 + .28 * mare) * lit, disc * clamp(uMoonLit * 1.2, 0., 1.));
      c += vec3(.42, .5, .72) * (.36 * exp(-m * .55) + .10 * exp(-m * .12)) * uMoonLit * step(0., dot(d, uMoon));
    }
    // 云：两层平面云，靠近天际变密
    if (d.y > .005) {
      vec2 p = d.xz / (d.y + .10) * 1.35; float cv = uCloud;
      float n = clouds(p, uT * (1. + uWind * 3.)), th = mix(.74, .18, cv), a = smoothstep(th, th + .22, n) * smoothstep(.0, .06, d.y);
      float n2 = clouds(p + uSun.xz * .35, uT * (1. + uWind * 3.)); float shade = clamp(.52 + (n - n2) * 2.6, 0., 1.);
      vec3 cc = mix(uShade, uLit, shade) + uGlow * .30 * pow(max(s, 0.), 6.);
      c = mix(c, cc, a * mix(.86, .97, cv));
    }
    return c + uFlash * vec3(.55, .6, .8) * (.4 + .6 * up);
  }`;

export type SkyUniforms = Record<string, THREE.IUniform>;

export function makeSkyUniforms(noise: THREE.Texture): SkyUniforms {
  const col = () => ({ value: new THREE.Color() }), vec = () => ({ value: new THREE.Vector3(0, 1, 0) }), num = (v = 0) => ({ value: v });
  return {
    uTop: col(), uMid: col(), uLow: col(), uGlow: col(), uLit: col(), uShade: col(), uSun: vec(), uMoon: vec(),
    uCloud: num(), uStars: num(), uMoonLit: num(), uDisc: num(), uPhase: num(), uT: num(), uFlash: num(), uWind: num(), uNoise: { value: noise },
  };
}

export function applySky(u: SkyUniforms, m: Mood): void {
  u.uTop.value.copy(m.top); u.uMid.value.copy(m.mid); u.uLow.value.copy(m.low); u.uGlow.value.copy(m.sunGlow); u.uLit.value.copy(m.cloudLit); u.uShade.value.copy(m.cloudShade);
  u.uSun.value.copy(m.sun); u.uMoon.value.copy(m.moon);
  u.uCloud.value = m.cloud; u.uStars.value = m.stars; u.uMoonLit.value = m.moonLit; u.uDisc.value = m.sunDisc; u.uPhase.value = m.moonPhase; u.uWind.value = m.wind;
}

export function makeSkyDome(u: SkyUniforms, radius: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `${SKY_GLSL} varying vec3 vD; void main(){ gl_FragColor = vec4(skyFull(normalize(vD)), 1.); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
  dome.frustumCulled = false; dome.renderOrder = -10;
  return dome;
}
