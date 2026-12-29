"""把 Ce/Est1al 港式牌面拼成一张贴图，并由墨线算出「雕刻凹痕」法线图。
用法：python build_atlas.py <牌面 PNG 目录> <输出目录>"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
CW, CH, COLS, ROWS = 256, 344, 8, 6
IVORY = np.array([253, 249, 238], np.float32)
FILES = [f"1{i}" for i in range(1, 10)] + [f"2{i}" for i in range(1, 10)] + [f"3{i}" for i in range(1, 10)] \
    + ["41", "42", "43", "44", "45", "47", "46"] + ["51", "52", "53", "54", "55", "56", "58", "57"]  # 梅 兰 菊 竹
assert len(FILES) == 42

col = np.zeros((CH * ROWS, CW * COLS, 3), np.float32) + IVORY
nrm = np.zeros_like(col); nrm[..., 0:2] = 128
for i, f in enumerate(FILES):
    im = Image.open(os.path.join(SRC, f + ".png")).convert("RGBA").resize((CW, CH), Image.LANCZOS)
    a = np.asarray(im, np.float32); al = a[..., 3:] / 255
    x, y = (i % COLS) * CW, (i // COLS) * CH
    col[y:y + CH, x:x + CW] = a[..., :3] * al + IVORY * (1 - al)
    mask = Image.fromarray((al[..., 0] * 255).astype(np.uint8))
    h = -np.asarray(mask.filter(ImageFilter.GaussianBlur(2.2)), np.float32) / 255  # 往里凹
    gy, gx = np.gradient(h)
    k = 5.0
    nrm[y:y + CH, x:x + CW, 0] = np.clip(128 - gx * k * 127, 0, 255)
    nrm[y:y + CH, x:x + CW, 1] = np.clip(128 + gy * k * 127, 0, 255)  # 贴图 y 向下，法线 y 向上
    nrm[y:y + CH, x:x + CW, 2] = al[..., 0] * 255                        # 墨迹遮罩：上漆处略哑光
os.makedirs(OUT, exist_ok=True)
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "tiles.webp"), quality=92, method=6)
Image.fromarray(np.clip(nrm, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "tiles_n.webp"), quality=90, method=6)
print({f: os.path.getsize(os.path.join(OUT, f)) for f in ("tiles.webp", "tiles_n.webp")})
