"""布料花纹，全部用代码画出来（没有用任何照片或现成图案）。返回 webp 字节。"""
import io
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

hx = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)); TAU = 2 * np.pi


def tone(a, k=.42):
    """贴图也照 glb.dye 的办法把暗部补回来，画面上才是想要的颜色"""
    a = np.asarray(a, float) / 255; c = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); m = c.min(-1, keepdims=True); x = np.sqrt(np.maximum(m, 0) / 6.25); c = c + np.where(m < .04, x - 6.25 * x * x, .04) * k; return Image.fromarray((np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055).clip(0, 1) * 255).round().astype(np.uint8))


def webp(im, q=82): b = io.BytesIO(); im.convert('RGB').save(b, 'WEBP', quality=q, method=6); return b.getvalue()


def cloud(w, h, cells, seed, wrap=True):
    """柔和的噪声，0..1，左右上下可以无缝衔接"""
    r = np.random.default_rng(seed); o = np.zeros((h, w)); a = 1; s = 0
    for c in cells:
        g = r.random((max(1, round(c * h / w)), c)); g = np.pad(g, ((0, 1), (0, 1)), mode='wrap'); y, x = np.linspace(0, g.shape[0] - 1, h, endpoint=False), np.linspace(0, g.shape[1] - 1, w, endpoint=False); i, j = y.astype(int), x.astype(int); u, v = (y - i)[:, None], (x - j)[None]; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        o += a * ((g[i][:, j] * (1 - v) + g[i][:, j + 1] * v) * (1 - u) + (g[i + 1][:, j] * (1 - v) + g[i + 1][:, j + 1] * v) * u); s += a; a *= 0.55
    return o / s


def blend(a, b, t): t = np.clip(t, 0, 1)[..., None]; return a * (1 - t) + np.asarray(b, float) * t
def polar(cx, cy, r, a): return np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)])


class Canvas:
    """衣服的展开图：u 是绕身体一圈（正中是身前），v 是第 290–510 行（见 cloth.wrap，rep=(1, 1.5)）。spot 给出从正面（或背面）看过去某个位置在图上哪里，画的时候就能和设计稿对上"""
    def __init__(s, F, ground, w=1024, h=384, k=3): s.F, s.w, s.h, s.k = F, w, h, k; s.im = ground.resize((w * k, h * k)); s.d = ImageDraw.Draw(s.im)

    def spot(s, x, row, back=False):
        y = (181 - row) / 1000; z = -.21 if back else .21
        for _ in range(60): e = s.F.torso(np.array([[x, y, z]]))[0]; z -= np.clip(e, -.012, .03) * .8 * (-1 if back else 1)
        r = np.hypot(x, z - .028); a = np.arctan2(x, z - .028); t = np.clip((y - (181 - 350) / 1000) / .032, 0, 1); y += .7 * np.clip(.085 - r, 0, 1) * t * t * (3 - 2 * t); W, H = s.im.size; return np.array([(a / TAU + .5) * W, (-.109 - y) / .22 * H]), np.array([W / (TAU * r), H / .22])

    def poly(s, o, P, fill): c, k = o; Q = c + np.asarray(P) * k * [1, -1]; [s.d.polygon([(x + q * s.im.size[0], y) for x, y in Q], fill=fill) for q in (-1, 0, 1)]
    def line(s, o, P, fill, w): c, k = o; Q = c + np.asarray(P) * k * [1, -1]; [s.d.line([(x + q * s.im.size[0], y) for x, y in Q], fill=fill, width=max(1, round(w * s.im.size[1] / 220)), joint='curve') for q in (-1, 0, 1)]
    def done(s, q=80): return webp(tone(s.im.filter(ImageFilter.GaussianBlur(s.k * .35)).resize((s.w, s.h), Image.LANCZOS)), q)


mixc = lambda a, b, t: tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))


