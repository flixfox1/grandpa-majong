"""牌桌上的每一个人：脸型、发型、眼镜、衣服。改这里的数字，再跑 build.py 就会换样子。
前七位是后来加入的牌友，后三位是游戏原来就有的虚构牌友。"""
import numpy as np
import fabric
from build import Piece
from cloth import *
from figure import HC, K, Figure, mir, rel
from hair import *
from sdf import *

BODY = ((-0.46, 0.0, -0.30), (0.46, 1.10, 0.46)); TOP = ((-0.46, 0.42, -0.30), (0.46, 1.10, 0.46)); LOW = ((-0.30, 0.0, -0.30), (0.30, 0.72, 0.46)); HEAD = ((-0.19, 0.93, -0.17), (0.19, 1.36, 0.20)); HAIR = ((-0.27, 0.82, -0.28), (0.27, 1.45, 0.25)); LONG = ((-0.27, 0.74, -0.28), (0.27, 1.45, 0.25)); HAND = ((-0.06, -0.045, -0.03), (0.07, 0.03, 0.135)); FACE = ((-0.20, 0.96, -0.07), (0.20, 1.30, 0.20)); BUST = ((-0.20, 0.45, -0.20), (0.20, 1.06, 0.26))
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; flat = lambda h: (lambda p, n: np.tile(hexc(h), (len(p), 1)))
MATS = {'face': dict(rough=.58, tex='face'), 'eye': dict(rough=.20, tex='iris'), 'lash': dict(rough=.9, blend=True), 'skin': dict(rough=.58), 'cloth': dict(rough=.88), 'satin': dict(rough=.42), 'hair': dict(rough=.46), 'gloss': dict(rough=.22), 'gold': dict(rough=.28, metal=1.0), 'pearl': dict(rough=.18)}


def tint(L, base, tip=None, seed=1, var=0.10):
    """头发颜色：每束深浅略有不同，梢部可以换一个颜色"""
    r = np.random.default_rng(seed); k = 1 + r.normal(0, var, L.S.max() + 1); base = hexc(base); tip = base if tip is None else hexc(tip); end = np.array([L.T[L.S == s].max() for s in range(L.S.max() + 1)])
    def f(p, n): _, i = L.query(p); _, v = L.coord(p, i); t = np.clip(v / end[L.S[i]], 0, 1)[:, None]; return np.clip((base * (1 - t * t) + tip * t * t) * k[L.S[i]][:, None], 0, 1)
    return f


def look(eye=(.047, -.002, .0240, .0105, .0060, .0015, .0120), brow=(.020, .0265, .072, .0265, .0065, .0034, .85), mouth=(-.080, .032, .010, .0046, .0074, .8), lines=(.4, .25, 0, 0, 0), misc=(.9, .55, .55), iris='#4a2c1c', browColor='#241a18', lip='#bb5f55', blush='#ffb3a0', lash='#17110f', long=1.0):
    return dict(eye=[*eye], brow=[*brow], mouth=[mouth[0] * long, *mouth[1:]], lines=[*lines], misc=[*misc, long], iris=iris, browColor=browColor, lip=lip, blush=blush, lash=lash)


def person(F, tone, face, wear, hair=None, legs='#26282e', skirt=None, shoes='#2c2c30', mats={}, tex={}, long_hair=False, sway=()):
    """拼成一个人。wear 是衣服和配饰的 Piece 列表；hair 是 ((距离场, 发束), 根色, 梢色)；sway 是 (会飘的骨头, 作用在哪些块上)"""
    skin = flat(tone); P = [Piece('head', F.head, HEAD, .0034, 6000, 'skin', skin, bone='head'), Piece('ears', F.head, HEAD, .0026, 5200, 'skin', skin, bone='head', hide=False), Piece('skin', lambda p: add(add(F.neckline(p), both(F.torso(p), .80 - p[:, 1], .01), .03), F.arm(p, end=2), .03), TOP, .0050, 4400, 'skin', skin), *wear]
    if hair: (fn, L), a, b = hair; P.append(Piece('hair', fn, LONG if long_hair else HAIR, .0030, 10500 if long_hair else 9500, 'hair', tint(L, a, b), bone='head'))
    P += [Piece('legs', (lambda p: F.skirt(p, .004)) if skirt else (lambda p: F.legs(p, .006)), LOW, .006, 1500, 'cloth', flat(skirt or legs), bone='root'), Piece('shoes', F.shoes, LOW, .0055, 600, 'cloth', flat(shoes), bone='root'), Piece('hand_rest', lambda p: F.hand(p), HAND, .0022, 900, 'skin', skin, bone='handR', twin='handL'), Piece('hand_v', lambda p: F.hand(p, True), HAND, .0022, 900, 'skin', skin, bone='handR', twin='handL')]
    if skirt: P.append(Piece('shins', lambda p: both(F.legs(p, -.004), p[:, 1] - .24, .01), LOW, .006, 700, 'skin', skin, bone='root', hide=False))
    for w, on in sway: w.on = on
    r = .118 * K; balls = [['head', *map(float, HC + V3(0, .010, -.012)), r], ['head', *map(float, HC + V3(0, -.050, .012)), r * .86], ['chest', 0., .830, -.045, .118 * F.girth], ['chest', -.085, .905, -.048, .066], ['chest', .085, .905, -.048, .066]]
    return dict(fig=F, pieces=P, mats={**MATS, **mats}, tex=tex, tone=hexc(tone), look=face, sway=[w for w, _ in sway], extras=dict(balls=balls))


