"""衣服和配饰。衣服是在身体外面加厚一层，再裁下摆、领口、门襟；边缘用一圈滚边收口，既好看又不会有锯齿。
从正面看的位置都按设计稿写：横向是离中线多远，纵向是 Y(第几行)。长度是设计坐标（见 figure.py）。"""
import numpy as np
from scipy.spatial import cKDTree
from sdf import V3, add, ball, both, cut, egg, grad, loft, mesh, ring, rise, rod, rot, slab, unit
from figure import Y, mir, right
from glb import dye

def hem(a, b, r): return np.hypot(a, b) - r                              # 两个面的交线上套一根圆边


def open_with(shell, hole, r=.0024, k=.0018):
    """在 shell 上开一个 hole 形状的口，并沿口子滚边"""
    d = cut(shell, hole, k); return add(d, hem(shell + r * .35, hole, r), .0015) if r else d


front = lambda p, v, z=.02: np.where(p[:, 2] > z, v, 1.0)                 # 只在身前开口


def level(F, low, up=463):
    """下摆在哪：站着是平的一圈；坐着时前面搭在大腿上，抬高到第 up 行"""
    a = Y(low)
    return (lambda p: np.full(len(p), float(a))) if F.stand else lambda p: a + (Y(up) - a) * rise(p[:, 2], .040, .108)


def scoop(p, low, back=312, w=.062, top=306, n=2.6, z=(-.02, .080)):
    """圆领口：前面开到第 low 行，后面到第 back 行，两边在离中线 w 处收上去。口子里面为负"""
    b = Y(back) + (Y(low) - Y(back)) * rise(p[:, 2], *z); return (b + (Y(top) - b) * np.clip(np.abs(p[:, 0]) / w, 0, 1.4) ** n - p[:, 1]) * .8


def coat(F, p, t, low, rows=None, roll=.0024, up=463):
    """上身的一层：身体外面厚 t，下摆在第 low 行，边上滚一道"""
    b = level(F, low, up)(p) - p[:, 1]; d = F.torso(p, t, rows); s = np.where(p[:, 2] > .04, .75, 1.0); d = both(d, b * s, .003); return add(d, hem(d + .0006, b * s, roll), .0015) if roll else d


def cuff_at(F, p, at):
    """袖口的截面：沿手臂 at 处，往手那边为正"""
    q = right(p); a, b, t = (F.S, F.E, at) if at <= 1 else (F.E, F.W, at - 1); n = unit(b - a); c = a + (b - a) * t; return np.where(np.linalg.norm(q - c, axis=1) < .075, (q - c) @ n, -1.0)


def sleeve(F, p, t, end, roll=.0022, wide=.0, puff=0.0, turn=0.0, thick=.0044, slim=0.0, slope=0.0):
    """一对袖子，到手臂 end 处（1 手肘，2 手腕）；turn 是翻起来的袖口有多宽、thick 有多厚，边都是圆的；slim 让肩头收窄多少，slope 让肩头顺着脖子斜下来（见 Figure.arm）"""
    far = min(end + .3, 2.0) if end <= 1 else min(end + .25, 2.1); e = cuff_at(F, p, end); d = both(F.arm(p, t, far, wide, puff, slim, slope), e, .006)
    if turn: return add(d, both(both(F.arm(p, t + thick, far, wide, 0, slim), e - .0006, .008), -turn - e, .006), .0016)
    return add(d, both(np.abs(e + roll * 1.6) - roll * 1.6, F.arm(p, t + roll * .55, far, wide, 0, slim), .003), .0014) if roll else d


def patch(fn, mask, off=.0016, th=.0018, front=True):
    """贴在 fn 表面上的一片布（领子、口袋、领带），mask 是从正面看的形状"""
    def f(p): d = both(np.abs(fn(p) - off) - th, mask(p), .0018); return np.maximum(d, -p[:, 2] - .012) if front else d
    return f


def bar(p, a, b, w):
    """正面看是一根圆头的条：从 a 到 b，半宽 w"""
    a, b = np.asarray(a, float), np.asarray(b, float); e = b - a; q = p[:, :2] - a; t = np.clip(q @ e / (e @ e), 0, 1); return np.linalg.norm(q - t[:, None] * e, axis=1) - w


