"""头发：先定好整个发型的外形（一个光滑的壳），再让一束束头发贴着壳从发旋、头路往外梳，一层压一层，像手办上雕出来的发片。
每束是一片拱起来的叶子，中间亮、两边暗，贴图坐标顺着发束走，细细的发丝纹路画在共用的一张贴图上。长度是设计坐标（见 figure.py）。"""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from sdf import V3, Locks, add, blend, both, bun, cut, egg, grad, mesh, rise, unit
from figure import Y
from glb import dye
from hairdo import read, rolls

row = lambda p: 181 - p[:, 1] * 1000                                      # 设计稿上第几行
az = lambda p: np.arctan2(p[:, 0], p[:, 2])                               # 绕头的方向：0 是正前方，±π 是后脑勺
line = lambda pts: (lambda a: np.interp(a, *np.array(sorted(pts), float).T))   # [(角度, 第几行)…] → 按角度查行数
TILE = (.030, .11)                                                        # 发丝贴图一格有多宽、多长


def onto(H, p, off=0.0, it=7):
    """把点挪到离壳 off 远的地方"""
    p = np.array(p, float)
    for _ in range(it): g = grad(H, p, .0006); p = p - g * ((H(p) - off) / np.maximum((g * g).sum(1), .25))[:, None]
    return p


def comb(H, p, go, L, n=10, lift=(0, 0), ease=1.0, turn=.75, wob=0.0, seed=0):
    """从 p 出发贴着壳 H 梳出去：go(点, 走了几成) 给出想去的方向，L 每束多长，lift 根和梢离壳多远。返回 (点, 法线)，各是 束×(n+1)×3"""
    r = np.random.default_rng(seed); N = len(p); L = np.broadcast_to(np.asarray(L, float), (N,)); lift = np.broadcast_to(np.asarray(lift, float), (N, 2)); p = onto(H, p, 0) ; g = unit(grad(H, p)); p = p + g * lift[:, :1]; P, G, v = [p], [g], None; ph = r.uniform(0, 6.28, N)
    for i in range(n):
        t = (i + .5) / n; d = go(p, t); d = unit(d - g * (d * g).sum(1)[:, None]); s = np.cross(g, d); d = d + s * (wob * np.sin(ph + t * 6.3))[:, None]; v = unit(d) if v is None else unit(v * (1 - turn) + d * turn); q = p + v * (L / n)[:, None]
        o = lift[:, 0] + (lift[:, 1] - lift[:, 0]) * ((i + 1) / n) ** ease; g = unit(grad(H, q)); q = q + g * (o - H(q))[:, None]; v = unit(q - p); p = q; P.append(p); G.append(g)
    return np.stack(P, 1), np.stack(G, 1)


def spots(H, C):
    """设计稿上的位置落在壳上哪里，一次算一批：('f', 离中线, 行) 正面看、('b', 离中线, 行) 背面看、('l'/'r', 前后, 行) 从左/右侧看、('a', 绕头的弧度, 行) 朝着中轴看、('t', 离中线, 前后) 从头顶看、('u', 离中线, 前后) 从底下看"""
    A = {'f': lambda a, b: (V3(a, Y(b), .30), V3(0, 0, -1)), 'b': lambda a, b: (V3(a, Y(b), -.30), V3(0, 0, 1)), 'l': lambda a, b: (V3(.30, Y(b), a), V3(-1, 0, 0)), 'r': lambda a, b: (V3(-.30, Y(b), a), V3(1, 0, 0)), 't': lambda a, b: (V3(a, .32, b), V3(0, -1, 0)), 'u': lambda a, b: (V3(a, -.32, b), V3(0, 1, 0)), 'a': lambda a, b: (V3(np.sin(a), Y(b) / .30, np.cos(a)) * .30, V3(-np.sin(a), 0, -np.cos(a)))}
    p, d = (np.array(x) for x in zip(*[A[k](a, b) for k, a, b in C])); q, m = p.copy(), np.full(len(p), 9.)
    for _ in range(60): e = H(p); k = e < m; q[k] = p[k]; m = np.minimum(m, e); p = p + d * np.clip(e, -.01, .03)[:, None] * .8
    return np.where((np.abs(H(p)) < .004)[:, None], p, onto(H, q, 0, 12))                    # 从那个方向看不到壳，就取最近的一点


spot = lambda H, c: spots(H, [c])[0]


def sweep(H, guides, n, w, h=.30, lift=(-.004, .001, .003), kind='leaf', seg=9, seed=0, jit=(.10, .0), wvar=.14, bend=.0):
    """两条（或更多条）引导线之间均匀地铺 n 束头发。每条引导线是几个设计稿上的位置（见 spot）；lift 是从根到梢离壳多远；jit 是（长短参差几成, 左右错开几成）"""
    r = np.random.default_rng(seed); A = spots(H, [c for g in guides for c in g]).reshape(len(guides), -1, 3); m = len(A); u = (np.arange(n) + .5 + r.uniform(-.5, .5, n) * jit[1]) / n * (m - 1); i = np.clip(u.astype(int), 0, m - 2); f = (u - i)[:, None, None]; C = A[i] * (1 - f) + A[i + 1] * f
    o = np.interp(np.linspace(0, 1, C.shape[1]), np.linspace(0, 1, len(lift)), lift); P, G = spline(H, C, seg * 2, np.tile(o, (n, 1))); cut_ = 1 - r.uniform(0, jit[0], n); t = np.linspace(0, 1, seg * 2 + 1); Q, M = [], []
    for j in range(n):
        x = np.linspace(0, cut_[j], seg + 1); q = np.column_stack([np.interp(x, t, P[j, :, k]) for k in range(3)]); g = unit(np.column_stack([np.interp(x, t, G[j, :, k]) for k in range(3)])); s = np.cross(g, unit(np.gradient(q, axis=0))); q = q + s * (bend * r.normal(0, 1) * np.sin(np.pi * x) + bend * .8 * r.normal(0, 1) * x ** 2)[:, None]; Q.append(q); M.append(g)
    w = w * r.uniform(1 - wvar, 1 + wvar, n); return locks(np.array(Q), np.array(M), w, w * h, kind)


