"""头发：从头皮上的发根出发，一步步贴着头形往外梳，受重力下垂，做出一条条发束。"""
import numpy as np
from sdf import V3, Locks, add, both, grad, rise, rot, unit
from figure import HC, K

UP = V3(0, 1, 0)


def up(p): return (p[:, 1] - HC[1]) / K   # 高度，以头的中心为 0，单位是没放大前的米
def az(p): return np.arctan2(p[:, 0], p[:, 2] - HC[2] + 0.012)   # 0 是正前方，±π 是后脑勺


def roots(H, n, seed, line, top=0.0):
    """在头皮上均匀撒 n 个发根；line 是 [(角度, 发际线高度)…]"""
    k = np.arange(n * 4) + 0.5; y = 1 - 2 * k / (n * 4); r = np.sqrt(1 - y * y); a = np.pi * (1 + 5 ** 0.5) * k + seed; d = np.column_stack([r * np.sin(a), y, r * np.cos(a)]); p = onto(H, HC + d * 0.17); return p[up(p) > edge(p, line) + top]


def onto(H, p, off=0.0):
    for _ in range(6): g = unit(grad(H, p)); p = p - g * (H(p) - off)[:, None]
    return p


def edge(p, line): a, y = np.array(line, float).T; return np.interp(np.degrees(np.abs(az(p))), a, y)


def cap(H, line, t, soft=0.012):
    """贴着头皮的底层，免得发束之间露出头皮"""
    def f(p): return both(H(p) - t, (edge(p, line) - up(p)) * 0.75 * K, soft)
    return f


def comb(H, p, v, L, n=11, lift=(0.010, 0.016), cling=0.55, grav=0.0, flow=None, wob=0.0, seed=0, keep=None, ease=1.0):
    """从 p 出发沿 v 梳出去。L 每根的长度；lift 离头皮多远（根、梢）；cling 贴头的程度；grav 下垂；keep 是要避开的身体"""
    r = np.random.default_rng(seed); N = len(p); L = np.broadcast_to(np.asarray(L, float), (N,)); v = unit(v); v = v.copy(); lift = np.broadcast_to(np.asarray(lift, float).reshape(-1, 2) if np.ndim(lift) > 1 else np.asarray(lift, float), (N, 2)); g = unit(grad(H, p)); p = p + g * lift[:, :1]; P, G = [p], [g]; ph = r.uniform(0, 6.28, (N, 2))
    for i in range(n):
        t = (i + 1) / n; a = v.copy()
        if flow is not None: a = a + flow(p, t)
        a = a - UP * grav * (0.35 + t)
        if wob: s = np.cross(g, v); a = a + s * (wob * np.sin(ph[:, 0] + t * 7.0))[:, None] + g * (0.5 * wob * np.sin(ph[:, 1] + t * 6.0))[:, None]
        v = unit(a); q = p + v * (L / n)[:, None]; d = H(q); g = unit(grad(H, q)); o = lift[:, 0] + (lift[:, 1] - lift[:, 0]) * t ** ease; q = q + g * np.where(d < o, o - d, (o - d) * cling * np.clip(1 - (d - o) / 0.05, 0, 1))[:, None]
        if keep is not None: e = keep(q); m = e < 0.010; q[m] += unit(grad(keep, q[m])) * (0.010 - e[m])[:, None]
        v = unit(q - p); p = q; P.append(p); G.append(g)
    return np.stack(P, 1), np.stack(G, 1)


