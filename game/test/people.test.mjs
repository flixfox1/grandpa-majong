// 牌友模型和动画：用正式的 GLB 跑，不需要显卡
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from './load.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/models/people'), files = fs.readdirSync(dir).filter((f) => f.endsWith('.glb'));
const { THREE, GLTFLoader, Person, ON_TABLE, TOSS, BY_CHEEK, SIDEWAYS } = await load('test/people.entry.ts'), D = 180 / Math.PI;
const read = (f) => { const b = fs.readFileSync(path.join(dir, f)), n = b.readUInt32LE(12); return { size: b.length, magic: b.toString('latin1', 0, 4), json: JSON.parse(b.toString('utf8', 20, 20 + n)), bin: b.subarray(20 + n + 8) }; };

/** 去掉贴图和材质再载入：Node 里没有图片解码 */
async function person(f) {
  const { json, bin } = read(f); for (const k of ['images', 'textures', 'samplers', 'materials']) delete json[k]; for (const m of json.meshes) for (const p of m.primitives) delete p.material;
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]), j = pad(Buffer.from(JSON.stringify(json)), 0x20), b = pad(bin, 0), h = Buffer.alloc(20), k = Buffer.alloc(8); h.write('glTF', 0, 'latin1'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + b.length, 8); h.writeUInt32LE(j.length, 12); h.write('JSON', 16, 'latin1'); k.writeUInt32LE(b.length, 0); k.write('BIN\0', 4, 'latin1');
  const all = Buffer.concat([h, j, k, b]), g = await new GLTFLoader().parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), ''); return new Person(f.replace('.glb', ''), g.scene);
}
const run = (p, sec, each, fps = 60) => { for (let i = 0; i < Math.round(sec * fps); i++) { p.update(1 / fps); each?.(i / fps); } };
const face = (p) => { let m = null; p.root.traverse((o) => { if (o.name === 'face') m = o; }); return m; }, value = (p, k) => { const m = face(p); return m.morphTargetInfluences[m.morphTargetDictionary[k]]; };
const from = (o) => o.getWorldPosition(new THREE.Vector3()), ahead = (o) => new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld);

test('十位牌友的模型齐全、不太大，骨头和表情都在', () => {
  assert.deepEqual(files.map((f) => f.replace('.glb', '')).sort(), ['cai', 'choi', 'fuk', 'hong', 'min', 'ming', 'qiong', 'xia', 'zhen', 'zhi']);
  for (const f of files) {
    const { size, magic, json } = read(f), names = new Set(json.nodes.map((n) => n.name)); assert.equal(magic, 'glTF'); assert.ok(size < 900e3, `${f} ${size} 字节`);
    for (const n of ['root', 'spine', 'chest', 'neck', 'head', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'eyeL', 'eyeR', 'hand_rest', 'hand_v']) assert.ok(names.has(n), `${f} 缺 ${n}`);
    for (const n of ['face', 'lash']) assert.deepEqual(json.meshes.find((m) => m.name === n).extras.targetNames, ['blink', 'smile', 'open', 'shut', 'lift']);
    const tris = json.nodes.filter((n) => n.mesh !== undefined && n.name !== 'hand_v').reduce((s, n) => s + json.accessors[json.meshes[n.mesh].primitives[0].indices].count / 3, 0); assert.ok(tris < 32000, `${f} ${tris} 面`); assert.ok(json.nodes.filter((n) => n.mesh !== undefined).length <= 18);
    for (const s of json.scenes[0].extras.springs) for (const b of s.bones) assert.ok(names.has(b), `${f} 弹性骨头 ${b}`);
    assert.ok(!json.extensionsRequired || json.extensionsRequired.every((x) => x === 'KHR_mesh_quantization' || x === 'EXT_texture_webp'), String(json.extensionsRequired));
  }
});

