import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { OWN_TILT, OWN_Z, PLATE } from './layout.js';
import type { Assets } from './assets.js';

const INNER = 13.1;                // 枱布半宽
const FRAME = 1.3;                 // 木边宽
export const TABLE_HALF = INNER + FRAME;
const WIND = ['東', '南', '西', '北'];

function roundedSquare(h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.absarc(h - r, -h + r, r, -Math.PI / 2, 0, false);
  s.lineTo(h, h - r); s.absarc(h - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-h + r, h); s.absarc(-h + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-h, -h + r); s.absarc(-h + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** 按世界坐标给几何体铺木纹 */
function woodUV(g: THREE.BufferGeometry, scale: number): void {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const side = Math.abs(x) > Math.abs(z);        // 左右两条边木纹顺着 z，前后两条顺着 x
    const along = side ? z : x, across = Math.abs(n.getY(i)) > 0.5 ? (side ? x : z) : y;
    uv[i * 2] = across * scale; uv[i * 2 + 1] = along * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 枱布上的暗纹：回纹边框 + 四角如意，画一次即可 */
function feltPattern(): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#fff'; g.lineJoin = 'miter';
  const m = 26, w = S - m * 2;
  g.lineWidth = 3; g.strokeRect(m, m, w, w);
  g.lineWidth = 2; g.strokeRect(m + 34, m + 34, w - 68, w - 68);
  // 回纹
  const n = 26, u = w / n;
  g.lineWidth = 3;
  for (let k = 0; k < 4; k++) {
    g.save(); g.translate(S / 2, S / 2); g.rotate((k * Math.PI) / 2); g.translate(-S / 2, -S / 2);
    for (let i = 1; i < n - 1; i++) {
      const x = m + i * u + 5, y = m + 7, a = u - 10, b = 20;
      g.beginPath(); g.moveTo(x, y + b); g.lineTo(x, y); g.lineTo(x + a, y); g.lineTo(x + a, y + b - 3);
      g.lineTo(x + a * 0.36, y + b - 3); g.lineTo(x + a * 0.36, y + 8); g.lineTo(x + a * 0.68, y + 8); g.stroke();
    }
    g.restore();
  }
  // 桌心圆形窗花
  g.save(); g.translate(S / 2, S / 2); g.lineWidth = 2.4;
  for (const r of [206, 214, 300, 308]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  for (let i = 0; i < 24; i++) {
    g.save(); g.rotate((i * Math.PI) / 12); g.beginPath(); g.ellipse(0, -257, 22, 40, 0, 0, 7); g.stroke();
    g.beginPath(); g.arc(0, -257, 9, 0, 7); g.stroke(); g.restore();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

/** 中央罗盘：四方风位、当前轮到谁、剩余张数 */
export class CentrePlate {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  private readonly lamps: THREE.MeshBasicMaterial[] = [];
  private key = '';
  private turn = -1;

  constructor(wood: THREE.Material) {
    const S = 768; this.canvas.width = this.canvas.height = S;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const base = new THREE.Mesh(new RoundedBoxGeometry(PLATE * 2, 0.34, PLATE * 2, 3, 0.16), wood);
    base.position.y = 0.1; base.receiveShadow = base.castShadow = true;
    const g = base.geometry; woodUV(g, 0.09);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(PLATE * 2 - 0.36, PLATE * 2 - 0.36),
      new THREE.MeshStandardMaterial({ map: this.tex, emissiveMap: this.tex, emissive: 0xffffff, emissiveIntensity: 0.34, roughness: 0.62, metalness: 0, envMapIntensity: 0.35, transparent: true }));
    face.rotation.x = -Math.PI / 2; face.position.y = 0.276; face.receiveShadow = true;
    this.group.add(base, face);
    for (let s = 0; s < 4; s++) {
      const m = new THREE.MeshBasicMaterial({ color: 0x2a2114, transparent: true, toneMapped: false });
      const bar = new THREE.Mesh(new RoundedBoxGeometry(PLATE * 1.32, 0.07, 0.16, 2, 0.035), m);
      const h = new THREE.Group(); h.rotation.y = (s * Math.PI) / 2; bar.position.set(0, 0.27, PLATE - 0.24); h.add(bar);
      this.group.add(h); this.lamps.push(m);
    }
    this.draw(0, 0, 144);
  }

  /** dealer 庄家座位；round 圈风；left 剩余张数；trad 界面用繁体 */
  draw(dealer: number, round: number, left: number, trad = false): void {
    const key = `${dealer}/${round}/${left}/${trad}`;
    if (key === this.key) return;
    this.key = key;
    const S = this.canvas.width, g = this.canvas.getContext('2d')!, C = S / 2;
    g.clearRect(0, 0, S, S);
    const bg = g.createRadialGradient(C, C, 40, C, C, C * 1.2);
    bg.addColorStop(0, '#17352d'); bg.addColorStop(1, '#0b1a16');
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, S, S, 46); g.fill();
    g.strokeStyle = '#c79a4a'; g.lineWidth = 5; g.beginPath(); g.roundRect(12, 12, S - 24, S - 24, 38); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.arc(C, C, 168, 0, 7); g.stroke(); g.beginPath(); g.arc(C, C, 156, 0, 7); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const kai = '"Yueyun Title","HarmonyOS Sans SC","PingFang SC","Noto Serif CJK SC",serif';
    for (let s = 0; s < 4; s++) {
      const wind = (s - dealer + 4) % 4;
      g.save(); g.translate(C, C); g.rotate((-s * Math.PI) / 2);
      g.font = `700 118px ${kai}`; g.fillStyle = s === dealer ? '#ffcf5a' : '#e8dcc0';
      g.fillText(WIND[wind], 0, 254);
      if (s === dealer) {
        g.fillStyle = '#c8372d'; g.beginPath(); g.arc(112, 258, 34, 0, 7); g.fill();
        g.fillStyle = '#fff4dc'; g.font = `700 42px ${kai}`; g.fillText(trad ? '莊' : '庄', 112, 261);
      }
      g.restore();
    }
    g.fillStyle = '#cdbb8f'; g.font = `600 44px ${kai}`; g.fillText(trad ? `${WIND[round]}風圈` : `${'东南西北'[round]}风圈`, C, C - 84);
    g.fillStyle = '#ffffff'; g.font = '800 150px "DIN Alternate","HarmonyOS Sans SC",sans-serif'; g.fillText(String(left), C, C + 14);
    g.fillStyle = '#cdbb8f'; g.font = `600 40px ${kai}`; g.fillText('剩牌', C, C + 104);
    this.tex.needsUpdate = true;
  }

  setTurn(seat: number): void { this.turn = seat; }

  tick(t: number): void {
    this.lamps.forEach((m, s) => {
      const on = s === this.turn;
      const k = on ? 0.72 + 0.28 * Math.sin(t * 4) : 0;
      m.color.setRGB(0.10 + 1.0 * k, 0.085 + 0.66 * k, 0.05 + 0.10 * k);
    });
  }
}

export class Table {
  readonly group = new THREE.Group();
  readonly plate: CentrePlate;
  readonly feltColor = { value: new THREE.Color('#1d6a58') };
  readonly dice: THREE.Mesh[] = [];
  readonly rack: THREE.Group;

  constructor(a: Assets) {
    for (const t of [a.woodD, a.woodR, a.feltN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    a.woodD.colorSpace = THREE.SRGBColorSpace;
    const wood = new THREE.MeshStandardMaterial({ map: a.woodD, roughnessMap: a.woodR, roughness: 0.62, metalness: 0, color: 0xd8a48c, envMapIntensity: 1.1 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd9a94e, metalness: 1, roughness: 0.28 });

    // 枱布
    const felt = new THREE.MeshStandardMaterial({ normalMap: a.feltN, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.96, metalness: 0 });
    a.feltN.repeat.set(9, 9);
    const pattern = feltPattern();
    felt.onBeforeCompile = (sh) => {
      sh.uniforms.uFelt = this.feltColor; sh.uniforms.uPat = { value: pattern };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n uniform vec3 uFelt; uniform sampler2D uPat; varying vec2 vP;')
        .replace('#include <map_fragment>', `
          float pat = texture2D(uPat, vP).r;
          vec2 q = abs(vP - .5) * 2.; float rim = max(q.x, q.y);
          vec3 fc = uFelt * mix(1.06, .74, smoothstep(.35, 1., rim));
          fc = mix(fc, fc * 1.55 + vec3(.012, .012, .006), pat * .42);
          fc *= 1. - .55 * smoothstep(.975, 1., rim);
          diffuseColor.rgb = fc;`);
    };
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(INNER * 2, INNER * 2), felt);
    cloth.rotation.x = -Math.PI / 2; cloth.receiveShadow = true;

    // 酸枝木边框
    const shape = roundedSquare(TABLE_HALF, 1.7);
    shape.holes.push(new THREE.Path(roundedSquare(INNER - 0.02, 0.5).getPoints(8)));
    const fg = new THREE.ExtrudeGeometry(shape, { depth: 1.15, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.2, bevelSegments: 5, curveSegments: 10 });
    fg.rotateX(-Math.PI / 2); fg.translate(0, -0.86, 0); woodUV(fg, 0.075);
    const frame = new THREE.Mesh(fg, wood); frame.castShadow = frame.receiveShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(INNER * 2, 0.6, INNER * 2), wood); base.position.y = -0.4;

    // 铜线镶边 + 四角铜包角
    const line = new THREE.Mesh(new THREE.RingGeometry(1, 1.004, 4), brass); line.visible = false;
    const strip = new THREE.Shape(roundedSquare(INNER + 0.52, 0.95).getPoints(10));
    strip.holes.push(new THREE.Path(roundedSquare(INNER + 0.43, 0.88).getPoints(10)));
    const sg = new THREE.ShapeGeometry(strip); sg.rotateX(-Math.PI / 2);
    const inlay = new THREE.Mesh(sg, brass); inlay.position.y = 0.497;
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.1, 24), brass);
      c.position.set((i & 1 ? 1 : -1) * (TABLE_HALF - 0.86), 0.52, (i & 2 ? 1 : -1) * (TABLE_HALF - 0.86)); this.group.add(c);
    }
    // 束腰与桌脚（主菜单远景才看得见）
    const apron = new THREE.Mesh(new THREE.BoxGeometry(TABLE_HALF * 2 - 1.6, 2.2, TABLE_HALF * 2 - 1.6), wood); apron.position.y = -1.9; woodUV(apron.geometry, 0.075);
    this.group.add(cloth, base, frame, inlay, apron);
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.7, 22, 1.7), wood); woodUV(leg.geometry, 0.075);
      leg.position.set((i & 1 ? 1 : -1) * (TABLE_HALF - 1.9), -12.4, (i & 2 ? 1 : -1) * (TABLE_HALF - 1.9)); this.group.add(leg);
    }

    this.plate = new CentrePlate(wood);
    this.group.add(this.plate.group);

    // 自己面前的木牌架：手牌斜靠在上面
    this.rack = new THREE.Group();
    const W = 23.4, prof = new THREE.Shape();
    const back = Math.tan(OWN_TILT);
    prof.moveTo(0.95, 0); prof.lineTo(0.95, 0.42); prof.lineTo(0.72, 0.5); prof.lineTo(0.62, 0.18); prof.lineTo(0, 0.18);
    prof.lineTo(-0.9 * back - 0.05, 1.12); prof.lineTo(-0.9 * back - 0.3, 1.12); prof.lineTo(-0.9 * back - 0.6, 0); prof.closePath();
    const rg = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2 });
    rg.rotateY(-Math.PI / 2); rg.translate(W / 2, 0, 0); woodUV(rg, 0.085);
    const rail = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: a.woodD, roughness: 0.85, color: 0xc08a72, envMapIntensity: 0.35 })); rail.castShadow = rail.receiveShadow = true;
    this.rack.add(rail); this.rack.position.set(0, 0, OWN_Z);
    this.group.add(this.rack);

    this.buildDice();
  }

  private buildDice(): void {
    // 六面点数贴图；一、四点为红，港式骰子的传统
    const S = 128, c = document.createElement('canvas'); c.width = S * 6; c.height = S;
    const g = c.getContext('2d')!;
    const at: Record<number, [number, number][]> = {
      1: [[.5, .5]], 2: [[.28, .28], [.72, .72]], 3: [[.25, .25], [.5, .5], [.75, .75]], 4: [[.28, .28], [.72, .28], [.28, .72], [.72, .72]],
      5: [[.26, .26], [.74, .26], [.5, .5], [.26, .74], [.74, .74]], 6: [[.3, .24], [.7, .24], [.3, .5], [.7, .5], [.3, .76], [.7, .76]],
    };
    for (let n = 1; n <= 6; n++) {
      g.fillStyle = '#fbf7ec'; g.fillRect((n - 1) * S, 0, S, S);
      g.fillStyle = n === 1 || n === 4 ? '#c8261c' : '#1d3f8f';
      for (const [x, y] of at[n]) { g.beginPath(); g.arc((n - 1 + x) * S, y * S, n === 1 ? S * .17 : S * .092, 0, 7); g.fill(); }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25 });
    const geo = new RoundedBoxGeometry(0.72, 0.72, 0.72, 3, 0.11);
    const uv = geo.attributes.uv, per = uv.count / 6, face = [3, 4, 1, 6, 2, 5];       // +x -x +y -y +z -z
    for (let i = 0; i < uv.count; i++) uv.setX(i, (face[Math.floor(i / per)] - 1 + uv.getX(i)) / 6);
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Mesh(geo, mat); d.castShadow = d.receiveShadow = true; d.visible = false; this.dice.push(d); this.group.add(d);
    }
  }

  /** 点数朝上时骰子的姿态 */
  static diceQuat(n: number, spin: number): THREE.Quaternion {
    const up: Record<number, THREE.Euler> = {
      1: new THREE.Euler(0, 0, 0), 6: new THREE.Euler(Math.PI, 0, 0), 3: new THREE.Euler(0, 0, Math.PI / 2), 4: new THREE.Euler(0, 0, -Math.PI / 2),
      2: new THREE.Euler(-Math.PI / 2, 0, 0), 5: new THREE.Euler(Math.PI / 2, 0, 0),
    };
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin).multiply(new THREE.Quaternion().setFromEuler(up[n]));
  }
}