def steady(P, G):
    """梢头往外翻成弯钩时，走向差不多顺着法线，发束该朝哪边就定不下来了：从那里起改成接着前一步的朝向转过去，免得拧成麻花"""
    T = unit(np.gradient(P, axis=0)); N, a = [], 1.
    for i, (t, g) in enumerate(zip(T, G)):
        g = g - t * (g @ t); k = np.linalg.norm(g); a = min(a, float(rise(k, .35, .80))) if i else 1.; g = g / max(k, 1e-9)
        if a < 1: m = N[-1] - t * (N[-1] @ t); g = g * a + m / max(np.linalg.norm(m), 1e-9) * (1 - a)
        N.append(g / max(np.linalg.norm(g), 1e-9))
    return np.array(N)


def tress(pts, w, h, n=20, c=(0, 200, -.01)):
    """单独的一大束：pts 是 [(离中线, 第几行, 前后)…]，w h 是沿途的半宽、半厚；c 是发束背对着的那一点"""
    C = np.array([(x, Y(r), z) for x, r, z in pts], float); m = len(C); u = np.linspace(0, m - 1, n + 1); i = np.minimum(u.astype(int), m - 2); f = (u - i)[:, None]; a, b, d, e = C[np.maximum(i - 1, 0)], C[i], C[i + 1], C[np.minimum(i + 2, m - 1)]; P = .5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f ** 3)
    T = unit(np.gradient(P, axis=0)); G = P - V3(c[0], Y(c[1]), c[2]); G = unit(G - T * (G * T).sum(1)[:, None]); k = lambda v: np.interp(u, np.linspace(0, m - 1, len(v)), v) if np.ndim(v) else np.full(n + 1, float(v)); return (P, np.maximum(k(w), .0004), np.maximum(k(h), .0004), steady(P, G))


def flick(H, at, w, h, out=.022, up=9, run=44, turn=.20, n=14, seed=1, soft=False):
    """往外翘的发梢：at 是 [(绕头几度, 梢头在第几行)…]，从上面 run 行的地方贴着壳下来，到梢头往外、往上一勾；soft 时不勾，后半截慢慢离开壳，像羽毛。左右两边都往后脑勺那边带 turn 弧度"""
    r = np.random.default_rng(seed); out_ = []
    for a, b in at:
        a = np.radians(a); s = (1 if a >= 0 else -1) * turn * r.uniform(.6, 1.3); k = r.uniform(.85, 1.15); C = np.array([(a, b - run * k), (a + s * .2, b - run * .66), (a + s * .5, b - run * .38), (a + s, b - run * .14), (a + s * 1.6, b)] if soft else [(a, b - run * k), (a + s * .15, b - run * .45), (a + s * .5, b - 5), (a + s, b), (a + s * 1.5, b - up)]); P = onto(H, np.column_stack([np.sin(C[:, 0]) * .14, Y(C[:, 1]), np.cos(C[:, 0]) * .14]), 0, 10); P = onto(H, P, np.array([-.008, .002, .22 * out, .58 * out, out] if soft else [-.008, .001, .006, .45 * out, out]) * k, 8); f = np.array([.50, .95, 1, .78, .04] if soft else [.50, .95, 1, .74, .10]) * w * r.uniform(.88, 1.12); out_.append(tress(np.column_stack([P[:, 0], row(P), P[:, 2]]), f, f * h, n))
    return out_


def drape(H, A, B, n, w, h, lift, k=24, wvar=.08, seed=0):
    """一片并排的发束，贴着壳：在两条控制线 [(离中线, 第几行, 前后)…] 之间均匀放 n 束，控制点只要大概对，会自己落到壳上；w h lift 是沿途的半宽、半厚、离壳多远"""
    r = np.random.default_rng(seed); m = len(A); f = lambda v: np.interp(np.linspace(0, 1, m), np.linspace(0, 1, len(v)), v); C = np.array([np.array(A, float) + (np.array(B, float) - np.array(A, float)) * t for t in (np.linspace(0, 1, n) if n > 1 else [.5])]); P = C.reshape(-1, 3); P = np.column_stack([P[:, 0], Y(P[:, 1]), P[:, 2]]); P = onto(H, P, np.tile(f(lift), n), 9); out = []
    for q in P.reshape(n, m, 3): g = r.uniform(1 - wvar, 1 + wvar); out.append(tress(np.column_stack([q[:, 0], row(q), q[:, 2]]), f(w) * g, f(h) * g, k))
    return out


def spline(H, C, n=14, off=None):
    """C 是 束×控制点×3：穿过控制点的顺滑曲线，再贴到壳上；off 是每个控制点离壳多远（None 就不贴）"""
    C = np.asarray(C, float); N, m = C.shape[:2]; u = np.linspace(0, m - 1, n + 1); i = np.minimum(u.astype(int), m - 2); f = (u - i)[None, :, None]; a = C[:, np.maximum(i - 1, 0)]; b, c = C[:, i], C[:, i + 1]; d = C[:, np.minimum(i + 2, m - 1)]
    P = .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
    if off is not None: o = np.broadcast_to(np.asarray(off, float), (N, m)); o = np.stack([np.interp(u, np.arange(m), x) for x in o]); P = onto(H, P.reshape(-1, 3), o.ravel()).reshape(P.shape)
    G = unit(grad(H, P.reshape(-1, 3))).reshape(P.shape); return P, G


def trim(P, G, low, jit=.004, seed=0, least=3):
    """按 low(角度) 给出的行数把梢部截到那里，jit 是参差"""
    r = np.random.default_rng(seed); n = P.shape[1]; s = np.arange(n); P, G = P.copy(), G.copy(); ok = np.ones(len(P), bool)
    for i in range(len(P)):
        cut_ = row(P[i]) > low(np.degrees(np.abs(az(P[i])))) + r.normal(0, jit) * 1000
        if cut_.any():
            e = int(np.argmax(cut_))
            if e < least: ok[i] = False; continue
            t = np.linspace(0, e, n); P[i] = np.column_stack([np.interp(t, s, P[i, :, k]) for k in range(3)]); G[i] = unit(np.column_stack([np.interp(t, s, G[i, :, k]) for k in range(3)]))
    return P[ok], G[ok], ok


