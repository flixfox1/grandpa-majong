"""把 cast.py 里的人物做成 public/models/people/<id>.glb：标准的 glTF，带骨架、表情变形和标准材质，Three.js 直接读。
用法：python tools/people/build.py [id …]   需要 numpy scipy numba scikit-image fast-simplification pillow
      python tools/people/build.py --stand 目录 [id …]   另外做一份站着的，和设计稿对照用，不进游戏"""
import os, sys, time
if len(sys.argv) != 2: os.environ.setdefault('NUMBA_NUM_THREADS', '1')            # 多人并行时每个进程只用一个核
import numpy as np
from multiprocessing import Pool
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../public/models/people'); sys.path.insert(0, HERE)
from sdf import add, field, grad, mesh, rise, shade, unit
from glb import Glb, ORDER, lin
from figure import mir


class Piece:
    """一块网格：形状、颜色、贴图坐标、挂在哪。fn 是距离场；geo 给了就直接用现成的网格（头发）。hide=False 表示它不会挡住别的块（镜片、项链这类），limb 表示它跟着手臂走，blend 是明暗跟邻居匀几遍；trim 是藏在别的块里面的要不要删掉，写成数字就是藏得比这还深的才删（松松的袖子里要多留一截胳膊）"""
    def __init__(s, name, fn, box, h, tris, mat, rgb, uv=None, bone=None, twin=None, hide=True, trim=True, ao=True, weights=None, geo=None, limb=False, blend=0): s.__dict__.update({k: v for k, v in locals().items() if k != 's'})


def near(q, p, m=.053):
    """只算落在这一块包围盒附近的点，别处当作离得很远"""
    a, b = np.asarray(q.box[0]) - m, np.asarray(q.box[1]) + m; k = ((p > a) & (p < b)).all(1); d = np.full(len(p), m); d[k] = q.fn(p[k]) if k.any() else m; return d


def settle(a, v, f, others):
    """埋在别的块里面的点没有光照可言，用外面邻居的明暗补上，交界处才不会有黑刺"""
    hid = np.zeros(len(v), bool)
    for o in others: hid |= near(o, v) < .00025
    e = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); w = (~hid).astype(float); a = a * w
    for _ in range(6): s, k = a * w * 4, w * 4; np.add.at(s, e[:, 0], a[e[:, 1]] * w[e[:, 1]]); np.add.at(k, e[:, 0], w[e[:, 1]]); n = np.where(k > 0, s / np.maximum(k, 1e-9), a); a = np.where(hid, n, a); w = np.where(hid & (k > 0), 1.0, w)
    return np.where(w > 0, a, 0.6)


def blend(v, f, a, turns):
    """同一个位置的点算一个点，跟邻居匀几遍"""
    _, k = np.unique(np.round(v, 6), axis=0, return_inverse=True); k = k.ravel(); T = k[f]; e = np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); m = k.max() + 1; c = np.bincount(k, a, m) / np.bincount(k, minlength=m); w = 1 + np.bincount(e[:, 0], minlength=m)
    for _ in range(turns): c = (c + np.bincount(e[:, 0], c[e[:, 1]], m)) / w
    return c[k]


def shaded(kind, rgb, ao):
    """把遮蔽直接乘进顶点颜色：皮肤的暗处偏红，头发缝里更深（白发浅一些），布料均匀变暗。这样用标准材质就够了"""
    a = np.clip(ao, 0, 1)[:, None]; return lin(rgb) * (np.maximum(a, .50) ** np.array([.30, .56, .68]) if kind == 'skin' else (lambda l: l + (1 - l) * a ** (2 - l * 1.8))(.22 + 1.25 * np.clip(rgb.mean(1, keepdims=True) - .3, 0, .6)) if kind == 'hair' else .30 + .70 * a)


def smooth(P, T): n = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(n, T[:, k], f) for k in range(3)]; return unit(n)


