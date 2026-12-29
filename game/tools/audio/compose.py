"""背景音乐：三首原创的广东音乐风格小曲，全部由本文件里的简谱生成。
用法：python3 compose.py <soundfont.sf2> <输出目录>    依赖：fluidsynth、ffmpeg、numpy
记谱：1-7 为音级，' 高八度，, 低八度；:n 表示 n 个八分音符；_ 表示十六分音符；0 为休止。"""
import os, random, struct, subprocess, sys, wave
import numpy as np

SCALE = [0, 2, 4, 5, 7, 9, 11]
YANGQIN, KOTO, SHAMISEN, FIDDLE, FLUTE, CELLO, PIZZ, CELESTA, STRINGS, NYLON = 15, 107, 106, 110, 73, 42, 45, 8, 48, 24


def parse(text: str) -> list[list[tuple[int | None, float]]]:
    bars = []
    for bar in text.split("|"):
        out = []
        for tok in bar.split():
            dur = 1.0
            if ":" in tok:
                tok, d = tok.split(":"); dur = float(d)
            if tok.endswith("_"):
                tok, dur = tok[:-1], dur * 0.5
            deg = int(tok[0]); octv = tok.count("'") - tok.count(",")
            out.append((None if deg == 0 else SCALE[deg - 1] + 12 * octv, dur))
        if out:
            total = sum(d for _, d in out)
            assert abs(total - 8) < 1e-6, (bar, total)
            bars.append(out)
    return bars