def specs(color, side=None, **k):
    frame, lens = glasses(**k); c = flat(color) if side is None else lambda p, n: np.where((np.abs(rel(p)[:, 0]) > k['eye'] + k['w'] * 1.08)[:, None], hexc(side), hexc(color)); return Piece('frame', frame, FACE, .0019, 1800, 'gloss', c, bone='head', hide=False), Piece('lens', lens, FACE, .0026, 260, 'lens', flat('#ffffff'), bone='head', hide=False, trim=False, ao=False)


LENS = {'lens': dict(rough=.06, alpha=.10)}
front = lambda p, v: np.where(p[:, 2] > -.045, v, 1.0)                     # 只在身前开口
buttons = lambda fn, ys, r, x=0.0: dots(hug(fn, np.full(len(ys), x), np.array(ys)) + V3(0, 0, r * .35), r)
seam = lambda fn, lo, hi, r=.0020: cord(hug(fn, 0.0, np.linspace(hi, lo, 60)), r)


# —— 后来加入的七位 ——
def xia():
    """霞女：碎短发，黑框黄绿镜腿，橙红圆领衫，黑色抓绒外套敞开"""
    F = Figure(girth=1.14, sh=1.06, wide=1.03, cheek=1.12, jaw=1.10, chin=1.05, dbl=.9, nose=1.04); shirt = lambda p: open_with(garment(F, p, .006, .70), F.neckline(p, .010), .0050)
    def jacket(p):
        d = garment(F, p, .017, .98, .49, 0, .0085, .008); y = p[:, 1]; d = open_with(d, F.neckline(p, .020), 0); n = F.neckline(p); h = y - .955 + .16 * (p[:, 2] + .05); lean = .024 + .45 * np.clip(h, 0, 1)           # 立领往外敞
        c = np.maximum(np.abs(n - lean) - .0068, np.abs(h) - .030); c = add(c, hem(n - lean, h - .030, .0075), .002); d = add(d, c, .012); w = np.interp(y, [.50, .70, .86, .93, .99], [.046, .046, .056, .072, .098]); return open_with(d, front(p, np.abs(p[:, 0]) - w), .0068)
    y = np.linspace(.93, .52, 50); zips = [cord(hug(jacket, s * np.interp(y, [.50, .70, .86, .93], [.051, .051, .061, .077]), y), .0019) for s in (-1, 1)]; zipper = lambda p: np.minimum(zips[0](p), zips[1](p))
    return person(F, '#dca077', look(eye=(.047, -.002, .0245, .0105, .0060, .0018, .0118), mouth=(-.080, .033, .010, .0046, .0076, .8), lines=(.45, .25, .15, 0, 0), misc=(.8, .5, .55), lip='#b8604f'), [Piece('shirt', shirt, TOP, .0042, 5000, 'cloth', flat('#d2492f')), Piece('jacket', jacket, TOP, .0042, 8000, 'cloth', flat('#2a2c33')), Piece('zip', zipper, BUST, .0024, 500, 'gloss', flat('#6d7078'), hide=False, ao=False), *specs('#15161a', '#b9d23a', eye=.0475, w=.0290, h=.0205, r=.0024, z=.1345, drop=-.002, round_=3.0)], (crop(F), '#2a211e', '#3d2f28'), legs='#2b2d33', mats=LENS)