SHAPE = {'swoosh': ([0, .12, .42, .66, .84, .93, 1], [.36, .66, 1, .94, .56, .28, .02]), 'bang': ([0, .12, .40, .78, .91, 1], [.62, .85, 1, .92, .56, .03]), 'blade': ([0, .12, .32, .58, .78, .91, 1], [.58, .82, .98, 1, .76, .40, .02]), 'hook': ([0, .10, .30, .68, .82, .92, 1], [.50, .74, .96, 1, .74, .42, .03]), 'bob': ([0, .10, .30, .84, .95, 1], [.50, .74, .96, 1, .82, .34]), 'full': ([0, .10, .45, .74, .90, 1], [.86, 1, 1, .88, .56, .05]), 'wave': ([0, .10, .32, .56, .76, .90, 1], [.50, .82, 1, .97, .78, .46, .05]), 'leaf': ([0, .10, .38, .68, .88, 1], [.72, .92, 1, .80, .44, .02]), 'long': ([0, .10, .40, .80, .94, 1], [.45, .75, 1, .86, .48, .05]), 'soft': ([0, .10, .35, .80, .95, 1], [.55, .80, 1, .98, .80, .42]), 'root': ([0, .3, .7, .9, 1], [1, 1, .72, .38, .04]), 'feather': ([0, .10, .32, .56, .76, .90, 1], [.50, .80, 1, .88, .58, .25, .01]), 'curl': ([0, .15, .42, .70, .88, 1], [.60, .92, 1, .80, .42, .06])}


def evenly(P, G, n, kind, bend=.9, taper=.5):
    """沿一束头发挑 n+1 个点：弯得急、粗细变得快的地方密一些，直的地方疏一些，同样的面数看起来圆润得多。返回 (点, 法线, 各在几成的地方)"""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; t = d / d[-1]; T = unit(np.diff(P, axis=0)); a = np.arccos(np.clip((T[1:] * T[:-1]).sum(1), -1, 1)); a = np.r_[0, (np.r_[a[:1], a] + np.r_[a, a[-1:]]) / 2]; f = np.r_[0, np.abs(np.diff(np.interp(t, *SHAPE[kind])))]
    s = t + bend * np.cumsum(a) / max(a.sum(), .4) + taper * np.cumsum(f) / f.sum(); x = np.interp(np.linspace(0, s[-1], n + 1), s, t); at = lambda V: np.column_stack([np.interp(x, t, V[:, k]) for k in range(3)]); return at(P), unit(at(G)), x


def locks(P, G, w, h, kind='leaf', t=None):
    """给每束粗细：w 半宽、h 拱起多高、kind 从根到梢的样子，t 是各点在几成的地方（不给就当是均匀的）"""
    t = np.linspace(0, 1, P.shape[1]) if t is None else t; f = np.interp(t, *SHAPE[kind]); w, h = np.broadcast_to(w, (len(P),)), np.broadcast_to(h, (len(P),)); return [(P[i], np.maximum(w[i] * f, .0004), np.maximum(h[i] * np.minimum(1, f * 1.1 + .12), .0004), G[i]) for i in range(len(P))]


class Hair:
    """一头头发：S 是发束，cap 是贴着头皮的底层（免得缝里露出头皮），root 是发根画深几成，fade 是排在最后（最底下）的那束比最上面的暗几成，deep 是缝里露出来的底层画成几成亮，flat 是发束两边的法线往上抬多少（边上就不会反出一道亮线）"""
    def __init__(s, S, cap=None, base='#2b2522', tip=None, var=.06, seed=1, streak=None, around=4, shine=.30, root=.70, fade=0, deep=.80, flat=0):
        s.S, s.cap, s.around, s.shine, s.root, s.deep, s.flat = S, cap, around, shine, root, deep, flat; s.L = Locks(S, .0012); r = np.random.default_rng(seed); c = dye(base); t = c if tip is None else dye(tip); k = 1 + r.normal(0, var, len(S)); k = k * (1 - fade * (np.arange(len(S)) / max(1, len(S))) ** 2); s.base, s.tips = c[None] * k[:, None], t[None] * k[:, None]; s.off = r.random((len(S), 2))
        if streak: hit = r.random(len(S)) < streak[1]; s.base[hit] = s.base[hit] * .6 + dye(streak[0]) * .4

    def __call__(s, p): d = s.L(p); return np.minimum(d, s.cap(p)) if s.cap else d

    def mesh(s):
        """返回 点、三角形、法线、颜色、贴图坐标；埋在别的发束里的面去掉"""
        V, F, N, C, U, E, o = [], [], [], [], [], [], 0; m = s.around + 1; a = np.linspace(-1, 1, m) * np.pi / 2; sa, ca = np.sin(a), np.cos(a)
        for i, (P, w, h, G) in enumerate(s.S):
            n = len(P); T = unit(np.gradient(P, axis=0)); B = unit(np.cross(G, T)); M = np.cross(T, B); w, h = np.asarray(w), np.asarray(h); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
            top = P[:, None] + B[:, None] * (w[:, None] * sa)[..., None] + M[:, None] * (h[:, None] * ca ** .8)[..., None]; low = P - M * (h * 1.1)[:, None]; R = np.concatenate([top, low[:, None]], 1); slope = np.gradient(h, d)[:, None, None] * ca[None, :, None]
            nt = unit(B[:, None] * (sa[None] / np.maximum(w, 1e-4)[:, None])[..., None] + M[:, None] * (np.maximum(ca, s.flat)[None] / np.maximum(h, 1e-4)[:, None])[..., None]); nt = unit(nt - T[:, None] * slope); nn = np.concatenate([nt, -M[:, None]], 1)
            j = np.arange(m + 1); j2 = (j + 1) % (m + 1); q = np.arange(n - 1)[:, None] * (m + 1); A, B2, C2, D = q + j, q + j2, q + (m + 1) + j2, q + (m + 1) + j; f = np.concatenate([np.stack([A, B2, C2], -1), np.stack([A, C2, D], -1)]).reshape(-1, 3); v = R.reshape(-1, 3); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
            if (fn * nn.reshape(-1, 3)[f].mean(1)).sum() < 0: f = f[:, ::-1]
            W = w.max(); u = np.concatenate([sa, [0]]); u = s.off[i, 0] + u * W / TILE[0]; uv = np.stack([np.tile(u, (n, 1)), np.tile((d / TILE[1] + s.off[i, 1])[:, None], (1, m + 1))], -1); t = (d / d[-1])[:, None]; col = (s.base[i] * (1 - t * t) + s.tips[i] * t * t) * (s.root + (1.08 - s.root) * np.minimum(1, t * 1.7)); gl = np.r_[1 + s.shine * (1 - 1.9 * np.abs(sa) ** 1.6), 1 - s.shine]
            V.append(v); F.append(f + o); N.append(nn.reshape(-1, 3)); C.append((col[:, None] * gl[None, :, None]).reshape(-1, 3)); U.append(uv.reshape(-1, 2)); E.append(np.repeat(.0020 + .0020 * rise(t[:, 0], .72, .86), m + 1)); o += len(v)
        V, F, N, C, U = np.vstack(V), np.vstack(F), np.vstack(N), np.vstack(C), np.vstack(U); hid = s.L(V) < -np.concatenate(E)          # 梢头弯得急，离自己太近的面别当成埋住了
        if s.cap: hid |= s.cap(V) < -.0012
        gone = hid[F].all(1); q = V[F[gone]]; q = np.concatenate([(q + np.roll(q, -1, 1)) / 2, q.mean(1, keepdims=True)], 1).reshape(-1, 3); in_ = s.L(q) < -.0034          # 三角形长，三个角都埋住了，中间不一定：边的中点和中心也要埋住才去掉
        if s.cap: in_ |= s.cap(q) < -.0012
        gone[gone] = in_.reshape(-1, 4).all(1); F = F[~gone]; e = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); F = F[e > 2e-8]; used, inv = np.unique(F, return_inverse=True); U = (U + [1, 0]) / [4, 8]; return V[used], inv.reshape(-1, 3), N[used], np.clip(C[used], 0, 1), U[used]