class Song:
    def __init__(self, bpm: float, key: int, seed: int, swing: float = 0.0):
        self.bpm, self.key, self.swing = bpm, key, swing
        self.ev: list[tuple[float, int, bytes]] = []
        self.rng = random.Random(seed)
        self.sec = 30.0 / bpm  # 一个八分音符

    def at(self, e: float) -> float:
        """八分音符位置 → 秒；swing 让后半拍略晚一点"""
        base = int(e // 2) * 2; f = e - base
        if self.swing and f > 0:
            f = f * (1 + self.swing) if f <= 1 else (1 + self.swing) + (f - 1) * (1 - self.swing)
        return (base + f) * self.sec

    def setup(self, ch: int, prog: int, vol: int, pan: int, rev: int = 60, cho: int = 10):
        self.ev.append((0, 0, bytes([0xC0 | ch, prog])))
        for cc, v in ((7, vol), (10, pan), (91, rev), (93, cho), (101, 0), (100, 0), (6, 12), (38, 0)):
            self.ev.append((0, 1, bytes([0xB0 | ch, cc, v])))

    def note(self, ch: int, pitch: int, e: float, dur: float, vel: float, gate: float = 0.92, jitter: float = 0.006, slide: float = 0.0, vib: int = 0):
        t = max(0.0, self.at(e) + self.rng.uniform(-jitter, jitter)); end = self.at(e + dur * gate)
        v = max(1, min(127, int(vel + self.rng.uniform(-4, 4))))
        if slide:  # 滑音：从旁边的音滑进来
            for i in range(9):
                b = int(8192 + slide / 12 * 8191 * (1 - i / 8) ** 1.4); self.ev.append((t + 0.009 * i, 2, bytes([0xE0 | ch, b & 127, b >> 7])))
        if vib:
            self.ev.append((t, 2, bytes([0xB0 | ch, 1, 0])))
            if end - t > 0.3:
                self.ev.append((t + 0.16, 2, bytes([0xB0 | ch, 1, vib])))
        self.ev.append((t, 4, bytes([0x90 | ch, pitch, v]))); self.ev.append((max(end, t + 0.05), 3, bytes([0x80 | ch, pitch, 0])))

    def save(self, path: str):
        tpq, us = 960, 500000  # 固定 120 BPM 的时间格，事件自己算好秒数
        track, last = bytearray(b"\x00\xff\x51\x03" + struct.pack(">I", us)[1:]), 0
        for t, _, msg in sorted(self.ev, key=lambda x: (x[0], x[1])):
            tick = int(round(t * 1e6 / us * tpq)); d = tick - last; last = tick
            buf = [d & 127]; d >>= 7
            while d:
                buf.insert(0, (d & 127) | 128); d >>= 7
            track += bytes(buf) + msg
        track += b"\x00\xff\x2f\x00"
        with open(path, "wb") as f:
            f.write(b"MThd" + struct.pack(">IHHH", 6, 0, 1, tpq) + b"MTrk" + struct.pack(">I", len(track)) + bytes(track))


CHORD = {"1": (0, 4, 7), "2": (2, 5, 9), "4": (5, 9, 12), "5": (7, 11, 14), "6": (9, 12, 16), "5s": (7, 12, 14)}


def melody(s: Song, bars, start: float, ch: int, octv: int, vel: float, style: str):
    """同一旋律，不同乐器各自加花 —— 广东音乐的支声复调"""
    e, prev = start, None
    for bi, bar in enumerate(bars):
        pos = 0.0
        for p, d in bar:
            if p is not None:
                n = s.key + p + 12 * octv; acc = 8 if pos % 4 == 0 else 3 if pos % 2 == 0 else -2
                if style == "gaohu":
                    sl = 0.0
                    if prev is not None and d >= 1:
                        sl = -1.6 if p > prev and pos % 2 == 0 else 1.2 if p < prev and pos % 4 == 0 and s.rng.random() < 0.6 else 0.0
                    s.note(ch, n, e, d, vel + acc, 0.97, slide=sl, vib=52 if d >= 2 else 0)
                elif style == "flute":
                    if d >= 2 and s.rng.random() < 0.7:  # 打音 / 颤音
                        up = n + (2 if (p % 12) in (0, 2, 7, 9) else 3)
                        s.note(ch, n, e, 0.25, vel + acc); s.note(ch, up, e + 0.25, 0.25, vel - 6); s.note(ch, n, e + 0.5, d - 0.5, vel + acc, 0.95, vib=30)
                    else:
                        s.note(ch, n, e, d, vel + acc, 0.93)
                elif style == "yangqin":
                    if d >= 2:  # 长音用八度轮竹填满
                        k = 0.0
                        while k < d - 1e-6:
                            s.note(ch, n + (12 if int(k * 2) % 2 else 0), e + k, 0.5, vel + acc - (0 if k == 0 else 14), 1.5); k += 0.5
                    elif d == 1 and pos % 2 == 0 and s.rng.random() < 0.4:
                        s.note(ch, n, e, 0.5, vel + acc, 1.4); s.note(ch, n, e + 0.5, 0.5, vel - 12, 1.4)
                    else:
                        s.note(ch, n, e, d, vel + acc, 1.5)
                elif style == "pluck":
                    if d >= 3:  # 轮指
                        k = 0.0
                        while k < d - 0.9:
                            s.note(ch, n, e + k, 0.25, vel - 10 + min(12, k * 5), 0.9); k += 0.25
                    else:
                        s.note(ch, n, e, d, vel + acc, 0.9)
                else:
                    s.note(ch, n, e, d, vel + acc, 1.2)
                prev = p
            e += d; pos += d


def chords(spec: str):
    return [b.split() for b in spec.split("|") if b.strip()]


def finish(mid: str, sf2: str, out: str, loop_sec: float, lufs: float):
    raw = out + ".wav"
    subprocess.run(["fluidsynth", "-ni", "-q", "-g", "0.55", "-r", "44100", "-R", "1", "-C", "1", "-o", "synth.reverb.room-size=0.55", "-o", "synth.reverb.width=0.8", "-o", "synth.reverb.level=0.55", "-F", raw, sf2, mid], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    with wave.open(raw) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2).astype(np.float32) / 32768
    n = int(loop_sec * 44100); a = np.concatenate([a, np.zeros((max(0, n + 44100 * 4 - len(a)), 2), np.float32)])
    body, tail = a[:n].copy(), a[n:n + 44100 * 4]
    body[: len(tail)] += tail * np.linspace(1, 0, len(tail))[:, None]  # 尾音叠回开头，循环处听不出接缝
    body /= max(1e-6, np.abs(body).max()) / 0.9
    with wave.open(raw, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes((np.clip(body, -1, 1) * 32767).astype(np.int16).tobytes())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw, "-af", f"highpass=f=50,equalizer=f=3200:t=q:w=1:g=-1.5,loudnorm=I={lufs}:TP=-1.5:LRA=9", "-ar", "44100", "-c:a", "libmp3lame", "-q:a", "5", "-map_metadata", "-1", out], check=True)
    os.remove(raw)