test('眨眼：平均几秒一次，每次不到半秒，完全合上再完全张开', async () => {
  const p = await person('xia.glb'); p.look(new THREE.Vector3(0, 1.17, 4)); const at = []; let shut = false, from_ = 0, longest = 0;
  run(p, 120, (t) => { const k = value(p, 'blink'); if (!shut && k > 0.5) { shut = true; from_ = t; at.push(t); } if (shut && k < 0.32) { shut = false; longest = Math.max(longest, t - from_); } });          // 往下看时眼皮本来就垂着，最多 0.30
  assert.ok(at.length > 18 && at.length < 70, `两分钟眨了 ${at.length} 次`); assert.ok(longest < 0.4, `${longest}`); const gaps = at.slice(1).map((t, i) => t - at[i]); assert.ok(Math.max(...gaps) < 7); assert.ok(new Set(gaps.map((g) => g.toFixed(1))).size > 8, '间隔应该长短不一');
  const q = await person('xia.glb'); q.lively = false; q.mixer.stopAllAction(); q.jit = [0, 0]; q.jitLeft = 1e9; q.look(new THREE.Vector3(0, 1.5, 4)); run(q, 1); q.blink(); let top = 0; run(q, 0.3, () => { top = Math.max(top, value(q, 'blink')); }); assert.ok(top > 0.99); let low = 1; run(q, 1, () => { low = Math.min(low, value(q, 'blink')); }); assert.ok(low < 0.02, `往前看时眼睛应该完全张开，还合着 ${low}`);          // 可能刚好又眨一次，所以看这一秒里的最低值；眼珠平时会微微颤动，待机动画又是从随机的时刻开始的，头一低眼皮就跟着垂一点，这里先都关掉
});

test('视线：看得准，转得动，但不会把脖子扭断', async () => {
  for (const f of files) {
    const p = await person(f); p.lively = false;
    for (const [x, y] of [[0, 0], [25, 5], [-25, 5], [15, -12], [-40, 0], [35, 14]]) {
      const head = from(p.bones.head), a = new THREE.Vector3(Math.sin(x / D) * 2, 1.17 + Math.sin(y / D) * 2, head.z + Math.cos(x / D) * 2); p.look(a); run(p, 1.6);
      for (const e of [p.bones.eyeL, p.bones.eyeR]) { const off = ahead(e).angleTo(a.clone().sub(from(e))) * D; assert.ok(off < 4, `${f} 看 (${x},${y}) 偏了 ${off.toFixed(1)}°`); }
    }
    p.look(new THREE.Vector3(0.5, 1.2, -4)); run(p, 2); const turn = Math.abs(Math.atan2(ahead(p.bones.head).x, ahead(p.bones.head).z)) * D; assert.ok(turn < 55, `${f} 头转了 ${turn.toFixed(0)}°`);
  }
});

test('视线：眼睛先到，头后到；目标突然跳开也不会抖', async () => {
  const p = await person('hong.glb'); p.lively = false; p.look(new THREE.Vector3(0, 1.17, 3)); run(p, 1); p.look(new THREE.Vector3(1.6, 1.17, 2)); let eye = 0, head = 0, last = null, fast = 0;
  run(p, 1.5, (t) => { const h = Math.atan2(ahead(p.bones.head).x, ahead(p.bones.head).z) * D, e = p.bones.eyeL.rotation.y * D; if (!eye && e > 10) eye = t; if (!head && h > 15) head = t; if (last !== null) fast = Math.max(fast, Math.abs(h - last) * 60); last = h; });
  assert.ok(eye < 0.12, `眼睛 ${eye}s`); assert.ok(head > eye + 0.05, `头 ${head}s`); assert.ok(fast < 160, `头转得太猛 ${fast.toFixed(0)}°/s`);
});

test('呼吸和待机：胸口有起伏，身体一直在微微地动，但不会离开座位', async () => {
  const p = await person('zhi.glb'); p.look(new THREE.Vector3(0, 1.17, 4)); const size = [], head = [], home = from(p.bones.head); run(p, 30, () => { size.push(p.bones.chest.scale.x); head.push(from(p.bones.head)); });
  const lo = Math.min(...size), hi = Math.max(...size); assert.ok(hi - lo > 0.012 && hi - lo < 0.03, `${lo}–${hi}`); let up = 0; const mid = (lo + hi) / 2; size.forEach((s, i) => { if (i && size[i - 1] < mid && s >= mid) up++; }); assert.ok(up >= 5 && up <= 9, `半分钟呼吸 ${up} 次`);
  const far = Math.max(...head.map((h) => h.distanceTo(home))); assert.ok(far > 0.002 && far < 0.05, `头移动了 ${far.toFixed(3)} 米`); for (let i = 1; i < head.length; i++) assert.ok(head[i].distanceTo(head[i - 1]) < 0.004, '一格跳得太远');
});