def curl(P, G, R, turns, seed=0, start=0.15):
    """把直的发束绕成卷。R 卷的半径，turns 卷几圈"""
    r = np.random.default_rng(seed); N, n = P.shape[:2]; m = int(max(n, turns * 9)); t = np.linspace(0, 1, m); s = np.linspace(0, 1, n); Q = np.stack([[np.interp(t, s, P[i, :, k]) for k in range(3)] for i in range(N)]).transpose(0, 2, 1); M = np.stack([[np.interp(t, s, G[i, :, k]) for k in range(3)] for i in range(N)]).transpose(0, 2, 1)
    T = unit(np.gradient(Q, axis=1)); B = unit(np.cross(T, M)); M = np.cross(B, T); ph = r.uniform(0, 6.28, (N, 1)); sg = r.choice([-1, 1], (N, 1)); a = ph + sg * 2 * np.pi * turns * t[None]; R = np.broadcast_to(np.asarray(R, float), (N,))[:, None] * rise(t, 0, start)[None]; off = M * (np.cos(a) * R)[..., None] + B * (np.sin(a) * R)[..., None]
    return Q + off, M


def lock(P, G, w, h, tip=0.18, root=0.8, bell=0.5):
    """给每条发束粗细：根部 root 倍，中段最宽，尾端收成 tip 倍"""
    n = P.shape[1]; t = np.linspace(0, 1, n); f = np.interp(t, [0, bell, 1], [root, 1, tip]); w, h = np.broadcast_to(w, (len(P),)), np.broadcast_to(h, (len(P),)); return [(P[i], np.maximum(w[i] * f, 0.0016), np.maximum(h[i] * f ** 0.8, 0.0014), G[i]) for i in range(len(P))]


def away(c):
    """从旋 c 向四周散开的方向"""
    return lambda p: unit(p - c)


def tangent(H, p, d): g = unit(grad(H, p)); d = d - g * np.einsum('ij,ij->i', d, g)[:, None]; return unit(d)


def trim(P, G, limit, jit=0.006, seed=0):
    """按 limit（[(角度, 最低高度)…]）把发梢剪齐，jit 是参差"""
    r = np.random.default_rng(seed); a, y = np.array(limit, float).T; n = P.shape[1]; s = np.arange(n); P, G = P.copy(), G.copy()
    for i in range(len(P)):
        low = up(P[i]) < np.interp(np.degrees(np.abs(az(P[i]))), a, y) + r.normal(0, jit); low[:3] = False
        if low.any(): e = max(3, int(np.argmax(low))); t = np.linspace(0, e, n); P[i] = np.column_stack([np.interp(t, s, P[i, :, k]) for k in range(3)]); G[i] = unit(np.column_stack([np.interp(t, s, G[i, :, k]) for k in range(3)]))
    return P, G


def radial(p): d = p - HC; d[:, 1] = 0; return unit(d)


def hull(F):
    """头形加上耳朵的位置，盖住耳朵的发型贴着它长"""
    from sdf import egg
    return lambda p: add(F.skull(p), egg(np.column_stack([np.abs(p[:, 0]), p[:, 1:]]) - HC * V3(0, 1, 1), V3(.128 * F.wide, -.010, -.014) * K, V3(.026, .046, .036) * K), .040)


def finish(S, H, line, t=0.0085, k=0.0018, soft=0.004):
    L = Locks(S, k); c = cap(H, line, t); return lambda q: add(L(q), c(q), soft), L


def parted(H, r, n, A, B, spread, jit=0.004):
    """沿头路 A→B 两边交替取发根；返回发根、左右、前后位置"""
    s = np.repeat((np.arange(n) + r.uniform(0, 1)) / n, 2); g = np.tile([-1.0, 1.0], n); p = np.asarray(A) + (np.asarray(B) - np.asarray(A)) * s[:, None] + r.normal(0, jit, (2 * n, 3)); p[:, 0] += g * spread; return onto(H, HC + K * p), g, s