def leaf(C, o, x, y, a, L, wd, c, vein, curl=0.0):
    """一片叶子：从 (x, y) 朝 a 长出去，长 L、半宽 wd；边上两三道缓缓的弯，一半亮一半暗，中间一道叶脉"""
    t = np.linspace(0, 1, 22); b = a + curl * t; px, py = x + np.cumsum(np.cos(b)) * L / 22, y + np.cumsum(np.sin(b)) * L / 22; s = wd * np.sin(np.pi * t ** .75) * (1 + .13 * np.sin(t * 13)); nx, ny = -np.sin(b), np.cos(b); up, dn = np.column_stack([px + nx * s, py + ny * s]), np.column_stack([px - nx * s, py - ny * s]); C.poly(o, np.vstack([up, dn[::-1]]), c); C.poly(o, np.vstack([np.column_stack([px, py]), dn[::-1]]), mixc(c, vein, .30)); C.line(o, np.column_stack([px, py])[:-2], mixc(c, vein, .8), .8)
    for i in range(5, 17, 4): C.line(o, [(px[i], py[i]), (px[i] + nx[i] * s[i] * .7 + np.cos(b[i]) * s[i] * .6, py[i] + ny[i] * s[i] * .7 + np.sin(b[i]) * s[i] * .6)], mixc(c, vein, .5), .5); C.line(o, [(px[i], py[i]), (px[i] - nx[i] * s[i] * .7 + np.cos(b[i]) * s[i] * .6, py[i] - ny[i] * s[i] * .7 + np.sin(b[i]) * s[i] * .6)], mixc(c, vein, .6), .5)


# —— 彩姨：蓝底牡丹 ——
def petal(C, o, x, y, a, L, half, rim, mid, deep, line):
    """一片花瓣：根部窄、外沿宽，边上有三道圆圆的波浪；外浅里深，加几道细纹"""
    t = np.linspace(-1, 1, 31); q = L * (1 - .25 * np.abs(t) ** 2.6 + .034 * np.cos(t * 9.4)); S = np.column_stack([q * np.cos(a + t * half), q * np.sin(a + t * half)]); c = np.array([x, y]); C.poly(o, c + np.vstack([[0, 0], S + S / L * .0008]), line)
    for j in range(9): g = j / 8; C.poly(o, c + np.vstack([[0, 0], S * (1 - .74 * g)]), mixc(rim, mid, g * 1.7) if g < .59 else mixc(mid, deep, (g - .59) / .41))
    for v in (-.60, -.30, 0, .30, .60): C.line(o, [(x + np.cos(a + v * half * (.75 + .25 * z)) * z * L, y + np.sin(a + v * half * (.75 + .25 * z)) * z * L) for z in (.34, .56, .82 - .22 * abs(v))], mixc(mid, deep, .6), .5)


