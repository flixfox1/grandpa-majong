"""标题楷体子集化：python3 tools/subset_font.py <LXGWWenKaiTC-Bold.ttf>
只保留游戏里出现的字（简繁都有），改名为 Yueyun Title（遵守 OFL 的保留字体名规则）。依赖：fonttools brotli"""
import glob, os, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


def main(src: str) -> None:
    text = "".join(open(f, encoding="utf-8").read() for f in glob.glob(os.path.join(ROOT, "src", "**", "*.*"), recursive=True) if f.endswith((".ts", ".html")))
    chars = set(re.findall(r"[\u3400-\u9fff]", text)) | set("0123456789$+−-,.·！？：，。、（）“”…ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz %")
    font = TTFont(src); cmap = font.getBestCmap(); miss = sorted(c for c in chars if ord(c) not in cmap)
    opt = subset.Options(); opt.flavor = "woff2"; opt.layout_features = ["kern"]; opt.hinting = False; opt.name_IDs = ["*"]; opt.notdef_outline = True
    s = subset.Subsetter(opt); s.populate(text="".join(chars)); s.subset(font)
    for r in font["name"].names:
        if r.nameID in (1, 3, 4, 16):
            r.string = "Yueyun Title"
        elif r.nameID == 6:
            r.string = "YueyunTitle-Bold"
    out = os.path.join(ROOT, "public", "fonts", "title.woff2"); os.makedirs(os.path.dirname(out), exist_ok=True)
    font.flavor = "woff2"; font.save(out); print(len(chars), "chars,", os.path.getsize(out) // 1024, "KB, missing:", "".join(miss))


if __name__ == "__main__":
    main(sys.argv[1])