# —————————————————— 一、《茶楼朝早》：晴天、白天 ——————————————————
def day() -> tuple[Song, float]:
    A = parse("""5:2 6_ 5_ 3 5:2 1':2 | 2' 3'_ 2'_ 1' 6 5:4 | 3 5 6 1' 5_ 6_ 5 3:2 | 2 3_ 5_ 3 2 1:4 |
                 1 2 3 5 2_ 3_ 2 1 6, | 5,:2 6, 1 2:4 | 3 3_ 5_ 6 1' 2' 1'_ 6_ 5 3 | 2_ 3_ 5 2 3_ 2_ 1:4""")
    B = parse("""3':2 2'_ 3'_ 2' 1' 6 5:2 | 6 1'_ 6_ 5 3 5:4 | 6:2 5_ 6_ 5 3 2 1:2 | 2 3_ 2_ 1 6, 2:4 |
                 5 5_ 6_ 1' 2' 3'_ 5'_ 3' 2':2 | 1' 2'_ 1'_ 6 5 6:4 | 5 3 5_ 6_ 1' 6 5 3 2 | 1 2_ 3_ 2 6,_ 1_ 1:4""")
    C = parse("""1'_ 1'_ 1' 6_ 6_ 6 5_ 5_ 5 3_ 3_ 3 | 2_ 3_ 5 3_ 5_ 6 5:4 | 6_ 6_ 6 5_ 5_ 5 3_ 3_ 3 2_ 2_ 2 | 1_ 2_ 3 2_ 3_ 5 1:4 |
                 5,_ 6,_ 1 6,_ 1_ 2 1_ 2_ 3 2_ 3_ 5 | 3_ 5_ 6 5_ 6_ 1' 2':4 | 3'_ 2'_ 1' 2'_ 1'_ 6 1'_ 6_ 5 6_ 5_ 3 | 5_ 3_ 2 3_ 2_ 6, 1:4""")
    cA, cB, cC = chords("1 1|5 5|1 6|5 1|1 6|5 5|1 4|5 1"), chords("1 5|4 1|4 1|2 5|1 5|4 6|1 4|5 1"), chords("1 6|5 1|4 1|5 1|5 6|1 5|1 4|5 1")
    s = Song(126, 67, 7)  # G 调
    s.setup(0, YANGQIN, 96, 44); s.setup(1, FIDDLE, 84, 72, 70); s.setup(2, FLUTE, 80, 88, 74); s.setup(3, SHAMISEN, 66, 30, 50); s.setup(4, CELLO, 82, 60, 50); s.setup(5, PIZZ, 78, 64, 56); s.setup(6, YANGQIN, 72, 50); s.setup(9, 0, 74, 70, 50)
    form = [("I", None, chords("1 1|4 4|5 5|1 5")), ("A", A, cA), ("A2", A, cA), ("B", B, cB), ("A2", A, cA), ("C", C, cC), ("B2", B, cB), ("A3", A, cA), ("E", None, chords("1 4|5 5|1 1|1 1"))]
    e = 0.0
    for name, mel, ch in form:
        full = name in ("A2", "A3", "B2")
        if mel:
            if name == "C":
                melody(s, mel[:2] + [], e, 3, 0, 96, "pluck"); melody(s, mel[2:4], e + 16, 0, 0, 92, "yangqin"); melody(s, mel[4:6], e + 32, 3, 0, 96, "pluck"); melody(s, mel[6:8], e + 48, 0, 0, 94, "yangqin"); melody(s, mel[4:8], e + 32, 2, 1, 70, "flute")
            else:
                melody(s, mel, e, 0, 0, 84 if name != "A" else 92, "yangqin")
                if name != "A":
                    melody(s, mel, e, 1, 1 if name in ("A3",) else 0, 88, "gaohu")
                if name in ("B", "B2", "A3"):
                    melody(s, mel, e, 2, 0 if name == "A3" else 0, 74, "flute")
                if full:
                    melody(s, mel, e, 3, -1, 62, "pluck")
        for bi, pair in enumerate(ch):
            for hi, c in enumerate(pair):
                root = CHORD[c]; b0 = e + bi * 8 + hi * 4
                if name == "E" and bi >= 2:
                    if bi == 2 and hi == 0:
                        for k, iv in enumerate((0, 7, 12, 16, 19, 24)):
                            s.note(0, s.key - 12 + iv, b0 + k * 0.25, 6, 88 - k * 3, 1); s.note(6, s.key + iv, b0 + k * 0.25 + 0.12, 5, 60, 1)
                        s.note(4, s.key - 24, b0, 8, 84); s.note(9, 81, b0, 2, 60)
                    continue
                s.note(4, s.key - 24 + root[0] - (12 if root[0] > 7 else 0), b0, 1.6, 88); s.note(4, s.key - 24 + root[2] - 12, b0 + 2, 1.4, 70)
                for k in range(4):
                    pat = [root[1], root[2], root[1] + 0, root[2]][k]
                    if k % 2 == 1:
                        s.note(5, s.key - 12 + pat, b0 + k, 0.8, 62); s.note(5, s.key - 12 + root[0] + 12, b0 + k, 0.8, 54)
                    if name not in ("A",):
                        s.note(6, s.key - 12 + (root[0] if k % 2 == 0 else pat), b0 + k, 0.9, 52 if k % 2 else 60, 1.2)
                if name in ("I", "C"):
                    for k in range(8):
                        s.note(6, s.key + root[k % 3] - (0 if k % 4 else 12), b0 + k * 0.5, 0.5, 56 + (10 if k % 4 == 0 else 0), 1.3)
            for k, (n, v) in enumerate([(76, 86), (77, 44), (77, 62), (77, 44), (76, 78), (77, 44), (77, 62), (77, 50)]):
                if name != "E" or bi < 2:
                    s.note(9, n, e + bi * 8 + k, 0.5, v - (14 if name == "I" else 0))
            if name not in ("I", "A", "E"):
                for k in (2, 6):
                    s.note(9, 54, e + bi * 8 + k, 0.5, 42)
            if bi % 4 == 3 and name != "E":
                for k, n in enumerate((76, 76, 77, 76)):
                    s.note(9, n, e + bi * 8 + 6 + k * 0.5, 0.4, 74 + k * 6)
            if bi == 0 and name != "I":
                s.note(9, 55, e, 2, 48); s.note(9, 81, e, 2, 52)
        e += len(ch) * 8
    return s, s.at(e)