def peony(F, w=1024, h=384, seed=4):
    """藏青底上几朵大牡丹，灰蓝的藤和叶子绕着花把空的地方填满"""
    r = np.random.default_rng(seed); n = cloud(w, h, (9, 23, 61), 1); base = blend(blend(np.full((h, w, 3), hx('#2c374c'), float), hx('#242e41'), (n - .45) * 2.6), hx('#364359'), (cloud(w, h, (13, 37, 90), 2) - .55) * 2.4); C = Canvas(F, Image.fromarray(base.astype(np.uint8)), w, h); rim, mid, deep, line = hx('#8a97a6'), hx('#677d9b'), hx('#435b7b'), hx('#344661'); stem, green, pale, vein = hx('#686d74'), hx('#667383'), hx('#7a8794'), hx('#3d4b61')
    def bloom(o, R, tilt=0.0):
        down = lambda A: sorted(A, key=lambda a: -np.sin(a))                    # 先画后面的，再画前面的
        for a in down([tilt + i * TAU / 7 + r.normal(0, .07) for i in range(7)]): petal(C, o, 0, 0, a, R * r.uniform(.92, 1.06), .54, rim, mid, deep, line)
        for a in down([tilt + .45 + i * TAU / 5 + r.normal(0, .07) for i in range(5)]): petal(C, o, 0, .02 * R, a, R * r.uniform(.62, .70), .64, rim, mid, deep, line)
        for a in (.95, 2.19, 1.57): petal(C, o, 0, .02 * R, a + tilt * .2, R * .44, .50, rim, mid, deep, line)
        C.poly(o, polar(0, .17 * R, R * .11, np.linspace(0, TAU, 15)), hx('#434b59')); [C.poly(o, polar(*polar(0, .18 * R, R * .065, i * TAU / 6)[0], R * .024, np.linspace(0, TAU, 8)), hx('#8d9194')) for i in range(6)]
        for a, L in ((.62, .54), (2.52, .54), (1.16, .52), (1.98, .52), (1.57, .45)): petal(C, o, 0, -.36 * R, a, R * L, .56, mixc(rim, (255, 255, 255), .10), mid, deep, line)
    def spray(x, row, back, a, L, m=3):
        o = C.spot(x, row, back); t = np.linspace(0, 1, 16); b = a + 1.4 * t * r.choice([-1, 1]); P = np.column_stack([np.cumsum(np.cos(b)), np.cumsum(np.sin(b))]) * L / 16; C.line(o, P, stem, 1.9)
        for i in range(m): j = 5 + i * 4; leaf(C, o, *P[min(j, 15)], b[min(j, 15)] + (.95, -.95)[i % 2], L * r.uniform(.52, .70), L * .23, (green, pale)[i % 2], vein, r.normal(0, .5))
        leaf(C, o, *P[-1], b[-1], L * .64, L * .24, pale, vein, .3)
    spots = [(.044, 424, 0, .043), (-.053, 344, 0, .031), (-.055, 478, 0, .037), (.080, 490, 0, .024), (-.028, 416, 1, .050), (.058, 342, 1, .033), (.086, 480, 1, .030), (-.088, 484, 1, .027)]
    for x, row, back, R in spots:
        for i in range(4): a = i * TAU / 4 + r.uniform(0, 1.2); spray(x + np.cos(a) * R * .60 * (-1 if back else 1), row - np.sin(a) * R * 600, back, a, R * r.uniform(.66, .95), 2)
    for x, row, back, a in ((-.036, 396, 0, 2.2), (-.028, 440, 0, .8), (.022, 350, 0, .8), (.026, 480, 0, -.5), (.058, 352, 0, 1.2), (-.092, 440, 0, 1.9), (.096, 430, 0, .9), (.018, 470, 1, 2.6), (-.022, 348, 1, .6), (.040, 388, 1, 2.0), (-.070, 356, 1, 1.0), (.096, 430, 1, 1.8), (-.094, 424, 1, 1.2), (.034, 446, 1, 2.4)): spray(x, row, back, a, .036, 4)
    for x, row, back, R in spots: bloom(C.spot(x, row, back), R, r.uniform(-.3, .3))
    return C.done(84)