def calm(f, k, turns=6):
    """每个三角形归哪一束：三个邻居里有两个以上同归别的一束，就跟着改过去。零星的碎块没有了，贴图上的发丝才连得起来"""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); o = np.lexsort((e[:, 1], e[:, 0])); e, w = e[o], np.tile(np.arange(len(f)), 3)[o]; m = np.flatnonzero((e[1:] == e[:-1]).all(1)); near = np.full((len(f), 3), -1); at = np.zeros(len(f), int)
    for a, b in np.concatenate([np.column_stack([w[m], w[m + 1]]), np.column_stack([w[m + 1], w[m]])]):
        if at[a] < 3: near[a, at[a]] = b; at[a] += 1
    k = k.copy()
    for _ in range(turns): n = np.where(near >= 0, k[near], -1); a, b, c = n.T; new = np.where((a == b) | (a == c), a, np.where(b == c, b, -1)); hit = (new >= 0) & (new != k); k[hit] = new[hit]
    return k


class Sculpt(Hair):
    """整块雕出来的头发：发束和底层融在一起，只留下圆润的沟，适合波波头这类蓬松的发型。soft 是沟有多圆，tris 是这一块的面数，over 是另外盖在上面的发片，deep 是露出来的底层画深几成；ease 是量朝向时看多宽一圈，blend 是明暗跟邻居匀几遍，浅色的头发要大一些，不然一块块发花"""
    def __init__(s, S, cap, base, tip=None, var=.05, seed=1, streak=None, over=(), soft=.0030, tris=6500, h=.0025, box=((-.20, -.21, -.20), (.20, .19, .19)), around=4, shine=.30, deep=.25, fade=0, ease=.0006, blend=0):
        super().__init__(S, cap, base, tip, var, seed, streak, around, shine, fade=fade); s.deep, s.ease, s.blend, s.least = deep, ease, blend, .0045; s.L, s.soft, s.tris, s.h, s.box = Locks(s.S, soft), soft, tris, h, box; s.top = Hair(over, None, base, tip, var * 1.4, seed + 1, streak and (streak[0], .5), around) if len(over) else None

    def __call__(s, p): return add(s.L(p), s.cap(p), s.soft)

    def mesh(s):
        """每个三角形归最近的一束管：贴图坐标顺着那一束走，换了束的地方把点拆开；颜色在相邻两束之间匀开，看不出接缝"""
        v, f = mesh(s, *s.box, s.h, s.tris); c = v[f].mean(1); own = calm(f, s.L.S[s.L.query(c)[1]]); t = f.ravel(); S = np.repeat(own, 3); bare = np.repeat(s.L(c) > s.least, 3); key, first, inv = np.unique(np.column_stack([t, S * 2 + bare]), axis=0, return_index=True, return_inverse=True); t, S, bare = t[first], S[first], bare[first]; V = v[t]
        j = s.near(V, S); u, d = s.L.coord(V, j); N = unit(grad(s, V, s.ease)); col, U = s.paint(v, f, t, V, N, S, j, u, d)
        out = [V, inv.reshape(-1, 3), N, np.clip(col, 0, 1), np.clip((np.where(bare[:, None], PLAIN, np.column_stack([U, s.off[S, 1] + d / TILE[1]])) + [1, 0]) / [4, 8], 0, 1)]
        if s.top: q = s.top.mesh(); hid = s(q[0]) < -.0010; T = q[1][~hid[q[1]].all(1)]; w, i = np.unique(T, return_inverse=True); out = [np.vstack([a, b]) for a, b in zip(out, (q[0][w], i.reshape(-1, 3) + len(V), q[2][w], q[3][w], q[4][w]))]
        return out

    def paint(s, v, f, t, V, N, S, j, u, d):
        """v、f 是整块的点和三角形，t 是拆开以后的每个点原来是第几个，V、N 是它们的位置和法线，S 归哪一束、j 归哪一段，u、d 是在那一束上的横向、纵向位置。返回 (颜色, 贴图横着走到哪)"""
        e = np.array([s.L.T[s.L.S == i].max() for i in range(len(s.S))]); k = np.clip(d / e[S], 0, 1)[:, None]; col = (s.base[S] * (1 - k * k) + s.tips[S] * k * k) * (.90 + .15 * np.minimum(1, k * 1.7)); wd = np.array([s.L.W[s.L.S == i].max() for i in range(len(s.S))])[S]; col = col * (1 + s.shine * (1 - 1.9 * np.clip(np.abs(u) / (wd * .92), 0, 1)[:, None] ** 1.6)); m = np.zeros((len(v), 4)); np.add.at(m, t, np.column_stack([col, np.ones(len(t))])); col = (m[:, :3] / np.maximum(m[:, 3:], 1))[t] * (1 - s.deep * rise(s.L(V), .001, .012))[:, None]          # 露在外面的底层（脖子后面那一片）画深，也不铺发丝
        return col, s.off[S, 0] + u / TILE[0]

    def near(s, V, S):
        """点在指定的那一束上，离哪一段最近"""
        out = np.zeros(len(V), int); L = s.L
        for i in np.unique(S):
            m = S == i; j = np.flatnonzero(L.S == i); a, b = L.A[j], L.B[j]; ab = b - a; q = V[m][:, None] - a; t = np.clip((q * ab).sum(-1) / (ab * ab).sum(-1), 0, 1); out[m] = j[np.argmin(np.linalg.norm(q - ab * t[..., None], axis=-1), 1)]
        return out