def hong():
    """红红：及下巴的波波头，细框眼镜，藕粉色竖褶上衣，金珠项链"""
    F = Figure(girth=1.05, bust=.50, wide=1.02, cheek=1.10, jaw=1.03, dbl=.7); uv, mv = wrap()
    blouse = lambda p: open_with(garment(F, p, .008, .98, .49, 0, .0050, .010, lap=.075), add(F.neckline(p, .016), egg(p, (0, .962, .030), (.074, .062, .10)), .02), .0052); chest = lambda p: add(blouse(p), add(F.neckline(p), F.torso(p), .03)); beads = spaced(loop(chest, .052, .080, .0040), .0090)
    return person(F, '#e3a881', look(eye=(.047, -.002, .0235, .0092, .0056, .0008, .0116), brow=(.021, .0262, .071, .0255, .0060, .0028, .62), mouth=(-.079, .028, .0095, .0046, .0068, 0), lines=(.45, .25, .12, 0, 0), misc=(.85, .5, .65), browColor='#4a342a', lip='#b5574f'), [Piece('blouse', blouse, TOP, .0042, 6500, 'pleat', flat('#ffffff'), uv=uv), Piece('beads', dots(beads, .0047), BUST, .0016, 2600, 'gold', flat('#d9a944'), hide=False, ao=False), *specs('#2b2226', eye=.0475, w=.0288, h=.0182, r=.0019, z=.1340, drop=-.002, round_=4.0, brow=.0005)], (bob(F, open_=.07, long=.44, out=-.75), '#33241d', '#553c2e'), sway=[(swing(F, -.116), ('hair',))], mats={'pleat': dict(rough=.8, tex='pleats', move=mv), **LENS}, tex={'pleats': fabric.pleats()})


def cai():
    """彩姨：银白短卷发，蓝底大花绸面对襟衫，深枣红丝绒袖，盘扣"""
    F = Figure(sh=.97, girth=1.05, belly=1.08, cheek=1.06, jaw=.99, jowl=.55, dbl=.7, nose=1.08); uv, mv = wrap(); vest = lambda p: open_with(garment(F, p, .015, 0, .485), F.neckline(p, .012), .0040); arms = lambda p: open_with(F.arm(p, .012, 2.02, .006), -sleeve_end(F, p, 1.90), .0075); ys = (.938, .880, .815, .750, .685)
    bars = [buttons(vest, ys, .0062)] + [cord(hug(vest, np.linspace(-.021, .021, 9), np.full(9, y)), .0024) for y in ys]; knots = lambda p: np.min([b(p) for b in bars], axis=0)
    return person(F, '#dca581', look(eye=(.046, -.003, .0208, .0074, .0046, -.0008, .0104), brow=(.021, .0265, .068, .0245, .0050, .0030, .50), mouth=(-.080, .027, .0085, .0036, .0056, 0), lines=(.85, .75, .6, .45, 0), misc=(.55, .35, .5), iris='#3c2a22', browColor='#8d7f74', lip='#b0675f', lash='#33261f'), [Piece('vest', vest, TOP, .0042, 5000, 'silk', flat('#ffffff'), uv=uv), Piece('sleeves', arms, TOP, .0045, 3200, 'velvet', flat('#55292c')), Piece('collar', lambda p: stand(F, p, .012, .021, .0052, .006), BUST, .0032, 1300, 'velvet', flat('#1b2438')), Piece('knots', knots, BUST, .0018, 1500, 'cloth', flat('#8a322b'), hide=False), Piece('seam', seam(vest, .50, .945), BUST, .0024, 360, 'cloth', flat('#141d33'), hide=False, ao=False)],
                  (curls(F, 9, 200, (.064, .100), .041, .0110, 1.35, .0116, line=[(0, .079), (35, .076), (55, .058), (70, .030), (82, .004), (96, .018), (112, -.02), (135, -.06), (180, -.082)], k=.0036, t=.017, brush=True), '#a7a199', '#e2ddd5'), sway=[(swing(F, -.086, 1, top=.075, stiff=2.2, grav=.05, amount=.55), ('hair',))], legs='#25262d', shoes='#3a2c2c', mats={'silk': dict(rough=.62, tex='batik', move=mv), 'velvet': dict(rough=.75)}, tex={'batik': fabric.batik()})


