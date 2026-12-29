"""把人声和音效的小段 WAV 处理后拼成单个 MP3，并生成索引 src/audio/index.gen.json
用法：python3 pack_audio.py <人声目录> <音效与音乐目录>    依赖：numpy scipy ffmpeg
人声处理：去掉首尾空白、滤低频、略提清晰度、统一响度，方便听力下降的长辈听清楚。"""
import json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.signal import butter, sosfilt, iirpeak, lfilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "voice"))
from lines import VOICES  # noqa: E402

VDIR, ADIR = sys.argv[1], sys.argv[2]
OUT = os.path.join(ROOT, "public", "audio")


def read(p, sr, ch):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", str(ch), "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).astype(np.float64)


def mp3(x, sr, ch, rate):
    with tempfile.NamedTemporaryFile(suffix=".mp3") as f:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(sr), "-ac", str(ch), "-i", "-", "-c:a", "libmp3lame", "-b:a", rate, "-id3v2_version", "0", "-map_metadata", "-1", f.name], input=x.astype(np.float32).tobytes(), check=True)
        return open(f.name, "rb").read()


def speech(p):
    sr = 24000; x = read(p, sr, 1)[:, 0]
    x = sosfilt(butter(2, 95, "highpass", fs=sr, output="sos"), x)
    b, a = iirpeak(2900, 1.1, fs=sr); x = x + 0.32 * lfilter(b, a, x)  # 清晰度
    h = int(0.02 * sr); e = np.array([np.sqrt((x[i:i + h] ** 2).mean()) for i in range(0, len(x) - h, h)]); loud = np.percentile(e, 92)
    on = np.where(e > loud * 0.045)[0]; s, t = max(0, (on[0] - 1) * h), min(len(x), (on[-1] + 4) * h); x = x[s:t]
    act = e[e > loud * 0.25]; x = x * (10 ** (-18.5 / 20) / np.sqrt((act ** 2).mean()))
    lim = 0.84; over = np.abs(x) > lim * 0.7; y = x.copy(); y[over] = np.sign(x[over]) * (lim * 0.7 + lim * 0.3 * np.tanh((np.abs(x[over]) - lim * 0.7) / (lim * 0.3)))
    n, m = int(0.004 * sr), int(0.03 * sr); y[:n] *= np.linspace(0, 1, n); y[-m:] *= np.linspace(1, 0, m)
    return mp3(y, sr, 1, "56k"), len(y) / sr


def pack(items, path):
    pos, idx = 0, {}
    with open(path, "wb") as f:
        for k, (data, sec, text) in items:
            f.write(data); idx[k] = [pos, pos + len(data), round(sec, 2)] + ([text] if text else []); pos += len(data)
    return idx


def main():
    os.makedirs(OUT, exist_ok=True); voice, miss = {}, []
    with ThreadPoolExecutor(4) as ex:
        for v, lines in VOICES.items():
            have = [(k, t[1] if isinstance(t, tuple) else t) for k, t in lines.items() if os.path.exists(os.path.join(VDIR, v, k + ".wav"))]
            miss += [f"{v}/{k}" for k in lines if not os.path.exists(os.path.join(VDIR, v, k + ".wav"))]
            res = list(ex.map(lambda kt: speech(os.path.join(VDIR, v, kt[0] + ".wav")), have))
            voice[v] = pack([(k, (d, s, t)) for (k, t), (d, s) in zip(have, res)], os.path.join(OUT, f"{v}.mp3"))
        d = os.path.join(ADIR, "sfx"); names = sorted(f[:-4] for f in os.listdir(d) if f.endswith(".wav"))
        def one(n):
            x = read(os.path.join(d, n + ".wav"), 44100, 2); return mp3(x, 44100, 2, "128k"), len(x) / 44100, None
        sfx = pack(list(zip(names, ex.map(one, names))), os.path.join(OUT, "sfx.mp3"))
    for f in os.listdir(ADIR):
        if f.endswith(".mp3"):
            open(os.path.join(OUT, f), "wb").write(open(os.path.join(ADIR, f), "rb").read())
    json.dump({"voice": voice, "sfx": sfx}, open(os.path.join(ROOT, "src", "audio", "index.gen.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print({v: (len(d), round(sum(c[2] for c in d.values()), 1)) for v, d in voice.items()}, "sfx", len(sfx), "missing", miss)
    print({f: os.path.getsize(os.path.join(OUT, f)) // 1024 for f in sorted(os.listdir(OUT))}, "KB")


if __name__ == "__main__":
    main()