def poly(x, y, pts, r=0.0):
    """凸多边形的有向距离（逆时针）"""
    P = np.asarray(pts, float); d = np.full(len(x), -1e3)
    for a, b in zip(P, np.roll(P, -1, 0)): e = b - a; n = np.array([e[1], -e[0]]) / np.hypot(*e); d = np.maximum(d, (x - a[0]) * n[0] + (y - a[1]) * n[1])
    return d - r


def hug(fn, x, y, z=.21):
    """从正前方看过去，(x, y) 处落在 fn 表面上的点"""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); p = np.column_stack([x.ravel(), y.ravel(), np.full(x.size, z)])
    for _ in range(60): p[:, 2] -= np.clip(fn(p), -.012, .03) * .8
    return p


def tube(P, r):
    """沿折线的一根管子，粗细可以一路变化"""
    P = np.asarray(P, float); r = np.broadcast_to(np.asarray(r, float), (len(P),)); T = cKDTree(P)
    def f(p):
        _, i = T.query(p); o = np.full(len(p), 9.)
        for j in (i - 1, i): a = np.clip(j, 0, len(P) - 2); e = P[a + 1] - P[a]; t = np.clip(((p - P[a]) * e).sum(1) / np.maximum((e * e).sum(1), 1e-14), 0, 1); o = np.minimum(o, np.linalg.norm(p - P[a] - e * t[:, None], axis=1) - r[a] - (r[a + 1] - r[a]) * t)
        return o
    return f


def cord(P, r, color, sides=5):
    """细绳子、项链：直接沿折线铺一圈面，比从距离场里取网格顺滑，面也少。返回 Piece 要的 (距离场, 网格)"""
    P = np.asarray(P, float); n = len(P); T = unit(np.gradient(P, axis=0)); A = unit(np.cross(T, V3(.3, .1, 1))); B = np.cross(T, A); a = np.arange(sides) / sides * 2 * np.pi; N = (A[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None]).reshape(-1, 3); V = np.repeat(P, sides, 0) + N * r
    i = np.arange(n - 1)[:, None] * sides; j = np.arange(sides); k = (j + 1) % sides; F = np.concatenate([np.stack([i + j, i + k, i + sides + k], -1), np.stack([i + j, i + sides + k, i + sides + j], -1)]).reshape(-1, 3); return tube(P, r), lambda: (V, F, N, np.tile(dye(color), (len(V), 1)), np.zeros((len(V), 2)))


def rim(fn, edge, n=44, c=(0, 325, .012), r=.062):
    """衣服表面 fn=0 和口子边缘 edge=0 相交的那一圈，从背后绕到背后：领口的包边、滚条都沿着它走"""
    a = np.linspace(-np.pi, np.pi, n); D = np.column_stack([np.sin(a), 0 * a, np.cos(a)]); p = V3(c[0], Y(c[1]), c[2]) + D * r; S = np.cross(D, V3(0, 1, 0))
    for _ in range(120):
        for f in (fn, edge): g = grad(f, p); g -= S * (g * S).sum(1, keepdims=True); p = p - np.clip(f(p), -.006, .006)[:, None] * g / np.maximum((g * g).sum(1), .25)[:, None] * .7
    return p


def pleat(P, G, w, h, color, edge, deep=.0020):
    """一道压褶：顺着衣服铺一条圆角的窄棱，两边的沟画深、埋进衣服里 deep。P 是沿途的点，G 是衣服的法线，w 半宽，h 多高。返回 Piece 要的 (距离场, 网格)"""
    P = np.asarray(P, float); n = len(P); B = unit(np.cross(unit(np.gradient(P, axis=0)), G)); X = [(-1, -deep, -1.6), (-.62, h, -.30), (.62, h, .30), (1, -deep, 1.6)]; V = np.stack([P + B * x * w + G * y for x, y, _ in X], 1).reshape(-1, 3); N = np.stack([unit(G + B * k) for *_, k in X], 1).reshape(-1, 3); C = np.tile(np.stack([dye(edge), dye(color), dye(color), dye(edge)]), (n, 1))
    i = np.arange(n - 1)[:, None] * 4; j = np.arange(3); F = np.concatenate([np.stack([i + j, i + j + 1, i + j + 5], -1), np.stack([i + j, i + j + 5, i + j + 4], -1)]).reshape(-1, 3); q = V[F]
    if (np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) * N[F].mean(1)).sum() < 0: F = F[:, ::-1]
    return tube(P, h), lambda: (V, F, N, C, np.zeros((len(V), 2)))


