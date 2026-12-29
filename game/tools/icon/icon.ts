// 应用图标：用游戏里同一套 3D 牌渲染「红中」和「發财」两张牌（透明底）
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TileSet } from '../../src/three/tiles.js';

void (async () => {
  const N = 2048, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(N, N); r.setClearColor(0, 0);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.74; document.body.append(r.domElement);
  const tl = new THREE.TextureLoader(), [atlas, normals] = await Promise.all([tl.loadAsync('tex/tiles.webp'), tl.loadAsync('tex/tiles_n.webp')]), tiles = new TileSet(atlas, normals), scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight('#fff1d6', 2.3); key.position.set(-2.6, 5, 10); key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 9; key.shadow.blurSamples = 24; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 }); scene.add(key, tiles.mesh);
  const rim = new THREE.DirectionalLight('#ffd9a0', 1.1); rim.position.set(8, 2, 4); scene.add(rim);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.36 })); back.position.z = -1.55; back.receiveShadow = true; scene.add(back);
  const put = (type: number, x: number, y: number, z: number, rx: number, ry: number, rz: number) => { const o = tiles.poses[type * 4]; o.p.set(x, y, z); o.q.setFromEuler(new THREE.Euler(rx, ry, rz)); };
  put(32, 0.72, 0.26, -0.62, -0.08, -0.26, -0.2); put(31, -0.5, -0.1, 0.5, -0.1, 0.3, 0.12);
  tiles.dirty = true; tiles.sync(); const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100); cam.position.set(0.1, 0.02, 8.1); cam.lookAt(0.1, 0.02, 0); r.render(scene, cam);

  const make = (n: number, draw: (c: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; draw(x); return c; };
  const half = make(1024, (c) => c.drawImage(r.domElement, 0, 0, 1024, 1024));
  const bg = (c: CanvasRenderingContext2D, n: number) => {
    const g = c.createRadialGradient(n * 0.36, n * 0.28, n * 0.05, n * 0.5, n * 0.55, n * 0.82); g.addColorStop(0, '#3aa57e'); g.addColorStop(0.45, '#1c7255'); g.addColorStop(1, '#0b3a2d'); c.fillStyle = g; c.fillRect(0, 0, n, n);
    c.save(); c.translate(n / 2, n / 2); c.strokeStyle = 'rgba(214,255,228,.13)'; c.lineWidth = n * 0.006; for (const k of [0.455, 0.435, 0.3]) { c.beginPath(); c.arc(0, 0, n * k, 0, 7); c.stroke(); }
    for (let i = 0; i < 16; i++) { c.save(); c.rotate((i * Math.PI) / 8); c.beginPath(); c.ellipse(0, -n * 0.367, n * 0.034, n * 0.052, 0, 0, 7); c.stroke(); c.restore(); } c.restore();
  };
  const w = window as unknown as { OUT: Record<string, string> };
  w.OUT = {
    foreground: half.toDataURL('image/png'), background: make(1024, (c) => bg(c, 1024)).toDataURL('image/png'), start: make(432, (c) => c.drawImage(half, 0, 0, 432, 432)).toDataURL('image/png'),
    web: make(256, (c) => { c.beginPath(); c.roundRect(0, 0, 256, 256, 58); c.clip(); bg(c, 256); c.drawImage(half, 0, 0, 256, 256); }).toDataURL('image/png'),
  };
  document.title = 'ready';
})();