def zhi():
    """志叔：格子呢鸭舌帽，灰白鬓角，藏青外套，米白衬衫，斜纹领带"""
    F = Figure(sh=1.04, girth=.99, wide=.96, cheek=.92, jaw=.98, chin=1.14, long=1.07, jowl=.25, ear=1.14, nose=1.10, brow=.003); shirt = lambda p: open_with(garment(F, p, .005, 1.90), F.neckline(p, .007), .0040); flap = patch(shirt, lambda p: poly(np.abs(p[:, 0]), p[:, 1], [(.006, .962), (.040, .888), (.076, .925), (.060, .985), (.012, .985)], .003), .0050, .0032)
    band = lambda p: stand(F, p, .009, .017, .0038, .010, .968)
    w = lambda y: np.interp(y, [.640, .672, .90, .915], [.0, .030, .0165, .0150]); blade = patch(shirt, lambda p: np.maximum(np.abs(p[:, 0]) - w(p[:, 1]), p[:, 1] - .915), .0060, .0034); at = hug(shirt, 0., .926)[0] + V3(0, 0, .004); knot = lambda p: egg(p, at, (.0165, .0170, .0105)); necktie = lambda p: add(blade(p), knot(p), .006)
    def jacket(p):
        d = garment(F, p, .018, 1.86, .475, 0, .0065, .009); y = p[:, 1]; d = open_with(d, F.neckline(p, .026), .005); wd = np.interp(y, [.48, .70, .86, .93, .99], [.058, .054, .060, .066, .080]); return open_with(d, front(p, np.abs(p[:, 0]) - wd), .0055)
    lapel = patch(jacket, lambda p: poly(np.abs(p[:, 0]), p[:, 1], [(.052, .990), (.060, .868), (.122, .905), (.118, .990)], .003), .0060, .0042)
    def cap_(p):
        q = rel(p); d = egg(q, (0, .090, -.008), (.142, .070, .148), rot((1, 0, 0), 8)); d = add(d, egg(q, (0, .086, .088), (.106, .040, .062), rot((1, 0, 0), 16)), .040); edge_ = q[:, 1] - np.interp(q[:, 2], [-.14, -.05, .06, .15], [.030, .045, .060, .056]); return add(cut(d, edge_, .006), hem(d + .003, edge_, .0042), .003) * K
    def brim(p): q = rel(p); r = np.hypot(q[:, 0] * 1.02, q[:, 2] - .012); top = .0585 - .14 * (q[:, 2] - .10) - 1.5 * q[:, 0] ** 2; return np.maximum(np.maximum(np.abs(q[:, 1] - top) - .0052, r - .1535), .060 - q[:, 2]) * K * .85
    uv, mv = wrap(); cuv = lambda v, n, f: np.column_stack([rel(v)[:, 0] / .32 + .5, (rel(v)[:, 2] * .8 - rel(v)[:, 1] * .6) / .32 + .5]); tuv = lambda v, n, f: np.column_stack([v[:, 0] / .072 + .5, np.where(v[:, 1] > .912, (.98 - v[:, 1]) / .288, (.940 - v[:, 1]) / .288)]).clip(0, 1)
    return person(F, '#db9f7a', look(eye=(.046, -.003, .0208, .0072, .0044, -.0005, .0104), brow=(.020, .0245, .069, .0235, .0050, .0036, .55), mouth=(-.080, .031, .0100, .0030, .0052, 0), lines=(.90, .65, .7, .2, 0), misc=(.5, .30, .45), iris='#3a2820', browColor='#8a8078', lip='#ae6a5b', lash='#33261f', long=1.07), [Piece('shirt', shirt, TOP, .0042, 4500, 'cloth', flat('#efe7d8')), Piece('flaps', lambda p: np.minimum(flap(p), band(p)), BUST, .0030, 1500, 'cloth', flat('#f5efe3')), Piece('tie', necktie, BUST, .0026, 1100, 'tie', flat('#ffffff'), uv=tuv), Piece('jacket', jacket, TOP, .0042, 7000, 'cloth', flat('#26334a')), Piece('lapel', lapel, BUST, .0034, 1500, 'cloth', flat('#33405a')), Piece('cap', cap_, HAIR, .0036, 2600, 'tweed', flat('#ffffff'), uv=cuv, bone='head'), Piece('brim', brim, HAIR, .0030, 1100, 'tweed', flat('#c9c9cf'), uv=cuv, bone='head')],
                  (fringe_of_hair(F, hi=.075), '#a29b92', '#d9d4cc'), legs='#23262d', shoes='#2a2523', mats={'tie': dict(rough=.55, tex='tie'), 'tweed': dict(rough=.95, tex='tweed', move={'offset': [0, 0], 'scale': [3.2, 3.2]})}, tex={'tie': fabric.tie(), 'tweed': fabric.tweed()})


