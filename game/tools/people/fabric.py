"""布料花纹，全部用代码画出来（没有用任何照片或现成图案）。返回 webp 字节。"""
import io
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

hx = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)); TAU = 2 * np.pi


def webp(im, q=82): b = io.BytesIO(); im.convert('RGB').save(b, 'WEBP', quality=q, method=6); return b.getvalue()


def cloud(w, h, cells, seed, wrap=True):
    """柔和的噪声，0..1，左右上下可以无缝衔接"""
    r = np.random.default_rng(seed); o = np.zeros((h, w)); a = 1; s = 0
    for c in cells:
        g = r.random((max(1, round(c * h / w)), c)); g = np.pad(g, ((0, 1), (0, 1)), mode='wrap'); y, x = np.linspace(0, g.shape[0] - 1, h, endpoint=False), np.linspace(0, g.shape[1] - 1, w, endpoint=False); i, j = y.astype(int), x.astype(int); u, v = (y - i)[:, None], (x - j)[None]; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        o += a * ((g[i][:, j] * (1 - v) + g[i][:, j + 1] * v) * (1 - u) + (g[i + 1][:, j] * (1 - v) + g[i + 1][:, j + 1] * v) * u); s += a; a *= 0.55
    return o / s


def blend(a, b, t): t = np.clip(t, 0, 1)[..., None]; return a * (1 - t) + np.asarray(b, float) * t
def ink(im, px, fill, w): ImageDraw.Draw(im).line([tuple(p) for p in px], fill=fill, width=int(w), joint='curve')
def polar(cx, cy, r, a): return np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)])


# —— 彩姨：蓝底大花绸 ——
def batik(w=1024, h=640, seed=4):
    k = 2; W, H = w * k, h * k; r = np.random.default_rng(seed); n = cloud(W, H, (5, 11, 27), 1); base = blend(blend(np.full((H, W, 3), hx('#2a4166'), float), hx('#16243f'), (n - .42) * 3.2), hx('#4a6c99'), (cloud(W, H, (7, 19, 60), 2) - .52) * 2.6); im = Image.fromarray(base.astype(np.uint8)); d = ImageDraw.Draw(im); pale, mid, deep = hx('#b9c4cc'), hx('#7f98b3'), hx('#22365a')
    def leaf(x, y, a, L, wd, c, curl):
        t = np.linspace(0, 1, 26); b = a + curl * t; px = x + np.cumsum(np.cos(b)) * L / 26; py = y + np.cumsum(np.sin(b)) * L / 26; s = wd * np.sin(np.pi * t ** .8) * (1 + .20 * np.sin(t * 30)); nx, ny = -np.sin(b), np.cos(b); d.polygon([tuple(p) for p in np.vstack([np.column_stack([px + nx * s, py + ny * s]), np.column_stack([px - nx * s, py - ny * s])[::-1]])], fill=c); ink(im, np.column_stack([px, py])[2:-2], deep, 3 * k)
        for i in range(5, 22, 4): ink(im, [(px[i], py[i]), (px[i] + (nx[i] * .7 + np.cos(b[i]) * .5) * s[i], py[i] + (ny[i] * .7 + np.sin(b[i]) * .5) * s[i])], deep, 1.6 * k); ink(im, [(px[i], py[i]), (px[i] - (nx[i] * .7 - np.cos(b[i]) * .5) * s[i], py[i] - (ny[i] * .7 - np.sin(b[i]) * .5) * s[i])], deep, 1.6 * k)
    def bloom(x, y, R, m, ph):
        for q, (f, c) in enumerate(((1, pale), (.74, mid), (.50, pale), (.27, mid))):
            a = np.linspace(0, TAU, 200); e = R * f * (.80 + .20 * np.abs(np.cos(m * (a + ph + q * .3) / 2)) ** .6); p = polar(x, y, e, a); d.polygon([tuple(v) for v in p], fill=c); ink(im, p, deep, 2.6 * k)
            for i in range(m * 2): b = ph + q * .3 + i * np.pi / m; ink(im, [tuple(polar(x, y, R * f * .62, b)[0]), tuple(polar(x, y, R * f * .90, b)[0])], deep, 1.6 * k)
        d.ellipse([x - R * .10, y - R * .10, x + R * .10, y + R * .10], fill=pale)
    spots = [(.40, .22, 74), (.62, .30, 60), (.46, .62, 82), (.585, .74, 70), (.34, .84, 56), (.68, .56, 58), (.12, .30, 78), (.88, .34, 74), (.18, .72, 74), (.82, .78, 78), (.0, .52, 70), (1.0, .52, 70), (.255, .50, 50), (.76, .12, 46), (.53, .06, 44), (.27, .08, 46)]
    for x, y, R in spots:
        for i in range(4): a = r.uniform(0, TAU); leaf(x * W + np.cos(a) * R * k * .7, y * H + np.sin(a) * R * k * .7, a + r.normal(0, .4), R * k * r.uniform(1.3, 1.9), R * k * r.uniform(.22, .32), (pale, mid, mid)[i % 3], r.choice([-1, 1]) * r.uniform(1.2, 2.6))
    for x, y, R in spots: bloom(x * W, y * H, R * k * .82, int(r.integers(6, 9)), r.uniform(0, 1))
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(k * .8)), float); a = blend(a, hx('#1d3054'), (cloud(W, H, (9, 31, 90), 7) - .50) * 1.7); return webp(Image.fromarray(a.clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), 78)