def pleats(fn, folds, top, low, color, edge, h=.0024, n=14):
    """前襟上的一片细褶：一整张薄片贴着 fn 竖着铺下来，褶顶浅、两边的沟画深。folds 是每道褶 [(离中线, 半宽)…]，从 top(x) 行铺到第 low 行。返回 Piece 要的 (距离场, 网格)"""
    a, b = folds[0], folds[-1]; col = [(a[0] - a[1] - .0024, -.0016, 0)]
    for i, (x, w) in enumerate(folds):
        gap = x - w - (folds[i - 1][0] + folds[i - 1][1]) if i else 0
        if gap > .004: col += [(x - w - .0020, h * .5, 0)]
        if i and gap <= .0016: col[-1] = (x - w - gap / 2, col[-1][1], 1)
        else: col.append((x - w, h * .3, 1))
        col += [(x - w * .55, h, 0), (x + w * .55, h, 0), (x + w, h * .3, 1)]
        if i + 1 < len(folds) and folds[i + 1][0] - folds[i + 1][1] - x - w > .004: col.append((x + w + .0020, h * .5, 0))
    col.append((b[0] + b[1] + .0024, -.0016, 0)); x, y, dark = np.array(col, float).T; m = len(x); t = np.linspace(0, 1, n)[:, None]; P = hug(fn, np.tile(x, (n, 1)), Y(top(x) + (low - top(x)) * t)); G = unit(grad(fn, P)); V = P + G * np.tile(y, n)[:, None]
    q = V.reshape(n, m, 3); N = unit(np.cross(np.gradient(q, axis=1), np.gradient(q, axis=0))).reshape(-1, 3); N *= np.sign((N * G).sum(1, keepdims=True)); i = np.arange(n - 1)[:, None] * m; j = np.arange(m - 1); F = np.concatenate([np.stack([i + j, i + j + 1, i + j + m + 1], -1), np.stack([i + j, i + j + m + 1, i + j + m], -1)]).reshape(-1, 3); k = V[F]
    if (np.cross(k[:, 1] - k[:, 0], k[:, 2] - k[:, 0]) * N[F].mean(1)).sum() < 0: F = F[:, ::-1]
    return lambda p: np.abs(fn(p)) + 1, lambda: (V, F, N, np.tile(np.where(dark[:, None] > 0, dye(edge), dye(color)), (n, 1)), np.zeros((len(V), 2)))


def join(parts):
    """几条现成的网格并成一块"""
    def go(): G = [g() for _, g in parts]; at = np.cumsum([0, *[len(g[0]) for g in G]]); return tuple(np.concatenate([g[k] + at[i] if k == 1 else g[k] for i, g in enumerate(G)]) for k in range(5))
    return lambda p: np.min([f(p) for f, _ in parts], axis=0), go