def qiong():
    """琼琼：蓬松的层次短发、齐刘海，黑底团花刺绣马甲，金扣"""
    F = Figure(girth=1.03, bust=.45, wide=1.03, cheek=1.15, chin=.96, long=.97, nose=.98, dbl=.5); uv, mv = wrap(); vest = lambda p: open_with(garment(F, p, .016, 0, .480), F.neckline(p, .012), .0042); arms = lambda p: open_with(F.arm(p, .010, 1.75, .008), -sleeve_end(F, p, 1.42), .0055); ys = (.934, .880, .820, .755, .690)
    return person(F, '#eab08d', look(eye=(.047, -.002, .0238, .0108, .0058, .0010, .0124), brow=(.021, .0262, .070, .0255, .0050, .0032, .7), mouth=(-.079, .028, .0095, .0044, .0070, .42), lines=(.35, .2, .1, 0, 0), misc=(.95, .55, .8), browColor='#2b211e', lip='#c4645c', long=.97), [Piece('vest', vest, TOP, .0042, 5000, 'brocade', flat('#ffffff'), uv=uv), Piece('sleeves', arms, TOP, .0045, 3000, 'cloth', flat('#1d1c20')), Piece('collar', lambda p: stand(F, p, .012, .021, .0054, .007), BUST, .0032, 1300, 'satin', flat('#1b1a20')), Piece('buttons', buttons(vest, ys, .0068), BUST, .0018, 700, 'gold', flat('#e0b048'), hide=False, ao=False), Piece('seam', seam(vest, .50, .945), BUST, .0024, 360, 'satin', flat('#0e0e11'), hide=False, ao=False)],
                  (shag(F), '#1d1817', '#3b2b25'), sway=[(swing(F, -.110), ('hair',))], skirt='#1e1f25', mats={'brocade': dict(rough=.72, tex='brocade', move=mv)}, tex={'brocade': fabric.brocade()})


def zhen():
    """珍珍：过肩长发，墨镜推在头顶，浅粉麻花毛衣，细项链"""
    F = Figure(girth=.97, bust=.42, wide=.97, cheek=1.02, jaw=.95, chin=.98, long=1.04); uv, mv = wrap(F, (13, 9)); knit = lambda p: open_with(garment(F, p, .013, 1.88, .485, 0, .0085, .006, lap=.075), F.neckline(p, .017), .0082); chain = loop(knit, .030, .085, .0016); frame, lens = glasses(.0520, .0335, .0265, .0034, .1630, 0, 3.2, .0040); R = rot((1, 0, 0), -58); up_ = lambda p: (rel(p) - V3(0, .020, -.006)) @ R * K + HC
    return person(F, '#e0a37d', look(eye=(.0465, -.002, .0228, .0093, .0060, .0012, .0116), brow=(.020, .0265, .070, .0255, .0065, .0028, .7), mouth=(-.079, .033, .0115, .0044, .0072, 1.0), lines=(.5, .35, .3, 0, 0), misc=(.9, .55, .55), browColor='#3a2821', lip='#c25f57', long=1.04), [Piece('knit', knit, TOP, .0042, 7500, 'knit', flat('#eebcb1'), uv=uv), Piece('chain', cord(chain, .0017), BUST, .0016, 900, 'gold', flat('#e6cf9a'), hide=False, ao=False), Piece('frame', lambda p: frame(up_(p)), HAIR, .0024, 2000, 'gloss', flat('#6b3d28'), bone='head', hide=False), Piece('shades', lambda p: lens(up_(p)), HAIR, .0024, 520, 'shades', lambda p, n: np.where((up(p) > .158)[:, None], hexc('#5b3636'), hexc('#9a6a62')), bone='head', hide=False, trim=False, ao=False)],
                  (mane(F, body=lambda q: F.body(q, .020)), '#2a1b17', '#5a3c2f'), sway=[(swing(F, -.290, 3, r=.132, stiff=.55, drag=.30, grav=.45), ('hair',))], legs='#3d4763', shoes='#e7e2da', mats={'knit': dict(rough=.92, tex='cable', nrm='cable_n', move=mv), 'shades': dict(rough=.08, alpha=.86)}, tex=dict(zip(('cable_n', 'cable'), fabric.cable())), long_hair=True)


def pearls(F, r=.0088): return lambda p: ball(mir(rel(p)), (.1415 * F.wide, -.0345, -.004), r) * K


