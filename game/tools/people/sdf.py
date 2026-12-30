"""有向距离场（SDF）小工具箱：用球、椭球、圆锥等基本形体融合出人物，再转成三角网格。
约定：长度用设计坐标（见 figure.py，0.001 = 设计稿 1 像素）；函数收 (N,3) 的点，返回到表面的距离，里面为负。"""
from functools import lru_cache
import numpy as np
from numba import njit, prange
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes
import fast_simplification

V3 = lambda *a: np.array(a, np.float64)


# —— 基本形体 ——
def ball(p, c, r):
    return np.linalg.norm(p - np.asarray(c, float), axis=1) - r


def egg(p, c, r, rot=None):
    """椭球；rot 是 3×3 旋转矩阵（列为自身三轴）"""
    q = p - np.asarray(c, float); r = np.asarray(r, float)
    if rot is not None: q = q @ rot
    k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
    return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -r.min())


def rod(p, a, b, ra, rb=None):
    """两头粗细可以不同的圆棒"""
    a, b = np.asarray(a, float), np.asarray(b, float); rb = ra if rb is None else rb
    ab = b - a; t = np.clip((p - a) @ ab / max(ab @ ab, 1e-12), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)


def slab(p, c, h, r=0.0, rot=None):
    """圆角方块，h 为半边长"""
    q = p - np.asarray(c, float)
    if rot is not None: q = q @ rot
    q = np.abs(q) - (np.asarray(h, float) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r


def ring(p, c, axis, R, r):
    """圆环"""
    q = p - np.asarray(c, float); n = np.asarray(axis, float); n = n / np.linalg.norm(n); h = q @ n
    return np.hypot(np.linalg.norm(q - h[:, None] * n, axis=1) - R, h) - r


def bun(p, c, rx, up, down, front, back, n=2.3, m=2.0):
    """圆鼓鼓的团子：左右对称，上下、前后的半径各写各的；n、m 越大，横截面、侧面越方；n 写成 (前, 后)、m 写成 (上, 下) 就两头不同"""
    q = p - np.asarray(c, float); m = np.where(q[:, 1] > 0, *m) if isinstance(m, tuple) else m; n = np.where(q[:, 2] > 0, *n) if isinstance(n, tuple) else n; x, y, z = np.abs(q[:, 0]) / rx, np.abs(q[:, 1]) / np.where(q[:, 1] > 0, up, down), np.abs(q[:, 2]) / np.where(q[:, 2] > 0, front, back); e = 1e-9
    h = (x ** n + z ** n) ** (1 / n) + e; f = (h ** m + y ** m) ** (1 / m) + e; a = (h / f) ** (m - 1); g = np.sqrt((a * (x / h) ** (n - 1) / rx) ** 2 + (a * (z / h) ** (n - 1) / np.where(q[:, 2] > 0, front, back)) ** 2 + ((y / f) ** (m - 1) / np.where(q[:, 1] > 0, up, down)) ** 2)
    return (f - 1) / np.maximum(g, 1e-6)


def loft(p, rows, n=2.2):
    """横截面一层层叠起来的筒：rows 是从上到下的 [(高度, 半宽, 前沿, 后沿)…]，中间平滑过渡；上下不封口"""
    y, I = _loft(tuple(map(tuple, rows))); t = np.clip(p[:, 1], y[0], y[-1]); W, C, D, w1, d1 = I(t).T; x, z = np.abs(p[:, 0]) / W, np.abs(p[:, 2] - C) / D; h = (x ** n + z ** n) ** (1 / n) + 1e-9
    g = np.hypot((x / h) ** (n - 1) / W, (z / h) ** (n - 1) / D); s = np.hypot(w1 * x, d1 * z); return (h - 1) / np.maximum(g, 1e-6) / np.sqrt(1 + s * s)


@lru_cache(256)
def _loft(rows):
    """把一叠横截面预先插好值：每个高度上的半宽、中线、半厚，和半宽、半厚的变化率"""
    y, w, f, b = np.array(rows, float)[::-1].T; I = [PchipInterpolator(y, v) for v in (w, (f + b) / 2, (f - b) / 2)]; k = np.linspace(y[0], y[-1], 400); T = np.column_stack([*[i(k) for i in I], I[0].derivative()(k), I[2].derivative()(k)]); step = (y[-1] - y[0]) / 399
    def at(t): u = (t - y[0]) / step; i = np.clip(u.astype(int), 0, 398); return T[i] + (T[i + 1] - T[i]) * (u - i)[:, None]
    return y, at


# —— 融合 ——
def add(a, b, k=0.0):
    """并集；k 是接缝处的圆滑程度"""
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6


def cut(a, b, k=0.0): return -add(-a, b, k)
def both(a, b, k=0.0): return -add(-a, -b, k)
def rise(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bump(x, c, w): return np.exp(-((x - c) / w) ** 2)


def rot(axis, deg):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


# —— 发丝：许多条粗细渐变、截面扁圆的弯条 ——
@njit(parallel=True, fastmath=True, cache=True)
def _cells(C, A, B, R, reach, start, items, fill):
    """每个小格附近有哪些发束段：先数个数，再填表"""
    for i in prange(C.shape[0]):
        m = 1e9; D = np.empty(A.shape[0])
        for j in range(A.shape[0]):
            dx = B[j, 0] - A[j, 0]; dy = B[j, 1] - A[j, 1]; dz = B[j, 2] - A[j, 2]; px = C[i, 0] - A[j, 0]; py = C[i, 1] - A[j, 1]; pz = C[i, 2] - A[j, 2]
            t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz); t = 0.0 if t < 0 else 1.0 if t > 1 else t; D[j] = np.sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2) - R[j]; m = min(m, D[j])
        n = 0
        for j in range(A.shape[0]):
            if D[j] <= m + reach:
                if fill: items[start[i] + n] = j
                n += 1
        if not fill: start[i] = n