# —— 琼琼：黑底团花刺绣 ——
def embroider(F, w=1024, h=384, seed=6):
    """上襟、下摆各一对团花，中间用卷草和小花连起来；背后下摆一朵。线是米白的，花是珊瑚色，衬一点墨绿"""
    r = np.random.default_rng(seed); C = Canvas(F, Image.new('RGB', (w, h), hx('#1b1a1e')), w, h); cream, coral, blush, teal, dark = hx('#cbbf9f'), hx('#b4604f'), hx('#cf917a'), hx('#445f5c'), hx('#2a1f21')
    def flower(o, x, y, R, n, a0, c, d):
        for i in range(n): a = a0 + i * TAU / n; t = np.linspace(0, 1, 12); q = R * t; e = R * .30 * np.sin(np.pi * t ** .8); u, v = np.cos(a), np.sin(a); C.poly(o, np.vstack([np.column_stack([x + u * q - v * e, y + v * q + u * e]), np.column_stack([x + u * q + v * e, y + v * q - u * e])[::-1]]), c); C.line(o, [(x + u * R * .25, y + v * R * .25), (x + u * R * .80, y + v * R * .80)], d, .6)
        C.poly(o, polar(x, y, R * .20, np.linspace(0, TAU, 12)), hx('#e8cf9a'))
    def bud(o, x, y, R): flower(o, x, y, R, 5, r.uniform(0, 6), coral if r.random() < .6 else blush, dark)
    def curl(o, x, y, a, R, s): t = np.linspace(0, 1, 22); C.line(o, polar(x + np.cos(a) * R, y + np.sin(a) * R, R * (1 - .78 * t), a + np.pi + s * t * 5.4), cream, .95)
    def medal(x, row, back, R):
        o = C.spot(x, row, back); t = np.linspace(0, TAU, 145); C.poly(o, polar(0, 0, R * (1.0 + .04 * np.abs(np.sin(t * 6))), t), cream); C.poly(o, polar(0, 0, R * (.93 + .035 * np.abs(np.sin(t * 6))), t), teal); C.poly(o, polar(0, 0, R * (.82 + .035 * np.abs(np.sin(t * 6))), t), cream); C.poly(o, polar(0, 0, R * (.765 + .03 * np.abs(np.sin(t * 6))), t), dark)
        for i in range(8): a = i * TAU / 8 + .39; leaf(C, o, *polar(0, 0, R * .34, a)[0], a, R * .40, R * .085, teal, cream); bud(o, *polar(0, 0, R * .62, a + .39)[0], R * .10)
        flower(o, 0, 0, R * .50, 8, .2, blush, coral); flower(o, 0, 0, R * .30, 8, .59, coral, dark)
        for i in range(18): a = i * TAU / 18; curl(o, *polar(0, 0, R * 1.05, a)[0], a, R * .085, (-1) ** i)
    def vines(P, back=0, n=26, wd=.009):
        """沿一条线密密地绣卷草"""
        P = np.array(P, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0) * [1000, 1], axis=1))]
        for t in np.linspace(0, d[-1], n):
            x, row = np.interp(t, d, P[:, 0]) + r.normal(0, wd * .55), np.interp(t, d, P[:, 1]) + r.normal(0, wd * 550); o = C.spot(x, row, back); a = r.uniform(0, TAU); curl(o, 0, 0, a, r.uniform(.0030, .0050), r.choice([-1, 1])); curl(o, 0, 0, a + 2.2, r.uniform(.0026, .0042), r.choice([-1, 1])); k = r.random()
            if k < .34: bud(o, *polar(0, 0, .0045, a + 1)[0], r.uniform(.0040, .0058))
            elif k < .66: leaf(C, o, 0, 0, a + 1.4, .0095, .0024, teal, cream)
    for s in (-1, 1):
        vines([(s * .030, 330), (s * .052, 324), (s * .072, 328)], n=22, wd=.010); vines([(s * .078, 336), (s * .084, 356), (s * .082, 384)], n=16, wd=.006); vines([(s * .019, 344), (s * .018, 380), (s * .018, 418), (s * .017, 436)], n=22, wd=.0045); vines([(s * .070, 398), (s * .046, 402), (s * .026, 404)], n=14, wd=.006)
        vines([(s * .016, 500), (s * .040, 494), (s * .058, 498), (s * .100, 500), (s * .112, 497)], n=32, wd=.009); vines([(s * .017, 446), (s * .018, 470), (s * .020, 490)], n=9, wd=.004); medal(s * .053, 363, 0, .0310); medal(s * .078, 468, 0, .0310)
        for x, a, b in ((.0125, 340, 440), (.0125, 484, 505)): C.line(C.spot(s * x, a), [(0, 0), (0, -(b - a) / 1000)], cream, .9)
        vines([(s * .030, 500), (s * .062, 497), (s * .100, 499), (s * .112, 498)], 1, 30, .008); vines([(s * .086, 486), (s * .090, 466), (s * .092, 452)], 1, 8, .003)
    q = h * 3; C.d.rectangle([0, 0, w * 3 * .24, q * .62], fill=hx('#1b1a1e')); C.d.rectangle([w * 3 * .76, 0, w * 3, q * .62], fill=hx('#1b1a1e')); medal(0, 472, 1, .0300); return C.done(86)