def pearls(P, r, long=1.0, color='#b0601c', gleam=None, sides=7):
    """一串珠子：每颗是小小的椭球，长轴顺着线（long 倍长）；gleam 是朝上那面透光的颜色。返回 Piece 要的 (距离场, 网格)"""
    P = np.asarray(P, float); n = len(P); T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)); T[0], T[-1] = unit(P[1] - P[0]), unit(P[-1] - P[-2]); A = unit(np.cross(T, V3(.31, .11, 1))); B = np.cross(T, A); a = np.arange(sides) / sides * 2 * np.pi; la = np.radians([-34, 34])
    D = np.concatenate([[[-1, 0, 0]], *[np.column_stack([np.full(sides, np.sin(t)), np.cos(t) * np.cos(a + o), np.cos(t) * np.sin(a + o)]) for t, o in zip(la, (0, np.pi / sides))], [[1, 0, 0]]]); M = np.stack([T, A, B], 1); O = np.einsum('jk,nki->nji', D * [long, 1, 1], M) * r; N = unit(np.einsum('jk,nki->nji', D / [long, 1, 1], M)).reshape(-1, 3); j = np.arange(sides); k = (j + 1) % sides; m = 2 * sides + 1
    F = np.concatenate([np.column_stack([0 * j, 1 + k, 1 + j]), np.column_stack([1 + j, 1 + k, 1 + sides + k]), np.column_stack([1 + j, 1 + sides + k, 1 + sides + j]), np.column_stack([1 + sides + j, 1 + sides + k, 0 * j + m])]); F = (F[None] + np.arange(n)[:, None, None] * (m + 1)).reshape(-1, 3); V = (P[:, None] + O).reshape(-1, 3); q = V[F]
    if (np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) * N[F].mean(1)).sum() < 0: F = F[:, ::-1]
    c = dye(color); g = dye(gleam or color); return dots(P, r), lambda: (V, F, N, c + (g - c) * rise(N[:, 1], -.2, .9)[:, None], np.zeros((len(V), 2)))


def zipper(P, G, w, color):
    """拉链的一排齿：顺着门襟铺一条窄带，中间稍微鼓起，齿画在贴图上（贴图坐标顺着长度从 0 到 1）。P 是沿途的点，G 是衣服的法线，w 是半宽，正负决定齿朝哪边。返回 Piece 要的 (距离场, 网格)"""
    P = np.asarray(P, float); n = len(P); T = unit(np.gradient(P, axis=0)); B = unit(np.cross(T, G)) * np.sign(w); a = abs(w); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; V = np.stack([P - B * a + G * .0004, P + G * .0017, P + B * a + G * .0008], 1).reshape(-1, 3); N = np.stack([unit(G - B * .6), G, unit(G + B * .6)], 1).reshape(-1, 3)
    i = np.arange(n - 1)[:, None] * 3; j = np.arange(2); F = np.concatenate([np.stack([i + j, i + j + 1, i + j + 4], -1), np.stack([i + j, i + j + 4, i + j + 3], -1)]).reshape(-1, 3); q = V[F]
    if (np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) * N[F].mean(1)).sum() < 0: F = F[:, ::-1]
    return tube(P, a), lambda: (V, F, N, np.tile(dye(color), (len(V), 1)), np.column_stack([np.tile([.05, .5, .95], n), np.repeat(d / d[-1], 3)]))


def curve(pts, n=80):
    """穿过几个点的顺滑曲线"""
    C = np.asarray(pts, float); m = len(C); u = np.linspace(0, m - 1, n); i = np.minimum(u.astype(int), m - 2); f = (u - i)[:, None]; a, b, c, d = C[np.maximum(i - 1, 0)], C[i], C[i + 1], C[np.minimum(i + 2, m - 1)]
    return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)


def dots(P, r):
    """一串圆珠；r 可以每颗不同"""
    T = cKDTree(P); r = np.broadcast_to(r, (len(P),))
    def f(p): d, i = T.query(p, k=min(3, len(P))); return (d - r[i]).min(1) if d.ndim > 1 else d - r[i]
    return f


def loop(fn, low, r=.030, top=302, lift=.0022, n=140, span=165, sharp=1.6):
    """绕颈一圈、垂在胸前的项链，正中垂到第 low 行，贴着 fn；sharp 越小越像 V 字"""
    a = np.radians(np.linspace(-span, span, n)); c = np.where(np.cos(a) > 0, 1 - np.abs(np.sin(a)) ** sharp, 0.); D = np.column_stack([np.sin(a), 0 * a, np.cos(a)]); P = np.column_stack([0 * a, Y(top) + (Y(low) - Y(top)) * c, 0 * a + .010]); q = P + D * .13
    for _ in range(80): q = q - D * np.clip((fn(q) - lift) * .7, -.004, .02)[:, None]
    k = np.maximum(((q - P) * D).sum(1), r)
    for _ in range(4): k[1:-1] = k[1:-1] * .5 + (k[:-2] + k[2:]) * .25
    return P + D * k[:, None]


def spaced(P, gap): s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; t = np.arange(gap / 2, s[-1], gap); return np.column_stack([np.interp(t, s, P[:, k]) for k in range(3)])