# —————————————————— 二、《檐前细雨》：阴雨天 ——————————————————
def rain() -> tuple[Song, float]:
    A = parse("""3:4 5:2 6 5 | 3 2_ 3_ 1:2 2:4 | 3:3 5 6:2 1' 6 | 5:6 0:2 | 6:4 1':2 6 5 | 3 5_ 3_ 2:2 1:4 | 2:2 3 5 2 1 6,:2 | 1:6 0:2""")
    B = parse("""5:2 5_ 6_ 5 3:2 2 3 | 5 6_ 5_ 3 2 1:4 | 6,:2 1 2 3:2 5 3 | 2:6 0:2 | 1':2 1'_ 2'_ 1' 6:2 5 6 | 1' 6_ 5_ 3 5 6:4 | 5 3 2 3 5 6_ 5_ 3 2 | 1:6 0:2""")
    cA, cB = chords("1 1|6 5|1 4|5 5|4 6|1 1|2 5|1 1"), chords("1 1|1 6|6 1|5 5|4 4|6 4|1 5|1 1")
    s = Song(108, 62, 21)  # D 调
    s.setup(0, KOTO, 92, 46, 72); s.setup(1, FLUTE, 88, 78, 80); s.setup(2, SHAMISEN, 72, 36, 60); s.setup(3, CELESTA, 62, 96, 84); s.setup(4, CELLO, 78, 60, 54); s.setup(5, PIZZ, 76, 64, 60); s.setup(6, FIDDLE, 70, 86, 78); s.setup(9, 0, 62, 70, 60)
    pent = [0, 2, 4, 7, 9]
    e = 0.0
    for name, mel, ch in [("I", None, chords("1 1|4 5|6 4|5 5")), ("A", A, cA), ("A2", A, cA), ("B", B, cB), ("A3", A, cA), ("B2", B, cB), ("A2", A, cA), ("E", None, chords("4 5|1 1|1 1|1 1"))]:
        if mel:
            melody(s, mel, e, 1, 1, 80, "flute")
            if name in ("A2", "B2", "A3"):
                melody(s, mel, e, 2, 0, 74, "pluck")
            if name in ("B", "B2", "A3"):
                melody(s, mel, e, 6, 0, 74, "gaohu")
        for bi, pair in enumerate(ch):
            for hi, c in enumerate(pair):
                r = CHORD[c]; b0 = e + bi * 8 + hi * 4
                if name == "E" and bi >= 1:
                    if bi == 1 and hi == 0:
                        for k, iv in enumerate((-12, -5, 0, 4, 7, 12, 16)):
                            s.note(0, s.key + iv, b0 + k * 0.3, 8, 86 - k * 4, 1)
                        s.note(4, s.key - 24, b0, 8, 74); s.note(9, 81, b0, 2, 50)
                    continue
                arp = [r[0] - 12, r[2] - 12, r[0], r[1], r[2], r[1], r[0], r[2] - 12]
                for k, iv in enumerate(arp):  # 古筝分解和弦
                    s.note(0, s.key + iv, b0 + k * 0.5, 0.5, 74 if k == 0 else 58, 3.0)
                s.note(4, s.key - 24 + r[0] - (12 if r[0] > 7 else 0), b0, 3.4, 76)
                s.note(5, s.key - 12 + r[2], b0 + 2, 0.7, 60)
                for k in range(8):  # 雨点：高处零零落落的钟琴
                    if s.rng.random() < (0.4 if name != "I" else 0.6):
                        s.note(3, s.key + 24 + s.rng.choice(pent), b0 + k * 0.5, 0.5, s.rng.uniform(34, 62), 2)
            if name != "E":
                for k, (n, v) in enumerate([(77, 60), (76, 0), (76, 46), (77, 34), (77, 52), (76, 0), (76, 50), (76, 36)]):
                    if v:
                        s.note(9, n, e + bi * 8 + k, 0.5, v)
                if name != "I" and bi % 2 == 1:
                    s.note(9, 81, e + bi * 8 + 4, 1, 34)
        e += len(ch) * 8
    return s, s.at(e)