# —— 敏敏：抽褶的上衣 ——
def smock(w=1024, h=384, seed=2):
    """上身细褶、腰上一圈松紧、下摆越往下褶子越宽。返回 (颜色, 法线)，和 Canvas 一样铺在身上"""
    r = np.random.default_rng(seed); u = np.arange(w)[None] / w; row = 290 + (np.arange(h)[:, None] + .5) / h * 220; def_ = lambda n, k, p: np.sin(np.pi * (n * u + k * np.sin(TAU * (u * r.integers(2, 6) + r.random())) + p)); step = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((row - a) / (b - a), 0, 1))
    fine = np.abs(def_(76, .8, .0)) ** .7 * (.55 + .45 * np.abs(def_(31, 1.2, .2))); tight = np.abs(def_(88, .5, .3)) ** .6; wide = (.5 + .5 * def_(44, .7, .1)) * .6 + (.5 + .5 * def_(26, .9, .5)) * .4; band = np.sqrt(np.clip(1 - ((row - 432.5) / 7.5) ** 2, 0, 1)); z = fine * (1 - step(424, 427)) * (.42 + .30 * np.exp(-((row - 424) / 14) ** 2) + .30 * np.exp(-((row - 386) / 10) ** 2)); z = z + (band * (.75 + .55 * tight) + .1) * step(424, 426) * (1 - step(439, 441)); z = z + step(439, 441) * (wide * (.85 - .25 * step(446, 500)) + np.abs(def_(76, .8, .4)) * .45 * (1 - step(441, 466)))
    z = np.asarray(Image.fromarray((z / 1.6 * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0)), float) / 255 * 1.6; c = 1 - (1 - np.array([.76, .62, .70])) * np.clip(1 - z / .75, 0, 1)[..., None] ** 1.3; return webp(Image.fromarray((c * 255).clip(0, 255).round().astype(np.uint8)), 80), bumps(z, 1.9, 80)


# —— 霞女：拉链 ——
def zipper(w=16, h=32):
    """一格是一颗齿：左半边是一条连着的金属边，右半边一颗齿、一道缝。顺着拉链平铺"""
    k = 8; c = np.full((h * k, w * k, 3), [.86, .82, .77]); y, x = np.mgrid[:h * k, :w * k]; c[(x > .40 * w * k) & (np.abs(y - .5 * h * k) > .29 * h * k)] = [.17, .16, .19]; return webp(Image.fromarray((c * 255).round().astype(np.uint8)).filter(ImageFilter.GaussianBlur(k * .8)).resize((w, h), Image.LANCZOS), 90)


# —— 志叔：斜纹领带、格子呢帽 ——
def tie(w=144, h=512):
    """志叔：藏青底，两道米白斜纹，中间一排小红点。一格宽 48、长 170（设计稿像素）"""
    k = 3; y, x = np.mgrid[0:h * k, 0:w * k] / (w * k / 48); f = (y + x * .80) % 27; g = (x * .625 - y * .78) % 9.5; band = lambda a, b: np.clip((np.minimum(f - a, b - f)) * 2.2 + .5, 0, 1); c = blend(np.full((h * k, w * k, 3), hx('#2a2f4c'), float), hx('#ece1cb'), np.maximum(band(0.4, 4.4), band(6.4, 8.4))); c = blend(c, hx('#c65a5c'), np.clip((1.5 - np.hypot(f - 17.6, g - 4.7)) * 2.0 + .5, 0, 1)); c *= (.95 + .05 * np.sin(x * 9))[..., None]; return webp(tone(Image.fromarray(c.clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS)), 86)