# —— 发型 ——
def crop(F, seed=3, sweep=0.50, up_=1.0, line=None, long=1.0):
    """短发：头顶蓬松，刘海斜着往一边扫，两侧剪短露出耳朵"""
    H = F.skull; r = np.random.default_rng(seed); line = line or [(0, .086), (35, .082), (55, .064), (70, .040), (80, .022), (92, .044), (108, .030), (124, -.030), (180, -.070)]; whorl = HC + K * V3(-.010, .116, -.060)
    p = roots(H, 130, 0.3, line); y, a = up(p), az(p); top = (y > .080) & (np.abs(a) < 2.2); f, g = p[top], p[~top]; S = []
    for j, (lift, scale, w0) in enumerate(((.009, 1.0, .0150), (.019 * up_, .92, .0125), (.027 * up_, .80, .0095))):          # 三层，越往上越细越翘
        q = onto(H, f[r.random(len(f)) < (1, .85, .55)[j]] + r.normal(0, .007, (1, 3))); v = tangent(H, q, unit(q - whorl) * .8 + V3(sweep, 0, .60)); front = np.clip((q[:, 2] - HC[2]) / .10, 0, 1); L = (.150 - .070 * front) * long * scale * r.uniform(.85, 1.2, len(q)); w = w0 * r.uniform(.8, 1.15, len(q))
        P, G = comb(H, q, v, L, 11, np.column_stack([np.full(len(q), lift * .45), lift + r.uniform(-.002, .007, len(q))]), .45, .06, lambda q, t: np.tile(V3(.32 * sweep, -.05 - .20 * t, .02), (len(q), 1)), .10, seed + j, None, .5); S += lock(P, G, w, w * .55, .06, .35, .45)
    v = tangent(H, g, unit(g - whorl) + V3(0, -.9, -.30)); P, G = comb(H, g, v, r.uniform(.040, .062, len(g)), 6, (.0065, .0095), .8, .25, None, .10, seed + 5); w = r.uniform(.010, .013, len(g)); S += lock(P, G, w, w * .46, .10, .6, .4); return finish(S, H, line)


def bob(F, seed=5, part=.030, end=-.118, wave=0.05, layers=((.010, 32), (.018, 28), (.025, 20)), out=-0.40, long=.32, jit=.005, w0=.0155, open_=.0):
    """头路两边分开、垂到下巴的直发，盖住耳朵；open_ 让前面多露一点脸"""
    H = hull(F); r = np.random.default_rng(seed); line = [(0, .092), (25, .088), (48, .066), (66, .030), (90, .0), (115, -.05), (180, -.092)]; A, B = V3(part, .098, .080), V3(part * .35, .124, -.045); S = []; crown = HC + K * B
    for j, (lift, n) in enumerate(layers):
        p, g, s = parted(H, r, n, A, B, .003); v = np.column_stack([g, np.full(len(g), -.10), (.42 - open_) * (1 - s) ** 1.5 - .30 * s + r.normal(0, .05, len(g))]); m = n; a = np.radians(np.linspace(98, 262, m) + r.normal(0, 3, m)); u = np.column_stack([np.sin(a), np.zeros(m), np.cos(a)]); q = onto(H, crown + K * .010 * u)
        p, v = np.vstack([p, q]), tangent(H, np.vstack([p, q]), np.vstack([v, u])); lf = lift + r.uniform(-.002, .003, len(p)); flow = lambda q, t: radial(q) * out * max(0, t - .72) * 4 + np.where((q[:, 2:3] > HC[2] + .03) & (up(q)[:, None] > .02), V3(0, -.05, -.16 - open_), V3(0, 0, 0))
        P, G = comb(H, p, v, long * r.uniform(.98, 1.04, len(p)), 18, np.column_stack([np.full(len(p), lift * .5), lf]), .22, .34, flow, wave, seed + j, None, .4); P, G = trim(P, G, [(0, end + .010 * j), (180, end + .008 * j)], jit, seed + j)
        w = w0 * r.uniform(.85, 1.2, len(p)) * (1 - .12 * j); S += lock(P, G, w, w * .50, .30, .35, .60)
    return finish(S, H, line, .0095)


