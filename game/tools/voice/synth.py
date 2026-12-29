"""批量生成粤语配音（离线、CPU 即可）。
用法：python synth.py <pica 模型目录> <参考音目录> <输出目录> <声线,…>
每条台词生成若干次，用 SenseVoice 粤语识别转成粤拼后与原文对比，自动留最好的一条。"""
import json, os, re, sys, time
from difflib import SequenceMatcher
import numpy as np, soundfile as sf, torch
import opencc, ToJyutping
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lines import VOICES
from qwen_tts import Qwen3TTSModel

MODEL, REFS, OUT, WHICH = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(",")
ONLY = set(sys.argv[5].split(",")) if len(sys.argv) > 5 else None
MAX_TAKES = int(os.environ.get("TAKES", "5"))
SEED = int(os.environ.get("SEED", "0"))  # 补录时换一个数，避免和上次抽到同样的结果
torch.set_num_threads(int(os.environ.get("THREADS", "3")))
sys.path.insert(0, os.environ["ASR_DIR"])
from asr import rec
from scipy.signal import resample_poly

S2T = opencc.OpenCC("s2hk")
KW = dict(language="auto", non_streaming_mode=True, temperature=0.9, top_k=50, top_p=1.0, repetition_penalty=1.05,
          subtalker_dosample=True, subtalker_temperature=0.38, subtalker_top_p=0.8, subtalker_top_k=15)

def tagged(t):
    """{sik6 wu2} → 模型用的粤拼标签"""
    return re.sub(r"\{([^}]+)\}", lambda m: "<|phon_start|>" + " ".join(f"{s[:-1]}<|t{s[-1]}|>" for s in m[1].split()) + "<|phon_end|>", t)

FIX = {"坎": "ham2"}  # 注音表里读错的字
def jyut(t, tones=True):
    parts, out = re.split(r"(\{[^}]+\})", t), []
    for p in parts:
        if p.startswith("{"): out += p[1:-1].split()
        else: out += [FIX.get(c, j) for c, j in ToJyutping.get_jyutping_list(re.sub(r"[^\u4e00-\u9fff]", "", p)) if j]
    out = [x for s in out for x in s.split()]
    return out if tones else [x.rstrip("123456") for x in out]

def sim(want, got):
    a, b = jyut(want), jyut(S2T.convert(got))
    if not b: return 0.0
    na, nb = [x.rstrip("123456") for x in a], [x.rstrip("123456") for x in b]
    ini = lambda l: [x[-2:] for x in l]
    return 0.6 * SequenceMatcher(None, na, nb).ratio() + 0.2 * SequenceMatcher(None, a, b).ratio() + 0.2 * SequenceMatcher(None, ini(na), ini(nb)).ratio()

def trim(w, sr):
    n = int(sr * .01); e = np.array([np.sqrt(np.mean(w[i:i+n] ** 2)) for i in range(0, max(1, len(w) - n), n)])
    on = np.where(e > max(e.max() * 0.03, 1e-3))[0]
    if len(on) == 0: return w[:1]
    return w[max(0, (on[0] - 3) * n): min(len(w), (on[-1] + 9) * n)]

def gap(w, sr):
    """最长的句中停顿（秒），用来排除卡壳的录音"""
    n = int(sr * .02); e = np.array([np.sqrt(np.mean(w[i:i+n] ** 2)) for i in range(0, max(1, len(w) - n), n)])
    q, best, cur = e < e.max() * 0.03, 0, 0
    for x in q:
        cur = cur + 1 if x else 0; best = max(best, cur)
    return best * .02

def asr(w, sr):
    x = resample_poly(np.concatenate([np.zeros(sr // 4), w, np.zeros(sr // 4)]), 2, 3).astype(np.float32)
    s = rec.create_stream(); s.accept_waveform(16000, x); rec.decode_stream(s); return s.result.text

REF = json.load(open(os.path.join(REFS, "refs.json"), encoding="utf8"))
tts = Qwen3TTSModel.from_pretrained(MODEL, dtype=torch.bfloat16, device_map="cpu")
for v in WHICH:
    d = os.path.join(OUT, v); os.makedirs(d, exist_ok=True); idx = os.path.join(d, "best.json")
    best = json.load(open(idx, encoding="utf8")) if os.path.exists(idx) else {}
    prompt = tts.create_voice_clone_prompt(ref_audio=os.path.join(REFS, REF[v]["wav"]), ref_text=REF[v]["text"], x_vector_only_mode=False)
    items = {k: (t if isinstance(t, tuple) else (t, t)) for k, t in VOICES[v].items() if ONLY is None or k in ONLY}
    n = lambda k: len(jyut(items[k][0]))
    ok = lambda k: k in best and (best[k]["score"] >= (0.80 if n(k) > 3 else 0.93) or best[k]["takes"] >= MAX_TAKES) and best[k]["takes"] >= (2 if n(k) <= 3 else 1)
    rnd = 0
    while True:
        todo = sorted([k for k in items if not ok(k)], key=n)
        if not todo or rnd >= MAX_TAKES: break
        for i in range(0, len(todo), 8):
            ks = todo[i:i+8]; t0 = time.time(); torch.manual_seed(SEED + 1000 * rnd + i + 7)
            say = lambda t: tagged(t) if rnd % 2 == 0 or len(jyut(t)) > 3 else tagged("{" + " ".join(jyut(t)) + "}")  # 短词轮流用汉字和粤拼两种写法
            ws, sr = tts.generate_voice_clone(text=[say(items[k][0]) for k in ks], voice_clone_prompt=prompt,
                                              max_new_tokens=int(18 + 12.5 * .42 * max(n(k) for k in ks)) + 12, **KW)
            tot = 0
            for k, w in zip(ks, ws):
                w = trim(np.asarray(w, dtype=np.float32), sr); dur = len(w) / sr; tot += dur; got = asr(w, sr) if dur > .12 else ""
                s = sim(items[k][0], got); per = dur / max(1, n(k)); g = gap(w, sr)
                pen = (0.3 if per < .13 or per > (.75 if n(k) <= 3 else .42) else 0) + (0.2 if g > .55 else 0) + (.15 if np.abs(w).max() < .08 else 0)
                sc = round(s - pen, 3); b = best.get(k, {"score": -1, "takes": 0}); b["takes"] += 1
                if sc > b["score"]:
                    sf.write(os.path.join(d, k + ".wav"), w, sr); b.update(score=sc, asr=got, dur=round(dur, 2), gap=round(g, 2), text=items[k][1])
                best[k] = b
            json.dump(best, open(idx, "w", encoding="utf8"), ensure_ascii=False, indent=0)
            print(v, "round", rnd, f"{min(i+8,len(todo))}/{len(todo)}", f"{tot:.1f}s audio in {time.time()-t0:.0f}s", flush=True)
        rnd += 1
    low = {k: (b["score"], b["asr"], b["text"]) for k, b in best.items() if b["score"] < .8}
    print(v, "FINISHED", len(best), "low:", json.dumps(low, ensure_ascii=False), flush=True)
print("ALL_DONE", flush=True)