def min_():
    """敏敏：蓬松短卷发，玫红泡泡袖长裙，珍珠耳钉，金坠子"""
    F = Figure(sh=.98, girth=.93, bust=.48, wide=.965, cheek=1.0, jaw=.90, chin=.92, long=1.03, nose=.98)
    def dress(p):
        x, y = np.abs(p[:, 0]), p[:, 1]; hole = np.maximum(x - np.interp(y, [.86, .90, .99], [.066, .076, .086]), .884 + .016 * np.clip(x / .05, 0, 1) - y); return open_with(garment(F, p, .010, .90, .485, .92, .0060, .002, ripple=.0042), np.minimum(front(p, hole), F.neckline(p, .034)), .0046)
    ruffle = patch(dress, lambda p: poly(np.abs(p[:, 0]), p[:, 1], [(.066, .880), (.096, .874), (.118, .972), (.090, .985)], .003) + .0016 * np.sin(p[:, 1] * 420), .0060, .0036); gather = lambda p: ruffle(p) + .0020 * np.sin(p[:, 1] * 470 + 20 * np.abs(p[:, 0])); camisole = patch(lambda p: F.torso(p), lambda p: poly(np.abs(p[:, 0]), p[:, 1], [(-.09, .85), (.09, .85), (.09, .902), (-.09, .902)]), .0035, .0030); skin = lambda p: add(F.neckline(p), F.torso(p), .03); L = loop(skin, .066, .078, .0014); lowest = L[np.argmin(L[:, 1])]; line = cord(L, .0016); gems = lambda p: np.minimum(line(p), egg(p, lowest + V3(0, -.011, .003), (.0062, .0095, .0042)))
    return person(F, '#efb594', look(eye=(.047, -.001, .0242, .0108, .0060, .0024, .0122), brow=(.020, .0268, .072, .0278, .0075, .0030, .8), mouth=(-.079, .034, .0120, .0052, .0082, 1.0), lines=(.4, .2, .2, 0, 0), misc=(1.15, .75, .6), browColor='#2a1e1b', lip='#c43f4c', long=1.03), [Piece('dress', dress, TOP, .0040, 8000, 'silk', flat('#a82a72')), Piece('ruffle', gather, BUST, .0028, 2200, 'silk', flat('#b23580')), Piece('camisole', camisole, BUST, .0034, 500, 'cloth', flat('#f0e2c9')), Piece('chain', gems, BUST, .0016, 1100, 'gold', flat('#e3b659'), hide=False, ao=False), Piece('pearls', pearls(F), HEAD, .0022, 400, 'pearl', flat('#f6efe6'), bone='head', hide=False, ao=False)],
                  (curls(F, 11, 150, (.12, .17), .036, .0115, 1.7, .0125, end=[(0, .052), (36, .042), (58, -.050), (180, -.112)], part=.03, grav=.16, hang=.28, over=True), '#181314', '#33272a'), sway=[(swing(F, -.112, stiff=1.3), ('hair',))], skirt='#98266a', shoes='#2d2226', mats={'silk': dict(rough=.68)})