def mane(F, seed=6, part=.018, end=.800, wave=.10, layers=((.010, 34), (.018, 28), (.025, 18)), w0=.0150, body=None):
    """披肩长发：头路两边分开，前面几束搭到胸前，后面的披在背上"""
    H = hull(F); r = np.random.default_rng(seed); line = [(0, .092), (25, .088), (48, .066), (66, .030), (90, .0), (115, -.05), (180, -.092)]; A, B = V3(part, .098, .080), V3(part * .35, .124, -.045); S = []; crown = HC + K * B
    for j, (lift, n) in enumerate(layers):
        p, g, s = parted(H, r, n, A, B, .003); v = np.column_stack([g, np.full(len(g), -.10), .34 * (1 - s) ** 1.5 - .30 * s + r.normal(0, .05, len(g))]); m = n; a = np.radians(np.linspace(98, 262, m) + r.normal(0, 3, m)); u = np.column_stack([np.sin(a), np.zeros(m), np.cos(a)]); q = onto(H, crown + K * .010 * u); p, v = np.vstack([p, q]), tangent(H, np.vstack([p, q]), np.vstack([v, u]))
        sd = np.r_[g, np.sign(np.sin(a))]; front = np.r_[s < .52, np.zeros(m, bool)]; tx = np.where(front, sd * (.112 + r.uniform(-.016, .022, len(p))), np.r_[g * r.uniform(.07, .13, len(g)), np.sin(a) * .125]); tz = np.where(front, .070 + r.uniform(-.03, .03, len(p)), -.165)
        def flow(q, t, tx=tx, tz=tz):
            low = np.clip((HC[1] - .02 - q[:, 1]) / .14, 0, 1)[:, None]; pull = np.column_stack([tx - q[:, 0], np.zeros(len(q)), tz - q[:, 2]]) * 7; hi = np.where((q[:, 2:3] > HC[2] + .03) & (up(q)[:, None] > .02), V3(0, -.05, -.18), V3(0, 0, 0)); return pull * low + hi
        P, G = comb(H, p, v, (.62 - .05 * j) * r.uniform(.95, 1.03, len(p)), 26, np.column_stack([np.full(len(p), lift * .5), lift + r.uniform(-.002, .003, len(p))]), .20, .42, flow, wave, seed + j, body, .4); w = w0 * r.uniform(.8, 1.2, len(p)) * (1 - .12 * j)
        lim = (end - HC[1]) / K; P, G = trim(P, G, [(0, lim + .02 * j), (180, lim + .02 * j)], .020, seed + j); S += lock(P, G, w, w * .52, .12, .35, .60)
    return finish(S, H, line, .0095)


def shag(F, seed=7, end=-.112, fringe=.036, vol=1.0):
    """层次短发：从头顶向四周散开，齐刘海，盖住耳朵，圆鼓鼓的，发尾碎"""
    H = hull(F); r = np.random.default_rng(seed); line = [(0, .090), (40, .084), (60, .050), (80, .0), (110, -.05), (180, -.092)]; whorl = V3(.004, .130, -.012); S = []; lim = lambda j: [(0, fringe - .001 * j), (34, fringe - .003), (46, fringe - .024), (56, end + .050 + .020 * j), (74, end + .030 * j), (180, end - .004 + .026 * j)]
    for j, (lift, n, w0) in enumerate(((.012, 64, .0170), (.024 * vol, 62, .0155), (.036 * vol, 52, .0135), (.043 * vol, 30, .0100))):
        a = np.linspace(0, 2 * np.pi, n, endpoint=False) + r.normal(0, .05, n); d = np.column_stack([np.sin(a), np.zeros(n), np.cos(a)]); rr = r.uniform(.010, .046, n)[:, None]; p = onto(H, HC + K * (whorl + d * rr)); v = tangent(H, p, d + r.normal(0, .10, (n, 3))); lf = lift + r.uniform(-.003, .004, n); flow = lambda q, t: radial(q) * (-.35 * max(0, .92 - t) * (up(q) < -.02) + 1.1 * max(0, t - .86))[:, None] * (np.abs(az(q)) > .8)[:, None]
        P, G = comb(H, p, v, .38 - .03 * j, 20, np.column_stack([np.full(n, lift * .5), lf]), .30, .30, flow, .08, seed + j, None, .35); P, G = trim(P, G, lim(j), .008, seed + j); w = w0 * r.uniform(.8, 1.2, n); S += lock(P, G, w, w * .55, .10, .35, .58)
    return finish(S, H, line, .0110)


