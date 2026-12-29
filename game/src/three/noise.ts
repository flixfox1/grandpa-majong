import * as THREE from 'three';

/** 可无缝平铺的分形噪声贴图：RG = 两组独立噪声，B = 细节，A = 1。云、水、树影共用 */
export function makeNoiseTexture(size = 256): THREE.DataTexture {
  const lattice = (n: number, seed: number) => {
    const a = new Float32Array(n * n);
    let s = seed >>> 0;
    for (let i = 0; i < a.length; i++) { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; s ^= s >>> 12; a[i] = (s >>> 0) / 4294967295; }
    return a;
  };
  const field = (seed: number, base: number, oct: number) => {
    const out = new Float32Array(size * size);
    let amp = 0.5, tot = 0;
    for (let o = 0; o < oct; o++, amp *= 0.5) {
      const n = base << o, L = lattice(n, seed + o * 7919); tot += amp;
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % n) * n, b = ((y0 + 1) % n) * n;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), i = x0 % n, j = (x0 + 1) % n;
          const p = L[a + i] + (L[a + j] - L[a + i]) * sx, q = L[b + i] + (L[b + j] - L[b + i]) * sx;
          out[y * size + x] += amp * (p + (q - p) * sy);
        }
      }
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  };
  const r = field(11, 4, 6), g = field(97, 4, 6), b = field(313, 16, 4);
  const d = new Uint8Array(size * size * 4);
  const st = (v: number) => Math.max(0, Math.min(255, Math.round((v - 0.5) * 1.7 * 255 + 127)));
  for (let i = 0; i < r.length; i++) { d[i * 4] = st(r[i]); d[i * 4 + 1] = st(g[i]); d[i * 4 + 2] = st(b[i]); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
