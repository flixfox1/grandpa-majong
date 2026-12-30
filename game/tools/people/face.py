"""脸：在光滑的头上开出眼裂和嘴，铺一张疏密有致的网格；眼皮、嘴唇、脸颊按几个数字移动，做成表情变形（Morph Targets）。
眉毛、腮红、笑纹、嘴唇的颜色画在一张贴图上，跟着皮肤一起动。眼球是单独的球，转动它就是看向别处。
长度都是设计坐标（见 figure.py）。"""
import io
import numpy as np
from PIL import Image
from scipy.spatial import Delaunay
from glb import hexc, lin
from sdf import V3, grad, rise, unit

EYE = .0370                                                                # 眼球半径
WRAP, PUSH = .72, .0022                                                    # 脸是圆的，眼球跟着朝外转：转到脸的坡度的几成；比脸的表面鼓出来多少
MORPHS = ['blink', 'smile', 'open', 'shut', 'lift']                        # 眨眼、笑、张嘴、合上嘴、挑眉
bell = lambda x, r: np.exp(-(x / r) ** 2)
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


class Face:
    def __init__(s, F, look):
        s.F, s.k = F, look; s.ex, s.ey, s.ew, s.eu, s.el, s.et, s.ir = look['eye']; s.my, s.mw, s.mc, s.mt, s.gape, s.lu, s.ll, s.tooth, s.mo = look['mouth']; s.fn = lambda q: F.head(q, False); top = s.ey + s.eu * .5
        s.bx = s.ex - look['cross']; a, b = s.z(s.ex + s.ew * V3(-1, 1), np.full(2, s.ey)); t = WRAP * np.arctan2(a - b, 2 * s.ew); s.co, s.si = np.cos(t), np.sin(t); s.E = V3(s.bx, top, s.z(np.array([s.bx]), np.array([top]))[0]) - V3(s.si, 0, s.co) * (EYE - PUSH); s.C = V3(0, -.030, -.004); s.points(); s.weave()

    def z(s, x, y):
        """从正前方看过去，(x, y) 处脸的表面在哪"""
        q = np.column_stack([x, y, np.full(len(x), .24)])
        for _ in range(48): q[:, 2] -= np.clip(s.fn(q), -.02, .05) * .85
        return q[:, 2]

    # —— 眼睛和嘴的轮廓 ——
    def lid(s, u, side):
        """眼裂的上沿（side=1）、下沿（side=-1）；u 从内眼角 −1 到外眼角 1。上沿像一座小拱桥，靠鼻子那边圆、往外慢慢收成尖尖的眼角；下沿 el 为负就微微往上拱，是笑眼"""
        u = np.clip(np.asarray(u, float), -1, 1); c = -.12; a = np.clip(np.where(u < c, (u - c) / (-1 - c), (u - c) / (1 - c)), 0, 1); return s.ey + s.et * u + (s.eu * np.where(u < c, (1 - a * a) ** .58, (1 - a * a) ** .98) if side > 0 else -s.el * (1 - u * u))

    def lips(s, m, part, open_, smile=0.):
        """嘴唇的四条线：part 0 上唇上沿，1 上唇下沿，2 下唇上沿，3 下唇下沿；m 是横向位置 −1…1。闭着是一道弯弯的笑，张开时上唇拉平、下唇往下"""
        n = np.clip(1 - m * m, 0, 1); k = np.clip(open_, 0, 1); c = (s.mc + (s.mt - s.mc) * k) * (1 + .30 * smile); yt = s.my + .0014 * smile - c * n ** .92; yb = yt - open_ * s.gape * n ** .66
        yb = yb + .0005 * n * (1 - min(1., k / .1)); return m * s.mw * (1 + .05 * smile), [yt + s.lu * n ** .75 * (1 - .24 * np.exp(-m * m * 60)), yt, yb, yb - s.ll * n ** .62][part]

    # —— 铺点 ——
    def points(s):
        """先放眼圈、嘴圈，再在别处均匀撒点：鼻子和嘴边、和脖子交界的地方密，后脑勺疏。只做左半边，右半边镜像"""
        P, tag = [], []
        def put(x, y, name, *a): P.append((x, y, None)); tag.append((name, *a))
        n = 13; us = np.sin(np.linspace(-1, 1, n) * np.pi / 2) * .5 + np.linspace(-1, 1, n) * .5
        s.rings = [0, .0017, .0036, .0060, .0090, .0126]; s.nu = n
        for j, d in enumerate(s.rings):                                     # 眼圈：上沿从内眼角到外眼角，再沿下沿回来
            for side in (1, -1):
                for i in range(n):
                    if side < 0 and i in (0, n - 1): continue
                    u = us[i]; x, y = s.ex + u * s.ew, float(s.lid(u, side)); e = 4e-2; t = np.array([(min(u + e, 1) - max(u - e, -1)) * s.ew, float(s.lid(min(u + e, 1), side) - s.lid(max(u - e, -1), side))]); nx, ny = -t[1] * side, t[0] * side; l = np.hypot(nx, ny); nx, ny = nx / l, ny / l
                    if i in (0, n - 1): nx, ny = (-1. if i == 0 else 1.), 0.
                    put(x + nx * d, y + ny * d, 'eye', j, side, i, u, nx * d, ny * d)
        s.wide = s.gape_ = 1.0; m = np.sin(np.linspace(0, 1, 10) * np.pi / 2); o = 1.0; s.nm = len(m)
        for part in range(4):                                               # 嘴唇四条线，嘴角合成一点
            for i, a in enumerate(m):
                if i == len(m) - 1 and part: continue
                x, y = s.lips(np.array([a]), part, o); put(x[0], y[0], 'lip', part, a)
        for d, c in ((.0036, 10), (.0085, 11)):
            for a in np.linspace(-np.pi / 2, np.pi / 2, c): x = (s.mw + d) * np.cos(a); q = min(x / s.mw, 1.); y = (s.lips(np.array([q]), 0, o)[1][0] + d * np.sin(a)) if a > 0 else (s.lips(np.array([q]), 3, o)[1][0] + d * np.sin(a)); put(x if abs(a) < 1.57 else 0., y, 'skin')
        P0 = np.array([(x, y) for x, y, _ in P]); s.q = np.column_stack([P0, s.z(P0[:, 0], P0[:, 1])]); s.tag = tag; r = np.random.default_rng(1); k = np.arange(14000) + .5; y = 1 - 2 * k / 14000; a = np.pi * (1 + 5 ** .5) * k; h = np.sqrt(1 - y * y); c = np.column_stack([h * np.cos(a), y, h * np.sin(a)]); c = c[(c[:, 0] > 0) & (c[:, 2] > -.985)]
        ax = np.linspace(-np.pi * .985, np.pi * .985, 520); ax = ax[np.argsort(np.abs(ax))]; c = np.vstack([np.column_stack([0 * ax, np.sin(ax), np.cos(ax)]), unit(s.under() - s.C), c[np.argsort(-c[:, 2] + r.normal(0, .02, len(c)))]]); t = np.full(len(c), .30)
        for _ in range(40): t -= np.clip(s.fn(s.C + c * t[:, None]), -.02, .05) * .9          # 从外往里走，停在最外面一层：鼻翼后面有凹处，从里往外会先停在凹处
        p = s.C + c * t[:, None]; deg = np.degrees(np.arccos(np.clip(c[:, 2], -1, 1))); noseY = (.181 - .181) + (181 - s.F.nos) / 1000; gap = np.interp(deg, [0, 30, 50, 80, 105, 130, 180], [.0064, .0068, .0084, .0108, .0135, .0190, .0240]) * np.where((p[:, 0] < .034) & (np.abs(p[:, 1] - noseY + .001) < .021) & (p[:, 2] > .05), .50, 1); gap = np.where((np.abs(s.F.neckline(p)) < .012) & (p[:, 1] < -.09), np.minimum(gap, .0066), gap)
        u = (p[:, 0] - s.ex) / s.ew; m = np.clip(p[:, 0] / s.mw, 0, 1); e = .0014; fr = p[:, 2] > .04
        bad = fr & (np.abs(u) < 1) & (p[:, 1] < s.lid(u, 1) + e) & (p[:, 1] > s.lid(u, -1) - e); bad |= fr & (p[:, 0] < s.mw) & (p[:, 1] < s.lips(m, 0, o)[1] + e) & (p[:, 1] > s.lips(m, 3, o)[1] - e); bad |= (p[:, 0] > 0) & (p[:, 0] < gap * .45); keep = [*s.q]; cell = {}; G = .012; idx = lambda v: tuple(np.floor(v / G).astype(int)); [cell.setdefault(idx(v), []).append(v) for v in keep]
        for v, g in zip(p[~bad], gap[~bad]):                                # 一个个试，离已有的点太近就不要
            i, j, l = idx(v); n = int(np.ceil(g / G)); near = [w for a in range(i - n, i + n + 1) for b in range(j - n, j + n + 1) for d in range(l - n, l + n + 1) for w in cell.get((a, b, d), ())]
            if near and np.min(np.linalg.norm(np.array(near) - v, axis=1)) < g: continue
            keep.append(v); cell.setdefault((i, j, l), []).append(v)
        s.q = np.array(keep); s.tag += [('skin',)] * (len(keep) - len(tag))

    def under(s):
        """鼻底那道折线：每一列里最凸的一点和最凹的一点，先占住位置，三角面才会顺着折线走，不会锯齿"""
        x = np.linspace(.0034, .0218 * s.F.nose, 6); y = (181 - s.F.nos) / 1000 - np.arange(-.002, .022, .0004); X, W = np.meshgrid(x, y, indexing='ij'); z = s.z(X.ravel(), W.ravel()).reshape(X.shape); b = z[:, 4:-6] - 2 * z[:, 7:-3] + z[:, 10:]; i = [np.argmin(b, 1) + 7, np.argmax(b, 1) + 7]; k = np.arange(len(x)); return np.vstack([np.column_stack([x, y[j], z[k, j]]) for j in i])

    def weave(s):
        """连成三角形：按方向摊平后做 Delaunay，挖掉眼裂和嘴，再镜像出另一半"""
        n = len(s.q); on = np.abs(s.q[:, 0]) < 1e-6; s.q[on, 0] = 0; R = np.flatnonzero(~on); s.full = np.vstack([s.q, s.q[R] * [-1, 1, 1]]); s.src = np.r_[np.arange(n), R]; s.sgn = np.r_[np.ones(n), -np.ones(len(R))]; d = unit(s.full - s.C); a = np.arccos(np.clip(d[:, 2], -1, 1)); h = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9); U = d[:, :2] / h[:, None] * a[:, None]; T = Delaunay(U).simplices
        area = lambda P: (P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 1] - P[:, 0, 1]) - (P[:, 1, 1] - P[:, 0, 1]) * (P[:, 2, 0] - P[:, 0, 0]); c = area(U[T]); T = np.where((c < 0)[:, None], T[:, ::-1], T); T = T[np.abs(c) > 1e-9]
        eye = np.array([t[0] == 'eye' and t[1] == 0 for t in s.tag])[s.src]; inn = np.array([t[0] == 'lip' and (t[1] in (1, 2) or t[2] == 1.) for t in s.tag])[s.src]; m = s.full[T].mean(1); u = (np.abs(m[:, 0]) - s.ex) / s.ew; k = np.clip(np.abs(m[:, 0]) / s.mw, 0, 1); hole = eye[T].all(1) & (np.abs(u) < 1) & (m[:, 1] < s.lid(u, 1) + 1e-6) & (m[:, 1] > s.lid(u, -1) - 1e-6); hole |= inn[T].all(1) & (m[:, 1] < s.lips(k, 1, 1.)[1] + 1e-6) & (m[:, 1] > s.lips(k, 2, 1.)[1] - 1e-6); s.tri = T[~hole]

    # —— 表情 ——
    def into(s, p): q = p - s.E; return np.column_stack([q[:, 0] * s.co - q[:, 2] * s.si, q[:, 1], q[:, 0] * s.si + q[:, 2] * s.co])          # 转到眼球自己的坐标：瞳孔朝前，眼皮上下合
    def back(s, q): return s.E + np.column_stack([q[:, 0] * s.co + q[:, 2] * s.si, q[:, 1], q[:, 2] * s.co - q[:, 0] * s.si])
    def cover(s, x, y, h): """从正面看过去，(x, y) 处眼球的表面在哪"""; return s.E[2] + np.sqrt(np.maximum((EYE + h) ** 2 - (x - s.E[0]) ** 2 - (y - s.E[1]) ** 2, 1e-8))
    def angle(s, x, y): return np.arcsin(np.clip(y / np.sqrt(np.maximum(EYE ** 2 - x ** 2, 1e-8)), -1, 1))
    def edge(s, u, side, d=0.): x, y = s.ex + u * s.ew, s.lid(u, side); q = s.into(np.column_stack([x, y, np.maximum(s.cover(x, y, 0), s.z(x, y) - .006)])); return s.angle(q[:, 0], q[:, 1] + d)
    def closing(s, u, a, up, blink):
        """眨眼时眼皮上的一点转到哪个角度；up 上眼皮，a 是睁眼时的角度"""
        hi, lo, fold = s.edge(u, 1), s.edge(u, -1), s.edge(u, 1, s.rings[3]); meet = lo + (hi - lo) * .10; f = np.where(up, np.clip((fold - a) / np.maximum(fold - hi, 1e-5), 0, 1.6), 1.); return np.where(up, a + (fold - (fold - meet) * f - a) * blink, a + (meet - lo) * np.exp(-np.maximum(lo - a, 0) / .16) * blink)

    def pose(s, blink=0., smile=0., open_=None, lift=0.):
        """所有点在某个表情下的位置"""
        o = s.mo if open_ is None else open_; q = s.q.copy(); x, y = q[:, 0].copy(), q[:, 1].copy(); fr = rise(q[:, 2], .02, .06); dx, dy, dz = np.zeros(len(q)), np.zeros(len(q)), np.zeros(len(q)); A = np.array([t[2] if t[0] == 'lip' else 0. for t in s.tag]); part = np.array([t[1] if t[0] == 'lip' else -1 for t in s.tag])
        m = np.linspace(0, 1, 21); src, mv = [], []
        for k in (0, 3):                                                    # 嘴唇外沿怎么动，附近的皮肤就跟着怎么动，越远越少
            x0, y0 = s.lips(m, k, 1.); x1, y1 = s.lips(m, k, o, smile); src.append(np.column_stack([x0, y0])); mv.append(np.column_stack([x1 - x0, y1 - y0]))
        src, mv = np.vstack(src), np.vstack(mv); D = np.linalg.norm(np.column_stack([x, y])[:, None] - src[None], axis=2); w = 1 / (D + .0015) ** 3; f = (w[..., None] * mv[None]).sum(1) / w.sum(1)[:, None]; near = D.min(1); fall = np.exp(-(near / np.where(y < s.my, .026, .013)) ** 2) * fr; skin = part < 0; dx += np.where(skin, f[:, 0] * fall, 0); dy += np.where(skin, f[:, 1] * fall, 0)
        for k in range(4): i = np.flatnonzero(part == k); x1, y1 = s.lips(A[i], k, o, smile); dx[i], dy[i] = x1 - x[i], y1 - y[i]
        cy = (s.my + s.ey) / 2 - .003; ck = bell(np.hypot((x - .066), (y - cy) * 1.15), .026) * fr * skin; dy += smile * .0042 * ck; dx += smile * .0014 * ck; dz += smile * .0036 * ck; b0, b1 = s.k['brow'][1], s.k['brow'][3]; by = (b0 + b1) / 2 + .004; bw = np.where(y > by, .020, .012); dy += lift * .0070 * bell(y - by, bw) * rise(x, -.004, .012) * rise(.096 - x, 0, .020) * fr * skin
        squint = np.array([(1 - t[1] / 5) if t[0] == 'eye' and t[2] < 0 else 0. for t in s.tag]) * np.array([1 - t[4] ** 2 if t[0] == 'eye' else 0. for t in s.tag]); dy += smile * .0022 * squint; lipz = np.array([((-.0030, -.0016)[t[1] - 1] * min(1., o / .5) if t[1] in (1, 2) else .0004) * (1 - t[2] ** 4) if t[0] == 'lip' else 0. for t in s.tag])
        nx, ny = x + dx, y + dy; z = q[:, 2].copy(); i = np.flatnonzero(~skin); z[i] = s.z(nx[i], ny[i]); i = np.flatnonzero(skin & (np.abs(dx) + np.abs(dy) > 1e-7)); v = np.column_stack([nx, ny, z])[i]
        for _ in range(4): g = grad(s.fn, v); v = v - g * (s.fn(v) / np.maximum((g * g).sum(1), .3))[:, None]                                         # 挪动过的皮肤重新贴回脸上
        nx[i], ny[i], z[i] = v.T; z = z + dz + lipz; ei = np.flatnonzero([t[0] == 'eye' for t in s.tag]); t = [s.tag[i] for i in ei]; j = np.array([a[1] for a in t]); u = np.clip((nx[ei] - s.ex) / s.ew, -1, 1); up = np.array([a[2] for a in t]) > 0; w = np.interp(j, [0, 1, 2, 3, 4, 5], [1, .90, .66, .34, .10, 0]); z[ei] = z[ei] * (1 - w) + np.maximum(s.cover(nx[ei], ny[ei], .0010), z[ei] - .006) * w          # 眼皮贴着眼球
        if blink:
            q = s.into(np.column_stack([nx, ny, z])[ei]); b = s.closing(u, s.angle(q[:, 0], q[:, 1]), up, blink); r = np.sqrt(np.maximum((EYE + .0011) ** 2 - q[:, 0] ** 2, 1e-8)); go = (j <= 3) & (up | (j <= 2)); f = np.where(go, 1, 0) * np.clip((1 - np.abs(u)) * 8, 0, 1); q[:, 1] += (r * np.sin(b) - q[:, 1]) * f; q[:, 2] = np.where(f > 0, np.maximum(r * np.cos(b), q[:, 2] * (1 - f) + r * np.cos(b) * f), q[:, 2]); nx[ei], ny[ei], z[ei] = s.back(q).T
        p = np.column_stack([nx, ny, z]); e = p - s.E; d = np.linalg.norm(e, axis=1); lo = EYE + np.where([t[0] == 'eye' and t[1] < 2 for t in s.tag], .0008, .0016); i = np.flatnonzero((d < lo) & (e[:, 0] * s.si + e[:, 2] * s.co > 0)); p[i] = s.E + e[i] * (lo[i] / d[i])[:, None]; return p           # 皮肤不能陷进眼球里

    # —— 整个头：皮肤、眼皮内沿、口腔、牙、舌头，睫毛另成一块 ——
    def assemble(s, tone):
        """返回 {'head': (点的函数, 三角形, 颜色, 贴图坐标, 哪些点是皮肤), 'lash': (点的函数, 三角形, 颜色含透明度)}"""
        A = {}; [A.setdefault(t[:4], i) for i, t in enumerate(s.tag) if t[0] == 'eye']; n = s.nu; ring = lambda j: [A[('eye', j, 1, i)] for i in range(n)] + [A[('eye', j, -1, i)] for i in range(n - 2, 0, -1)]; at = {(t[1], round(t[2], 6)): i for i, t in enumerate(s.tag) if t[0] == 'lip'}; ms = [round(float(a), 6) for a in np.sin(np.linspace(0, 1, s.nm) * np.pi / 2)]; ms[-1] = 1.0
        R0 = np.array(ring(0)); top = [at[(1, m)] for m in ms[:-1]]; low = [at[(2, m)] for m in ms[:-1]]; corner = at[(0, 1.0)]; mw, lipc, toneL = s.mw, lin(hexc(s.k['lip'])), lin(np.asarray(tone)); T, C = [], []; count = len(s.full)
        def quads(a, b, close=True, flip=False):
            a, b = np.asarray(a), np.asarray(b); k = np.arange(len(a) if close else len(a) - 1); l = (k + 1) % len(a); q = np.vstack([np.column_stack([a[k], a[l], b[l]]), np.column_stack([a[k], b[l], b[k]])]); return q[:, ::-1] if flip else q
        inv = {(int(i), float(g)): k for k, (i, g) in enumerate(zip(s.src, s.sgn))}; mate = lambda i, g: inv[(int(i), float(g))] if (int(i), float(g)) in inv else inv[(int(i), 1.0)]; full = lambda ids, g: np.array([mate(i, g) for i in ids])
        for g in (1, -1):                                                   # 眼皮的厚度：上边和睫毛同色，下边是肉色
            ids = np.arange(count, count + 2 * len(R0)).reshape(2, -1); T.append(quads(ids[0], ids[1], True, g > 0)); C.append(np.where((np.tile(np.arange(len(R0)), 2) < n)[:, None], lin(hexc(s.k['lash'])), toneL * [.80, .60, .54])); count += ids.size
        loop = [mate(i, 1) for i in top] + [mate(corner, 1)] + [mate(i, 1) for i in low[::-1]] + [mate(i, -1) for i in low[1:]] + [mate(corner, -1)] + [mate(i, -1) for i in top[:0:-1]]; prev = None; L = len(loop); s.bag = [(0., 1., lipc * [.46, .28, .24]), (.0030, .985, lipc * [.26, .11, .08]), (.0080, .94, np.array([.070, .006, .003])), (.0190, .74, np.array([.050, .004, .002]))]
        for back, k, col in s.bag: ids = np.arange(count, count + L); T += [] if prev is None else [quads(prev, ids, True, True)]; C.append(np.vstack([col] * L)); prev = ids; count += L
        T.append(np.column_stack([prev, np.full(L, count), np.roll(prev, -1)])); C.append(np.array([[.03, .002, .001]])); count += 1
        w = np.cumsum([0, *s.k['teeth']]); s.teeth = []; ivory = lin(np.array([.975, .950, .920]))
        for g in (1, -1):
            for a, b in zip(w[:-1], w[1:]):                                 # 上排牙，一颗一小片，下边的角是圆的
                x = np.array([a, a + (b - a) * .13, (a + b) / 2, b - (b - a) * .13, b]); ids = np.arange(count, count + 15).reshape(3, 5); count += 15; s.teeth.append((g, x)); [T.append(quads(ids[k], ids[k + 1], False, g > 0)) for k in range(2)]; sh = np.array([[.48, .58, .60], [.88, .96, .95], [.90, .97, .97], [.88, .96, .95], [.48, .58, .60]]).T * (1 - .55 * rise(x, w[-1] * .42, w[-1] * 1.06)); C.append((sh[..., None] ** V3(.62, 1, 1.25) * ivory).reshape(-1, 3))
        ids = np.arange(count, count + 18).reshape(2, 9); count += 18; T.append(quads(ids[0], ids[1], False, True)); C.append(np.repeat((ivory * [.50, .54, .56])[None] * (1 - .45 * rise(np.abs(np.linspace(-1, 1, 9)), .5, 1))[:, None], 1, 0)); C.append(C[-1] * .9); ids = np.arange(count, count + 35).reshape(5, 7); count += 35; [T.append(quads(ids[k], ids[k + 1], False)) for k in range(4)]; C.append(np.vstack([lin(np.array([.80, .40, .32])) * v for v in np.repeat([.36, .62, .66, .40, .16], 7)])); s.extra = np.vstack(C); s.loop, s.R0 = np.array(loop), R0; s.n0 = len(s.full); tri = np.vstack([s.tri, *T])

        def place(**m):
            q = s.pose(**m); p = q[s.src] * np.column_stack([s.sgn, np.ones((len(s.src), 2))]); o = m.get('open_'); o = s.mo if o is None else o; sm = m.get('smile', 0.); out = [p]
            for g in (1, -1): r = p[full(R0, g)]; c = s.E * [g, 1, 1]; out += [r, c + unit(r - c) * (EYE - .0012)]
            r = p[s.loop]; c = r.mean(0)
            for back, k, _ in s.bag: e = c + (r - c) * [k, k, 1]; e[:, 2] = r[:, 2] - back; out.append(e)
            out.append((c - [0, 0, .026])[None]); yt = lambda x: s.lips(np.clip(x / (mw * (1 + .05 * sm)), 0, 1), 1, o, sm)[1]; yb = s.lips(np.array([0.]), 2, o, sm)[1][0]
            z0, z1 = s.z(np.array([0., mw * .8]), np.full(2, s.my)); curve = lambda x: z0 - (z0 - z1) * (x / (mw * .8)) ** 2; arch = lambda x: curve(x) - .0092 - .0040 * max(0., 1 - o / .3); H = lambda x: s.tooth * (1 - .66 * (x / mw) ** 2); up = s.k['veil'] * (1 - np.clip((o - s.mo) / .5, 0, 1))
            for g, x in s.teeth: t = yt(x) + up; h = H(x); low = np.array([.0020, .0003, 0, .0003, .0020]) * min(1., s.tooth / .012); y = np.stack([t + .0022, t - h * .5, t - h + low]); z = arch(x)[None] - np.array([[.0008, .0001, 0, .0001, .0008]]) - np.array([[.0004], [0], [.0006]]); out.append(np.column_stack([np.tile(x * g, 3), y.ravel(), np.broadcast_to(z, (3, 5)).ravel()]))
            x = np.linspace(-1, 1, 9) * (w[-1] - .0018); t = yt(np.abs(x)) + up; z = arch(x) - .0022; out += [np.column_stack([x, t + .0024, z]), np.column_stack([x, t - H(x) + .0016, z])]
            u = np.linspace(-1, 1, 7)
            for v, dy, dz in ((0, -.0035, -.0165), (1, .0000, -.0125), (2, .0032, -.0125), (3, .0060, -.0155), (4, .0076, -.0210)): out.append(np.column_stack([u * mw * .62, yb + dy * (1 - .45 * u * u) + .0012 * u * u - .0004 * (1 - np.abs(u) * 6).clip(0), curve(u * mw * .62) + dz - .0030 * u * u]))
            return np.vstack(out)
        k = s.k['lashes']; us = np.array([s.tag[i][4] for i in R0[:n]]); lashc, browny = lin(hexc(s.k['lash'])), toneL * [.36, .22, .19]; LT, LC = [], []; lc = 0
        for g in (1, -1):
            a = np.arange(lc, lc + 6 * (n + 3)).reshape(6, n + 3); lc += a.size; f = g < 0
            for j in range(5): LT.append(quads(a[j, :n] if j < 3 else a[j], a[j + 1, :n] if j < 3 else a[j + 1], False, not f))
            fade = np.r_[np.ones(n + 1), .9, .7]; col = np.zeros((6, n + 3, 4)); col[:, :, :3] = lashc; col[1, :, 3] = .34; col[2, :, 3] = .96; col[3, :, 3] = fade; col[4, :, 3] = fade; LC.append(col.reshape(-1, 4)); b = np.arange(lc, lc + 3 * n).reshape(3, n); lc += b.size; LT += [quads(b[0], b[1], False, f), quads(b[1], b[2], False, f)]; al = .10 + .5 * rise(us, .0, .95); col = np.zeros((3, n, 4)); col[..., :3] = browny; col[1, :, 3] = al; col[0, :, 3] = al * .9; LC.append(col.reshape(-1, 4))
        J = np.array([[A[('eye', j, 1, i)] for i in range(n)] for j in range(4)]); B = np.array([[A.get(('eye', j, -1, i), A[('eye', j, 1, i)]) for i in range(n)] for j in range(3)])

        def lash(**m):
            q = s.pose(**m); bl = m.get('blink', 0.); out = []; P = q[J]; c = s.E; hi = k * np.interp(us, [-1, -.75, -.2, .35, .75, 1], [.0014, .0024, .0034, .0041, .0038, .0027])
            off = lambda i, d: P[0, i] + D[i] * d
            lift = lambda p, h: p + unit(p - c) * h; D = unit(P[2] - P[0]); D[0], D[-1] = unit(D[0] + D[1]), unit(D[-1] * .25 + D[-2]); m0 = P[0] - D * .0007; down = lambda d: (lambda v, a: s.back(np.column_stack([v[:, 0], v[:, 1] * np.cos(a) - v[:, 2] * np.sin(a), v[:, 1] * np.sin(a) + v[:, 2] * np.cos(a)])))(s.into(m0), d * (1 - bl) / EYE); ball = lambda p: c + unit(p - c) * (EYE + .0006); a0, a1, a2 = ball(down(.0062)), ball(down(.0009)), ball(m0)
            outer = lambda y0, y1: np.array([[P[0, -1, 0] + d, P[0, -1, 1] + y0 + (y1 - y0) * t, 0] for d, t in ((.0020, .33), (.0036, .67), (.0052, 1.))]); w0, w1, w2 = outer(-.0002, -.0012), outer(hi[-1] * .80, -.0008), outer(hi[-1] * .80 + .0006, -.0005)
            for w_ in (w0, w1, w2): w_[:, 2] = np.interp(w_[:, 0], P[:4, -1, 0], P[:4, -1, 2]) + .0009
            pad = lambda r: np.vstack([r, np.repeat(r[-1:], 3, 0)]); r2 = lift(m0, .0008); r3 = np.array([lift(off(i, hi[i]), .0008) for i in range(n)]); r4 = np.array([lift(off(i, hi[i] + .0007), .0005) for i in range(n)]); up_ = np.vstack([pad(a0), pad(a1), pad(a2), r2, w0, r3, w1, r4, w2]); Q = q[B]; lo = np.vstack([c + unit(Q[0] - c) * (EYE + .0004), lift(Q[0] * .8 + Q[1] * .2, .0006), lift(Q[0] * .25 + Q[1] * .75, .0004)])
            for g in (1, -1): out += [up_ * [g, 1, 1], lo * [g, 1, 1]]
            return np.vstack(out)
        q = s.full; uv = np.vstack([s.uv(s.pose()[s.src][:, :2] * np.column_stack([s.sgn, np.ones(len(s.src))]), q[:, 2]), np.tile([.978, .982], (len(s.extra), 1))]); return dict(head=(place, tri, uv, s.n0), lash=(lash, s.outward(lash(), np.vstack(LT)), np.vstack(LC)))

    def outward(s, p, T):
        """每个三角形都朝眼球外面，背面剔除才不会把睫毛剔掉"""
        n = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]]); c = p[T].mean(1); return np.where(((n * (c - s.E * np.column_stack([np.sign(c[:, 0]), np.ones((len(c), 2))]))).sum(1) < 0)[:, None], T[:, ::-1], T)

    # —— 贴图 ——
    WIN = (-.028, .122, .108)                                               # 贴图盖住的范围：中心高度、半宽、半高。左右对称，所以只画一半，另一半镜像
    @staticmethod
    def bendy(t): t = np.clip(t, -1, 1); return 1.35 * t - .35 * t ** 3
    def uv(s, p, z):
        """从正面投影；绕到脑后的部分推到图的右边缘去，那里只有肤色"""
        c = s.WIN; x = np.abs(p[:, 0]) + np.clip(.030 - z, 0, 1) * 1.6; u = s.bendy(x / c[1]).clip(0, .94); v = .5 - .5 * s.bendy((p[:, 1] - c[0]) / c[2]); return np.column_stack([u, np.clip(v, .004, np.interp(u, [.70, .90], [.996, .94]))])          # 右下角留了一小块白给牙齿和口腔用

    def paint(s, tone, n=640):
        """眉毛、腮红、笑纹、鼻孔、嘴唇，画成右半边脸的一张图"""
        t = np.linspace(-1, 1, 4001); m = n * 3 // 4; g = lambda q: np.interp(q, s.bendy(t), t); x, y = np.meshgrid(g((np.arange(m) + .5) / m) * s.WIN[1], s.WIN[0] - g((np.arange(n) + .5) / n * 2 - 1) * s.WIN[2]); toneL = lin(np.asarray(tone)); col = np.tile(toneL, (n, m, 1)); K = s.k; px = s.WIN[1] * 1.2 / m; aa = lambda d: np.clip(.5 - d / (px * 1.1), 0, 1); mix = lambda a, b, w: a + (b - a) * w[..., None]
        def arc(*P):
            """到一条折线（三个点时是抛物线）的距离，和在线上走了多远"""
            P = [np.asarray(v, float) for v in P]; Q = [((P[0] * (1 - k) + P[1] * k) * (1 - k) + (P[1] * (1 - k) + P[2] * k) * k) for k in np.linspace(0, 1, 13)] if len(P) == 3 else P; best, at = np.full(x.shape, 1e3), np.zeros(x.shape)
            for i in range(len(Q) - 1): a, e = Q[i], Q[i + 1] - Q[i]; k = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / max(e @ e, 1e-12), 0, 1); d = np.hypot(x - a[0] - e[0] * k, y - a[1] - e[1] * k); at = np.where(d < best, (i + k) / (len(Q) - 1), at); best = np.minimum(best, d)
            return best, at
        fur = lambda d, w: np.exp(-(d / w) ** 2); ex, ey, ew, mw = s.ex, s.ey, s.ew, s.mw
        # 腮红：一大片淡淡的粉，上面两三道斜斜的笔触
        bx, by, amt = K['blush'][:3]; warm = lin(hexc(K['blushColor'])); col = mix(col, warm, amt * .62 * step(.118, .086, x) * np.exp(-((x - bx) / .031) ** 2 - ((y - by + .006) / .0215) ** 2)); col = mix(col, warm, .16 * amt * np.exp(-(x / .020) ** 2 - ((y - (181 - s.F.nos) / 1000) / .013) ** 2))
        for o, h in ((-.0105, .0044), (0., .0048), (.0095, .0042)):             # 脸侧是斜的，从正面投过去会拉宽，所以越往外画得越窄
            c = bx + o; za, zb = s.z(c + V3(-.002, .002), np.full(2, by)); w = (1 + ((za - zb) / .004) ** 2) ** .33; u, v = (x - c) * w + h * .45, by + h - y; k = np.clip((u * .9 + v * 2) / (4.81 * h), 0, 1); d = np.hypot(u - .9 * h * k, v - 2 * h * k); r = .0026 * (1 - .35 * np.abs(k - .5) * 2); col = mix(col, lin(hexc(K['stroke'])), .78 * step(.0010, -.0010, d - r))
        # 皱纹和笑纹：每条是 (点…, 粗细, 深浅)
        f = np.zeros(x.shape)
        for *P, w, a in K['marks']: d, k = arc(*P); f = np.maximum(f, a * fur(d, w * (.45 + .55 * np.sin(np.pi * np.clip(k, .04, .96)))) * step(0, .12, k + .02) * step(1.02, .80, k))
        col = col * (1 - (1 - np.array([.66, .47, .37])) * np.clip(f, 0, 1)[..., None]); ny = (181 - s.F.nos) / 1000; sz = s.F.nose
        at = lambda P: [(a * sz, ny + b * sz) for a, b in P]; deep = lambda col, c, f: col * (1 - (1 - np.array(c)) * f[..., None])
        d, k = arc(*at(((.0180, .0100), (.0228, .0058), (.0250, .0002), (.0240, -.0046), (.0205, -.0084), (.0160, -.0094), (.0120, -.0082)))); col = deep(col, [.66, .47, .37], .42 * fur(d, .0014) * step(-.05, .40, k) + .12 * fur(d, .0036) * step(.1, .6, k))          # 鼻翼的弧线
        d, k = arc(*at(((.0094, -.0084), (.0076, -.0108), (.0046, -.0125), (0, -.0130)))); col = deep(col, [.62, .43, .33], .18 * fur(d, .0020) + .14 * fur(d, .0050))                                    # 鼻头底下
        d, k = arc(*at(((.0172, -.0078), (.0118, -.0040), (.0064, -.0092)))); col = deep(col, [.32, .16, .10], .52 * fur(d, .0009 + .0005 * np.sin(np.pi * np.clip(k, 0, 1))) * step(-.05, .30, k) * step(1.05, .70, k))          # 两道小小的鼻孔
        # 眼皮：睫毛上方一道浅浅的褶，眼裂边上稍微暗一点
        u = (x - ex) / ew; uc = np.clip(u, -1, 1); hi, lo = s.lid(uc, 1) + s.et * (u - uc), s.lid(uc, -1) + s.et * (u - uc); col = col * (1 - (1 - np.array([.66, .47, .38])) * (K['crease'] * fur(y - hi - .0068, .0010) * step(-.55, .15, u) * step(1.10, .85, u))[..., None]); col = col * (1 - (1 - np.array([.80, .64, .56])) * (.42 * step(.010, 0, np.abs(y - hi)) * step(1.30, .6, np.abs(u)))[..., None]); col = col * (1 - (1 - np.array([.80, .62, .54])) * (.36 * step(.0022, 0, np.abs(y - lo)) * step(1.15, .7, np.abs(u)))[..., None]); col = mix(col, lin(hexc('#ffd3ac')), .55 * step(.0012, .0030, lo - y) * step(.0085, .0045, lo - y) * step(1.05, .55, np.abs(u)))
        # 眉毛：中间厚、两头收，外梢尖
        x0, y0, x1, y1, bow, hw, al = K['brow']; k = np.clip((x - x0) / (x1 - x0), 0, 1); mid = y0 + (y1 - y0) * k + bow * np.where(k < .42, 1 - ((.42 - k) / .42) ** 2, 1 - ((k - .42) / .58) ** 2); wd = hw * np.sqrt(np.clip(1 - np.clip(1 - k / .20, 0, 1) ** 2, 0, 1)) * (.80 + .20 * step(.05, .42, k)) * (1 - .84 * step(.56, 1.04, k)); d = np.maximum(np.abs(y - mid) - wd, np.maximum(x0 - x, x - x1)); bc = lin(hexc(K['browColor'])); hair = 1 + K['browLine'] * np.sin((x * .9 + (y - mid) * 1.6) * 1250) + K['browLine'] * 1.6 * (y - mid) / hw; col = mix(col, np.clip(bc * hair[..., None], 0, 1), al * step(.0012, -.0010, d))
        # 嘴唇
        lip = lin(hexc(K['lip'])); q = np.clip(x / mw, 0, 1); nn = 1 - q * q; ml = x - mw; L4 = [s.lips(q, i, s.mo)[1] for i in range(4)]; yc = (L4[1] + L4[2]) / 2; ring = np.maximum(np.maximum(y - L4[0], L4[3] - y), ml); tint = np.where(y > yc, .90, 1 + .18 * fur(y - (L4[2] - s.ll * .45), s.ll * .35)); col = mix(col, lip * tint[..., None], step(.0030, -.0024, ring) * K['lips']); line = np.where(y > yc, np.abs(y - L4[1]), np.abs(y - L4[2]) + .0004 + .0010 * step(.0, .35, s.mo)); dark = lin(hexc(K['line'])); col = mix(col, dark, aa(np.maximum(line - (.0016 - .0007 * min(1., s.mo / .4)) * (.45 + .55 * nn), ml - .0012)) * .85); c = s.lips(np.array([1.]), 1, s.mo)[1][0]; col = mix(col, dark, .45 * step(.0024, .0004, np.hypot(x - mw, y - c)))
        out = np.where(col <= .0031308, col * 12.92, 1.055 * np.clip(col, 0, 1) ** (1 / 2.4) - .055); out[-24:, -22:] = 1; b = io.BytesIO(); Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype('u1')).save(b, 'WEBP', quality=93, method=6); return b.getvalue()

    # —— 眼球 ——
    def ball(s, side=1, n=24, m=9, wide=70):
        """瞳孔照着脸的弧度朝外（side：1 左眼，-1 右眼），节点本身不转，牌局里转多少就是看多偏"""
        a = np.radians(np.linspace(0, wide, m)) ** 1.0; b = np.arange(n) * 2 * np.pi / n; P = [np.array([[0, 0, 1.]])] + [np.column_stack([np.sin(t) * np.cos(b), np.sin(t) * np.sin(b), np.full(n, np.cos(t))]) for t in a[1:]]; P = np.vstack(P); T = [np.column_stack([np.zeros(n, int), 1 + np.arange(n), 1 + (np.arange(n) + 1) % n])]
        for j in range(m - 2): x, y = 1 + j * n + np.arange(n), 1 + (j + 1) * n + np.arange(n); x2, y2 = 1 + j * n + (np.arange(n) + 1) % n, 1 + (j + 1) * n + (np.arange(n) + 1) % n; T += [np.column_stack([x, y, y2]), np.column_stack([x, y2, x2])]
        r = np.sin(np.radians(wide)); D = np.column_stack([P[:, 0] * s.co + P[:, 2] * s.si * side, P[:, 1], P[:, 2] * s.co - P[:, 0] * s.si * side]); return D * (EYE - .0004), np.vstack(T), D, np.column_stack([.5 + .5 * P[:, 0] / r, .5 - .5 * P[:, 1] / r])

    def iris(s, n=256, wide=70):
        """深棕色的眼珠，两只眼的高光都在同一边（光从那边来）"""
        r = np.sin(np.radians(wide)) * EYE; g = ((np.arange(n) + .5) / n * 2 - 1) * r; X, Y = np.meshgrid(g * s.co, -g); Y = Y - s.k['gazeY']; qx, qy = X / s.ir, Y / s.ir; d = np.hypot(qx, qy); px = 2 * r / n / s.ir; aa = lambda v: np.clip(.5 - v / (px * 1.2), 0, 1)[..., None]; c = lin(hexc(s.k['iris'])); w = np.tile(lin(np.array([.890, .845, .812])), (n, n, 1)) * (1 - .40 * step(.50, 1.1, np.abs(X) / s.ew))[..., None] * (1 - .34 * step(.002, .014, Y))[..., None]
        i = c * (.34 + 1.05 * step(.30, .92, d) * step(.35, -.8, qy))[..., None]; i = i + (c * .22 - i) * step(.80, 1., d)[..., None]; i = np.array([.012, .007, .005]) + (i - np.array([.012, .007, .005])) * step(.40, .62, d)[..., None]; w = w + (i - w) * aa(d - 1); h = np.hypot(qx - .25, (qy - .11) * .90); w = w + (1. - w) * np.maximum(aa(h - .175), (.16 * np.exp(-((h - .12) / .12) ** 2))[..., None])
        out = np.where(w <= .0031308, w * 12.92, 1.055 * np.clip(w, 0, 1) ** (1 / 2.4) - .055); b = io.BytesIO(); Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype('u1')).save(b, 'WEBP', quality=92, method=6); return b.getvalue()