def curls(F, seed=9, n=120, L=(.050, .075), lift=.026, R=.0095, turns=1.15, w=.0120, line=None, end=None, back=.55, part=None, t=.012, grav=.05, k=.0040, hang=0.0, over=False, brush=False):
    """卷发：发根撒满头皮，每束绕成软软的卷；part 是头路的位置，hang 让发束垂下来，over 盖住耳朵，brush 前额往上往后梳"""
    H = hull(F) if over else F.skull; r = np.random.default_rng(seed); line = line or [(0, .088), (35, .084), (55, .066), (72, .034), (90, .022), (112, -.02), (135, -.06), (180, -.082)]; p = roots(H, n, 0.7, line, -.004); a = az(p); front = np.clip(np.cos(a), 0, 1)[:, None]; c = HC + K * V3(part or 0, .112, -.030); v = unit(p - c) + V3(0, .15, -back) * front
    if brush: v = unit(p - HC - K * V3(0, -.030, .105)) + V3(0, .25, -.55) * front
    if part is not None: v = v + np.column_stack([np.sign(p[:, 0] - K * part) * 1.2, np.zeros(len(p)), np.zeros(len(p))]) * front
    m = np.radians(np.linspace(-52, 52, 15)); e = onto(H, HC + K * np.column_stack([np.sin(m) * .12, np.interp(np.abs(m), [0, .6, .91], [.094, .088, .070]), np.cos(m) * .11])); p = np.vstack([p, e]); v = np.vstack([v, np.column_stack([np.sin(m) * .9, np.full(15, 1.0), np.full(15, -.25)]) if brush else np.column_stack([np.sin(m) * 1.2 + np.sign(np.sin(m) - (part or 0) * 8) * .9, np.full(15, .25 if part is None else -.25), np.full(15, .20)])]); v = tangent(H, p, v)          # 沿前额发际线补一排，盖住边
    P, G = comb(H, p, v, r.uniform(*L, len(p)), 9, np.column_stack([np.full(len(p), .007), lift * r.uniform(.60, 1.15, len(p))]), .30, grav, lambda q, t: np.tile(V3(0, -hang * t, 0), (len(q), 1)), .18, seed, None, .7)
    if end is not None: P, G = trim(P, G, end, .008, seed)
    Q, M = curl(P, G, R * r.uniform(.75, 1.25, len(p)), turns, seed); w = w * r.uniform(.85, 1.2, len(p)); S = lock(Q, M, w, w * .80, .40, .55, .5); return finish(S, H, line, t, k, .008)


def fringe_of_hair(F, seed=4, lo=-.075, hi=.050, L=.045):
    """帽子下面、秃顶两边的短发：只长在两侧和后脑"""
    H = F.skull; r = np.random.default_rng(seed); line = [(0, .3), (62, .3), (72, .030), (80, .022), (92, .044), (108, .020), (124, -.030), (180, lo)]; p = roots(H, 210, 0.5, line); p = p[up(p) < hi + .005 * np.sin(az(p) * 11 + 1) + .003 * np.sin(az(p) * 23)]; v = tangent(H, p, V3(0, -1, 0) + unit(p - HC) * V3(0, 0, .9)); P, G = comb(H, p, v, L * r.uniform(.8, 1.2, len(p)), 6, (.0055, .0115), .7, .1, None, .16, seed); w = r.uniform(.0085, .0115, len(p)); S = lock(P, G, w, w * .55, .10, .7, .4); k = Locks(S, .0018); c = cap(H, line, .0065); return lambda q: add(k(q), np.maximum(c(q), (up(q) - hi - .005 * np.sin(az(q) * 11 + 1) - .003 * np.sin(az(q) * 23)) * K * .75), .004), k