class Coils(Sculpt):
    """一卷卷的大波浪（big、small 见 coils）：大卷、小股和底层融成一块，foot 是卷脚接到底层有多圆滑。贴图顺着大卷走，跟着粗细收放；影子偏暖，dark 是每股的边缘、根部、两卷中间的凹处各画暗几成，远看也分得出一层压一层"""
    def __init__(s, big, small, cap, base, dark=(.26, .10, .22), foot=.012, **k): super().__init__(big, cap, base, **k); s.all, s.sub, s.dark, s.foot, s.least = Locks([*big, *small], s.soft), Locks(small, s.soft), dark, foot, .0060

    def __call__(s, p): return add(s.all(p), s.cap(p), s.foot)

    def paint(s, v, f, t, V, N, S, j, u, d, reach=.0065):
        wide = lambda L, i, d: L.W[i, 0] + (L.W[i, 1] - L.W[i, 0]) * np.clip((d - L.T[i, 0]) / np.maximum(L.T[i, 1] - L.T[i, 0], 1e-6), 0, 1); each = lambda L, X: np.array([X[L.S == i].max() for i in range(L.S.max() + 1)]); edge, root, dent = s.dark
        e, i = s.sub.query(v); a, b = s.sub.coord(v, i); k = 1 - rise(e, .0003, .0020); q = 1 - (1 - edge * (np.clip(np.abs(a) / wide(s.sub, i, b), 0, 1) ** 2 * k + .30 * (1 - k))) * (1 - root * np.clip(1 - b / (.30 * each(s.sub, s.sub.T)[s.sub.S[i]]), 0, 1) ** 1.3 * k)          # 小股没露出表面的地方不画边
        p = V + N * reach; low = np.clip(1 - s(p) / np.maximum(np.linalg.norm(grad(s, p, .0008), axis=1), .35) / reach, 0, 1); q = 1 - (1 - blend(v, f, q, 2)[t]) * (1 - dent * low) * (1 - s.deep * rise(s.all(V), .001, .010))          # 沿法线走出去，离表面没远多少就是凹处
        return s.base[S] * (1 - q[:, None] * np.array([.90, 1.0, 1.06])), s.off[S, 0] + np.clip(u / wide(s.L, j, d), -1.1, 1.1) * each(s.L, s.L.W)[S] / TILE[0]


PLAIN = (.27, .85)                                                         # 贴图上没有浅丝的一点
MOVE = {'offset': [-1, 0], 'scale': [4, 8]}                                # 贴图坐标存在 0–1 里，材质里再换算回来


def hull(F, rx=.129, up=.125, down=.150, front=.134, back=.130, at=150, n=2.2, m=2.1, thick=.034, thin=.010, low=(150, 205), z=(-.03, .01), k=.010, least=.0075):
    """整个发型的外形：一个团子，鬓角那里慢慢贴到脸上（thick 头发多厚，thin 鬓角多厚，low 从第几行收到第几行，z 从多靠前开始收，least 别处最薄多厚）"""
    return lambda p: (lambda s: add(both(bun(p, (0, Y(at), 0), rx, up, down, front, back, n, m), s - thick + (thick - thin) * rise(row(p), *low) * rise(p[:, 2], *z), k), s - least, .012))(F.skull(p))


def cap(H, edge, t=-.0045):
    """垫在发束底下的一层，t 是比外形高出多少（负数就是缩进去）；edge 是发际线 [(角度, 第几行)…]"""
    e = line(edge); return lambda p: both(H(p) - t, (row(p) - e(np.degrees(np.abs(az(p))))) / 1000 * .75, .008)


def gap(H, left, right):
    """脸露出来的那个口子：left / right 是左右两边的边缘 [设计稿上的位置…]，从上到下。返回距离，口子里面为负"""
    L, R = ((lambda a: (row(a), np.degrees(az(a))))(spots(H, s)) for s in (left, right))
    return lambda p: np.maximum(np.degrees(az(p)) - np.interp(row(p), *L), np.interp(row(p), *R) - np.degrees(az(p))) * np.pi / 180 * np.hypot(p[:, 0], p[:, 2])


def swell(H, W, h=.0045, r=.030):
    """底层在发旋 W 那里垫高一点，从侧面看过去发旋底下才不会漏光"""
    return lambda p: H(p) - h * np.exp(-((p - W) ** 2).sum(1) / (r * r))