# —— 原来的三位 ——
def fuk():
    """福伯：光头白鬓，圆框金丝镜，白须，蓝布对襟衫"""
    F = Figure(girth=1.10, belly=1.22, cheek=1.12, jowl=.5, nose=1.14, ear=1.14); coat = lambda p: open_with(garment(F, p, .015, 1.84, .480, 0, .0065, .010, lap=.105), F.neckline(p, .012), .0042); cuffs = lambda p: both(F.arm(p, .010, 2.0, .010), -sleeve_end(F, p, 1.80), .004); ys = (.934, .875, .810, .745, .680); H = F.head; r = np.random.default_rng(2); n = 22; s = np.repeat([-1, 1], n // 2); x = np.tile(np.linspace(.003, .020, n // 2), 2)
    root = hug(H, HC[0] + s * x * K, np.full(n, HC[1] - .0545 * K)); P, G = comb(H, root, tangent(H, root, np.column_stack([s * 1.0, np.full(n, -.45), np.full(n, .1)])), r.uniform(.034, .046, n), 6, (.004, .009), .6, .25, None, .05, 1); m = 16; a = np.linspace(-1, 1, m); rt = hug(H, a * .020 * K, HC[1] - .114 * K + .004 * np.abs(a)); P2, G2 = comb(H, rt, np.column_stack([-a * .25, np.full(m, -1.0), np.full(m, .42)]), .052 - .016 * np.abs(a), 6, (.004, .013), .1, .10, None, .05, 2)
    beard = Locks(lock(P, G, .0075, .0055, .12, .7, .4) + lock(P2, G2, .0080, .0062, .10, .8, .4), .003)
    return person(F, '#e5a87e', look(eye=(.0465, -.002, .0222, .0074, .0042, -.0004, .0108), brow=(.020, .0275, .070, .0275, .0070, .0050, .95), mouth=(-.0815, .026, .0095, .0030, .0055, .62), lines=(.85, .6, .8, .75, 0), misc=(.6, .35, .7), browColor='#f2efe8', lip='#b8604f', lash='#33261f'), [Piece('coat', coat, TOP, .0042, 7000, 'cloth', flat('#4a6d95')), Piece('cuffs', cuffs, TOP, .0044, 800, 'cloth', flat('#efe6d2')), Piece('collar', lambda p: stand(F, p, .012, .021, .0054, .008), BUST, .0032, 1300, 'cloth', flat('#efe6d2')), Piece('buttons', buttons(coat, ys, .0072), BUST, .0018, 700, 'gold', flat('#dcae52'), hide=False, ao=False), Piece('seam', seam(coat, .50, .945), BUST, .0024, 360, 'cloth', flat('#33507a'), hide=False, ao=False), Piece('beard', beard, HEAD, .0022, 2200, 'hair', flat('#f4f1ea'), bone='head'), *specs('#cfa04a', eye=.0475, w=.0262, h=.0262, r=.0018, z=.1345, drop=-.002, round_=2.0)],
                  (fringe_of_hair(F, hi=.062, L=.050), '#dedad2', '#f6f4ef'), sway=[(dangle('beard', 'head', [HC + K * V3(0, -.104, .092), HC + K * V3(0, -.168, .104)], 1.4, .30, .15, .012, .020), ('beard',))], legs='#3c3f46', shoes='#26262a', mats={**LENS, 'gloss': dict(rough=.25, metal=1.0)})


def choi():
    """彩姐：棕色大卷发插一朵红花，珍珠耳环，红底小白花裙，玉坠"""
    F = Figure(girth=1.04, bust=.60, wide=.98, cheek=1.06, jaw=.94, chin=.96); uv, mv = wrap(F, (4.2, 2.6)); dress = lambda p: open_with(garment(F, p, .009, .78, .485, .35, .0050, .004), add(F.neckline(p, .018), front(p, np.maximum((np.abs(p[:, 0]) - .052 * np.clip((p[:, 1] - .872) / .09, 0, 1.2)), .872 - p[:, 1])), .01), .0044); chest = lambda p: add(dress(p), add(F.neckline(p), F.torso(p), .03)); L = loop(chest, .046, .078, .0016); low = L[np.argmin(L[:, 1])]; tuft = curls(F, 13, 125, (.14, .20), .042, .0150, 1.9, .0150, end=[(0, .058), (34, .046), (56, -.060), (180, -.128)], part=-.03, grav=.18, hang=.30, over=True); N = unit(V3(.62, .42, .66)); c = (HC + K * V3(.075, .062, .040))[None] + N * .16
    for _ in range(60): c = c - N * np.clip(tuft[0](c) - .004, 0, .05)[:, None] * .7
    c = c[0]; U = unit(np.cross(N, V3(0, 1, 0))); V = np.cross(U, N)
    petal = lambda p: np.min([egg(p, c + (U * np.cos(a) + V * np.sin(a)) * .024 + N * .004, (.0210, .0165, .0068), np.column_stack([U * np.cos(a) + V * np.sin(a), -U * np.sin(a) + V * np.cos(a), N])) for a in np.arange(5) * 2 * np.pi / 5 + .3], axis=0); flower = lambda p: add(petal(p), egg(p, c + N * .010, (.0098, .0098, .0090)), .002)
    return person(F, '#efb290', look(eye=(.047, -.001, .0250, .0120, .0064, .0024, .0130), brow=(.020, .0290, .073, .0295, .0085, .0032, .85), mouth=(-.079, .032, .0110, .0058, .0088, .75), lines=(.25, .15, 0, 0, 0), misc=(1.3, .8, .75), iris='#5a3220', browColor='#3c241c', lip='#d12f3c'), [Piece('dress', dress, TOP, .0042, 7000, 'print', flat('#ffffff'), uv=uv), Piece('chain', cord(L, .0017), BUST, .0016, 900, 'gold', flat('#e3b659'), hide=False, ao=False), Piece('jade', lambda p: egg(p, low + V3(0, -.012, .003), (.0085, .0115, .0050)), BUST, .0018, 300, 'pearl', flat('#3f9c74'), hide=False, ao=False), Piece('pearls', pearls(F, .0105), HEAD, .0022, 400, 'pearl', flat('#f6efe6'), bone='head', hide=False, ao=False), Piece('flower', flower, HAIR, .0022, 1500, 'cloth', lambda p, n: np.where((np.linalg.norm(p - c - N * .010, axis=1) < .0120)[:, None], hexc('#f6c84c'), hexc('#e8313f')), bone='head')],
                  (tuft, '#4a2a20', '#80503a'), sway=[(swing(F, -.126, stiff=1.2), ('hair',))], skirt='#c23a37', shoes='#7a2226', mats={'print': dict(rough=.75, tex='floral', move=mv)}, tex={'floral': fabric.floral()})


def ming():
    """阿明：清爽短发，黑框眼镜，绿色连帽衫，耳机挂在脖子上"""
    F = Figure(sh=1.05, girth=.95, wide=.98, cheek=.98, jaw=1.0, chin=1.04, long=1.02); hood = lambda p: add(ring(p, (0, .962, -.050), (0, 1, .30), .088, .024), egg(p, (0, .945, -.150), (.090, .050, .034)), .03); sweat = lambda p: open_with(garment(F, p, .014, 1.86, .485, 0, .0080, .006, lap=.075), F.neckline(p, .016), .0050); coat = lambda p: add(sweat(p), hood(p), .010); sx = np.linspace(0, 1, 24); strings = [hug(coat, s * (.026 + .010 * sx), .925 - .105 * sx) + V3(0, 0, .002) for s in (-1, 1)]; ropes = [cord(s, .0030) for s in strings]
    h = np.array([(.104, .955, .058), (.124, .982, .010), (.119, .999, -.060), (.074, 1.006, -.128), (0, 1.008, -.152)]); h = np.vstack([h, h[-2::-1] * V3(-1, 1, 1)]); t = np.linspace(0, 8, 70); band = np.column_stack([np.interp(t, np.arange(9), h[:, k]) for k in range(3)]); band[1:-1] = (band[:-2] + band[1:-1] * 2 + band[2:]) / 4; cups = V3(.106, .930, .060); phones = cord(band, .0080)
    def cup(p): q = mir(p); n = unit(V3(.45, .10, .90)); e = q - cups; h = e @ n; return add(np.maximum(np.linalg.norm(e - h[:, None] * n, axis=1) - .034, np.abs(h) - .013), ring(q, cups + n * .010, n, .029, .0075), .004)
    return person(F, '#e2a780', look(eye=(.047, -.002, .0242, .0112, .0062, .0010, .0124), brow=(.019, .0270, .073, .0280, .0060, .0044, .92), mouth=(-.080, .031, .0100, .0038, .0062, .8), lines=(.12, .1, 0, 0, 0), misc=(.75, .5, .55), browColor='#1c1718', lip='#b8624f', long=1.02), [Piece('hoodie', coat, TOP, .0042, 8000, 'cloth', flat('#2f8f68')), Piece('strings', lambda p: np.minimum(ropes[0](p), ropes[1](p)), BUST, .0022, 600, 'cloth', flat('#f4f4ee'), hide=False), Piece('band', phones, HAIR, .0030, 800, 'gloss', flat('#f1f1ee'), weights=None), Piece('cups', cup, HAIR, .0028, 1300, 'gloss', lambda p, n: np.where((((mir(p) - cups) @ unit(V3(.45, .10, .90))) > .008)[:, None], hexc('#3a3d46'), hexc('#22242b'))), *specs('#1b1c20', eye=.0475, w=.0288, h=.0208, r=.0027, z=.1345, drop=-.002, round_=4.2)],
                  (crop(F, 8, -.45, 1.10, long=.95), '#1d191b', '#332b2c'), sway=[(dangle(f'cord{k}', 'chest', strings[i][[2, 12, 23]], .5, .30, .7, .006, .010, lambda p, q=q: (p[:, 0] * q > 0) * 1.), ('strings',)) for i, (k, q) in enumerate((('R', -1), ('L', 1)))], legs='#3a4463', shoes='#eceae4', mats=LENS)


CAST = {'xia': xia, 'hong': hong, 'cai': cai, 'zhi': zhi, 'qiong': qiong, 'zhen': zhen, 'min': min_, 'fuk': fuk, 'choi': choi, 'ming': ming}