# —— 会飘的部分：弹性骨头。做法参考 three-vrm 的 SpringBone：一串骨头加一个末端，运行时按惯性、重力和回弹摆动 ——
class Sway:
    """bones [(名字, 父骨头, 位置)…]；chains [(这一串的骨头名, 末端位置, 回弹, 阻尼, 重力, 粗细)…]；weights(p, 序号表, 原来的权重) 给出蒙皮权重"""
    def __init__(s, bones, chains, weights): s.bones, s.chains, s.weights = bones, chains, weights


def swing(F, low, joints=2, angles=(-150, -92, -38, 38, 92, 150), top=.004, r=.128, stiff=1.0, drag=.32, grav=.25, tag='hair', amount=1.0):
    """绕头一圈的几串：从耳朵高度往下，发梢越低摆得越多。low 是发梢高度（没放大的米，相对头中心）"""
    A = np.radians(angles); ys = np.linspace(top, low, joints + 1); at = lambda a, y: HC + K * V3(np.sin(a) * r * F.wide * 1.02, y, np.cos(a) * r - .012); bones, chains = [], []
    for i, a in enumerate(A):
        names = [f'{tag}{i}{"abc"[j]}' for j in range(joints)]; bones += [(n, names[j - 1] if j else 'head', at(a, ys[j])) for j, n in enumerate(names)]; chains.append((names, at(a, ys[-1]), stiff, drag, grav, .012))
    def weights(p, order, w):
        y = up(p); a = az(p); t = np.clip((top - y) / (top - low), 0, 1); k = rise(t, 0, .42) * amount; out = w.copy(); out *= (1 - k)[:, None]; g = np.r_[A, A[0] + 2 * np.pi]; q = np.where(a < A[0], a + 2 * np.pi, a); i = np.clip(np.searchsorted(g, q, 'right') - 1, 0, len(A) - 1); f = np.clip((q - g[i]) / (g[i + 1] - g[i]), 0, 1); f = rise(f, .1, .9)
        for side, m in ((i, 1 - f), ((i + 1) % len(A), f)):
            for j in range(joints): lo_, hi = j / joints, (j + 1) / joints; h = (rise(t, lo_ - .12, lo_ + .12) if j else 1) * (1 - rise(t, hi - .12, hi + .12) if j < joints - 1 else 1); c = np.array([order.index(f'{tag}{n}{"abc"[j]}') for n in range(len(A))])[side]; np.add.at(out, (np.arange(len(p)), c), k * m * h)
        return out
    return Sway(bones, chains, weights)


def dangle(name, parent, pts, stiff=.6, drag=.35, grav=.6, r=.006, soft=.012, near=None):
    """垂下来的一根：绳子、胡子。pts 从挂点到末端；near(p) 给出每个点跟着它摆的程度"""
    names = [f'{name}{"abc"[j]}' for j in range(len(pts) - 1)]; bones = [(n, names[j - 1] if j else parent, np.asarray(pts[j], float)) for j, n in enumerate(names)]; y = np.array([q[1] for q in pts])
    def weights(p, order, w):
        k = np.ones(len(p)) if near is None else near(p); t = p[:, 1]; out = w * 1.; a = k * rise(-t, -y[0], -y[0] + soft); out *= (1 - a)[:, None]
        for j, n in enumerate(names): h = (rise(-t, -y[j] - soft, -y[j] + soft) if j else 1) * (1 - rise(-t, -y[j + 1] - soft, -y[j + 1] + soft) if j < len(names) - 1 else 1); out[:, order.index(n)] += a * h
        return out
    return Sway(bones, [(names, np.asarray(pts[-1], float), stiff, drag, grav, r)], weights)