test('头发：跟着头摆，停下来会静止，掉帧也不会飞走', async () => {
  for (const f of files) {
    const p = await person(f); p.lively = false; if (!p.springs.count) continue; const bones = p.root.userData.springs.flatMap((s) => s.bones).map((n) => p.bones[n]), bend = () => Math.max(...bones.map((b) => 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w))) * D)); let most = 0;
    for (let i = 0; i < 8; i++) { p.look(new THREE.Vector3(i % 2 ? 2 : -2, 1.2, 1.5)); run(p, 0.5, () => { most = Math.max(most, bend()); }); } assert.ok(most > 0.5 && most < 70, `${f} 最多弯 ${most.toFixed(1)}°`);
    p.look(new THREE.Vector3(0, 1.17, 4)); p.mixer.timeScale = 0; run(p, 4); const q = bones.map((b) => b.quaternion.clone()); run(p, 0.5); bones.forEach((b, i) => assert.ok(b.quaternion.angleTo(q[i]) * D < 0.6, `${f} 停下来还在抖`));
    for (const dt of [0, 0.5, 3, 1 / 240, 0.2]) p.update(dt); assert.ok(bend() < 80 && bones.every((b) => Number.isFinite(b.quaternion.x)), f);
  }
});

test('三十帧和一百二十帧，动作结果差不多', async () => {
  const pose = async (fps) => { const p = await person('qiong.glb'); p.lively = false; p.mixer.timeScale = 0; p.look(new THREE.Vector3(1.2, 1.4, 2)); run(p, 0.4, undefined, fps); return p; }, [a, b] = [await pose(30), await pose(120)]; assert.ok(a.bones.head.quaternion.angleTo(b.bones.head.quaternion) * D < 2.5); assert.ok(a.bones.hair4b.quaternion.angleTo(b.bones.hair4b.quaternion) * D < 6);
});

test('说话时嘴会动，说完合回原样', async () => {
  const p = await person('min.glb'); p.lively = false; run(p, 0.5); p.talk(1.2); let top = 0, moves = 0, was = 0; run(p, 1.2, () => { const k = value(p, 'open'); top = Math.max(top, k); if (Math.abs(k - was) > 0.02) moves++; was = k; }); assert.ok(top > 0.25 && moves > 15, `${top} ${moves}`); run(p, 0.8); assert.ok(value(p, 'open') < 0.02 && value(p, 'shut') < 0.02);
});

test('手：搭在桌边、送出去打牌、举到脸旁，人人都够得着；左右对称，手臂不会拉长，放下之后回到原位', async () => {
  const spots = { ON_TABLE, TOSS, BY_CHEEK, SIDEWAYS }, bones = (p, s) => [p.bones['arm' + s], p.bones['fore' + s], p.bones['hand' + s]], long = (p, s) => { const [a, b, c] = bones(p, s).map(from); return [a.distanceTo(b), b.distanceTo(c)]; };
  for (const f of files) {
    const p = await person(f); p.lively = false; p.mixer.timeScale = 0; p.look(new THREE.Vector3(0, 1.17, 6)); run(p, 1.5); const rest = from(p.bones.handR), size = long(p, 'R');
    for (const [n, to] of Object.entries(spots)) {
      p.reach('R', to); p.reach('L', to); let last = null, jump = 0; run(p, 1.6, () => { const h = from(p.bones.handR); if (last) jump = Math.max(jump, h.distanceTo(last)); last = h; }); assert.ok(jump < 0.03, `${f} ${n} 手一下子跳了 ${jump.toFixed(3)} 米`);
      const R = from(p.bones.handR), L = from(p.bones.handL); assert.ok(Math.abs(R.x + L.x) < 0.004 && Math.abs(R.y - L.y) < 0.004 && Math.abs(R.z - L.z) < 0.004, `${f} ${n} 左右不对称`); assert.ok(R.distanceTo(new THREE.Vector3(...to.at)) < 0.006, `${f} ${n} 差 ${R.distanceTo(new THREE.Vector3(...to.at)).toFixed(3)} 米`); long(p, 'R').forEach((d, i) => assert.ok(Math.abs(d - size[i]) < 0.002, `${f} ${n} 手臂长度变了`));
    }
    p.reach('R', null); p.reach('L', null); run(p, 2); assert.ok(from(p.bones.handR).distanceTo(rest) < 0.004, `${f} 没放回去`);
    p.sign(true, 'R'); assert.deepEqual([p.root.getObjectByName('hand_v').visible, p.root.getObjectByName('hand_rest').visible], [true, false]); p.sign(false); assert.deepEqual([p.root.getObjectByName('hand_v').visible, p.root.getObjectByName('hand_rest').visible], [false, true]);
  }
});