@njit(parallel=True, fastmath=True, cache=True)
def _locks(P, A, B, N, W, H, k, D, I, lo, cell, dim, start, items):
    for i in prange(P.shape[0]):
        x, y, z = P[i]; best = 1e9; sm = 1e9; bi = -1; a = min(max(int((x - lo[0]) / cell), 0), dim[0] - 1); b = min(max(int((y - lo[1]) / cell), 0), dim[1] - 1); c = min(max(int((z - lo[2]) / cell), 0), dim[2] - 1); q0 = (a * dim[1] + b) * dim[2] + c
        for u in range(start[q0], start[q0 + 1]):
            j = items[u]; ax, ay, az = A[j]; dx = B[j, 0] - ax; dy = B[j, 1] - ay; dz = B[j, 2] - az
            px = x - ax; py = y - ay; pz = z - az; L = dx * dx + dy * dy + dz * dz
            t = (px * dx + py * dy + pz * dz) / L; t = 0.0 if t < 0 else 1.0 if t > 1 else t
            w = W[j, 0] + (W[j, 1] - W[j, 0]) * t; h = H[j, 0] + (H[j, 1] - H[j, 0]) * t
            px -= dx * t; py -= dy * t; pz -= dz * t; r2 = px * px + py * py + pz * pz
            n = px * N[j, 0] + py * N[j, 1] + pz * N[j, 2]; s2 = max(r2 - n * n, 0.0); m = min(w, h)
            e = np.sqrt(n * n / (h * h) + s2 / (w * w)); d = (e - 1.0) * m
            if e > 1.0: d = max(d, np.sqrt(r2) - max(w, h))
            if d < best: best = d; bi = j
            q = max(k - abs(sm - d), 0.0) / k if k > 0 else 0.0
            sm = min(sm, d) - q * q * k * 0.25
        D[i] = sm; I[i] = bi


class Locks:
    """一头头发。每条发束是 (点列, 宽, 厚, 法线)；seg 之后可查询某点离哪条发束最近、在发束上的位置"""
    def __init__(self, strands, k=0.004):
        A, B, N, W, H, S, T = [], [], [], [], [], [], []
        for s, (pts, w, h, nrm) in enumerate(strands):
            pts = np.asarray(pts, float); n = len(pts); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
            for i in range(n - 1):
                A.append(pts[i]); B.append(pts[i + 1]); tg = unit(pts[i + 1] - pts[i]); m = nrm[i] + nrm[i + 1]; m = m - tg * (m @ tg); N.append(unit(m)); W.append((w[i], w[i + 1])); H.append((h[i], h[i + 1])); S.append(s); T.append((d[i], d[i + 1]))
        self.A, self.B, self.N, self.W, self.H, self.T = (np.array(x, np.float64) for x in (A, B, N, W, H, T)); self.S = np.array(S); self.k = k
        c = .010; R = np.maximum(self.W.max(1), self.H.max(1)); lo = np.minimum(self.A, self.B).min(0) - .03; hi = np.maximum(self.A, self.B).max(0) + .03; dim = np.ceil((hi - lo) / c).astype(np.int64); C = lo + (np.stack(np.meshgrid(*[np.arange(n) for n in dim], indexing='ij'), -1).reshape(-1, 3) + 0.5) * c
        n = np.zeros(len(C), np.int64); reach = c * 1.7321 + k + .0024; _cells(C, self.A, self.B, R, reach, n, np.zeros(1, np.int32), False); st = np.r_[0, np.cumsum(n)]; items = np.empty(st[-1], np.int32); _cells(C, self.A, self.B, R, reach, st, items, True); self.grid = (lo, c, dim, st, items)

    def query(self, p):
        D = np.empty(len(p)); I = np.empty(len(p), np.int64); _locks(np.ascontiguousarray(p, np.float64), self.A, self.B, self.N, self.W, self.H, self.k, D, I, *self.grid); return D, I

    def __call__(self, p): return self.query(p)[0]

    def along(self, p): return unit((self.B - self.A)[self.query(p)[1]])   # 发丝的走向

    def coord(self, p, seg):
        """(横向米数, 纵向米数)，相对指定的那一段发束"""
        a, b = self.A[seg], self.B[seg]; ab = b - a; L = np.einsum('ij,ij->i', ab, ab); t = np.clip(np.einsum('ij,ij->i', p - a, ab) / L, 0, 1)
        side = np.cross(unit(ab), self.N[seg]); u = np.einsum('ij,ij->i', p - a - ab * t[:, None], side); return u, self.T[seg, 0] + (self.T[seg, 1] - self.T[seg, 0]) * t