def glasses(eye, w, h, r, z, y=0.0, round_=4.0, bridge=(.40, .0030), mid=None, ear=(.121, -.004, .014), end=(.124, -.012, -.010), temple=(.0052, .0026), brow=0.0, hinge=None, bow=2.6, taper=0.0, thin=1.0):
    """镜框。eye 是镜片中心离中线多远；w h 半宽半高；r 框有多粗（半径）；round_ 越大越方；bridge 鼻梁在多高（几成 h）、多粗；mid ear end 镜腿经过哪里、搭在耳朵哪里、收在哪；temple 镜腿半高、半厚；brow 上沿加粗；hinge 是镜框外上角接镜腿的那一块（偏多少, 半长宽高）；taper 让镜片上宽下窄；thin 镜腿到末端窄到几成。返回 (框, 镜片)"""
    def flat(q): v = q[:, 1] - y; x = (q[:, 0] - eye) / (1 + taper * np.clip(v / h, -1.2, 1.2)); a, b, n = np.abs(x) / w, np.abs(v) / h, round_; e = (a ** n + b ** n) ** (1 / n) + 1e-6; return (e - 1) / np.maximum(np.hypot((a / e) ** (n - 1) / w, (b / e) ** (n - 1) / h), 1e-3), x, v
    bend = lambda x: z - bow * np.clip(x - .020, 0, 1) ** 2                                           # 镜框顺着脸往后弯，bow 越大弯得越多
    def strip(q, a, b):
        """镜腿：竖着的扁条"""
        a, b = np.asarray(a, float), np.asarray(b, float); e = b - a; t = np.clip((q - a) @ e / (e @ e), 0, 1); v = q - a - t[:, None] * e; k = temple[0] / temple[1] * (1 + (thin - 1) * np.clip(q[:, 2] / end[2], 0, 1)); return (np.sqrt((v[:, 1] / k) ** 2 + v[:, 0] ** 2 + v[:, 2] ** 2) - temple[1]) * (1 + .5 * np.clip(np.abs(v[:, 1]) / (k * temple[1]), 0, 1))
    def frame(p):
        q = mir(p); e, x, v = flat(q); R = r + brow * rise(v, 0, h); c = R * .45; a, b = np.abs(e) - R + c, np.abs(q[:, 2] - bend(q[:, 0])) - r * .85 + c; d = np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - c
        d = add(d, rod(q, (0, y + h * bridge[0] + .0015, bend(0) + .0006), (eye - w * .98, y + h * bridge[0], bend(eye - w)), bridge[1]), .0030); s = V3(eye + w + r * .3, y + h * .46, bend(eye + w)); m = (s + np.asarray(ear)) / 2 if mid is None else mid
        if hinge: d = add(d, slab(q, s + np.asarray(hinge[0]), hinge[1], .0030), .0030)
        return add(add(add(d, strip(q, s, m), .0024), strip(q, m, ear), .0010), strip(q, ear, end), .0010)
    def lens(p): q = mir(p); e, x, v = flat(q); return np.maximum(e, np.abs(q[:, 2] - bend(q[:, 0])) - .0010)
    return frame, lens


