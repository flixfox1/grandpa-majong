// 开发用的人物预览页，由 view.mjs 打开。默认出一张各角度的定妆照；strip=N 则每隔 every 秒拍一格，看动作连不连贯；faces=1 出界面用的头像
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BY_CHEEK, ON_TABLE, Person, type Feel } from '../../src/three/person.js';

void (async () => {
  const q = new URLSearchParams(location.search), num = (k: string, d: number): number => Number(q.get(k) ?? d), ids = (q.get('ids') ?? 'xia').split(','), W = num('w', 420), H = num('h', 520), y = num('y', 0.95), span = num('span', 1.0), pitch = num('pitch', 6) * Math.PI / 180, strip = num('strip', 0), every = num('every', 0.1), fov = num('fov', 22);
  const yaws = strip ? Array.from({ length: strip }, () => num('yaw', 0)) : (q.get('yaw') ?? '0').split(',').map(Number), wrap = num('wrap', yaws.length), rows = Math.ceil(yaws.length / wrap);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H); r.toneMapping = THREE.NeutralToneMapping; const env = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture, out = document.createElement('canvas'); out.width = W * wrap; out.height = H * ids.length * rows; const c = out.getContext('2d')!; c.fillStyle = q.get('bg') ?? '#cdbfa6'; c.fillRect(0, 0, out.width, out.height);
  // 灯跟着镜头走，和牌局里一样：左上方一盏主灯，四周柔柔的天光，背后勾一点边
  const lights = (s: THREE.Scene): ((cam: THREE.Camera) => void) => {
    const k = new THREE.DirectionalLight('#fff3e4', num('key', 1.25)), b = new THREE.DirectionalLight('#fff7ee', 0.9), f = new THREE.HemisphereLight('#fffaf4', '#f6d9c0', num('fill', 1.85)); s.environment = env; s.environmentIntensity = num('env', 0.32); s.add(k, b, f);
    return (cam) => { cam.updateMatrixWorld(); k.position.set(-0.5, 0.65, 1).transformDirection(cam.matrixWorld).multiplyScalar(50); b.position.set(0.9, 0.5, -0.8).transformDirection(cam.matrixWorld).multiplyScalar(50); };
  };
  if (q.get('faces')) {
    // 每人两张透明底头像：平时的笑脸，和胡牌时举 V 字手的
    const N = 240, box = document.createElement('canvas'), g = box.getContext('2d')!, all: Record<string, string> = {}; box.width = box.height = N; g.imageSmoothingQuality = 'high'; r.setSize(N * 2, N * 2);
    for (const id of ids) for (const vee of [false, true]) {
      const p = await Person.load(id), s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(18, 1, 0.05, 20), size = vee ? 0.67 : 0.62, d = size / 2 / Math.tan(9 * Math.PI / 180), a = vee ? 0.10 : -0.2, x = vee ? -0.045 : 0, h = vee ? 1.122 : 1.17, light = lights(s); s.add(p.root); p.lively = false; p.feel('smile', vee ? 1 : 0.6); if (vee) { p.feel('open', 0.12); p.reach('R', BY_CHEEK, true); p.sign(true, 'R'); }
      cam.position.set(x + Math.sin(a) * d, h + 0.05, Math.cos(a) * d); cam.lookAt(x, h, 0); light(cam); p.look(cam.position); for (let i = 0; i < 120; i++) p.update(1 / 60); r.setClearColor(0, 0); r.render(s, cam); g.clearRect(0, 0, N, N); g.drawImage(r.domElement, 0, 0, N, N); all[vee ? `${id}_v` : id] = box.toDataURL('image/webp', 0.88); p.dispose();
    }
    (window as unknown as { FACES: object }).FACES = all; document.title = 'ready'; return;
  }
  const feels = (q.get('mood') ?? '').split(',').filter(Boolean).map((x) => x.split(':') as [Feel, string]), look = q.get('look') === 'circle' ? null : (q.get('look') ?? '0,1.17,4').split(',').map(Number), at = new THREE.Vector3(...(look ?? [0, 1.17, 4]) as [number, number, number]);
  for (const [i, id] of ids.entries()) {
    const p = await Person.load(id), s = new THREE.Scene(), light = lights(s); s.add(p.root); if (q.get('table')) { p.reach('L', ON_TABLE, true); p.reach('R', ON_TABLE, true); const t = new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.05, 0.93), new THREE.MeshStandardMaterial({ color: '#1d6a58', roughness: 0.9 })); t.position.set(0, 0.745, 0.72); s.add(t); } if (q.get('v')) { p.reach('R', BY_CHEEK, true); p.sign(true, 'R'); }
    let time = 0; const go = (sec: number, step = 1 / 60): void => { for (const end = time + sec; time < end - 1e-6; time += step) { if (!look) at.set(Math.sin(time * 1.6) * 1.3, 1.17 + Math.cos(time * 1.6) * 0.75, 1.5); p.look(q.get('look') === 'free' ? null : at); p.update(step); } };
    p.lively = q.get('live') === '1'; if (q.get('still')) p.mixer.stopAllAction(); for (const [n, a] of feels) if (n !== 'blink') p.feel(n, Number(a)); go(num('t', 2.5)); const b = feels.find((x) => x[0] === 'blink'); if (b) { p.blink(); go(0.08 * Number(b[1]), 1 / 120); }
    const cam = new THREE.PerspectiveCamera(fov, W / H, 0.05, 60), d = span / 2 / Math.tan(fov / 2 * Math.PI / 180);
    for (const [j, w] of yaws.entries()) { if (strip && j) go(every); const a = w * Math.PI / 180; cam.position.set(Math.sin(a) * d * Math.cos(pitch), y + Math.sin(pitch) * d, Math.cos(a) * d * Math.cos(pitch)); cam.lookAt(0, y, 0); light(cam); r.render(s, cam); c.drawImage(r.domElement, (j % wrap) * W, (i * rows + Math.floor(j / wrap)) * H); }
  }
  (window as unknown as { OUT: string }).OUT = out.toDataURL('image/png'); document.title = 'ready';
})();
