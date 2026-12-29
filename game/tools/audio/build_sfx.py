"""音效与环境声：CC0 实录素材 + 合成的骨牌撞击声，按动作混成专属音效。
用法：python3 build_sfx.py <CC0素材目录> <soundfont.sf2> <输出目录>    依赖：numpy scipy fluidsynth ffmpeg
输出：sfx/<名字>.wav（再由 pack_audio.py 打包）与 amb_*.mp3"""
import os, subprocess, sys, tempfile
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compose import CELESTA, FIDDLE, KOTO, SHAMISEN, YANGQIN, Song  # noqa: E402

SR = 44100
SRC, SF2, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
rng = np.random.default_rng(8)


def load(i: int, a: float = 0, b: float | None = None) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(SRC, f"{i}.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    return x[int(a * SR): None if b is None else int(b * SR)].copy()


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x, axis=0)


def fade(x, a=0.004, b=0.05):
    n, m = int(a * SR), int(b * SR); x = x.copy()
    if n: x[:n] *= np.linspace(0, 1, n)[:, None]
    if m: x[-m:] *= (np.linspace(1, 0, m) ** 1.5)[:, None]
    return x


def rate(x, k):  # 变调（同时变速）
    up = int(round(100 / k)); return resample_poly(x, up, 100, axis=0)


def pan(x, p):
    l, r = np.cos((p + 1) * np.pi / 4) * 1.414, np.sin((p + 1) * np.pi / 4) * 1.414
    return x * np.array([l, r])


class Mix:
    def __init__(self, sec): self.b = np.zeros((int(sec * SR), 2))
    def add(self, x, t=0.0, g=1.0, p=0.0):
        i = int(t * SR); x = pan(x, p) * g; n = min(len(x), len(self.b) - i)
        if n > 0: self.b[i:i + n] += x[:n]
        return self