def wrap(F=None, rep=(1, 1), axis=.028, arms=False):
    """贴图坐标：绕身体一圈展开（背后接缝处拆点），给了 F 时手臂另按手臂展开。返回 (取坐标的函数, 材质里要写的换算)。u=.5 是正前方，v 从第 290 行到第 620 行是 0–1"""
    def uv(v, n, f):
        c = v[f].mean(1); part = np.zeros(len(f), int)
        if F is not None: w = F.weights(c); part = np.where(w[:, 5:8].sum(1) > .5, 1, np.where(w[:, 8:].sum(1) > .5, 2, 0)) if not arms else np.where(c[:, 0] < 0, 1, 2)
        t = f.ravel(); pr = np.repeat(part, 3); C = np.repeat(c, 3, 0); V = v[t]; U = np.zeros((len(t), 2))
        def ang(p, k):
            if k == 0: r = np.hypot(p[:, 0], p[:, 2] - axis); return np.arctan2(p[:, 0], p[:, 2] - axis), p[:, 1] + .7 * np.clip(.085 - r, 0, 1) * rise(p[:, 1], Y(350), Y(318))          # 肩膀顶上是平的，按离中轴的远近补一点，花纹不会拉长
            q = p * V3(1 if k == 1 else -1, 1, 1); up = ((q - F.E) @ unit(unit(F.E - F.S) + unit(F.W - F.E))) < 0; a = np.where(up[:, None], F.S, F.E); d = np.where(up[:, None], unit(F.E - F.S), unit(F.W - F.E)); e = q - a; s = np.einsum('ij,ij->i', e, d); r = e - d * s[:, None]; x = unit(np.cross(d, V3(0, .3, 1))); return np.arctan2(np.einsum('ij,ij->i', r, x), np.einsum('ij,ij->i', r, np.cross(d, x))), Y(340) - s - np.where(up, 0, np.linalg.norm(F.E - F.S))
        for k in range(3):
            m = pr == k
            if not m.any(): continue
            a0, _ = ang(C[m], k); a, y = ang(V[m], k); a = a0 + (a - a0 + np.pi) % (2 * np.pi) - np.pi; U[m] = np.column_stack([(a / (2 * np.pi)) * (1 if k == 0 else .34) + .5, (Y(290) - y) / .33])
        key = np.column_stack([t, np.round(U * 4096).astype(np.int64)]); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return (U[first] + .25) / 1.5, t[first], inv.reshape(-1, 3)
    return uv, {'offset': [-.25 * rep[0], -.25 * rep[1]], 'scale': [1.5 * rep[0], 1.5 * rep[1]]}


# —— 鞋：都写在脚的坐标里（长约 .160，鞋尖朝 +z，见 Figure.foot）——
def outline(q, w=.0470, heel=.0365):
    """鞋底的平面轮廓：前掌宽、后跟窄"""
    x, z = np.abs(q[:, 0]), q[:, 2]; a, b = -.066 + heel, .094 - w; t = np.clip((z - a) / (b - a), 0, 1); return np.hypot(x, z - a - t * (b - a)) - (heel + (w - heel) * rise(t, 0, 1))


