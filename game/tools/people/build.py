"""把 cast.py 里的人物做成 public/models/people/<id>.glb：标准的 glTF，带骨架、表情变形和标准材质，Three.js 直接读。
用法：python tools/people/build.py [id …]   需要 numpy scipy numba scikit-image fast-simplification pillow"""
import os, sys, time
if len(sys.argv) != 2: os.environ.setdefault('NUMBA_NUM_THREADS', '1')            # 多人并行时每个进程只用一个核
import numpy as np
from multiprocessing import Pool

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../public/models/people'); sys.path.insert(0, HERE)
from sdf import add, field, grad, mesh, shade, unit
from glb import Glb, ORDER, S, lin


class Piece:
    """一块网格：形状、颜色、贴图坐标、挂在哪。hide=False 表示它不会挡住别的块（镜片、项链这类）"""
    def __init__(s, name, fn, box, h, tris, mat, rgb, uv=None, bone=None, twin=None, hide=True, trim=True, ao=True, weights=None): s.__dict__.update({k: v for k, v in locals().items() if k != 's'})


def near(q, p, m=0.09):
    """只算落在这一块包围盒附近的点，别处当作离得很远"""
    a, b = np.asarray(q.box[0]) - m, np.asarray(q.box[1]) + m; k = ((p > a) & (p < b)).all(1); d = np.full(len(p), m); d[k] = q.fn(p[k]) if k.any() else m; return d


def settle(a, v, f, others):
    """埋在别的块里面的点没有光照可言，用外面邻居的明暗补上，交界处才不会有黑刺"""
    hid = np.zeros(len(v), bool)
    for o in others: hid |= near(o, v) < 0.0004
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); w = (~hid).astype(float); a = a * w
    for _ in range(6): s, k = a * w * 4, w * 4; np.add.at(s, e[:, 0], a[e[:, 1]] * w[e[:, 1]]); np.add.at(k, e[:, 0], w[e[:, 1]]); n = np.where(k > 0, s / np.maximum(k, 1e-9), a); a = np.where(hid, n, a); w = np.where(hid & (k > 0), 1.0, w)
    return np.where(w > 0, a, 0.6)


def shaded(kind, rgb, ao):
    """把遮蔽直接乘进顶点颜色：皮肤的暗处偏红，头发缝里更深，布料均匀变暗。这样用标准材质就够了"""
    a = np.clip(ao, 0, 1)[:, None]; return lin(rgb) * (np.maximum(a, .02) ** np.array([.62, 1.05, 1.22]) if kind == 'skin' else .18 + .82 * a * a if kind == 'hair' else .30 + .70 * a)


def smooth(P, T): n = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(n, T[:, k], f) for k in range(3)]; return unit(n)


def visible(v, f, solid, upto=None):
    """去掉藏在别的块里面的三角形，返回留下的点和重新编号的三角形；upto 以后的点不算（口腔、牙齿本来就在里面）"""
    inside = np.zeros(len(v), bool); n = len(v) if upto is None else upto
    for o in solid: inside[:n] |= near(o, v[:n]) < -0.0035
    f = f[~inside[f].all(1)]; used, inv = np.unique(f, return_inverse=True); return used, inv.reshape(-1, 3)


def joint(who):
    """头和脖子融合成一体的形状。两块网格各自成形，但接缝附近的法线、明暗都按它来算，交界处就不显"""
    F = who['fig']; neck = next(q for q in who['pieces'] if q.name == 'skin').fn
    def f(p): d = F.head(p, False); k = np.flatnonzero(p[:, 1] < 1.09); d[k] = add(d[k], neck(p[k]), .035); return d
    return f


def heads(g, who, solid, world, M):
    """脸、眼球、睫毛"""
    from face import EYE, Face, MORPHS; from figure import HC, K; F, tone = who['fig'], who['tone']; face = Face(F, who['look']); part = face.assemble(tone); place, T, uv, n0 = part['head']; up = lambda q: HC + K * q; poses = {'blink': dict(blink=1.), 'smile': dict(smile=1.), 'open': dict(open_=1.25), 'shut': dict(open_=0.), 'lift': dict(lift=1.)}; P0 = up(place()); N0 = smooth(P0, T); sk = np.array([face.tag[i][0] == 'skin' for i in face.src]); ex = np.flatnonzero(sk); joined = joint(who); N0[ex] = unit(grad(joined, P0[ex], .0009))
    others = [o for o in solid if o.name != 'head']; ao = np.ones(len(P0)); ao[:n0] = settle(shade(world, joined, P0[:n0], N0[:n0]), P0[:n0], T[(T < n0).all(1)], others); eye = np.array([t[0] in ('eye', 'lip') for t in face.tag])[face.src]; ao[:n0][eye] = np.maximum(ao[:n0][eye], .80); col = np.vstack([shaded('skin', np.ones((n0, 3)), ao[:n0]), face.extra]); keep, f = visible(P0, T, others, n0)
    def deltas(fn, base, nrm, tri, sel):
        out = []
        for k in MORPHS:
            p = up(fn(**poses[k])); d = p - base
            if np.abs(d).max() < 1e-4: d = d * 0
            out.append((k, d[sel], (unit(nrm + smooth(p, tri) - smooth(base, tri)) - nrm)[sel] * (np.linalg.norm(d, axis=1)[sel, None] > 1e-6)))
        return out
    g.add('face', M['face'], P0[keep], f, N0[keep], col[keep], uv[keep], 'head', morph=deltas(place, P0, N0, T, keep)); lash, LT, LC = part['lash']; L0 = up(lash()); LN = np.tile([0., .35, .94], (len(L0), 1)); g.add('lash', M['lash'], L0, LT, LN, LC, None, 'head', morph=[(k, d, n * 0) for k, d, n in deltas(lash, L0, LN, LT, np.arange(len(L0)))])
    v, t, n, uv2 = face.ball(); [g.add(name, M['eye'], v, t, n, np.ones((len(v), 3)), uv2, 'head', at=up(face.E * [s, 1, 1])) for name, s in (('eyeL', 1), ('eyeR', -1))]; return face, len(f) + len(LT) + 2 * len(t)