def hides(q, o, F):
    """o 能不能把 q 盖住。手臂会抬起来，所以手臂盖不住衣身（肩头那一小团除外，怎么转都在里面），衣身也只盖得住袖子里不跟着手臂走的那一头"""
    if q.limb == o.limb: return o
    arm = lambda p: F.weights(p, q.limb)[:, 5:].sum(1); open_ = (lambda p: arm(p) > .22) if q.limb else (lambda p: (np.linalg.norm(p * [-1, 1, 1] * np.where(p[:, :1] < 0, -1, 1) - F.S, axis=1) > .026) & (arm(p) < .80))
    r = Piece(o.name, lambda p: np.where(open_(p), .05, o.fn(p)), o.box, 0, 0, None, None); return r


GRID = np.array([(i, j, 5 - i - j) for i in range(6) for j in range(6 - i) if max(i, j, 5 - i - j) < 5]) / 5           # 三角形里面和边上的取样点


def visible(v, f, solid, upto=None, deep=.0021):
    """去掉藏在别的块里面的三角形，返回留下的点和重新编号的三角形；upto 以后的点不算（口腔、牙齿本来就在里面）"""
    inside = np.zeros(len(v), bool); n = len(v) if upto is None else upto
    for o in solid: inside[:n] |= near(o, v[:n]) < -deep
    k = np.flatnonzero(inside[f].all(1)); m = len(GRID); c = np.einsum('ij,njk->nik', GRID, v[f[k]]).reshape(-1, 3); mid = np.zeros(len(c), bool)                    # 三个角都埋住了，中间各处也埋住才算看不见（细长的面两头埋住、中间露着，删掉就会漏出一道缝）
    for o in solid: mid |= near(o, c) < -deep * .5
    f = np.delete(f, k[mid.reshape(-1, m).all(1)], 0); used, inv = np.unique(f, return_inverse=True); return used, inv.reshape(-1, 3)


def joint(who, ears=True):
    """头、耳朵和脖子融合成一体的形状。几块网格各自成形，但接缝附近的法线、明暗都按它来算，交界处就不显"""
    F = who['fig']; neck = next(q for q in who['pieces'] if q.name == 'skin').fn; ears = ears and any(q.name == 'ears' for q in who['pieces'])
    def f(p): d = F.head(p, ears); k = np.flatnonzero(p[:, 1] < -.075); d[k] = add(d[k], neck(p[k]), .016); return d
    return f