def puffs(H, at, a=.0120, r=.033, n=90, gap=.046, soft=False):
    """把光滑的外形弄成一团团的云：at 是一定要鼓起来的地方（设计坐标），别处自己补匀；a 鼓多高，r 每团多大，gap 团与团至少隔多远。团与团相接的地方是一道沟，soft 时没有沟，只是缓缓的起伏（上面要铺发束时用）"""
    C = onto(H, np.asarray(at, float), 0, 12)
    for c in spread(H, n): C = np.vstack([C, c]) if np.linalg.norm(C - c, axis=1).min() > gap else C
    T = cKDTree(C)
    if soft: return lambda p: H(p) - a * np.minimum(1.2, np.exp(-(T.query(p, 5)[0] / (.62 * r)) ** 2).sum(1))
    return lambda p: H(p) - a * np.maximum(0, 1 - (T.query(p)[0] / r) ** 2)


def shell(H, hole, t=-.0045, k=.018):
    """垫在发束底下的一层，脸前面开口；k 是口子边缘有多圆"""
    return lambda p: cut(H(p) - t, hole(p), k)


def spread(H, n, seed=0.0):
    """在壳上均匀撒点"""
    k = np.arange(n) + .5; y = 1 - 2 * k / n; r = np.sqrt(1 - y * y); a = np.pi * (1 + 5 ** .5) * k + seed; return onto(H, np.column_stack([r * np.sin(a), y, r * np.cos(a)]) * .13, 0, 12)


# —— 发型 ——
def crop(F, H, whorl=(-.012, .13, -.050), base='#343136', tip='#4f4a4f', seed=3, n=290, tips=None, edge=None, size=1.0, lift=.0045, wild=.28, jit=.0045, more=(), streak=None, shine=.12, seg=6):
    """清爽短发：从头顶的发旋一圈圈往外盖，梢头尖尖的、稍微翘起；前面是参差的刘海，两边露出耳朵。tips 是发梢到哪、edge 是底层到哪，都是 [(角度, 第几行)…]；more 是另外加的发束"""
    r = np.random.default_rng(seed); W = onto(H, np.array([whorl]))[0]; p = spread(H, n, .4); e = line(edge)(np.degrees(np.abs(az(p)))); p = p[row(p) < e - 4]; d = np.linalg.norm(p - W, axis=1); p = p[np.argsort(-d)]; d = -np.sort(-d); L = np.interp(d, [0, .05, .12, .25], [.060, .074, .084, .076]) * r.uniform(.86, 1.18, len(p)) * size; w = np.interp(d, [0, .06, .2], [.0115, .0145, .0140]) * r.uniform(.80, 1.18, len(p)) * size; side = r.normal(0, .30, len(p))[:, None]
    def go(q, t): o = unit(q - W); return o + np.cross(unit(grad(H, q)), o) * side * (1 - 1.7 * t) + V3(0, -.30, 0)
    up = np.where(r.random(len(p)) < wild, r.uniform(lift, lift * 2.4, len(p)), r.uniform(-.0010, lift, len(p))) * (1 - rise(row(p), 135, 165) * rise(p[:, 2], -.02, .01)); P, G = comb(H, p, go, L, seg, np.column_stack([np.full(len(p), -.0065), up]), 1.3, .7, .0, seed); P, G, ok = trim(P, G, line(tips), jit, seed); a = np.arange(7) * 2 * np.pi / 7 + .4; g = grad(H, W[None])[0]; x = unit(np.cross(g, V3(0, 0, 1))); y = np.cross(g, x); D = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y; S = np.cross(g, D); q = np.linspace(0, 1, 7)[None, :, None]; C = W + D[:, None] * (.004 + .034 * size * q) + S[:, None] * .014 * q ** 2; T, U = spline(H, C, 6, np.tile([-.004, -.0005, .0015, .0025, .0030, .0025, .0010], (7, 1))); more = [*more, *locks(T, U, .0105 * size, .0036 * size, 'leaf')]                    # 发旋上一小圈打着转的发片
    return Hair([*more, *locks(P, G, w[ok], w[ok] * .30, 'leaf')], cap(H, edge), base, tip, .07, seed, streak, 3, shine)


def window(front, side):
    """脸露出来的口子：front 是正面看的发际线 [(离中线, 第几行)…]，再往外就全露；side 是侧面看头发的前沿 [(第几行, 前后)…]。返回距离，口子里面为负"""
    X, R = np.array(sorted(front), float).T; r, z = np.array(side, float).T; return lambda p: np.maximum(np.interp(row(p), r, z) - p[:, 2], (np.interp(p[:, 0], X, R, -60, -60) - row(p)) / 1000)


def whorl(H, W, n=7, r=.060, w=.0150, h=.36, turn=.5, lift=(-.004, .0010, .0030, .0040, .0045), start=.3, kind='feather', seg=8):
    """发旋：一小圈从 W 往四周散开的发束，把头顶盖严"""
    a = np.arange(n) * 2 * np.pi / n + start; g = unit(grad(H, W[None]))[0]; x = unit(np.cross(g, V3(0, 0, 1))); y = np.cross(g, x); D = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y; q = np.linspace(0, 1, 5)[None, :, None]; C = W + D[:, None] * r * q + np.cross(g, D)[:, None] * r * turn * q ** 2; P, G = spline(H, onto(H, C.reshape(-1, 3), 0).reshape(C.shape), seg, np.tile(lift, (n, 1))); return locks(P, G, w, w * h, kind)


def bevel(H, edge, out=.010, k=.022):
    """把外形在脸旁边削成一个斜面：从贴着脸的发际线 edge [(第几行, 离中线, 前后)…] 往外、往后展开，正面就看得到两鬓的头发。返回 (新的外形, 沿斜面离发际线多远)"""
    r, x, z = np.array(sorted(edge), float).T; at = lambda p: (np.abs(p[:, 0]) - np.interp(row(p), r, x), p[:, 2] - np.interp(row(p), r, z))
    return lambda p: (lambda a, b: both(H(p), a * .72 + b * .69 - out, k))(*at(p)), lambda p: (lambda a, b: a * .69 - b * .72)(*at(p))


