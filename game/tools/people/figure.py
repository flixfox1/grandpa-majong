"""人物的身体：头、五官的起伏、躯干、手臂、手、腿，以及每个点跟着哪根骨头走。
坐姿，脸朝 +z，人的右手在 −x。椅面高 0.46 米，和游戏里的圈椅对得上。"""
import numpy as np
from sdf import V3, add, ball, both, bump, cut, egg, ring, rise, rod, rot, slab, unit

HC, K = V3(0, 1.158, 0.004), 1.2  # 头的中心；头按 K 倍放大，做成公仔的比例
rel = lambda p: (p - HC) / K
mir = lambda p: np.column_stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]])


class Figure:
    """sh 肩宽 / girth 胖瘦 / belly 肚子 / bust 胸 / neck 脖子粗细；wide cheek jaw chin long 是脸型"""
    def __init__(s, sh=1.0, girth=1.0, belly=1.0, bust=0.0, neck=1.0, wide=1.0, cheek=1.0, jaw=1.0, chin=1.0, long=1.0, jowl=0.0, nose=1.0, ear=1.0, dbl=0.0, brow=0.0):
        s.__dict__.update({k: v for k, v in locals().items() if k != 's'}); S = V3(-0.146 * sh, 0.925, -0.045); E = S + 0.192 * unit([-0.50, -0.82, 0.14]); W = E + 0.172 * unit([0.06, -0.33, 0.94]); s.S, s.E, s.W = S, E, W; m = V3(-1, 1, 1)
        s.joints = {'root': V3(0, 0.52, -0.03), 'spine': V3(0, 0.66, -0.045), 'chest': V3(0, 0.82, -0.05), 'neck': V3(0, 0.965, -0.045), 'head': V3(0, 1.035, -0.025), 'armR': S, 'foreR': E, 'handR': W, 'armL': S * m, 'foreL': E * m, 'handL': W * m}

    # —— 头 ——
    def skull(s, p):
        """光滑的头形，不带耳鼻，头发贴着它长"""
        return s._skull(mir(rel(p))) * K

    def _skull(s, q):
        w, L = s.wide, s.long; d = egg(q, (0, 0.036, -0.012), (0.126 * w, 0.112, 0.122)); d = add(d, egg(q, (0, -0.026 * L, 0.024), (0.116 * w, 0.090 * L, 0.090)), 0.05); d = add(d, egg(q, (0, -0.074 * L, 0.028), (0.096 * s.jaw, 0.064, 0.074)), 0.05)
        d = add(d, egg(q, (0.056 * w, -0.048 * L, 0.064), np.array((0.044, 0.037, 0.036)) * s.cheek), 0.045); d = add(d, egg(q, (0, -0.114 * L, 0.066), np.array((0.036, 0.026, 0.028)) * s.chin), 0.045)
        if s.jowl: d = add(d, ball(q, (0.070 * s.jaw, -0.092 * L, 0.034), 0.036 * s.jowl), 0.045)
        if s.dbl: d = add(d, egg(q, (0, -0.124 * L, 0.026), np.array((0.062, 0.026, 0.046)) * s.dbl), 0.035)
        return d

    def head(s, p, ears=True):
        """ears=False 时不带耳朵：从头的中心往外看，每个方向只穿过表面一次，好在上面铺网格"""
        q = mir(rel(p)); d = s._skull(q); L = s.long; n = s.nose
        d = add(d, egg(q, (0.030, 0.034, 0.098), (0.040, 0.013, 0.014 + s.brow)), 0.03)                             # 眉骨
        d = cut(d, egg(q, (0.047, 0.004, 0.139), (0.033, 0.023, 0.024)), 0.020); d = add(d, egg(q, (0.048, 0.000, 0.094), (0.030, 0.020, 0.0215)), 0.012)   # 眼窝、眼皮
        d = add(d, rod(q, (0, 0.016, 0.106), (0, -0.030 * L, 0.124), 0.0065 * n, 0.0095 * n), 0.020); d = add(d, egg(q, (0, -0.036 * L, 0.1265), np.array((0.0150, 0.0125, 0.0130)) * n), 0.012); d = add(d, egg(q, (0.0155 * n, -0.0405 * L, 0.1165), np.array((0.0090, 0.0085, 0.0100)) * n), 0.008)
        d = add(d, egg(q, (0, -0.078 * L, 0.090), (0.040, 0.024, 0.021)), 0.026); d = cut(d, egg(q, (0, -0.1005 * L, 0.121), (0.026, 0.0065, 0.010)), 0.016)      # 嘴、下唇窝
        d = add(d, rod(q, (0, -0.040, -0.030), (0, -0.150, -0.036), 0.052 * s.neck, 0.047 * s.neck), 0.050)                                          # 后颈，和脖子接上
        if not ears: return d * K
        e = q - V3(0.126 * s.wide, -0.004, -0.012); R = rot((0, 1, 0), -24) @ rot((0, 0, 1), -8); z = s.ear                                         # 耳朵
        a = egg(e, (0.006, 0.004, 0), np.array((0.011, 0.033, 0.021)) * z, R); a = add(a, egg(e, (0.002, -0.022 * z, 0.004), np.array((0.009, 0.014, 0.011)) * z), 0.010); a = cut(a, egg(e, (0.0175, 0.005, 0.003), np.array((0.010, 0.021, 0.0125)) * z, R), 0.006); return add(d, a, 0.007) * K

    # —— 躯干与手臂 ——
    def torso(s, p, t=0.0):
        q = mir(p); g = s.girth; d = egg(q, (0, 0.845, -0.050), (0.142 * s.sh * (0.7 + 0.3 * g), 0.150, 0.098 * g)); d = add(d, egg(q, (0, 0.675, -0.030), (0.138 * g, 0.140, 0.104 * g * s.belly)), 0.06); d = add(d, egg(q, (0, 0.560, -0.035), (0.166 * g, 0.105, 0.125 * g)), 0.05)
        d = add(d, rod(q, (0, 0.950, -0.052), (0.122 * s.sh, 0.928, -0.048), 0.052, 0.048), 0.05)
        if s.bust: d = add(d, egg(q, (0.052, 0.828, 0.028 * g), np.array((0.056, 0.052, 0.044)) * s.bust, rot((0, 1, 0), 14)), 0.04)
        return d - t

    def neckline(s, p, t=0.0): return rod(p, (0, 0.935, -0.048), (0, 1.080, -0.014), 0.056 * s.neck + t, 0.053 * s.neck + t)

    def arm(s, p, t=0.0, end=1.0, u=0.0, puff=0.0):
        """一对手臂；end 是袖长（1 到手肘，2 到手腕），u 让袖口放宽"""
        q = p * V3(1, 1, 1); q[:, 0] = -np.abs(q[:, 0]); S, E, W = s.S, s.E, s.W; g = 0.6 + 0.4 * s.girth; a = min(end, 1.0); d = rod(q, S, S + (E - S) * a, 0.050 * g + t, (0.050 - 0.008 * a) * g + t + (u if end <= 1 else 0))
        if puff: d = add(d, egg(q, S + (E - S) * 0.42 + V3(-0.012, 0.012, 0), V3(0.070, 0.085, 0.066) * puff, rot((0, 0, 1), -30)), 0.03)
        if end > 1: d = add(d, rod(q, E, E + (W - E) * (end - 1), 0.042 * g + t, (0.042 - 0.0155 * (end - 1)) * g + t + u), 0.022)
        return d

    def body(s, p, t=0.0, end=2.0): return add(s.torso(p, t), s.arm(p, t, end), 0.030)

    def legs(s, p, t=0.0, flare=0.0):
        q = mir(p); g = 0.55 + 0.45 * s.girth; d = rod(q, (0.075, 0.555, -0.02), (0.088, 0.548, 0.285), 0.088 * g + t, 0.070 * g + t); d = add(d, egg(q, (0, 0.562, -0.034), (0.166 * s.girth, 0.105, 0.125 * s.girth)) - t, 0.03); return add(d, rod(q, (0.088, 0.540, 0.290), (0.090, 0.110, 0.262), 0.066 * g + t, 0.047 * g + t + flare), 0.03)

    def skirt(s, p, t=0.0):
        q = mir(p); d = egg(q, (0, 0.555, -0.03), (0.185 * s.girth, 0.095, 0.150)); d = add(d, slab(q, (0, 0.552, 0.150), (0.165, 0.074, 0.170), 0.068), 0.05); return add(d, slab(q * np.column_stack([1 / (1 + 0.35 * np.clip(0.5 - q[:, 1], 0, 1)), np.ones((len(q), 2))]), (0, 0.375, 0.292), (0.158, 0.205, 0.062), 0.050), 0.05) - t

    def shoes(s, p): q = mir(p); d = egg(q, (0.092, 0.034, 0.318), (0.044, 0.040, 0.080)); d = add(d, rod(q, (0.090, 0.050, 0.262), (0.090, 0.095, 0.262), 0.042, 0.040), 0.025); return both(d, 0.002 - q[:, 1], 0.012)

    # —— 骨骼权重 ——
    def weights(s, p):
        """顺序：root spine chest neck head armR foreR handR armL foreL handL"""
        y = p[:, 1]; w = np.zeros((len(p), 11)); a, b, c, d = rise(y, 0.56, 0.70), rise(y, 0.72, 0.86), rise(y, 0.965, 1.00), rise(y, 1.02, 1.06); T = np.column_stack([1 - a, a * (1 - b), a * b * (1 - c), a * b * c * (1 - d), a * b * c * d]); q = p.copy(); q[:, 0] = -np.abs(q[:, 0]); S, E, W = s.S, s.E, s.W
        da = np.minimum(rod(q, S, E, 0.044), rod(q, E, W, 0.034)); k = rise(s.torso(p) - da, -0.012, 0.040) * rise(-((q - S) @ unit(V3(1, 0.25, 0))), -0.030, 0.045); n = unit(unit(E - S) + unit(W - E)); f = rise((q - E) @ n, -0.030, 0.030); h = rise((q - W) @ unit(W - E), -0.022, 0.012); A = np.column_stack([1 - f, f * (1 - h), f * h]) * k[:, None]
        w[:, :5] = T * (1 - k[:, None]); R = p[:, 0] < 0; w[R, 5:8] = A[R]; w[~R, 8:11] = A[~R]; return w

    # —— 右手，手腕在原点，手指朝 +z，掌心朝下 ——
    def hand(s, p, v=False):
        g = 0.85 + 0.15 * s.girth; d = slab(p, (0, -0.002, 0.034), np.array((0.0275, 0.0135, 0.030)) * g, 0.0128); d = add(d, rod(p, (0, 0, -0.016), (0, -0.001, 0.014), 0.0262 * (0.6 + 0.4 * s.girth), 0.0220 * g), 0.018)          # 手腕和前臂一样粗，弯起来看不出接缝
        for i, (x, L, r, a) in enumerate(((0.0200, 0.040, 0.0088, 9), (0.0068, 0.045, 0.0090, 2), (-0.0065, 0.042, 0.0086, -5), (-0.0190, 0.034, 0.0078, -13))):   # 食指在 +x（右手掌心朝下时拇指在内侧）
            up = v and i < 2; b = V3(x * g, -0.001, 0.058 * g)
            if v and not up: m = b + V3(0, -0.012, 0.018); e = m + V3(0, -0.020, -0.020); d = add(d, rod(p, b, m, r * g, r * g), 0.006); d = add(d, rod(p, m, e, r * g, r * 0.95 * g), 0.004); continue
            a = (17, -13)[i] if up else a; f = V3(np.sin(np.radians(a)), 0, np.cos(np.radians(a))); L = L * (1.28 if up else 1.0); m = b + f * L * 0.52 + V3(0, 0 if up else 0.001, 0); e = m + f * L * 0.50 + V3(0, 0 if up else -0.011, 0); d = add(d, rod(p, b, m, r * g, r * 0.95 * g), 0.006); d = add(d, rod(p, m, e, r * 0.95 * g, r * 0.84 * g), 0.005)
        if v: d = add(d, rod(p, V3(0.022, -0.006, 0.018) * g, V3(0.020, -0.020, 0.046) * g, 0.0105 * g, 0.0098 * g), 0.010); return add(d, rod(p, V3(0.020, -0.020, 0.046) * g, V3(-0.004, -0.025, 0.058) * g, 0.0096 * g, 0.0086 * g), 0.005)
        d = add(d, rod(p, V3(0.022, -0.004, 0.016) * g, V3(0.041, -0.007, 0.038) * g, 0.0112 * g, 0.0098 * g), 0.012); return add(d, rod(p, V3(0.041, -0.007, 0.038) * g, V3(0.044, -0.011, 0.062) * g, 0.0096 * g, 0.0086 * g), 0.006)
