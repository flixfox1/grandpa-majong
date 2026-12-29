import * as THREE from 'three';

interface Bit { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; s: number; life: number; max: number; delay: number }
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

/** 铜钱、纸屑、火花、光圈：全部是预先分配好的实例，不在牌局中途创建对象 */
export class Effects {
  readonly group = new THREE.Group();
  private readonly coins: THREE.InstancedMesh; private readonly coinBits: Bit[] = [];
  private readonly paper: THREE.InstancedMesh; private readonly paperBits: Bit[] = [];
  private readonly sparks: THREE.Points; private readonly sparkBits: Bit[] = [];
  private readonly rings: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; dur: number; size: number }[] = [];
  private readonly pool: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial }; private poolK = 0; private poolTarget = 0;
  /** 铜钱落桌时回调（播放叮当声） */
  onCoin: (() => void) | null = null;

  constructor() {
    // 方孔铜钱
    const sh = new THREE.Shape(); sh.absarc(0, 0, 0.46, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.moveTo(-0.13, -0.13); hole.lineTo(-0.13, 0.13); hole.lineTo(0.13, 0.13); hole.lineTo(0.13, -0.13); hole.closePath(); sh.holes.push(hole);
    const cg = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 20 }); cg.translate(0, 0, -0.035);
    this.coins = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: 0xffc64a, metalness: 1, roughness: 0.24, emissive: 0x5a3600, envMapIntensity: 1.6 }), 70);
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.2), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x301000 }), 180);
    const col = new THREE.Color();
    for (let i = 0; i < 180; i++) this.paper.setColorAt(i, col.set(['#e3262a', '#f5b921', '#ff5a3c', '#ffd86b', '#c9151d'][i % 5]));
    for (const m of [this.coins, this.paper]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < m.count; i++) m.setMatrixAt(i, HIDE); m.visible = false; }
    this.coins.castShadow = true;
    const N = 160, sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-999), 3)); sg.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(N), 1));
    this.sparks = new THREE.Points(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: 1 } },
      vertexShader: 'attribute float aL; uniform float uS; varying float vL; void main(){ vL = aL; vec4 m = modelViewMatrix * vec4(position, 1.); gl_PointSize = uS * 430. * (.35 + aL) / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vL; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .72, .28) * (exp(-d * d * 7.) * 1.5 + exp(-d * 3.5) * .3) * smoothstep(0., .5, vL), 1.); }',
    })); this.sparks.frustumCulled = false; this.sparks.visible = false;
    for (let i = 0; i < N; i++) this.sparkBits.push(this.bit());
    for (let i = 0; i < 70; i++) this.coinBits.push(this.bit());
    for (let i = 0; i < 180; i++) this.paperBits.push(this.bit());
    const rg = new THREE.RingGeometry(0.72, 1, 48); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const m = new THREE.Mesh(rg, mat); m.visible = false; m.renderOrder = 3; this.group.add(m); this.rings.push({ m, mat, t: 1, dur: 1, size: 1 });
    }
    // 赢家面前的一片金光
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(128, 32, 4, 128, 32, 128); gr.addColorStop(0, 'rgba(255,206,110,.9)'); gr.addColorStop(0.45, 'rgba(255,186,70,.42)'); gr.addColorStop(1, 'rgba(255,170,40,0)'); g.setTransform(1, 0, 0, 0.25, 0, 24); g.fillStyle = gr; g.fillRect(0, -96, 256, 256);
    const pm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const pg = new THREE.PlaneGeometry(26, 9); pg.rotateX(-Math.PI / 2); this.pool = { m: new THREE.Mesh(pg, pm), mat: pm }; this.pool.m.visible = false; this.pool.m.renderOrder = 2;
    this.group.add(this.coins, this.paper, this.sparks, this.pool.m);
  }

  private bit(): Bit { return { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1, life: 0, max: 1, delay: 0 }; }

  /** 桌面上荡开的一圈光（碰、杠落桌时） */
  ring(p: THREE.Vector3, size = 4, dur = 0.55, color = 0xffd27a): void {
    const r = this.rings.find((x) => x.t >= 1) ?? this.rings[0]; r.t = 0; r.dur = dur; r.size = size; r.m.position.set(p.x, 0.06, p.z); r.mat.color.set(color); r.m.visible = true;
  }

  burst(p: THREE.Vector3, n: number, power = 6): void {
    this.sparks.visible = true; let k = 0;
    for (const b of this.sparkBits) {
      if (b.life > 0) continue; if (k++ >= n) break;
      const a = Math.random() * 6.283, u = 0.25 + Math.random() * 0.75, s = power * (0.4 + Math.random() * 0.8);
      b.p.copy(p); b.v.set(Math.cos(a) * s * (1 - u * 0.4), s * u, Math.sin(a) * s * (1 - u * 0.4)); b.max = b.life = 0.6 + Math.random() * 0.7; b.delay = 0;
    }
  }

  /** 铜钱从赢钱的来处飞向玩家，落桌弹跳 */
  coinShower(from: THREE.Vector3[], to: THREE.Vector3, n: number): void {
    this.coins.visible = true;
    this.coinBits.forEach((b, i) => {
      if (i >= n) { b.life = 0; return; }
      const f = from.length ? from[i % from.length] : null, t = 0.75 + Math.random() * 0.25, tx = to.x + (Math.random() - 0.5) * 15, tz = to.z + (Math.random() - 0.5) * 3.4; b.delay = i * 0.028;
      if (f) { b.p.set(f.x + (Math.random() - 0.5) * 2, 1 + Math.random(), f.z + (Math.random() - 0.5) * 2); b.v.set((tx - b.p.x) / t, 15 * t, (tz - b.p.z) / t); }
      else { b.p.set(tx, 13 + Math.random() * 6, tz); b.v.set((Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2); } // 没有来源座位：财神派钱，从天上落下来
      b.w.set(6 + Math.random() * 8, Math.random() * 6, 4 + Math.random() * 8); b.r.set(0, Math.random() * 6, 0); b.s = 0.95 + Math.random() * 0.3; b.max = b.life = 5;
    });
  }

  /** 爆竹红纸与金箔漫天飘落 */
  confetti(n = 180): void {
    this.paper.visible = true;
    this.paperBits.forEach((b, i) => {
      if (i >= n) return;
      b.p.set((Math.random() - 0.5) * 30, 10 + Math.random() * 12, -8 + Math.random() * 20); b.v.set((Math.random() - 0.5) * 2, -3 - Math.random() * 2.2, (Math.random() - 0.5) * 2);
      b.w.set(3 + Math.random() * 6, 2 + Math.random() * 5, Math.random() * 4); b.s = 0.9 + Math.random() * 0.9; b.max = b.life = 6 + Math.random() * 2; b.delay = Math.random() * 1.6;
    });
  }

  /** 赢家座位前亮起金光；null 熄灭 */
  glowSeat(seat: number | null): void {
    this.poolTarget = seat === null ? 0 : 1;
    if (seat !== null) { const a = (seat * Math.PI) / 2; this.pool.m.rotation.y = a; this.pool.m.position.set(Math.sin(a) * 9.4, 0.05, Math.cos(a) * 9.4); this.pool.m.visible = true; }
  }

  clear(): void { for (const l of [this.coinBits, this.paperBits, this.sparkBits]) for (const b of l) b.life = Math.min(b.life, 0.35); this.glowSeat(null); }
  get active(): boolean { return this.coins.visible || this.paper.visible || this.sparks.visible || this.pool.m.visible; }

  tick(dt: number, px: number): boolean {
    let coinMoving = false;
    for (const r of this.rings) if (r.t < 1) { r.t = Math.min(1, r.t + dt / r.dur); const e = 1 - (1 - r.t) ** 3; r.m.scale.setScalar(0.6 + r.size * e); r.mat.opacity = 0.85 * (1 - r.t); if (r.t >= 1) r.m.visible = false; }
    if (this.pool.m.visible) { this.poolK += (this.poolTarget - this.poolK) * Math.min(1, dt * 4); this.pool.mat.opacity = this.poolK * (0.5 + 0.1 * Math.sin(performance.now() / 260)); if (this.poolK < 0.01 && !this.poolTarget) this.pool.m.visible = false; }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    if (this.coins.visible) {
      let any = false;
      this.coinBits.forEach((b, i) => {
        if (b.life <= 0) { this.coins.setMatrixAt(i, HIDE); return; }
        any = true; if (b.delay > 0) { b.delay -= dt; this.coins.setMatrixAt(i, HIDE); return; }
        b.life -= dt; b.v.y -= 30 * dt; b.p.addScaledVector(b.v, dt);
        const floor = 0.09;
        if (b.p.y < floor) {
          b.p.y = floor;
          if (Math.abs(b.v.y) > 2.2) { b.v.y *= -0.38; b.v.x *= 0.5; b.v.z *= 0.5; b.w.multiplyScalar(0.55); this.onCoin?.(); } else { b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.r.x += (Math.PI / 2 - b.r.x) * Math.min(1, dt * 14); b.r.z *= 0.8; }
        }
        if (b.v.lengthSq() > 0) { coinMoving = true; b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt; if (b.v.y < 0 && b.p.y < 1.5) b.r.x %= Math.PI; }
        this.coins.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.r), s.setScalar(b.s * Math.min(1, b.life * 3))));
      });
      this.coins.instanceMatrix.needsUpdate = true; if (!any) this.coins.visible = false;
    }
    if (this.paper.visible) {
      let any = false;
      this.paperBits.forEach((b, i) => {
        if (b.life <= 0) { this.paper.setMatrixAt(i, HIDE); return; }
        any = true; if (b.delay > 0) { b.delay -= dt; this.paper.setMatrixAt(i, HIDE); return; }
        b.life -= dt; if (b.p.y > 0.06) { b.p.addScaledVector(b.v, dt); b.p.x += Math.sin(b.life * 3 + i) * dt * 1.6; b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt; } else { b.p.y = 0.05 + (i % 7) * 0.002; b.r.x = -Math.PI / 2; b.r.z = 0; }
        this.paper.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.r), s.setScalar(b.s * Math.min(1, b.life * 2))));
      });
      this.paper.instanceMatrix.needsUpdate = true; if (!any) this.paper.visible = false;
    }
    if (this.sparks.visible) {
      const pos = this.sparks.geometry.attributes.position as THREE.BufferAttribute, al = this.sparks.geometry.attributes.aL as THREE.BufferAttribute; let any = false;
      this.sparkBits.forEach((b, i) => {
        if (b.life <= 0) { pos.setXYZ(i, 0, -999, 0); al.setX(i, 0); return; }
        any = true; b.life -= dt; b.v.y -= 11 * dt; b.v.multiplyScalar(1 - dt * 1.6); b.p.addScaledVector(b.v, dt); if (b.p.y < 0.05) { b.p.y = 0.05; b.v.y *= -0.3; } pos.setXYZ(i, b.p.x, b.p.y, b.p.z); al.setX(i, Math.max(0, b.life / b.max));
      });
      pos.needsUpdate = al.needsUpdate = true; (this.sparks.material as THREE.ShaderMaterial).uniforms.uS.value = px; if (!any) this.sparks.visible = false;
    }
    return coinMoving;
  }
}
