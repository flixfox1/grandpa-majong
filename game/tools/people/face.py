"""脸：在光滑的头上开出眼裂和嘴，铺一张疏密有致的网格；眼皮、嘴唇、脸颊按几个数字移动，做成表情变形（Morph Targets）。
眉毛、腮红、皱纹、嘴唇的颜色画在一张贴图上，跟着皮肤一起动。眼球是单独的球，转动它就是看向别处。
这里的长度都是头没放大之前的米，原点在头的中心（figure.HC），放大 K 倍才是模型里的位置。"""
import io
import numpy as np
from PIL import Image
from scipy.spatial import Delaunay, cKDTree
from figure import HC, K
from glb import lin
from sdf import V3, rise, unit

EYE = .0300                                                                # 眼球半径
MORPHS = ['blink', 'smile', 'open', 'shut', 'lift']                        # 眨眼、笑、张嘴、合上嘴、挑眉
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
bell = lambda x, r: np.exp(-(x / r) ** 2)


class Face:
    def __init__(s, F, look):
        s.F, s.k = F, look; s.ex, s.ey, s.ew, s.eu, s.el, s.et, s.ir = look['eye']; s.my, s.mw, s.mc, s.lu, s.ll, s.mo = look['mouth']; s.L = look['misc'][3]; s.fn = lambda q: F.head(HC + K * q, False) / K
        s.ez = s.z(np.array([s.ex]), np.array([s.ey + .001]))[0] - EYE - .0006; s.E = V3(s.ex, s.ey + .001, s.ez); s.C = V3(0, -.012, -.022); s.points(); s.weave()

    def z(s, x, y):
        """从正前方看过去，(x, y) 处脸的表面在哪"""
        q = np.column_stack([x, y, np.full(len(x), .24)])
        for _ in range(48): q[:, 2] -= np.clip(s.fn(q), -.02, .05) * .85
        return q[:, 2]

    # —— 眼睛和嘴的轮廓 ——
    def lid(s, u, side):
        """眼裂的上沿（side=1）、下沿（side=-1）"""
        n = np.clip(1 - u * u, 0, 1); return s.ey + s.et * u + (s.eu * n ** .62 * (1 - .10 * u) if side > 0 else -s.el * n ** .80)

    def lips(s, m, part, open_, smile=0.):
        """嘴唇的四条线：part 0 上唇上沿，1 上唇下沿，2 下唇上沿，3 下唇下沿；m 是横向位置 −1…1"""
        n = np.clip(1 - m * m, 0, 1); c = s.mc * (1 + .45 * smile); yc = s.my + c * m * m - c * .42; gap = open_ * .0165 * n ** .72; yt = yc + .0016 * open_ * n; yb = yc - gap; x = m * s.mw * (1 + .06 * smile)
        return x, [yt + s.lu * n ** .75 * (1 - .20 * np.exp(-m * m * 55)), yt, yb, yb - s.ll * n ** .62][part]

    # —— 铺点 ——
    def points(s):
        """先放眼圈、嘴圈，再在别处均匀撒点：鼻子和嘴边、和脖子交界的地方密，后脑勺疏。只做左半边，右半边镜像"""
        P, tag = [], []
        def put(x, y, name, *a): P.append((x, y, None)); tag.append((name, *a))
        n = 11; us = np.sin(np.linspace(-1, 1, n) * np.pi / 2) * .5 + np.linspace(-1, 1, n) * .5
        s.rings = [0, .0017, .0034, .0056, .0088, .0128]
        for j, d in enumerate(s.rings):                                     # 眼圈：上沿从内眼角到外眼角，再沿下沿回来
            for side in (1, -1):
                for i in range(n):
                    if side < 0 and i in (0, n - 1): continue
                    u = us[i]; x, y = s.ex + u * s.ew, s.lid(np.array([u]), side)[0]; e = 1e-3; t = np.array([2 * e * s.ew, s.lid(np.array([min(u + e, 1)]), side)[0] - s.lid(np.array([max(u - e, -1)]), side)[0]]); nx, ny = -t[1] * side, t[0] * side; l = np.hypot(nx, ny); nx, ny = nx / l, ny / l
                    if i in (0, n - 1): nx, ny = (-1. if i == 0 else 1.), 0.
                    put(x + nx * d, y + ny * d, 'eye', j, side, i, u, nx * d, ny * d)
        m = np.sin(np.linspace(0, 1, 9) * np.pi / 2); o = 1.0
        for part in range(4):                                               # 嘴唇四条线，嘴角合成一点
            for i, a in enumerate(m):
                if i == 8 and part: continue
                x, y = s.lips(np.array([a]), part, o); put(x[0], y[0], 'lip', part, a)
        for d, c in ((.0036, 9), (.0085, 10)):
            for a in np.linspace(-np.pi / 2, np.pi / 2, c): x = (s.mw + d) * np.cos(a); q = min(x / s.mw, 1.); y = (s.lips(np.array([q]), 0, o)[1][0] + d * np.sin(a)) if a > 0 else (s.lips(np.array([q]), 3, o)[1][0] + d * np.sin(a)); put(x if abs(a) < 1.57 else 0., y, 'skin')
        P0 = np.array([(x, y) for x, y, _ in P]); s.q = np.column_stack([P0, s.z(P0[:, 0], P0[:, 1])]); s.tag = tag; r = np.random.default_rng(1); k = np.arange(14000) + .5; y = 1 - 2 * k / 14000; a = np.pi * (1 + 5 ** .5) * k; h = np.sqrt(1 - y * y); c = np.column_stack([h * np.cos(a), y, h * np.sin(a)]); c = c[(c[:, 0] > 0) & (c[:, 2] > -.985)]
        ax = np.linspace(-np.pi * .985, np.pi * .985, 520); ax = ax[np.argsort(np.abs(ax))]; c = np.vstack([np.column_stack([0 * ax, np.sin(ax), np.cos(ax)]), c[np.argsort(-c[:, 2] + r.normal(0, .02, len(c)))]]); t = np.full(len(c), .06)
        for _ in range(26): t -= np.clip(s.fn(s.C + c * t[:, None]), -.05, .02) * .9
        p = s.C + c * t[:, None]; deg = np.degrees(np.arccos(np.clip(c[:, 2], -1, 1))); gap = np.interp(deg, [0, 30, 50, 80, 120, 180], [.0062, .0066, .0092, .0130, .0180, .0230]) * np.where((p[:, 0] < .026) & (np.abs(p[:, 1] + .034) < .022) & (p[:, 2] > .05), .58, 1); gap = np.where((np.abs(s.F.neckline(HC + K * p)) < .014) & (p[:, 1] < -.06), np.minimum(gap, .0066), gap); u = (p[:, 0] - s.ex) / s.ew; m = np.clip(p[:, 0] / s.mw, 0, 1); e = .0014; fr = p[:, 2] > .04
        bad = fr & (np.abs(u) < 1) & (p[:, 1] < s.lid(np.clip(u, -1, 1), 1) + e) & (p[:, 1] > s.lid(np.clip(u, -1, 1), -1) - e); bad |= fr & (p[:, 0] < s.mw) & (p[:, 1] < s.lips(m, 0, o)[1] + e) & (p[:, 1] > s.lips(m, 3, o)[1] - e); bad |= (p[:, 0] > 0) & (p[:, 0] < gap * .45); keep = [*s.q]; cell = {}; G = .012; idx = lambda v: tuple(np.floor(v / G).astype(int)); [cell.setdefault(idx(v), []).append(v) for v in keep]
        for v, g in zip(p[~bad], gap[~bad]):                                # 一个个试，离已有的点太近就不要
            i, j, l = idx(v); n = int(np.ceil(g / G)); near = [w for a in range(i - n, i + n + 1) for b in range(j - n, j + n + 1) for d in range(l - n, l + n + 1) for w in cell.get((a, b, d), ())]
            if near and np.min(np.linalg.norm(np.array(near) - v, axis=1)) < g: continue
            keep.append(v); cell.setdefault((i, j, l), []).append(v)
        s.q = np.array(keep); s.tag += [('skin',)] * (len(keep) - len(tag))

    def weave(s):
        """连成三角形：按方向摊平后做 Delaunay，挖掉眼裂和嘴，再镜像出另一半"""
        n = len(s.q); on = np.abs(s.q[:, 0]) < 1e-6; s.q[on, 0] = 0; R = np.flatnonzero(~on); s.full = np.vstack([s.q, s.q[R] * [-1, 1, 1]]); s.src = np.r_[np.arange(n), R]; s.sgn = np.r_[np.ones(n), -np.ones(len(R))]; d = unit(s.full - s.C); a = np.arccos(np.clip(d[:, 2], -1, 1)); h = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9); U = d[:, :2] / h[:, None] * a[:, None]; T = Delaunay(U).simplices
        area = lambda P: (P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 1] - P[:, 0, 1]) - (P[:, 1, 1] - P[:, 0, 1]) * (P[:, 2, 0] - P[:, 0, 0]); c = area(U[T]); T = np.where((c < 0)[:, None], T[:, ::-1], T); T = T[np.abs(c) > 1e-9]
        eye = np.array([t[0] == 'eye' and t[1] == 0 for t in s.tag])[s.src]; inn = np.array([t[0] == 'lip' and (t[1] in (1, 2) or t[2] == 1.) for t in s.tag])[s.src]; m = s.full[T].mean(1); u = (np.abs(m[:, 0]) - s.ex) / s.ew; k = np.clip(np.abs(m[:, 0]) / s.mw, 0, 1); hole = eye[T].all(1) & (np.abs(u) < 1) & (m[:, 1] < s.lid(u, 1)) & (m[:, 1] > s.lid(u, -1)); hole |= inn[T].all(1) & (m[:, 1] < s.lips(k, 1, 1.)[1] + 1e-6) & (m[:, 1] > s.lips(k, 2, 1.)[1] - 1e-6); s.tri = T[~hole]

    # —— 表情 ——
    def arcs(s, x, a, h): r = np.sqrt(np.maximum((EYE + h) ** 2 - (x - s.ex) ** 2, 1e-8)); return s.E[1] + r * np.sin(a), s.ez + r * np.cos(a)
    def angle(s, x, y, h=.0): r = np.sqrt(np.maximum((EYE + h) ** 2 - (x - s.ex) ** 2, 1e-8)); return np.arcsin(np.clip((y - s.E[1]) / r, -1, 1))
    def closing(s, u, a, up, blink):
        """眨眼时眼皮上的一点转到哪个角度；up 上眼皮，a 是睁眼时的角度"""
        x = s.ex + u * s.ew; hi, lo = s.angle(x, s.lid(u, 1)), s.angle(x, s.lid(u, -1)); meet = lo + (hi - lo) * .10; fold = s.angle(x, s.lid(u, 1) + s.rings[3]); f = np.where(up, np.clip((fold - a) / np.maximum(fold - hi, 1e-5), 0, 1.6), 1.); return np.where(up, a + (fold - (fold - meet) * f - a) * blink, a + (meet - lo) * np.exp(-np.maximum(lo - a, 0) / .16) * blink)

    def pose(s, blink=0., smile=0., open_=None, lift=0.):
        """所有点在某个表情下的位置"""
        o = s.mo if open_ is None else open_; q = s.q.copy(); x, y = q[:, 0].copy(), q[:, 1].copy(); base = o == s.mo and not (blink or smile or lift); fr = rise(q[:, 2], .02, .06); dx, dy, dz = np.zeros(len(q)), np.zeros(len(q)), np.zeros(len(q)); A = np.array([t[2] if t[0] == 'lip' else 0. for t in s.tag]); part = np.array([t[1] if t[0] == 'lip' else -1 for t in s.tag])
        m = np.linspace(0, 1, 21); src, mv = [], []
        for k in (0, 3):                                                    # 嘴唇外沿怎么动，附近的皮肤就跟着怎么动，越远越少
            x0, y0 = s.lips(m, k, 1.); x1, y1 = s.lips(m, k, o, smile); src.append(np.column_stack([x0, y0])); mv.append(np.column_stack([x1 - x0, y1 - y0]))
        src, mv = np.vstack(src), np.vstack(mv); D = np.linalg.norm(np.column_stack([x, y])[:, None] - src[None], axis=2); w = 1 / (D + .0015) ** 3; f = (w[..., None] * mv[None]).sum(1) / w.sum(1)[:, None]; near = D.min(1); fall = np.exp(-(near / np.where(y < s.my, .030, .014)) ** 2) * fr; skin = part < 0; dx += np.where(skin, f[:, 0] * fall, 0); dy += np.where(skin, f[:, 1] * fall, 0)
        for k in range(4): i = np.flatnonzero(part == k); x1, y1 = s.lips(A[i], k, o, smile); dx[i], dy[i] = x1 - x[i], y1 - y[i]
        ck = bell(np.hypot((x - .054), (y + .040 * s.L) * 1.15), .026) * fr * skin; dy += smile * .0050 * ck; dx += smile * .0016 * ck; dz += smile * .0042 * ck; b0, b1 = s.k['brow'][1], s.k['brow'][3]; by = (b0 + b1) / 2 + .003; bw = np.where(y > by, .020, .013); dy += lift * .0075 * bell(y - by, bw) * rise(x, -.004, .012) * rise(.092 - x, 0, .020) * fr * skin
        low = np.array([t[0] == 'eye' and t[2] < 0 for t in s.tag]); squint = np.array([(1 - t[1] / 5) if t[0] == 'eye' and t[2] < 0 else 0. for t in s.tag]) * np.array([1 - t[4] ** 2 if t[0] == 'eye' else 0. for t in s.tag]); dy += smile * .0022 * squint; lipz = np.array([(.0016 if t[1] in (1, 2) else .0004) * (1 - t[2] ** 4) if t[0] == 'lip' else 0. for t in s.tag])
        nx, ny = x + dx, y + dy; front = q[:, 2] > .020; Z0 = q[:, 2].copy(); z = q[:, 2] + dz
        if front.any(): i = np.flatnonzero(front & (np.abs(q[:, 0]) < .105)); z[i] = s.z(nx[i], ny[i]) + dz[i]
        z = z + lipz; ei = np.flatnonzero([t[0] == 'eye' for t in s.tag]); t = [s.tag[i] for i in ei]; j = np.array([a[1] for a in t]); u = np.clip((nx[ei] - s.ex) / s.ew, -1, 1); up = np.array([a[2] for a in t]) > 0; w = np.interp(j, [0, 1, 2, 3, 4, 5], [1, .92, .72, .42, .15, 0]); a = s.angle(nx[ei], ny[ei]); ys, zs = s.arcs(nx[ei], a, .0010); z[ei] = z[ei] * (1 - w) + np.maximum(zs, z[ei] - .004) * w          # 眼皮贴着眼球
        if blink:
            b = s.closing(u, a, up, blink); yb, zb = s.arcs(nx[ei], b, .0011); go = (j <= 3) & (up | (j <= 2)); f = np.where(go, 1, 0) * np.clip((1 - np.abs(u)) * 8, 0, 1); ny[ei] += (yb - ny[ei]) * f; z[ei] = np.where(f > 0, np.maximum(zb, z[ei] * (1 - f) + zb * f), z[ei])
        p = np.column_stack([nx, ny, z]); e = p - s.E; d = np.linalg.norm(e, axis=1); lo = EYE + np.where([t[0] == 'eye' and t[1] < 2 for t in s.tag], .0008, .0016); i = np.flatnonzero((d < lo) & (z > s.ez)); p[i] = s.E + e[i] * (lo[i] / d[i])[:, None]; return p           # 皮肤不能陷进眼球里

    # —— 整个头：皮肤、眼皮内沿、口腔、牙、舌头，睫毛另成一块 ——
    def assemble(s, tone):
        """返回 {'head': (点的函数, 三角形, 颜色, 贴图坐标, 哪些点是皮肤), 'lash': (点的函数, 三角形, 颜色含透明度)}"""
        A = {}; [A.setdefault(t[:4], i) for i, t in enumerate(s.tag) if t[0] == 'eye']; n = 11; ring = lambda j: [A[('eye', j, 1, i)] for i in range(n)] + [A[('eye', j, -1, i)] for i in range(n - 2, 0, -1)]; at = {(t[1], round(t[2], 6)): i for i, t in enumerate(s.tag) if t[0] == 'lip'}; ms = [round(float(a), 6) for a in np.sin(np.linspace(0, 1, 9) * np.pi / 2)]; ms[-1] = 1.0
        R0 = np.array(ring(0)); top = [at[(1, m)] for m in ms[:-1]]; low = [at[(2, m)] for m in ms[:-1]]; corner = at[(0, 1.0)]; mw, lipc, toneL = s.mw, lin(hexc(s.k['lip'])), lin(np.asarray(tone)); T, C, W = [], [], []; count = len(s.full)
        def quads(a, b, close=True, flip=False):
            a, b = np.asarray(a), np.asarray(b); k = np.arange(len(a) if close else len(a) - 1); l = (k + 1) % len(a); q = np.vstack([np.column_stack([a[k], a[l], b[l]]), np.column_stack([a[k], b[l], b[k]])]); return q[:, ::-1] if flip else q
        inv = {(int(i), float(g)): k for k, (i, g) in enumerate(zip(s.src, s.sgn))}; mate = lambda i, g: inv[(int(i), float(g))] if (int(i), float(g)) in inv else inv[(int(i), 1.0)]; full = lambda ids, g: np.array([mate(i, g) for i in ids])
        for g in (1, -1):                                                   # 眼皮的厚度
            ids = np.arange(count, count + len(R0)); T.append(quads(full(R0, g), ids, True, g > 0)); C.append(np.vstack([toneL * [.62, .42, .40]] * len(R0))); count += len(R0)
        loop = [mate(i, 1) for i in top] + [mate(corner, 1)] + [mate(i, 1) for i in low[::-1]] + [mate(i, -1) for i in low[1:]] + [mate(corner, -1)] + [mate(i, -1) for i in top[:0:-1]]; prev = np.array(loop); L = len(loop); s.bag = [(.0035, .985, lipc * .62), (.0085, .93, lipc * .30), (.0180, .72, np.array([.10, .014, .012]))]
        for back, k, col in s.bag: ids = np.arange(count, count + L); T.append(quads(prev, ids, True, True)); C.append(np.vstack([col] * L)); prev = ids; count += L
        T.append(np.column_stack([prev, np.full(L, count), np.roll(prev, -1)])); C.append(np.array([[.05, .008, .008]])); count += 1
        w = np.cumsum([0, .0070, .0062, .0058, .0050, .0044]); w = w / w[-1] * mw * .97; s.teeth = []; ivory = lin(np.array([.955, .935, .895]))
        for g in (1, -1):
            for a, b in zip(w[:-1], w[1:]):                                 # 上排牙，一颗一小片，中间鼓一点
                x = np.linspace(a, b, 4); ids = np.arange(count, count + 12).reshape(3, 4); count += 12; s.teeth.append((g, x)); [T.append(quads(ids[k], ids[k + 1], False, g > 0)) for k in range(2)]; shade_ = np.array([[.60, .72, .80], [.86, 1, 1], [.86, 1, 1], [.60, .72, .80]]).T * (1 - .42 * rise(x, mw * .45, mw)); C.append((shade_[..., None] * ivory).reshape(-1, 3))
        ids = np.arange(count, count + 18).reshape(2, 9); count += 18; T.append(quads(ids[0], ids[1], False, True)); C.append(np.repeat((ivory * [.50, .56, .60])[None] * (1 - .45 * rise(np.abs(np.linspace(-1, 1, 9)), .5, 1))[:, None], 1, 0)); C.append(C[-1] * .9); ids = np.arange(count, count + 35).reshape(5, 7); count += 35; [T.append(quads(ids[k], ids[k + 1], False, True)) for k in range(4)]; C.append(np.vstack([lin(np.array([.80, .40, .38])) * v for v in np.repeat([.42, .72, .95, .85, .55], 7)])); s.extra = np.vstack(C); s.loop, s.R0 = np.array(loop), R0; s.n0 = len(s.full); tri = np.vstack([s.tri, *T])

        def place(**m):
            q = s.pose(**m); p = q[s.src] * np.column_stack([s.sgn, np.ones((len(s.src), 2))]); o = m.get('open_'); o = s.mo if o is None else o; sm = m.get('smile', 0.); out = [p]
            for g in (1, -1): r = p[full(R0, g)]; c = s.E * [g, 1, 1]; out.append(c + unit(r - c) * (EYE - .0012))
            r = p[s.loop]; c = r.mean(0)
            for back, k, _ in s.bag: e = c + (r - c) * [k, k, 1]; e[:, 2] = r[:, 2] - back; out.append(e)
            out.append((c - [0, 0, .026])[None]); yt = lambda x: s.lips(np.clip(x / (mw * (1 + .06 * sm)), 0, 1), 1, o, sm)[1]; yb = s.lips(np.array([0.]), 2, o, sm)[1][0]
            zs = [s.z(np.full(1, float(a.mean())), np.full(1, s.my))[0] - .0058 for _, a in s.teeth]
            for (g, x), zt in zip(s.teeth, zs): t = yt(x); h = .0104 * (1 - .18 * (x / mw) ** 2); y = np.stack([t + .0022, t - h * .5, t - h]); z = zt - np.array([[.0012, 0, 0, .0012]]) - np.array([[.0004], [0], [.0008]]); out.append(np.column_stack([np.tile(x * g, 3), y.ravel(), np.broadcast_to(z, (3, 4)).ravel()]))
            x = np.linspace(-1, 1, 9) * mw * .95; t = yt(np.abs(x)); z = np.interp(np.abs(x), *zip(*sorted((float(a.mean()), b) for (g, a), b in zip(s.teeth, zs) if g > 0))) - .0013; out += [np.column_stack([x, t + .0024, z]), np.column_stack([x, t - .0104 * (1 - .18 * (x / mw) ** 2) + .0012, z])]
            u = np.linspace(-1, 1, 7); z0 = s.z(np.zeros(1), np.full(1, s.my))[0]
            for v, dy, dz in ((0, -.0035, -.012), (1, .0000, -.0072), (2, .0030, -.0072), (3, .0056, -.0095), (4, .0070, -.0150)): out.append(np.column_stack([u * mw * .62, yb + dy * (1 - .45 * u * u) + .0012 * u * u - .0004 * (1 - np.abs(u) * 6).clip(0), z0 + dz - .0050 * u * u]))
            return np.vstack(out)
        k = s.k['misc'][0]; us = np.array([s.tag[i][4] for i in R0[:n]]); lashc, browny = lin(hexc(s.k['lash'])), toneL * [.40, .27, .25]; LT, LC = [], []; lc = 0
        for g in (1, -1):
            a = np.arange(lc, lc + 5 * (n + 3)).reshape(5, n + 3); lc += a.size; f = g < 0
            for j in range(4): LT.append(quads(a[j, :n] if j < 2 else a[j], a[j + 1, :n] if j < 2 else a[j + 1], False, not f))
            fade = np.r_[.0, .55, .9, np.ones(n - 3), .9, .6, .0]; col = np.zeros((5, n + 3, 4)); col[:, :, :3] = lashc; col[0, :, 3] = 0; col[1, :, 3] = .46; col[2, :, 3] = fade; col[3, :, 3] = fade; col[4, :, 3] = 0; col[1, [0, n - 1], 3] = .2; LC.append(col.reshape(-1, 4)); b = np.arange(lc, lc + 3 * n).reshape(3, n); lc += b.size; LT += [quads(b[0], b[1], False, f), quads(b[1], b[2], False, f)]; al = .16 + .5 * rise(us, -.7, .9); col = np.zeros((3, n, 4)); col[..., :3] = browny; col[1, :, 3] = al; col[0, :, 3] = al * .9; LC.append(col.reshape(-1, 4))
        J = np.array([[A[('eye', j, 1, i)] for i in range(n)] for j in range(4)]); B = np.array([[A.get(('eye', j, -1, i), A[('eye', j, 1, i)]) for i in range(n)] for j in range(3)])

        def lash(**m):
            q = s.pose(**m); bl = m.get('blink', 0.); out = []; P = q[J]; c = s.E; thick = k * (.0016 + .0013 * rise(us, -.9, .9)); wing = np.maximum(0, us - .82) * k * .012; hi = 1.4 * thick + wing
            off = lambda i, d: P[0, i] + unit(P[2, i] - P[0, i]) * d
            lift = lambda p, h: p + unit(p - c) * h; m0 = P[0]; down = lambda d: np.array([c + (lambda v, a: np.array([v[0], v[1] * np.cos(a) - v[2] * np.sin(a), v[1] * np.sin(a) + v[2] * np.cos(a)]))(p - c, d * (1 - bl) / EYE) for p in m0]); a0 = down(.0062); a0 = c + unit(a0 - c) * (EYE + .0005); a1 = c + unit(m0 - c) * (EYE + .0006)
            outer = lambda y0, y1: np.array([[P[0, -1, 0] + d, P[0, -1, 1] + y0 + (y1 - y0) * t, 0] for d, t in ((.0016, .33), (.0032, .67), (.0048, 1.))]); w0, w1, w2 = outer(-.0002, .0017 * k), outer(hi[-1], .0024 * k), outer(hi[-1] + .0006, .0026 * k)
            for w_ in (w0, w1, w2): w_[:, 2] = np.interp(w_[:, 0], P[:4, -1, 0], P[:4, -1, 2]) + .0009
            pad = lambda r: np.vstack([r, np.repeat(r[-1:], 3, 0)]); r2 = lift(m0, .0007) - [0, .0003, 0]; r3 = np.array([lift(off(i, hi[i]), .0008) for i in range(n)]); r4 = np.array([lift(off(i, hi[i] + .0007), .0005) for i in range(n)]); up_ = np.vstack([pad(a0), pad(a1), r2, w0, r3, w1, r4, w2]); Q = q[B]; lo = np.vstack([c + unit(Q[0] - c) * (EYE + .0004), lift(Q[0] * .8 + Q[1] * .2, .0006), lift(Q[0] * .25 + Q[1] * .75, .0004)])
            for g in (1, -1): out += [up_ * [g, 1, 1], lo * [g, 1, 1]]
            return np.vstack(out)
        q = s.full; uv = np.vstack([s.uv(s.pose()[s.src][:, :2] * np.column_stack([s.sgn, np.ones(len(s.src))]), q[:, 2]), np.tile([.978, .982], (len(s.extra), 1))]); return dict(head=(place, tri, uv, s.n0), lash=(lash, s.outward(lash(), np.vstack(LT)), np.vstack(LC)))

    def outward(s, p, T):
        """每个三角形都朝眼球外面，背面剔除才不会把睫毛剔掉"""
        n = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]]); c = p[T].mean(1); return np.where(((n * (c - s.E * np.column_stack([np.sign(c[:, 0]), np.ones((len(c), 2))]))).sum(1) < 0)[:, None], T[:, ::-1], T)

    # —— 贴图 ——
    WIN = (-.022, .126, .112)                                               # 贴图盖住的范围：中心高度、半宽、半高。左右对称，所以只画一半，另一半镜像
    @staticmethod
    def bendy(t): t = np.clip(t, -1, 1); return 1.35 * t - .35 * t ** 3
    def uv(s, p, z):
        """从正面投影；绕到脑后的部分推到图的右边缘去，那里只有肤色"""
        c = s.WIN; x = np.abs(p[:, 0]) + np.clip(.040 - z, 0, 1) * 1.6; u = s.bendy(x / c[1]).clip(0, .94); v = .5 - .5 * s.bendy((p[:, 1] - c[0]) / c[2]); return np.column_stack([u, np.clip(v, .004, np.interp(u, [.70, .90], [.996, .94]))])          # 右下角留了一小块白给牙齿和口腔用

    def paint(s, tone, n=512):
        """眉毛、腮红、皱纹、双眼皮、鼻孔、嘴唇，画成右半边脸的一张图"""
        t = np.linspace(-1, 1, 4001); m = n * 3 // 4; g = lambda q: np.interp(q, s.bendy(t), t); X, Y = np.meshgrid(g((np.arange(m) + .5) / m) * s.WIN[1], s.WIN[0] - g((np.arange(n) + .5) / n * 2 - 1) * s.WIN[2]); x = X; y = Y; col = np.tile(lin(np.asarray(tone)), (n, m, 1)); L, m0 = s.L, s.k['misc']; ln = s.k['lines']; blush = lin(hexc(s.k['blush'])); px = s.WIN[1] * 1.2 / m; ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); aa = lambda d: np.clip(.5 - d / (px * 1.1), 0, 1); mix = lambda a, b, w: a + (b - a) * w[..., None]
        def arc(a, b, c):
            m = np.full(x.shape, 1e3); o = np.asarray(a, float); a, b, c = (np.asarray(v, float) for v in (a, b, c))
            for i in range(1, 13): t = i / 12; q = (a * (1 - t) + b * t) * (1 - t) + (b * (1 - t) + c * t) * t; e = q - o; wx, wy = x - o[0], y - o[1]; k = np.clip((wx * e[0] + wy * e[1]) / (e @ e), 0, 1); m = np.minimum(m, np.hypot(wx - e[0] * k, wy - e[1] * k)); o = q
            return m
        fur = lambda d, w: np.exp(-(d / w) ** 2); e2 = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2)
        col = mix(col, col * blush, m0[2] * e2(.068, -.038 * L, .030, .021)); col = mix(col, col * blush, .35 * m0[2] * e2(0, -.036 * L, .016, .013)); mw, my, ex, ey, ew = s.mw, s.my, s.ex, s.ey, s.ew; f = ln[0] * fur(arc((.0215, -.031 * L), (mw + .012, my + .020), (mw + .0135, my - .006)), .0030); f = f + ln[1] * fur(arc((ex - ew * .85, ey - s.el - .0040), (ex, ey - s.el - .0165), (ex + ew * 1.05, ey - s.el - .0025)), .0024)
        for k in (-1, 0, 1): f = f + ln[2] * .55 * fur(arc((ex + ew * 1.26, ey + s.et - k * .0040), (ex + ew * 1.42, ey + s.et - k * .0068), (ex + ew * 1.60, ey + s.et - k * .0110)), .0018) * ss(1.62, 1.35, (x - ex) / ew)
        for i in range(3): f = f + ln[3] * fur(Y - (.052 + i * .0125 + .0022 * np.sin(X * 95 + i * 2.1) - X * X * 1.2), .0021) * ss(.066 - i * .006, .040, x)
        f = f + ln[4] * fur(arc((mw + .004, my - .006), (mw + .0085, my - .018), (mw + .0055, my - .029)), .0024); col = col * (1 - (1 - np.array([.80, .68, .62])) * (np.clip(f, 0, 1) * .74)[..., None]); col = col * (1 - (1 - np.array([.42, .26, .22])) * (.55 * ss(1, .25, np.hypot((x - .0088) / .0062, (y + .0465 * L) / .0030)))[..., None])
        u = (x - ex) / ew; uc = np.clip(u, -1, 1); up = s.lid(uc, 1) + s.et * (u - uc); lo = s.lid(uc, -1) + s.et * (u - uc); cr = y - (up + .0050 + .0014 * u); col = col * (1 - (1 - np.array([.62, .46, .40])) * (m0[1] * fur(cr, .0011) * ss(1.12, .75, np.abs(u)))[..., None]); col = col * (1 - (1 - np.array([.84, .72, .68])) * (.55 * ss(.012, 0, np.abs(y - up)) * ss(1.35, .6, np.abs(u)))[..., None])
        b = s.k['brow']; bt = np.clip((x - b[0]) / (b[2] - b[0]), 0, 1); by = b[1] + (b[3] - b[1]) * bt + b[4] * 4 * bt * (1 - bt) * (1 - .35 * (.5 - bt)); bw = b[5] * ss(-.10, .22, bt + .05) * (1 - .72 * ss(.45, 1, bt)); bd = np.maximum(np.abs(y - by) - bw, np.maximum(b[0] - x, x - b[2])); hair = .80 + .20 * np.sin((x - (y - by) * 1.3) * 1500); col = mix(col, lin(hexc(s.k['browColor'])), b[6] * (.45 + .55 * hair) * ss(.0011, -.0011, bd))
        lip = lin(hexc(s.k['lip'])); m = np.clip(X / mw, -1, 1); nn = 1 - m * m; ml = (np.abs(X) - mw); L4 = [s.lips(np.abs(m), k, s.mo)[1] for k in range(4)]; yc = (L4[1] + L4[2]) / 2; inside = aa(np.maximum(np.maximum(Y - L4[0], L4[3] - Y), ml)); tint = np.where(Y > yc, .86, 1 + .16 * fur(Y - (L4[2] - s.ll * .45), s.ll * .35)); col = mix(col, lip * tint[..., None], inside * .90); edge_ = np.minimum(np.abs(Y - L4[1]), np.abs(Y - L4[2])); col = mix(col, lip * .30, aa(np.maximum(edge_ - .00085 * (.5 + .5 * nn), ml - .0010)) * .9); col = mix(col, lip * .42, .7 * ss(.0030, .0006, np.hypot(x - mw, Y - s.lips(np.array([1.]), 1, s.mo)[1][0])))
        out = np.where(col <= .0031308, col * 12.92, 1.055 * np.clip(col, 0, 1) ** (1 / 2.4) - .055); out[-20:, -18:] = 1; b = io.BytesIO(); Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype('u1')).save(b, 'WEBP', quality=93, method=6); return b.getvalue()

    # —— 眼球 ——
    def ball(s, n=24, m=9, wide=74):
        a = np.radians(np.linspace(0, wide, m)) ** 1.0; b = np.arange(n) * 2 * np.pi / n; P = [np.array([[0, 0, 1.]])] + [np.column_stack([np.sin(t) * np.cos(b), np.sin(t) * np.sin(b), np.full(n, np.cos(t))]) for t in a[1:]]; P = np.vstack(P); T = [np.column_stack([np.zeros(n, int), 1 + np.arange(n), 1 + (np.arange(n) + 1) % n])]
        for j in range(m - 2): x, y = 1 + j * n + np.arange(n), 1 + (j + 1) * n + np.arange(n); x2, y2 = 1 + j * n + (np.arange(n) + 1) % n, 1 + (j + 1) * n + (np.arange(n) + 1) % n; T += [np.column_stack([x, y, y2]), np.column_stack([x, y2, x2])]
        r = np.sin(np.radians(wide)); return P * (EYE - .0004) * K, np.vstack(T), P, np.column_stack([.5 + .5 * P[:, 0] / r, .5 - .5 * P[:, 1] / r])

    def iris(s, n=256, wide=74):
        r = np.sin(np.radians(wide)) * EYE; g = ((np.arange(n) + .5) / n * 2 - 1) * r; X, Y = np.meshgrid(g, -g); qx, qy = X / s.ir, Y / s.ir; d = np.hypot(qx, qy); ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); px = 2 * r / n / s.ir; aa = lambda v: np.clip(.5 - v / (px * 1.2), 0, 1)[..., None]; c = lin(hexc(s.k['iris'])); w = np.tile([.96, .945, .925], (n, n, 1)) * (1 - .16 * ss(.55, 1., np.abs(X) / s.ew))[..., None]
        i = c * (.55 + .95 * ss(.35, .95, d) * ss(.7, -.9, qy))[..., None] * 1.15; i = i + (c * .22 - i) * ss(.80, 1., d)[..., None]; i = np.array([.008, .006, .006]) + (i - np.array([.008, .006, .006])) * ss(.40, .52, d)[..., None]; w = w + (i - w) * aa(d - 1); w = w + (1. - w) * aa(np.hypot(qx + .34, qy - .36) - .27); w = w + (.9 - w) * .75 * aa(np.hypot(qx - .36, qy + .40) - .13)
        out = np.where(w <= .0031308, w * 12.92, 1.055 * np.clip(w, 0, 1) ** (1 / 2.4) - .055); b = io.BytesIO(); Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype('u1')).save(b, 'WEBP', quality=92, method=6); return b.getvalue()
