import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** 游戏资源的基准地址：普通网页是相对路径；单文件版把资源内嵌在 window.YY_ASSETS */
export function assetUrl(path: string): string {
  const inline = (globalThis as { YY_ASSETS?: Record<string, string> }).YY_ASSETS;
  return inline?.[path] ?? path;
}

export interface Assets {
  atlas: THREE.Texture; atlasN: THREE.Texture; woodD: THREE.Texture; woodR: THREE.Texture; feltN: THREE.Texture;
  floorD: THREE.Texture; floorN: THREE.Texture; roofD: THREE.Texture; roofN: THREE.Texture;
  models: Record<string, THREE.Group>;
}

const TEX: Record<Exclude<keyof Assets, 'models'>, string> = {
  atlas: 'tex/tiles.webp', atlasN: 'tex/tiles_n.webp', woodD: 'tex/wood_d.webp', woodR: 'tex/wood_r.webp', feltN: 'tex/felt_n.webp',
  floorD: 'tex/floor_d.webp', floorN: 'tex/floor_n.webp', roofD: 'tex/roof_d.webp', roofN: 'tex/roof_n.webp',
};
const MODELS = ['chinese_armchair', 'chinese_chandelier', 'chinese_tea_table', 'antique_ceramic_vase_01', 'potted_plant_01', 'rock_moss_set_02', 'fern_02', 'chinese_screen_panels'];

export async function loadAssets(onProgress: (k: number) => void): Promise<Assets> {
  const total = Object.keys(TEX).length + MODELS.length;
  let done = 0;
  const step = <T>(v: T): T => { onProgress(++done / total); return v; };
  const tl = new THREE.TextureLoader(), gl = new GLTFLoader();
  const out: Partial<Assets> & { models: Record<string, THREE.Group> } = { models: {} };
  await Promise.all([
    ...Object.entries(TEX).map(async ([k, p]) => { (out as Record<string, unknown>)[k] = step(await tl.loadAsync(assetUrl(p))); }),
    ...MODELS.map(async (m) => { out.models[m] = step((await gl.loadAsync(assetUrl(`models/${m}.glb`))).scene); }),
  ]);
  return out as Assets;
}