# —————————————————— 三、《荷塘月上》：夜晚 ——————————————————
def night() -> tuple[Song, float]:
    A = parse("""5,:2 1 2 3:4 | 2 3_ 2_ 1 6, 5,:4 | 5,:2 1 2 3:2 5:2 | 2:6 0:2 | 3:2 5 3 6:3 5 | 3 5_ 3_ 2 1 6,:4 | 5,:2 6, 1 2:2 3 2 | 1:6 0:2""")
    B = parse("""5:3 6 5:2 3:2 | 5 6_ 1'_ 6 5 5:4 | 6:3 1' 6:2 5:2 | 3 5 3 2 3:4 | 5:3 6 1':2 6:2 | 5 3_ 5_ 6 5 3:4 | 2:2 3 5 2 3_ 2_ 1 6, | 1:6 0:2""")
    cA, cB = chords("1 1|5 5|1 6|5 5|1 4|1 6|4 5|1 1"), chords("1 6|4 1|4 6|1 1|1 4|1 6|2 5|1 1")
    s = Song(100, 65, 33, swing=0.14)  # F 调，略带摇摆
    s.setup(0, NYLON, 84, 42, 66); s.setup(1, FIDDLE, 82, 76, 82); s.setup(2, YANGQIN, 78, 50, 70); s.setup(3, CELESTA, 58, 98, 86); s.setup(4, CELLO, 82, 62, 52); s.setup(5, PIZZ, 74, 66, 58); s.setup(6, FLUTE, 72, 88, 84); s.setup(7, STRINGS, 44, 64, 80); s.setup(9, 0, 60, 70, 60)
    e = 0.0
    for name, mel, ch in [("I", None, chords("1 6|4 5|1 6|4 5")), ("A", A, cA), ("A2", A, cA), ("B", B, cB), ("A2", A, cA), ("B2", B, cB), ("A3", A, cA), ("E", None, chords("4 5|1 1|1 1|1 1"))]:
        if mel:
            if name == "A":
                melody(s, mel, e, 2, 0, 80, "yangqin")
            else:
                melody(s, mel, e, 1, 1 if name[0] == "A" else 0, 84, "gaohu")
            if name in ("A2", "B2"):
                melody(s, mel, e, 2, 0, 66, "yangqin")
            if name in ("B2", "A3"):
                melody(s, mel, e, 6, 1 if name == "A3" else 0, 62, "flute")
        for bi, pair in enumerate(ch):
            for hi, c in enumerate(pair):
                r = CHORD[c]; b0 = e + bi * 8 + hi * 4
                if name == "E" and bi >= 1:
                    if bi == 1 and hi == 0:
                        for k, iv in enumerate((-12, -5, 0, 4, 9, 12)):
                            s.note(0, s.key + iv, b0 + k * 0.35, 8, 80 - k * 4, 1); s.note(3, s.key + 12 + iv, b0 + 1 + k * 0.5, 2, 40, 2)
                        s.note(4, s.key - 24, b0, 8, 74)
                    continue
                s.note(4, s.key - 24 + r[0] - (12 if r[0] > 7 else 0), b0, 1.8, 82); s.note(4, s.key - 24 + r[2] - 12, b0 + 3, 0.9, 62)
                for k, iv in enumerate((None, r[1], r[2], r[0] + 12)):
                    if iv is not None:
                        s.note(0, s.key - 12 + iv, b0 + k, 0.9, 60, 1.4)
                s.note(0, s.key - 12 + r[0], b0, 1.5, 66)
                for iv in r:
                    s.note(7, s.key - 12 + iv, b0, 4, 44, 1.0)
                if s.rng.random() < 0.55:
                    s.note(3, s.key + 12 + s.rng.choice(r), b0 + s.rng.choice((1, 2.5, 3)), 1, 42, 2)
            if name != "E":
                for k, (n, v) in enumerate([(77, 52), (0, 0), (76, 44), (76, 26), (77, 46), (0, 0), (76, 48), (77, 28)]):
                    if v:
                        s.note(9, n, e + bi * 8 + k, 0.5, v)
        e += len(ch) * 8
    return s, s.at(e)


if __name__ == "__main__":
    sf2, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    for name, fn, lufs in (("day", day, -18), ("rain", rain, -19.5), ("night", night, -19.5)):
        if len(sys.argv) > 3 and name not in sys.argv[3:]:
            continue
        song, sec = fn(); mid = os.path.join(out, f"bgm_{name}.mid"); song.save(mid); mp3 = os.path.join(out, f"bgm_{name}.mp3"); finish(mid, sf2, mp3, sec, lufs); os.remove(mid)
        print(name, f"{sec:.1f}s", os.path.getsize(mp3) // 1024, "KB", len(song.ev), "events")