def norm(x, db):
    """按最响的 60 毫秒定音量，不同音效之间听感一致"""
    h = int(0.06 * SR); y = np.pad(x, ((0, h), (0, 0))); e = np.array([np.sqrt((y[i:i + h] ** 2).mean()) for i in range(0, max(1, len(y) - h), h // 2)]).max()
    x = x * (10 ** (db / 20) / (e + 1e-9)); return np.tanh(x * 1.02) / 1.02


def tile(strength=1.0, pitch=1.0, table=0.6, face=1.0):
    """一张骨牌敲到台面：高频敲击 + 牌身共振 + 台面闷响"""
    n = int(0.22 * SR); t = np.arange(n) / SR; y = np.zeros(n)
    for f, a, d in ((1850, 0.55, 0.020), (2930, 0.8, 0.015), (4270, 0.62, 0.011), (6120, 0.4, 0.007), (8700, 0.2, 0.004)):
        f = f * pitch * rng.uniform(0.985, 1.015); y += face * a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / d)
    y += 0.7 * rng.normal(size=n) * np.exp(-t / 0.0022) * face
    y += table * 1.5 * np.sin(2 * np.pi * (168 + 60 * np.exp(-t / 0.012)) * t) * np.exp(-t / 0.034) + table * 0.5 * np.sin(2 * np.pi * 395 * t) * np.exp(-t / 0.018)
    y[: 22] *= np.linspace(0, 1, 22); return np.stack([y, y], 1) * strength * 0.32


def synth(parts, sec):
    """parts: [(音色, [(音高, 起始秒, 时长秒, 力度)…])]"""
    s = Song(60, 60, 5)  # 60BPM：一个八分音符 = 0.5 秒
    for ch, (prog, notes) in enumerate(parts):
        c = 9 if prog == "drum" else ch
        s.setup(c, 0 if prog == "drum" else prog, 110, 64, 50)
        for p, a, d, v in notes: s.note(c, p, a * 2, d * 2, v, 1.0, jitter=0)
    with tempfile.TemporaryDirectory() as td:
        m, w = os.path.join(td, "a.mid"), os.path.join(td, "a.wav"); s.save(m)
        subprocess.run(["fluidsynth", "-ni", "-q", "-g", "0.6", "-r", str(SR), "-o", "synth.reverb.room-size=0.4", "-o", "synth.reverb.level=0.4", "-F", w, SF2, m], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", w, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64); n = int(sec * SR); x = np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]; return fade(x, 0.001, 0.25)


SHANAI, TAIKO = 111, 116
G = 67


def build():
    dom, knock, wood = load(745028), load(742356), load(676457)
    clack = lambda g=1.0, k=1.0, tb=0.6: Mix(0.42).add(tile(1.0, k, tb), 0, g).add(rate(dom, k), 0, 0.42 * g).b
    gongL, gongM, splash = load(76886, 1.1, 5.6), load(406109, 1.42, 4.6), load(452400)
    gongL = norm(fade(gongL, 0.002, 1.8), -14); gongM = norm(fade(gongM, 0.002, 1.2), -13); splash = norm(fade(splash, 0.001, 0.3), -14)
    crack, drums = load(867807, 0.35, 4.6), load(792545, 20.0, 24.0)
    out = {}
    # —— 洗牌、码牌、骰子、发牌 ——
    m = Mix(2.0)
    for _ in range(150):
        t = rng.beta(1.6, 1.7) * 1.75; m.add(tile(rng.uniform(0.15, 0.62), rng.uniform(0.82, 1.22), rng.uniform(0, 0.35)), t, 1, rng.uniform(-0.8, 0.8))
    m.add(fade(load(149041, 19.0, 21.0), 0.3, 0.5), 0, 0.5); m.add(fade(filt(load(705352, 0.2, 1.9), "highpass", 500), 0.1, 0.4), 0.1, 0.35); out["shuffle"] = (fade(m.b, 0.12, 0.35), -17)
    m = Mix(1.15)
    for r in range(4):
        for i in range(9): m.add(tile(rng.uniform(0.18, 0.4), rng.uniform(0.9, 1.15), 0.2), 0.03 + r * 0.24 + i * 0.012 + rng.uniform(0, 0.01), 1, -0.6 + r * 0.4)
        m.add(clack(0.8, 0.95), 0.17 + r * 0.24, 0.8, -0.6 + r * 0.4)
    out["wall"] = (m.b, -17)
    out["dice"] = (fade(load(629982), 0.005, 0.15), -17)
    m = Mix(0.3)
    for i in range(4): m.add(tile(0.6, rng.uniform(0.92, 1.12), 0.45), 0.004 + i * 0.022)
    out["deal"] = (m.b, -21)
    m = Mix(0.6)
    for i in range(11): m.add(tile(rng.uniform(0.25, 0.5), rng.uniform(0.95, 1.2), 0.15), 0.01 + i * 0.034 + rng.uniform(0, 0.012), 1, -0.5 + i * 0.1)
    out["sort"] = (m.b, -21)
    # —— 摸牌、点牌、出牌 ——
    n = int(0.16 * SR); sl = filt(rng.normal(size=(n, 2)), "bandpass", [900, 3800]) * (np.sin(np.linspace(0, np.pi, n)) ** 2)[:, None] * 0.05
    out["draw"] = (Mix(0.34).add(sl).add(tile(0.45, 1.06, 0.4), 0.13).b, -23); out["pick"] = (Mix(0.24).add(tile(0.55, 1.14, 0.35)).b, -22)
    out["lift"] = (Mix(0.22).add(tile(0.3, 1.32, 0.08)).add(rate(load(878238), 1.25), 0, 0.12).b, -25); out["discard"] = (Mix(0.5).add(clack(1.25, 1.0, 0.62)).add(knock, 0.002, 0.22).b, -14)
    # —— 吃：两下轻碰 + 琵琶双音 ——
    out["chi"] = (Mix(1.0).add(clack(0.7, 1.05), 0).add(clack(0.85, 0.98), 0.085).add(synth([(SHAMISEN, [(G + 7, 0, 0.12, 92), (G + 12, 0.1, 0.5, 104)])], 0.9), 0.08, 0.75).b, -16)
    # —— 碰：两下重击 + 鼓 + 铃 ——
    out["pong"] = (Mix(1.2).add(clack(1.1, 0.96, 1.0), 0).add(clack(1.25, 0.92, 1.2), 0.10).add(synth([(TAIKO, [(55, 0.0, 0.5, 118)]), (CELESTA, [(G + 24, 0.02, 0.4, 84), (G + 28, 0.02, 0.4, 74), (G + 31, 0.1, 0.6, 86)]), ("drum", [(76, 0, 0.1, 110), (76, 0.1, 0.1, 120)])], 1.1), 0.0, 0.9).b, -13.5)
    # —— 杠：四连击 + 大鼓 + 锣 ——
    m = Mix(2.4)
    for i in range(4): m.add(clack(1.0 + i * 0.12, 1.04 - i * 0.05, 1.0 + i * 0.15), i * 0.085, 1, -0.3 + i * 0.2)
    out["kong"] = (fade(m.add(synth([(TAIKO, [(48, 0.0, 0.8, 120), (48, 0.255, 1.2, 127)]), (KOTO, [(G - 5 + k, 0.26 + i * 0.045, 0.9, 92) for i, k in enumerate((0, 5, 7, 12, 17, 19))])], 2.2), 0, 0.9).add(gongM, 0.255, 0.9).b, 0.001, 0.8), -13)
    # —— 暗杠：扣牌闷声 + 滚鼓 + 低锣 ——
    m = Mix(2.6)
    for i in range(4): m.add(tile(0.9, 0.78, 1.4, 0.45), i * 0.09, 1, -0.3 + i * 0.2)
    out["ankan"] = (fade(m.add(synth([(TAIKO, [(43, 0.05 * i, 0.3, 60 + i * 6) for i in range(9)] + [(41, 0.46, 1.4, 126)])], 2.2), 0, 0.95).add(gongL, 0.46, 0.75).b, 0.001, 0.9), -13.5)
    # —— 补花：一串清亮的上行铃声 ——
    out["flower"] = (synth([(CELESTA, [(G + 12 + k, i * 0.075, 0.6, 88 - i * 3) for i, k in enumerate((0, 4, 7, 9, 12, 16, 19, 24))]), (KOTO, [(G + k, i * 0.075, 0.6, 60) for i, k in enumerate((0, 4, 7, 9, 12))])], 1.6), -19)
    # —— 胡：锣鼓 + 唢呐一句 + 鞭炮 ——
    call = [(G + 7, 0.05, 0.16, 104), (G + 9, 0.21, 0.16, 104), (G + 12, 0.37, 0.32, 112), (G + 9, 0.70, 0.16, 100), (G + 12, 0.86, 0.16, 106), (G + 14, 1.02, 0.95, 116)]
    fan = synth([(SHANAI, call), (FIDDLE, [(p + 12 if p < G + 12 else p, a, d, v - 16) for p, a, d, v in call]), (YANGQIN, [(G + k, 0.05 + i * 0.08, 0.5, 96) for i, k in enumerate((0, 4, 7, 12, 16, 19, 24, 19, 16, 19, 24, 28))]), (TAIKO, [(48, 0, 0.6, 124), (50, 0.37, 0.4, 110), (48, 1.02, 1.0, 127)]), ("drum", [(76, 0.05 + i * 0.16, 0.1, 100) for i in range(6)] + [(49, 1.02, 1.6, 96)])], 2.8)
    out["ron"] = (fade(Mix(3.2).add(gongM, 0, 1.0).add(fan, 0.05, 1.0).add(fade(crack[: int(1.9 * SR)], 0.02, 0.8), 1.1, 0.26).b, 0.001, 0.8), -12.5)
    # —— 自摸：更热闹，大锣、鼓乐、长串鞭炮 ——
    out["zimo"] = (fade(Mix(4.6).add(gongL, 0, 1.0).add(gongM, 0.02, 0.8).add(fan, 0.05, 1.0).add(fade(drums, 0.05, 1.2), 0.9, 0.30).add(fade(crack, 0.02, 1.4), 0.85, 0.36).add(splash, 1.07, 0.8).b, 0.001, 1.2), -12)
    # —— 抢杠：镲 + 急扫弦 + 锣 ——
    out["robkong"] = (fade(Mix(2.8).add(splash, 0, 1.2).add(synth([(KOTO, [(G + 24 - i * 2 - (i % 2), i * 0.03, 0.6, 104) for i in range(10)]), (TAIKO, [(48, 0.32, 1.0, 126)])], 1.6), 0.02, 0.9).add(gongM, 0.34, 1.0).add(splash, 0.36, 0.7).b, 0.001, 0.8), -12.5)
    # —— 流局：木鱼慢慢下行 + 轻锣 ——
    out["draw_game"] = (fade(Mix(2.8).add(synth([(KOTO, [(G + 7, 0, 0.6, 84), (G + 4, 0.28, 0.6, 78), (G + 2, 0.56, 0.6, 74), (G, 0.84, 1.4, 78)]), ("drum", [(76, 0, 0.1, 84), (76, 0.28, 0.1, 76), (77, 0.56, 0.1, 84), (77, 0.84, 0.1, 90)])], 2.6)).add(gongL, 0.84, 0.35).b, 0.001, 1.0), -17)
    # —— 铜钱 ——
    coins = [load(435780, 0.17, 1.1), load(435780, 1.1, 2.0), load(154410, 0.45, 1.3), load(510735, 0.2, 1.2)]
    out["coin"] = (fade(coins[0], 0.001, 0.4), -20)
    m = Mix(1.7)
    for i in range(13): m.add(fade(rate(coins[i % 4], rng.uniform(0.92, 1.18)), 0.001, 0.3), 0.02 + i * 0.075 + rng.uniform(0, 0.03), rng.uniform(0.4, 0.8), rng.uniform(-0.6, 0.6))
    out["count"] = (fade(m.b, 0.001, 0.5), -19)
    # —— 界面 ——
    out["click"] = (Mix(0.24).add(load(878238), 0, 0.5).add(tile(0.35, 0.86, 0.5)).b, -21)
    out["turn"] = (synth([(CELESTA, [(G + 12, 0, 0.5, 80), (G + 19, 0.13, 0.8, 86)])], 1.1), -23)
    out["alert"] = (synth([(CELESTA, [(G + 19, 0, 0.3, 100), (G + 24, 0.12, 0.3, 104), (G + 28, 0.24, 0.8, 108)]), (YANGQIN, [(G + 7, 0, 0.3, 92), (G + 12, 0.12, 0.3, 96), (G + 16, 0.24, 0.8, 100)])], 1.3), -18)
    out["gift"] = (fade(Mix(3.4).add(norm(fade(load(108248, 0.35, 3.2), 0.01, 0.8), -15), 0).add(out["count"][0], 0.9, 0.5).b, 0.004, 0.6), -14)
    # —— 结算：赢的一段小曲，输的一句轻柔收尾 ——
    tune = [(7, 0, .5), (9, .5, .5), (12, 1, .5), (14, 1.5, .5), (16, 2, 1), (14, 3, .5), (16, 3.5, .5), (19, 4, 1.5), (16, 5.5, .5), (14, 6, .5), (12, 6.5, .5), (9, 7, .5), (14, 7.5, .5), (12, 8, 3)]; b = 0.235
    out["win"] = (fade(Mix(3.9).add(synth([(YANGQIN, [(G + p, a * b, d * b + 0.2, 104) for p, a, d in tune] + [(G + p + 12, a * b, d * b + 0.2, 70) for p, a, d in tune]), (FIDDLE, [(G + p, a * b, d * b, 96) for p, a, d in tune]), (73, [(G + p + 12, a * b, d * b, 78) for p, a, d in tune]), (45, [(G - 24 + p, i * b, 0.3, 96) for i, p in enumerate((0, 7, 12, 7, 5, 12, 7, 7, 0))]), ("drum", [(76 if i % 2 == 0 else 77, i * b / 1, 0.1, 96) for i in range(8)] + [(49, 8 * b, 1.5, 74), (54, 8 * b, 0.4, 80)])], 3.8)).b, 0.001, 0.8), -15.5)
    out["lose"] = (synth([(KOTO, [(G + 9, 0, 0.7, 76), (G + 7, 0.26, 0.7, 72), (G + 4, 0.52, 0.7, 70), (G + 7, 0.78, 1.4, 74), (G - 5, 0.78, 1.4, 60), (G, 0.82, 1.4, 60)])], 2.3), -20)
    # —— 雷 ——
    out["thunder1"] = (fade(filt(load(474604, 18.2, 25.5), "highpass", 45), 0.25, 3.0), -15); out["thunder2"] = (fade(filt(load(619052, 0.5, 6.4), "highpass", 45), 0.03, 2.6), -14)
    d = os.path.join(OUT, "sfx"); os.makedirs(d, exist_ok=True)
    for k, (x, db) in out.items():
        x = norm(x, db); subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", os.path.join(d, k + ".wav")], input=x.astype(np.float32).tobytes(), check=True)
    print(len(out), "sfx", {k: round(len(x) / SR, 2) for k, (x, _) in out.items()})


def loop(x, sec, cross=2.0):
    """首尾交叉淡化成无缝循环"""
    n, c = int(sec * SR), int(cross * SR); x = x[: n + c]; w = np.linspace(0, 1, c)[:, None]; y = x[:n].copy(); y[:c] = x[:c] * np.sqrt(w) + x[n:n + c] * np.sqrt(1 - w); return y


def amb():
    win, fall, drip = load(672695, 20, 48), load(532681), load(21190); tilex = lambda x, n: np.concatenate([x] * (n // len(x) + 1))[:n]
    n = int(26 * SR); brown = np.cumsum(rng.normal(size=(n, 2)), axis=0); brown = filt(brown - brown.mean(0), "bandpass", [90, 700]); brown /= np.abs(brown).max(); hiss = filt(rng.normal(size=(n, 2)), "bandpass", [1500, 9000]) * 0.05
    rms = lambda x: x / np.sqrt((x ** 2).mean())
    fl = lambda x, s=loop: s(x, 18 if len(x) < n else 22)
    beds = {
        "drizzle": loop(rms(filt(fall, "highpass", 250)), 18), "rain": loop(rms(win)[:n] + 0.55 * rms(np.concatenate([loop(fall, 18)] * 2)[:n]), 22),
        "heavy": loop(rms(win)[:n] + 0.9 * rms(tilex(loop(drip, 4.2, 1.0), n)) + 0.9 * rms(brown) + 0.7 * rms(hiss), 22),
        "birds": loop(filt(load(393699), "highpass", 350), 17.5), "crickets": loop(filt(load(167304), "highpass", 700), 22),
    }
    for k, x in beds.items():
        x = x / np.abs(x).max() * 0.8; p = os.path.join(OUT, f"amb_{k}.mp3")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "loudnorm=I=-26:TP=-6:LRA=7", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", p], input=x.astype(np.float32).tobytes(), check=True); print(k, round(len(x) / SR, 1), "s", os.path.getsize(p) // 1024, "KB")


if __name__ == "__main__":
    (amb if len(sys.argv) > 4 and sys.argv[4] == "amb" else build)()
