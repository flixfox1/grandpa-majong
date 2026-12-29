// 把 Poly Haven（CC0）的 glTF 减面、缩图、合成单个 GLB。用法：node build_models.mjs <依赖目录> <素材目录> <输出目录>
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [deps, src, out] = process.argv.slice(2);
const req = createRequire(path.resolve(deps, 'package.json'));
const imp = (m) => import(pathToFileURL(req.resolve(m)).href);
const { NodeIO } = await imp('@gltf-transform/core');
const { ALL_EXTENSIONS } = await imp('@gltf-transform/extensions');
const F = await imp('@gltf-transform/functions');
const { MeshoptSimplifier } = await imp('meshoptimizer');
const sharp = (await imp('sharp')).default;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const LIST = [
  ['chinese_armchair', 1, 512], ['chinese_chandelier', 1, 1024], ['chinese_tea_table', 1, 512], ['antique_ceramic_vase_01', 0.35, 512],
  ['potted_plant_01', 0.14, 512], ['rock_moss_set_02', 0.12, 1024], ['fern_02', 1, 512], ['chinese_screen_panels', 1, 1024],
];
fs.mkdirSync(out, { recursive: true });
for (const [name, ratio, tex] of LIST) {
  const doc = await io.read(path.join(src, name, name + '.gltf'));
  const steps = [F.dedup(), F.weld()];
  if (ratio < 1) steps.push(F.simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.03 }));
  steps.push(F.prune(), F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 82 }), F.quantize());
  await doc.transform(...steps);
  const file = path.join(out, name + '.glb');
  await io.write(file, doc);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  console.log(name, Math.round(tris), 'tris', Math.round(fs.statSync(file).size / 1024), 'KB', doc.getRoot().listMaterials().map((m) => m.getName() + ':' + m.getAlphaMode()).join(','));
}