def coils(id, H, groups, h=.66, wide=1.10, relief=.0030, thick=.80, seg=.0070, tail=.40, head=.25, most=.030):
    """照 hairdo.py 里描下来的一卷卷铺大波浪：并排的几股合成一大卷，大卷管体积，拱起 h 成；小股浮在卷面上，比卷面高出 relief、自己拱起 thick 成，所以每一卷上都有几道圆润的沟。根埋进前一卷底下，根和梢各收窄 head、tail 成，wide 是每股放宽几成（盖住旁边的缝），seg 是每段多长，most 是半卷最宽多少。返回 (大卷, 小股)，给 Coils 用"""
    big, small, s = [], [], np.linspace(0, 1, 49); J = [g for v in groups for g in rolls(id, v)]; C, n = spots(H, [q for g, _ in J for P, _ in g for q in P]), 0; at = lambda V, x: np.column_stack([np.interp(x, np.arange(len(V)), c) for c in V.T]); size = lambda P: np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    for g, up in J:
        M = []
        for P, w in g: m = len(P); q = spline(H, C[None, n:n + m], 96, np.zeros((1, m)))[0][0]; n += m; d = size(q); x = np.interp(s * d[-1], d, np.arange(97)); M.append((at(q, x), np.interp(x / 96 * (m - 1), np.arange(m), w) * wide))
        (a, u), (b, v) = M[0], M[-1]; e = unit(a - b) if len(M) > 1 else np.zeros_like(a); A, B = a + e * u[:, None], b - e * v[:, None]; c = (A + B) / 2; W = np.linalg.norm(A - B, axis=1) / 2 if len(M) > 1 else u; k = np.clip(np.minimum(s, 1 - s) * 16, 0, 1)[:, None]          # 大卷从头一股的外边到最后一股的外边，走向匀一匀才圆滑
        c = gaussian_filter1d(c, 2.2, axis=0, mode='nearest') * k + c * (1 - k); W = np.clip(gaussian_filter1d(W, 1.6, mode='nearest'), .0015, most) * (1 - tail * np.clip((s - .76) / .24, 0, 1) ** 1.5) * (1 - head * np.clip(1 - s / .20, 0, 1) ** 1.5); o = up - .0070 * np.clip(1 - s / .15, 0, 1) - .0025 * np.clip((s - .86) / .14, 0, 1); x = np.linspace(0, 48, int(np.clip(size(c)[-1] / seg, 8, 60)) + 1)
        def put(out, q, lift, w, t): f = lambda y: np.interp(x, np.arange(49), y); P = onto(H, at(q, x), f(lift), 9); out.append((P, np.maximum(f(w), .0008), np.maximum(f(w) * t, .0006), steady(P, unit(grad(H, P)))))
        put(big, c, o, W, h)
        for q, w in M[:len(M) * (len(M) > 1)]: r = np.linalg.norm(q[:, None] - c[None], axis=2); i = r.argmin(1); put(small, q, o + h * W[i] * np.sqrt(1 - np.clip(r.min(1) / W[i], 0, 1) ** 2) + relief - w * thick, w, thick)          # 离大卷中线多远，就坐在卷面多高的地方
    return big, small


def dress(id, H, h=.45, lift=(-.010, .004, .003), kind='curl', seg=16, views='flb', wide=1.0, up=0.0, seed=1, even=False):
    """照 hairdo.py 里从设计稿描下来的中心线摆一头头发；从左侧看的那些左右各放一份。写在前面的是上面一层，up 是最上层比最下层多垫高多少；even 时弯的地方多放几个点（见 evenly）"""
    r = np.random.default_rng(seed); J = []
    for v in views:
        L = read(id, v)
        for i, (q, e, w) in enumerate(L):
            t = up * (1 - i / max(1, len(L) - 1)) + r.uniform(-.0006, .0006); J += [([(s or k, a, b) for k, a, b in q], e, w * wide, t) for s in (('l', 'r') if v == 'l' else (None,))]
    C, S, n = spots(H, [p for q, *_ in J for p in q]), [], 0
    for q, e, w, t in J: m = len(q); P, G = spline(H, C[None, n:n + m], seg * 4 if even else seg, np.interp(np.linspace(0, 1, m), np.linspace(0, 1, len(lift)), lift)[None] + t * np.minimum(1, np.linspace(0, 5, m)) + e); n += m; G = steady(P[0], G[0]); q, g, x = evenly(P[0], G, seg, kind) if even else (P[0], G, None); S += locks(q[None], g[None], w, w * h, kind, x)
    return S


def under(H, W, low, n=22, wide=1.25, h=.22, lift=(-.009, -.006, -.0055, -.0055, -.006, -.007), wave=.07, seg=12, kind='long', seed=1):
    """最底下的一圈：从发旋往四周一直梳到发尾，垫在一束束头发的空当底下，看进去还是头发。low 是 [(绕头几度，左边为正, 梢头到第几行)…]，n 是一圈几束，wave 是左右摆多少（弧度）"""
    r = np.random.default_rng(seed); e = line(low); C = []
    for a in (np.arange(n) + .5) * 2 * np.pi / n - np.pi: b = float(e(np.degrees(a))) + r.uniform(-4, 4); top = row(W[None])[0]; s = r.uniform(0, 6.28); C += [('a', a + wave * np.sin(s + t * 5), top + (b - top) * t) for t in (.30, .48, .66, .83, 1)]
    A = spots(H, C).reshape(n, 5, 3); w = np.array([np.hypot(q[:, 0], q[:, 2]).max() for q in A]) * np.pi / n * wide; A = np.concatenate([np.repeat(W[None, None], n, 0), onto(H, (A[:, 0] + W) / 2, .004)[:, None], A], 1); P, G = spline(H, A, seg, np.tile(np.interp(np.linspace(0, 1, 7), np.linspace(0, 1, len(lift)), lift), (n, 1))); return locks(P, G, w, w * h, kind)


