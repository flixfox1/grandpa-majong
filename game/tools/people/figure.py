"""人物的身体：头、躯干、手臂、腿脚、手，以及每个点跟着哪根骨头走。
设计坐标：原点在两眼正中，x 朝人的左手边，y 朝上，z 朝前；0.001 就是设计稿上的 1 像素，全身 655 像素高，头连头发占 290。
高度用 Y(第几行像素) 写，和设计稿一一对得上。写进模型时才放大 K 倍、挪到 HC，变成米；椅子连坐垫高 0.54 米。"""
import numpy as np
from sdf import V3, add, ball, both, bump, bun, cut, egg, loft, rise, rod, rot, slab, unit

HC, K = V3(0, 1.172, 0), 1.7
Y = lambda row: (181 - np.asarray(row, float)) / 1000
mir = lambda p: np.column_stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]])
right = lambda p: np.column_stack([-np.abs(p[:, 0]), p[:, 1], p[:, 2]])
world = lambda q: HC + K * np.asarray(q, float)


class Figure:
    """脸：w 脸最宽处的半宽，at 最宽在第几行，chin 下巴在第几行，sq 腮帮子方不方，rnd 从正面转到侧面的弯有多方（2 是椭圆），chw 下巴多宽；cheek 脸蛋 (离中线, 离耳朵平面往前, 几成大)，fw 额头鼓起来的那片半宽，muz 嘴这一圈半宽；侧面的前沿：fore 额头、jaw 脸中段、tip 鼻尖、lipz 上唇、chz 下巴；
    nose 鼻子大小，nos mou 鼻头和嘴在第几行，bag 眼袋，jowl 腮边的肉，ear 耳朵大小，ey 耳朵中心在第几行。
    身体：rows 是衣服最外层的轮廓 [(第几行, 半宽, 前沿, 后沿)…]，armw legw 手臂、裤腿的粗细，crotch 裤裆在第几行，dome 光头：头顶鼓得圆一些（几成），flap 耳朵往外张开几度，eout 耳朵离脸侧多远，etilt 耳朵下半截往里贴几度，dish 耳窝做浅多少（耳朵贴着脸时别挖穿），eslim ethin 耳朵窄到、薄到几成，stand 站着（只用来和设计稿对照）"""
    def __init__(s, w=.107, at=233, chin=303, sq=2.0, chw=.050, rnd=2.16, cheek=(.065, .097, .66), fw=.075, muz=.035, fore=.136, jaw=.136, tip=.157, lipz=.150, chz=.137, nose=1.0, nos=212, mou=250, bag=0.0, jowl=0.0, ear=1.0, ey=224, rows=None, stand=False, armw=1.0, legw=1.0, crotch=532, dome=0.0, flap=39, eout=.0125, nape=0.0, etilt=0, dish=0.0, eslim=1.0, ethin=1.0):
        s.__dict__.update({k: v for k, v in locals().items() if k != 's'}); rows = rows or [(318, .060, .070, -.040), (340, .076, .092, -.040), (380, .080, .114, -.042), (420, .086, .121, -.050), (460, .096, .122, -.058), (500, .106, .120, -.064), (540, .104, .112, -.066)]; a, b = rows[0], rows[1]; s.rows = [(308, a[1] * .82, a[2] * .74, a[3] * .92), *rows]                                # 领口那一圈往脖子收
        S = V3(-.077, Y(350), .012); up, low = .073, .069
        if stand: E = S + up * unit([-.62, -.78, .02]); W = E + low * unit([-.54, -.84, .06]); s.side = V3(0, 0, 1), V3(0, 0, 1)
        else: E = S + up * unit([-.42, -.86, .30]); W = E + low * unit([.28, -.02, .95]); s.side = V3(.3, 0, 1), V3(1, 0, 0)
        s.S, s.E, s.W = S, E, W; m = V3(-1, 1, 1); d = unit(W - E); t = unit(V3(.80, 0, 1) - d * (V3(.80, 0, 1) @ d)); s.turn = np.column_stack([t, np.cross(d, t), d]) if stand else np.eye(3); s.joints = {'root': V3(0, Y(535), .03), 'spine': V3(0, Y(470), .028), 'chest': V3(0, Y(395), .022), 'neck': V3(0, Y(318), .008), 'head': V3(0, Y(292), .006), 'armR': S, 'foreR': E, 'handR': W, 'armL': S * m, 'foreL': E * m, 'handL': W * m}

    # —— 头 ——
    def skull(s, p):
        """光滑的头形，不带五官和耳朵：宽宽的团子脸，下巴前面圆、底下平"""
        q = mir(p); y, c = Y(s.at), Y(s.chin); d = bun(q, (0, y, .012), s.w, min(.172, .124 - y), y - c + .002, s.jaw - .012, .092, (s.rnd, 2.35), s.sq); d = add(d, egg(q, (0, .012, -.018), (.092, .122, .092)), .030); d = add(d, egg(q, (0, .022, .062), (s.fw, .066, s.fore - .063)), .034)
        if s.dome: d = add(d, egg(q, (0, .012, .002), V3(.1125, .110 * s.dome, .122)), .034)
        d = add(d, egg(q, (0, c + .0275, s.chz - .048), (s.chw, .0260, .0475)), .026); return d + s.nape * rise(Y(205) - p[:, 1], 0, .067) * rise(.020 - p[:, 2], 0, .055) if s.nape else d          # nape：后脑勺底下往脖子收多少

    def head(s, p, ears=True):
        """ears=False 时不带耳朵：从头的中心往外看，每个方向只穿过表面一次，好在上面铺网格"""
        q = mir(p); d = s.skull(p); n = s.nose; c, m = Y(s.chin), Y(s.mou)
        d = add(d, egg(q, (s.cheek[0], c + .072, s.cheek[1]), V3(.040, .036, .036) * s.cheek[2]), .055)               # 脸蛋
        d = cut(d, egg(q, (.044, .000, .1535), (.034, .024, .0165)), .020)                                             # 眼窝，浅浅的
        if s.bag: d = add(d, egg(q, (.049, -.0205, .0925), (.021, .0060, .0115 + .003 * s.bag)), .010)
        if s.jowl: d = add(d, egg(q, (.050, c + .040, .0835), V3(.026, .024, .026) * (.6 + .4 * s.jowl)), .024)
        d = add(d, egg(q, (0, m + .0095, s.lipz - .0255), (s.muz, .0175, .0255)), .018); d = add(d, egg(q, (0, m - .0165, s.lipz - .0305), (s.muz - .004, .0130, .0230)), .018)       # 嘴这一片圆圆地鼓出来：上唇在前，下唇收一点
        y, t = Y(s.nos), s.tip; sunk = lambda c, r: egg(np.column_stack([q[:, :2], c[2] + (q[:, 2] - c[2]) * np.where(q[:, 2] < c[2], .5, 1)]), c, V3(*r) * n)          # 后半截拉长，埋进脸里，鼻翼后面就没有凹缝
        d = add(d, egg(q, (0, y + .009, t - .0335), V3(.0125, .0165, .0165) * n), .018); d = add(d, sunk((.0168 * n, y - .0008 * n, t - .0236), (.0084, .0086, .0118)), .0075); d = add(d, sunk((0, y + .0012 * n, t - .0178 * n), (.0154, .0142, .0178)), .0060)          # 圆圆的蒜头鼻：中间一颗球，两边小小的鼻翼；鼻孔只画在贴图上，浅浅两道弧
        d = add(d, rod(q, (0, Y(286), .012), (0, Y(330), .018), .0435, .045), .020)                                      # 脖子
        return add(d, s.ears(q), .005) if ears else d

    def ears(s, q):
        """耳朵：从脸侧往后往外张开，外圈一道圆边，中间一个浅碗，下面厚厚的耳垂"""
        z = s.ear; a = np.radians(s.flap); D = V3(np.sin(a), 0, -np.cos(a)); N = V3(np.cos(a), 0, np.sin(a)); U = V3(0, 1, 0); R = rot((0, 0, 1), -s.etilt) @ np.column_stack([D, U, N]) @ rot((0, 0, 1), 8); c = V3(s.w + s.eout, Y(s.ey), .000); e = (q - c) @ R / z / V3(s.eslim, 1, s.ethin)
        d = egg(e, (0, .003, 0), (.0345, .0365, .0130)); d = add(d, egg(e, (-.006, -.0215, .001), (.0240, .0185, .0115)), .012); d = cut(d, egg(e, (-.0040, .0070, .0150 + s.dish), (.0225, .0245, .0130)), .006); d = cut(d, egg(e, (-.0105, .0020, .0130 + s.dish), (.0135, .0155, .0110)), .008)
        return add(d, egg(e, (-.0265, -.0050, .0040), (.0070, .0105, .0080)), .006) * z * min(s.eslim, s.ethin)

    def bowl(s, p):
        """耳朵里面那个浅碗，0–1：颜色画深一点才有层次"""
        q = mir(p); z = s.ear; a = np.radians(s.flap); R = rot((0, 0, 1), -s.etilt) @ np.column_stack([V3(np.sin(a), 0, -np.cos(a)), V3(0, 1, 0), V3(np.cos(a), 0, np.sin(a))]) @ rot((0, 0, 1), 8); e = (q - V3(s.w + s.eout, Y(s.ey), .000)) @ R / z / V3(s.eslim, 1, s.ethin); return rise(-np.minimum(egg(e, (-.0040, .0070, .0110 + s.dish), (.0225, .0245, .0130)), egg(e, (-.0105, .0020, .0100 + s.dish), (.0135, .0155, .0110))), -.0015, .0035) * rise(e[:, 2], -.002, .002)

    # —— 躯干与手臂 ——
    def torso(s, p, t=0.0, rows=None):
        """上身，往外厚 t：肩是圆的，往下慢慢放宽，像个小钟"""
        q = mir(p); R = [(Y(r[0]), r[1], r[2], r[3]) for r in rows or s.rows]; d = loft(q, R, 2.25) - t; d = both(d, q[:, 1] - Y(309) - t, .010); return add(d, rod(q, (0, Y(337), .010), (.054, Y(343), .012), .0235 + t, .0235 + t), .026)

    def neckline(s, p, t=0.0): return rod(p, (0, Y(286), .012), (0, Y(352), .021), .0435 + t, .046 + t)

    def chest(s, p, inset=.0065):
        """脖子和领口里露出来的一片胸口；inset 是比衣服缩进去多少"""
        y = p[:, 1]; return both(add(s.neckline(p), both(s.torso(p, -inset), Y(385) - y, .006), .018), np.minimum(s.torso(p, -.0045), Y(316) - y), .003)

    def arm(s, p, t=0.0, end=1.0, cuff=0.0, puff=0.0, slim=0.0, slope=0.0):
        """一对手臂，扁圆的；t 是衣服厚度，end 是袖长（1 到手肘，2 到手腕），cuff 让袖口放宽，puff 是泡泡袖，slim 让肩头收窄，slope 是从脖子根往肩头垫出来的那一条有多粗，肩线就顺着斜下去，不会鼓出一个角"""
        q = right(p); S, E, W = s.S, s.E, s.W; g = s.armw; a = min(end, 1.0)
        def limb(a, b, ra, rb, side, k): e = unit(b - a); n = unit(side - e * (side @ e)); v = q - np.outer((q - a) @ n, n) * (1 - 1 / k); return rod(v, a, b, ra, rb)
        d = limb(S, S + (E - S) * a, .0225 * g + t - slim, (.0225 + .0020 * a) * g + t + (cuff if end <= 1 else 0), s.side[0], 1.12)
        if slope: d = add(d, rod(q, (S[0] + .021, S[1] + .0165, S[2]), S, slope, .0225 * g + t - slim), .010)
        if puff: d = add(d, egg(q, S + (E - S) * .52, V3(.044, .050, .046) * puff, np.column_stack([unit(np.cross(E - S, V3(0, 0, 1))), unit(E - S), unit(np.cross(np.cross(E - S, V3(0, 0, 1)), E - S))])), .012)
        return add(d, limb(E, E + (W - E) * (end - 1), .0245 * g + t, (.0245 - .0030 * (end - 1)) * g + t + cuff, s.side[1], 1.26), .018) if end > 1 else d

    def along(s, at):
        """手臂上的一处：at 从 0（肩）到 1（肘）到 2（腕）。返回 (位置, 朝手的方向)"""
        a, b, t = (s.S, s.E, at) if at <= 1 else (s.E, s.W, at - 1); return a + (b - a) * t, unit(b - a)

    def legs(s, p, t=0.0, flare=0.0, end=1.0):
        """裤子：坐着时大腿往前、小腿垂下来；end 是裤脚到哪里（1 是脚踝），flare 让裤脚放宽"""
        q = mir(p); g = s.legw
        if s.stand:
            low = Y(630) + (1 - end) * .10; y = q[:, 1]; m = min(.1075, np.interp(505, [r[0] for r in s.rows], [r[1] for r in s.rows]) - .0045) + t; h = .0562 + .0500 * g + t + flare; k = (1 + g) / 2; d = loft(q, [(Y(480), m - .010, .092, -.046), (Y(510), m, .098 + t, -.049 - t), (Y(565), m + (h - m) * .5, .096 * k + t, -.044 * k - t), (Y(630), h, .088 * g + t + flare, -.036 * g - t - flare)], 2.5)
            slit = np.maximum(q[:, 0] - np.interp(y, [Y(632), Y(s.crotch)], [.0125 - flare, .0]), y - Y(s.crotch)); return both(both(cut(d, slit, .018), low - y, .005), y - Y(497), .006)          # 两条裤腿是一整块，中间开一道上尖下宽的缝
        r = .050 * g + t; d = rod(q, (.049, Y(505), .010), (.054, Y(503), .112), r, r * .97); m, b = (np.interp(500, [k[0] for k in s.rows], [k[j] for k in s.rows]) for j in (1, 3)); d = add(d, egg(q, (0, Y(505), .008), (min(.102 * g, m - .003) + t, .048, min(.076 * g, .001 - b) + t)), .024); d = add(d, rod(q, (0, Y(496), .015), (0, Y(496), .082), .036 + t, .030 + t), .022); a, L = V3(.054, Y(503), .116), .112 * end; n = unit(V3(.02, -1, .12)); d = add(d, rod(q, a, a + n * L, r * .96, r * .92 + flare), .016); return both(d, (q - a - n * L) @ n, .005)

    def foot(s, p):
        """鞋的坐标：脚跟在 z=−.066、鞋底在 y=0、鞋尖在 z=+.094"""
        o, a = s.ankle(); return (mir(p) - o) @ a

    def ankle(s): return V3(.0565, Y(673), .035) if s.stand else V3(.0575, Y(661), .112), rot((0, 1, 0), 5) @ rot((1, 0, 0), 0 if s.stand else 7)

    # —— 骨骼权重 ——
    def weights(s, p, limb=False, bend=1.0):
        """顺序：root spine chest neck head armR foreR handR armL foreL handL。limb 表示这一块是手臂或袖子：过了肩头就只跟手臂走；别的块（衣身）只在肩头跟着动一点。小臂贴着肚子，不分开的话一抬手就会互相拉扯。bend 是胳膊肘那里跟着小臂转几成，蓬蓬的短袖要小一些，不然抬手时袖口会被带得翘起来"""
        y = p[:, 1]; w = np.zeros((len(p), 11)); a, b, c, d = rise(y, Y(520), Y(440)), rise(y, Y(430), Y(365)), rise(y, Y(332), Y(314)), rise(y, Y(312), Y(296)); T = np.column_stack([1 - a, a * (1 - b), a * b * (1 - c), a * b * c * (1 - d), a * b * c * d]); q = right(p); S, E, W = s.S, s.E, s.W
        da = np.minimum(rod(q, S, E, .026), rod(q, E, W, .022)); k = rise(s.torso(p) - da, -.006, .026) * rise(-((q - S) @ unit(V3(1, .25, 0))), -.018, .026); a_, b_ = (np.clip((q - A) @ (B - A) / ((B - A) @ (B - A)), 0, 1) for A, B in ((S, E), (E, W))); t = np.where(np.linalg.norm(q - S - a_[:, None] * (E - S), axis=1) < np.linalg.norm(q - E - b_[:, None] * (W - E), axis=1), a_, 1 + b_); k = np.maximum(k, rise(t, .25, .75) * rise(.040 - da, 0, .012)) if limb else k * (1 - rise(t, .50, 1.0)); n = unit(unit(E - S) + unit(W - E)); f = rise((q - E) @ n, -.017, .017) * bend; h = rise((q - W) @ unit(W - E), -.013, .007); A = np.column_stack([1 - f, f * (1 - h), f * h]) * k[:, None]
        w[:, :5] = T * (1 - k[:, None]); R = p[:, 0] < 0; w[R, 5:8] = A[R]; w[~R, 8:11] = A[~R]; return w

    # —— 右手，手腕在原点，手指朝 +z，掌心朝下 ——
    def hand(s, p, v=False):
        """胖乎乎的手：手掌和手臂一样宽，四根短手指，拇指在内侧（+x）"""
        return s._hand((p @ s.turn) / [1.25, 1.14, .98], v) * 1.02

    def _hand(s, p, v):
        d = egg(p, (0, -.001, .017), (.0255, .0165, .0250)); d = add(d, rod(p, (0, 0, -.012), (0, 0, .008), .0205 * s.armw, .0212), .012)
        for i, (x, L, r, a) in enumerate(((.0165, .0200, .0078, 7), (.0055, .0225, .0080, 2), (-.0055, .0215, .0078, -3), (-.0160, .0175, .0070, -9))):
            up = v and i < 2; b = V3(x, -.001, .030)
            if v and not up: m = b + V3(0, -.0050, .0100); e = m + V3(0, -.0120, -.0100); d = add(d, rod(p, b, m, r, r), .004); d = add(d, rod(p, m, e, r, r * .95), .003); continue
            a = (15, -13)[i] if up else a; f = V3(np.sin(np.radians(a)), 0, np.cos(np.radians(a))); L = L * (1.55 if up else 1); m = b + f * L * .5; e = m + f * L * .5 + V3(0, 0 if up else -.0050, 0); d = add(d, rod(p, b, m, r * (1.06 if up else 1), r), .0035); d = add(d, rod(p, m, e, r, r * .92), .003)
        if v: d = add(d, rod(p, (.017, -.006, .012), (.013, -.0170, .029), .0088, .0084), .006); return add(d, rod(p, (.013, -.0170, .029), (-.004, -.0175, .034), .0084, .0078), .003)
        d = add(d, rod(p, (.017, -.003, .008), (.0290, -.0050, .0215), .0090, .0086), .008); return add(d, rod(p, (.0290, -.0050, .0215), (.0315, -.0075, .0340), .0086, .0078), .004)