def heads(g, who, solid, world, M):
    """脸、眼球、睫毛"""
    from face import Face, MORPHS; F, tone = who['fig'], who['tone']; face = Face(F, who['look']); part = face.assemble(tone); place, T, uv, n0 = part['head']; mo = face.mo; poses = {'blink': dict(blink=1.), 'smile': dict(smile=1.), 'open': dict(open_=max(1.25, mo * 1.1)), 'shut': dict(open_=0.), 'lift': dict(lift=1.)}; P0 = place(); N0 = smooth(P0, T); sk = np.array([face.tag[i][0] == 'skin' for i in face.src]); ex = np.flatnonzero(sk); joined = joint(who); N0[ex] = unit(np.where((F.head(P0[ex]) < -.0004)[:, None], grad(joint(who, False), P0[ex], .0006), grad(joined, P0[ex], .0006)))
    others = [o for o in solid if o.name != 'head'] + [Piece('ears', lambda p: F.head(p) + .0008, q.box, 0, 0, None, None) for q in who['pieces'] if q.name == 'ears']; ao = np.ones(len(P0));          # 埋在耳朵底下的点也算看不见，不然暗的会漫到脸颊上
    ft = T[(T < n0).all(1)]; ao[:n0] = blend(P0[:n0], ft, settle(shade(world, joined, P0[:n0], N0[:n0]), P0[:n0], ft, others), 2); eye = np.array([t[0] in ('eye', 'lip') for t in face.tag])[face.src]; ao[:n0][eye] = np.maximum(ao[:n0][eye], .82); ao[:n0] = np.maximum(ao[:n0], .82 * (1 - rise(F.ears(mir(P0[:n0])), .004, .018)) * any(q.name == 'ears' for q in who['pieces'])); col = np.vstack([shaded('skin', np.ones((n0, 3)), ao[:n0]), face.extra]); keep, f = visible(P0, T, others, n0); out = F.head(P0[:n0]) > -.0004; who['cheek'] = (cKDTree(P0[:n0][out]), ao[:n0][out])
    def deltas(fn, base, nrm, tri, sel):
        out = []
        for k in MORPHS:
            p = fn(**poses[k]); d = p - base
            if np.abs(d).max() < 6e-5: d = d * 0
            out.append((k, d[sel], (unit(nrm + smooth(p, tri) - smooth(base, tri)) - nrm)[sel] * (np.linalg.norm(d, axis=1)[sel, None] > 6e-7)))
        return out
    g.add('face', M['face'], P0[keep], f, N0[keep], col[keep], uv[keep], 'head', morph=deltas(place, P0, N0, T, keep)); lash, LT, LC = part['lash']; L0 = lash(); LN = np.tile([0., .35, .94], (len(L0), 1)); g.add('lash', M['lash'], L0, LT, LN, LC, None, 'head', morph=[(k, d, n * 0) for k, d, n in deltas(lash, L0, LN, LT, np.arange(len(L0)))])
    for name, s in (('eyeL', 1), ('eyeR', -1)): v, t, n, uv2 = face.ball(s); g.add(name, M['eye'], v, t, n, np.ones((len(v), 3)), uv2, 'head', at=face.E * [s, 1, 1])
    return face, len(f) + len(LT) + 2 * len(t)