# —— 琼琼：黑底团花刺绣 ——
def brocade(w=1024, h=640):
    k = 3; W, H = w * k, h * k; im = Image.new('RGB', (W, H), hx('#17161a')); d = ImageDraw.Draw(im); white, blue, pink, peach, gold, red, green = map(hx, ('#e6e1d6', '#86a9d6', '#d98fb0', '#dd9468', '#d8b25e', '#a83a3c', '#7da58c')); m = lambda x, y: ((x / .92 + .5) * W, (1 - (y - .45) / .56) * H); px = W / .92                                    # 1 米多少像素
    def floret(x, y, R, c, n=8):
        for i in range(n): a = i * TAU / n; u, v = polar(x, y, R * .60, a)[0]; e = R * .30; d.ellipse([u - e, v - e, u + e, v + e], fill=c)
        d.ellipse([x - R * .24, y - R * .24, x + R * .24, y + R * .24], fill=gold)
    def curl(x, y, a, R, c, s=1): t = np.linspace(0, 1, 26); ink(im, polar(x + np.cos(a) * R, y + np.sin(a) * R, R * (1 - .75 * t), a + np.pi + s * t * 5.2), c, 1.5 * k)
    def disc(x, y, R, a, b, c):
        d.ellipse([x - R, y - R, x + R, y + R], fill=hx('#211c22')); t = np.linspace(0, TAU, 260)
        ink(im, polar(x, y, R * (.97 + .035 * np.cos(16 * t)), t), white, 2.0 * k); ink(im, polar(x, y, R * (.84 + .05 * np.abs(np.cos(8 * t))), t), a, 2.4 * k); ink(im, polar(x, y, R * .74, t), blue, 1.4 * k)
        for i in range(12): e = i * TAU / 12; u, v = polar(x, y, R * .64, e)[0]; q = R * .085; d.ellipse([u - q, v - q, u + q, v + q], outline=c, width=int(1.6 * k))
        for i in range(8): e = i * TAU / 8 + .2; p = np.vstack([polar(x, y, R * .14, e), polar(x, y, R * .36, e - .30), polar(x, y, R * .53, e), polar(x, y, R * .36, e + .30)]); d.polygon([tuple(v) for v in p], fill=(b, a)[i % 2]); ink(im, np.vstack([p, p[:1]]), white, 1.0 * k)
        floret(x, y, R * .20, c, 6)
    # 门襟在 x=0。人的左襟（画面右边）斜着一大片，右襟在下面一片，两边都留出黑底
    discs = [(.078, .925, .036, peach, red, gold), (-.090, .905, .034, gold, peach, blue), (.034, .872, .031, gold, peach, green), (.072, .812, .046, white, peach, blue), (.140, .850, .036, blue, red, pink), (-.070, .735, .042, peach, red, white), (-.140, .690, .036, blue, peach, gold), (-.062, .645, .038, blue, red, pink), (.128, .648, .040, blue, white, pink), (.215, .72, .036, peach, gold, white), (-.215, .80, .038, gold, red, blue), (.30, .83, .042, peach, red, blue), (.40, .74, .044, blue, peach, pink), (-.31, .70, .040, peach, gold, white), (-.40, .84, .044, white, peach, blue), (.33, .60, .038, gold, red, green), (-.36, .58, .036, blue, red, gold)]
    P = [m(x, y) for x, y, *_ in discs]
    for i, a in enumerate(discs):
        for j in range(i):
            b = discs[j]; g = np.hypot(a[0] - b[0], a[1] - b[1])
            if g < .105:
                n = np.array([-(P[j][1] - P[i][1]), P[j][0] - P[i][0]]); n = n / np.linalg.norm(n)
                for o, c in ((-7, white), (-2.5, pink), (2.5, blue), (7, white)): ink(im, [tuple(np.array(P[i]) + n * o * k), tuple(np.array(P[j]) + n * o * k)], c, 1.4 * k)
    r = np.random.default_rng(3)
    for (x, y), (_, _, R, a, b, c) in zip(P, discs):
        R = R * px; t = np.arange(9) * TAU / 8 + TAU / 16; o = polar(x, y, R * 1.30, t); ink(im, o, white, 1.8 * k); ink(im, polar(x, y, R * 1.22, t), a, 1.2 * k)
        for i in range(8): u, v = o[i]; floret(u, v, R * .19, (white, pink, peach, blue)[i % 4]); e = i * TAU / 8; curl(*polar(x, y, R * 1.34, e)[0], e, R * .11, (pink, gold, green)[i % 3], 1); curl(*polar(x, y, R * 1.34, e)[0], e, R * .11, (blue, white, peach)[i % 3], -1)
    for (x, y), (_, _, R, a, b, c) in zip(P, discs): disc(x, y, R * px, a, b, c)
    a = np.asarray(im, float) * (.86 + .28 * r.random((H, W, 1))); return webp(Image.fromarray(a.clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), 84)