def waves(H, way, keep, order, w, h, L, lift=(-.010, .002, .004), root=-.004, hook=.9, side=None, seg=14, kind='curl', gap=.84, tail=.24, dots=1500, over=(), cover=1.0, vary=.0022, seed=1, bend=3.0):
    """一层压一层的发束。way(点, 法线) 是每一点头发的走向，顺着同一个走向长出来的发束互相平行、不会打架；从 order 最小的地方（发际线、发旋）排起，后一束从前一束的梢头底下接着长，直到盖满 keep 为正的地方。
    root 是发际线上那些束的根离壳多远，hook 是梢头多转多少（弧度），side(点) 是往哪边转，gap 是相邻两束隔几个半宽，tail 是梢头留几成压在下一束上面，over 是已经摆好的发束，cover 是它们从根起几成算盖住了（剩下的梢头被后面的压住），bend 越小弯得越早（3 只弯梢头，1.5 是大波浪）"""
    r = np.random.default_rng(seed); p = spread(H, dots, seed); p = p[keep(p) > 0]; s = order(p) + r.uniform(0, .006, len(p)); free = np.ones(len(p), bool); out = []
    for P, W, _, _ in over: m = max(3, int(len(P) * cover)); free &= (np.linalg.norm(p[:, None] - P[None, :m], axis=2) / np.maximum(W[:m], .004)[None]).min(1) > .80
    def step(q, t, a): g = unit(grad(H, q[None])); d = way(q[None], g)[0]; g = g[0]; d = unit(d - g * (d @ g)); return onto(H, (q + t * (d * np.cos(a) + np.cross(g, d) * np.sin(a)))[None], 0, 2)[0]
    while free.any():
        i = np.flatnonzero(free)[np.argmin(s[free])]; l, g = L * r.uniform(.84, 1.18), w * r.uniform(.88, 1.14); q, P = p[i], []; k = 1. if side is None else side(p[i])
        for _ in range(2):                                                    # 根往上游多伸一点，藏进前一束底下
            u = step(q, -l / seg, 0)
            if keep(u[None])[0] < 0: break
            P.insert(0, u); q = u
        a = lift[0] if len(P) == 2 else root; P.append(p[i]); q = p[i]
        for j in range(seg):
            q = step(q, l / seg, k * hook * ((j + .5) / seg) ** bend)
            if keep(q[None])[0] < -.004: break
            P.append(q)
        P = np.array(P); free[i] = False
        if len(P) < 6: continue
        m = max(4, int(len(P) * (1 - tail))); free &= np.linalg.norm(p[:, None] - P[None, :m], axis=2).min(1) > g * gap; v = r.normal(0, vary); c = np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(lift)), (a, *[x + v for x in lift[1:]])); Q, G = spline(H, P[None], seg + 2, c[None]); out += locks(Q, G, g, g * h, kind)
    return out


# —— 会飘的部分：弹性骨头。做法参考 three-vrm 的 SpringBone：一串骨头加一个末端，运行时按惯性、重力和回弹摆动 ——
class Sway:
    """bones [(名字, 父骨头, 位置)…]；chains [(这一串的骨头名, 末端位置, 回弹, 阻尼, 重力, 粗细)…]；weights(p, 序号表, 原来的权重) 给出蒙皮权重"""
    def __init__(s, bones, chains, weights): s.bones, s.chains, s.weights = bones, chains, weights


def swing(top, low, joints=1, angles=(-150, -92, -38, 38, 92, 150), r=(.128, .118), z=-.010, stiff=1.2, drag=.32, grav=.20, tag='hair', amount=1.0):
    """绕头一圈的几串：从第 top 行往下到第 low 行，越低摆得越多。r 是这一圈左右、前后的半径"""
    A = np.radians(angles); ys = np.linspace(Y(top), Y(low), joints + 1); at = lambda a, y: V3(np.sin(a) * r[0], y, np.cos(a) * r[1] + z); bones, chains = [], []
    for i, a in enumerate(A):
        names = [f'{tag}{i}{"abc"[j]}' for j in range(joints)]; bones += [(n, names[j - 1] if j else 'head', at(a, ys[j])) for j, n in enumerate(names)]; chains.append((names, at(a, ys[-1]), stiff, drag, grav, .007))
    def weights(p, order, w):
        a = az(p); t = np.clip((row(p) - top) / (low - top), 0, 1); k = rise(t, 0, .6) * amount; out = w * (1 - k)[:, None]; g = np.r_[A, A[0] + 2 * np.pi]; q = np.where(a < A[0], a + 2 * np.pi, a); i = np.clip(np.searchsorted(g, q, 'right') - 1, 0, len(A) - 1); f = rise(np.clip((q - g[i]) / (g[i + 1] - g[i]), 0, 1), .1, .9)
        for side, m in ((i, 1 - f), ((i + 1) % len(A), f)):
            for j in range(joints): lo, hi = j / joints, (j + 1) / joints; h = (rise(t, lo - .12, lo + .12) if j else 1) * (1 - rise(t, hi - .12, hi + .12) if j < joints - 1 else 1); c = np.array([order.index(f'{tag}{n}{"abc"[j]}') for n in range(len(A))])[side]; np.add.at(out, (np.arange(len(p)), c), k * m * h)
        return out
    return Sway(bones, chains, weights)


def dangle(name, parent, pts, stiff=.6, drag=.35, grav=.6, r=.004, soft=.007, near=None):
    """垂下来的一根：绳子、胡子。pts 从挂点到末端；near(p) 给出每个点跟着它摆的程度"""
    names = [f'{name}{"abc"[j]}' for j in range(len(pts) - 1)]; bones = [(n, names[j - 1] if j else parent, np.asarray(pts[j], float)) for j, n in enumerate(names)]; y = np.array([q[1] for q in pts])
    def weights(p, order, w):
        k = np.ones(len(p)) if near is None else near(p); t = p[:, 1]; out = w * 1.; a = k * rise(-t, -y[0], -y[0] + soft); out *= (1 - a)[:, None]
        for j, n in enumerate(names): h = (rise(-t, -y[j] - soft, -y[j] + soft) if j else 1) * (1 - rise(-t, -y[j + 1] - soft, -y[j + 1] + soft) if j < len(names) - 1 else 1); out[:, order.index(n)] += a * h
        return out
    return Sway(bones, [(names, np.asarray(pts[-1], float), stiff, drag, grav, r)], weights)