def make(id, out=OUT, stand=False):
    t0 = time.time(); from cast import CAST; from face import Face; import fabric; who = CAST[id](stand); fig, pieces, mats = who['fig'], who['pieces'], who['mats']; sways = who.get('sway', []); more = [b for s in sways for b in s.bones]; extras = dict(who['extras']); order = ORDER + [n for n, _, _ in more]
    extras['springs'] = [dict(bones=n, end=e, stiff=a, drag=b, grav=c, r=r) for s in sways for n, e, a, b, c, r in s.chains]; g = Glb(fig.joints, extras, more); f0 = Face(fig, who['look']); tex = {**who.get('tex', {}), 'face': f0.paint(who['tone']), 'iris': f0.iris()}
    k = mats['hair'].get('tex') if any(q.mat == 'hair' for q in pieces) else None; tex.update(zip((k, k + '_n'), getattr(fabric, k)()) if k else ())
    tx = {k: g.texture(v, k not in ('face', 'iris')) for k, v in tex.items()}; M = {k: g.material(k, **{**m, **{t: tx[m[t]] for t in ('tex', 'nrm') if t in m}}) for k, m in mats.items() if k in ('face', 'eye', 'lash') or any(q.mat == k for q in pieces)}; geo = {q.name: q.geo() if q.geo else mesh(q.fn, *q.box, q.h, q.tris) for q in pieces if q.name != 'head'}
    solid = [q for q in pieces if q.hide and not q.twin]; around = lambda L: field([(q.fn, q.box) for q in L], (-.29, -.52, -.24), (.29, .20, .30)); world = around(solid); apart = {k: around([q for q in solid if q.limb == k]) for k in (True, False)}; face, total = heads(g, who, solid, world, M); rep = [f'face {total}']; batch = {}
    for q in pieces:
        if q.name == 'head': continue
        nrm = rgb = uv = None; v, f = geo[q.name][:2]
        if q.geo: nrm, rgb, uv = geo[q.name][2:]
        if q.name == 'ears': k = (fig.head(v, False) - fig.head(v)) > .00004; f = f[k[f].any(1)]; u, i = np.unique(f, return_inverse=True); v, f = v[u], i.reshape(-1, 3)
        if q.trim and not q.twin:                                           # 头会转、头发会飘，所以头上的东西和身上的东西互相不删（脖子伸进头里的那一截除外），不然一动就露出破口
            u, f = visible(v, f, [hides(q, o, fig) for o in solid if o is not q and not (q.name == 'ears' and o.name == 'head') and (o.name == 'head' or (q.bone == 'head') == (o.bone == 'head'))], deep=.0060 if q.name == 'ears' else q.trim if q.trim is not True else .0021); v = v[u]
            if q.geo: nrm, rgb, uv = nrm[u], rgb[u], uv[u]
        if not len(f): continue
        own = joint(who) if q.name == 'skin' else q.fn; n = unit(grad(own, v, .0006)) if nrm is None else nrm; dim = shade(world if not q.twin else q.fn, own, v, n); dim = dim if q.twin or q.bone else .4 * dim + .6 * shade(apart[q.limb], own, v, n); ao = settle(dim, v, f, [o for o in solid if o is not q and not q.twin and not (q.name == 'ears' and o.name == 'head')]) if q.ao else np.ones(len(v))
        if q.name == 'ears': k = rise(fig.head(v, False) - fig.head(v), .0002, .0022); T, a = who['cheek']; ao = ao * k + a[T.query(v)[1]] * (1 - k)          # 耳朵的边缘接着脸颊的明暗
        if q.blend: ao = blend(v, f, ao, q.blend)
        if rgb is None: rgb = q.rgb(v, n) if callable(q.rgb) else np.tile(np.asarray(q.rgb, float), (len(v), 1))
        if q.uv: r = q.uv(v, n, f); uv, (v, f, n, rgb, ao) = (r, (v, f, n, rgb, ao)) if not isinstance(r, tuple) else (r[0], (v[r[1]], r[2], n[r[1]], rgb[r[1]], ao[r[1]]))
        col = shaded(q.mat, rgb, ao); total += len(f) * (2 if q.twin else 1); rep.append(f'{q.name} {len(f)}')
        if q.twin: g.add(q.name, M[q.mat], v, f, n, col, uv, q.bone, twin=q.twin); continue
        w = np.zeros((len(v), len(order))); w[:, :len(ORDER)] = np.eye(len(ORDER))[ORDER.index(q.bone)] if q.bone else (q.weights or fig.weights)(v)
        for s in sways:
            if q.name in s.on: w = s.weights(v, order, w)
        batch.setdefault(q.mat, []).append((v, f, n, col, uv, w))
    for k, L in batch.items():                                              # 同一种材质的块并成一个网格，少几次绘制
        o = np.cumsum([0] + [len(x[0]) for x in L]); v, n, col, w = (np.vstack([x[i] for x in L]) for i in (0, 2, 3, 5)); f = np.vstack([x[1] + a for x, a in zip(L, o)]); uv = np.vstack([np.zeros((len(x[0]), 2)) if x[4] is None else x[4] for x in L]) if any(x[4] is not None for x in L) else None; one = np.flatnonzero((w > 1e-4).any(0)); g.add(k, M[k], v, f, n, col, uv, order[one[0]] if len(one) == 1 else None, None if len(one) == 1 else w)
    os.makedirs(out, exist_ok=True); size = g.save(os.path.join(out, id + '.glb')); print(f'{id}: {total} 面 {len(g.meshes)} 块 {size // 1024} KB {time.time() - t0:.0f}s  [' + ', '.join(rep) + ']', flush=True)


if __name__ == '__main__':
    from cast import CAST
    a = sys.argv[1:]; how = (OUT, False)
    if a[:1] == ['--stand']: how, a = (a[1], True), a[2:]
    ids = a or list(CAST)
    if len(ids) == 1: make(ids[0], *how)
    else:
        with Pool(4) as p: p.starmap(make, [(i, *how) for i in ids], 1)
