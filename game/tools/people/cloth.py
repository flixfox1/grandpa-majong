"""衣服和配饰。衣服是在身体外面加厚一层，再开领口、门襟；边缘用一圈滚边收口，既好看又不会有锯齿。"""
import numpy as np
from scipy.spatial import cKDTree
from sdf import V3, add, ball, both, cut, egg, grad, ring, rise, rod, rot, slab, unit
from figure import HC, K, mir, rel

def hem(a, b, r): return np.hypot(a, b) - r                              # 两个面的交线上套一根圆边


def open_with(shell, hole, r=0.0042, k=0.003):
    """在 shell 上开一个 hole 形状的口，并沿口子滚边"""
    d = cut(shell, hole, k); return add(d, hem(shell + r * 0.35, hole, r), 0.0025) if r else d


def right(p): q = p.copy(); q[:, 0] = -np.abs(q[:, 0]); return q


def sleeve_end(F, p, at, r=0.13):
    """袖口的位置：沿手臂 at 处的截面（正的一侧要剪掉）"""
    q = right(p); a, b, t = (F.S, F.E, at) if at <= 1 else (F.E, F.W, at - 1); n = unit(b - a); c = a + (b - a) * t; return np.where(np.linalg.norm(q - c, axis=1) < r, (q - c) @ n, -1.0)


def arm_polar(F, p):
    """上臂上的位置：(沿肩到肘 0..1, 绕手臂的角度)"""
    q = right(p); n = unit(F.E - F.S); e = q - F.S; t = e @ n / np.linalg.norm(F.E - F.S); u = unit(np.cross(n, V3(0, 0, 1))); return t, np.arctan2(e @ u, e @ np.cross(n, u))


def garment(F, p, t, sleeves=1.0, bottom=0.50, puff=0.0, cuff=0.004, wide=0.004, k=0.030, arms=True, ripple=0.0, lap=0.0):
    """一件上衣：身体加厚 t，袖长 sleeves（0 就是无袖），下摆高度 bottom；lap 是坐着时前摆搭到大腿的哪里（z），0 就不搭"""
    b = bottom - p[:, 1]; d = F.torso(p, t); d = add(both(d, b, 0.006), hem(d + 0.001, b, 0.0045), 0.003) if bottom > 0.45 else d
    if lap: h = np.maximum(b, (p[:, 2] - lap) * .91 - (p[:, 1] - .60) * .42); f = F.legs(p, .014); d = add(d, add(both(f, h, .006), hem(f + .001, h, .0045), .003), .012)          # 比裤子厚一层，边缘收得干干净净，不和裤子贴着打架
    if not sleeves: return d
    a = F.arm(p, t, min(sleeves + 0.35, 2.05) if not puff else sleeves, wide, puff); e = sleeve_end(F, p, sleeves)
    if ripple: s, g = arm_polar(F, p); a = a + ripple * np.sin(g * 13 + 3 * np.sin(g * 2 + 1)) * (np.exp(-((s - .02) / .16) ** 2) + np.exp(-((s - sleeves) / .14) ** 2))
    a = open_with(a, -e, cuff) if cuff else cut(a, -e, 0.004); return add(d, a, k)


def stand(F, p, r=0.012, h=0.020, t=0.0045, gap=0.010, y0=0.966, tilt=0.16, flare=0.10):
    """立领：绕着脖子的一圈，前面留 gap 的口"""
    n = F.neckline(p); y = p[:, 1] - y0 + tilt * (p[:, 2] + .05); lean = r + flare * np.clip(y + h, 0, 1); c = np.maximum(np.abs(n - lean) - t, np.abs(y) - h); c = add(c, hem(n - lean, y - h, t * 1.2), .002); return cut(c, np.where(p[:, 2] > 0, gap + .25 * np.clip(y + h, 0, 1) - np.abs(p[:, 0]), -1.0), .004)


def hug(fn, x, y, z=0.34):
    """从正前方看过去，(x, y) 处落在 fn 表面上的点"""
    p = np.column_stack([np.broadcast_to(np.asarray(x, float), np.broadcast(x, y).shape), np.broadcast_to(np.asarray(y, float), np.broadcast(x, y).shape), np.full(np.broadcast(x, y).shape, z)]).astype(float)
    for _ in range(60): p[:, 2] -= np.clip(fn(p), -.02, .05) * .8
    return p


def poly(x, y, pts, r=0.0):
    """凸多边形的有向距离（逆时针）"""
    P = np.asarray(pts, float); d = np.full(len(x), -1e3)
    for a, b in zip(P, np.roll(P, -1, 0)): e = b - a; n = V3(e[1], -e[0], 0)[:2] / np.hypot(*e); d = np.maximum(d, (x - a[0]) * n[0] + (y - a[1]) * n[1])
    return d - r


def patch(fn, mask, off=0.004, th=0.003, front=True):
    """贴在 fn 表面上的一片布（领子、口袋、领带），mask 是平面形状"""
    def f(p): d = both(np.abs(fn(p) - off) - th, mask(p), .003); return np.maximum(d, -p[:, 2] - .02) if front else d
    return f


def dots(P, r):
    """一串圆珠；r 可以每颗不同"""
    T = cKDTree(P); r = np.broadcast_to(r, (len(P),))
    def f(p): d, i = T.query(p, k=min(3, len(P))); return (d - r[i]).min(1) if d.ndim > 1 else d - r[i]
    return f