def plaid(n=256):
    """志叔的帽子：深灰呢，两道一组的浅灰细格线，掺一点紫红。四边能接上"""
    y, x = np.mgrid[0:n, 0:n] / n; g = cloud(n, n, (64, 128), 5); c = np.full((n, n, 3), hx('#4b484d'), float) * (.78 + .44 * g)[..., None]; rough = .50 + 1.0 * (cloud(n, n, (40, 90), 9) - .25)
    for v, col, wd, a in ((.10, '#b9b1b5', .0100, .78), (.215, '#a0959a', .0075, .60), (.60, '#97808a', .0075, .56), (.665, '#8b8389', .0060, .40)): c = blend(c, hx(col), np.maximum(np.exp(-((x - v) / wd) ** 2), np.exp(-((y - v) / wd) ** 2)) * a * rough)
    return webp(tone(Image.fromarray(c.clip(0, 255).astype(np.uint8))), 84)


def bumps(z, s, q=88):
    """高度图 → 法线图"""
    dx, dy = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) * s, (np.roll(z, -1, 0) - np.roll(z, 1, 0)) * s; n = np.dstack([-dx, dy, np.ones_like(z)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return webp(Image.fromarray(((n * .5 + .5) * 255).round().astype(np.uint8)), q)


def knit(w=360, h=176):
    """珍珍：麻花毛衣的一格（宽 104、高 50，设计稿像素）。正中一条宽辫子，旁边两条窄的，都是一瓣压一瓣的人字，中间隔着平平的宽罗纹；沟细、面平，像捏出来的。返回 (颜色, 法线)"""
    y, x = np.mgrid[0:h, 0:w]; x = x / w * 104; y = y / h * 50; dome = lambda t, k: np.clip(1 - np.abs(t) ** k, 0, 1)
    def plait(cx, wide, step, slant, at=0.):
        u = (x - cx + 52) % 104 - 52; a = np.abs(u) / wide; v = (y + at + np.abs(u) * slant - 5 * a * a) % step / step; return np.where(a < 1, dome(2 * v - 1, 4) ** .55 * dome(2 * a - 1, 5) ** .5, 0)
    def rib(cx, wide): u = (x - cx + 52) % 104 - 52; return np.where(np.abs(u) < wide, dome(u / wide, 4) ** .6 * .80, 0)
    z = np.maximum.reduce([plait(0, 14.5, 25, 1.50), plait(37.5, 9.8, 25, 1.75, 9), plait(66.5, 9.8, 25, 1.75, 9), rib(18.6, 3.6), rib(25.2, 2.4), rib(52, 4.2), rib(78.8, 2.4), rib(85.4, 3.6)]); f = Image.fromarray((z * 255).astype(np.uint8)); f = np.asarray(Image.fromarray(np.tile(np.asarray(f), (3, 3))).filter(ImageFilter.GaussianBlur(1.5)), float)[h:2 * h, w:2 * w] / 255
    c = 1 - (1 - np.array([.79, .62, .61])) * np.clip(1 - f / .66, 0, 1)[..., None] ** 1.2; return webp(Image.fromarray((c * 255).clip(0, 255).round().astype(np.uint8)), 80), bumps(f, 5.0, 82)


def rib(w=32, h=8):
    """罗纹收口：一格两道，道子宽而平，沟细。返回 (颜色, 法线)"""
    x = np.arange(w)[None] / w; z = np.repeat(np.abs(np.sin(x * TAU)) ** .45, h, 0); c = 1 - (1 - np.array([.84, .70, .69])) * np.clip(1 - z / .62, 0, 1)[..., None]; return webp(Image.fromarray((c * 255).round().astype(np.uint8)), 90), bumps(z, 1.3, 90)


def floral(n=512, base='#cf3f3c', seed=2):
    """彩姐：红底小白花"""
    k = 3; N = n * k; im = Image.new('RGB', (N, N), hx(base)); d = ImageDraw.Draw(im); r = np.random.default_rng(seed); pts = [(.18, .20, 1.0), (.68, .12, .8), (.44, .46, .72), (.86, .44, 1.0), (.14, .68, .82), (.60, .78, 1.0), (.92, .84, .7), (.34, .94, .6)]
    for x, y, s in pts:
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                X, Y, R = (x + ox) * N, (y + oy) * N, .078 * s * N; a0 = x * 9
                for i in range(2): u, v = polar(X, Y, R * 1.25, a0 + 1.0 + i * 2.6)[0]; e = R * .42; d.ellipse([u - e, v - e * .7, u + e, v + e * .7], fill=hx('#7fae86'))
                for i in range(5): u, v = polar(X, Y, R * .56, a0 + i * TAU / 5)[0]; e = R * .50; d.ellipse([u - e, v - e, u + e, v + e], fill=hx('#fbeee6'))
                d.ellipse([X - R * .26, Y - R * .26, X + R * .26, Y + R * .26], fill=hx('#f2b33d'))
    return webp(im.resize((n, n), Image.LANCZOS), 84)


def strands(w=256, h=512, seed=5):
    """发丝：顺着发束的细纹，左右上下都能接上。返回 (颜色, 法线)"""
    r = np.random.default_rng(seed); x = np.arange(w) / w; y = np.arange(h)[:, None] / h; bend = .012 * np.sin(y * TAU + 1) + .006 * np.sin(2 * y * TAU + 2.2); u = x[None] + bend; z = np.zeros((h, w))
    for k in range(2, 40): z += np.cos(TAU * (k * u + r.random())) * (1 + .7 * np.sin(TAU * (y * r.integers(1, 4) + r.random()))) * r.uniform(.4, 1.6) / k ** .60
    z = (z - z.mean()) / z.std(); z = np.clip(.5 + .19 * z, 0, 1); return webp(Image.fromarray(np.repeat(((.80 + .20 * z) * 255).round().astype(np.uint8)[..., None], 3, 2)), 80), bumps(z, .62, 84)


def streaks(w=256, h=512, seed=8, dark=.44):
    """和 strands 一样的发丝，另外隔一段就有一两根浅棕色的细丝，用在一层层羽毛一样的深色短发上。底色压得暗（dark 是底色相当于浅丝的几成），顶点色给的是浅丝的颜色。返回 (颜色, 法线)"""
    col, nrm = strands(w, h, seed); g = np.asarray(Image.open(io.BytesIO(col)).convert('L')).astype(float) / 255; r = np.random.default_rng(seed); x = np.arange(w) / w; y = np.arange(h)[:, None] / h; f = np.zeros((h, w))
    for i in range(11): c = (i + r.uniform(.15, .85)) / 11 + .012 * np.sin(y * TAU + 1) + .006 * np.sin(2 * y * TAU + 2.2) + .004 * np.sin(TAU * (y + r.random())); d = np.abs((x[None] - c + .5) % 1 - .5); f = np.maximum(f, np.exp(-(d / r.uniform(.0035, .0075)) ** 2) * r.uniform(.45, 1) * np.clip(.60 + .75 * np.sin(TAU * (y * r.integers(1, 3) + r.random())), 0, 1))
    k = (dark + .55 * (g - .9)[..., None]) * np.array([.985, .99, 1.03]); k = k + (np.array([1., .965, .92]) - k) * f[..., None]; return webp(Image.fromarray((np.clip(k, 0, 1) * 255).round().astype(np.uint8)), 82), nrm


def threads():
    """棕色长发：发丝一缕缕的，底色和浅丝差得小一些"""
    return streaks(seed=9, dark=.80)


def strokes(w=192, h=384, seed=4, dark=.62, tint=(1., .925, .87), n=3):
    """画出来的头发：宽而柔的明暗，每束上有两三道浅棕色的亮线，用在一片片叶子一样的厚发束上。dark 是底色相当于亮线的几成，tint 是亮线偏什么颜色，n 是一格里几道亮线。返回 (颜色, 法线)"""
    r = np.random.default_rng(seed); x = np.arange(w)[None] / w; y = np.arange(h)[:, None] / h; u = x + .010 * np.sin(y * TAU + 1); z = np.zeros((h, w)); f = np.zeros((h, w)); near = lambda c, s: np.exp(-(((u - c + .5) % 1 - .5) / s) ** 2)
    for k in range(2, 11): z += np.cos(TAU * (k * u + r.random())) * (1 + .6 * np.sin(TAU * (y * r.integers(1, 3) + r.random()))) * r.uniform(.6, 1.4) / k ** .35
    z = np.clip(.5 + .22 * (z - z.mean()) / z.std(), 0, 1)
    for i in range(n):
        c = (i + r.uniform(.25, .75)) / n; a = .88 * np.clip(.35 + .85 * np.sin(TAU * (y + r.random())), 0, 1)
        for o, s, k in ((0, .024, 1), (r.uniform(.045, .065) * r.choice((-1, 1)), .013, .75)): f = np.maximum(f, near(c + o + .008 * np.sin(TAU * (y * 2 + r.random())), s) * a * k * r.uniform(.75, 1))
    f = f * (1 - np.exp(-((x - .27) / .05) ** 2 - ((y - .85) / .05) ** 2)); k = (dark + .15 * (z - .5) * (1 - f))[..., None] * np.array([.985, .99, 1.02]); k = k + (np.array(tint) - k) * f[..., None]; return webp(Image.fromarray((np.clip(k, 0, 1) * 255).round().astype(np.uint8)), 84), bumps(z * .8 + f * .5, .9, 84)


def swirls():
    """蓬松卷发：笔触和 strokes 一样，亮线淡得多"""
    return strokes(seed=6, dark=.74, tint=(1., .955, .93), n=4)


def carve(w=128, h=256, seed=3):
    """雕出来的头发上那几道柔和的沟：比发丝宽、比发丝软，用在白发上。返回 (颜色, 法线)"""
    r = np.random.default_rng(seed); x = np.arange(w)[None] / w; y = np.arange(h)[:, None] / h; E = [0, .30, .56, .80]; e = [c + .030 * np.sin(TAU * (y * (1 + i % 2) + r.random())) for i, c in enumerate(E)]; e.append(e[0] + 1); z = np.zeros((h, w)); u = (x - e[0]) % 1.0 + e[0]
    for i in range(4): a, b = e[i], e[i + 1]; t = (u - a) / (b - a); z = np.where((t >= 0) & (t < 1), np.sin(np.pi * np.clip(t, 0, 1)) ** .62 * (.72 + .28 * np.sin(TAU * (y + i * .3))), z)
    return webp(Image.fromarray(np.repeat(((.960 + .040 * z) * 255).round().astype(np.uint8)[..., None], 3, 2)), 80), bumps(z, .24, 84)


def comb(w=96, h=256, seed=6):
    """一格正好是一股头发：两边是股与股之间的沟，中间还有两道更浅的细丝，左右接得上。返回 (颜色, 法线)"""
    r = np.random.default_rng(seed); x = np.arange(w)[None] / w; y = np.arange(h)[:, None] / h; z = np.ones((h, w)); near = lambda c, s: np.exp(-(((x - c + .5) % 1 - .5) / s) ** 2)
    for c, s, a in ((0, .150, .50), (.335, .070, .15), (.655, .075, .12)): z -= near(c + .018 * np.sin(TAU * (y * (1 + (c > 0)) + r.random())) * (c > 0), s) * a * (1 - .45 * (c > 0) * (1 + np.sin(TAU * (y * 2 + r.random()))))
    c = np.clip(.88 + .12 * z, 0, 1)[..., None] ** np.array([1., 1.08, 1.12]); return webp(Image.fromarray((c * 255).round().astype(np.uint8)), 82), bumps(z, .55, 84)


if __name__ == '__main__':
    import sys
    for f in (tie, plaid, floral): open(f'{sys.argv[1]}/{f.__name__}.webp', 'wb').write(f())
    a, b = knit(); open(f'{sys.argv[1]}/knit.webp', 'wb').write(a); open(f'{sys.argv[1]}/knit_n.webp', 'wb').write(b)