# —— 表面 → 网格 ——
def blend(v, f, a, turns):
    """同一个位置的点算一个点，跟邻居匀几遍"""
    _, k = np.unique(np.round(v, 6), axis=0, return_inverse=True); k = k.ravel(); T = k[f]; e = np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); m = k.max() + 1; c = np.bincount(k, a, m) / np.bincount(k, minlength=m); w = 1 + np.bincount(e[:, 0], minlength=m)
    for _ in range(turns): c = (c + np.bincount(e[:, 0], c[e[:, 1]], m)) / w
    return c[k]


def grad(fn, p, e=.0007):
    g = np.empty_like(p)
    for i in range(3): o = np.zeros(3); o[i] = e; g[:, i] = fn(p + o) - fn(p - o)
    return g / (2 * e)


def mesh(fn, lo, hi, h, tris=None, slack=1.7, B=8):
    """只在表面附近细算：先按 B 格一块粗看，远离表面的块直接填常数"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); nb = np.ceil((hi - lo) / (h * B)).astype(int); n = nb * B + 1
    ix = np.stack(np.meshgrid(*[np.arange(k) for k in nb], indexing='ij'), -1).reshape(-1, 3); mid = lo + (ix + 0.5) * B * h; d = fn(mid)
    vol = np.repeat(np.repeat(np.repeat(d.reshape(nb).astype(np.float32), B, 0), B, 1), B, 2); vol = np.pad(vol, ((0, 1),) * 3, mode='edge'); near = np.where(np.abs(d) < B * h * 0.866 * slack)[0]
    o = np.stack(np.meshgrid(*[np.arange(B + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for i in range(0, len(near), 1500):
        c = (ix[near[i:i + 1500], None] * B + o[None]).reshape(-1, 3); vol[c[:, 0], c[:, 1], c[:, 2]] = fn(lo + c * h)
    v, f, _, _ = marching_cubes(vol, 0.0); v = lo + v * h; f = f[:, ::-1] if _flip(v, f, fn) else f
    if tris and len(f) > tris: v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=tris, agg=3); v = v.astype(np.float64)
    for _ in range(3): g = grad(fn, v); v = v - np.clip(fn(v), -h, h)[:, None] * g / np.maximum((g * g).sum(1), 0.2)[:, None]
    return clean(v, np.asarray(f, np.int64))


def _flip(v, f, fn):
    s = f[:: max(1, len(f) // 400)]; a, b, c = v[s[:, 0]], v[s[:, 1]], v[s[:, 2]]; n = unit(np.cross(b - a, c - a)); m = (a + b + c) / 3; return (fn(m + n * .0006) - fn(m - n * .0006)).mean() < 0


def clean(v, f):
    """去掉退化三角形和没用到的点"""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; f = f[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10]; used, inv = np.unique(f, return_inverse=True); return v[used], inv.reshape(-1, 3)


def field(fns, lo, hi, h=.0060, far=.053):
    """把全身合成一个粗网格，算遮蔽时直接插值，快很多。fns 是 [(函数, 包围盒)…]"""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1; V = np.full(n, far, np.float32)
    for fn, (a, b) in fns:
        i0 = np.clip(np.floor((np.asarray(a) - far * .6 - lo) / h).astype(int), 0, n - 1); i1 = np.clip(np.ceil((np.asarray(b) + far * .6 - lo) / h).astype(int), 0, n - 1) + 1; ix = np.stack(np.meshgrid(*[np.arange(u, v) for u, v in zip(i0, i1)], indexing='ij'), -1).reshape(-1, 3); d = np.concatenate([fn(lo + ix[k:k + 200000] * h) for k in range(0, len(ix), 200000)]); s = tuple(slice(u, v) for u, v in zip(i0, i1)); V[s] = np.minimum(V[s], d.reshape(i1 - i0))
    return lambda p: map_coordinates(V, ((p - lo) / h).T, order=1, mode='nearest')


def shade(world, own, p, n, reach=.050, dirs=24):
    """环境遮蔽：从表面往外看，被挡住越多越暗。world 是全身合起来的距离，own 是自己这一块的精确距离（看近处的褶缝）"""
    k = np.arange(dirs) + 0.5; ph = np.arccos(1 - k / dirs); th = np.pi * (1 + 5 ** 0.5) * k; L = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)
    up = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]]); x = unit(np.cross(up, n)); y = np.cross(n, x); s, ws = np.zeros(len(p)), 0
    for a, b, c in L:
        d = x * a + y * b + n * c; vis = np.clip(0.5 + own(p + n * .0006 + d * .0053) / .0033, 0, 1)
        for t in (.0165, .0310, reach): vis = np.minimum(vis, np.clip(0.55 + world(p + n * .0024 + d * t) / (t * 0.62), 0, 1))
        s += vis * (0.25 + c); ws += 0.25 + c
    return s / ws