def shoe(F, fn, h, tris, color):
    """在鞋自己的坐标里取网格（正着放，平的鞋底才减得干净），再摆到左右两只脚上。返回 Piece 要的网格"""
    def geo():
        v, f = mesh(fn, (-.060, -.008, -.080), (.060, .090, .108), h, tris // 2); o, a = F.ankle(); p = v @ a.T + o; n = unit(grad(fn, v, .0006)) @ a.T; m = V3(-1, 1, 1); V = np.vstack([p, p * m]); return V, np.vstack([f, f[:, ::-1] + len(v)]), np.vstack([n, n * m]), np.tile(dye(color), (len(V), 1)), np.zeros((len(V), 2))
    return geo


def sole(q, w=.0470, t=.0160, y=0.0, heel=.0365): return both(outline(q, w, heel), np.abs(q[:, 1] - y - t / 2) - t / 2, .005)


def upper(q, w=.0470, heel=.0365, y=.010, top=((-.066, .050), (-.020, .056), (.012, .052), (.045, .040), (.094, .030)), round_=.030, tight=.0022):
    """鞋面：贴着鞋底的轮廓往上鼓起来，top 是 [(前后, 多高)…]"""
    z, h = np.array(top).T; return both(both(outline(q, w, heel) + tight, q[:, 1] - np.interp(q[:, 2], z, h), round_), y - q[:, 1], .002)


def boxed(size):
    """碎花布的贴图坐标：每个三角形从正对着它的那一面投影，接缝处拆点；size 是一格花布有多大"""
    def uv(v, n, f):
        c = np.abs(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])); k = np.repeat(np.argmax(c * [1, 1, 1.2], 1), 3); t = f.ravel(); p = v[t]; key, first, inv = np.unique(np.column_stack([t, k]), axis=0, return_index=True, return_inverse=True); u = np.where((k == 0)[:, None], p[:, [2, 1]], np.where((k == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) * [1, -1]; return u[first] / size / 16 + .5, t[first], inv.reshape(-1, 3)
    return uv, {'offset': [0, 0], 'scale': [16, 16]}


def ribbed(F, n=(54, 30, 24)):
    """罗纹的贴图坐标：下摆绕身体、领口绕脖子、袖口绕手臂，n 是各绕一圈有几格"""
    S = max(n) + 2
    def uv(v, _, f):
        c = v[f].mean(1); arm = F.torso(c, .0125) > 0; kind = np.where(arm, 2, np.where(c[:, 1] < Y(430), 0, 1)); t = f.ravel(); K = np.repeat(kind, 3); C = np.repeat(c, 3, 0); V = v[t]; d = unit(F.W - F.E); x = unit(np.cross(d, V3(0, .3, 1))); y = np.cross(d, x); m = V3(1, 1, 1)
        def ang(p): q = np.column_stack([-np.abs(p[:, 0]), p[:, 1], p[:, 2]]) - F.E; return np.where(K == 2, np.arctan2(q @ x, q @ y), np.arctan2(p[:, 0], p[:, 2] - np.where(K == 0, .028, .016)))
        a0 = ang(C); a = ang(V); a = a0 + (a - a0 + np.pi) % (2 * np.pi) - np.pi; u = a / (2 * np.pi) * np.array(n)[K]; key = np.column_stack([t, np.round(u * 1024).astype(np.int64)]); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return np.column_stack([u[first] / S + .5, np.full(len(first), .5)]), t[first], inv.reshape(-1, 3)
    return uv, {'offset': [-.5 * S, 0], 'scale': [S, 1]}


def edge(F, p, t, low, r=.0036, up=463):
    """沿下摆滚的一道边"""
    return hem(F.torso(p, t) + .0006, (level(F, low, up)(p) - p[:, 1]) * np.where(p[:, 2] > .04, .75, 1.0), r)


def mandarin(p, wide=.063, high=.0100, thick=.0050, notch=.70, at=313, tilt=.215):
    """立领：绕脖子一圈的带子，前低后高（tilt），中线在第 at 行，正中开一个 V 字口"""
    x, y, z = p.T; m = Y(at) - tilt * (z - .023); d = both(np.abs(loft(p, [(Y(296), wide - .004, .074, -.036), (Y(340), wide + .003, .084, -.040)], 2.1)) - thick, np.abs(y - m) - high, .004); c = np.where(z > .02, np.abs(x) - .0016 - notch * np.clip(y - (m - high), 0, 1), 1.0); return add(both(d, -c * .8, .008), both(both(np.abs(loft(p, [(Y(296), wide - .004, .074, -.036), (Y(340), wide + .003, .084, -.040)], 2.1)) - thick * .55, np.abs(y - m + high * .2) - high * .85, .002), -c * .8, .008), .001)


def slit(fn, ys, r=.0040, x=0.0):
    """门襟中间那道竖缝"""
    return tube(hug(fn, np.full(len(ys), x), ys), r)


def placket(fn, ys, r, off=.45, x=0.0): return dots(hug(fn, np.full(len(ys), x), np.asarray(ys)) + V3(0, 0, r * off), r)


def fall(F, p, edge_, inner, off=.0098, th=.0034, top=.0, wide=1.0):
    """翻领：绕着脖子披在肩上的一片。edge_ 是下沿 [(角度, 第几行)…]（0 正前方，180 背后），inner 是正面开口 [(第几行, 离中线)…]"""
    q = mir(p); R = [(Y(294), .0500 * wide, .050, -.0300), (Y(307), .0635 * wide, .062, -.0385), *[(Y(a), b + off, c + off, d - off) for a, b, c, d in F.rows[1:5]]]; a = np.degrees(np.arctan2(q[:, 0], p[:, 2] - .015)); A, E = np.array(edge_, float).T; d = both(np.abs(loft(q, R, 2.25)) - th, (Y(np.interp(a, A, E)) - p[:, 1]) * .85, .0042); d = both(d, p[:, 1] - Y(297) - top, .0042); r, x = np.array(inner, float).T
    return both(d, np.where(p[:, 2] > .02, (np.interp(-p[:, 1], -Y(r), x) - q[:, 0]) * .85, -1.0), .0042)