# —— 志叔：斜纹领带、格子呢帽 ——
def tie(w=128, h=512):
    k = 4; y, x = np.mgrid[0:h * k, 0:w * k] / (w * k); s = (y + x * .86) * 1.28; f = s % 1.0; a = np.full((h * k, w * k, 3), hx('#232a55'), float); e = .012
    for c, lo, hi in (('#e9dfcf', .06, .105), ('#8f2f38', .125, .165), ('#e9dfcf', .185, .23)): a = blend(a, hx(c), np.minimum(f - lo, hi - f) / e)
    for q, c in ((.42, '#d9d3cf'), (.60, '#b24a50'), (.78, '#d9d3cf')): u = ((y - x * .86) * 1.28 * 5.2 + q * 4) % 1.0 - .5; a = blend(a, hx(c), (.036 - np.hypot(u / 5.2, f - q)) / .010)
    return webp(Image.fromarray(a.clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), 86)


def tweed(n=256):
    y, x = np.mgrid[0:n, 0:n]; r = np.random.default_rng(2); a = np.full((n, n, 3), hx('#56555c'), float); tw = ((x + y) // 3 % 2) * .10 + r.random((n, n)) * .16; a = a * (.86 + tw[..., None])
    for p, wd, c, t in ((0, 26, '#3a3a42', .55), (64, 5, '#8d7f78', .5), (128, 26, '#3a3a42', .55), (192, 5, '#7f6a6e', .5)):
        for ax in (x, y): u = np.abs((ax - p + n // 2) % n - n // 2); a = blend(a, hx(c), t * (u < wd / 2) * (.55 + .45 * ((x + y) // 3 % 2)))
    return webp(Image.fromarray(a.clip(0, 255).astype(np.uint8)), 84)


def bumps(z, s, q=88):
    """高度图 → 法线图"""
    dx, dy = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) * s, (np.roll(z, -1, 0) - np.roll(z, 1, 0)) * s; n = np.dstack([-dx, dy, np.ones_like(z)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return webp(Image.fromarray(((n * .5 + .5) * 255).round().astype(np.uint8)), q)


def cable(n=256):
    """珍珍：麻花针织。横着两股拧在一起，两边是细罗纹"""
    y, x = np.mgrid[0:n, 0:n] / n; z = np.zeros((n, n)); c = .32 + .0 * y; ph = y * TAU
    for s in (0, np.pi): u = x - c - .085 * np.sin(ph + s); up = .5 + .5 * np.cos(ph + s); z = np.maximum(z, np.sqrt(np.clip(1 - (u / .105) ** 2, 0, 1)) * (.62 + .38 * up))
    rib = np.where(np.abs(x - .32) > .20, .42 * np.abs(np.sin((x - .32) * TAU * 3.6)) ** .7, 0); z = np.maximum(z, rib); st = np.sin(y * TAU * 16 + np.where(z > .45, np.sin(ph) * 2.0, 0) + np.abs(np.sin(x * TAU * 7)) * 2.2); z = z + .045 * st; return bumps(z, 9.0), webp(Image.fromarray(np.repeat(((.66 + .34 * np.clip(z, 0, 1) ** .6) * 255).round().astype(np.uint8)[..., None], 3, 2)), 80)


def pleats(w=512, h=512):
    """红红：前襟一道道竖褶"""
    x = np.linspace(-.46, .46, w * 2)[None].repeat(h * 2, 0); y = np.linspace(1.01, .45, h * 2)[:, None].repeat(w * 2, 1); a = np.abs(x); f = np.clip((a - .010) / .038, 0, 1) * 5; on = ((a > .010) & (a < .048)); g = np.where(on, f % 1.0, 0); s = 1 - np.where(on, .20 * np.exp(-((g - .0) / .16) ** 2) + .08 * np.exp(-((g - 1) / .2) ** 2) - .05 * np.exp(-((g - .3) / .2) ** 2), 0); seam = .12 * np.exp(-((y - .735) / .0022) ** 2); s = s - seam * (a < .16); c = np.array(hx('#e08d7e'), float); n = cloud(w * 2, h * 2, (9, 40), 3)
    return webp(Image.fromarray((c * (s * (.96 + .08 * n))[..., None]).clip(0, 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), 82)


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


if __name__ == '__main__':
    import sys
    for f in (batik, brocade, tie, tweed, pleats, floral): open(f'{sys.argv[1]}/{f.__name__}.webp', 'wb').write(f())
    a, b = cable(); open(f'{sys.argv[1]}/cable_n.webp', 'wb').write(a); open(f'{sys.argv[1]}/cable.webp', 'wb').write(b)