def cord(P, r):
    """沿折线的一根绳子"""
    P = np.asarray(P, float); T = cKDTree(P)
    def f(p):
        d, i = T.query(p); o = d
        for j in (np.maximum(i - 1, 0), np.minimum(i + 1, len(P) - 1)): a, b = P[i], P[j]; e = b - a; t = np.clip(np.einsum('ij,ij->i', p - a, e) / np.maximum(np.einsum('ij,ij->i', e, e), 1e-12), 0, 1); o = np.minimum(o, np.linalg.norm(p - a - e * t[:, None], axis=1))
        return o - r
    return f


def loop(fn, drop=0.05, r=0.078, lift=0.004, n=120, y0=0.958, span=150, sharp=1.0):
    """绕颈一圈、垂在胸前的项链路径，贴着 fn"""
    a = np.radians(np.linspace(-span, span, n)); c = np.clip(np.cos(a), 0, 1) ** sharp; P = np.column_stack([np.sin(a) * r, y0 + .012 * np.cos(a + np.pi) - drop * c, np.cos(a) * r - .035])
    for i in range(40):
        for _ in range(3): P[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:]) * .25
        d = fn(P) - lift; P = P - unit(grad(fn, P)) * np.where(d < 0, d, d * .35)[:, None]                                        # 被顶出来的地方贴住，悬空的地方慢慢落下
    return P


def spaced(P, gap): s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; t = np.arange(gap / 2, s[-1], gap); return np.column_stack([np.interp(t, s, P[:, k]) for k in range(3)])


def glasses(eye, w, h, r, z=0.128, drop=0.0, round_=2.6, bridge=0.0030, arms=True, brow=0.0):
    """镜框。eye 是镜片中心离中线的距离；w h 半宽半高；r 框的粗细；round_ 越大越方；brow 上沿加粗"""
    def flat(q): x = q[:, 0] - eye; y = q[:, 1] - drop; e = (np.abs(x / w) ** round_ + np.abs(y / h) ** round_) ** (1 / round_); return (e - 1) * min(w, h) * (0.62 + 0.38 * np.clip(np.abs(y) / h, 0, 1)), x, y
    def bend(q): return z - 3.0 * np.clip(q[:, 0] - 0.030, 0, 1) ** 2                                  # 镜框顺着脸往后弯一点
    def frame(p):
        q = mir(rel(p)); e, x, y = flat(q); d = np.hypot(e, q[:, 2] - bend(q)) - r - brow * rise(y, 0, h); d = add(d, rod(q, (0, drop + h * 0.30, z + 0.0015), (eye - w * 0.96, drop + h * 0.20, z), bridge), 0.002)
        if arms: zz = bend(np.array([[eye + w, 0, 0]]))[0]; d = add(d, rod(q, (eye + w * 0.96, drop + h * 0.38, zz), (0.1335, drop + h * 0.42, 0.040), r * 1.05), 0.002); d = add(d, rod(q, (0.1335, drop + h * 0.42, 0.040), (0.1385, 0.024, -0.030), r * 1.05), 0.002)
        return d * K
    def lens(p): q = mir(rel(p)); e, x, y = flat(q); return np.maximum(e, np.abs(q[:, 2] - bend(q)) - 0.0020) * K
    return frame, lens


def wrap(F=None, rep=(1, 1), planar=False):
    """贴图坐标：绕身体一圈展开（背后接缝处拆点），给了 F 时手臂另按手臂展开。返回 (取坐标的函数, 材质里要写的换算)"""
    def uv(v, n, f):
        c = v[f].mean(1); part = np.zeros(len(f), int)
        if F is not None: w = F.weights(c); part = np.where(w[:, 5:8].sum(1) > .5, 1, np.where(w[:, 8:].sum(1) > .5, 2, 0))
        t = f.ravel(); pr = np.repeat(part, 3); C = np.repeat(c, 3, 0); V = v[t]; U = np.zeros((len(t), 2))
        def ang(p, k):
            if k == 0: r = np.hypot(p[:, 0], p[:, 2] + .045); return np.arctan2(p[:, 0], p[:, 2] + .045), p[:, 1] + .8 * np.clip(.15 - r, 0, 1) * rise(p[:, 1], .89, .95)     # 肩膀顶上是平的，按离中轴的远近补一点，花纹不会拉长
            q = p * V3(1 if k == 1 else -1, 1, 1); up = ((q - F.E) @ unit(unit(F.E - F.S) + unit(F.W - F.E))) < 0; a = np.where(up[:, None], F.S, F.E); d = np.where(up[:, None], unit(F.E - F.S), unit(F.W - F.E)); e = q - a; s = np.einsum('ij,ij->i', e, d); r = e - d * s[:, None]; x = unit(np.cross(d, V3(0, .3, 1))); return np.arctan2(np.einsum('ij,ij->i', r, x), np.einsum('ij,ij->i', r, np.cross(d, x))), 1.0 - s - np.where(up, 0, np.linalg.norm(F.E - F.S))
        for k in range(3):
            m = pr == k
            if not m.any(): continue
            a0, _ = ang(C[m], k); a, y = ang(V[m], k); a = a0 + (a - a0 + np.pi) % (2 * np.pi) - np.pi; U[m] = np.column_stack([(a / (2 * np.pi)) * (1 if k == 0 else .40) + .5, (1.01 - y) / .56])
        key = np.column_stack([t, np.round(U * 4096).astype(np.int64)]); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return (U[first] + .25) / 1.5, t[first], inv.reshape(-1, 3)
    return uv, {'offset': [-.25 * rep[0], -.25 * rep[1]], 'scale': [1.5 * rep[0], 1.5 * rep[1]]}
