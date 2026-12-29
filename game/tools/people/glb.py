"""把建好的网格写成一个 GLB：同一副骨架，衣服和长发按权重跟着骨头走，头、手、眼镜直接挂在骨头上。
进来的都是设计坐标，在这里放大成米（见 figure.py 的 world）。"""
import json, struct
import numpy as np
from figure import K, world

S = 1.5  # 坐标按 ±1.5 米量化成 16 位整数
PARENT = {'root': None, 'spine': 'root', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'armR': 'chest', 'foreR': 'armR', 'handR': 'foreR', 'armL': 'chest', 'foreL': 'armL', 'handL': 'foreL'}
ORDER = list(PARENT)                                                      # 每个人都有的骨头；头发、飘带的骨头接在后面，各人不同


def lin(c):
    """sRGB 0..1 → 线性"""
    c = np.asarray(c, float); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255


def dye(h, k=.42):
    """画面上想看到 h 这个颜色，材质该填什么：色调映射会把暗部压深一点，这里先补回来"""
    c = lin(hexc(h)); m = c.min(); x = np.sqrt(m / 6.25); c = c + (x - 6.25 * x * x if m < .04 else .04) * k; return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


class Glb:
    def __init__(self, joints, extras, more=()):
        """more 是额外的骨头 [(名字, 父骨头, 位置)…]"""
        self.bin = bytearray(); self.views, self.acc, self.meshes, self.mats, self.images, self.tex = [], [], [], [], [], []; self.at = {n: world(p) for n, p in [*joints.items(), *((n, p) for n, _, p in more)]}; self.parent = {**PARENT, **{n: q for n, q, _ in more}}; self.order = list(self.parent); self.nodes = []
        for n in self.order:
            pa = self.parent[n]; self.nodes.append({'name': n, 'translation': [round(float(x), 5) for x in np.asarray(self.at[n]) - (np.asarray(self.at[pa]) if pa else 0)], 'children': []})
        for i, n in enumerate(self.order):
            if self.parent[n]: self.nodes[self.order.index(self.parent[n])]['children'].append(i)
        ibm = np.zeros((len(self.order), 16), np.float32)
        for i, n in enumerate(self.order): m = np.diag([S, S, S, 1.0]); m[:3, 3] = -np.asarray(self.at[n]); ibm[i] = m.T.ravel()
        self.skin = {'joints': list(range(len(self.order))), 'skeleton': 0, 'inverseBindMatrices': self.accessor(ibm, 5126, 'MAT4')}; self.top = [0]; R = lambda p: [round(float(x), 5) for x in p]
        self.extras = {**extras, 'balls': [[b, *R(world(c)), round(r * K, 5)] for b, c, r in extras['balls']], 'springs': [{**c, 'end': R(world(c['end'])), 'r': round(c['r'] * K, 5)} for c in extras['springs']]}

    def view(self, raw, stride=None, target=None):
        while len(self.bin) % 4: self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(raw)}
        if stride: v['byteStride'] = stride
        if target: v['target'] = target
        self.bin += raw; self.views.append(v); return len(self.views) - 1

    def accessor(self, a, ctype, kind, norm=False, pad=0, target=None, box=False):
        n = a.shape[1] if a.ndim > 1 else 1; b = a if not pad else np.concatenate([a, np.zeros((len(a), pad), a.dtype)], 1)
        o = {'bufferView': self.view(b.tobytes(), b.itemsize * (n + pad) if target == 34962 else None, target), 'componentType': ctype, 'count': len(a), 'type': kind}
        if norm: o['normalized'] = True
        if box: o['min'], o['max'] = a.min(0).tolist(), a.max(0).tolist()
        self.acc.append(o); return len(self.acc) - 1

    def texture(self, webp, tile=True):
        """tile=False：不重复平铺。脸的贴图左右两边颜色不同，平铺的话边上会渗进另一头的颜色"""
        self.images.append({'bufferView': self.view(webp), 'mimeType': 'image/webp'}); self.tex.append({'sampler': 0 if tile else 1, 'extensions': {'EXT_texture_webp': {'source': len(self.images) - 1}}}); return len(self.tex) - 1

    def material(self, name, rough=0.6, metal=0.0, tex=None, nrm=None, alpha=1.0, both=False, move=None, blend=False, glow=0.0):
        m = {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, alpha], 'metallicFactor': metal, 'roughnessFactor': rough}}; T = lambda i: {'index': i, **({'extensions': {'KHR_texture_transform': move}} if move else {})}
        if tex is not None: m['pbrMetallicRoughness']['baseColorTexture'] = T(tex)
        if nrm is not None: m['normalTexture'] = T(nrm)
        if glow: m.update(emissiveFactor=[glow] * 3, emissiveTexture=T(tex))          # 自己发一点点光：眼里的高光夜里也亮
        if alpha < 1 or blend: m['alphaMode'] = 'BLEND'
        if both: m['doubleSided'] = True
        self.mats.append(m); return len(self.mats) - 1

    def add(self, name, mat, v, f, n, rgb, uv=None, bone=None, w=None, twin=None, morph=None, at=None):
        """rgb 是线性颜色（N×3，带透明度就 N×4），按 16 位存，暗部不起色带。bone 给骨头名就整块挂上去，否则 w 是 (N, 骨头数) 的权重；twin 再在另一根骨头上左右镜像放一份，这时 v 的原点就是骨头。
        morph 是 [(名字, 位置增量, 法线增量)…]；at 给了就把网格自己的原点放在那里（眼球绕着它转）"""
        v = v * K if twin or at is not None else world(v); morph = [(k, dp * K, dn) for k, dp, dn in morph] if morph else None; at = None if at is None else world(at)
        c = np.round(np.clip(rgb, 0, 1) * 65535).astype(np.uint16); A = {'POSITION': self.accessor(np.round(v / S * 32767).astype(np.int16), 5122, 'VEC3', True, 1, 34962, True), 'NORMAL': self.accessor(np.round(n * 127).astype(np.int8), 5120, 'VEC3', True, 1, 34962), 'COLOR_0': self.accessor(c, 5123, 'VEC4' if c.shape[1] == 4 else 'VEC3', True, 0 if c.shape[1] == 4 else 1, 34962)}
        if uv is not None: A['TEXCOORD_0'] = self.accessor(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), 5123, 'VEC2', True, 0, 34962)
        if bone is None:
            o = np.argsort(-w, axis=1, kind='stable')[:, :4]; q = np.take_along_axis(w, o, 1); q = q / q.sum(1, keepdims=True); q = np.round(q * 255).astype(int); q[:, 0] += 255 - q.sum(1)
            A['JOINTS_0'] = self.accessor(np.where(q > 0, o, 0).astype(np.uint8), 5121, 'VEC4', False, 0, 34962); A['WEIGHTS_0'] = self.accessor(q.astype(np.uint8), 5121, 'VEC4', True, 0, 34962)
        assert len(v) < 65536, name; m = {'name': name, 'primitives': [{'attributes': A, 'indices': self.accessor(f.astype(np.uint16).ravel(), 5123, 'SCALAR', target=34963), 'material': mat}]}
        if morph: m['primitives'][0]['targets'] = [{'POSITION': self.accessor(np.round(dp / S * 32767).astype(np.int16), 5122, 'VEC3', True, 1, 34962, True), 'NORMAL': self.accessor(np.round(np.clip(dn, -1, 1) * 127).astype(np.int8), 5120, 'VEC3', True, 1, 34962)} for _, dp, dn in morph]; m['weights'] = [0] * len(morph); m['extras'] = {'targetNames': [k for k, _, _ in morph]}
        self.meshes.append(m); node = {'name': name, 'mesh': len(self.meshes) - 1}; self.nodes.append(node); i = len(self.nodes) - 1
        if bone is None: node['skin'] = 0; self.top.append(i)
        else: node.update(translation=[0, 0, 0] if twin else [round(float(x), 5) for x in (0 if at is None else np.asarray(at)) - np.asarray(self.at[bone])], scale=[S] * 3); self.nodes[self.order.index(bone)]['children'].append(i)
        if twin: self.nodes.append({'name': name, 'mesh': node['mesh'], 'translation': [0, 0, 0], 'scale': [-S, S, S]}); self.nodes[self.order.index(twin)]['children'].append(i + 1)

    def save(self, path):
        for n in self.nodes:
            if not n.get('children', 1): del n['children']
        j = {'asset': {'version': '2.0', 'generator': 'yueyun people'}, 'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization', 'KHR_texture_transform'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': self.top, 'extras': self.extras}], 'nodes': self.nodes, 'meshes': self.meshes, 'materials': self.mats, 'skins': [self.skin], 'accessors': self.acc, 'bufferViews': self.views, 'buffers': [{'byteLength': len(self.bin)}]}
        if self.tex: j.update(textures=self.tex, images=self.images, samplers=[{'wrapS': w, 'wrapT': w, 'magFilter': 9729, 'minFilter': 9987} for w in (10497, 33071)])
        t = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4); b = bytes(self.bin) + b'\0' * (-len(self.bin) % 4)
        with open(path, 'wb') as w: w.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(t) + len(b), len(t), 0x4E4F534A) + t + struct.pack('<II', len(b), 0x004E4942) + b)
        return 28 + len(t) + len(b)
