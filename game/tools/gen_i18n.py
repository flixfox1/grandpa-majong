"""从源码里收集全部简体界面文字，生成繁体（香港用字）对照表和字幕用的繁→简字表。
用法：python3 tools/gen_i18n.py     依赖：opencc-python-reimplemented"""
import glob, json, os, re, sys
from opencc import OpenCC

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "voice"))
import lines  # noqa: E402

CJK = re.compile(r"[\u3400-\u9fff]")
LIT = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"")
WORDS = [("臺", "台"), ("胡", "糊"), ("杠", "槓"), ("槓上", "槓上"), ("賬", "賬"), ("裏", "裏"), ("鳥", "鳥"), ("麻將", "麻雀"), ("打牌", "打牌"), ("幺", "么"), ("放炮", "出銃"), ("設置", "設定")]
EXACT = {
    "吃": "上", "粤语把“吃”叫做“上”": "普通話叫做“吃”", "提醒吃牌": "提醒上牌", "没有吃、碰、明杠过": "沒有上、碰、明槓過", "吃碰胡都用{name}的声音": "上碰糊都用{name}的聲音", "只有左手边那家打出的牌，才可以吃": "只有左手邊那家打出的牌，才可以上",
    "胡": "糊", "发财": "發財", "鸡胡": "雞糊", "番子": "番子", "天胡": "天糊", "地胡": "地糊", "人胡": "人糊", "选一张台": "選一張枱", "换台": "換枱", "正在开台，请稍等…": "正在開枱，請稍等…",
    "街坊台": "街坊枱", "茶楼台": "茶樓枱", "豪客台": "豪客枱", "桌布颜色": "枱布顏色", "现在这张": "現在這張", "简体": "简体", "繁體": "繁體", "一台花": "一台花", "上一页": "上一頁",
    "琼琼": "琼琼",  # 名字就是这样写，繁体界面也不转成“瓊瓊”
}


def main() -> None:
    cc = OpenCC("s2hk"); back = OpenCC("t2s"); keys: set[str] = set()
    for f in sorted(glob.glob(os.path.join(ROOT, "src", "**", "*.ts"), recursive=True)):
        if f.endswith(("i18n.gen.ts", "lab.ts")):
            continue
        for ln in open(f, encoding="utf-8"):
            code = re.sub(r"(^|\s)//.*$", "", ln) if "'" not in ln.split("//")[0][-40:] else ln
            if code.lstrip().startswith(("*", "/*", "//")):
                continue
            for m in LIT.finditer(code):
                s = m.group(1) if m.group(1) is not None else m.group(2)
                if CJK.search(s) and "<" not in s and "Yueyun Title" not in s:
                    keys.add(s.replace("\\n", "\n").replace("\\'", "'"))
    # 单字数字牌名由程序拼接，逐个登记
    for c in "东南西北庄圈剩牌一二三四五六七八九":
        keys.add(c)
    sys.path.insert(0, ROOT)
    for t in range(27):
        keys.add("一二三四五六七八九"[t % 9] + "万筒索"[t // 9])
    tc = {}
    for k in sorted(keys):
        v = EXACT.get(k)
        if v is None:
            v = cc.convert(k)
            for a, b in WORDS:
                v = v.replace(a, b)
        if v != k:
            tc[k] = v
    chars = {c for d in lines.VOICES.values() for v in d.values() for c in (v[1] if isinstance(v, tuple) else v) if CJK.match(c)}
    t2s = {c: back.convert(c) for c in sorted(chars) if back.convert(c) != c}
    t2s["枱"] = "台"
    for c in "喎嗰餸":  # 这几个字的简体很少见，照用原字更好认
        t2s.pop(c, None)
    out = os.path.join(ROOT, "src", "ui", "i18n.gen.ts")
    with open(out, "w", encoding="utf-8") as w:
        w.write("// 由 tools/gen_i18n.py 生成，请勿手改\n")
        w.write("export const TC: Record<string, string> = " + json.dumps(tc, ensure_ascii=False, indent=1) + ";\n")
        w.write("export const T2S: Record<string, string> = " + json.dumps(t2s, ensure_ascii=False) + ";\n")
    print(len(keys), "strings,", len(tc), "differ;", len(t2s), "chars t2s")


if __name__ == "__main__":
    main()