def make(id):
    t0 = time.time(); from cast import CAST; from face import Face; who = CAST[id](); fig, pieces, mats = who['fig'], who['pieces'], who['mats']; sways = who.get('sway', []); more = [b for s in sways for b in s.bones]; J = fig.joints; extras = dict(who['extras']); order = ORDER + [n for n, _, _ in more]
    extras['springs'] = [dict(bones=n, end=[round(float(x), 5) for x in e], stiff=a, drag=b, grav=c, r=r) for s in sways for n, e, a, b, c, r in s.chains]; g = Glb(J, extras, more); f0 = Face(fig, who['look']); tex = {**who.get('tex', {}), 'face': f0.paint(who['tone']), 'iris': f0.iris()}; tx = {k: g.texture(v, k not in ('face', 'iris')) for k, v in tex.items()}
    M = {k: g.material(k, **{**m, **{t: tx[m[t]] for t in ('tex', 'nrm') if t in m}}) for k, m in mats.items()}; geo = {q.name: mesh(q.fn, *q.box, q.h, q.tris) for q in pieces if q.name != 'head'}
    solid = [q for q in pieces if q.hide and not q.twin]; world = field([(q.fn, q.box) for q in solid], (-.48, -.02, -.32), (.48, 1.47, .48)); face, total = heads(g, who, solid, world, M); rep = [f'face {total}']; batch = {}
    for q in pieces:
        if q.name == 'head': continue
        v, f = geo[q.name]
        if q.name == 'ears': f = f[(fig.head(v[f].mean(1), False) - fig.head(v[f].mean(1))) > .0003]; u, i = np.unique(f, return_inverse=True); v, f = v[u], i.reshape(-1, 3)
        if q.trim and not q.twin: u, f = visible(v, f, [o for o in solid if o is not q and not (q.name == 'ears' and o.name == 'head')]); v = v[u]
        if not len(f): continue
        own = joint(who) if q.name == 'skin' else q.fn; n = unit(grad(own, v, 0.0009)); ao = settle(shade(world if not q.twin else q.fn, own, v, n), v, f, [o for o in solid if o is not q and not q.twin and not (q.name == 'ears' and o.name == 'head')]) if q.ao else np.ones(len(v)); rgb = q.rgb(v, n) if callable(q.rgb) else np.tile(np.asarray(q.rgb, float), (len(v), 1)); uv = None
        if q.uv: r = q.uv(v, n, f); uv, (v, f, n, rgb, ao) = (r, (v, f, n, rgb, ao)) if not isinstance(r, tuple) else (r[0], (v[r[1]], r[2], n[r[1]], rgb[r[1]], ao[r[1]]))
        col = shaded(q.mat, rgb, ao); total += len(f) * (2 if q.twin else 1); rep.append(f'{q.name} {len(f)}')
        if q.twin: g.add(q.name, M[q.mat], v, f, n, col, uv, q.bone, twin=q.twin); continue
        w = np.zeros((len(v), len(order))); w[:, :len(ORDER)] = np.eye(len(ORDER))[ORDER.index(q.bone)] if q.bone else (q.weights or fig.weights)(v)
        for s in sways:
            if q.name in s.on: w = s.weights(v, order, w)
        batch.setdefault(q.mat, []).append((v, f, n, col, uv, w))
    for k, L in batch.items():                                              # 同一种材质的块并成一个网格，少几次绘制
        o = np.cumsum([0] + [len(x[0]) for x in L]); v, n, col, w = (np.vstack([x[i] for x in L]) for i in (0, 2, 3, 5)); f = np.vstack([x[1] + a for x, a in zip(L, o)]); uv = np.vstack([x[4] for x in L]) if L[0][4] is not None else None; one = np.flatnonzero((w > 1e-4).any(0)); g.add(k, M[k], v, f, n, col, uv, order[one[0]] if len(one) == 1 else None, None if len(one) == 1 else w)
    os.makedirs(OUT, exist_ok=True); size = g.save(os.path.join(OUT, id + '.glb')); print(f'{id}: {total} 面 {len(g.meshes)} 块 {size // 1024} KB {time.time() - t0:.0f}s  [' + ', '.join(rep) + ']', flush=True)


if __name__ == '__main__':
    from cast import CAST
    ids = sys.argv[1:] or list(CAST)
    if len(ids) == 1: make(ids[0])
    else:
        with Pool(4) as p: p.map(make, ids, 1)
