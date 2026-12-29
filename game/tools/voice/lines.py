"""粤语台词总表。key 同时是游戏里播放语音用的名字。
值可以是字符串，或 (送进语音合成的写法, 字幕写法)；{粤拼} 用来锁定容易读错的字。"""

NUM = "一二三四五六七八九"
TILES = {}
for i, n in enumerate(NUM):
    TILES[f"t{i}"] = n + "萬"
    TILES[f"t{i+9}"] = n + "筒"
    TILES[f"t{i+18}"] = n + "索"
for i, n in enumerate(["東風", "南風", "西風", "北風", "紅中", "發財", "白板"]):
    TILES[f"t{27+i}"] = n

CALLS = {
    "chi": ("{soeng5}！", "上！"),
    "pong": ("{pung3}！", "碰！"),
    "kong": ("{gong3}！", "槓！"),
    "hu": ("{sik6 wu2}！", "食糊！"),
    "zimo": ("{zi6 mo1}！", "自摸！"),
    "flower": "補花！",
}


def cn(n: int) -> str:
    """粤语口语读数：160 → 一百六十"""
    d = "零一二三四五六七八九"
    if n >= 10000:
        a, b = divmod(n, 10000)
        s = cn(a) + "萬"
        if b:
            s += ("零" if b < 1000 else "") + cn(b)
        return s
    out, zero, started = "", False, False
    for u, name in ((1000, "千"), (100, "百"), (10, "十"), (1, "")):
        q, n = divmod(n, u)
        if q:
            if zero:
                out += "零"
            if u == 10 and q == 1 and not started:
                out += "十"
            else:
                out += d[q] + name
            started, zero = True, False
        elif started and n:
            zero = True
    return out


AMOUNTS = sorted({b * 2 ** f for b in (20, 100, 500) for f in range(11)}
                 | {b * 2 ** f * 3 // 2 for b in (20, 100, 500) for f in range(1, 11)})

NARR = {
    # —— 问候：时段 ——
    "hi_morning": "早晨！飲咗茶未呀？坐低打返幾圈麻雀啦。",
    "hi_noon": "你好呀！食飽飯，不如打返幾圈，醒醒神。",
    "hi_afternoon": "下晝好！得閒坐低，慢慢打返幾圈啦。",
    "hi_evening": "夜晚好！食咗飯未呀？嚟打返幾圈，輕鬆下。",
    "hi_night": "夜喇，打多一陣，就要早啲休息喇。",
    "hi_back": "歡迎返嚟！上次嗰鋪未打完，我哋繼續啦。",
    # —— 天气 ——
    "wx_clear": "今日出太陽，天氣真係好。",
    "wx_clear_night": "今晚天色好靚，望到月亮喇。",
    "wx_cloud": "今日多雲，幾涼爽。",
    "wx_overcast": "今日天陰陰，坐喺屋企打麻雀最好。",
    "wx_fog": "出面好大霧，出街要小心呀。",
    "wx_rain": "出面落緊雨，留喺屋企打麻雀最好。",
    "wx_heavy": "出面落緊大雨，記得閂好窗呀。",
    "wx_thunder": "出面行雷閃電，唔好出街喇。",
    "wx_snow": "出面落緊雪，著多件衫呀。",
    "wx_hot": "今日好熱，記得飲多啲水。",
    "wx_cold": "今日有啲凍，著多件衫呀。",
    # —— 牌局流程 ——
    "start": "開枱喇！祝你好手氣！",
    "dealer_you": "今鋪你做莊，請先打一隻牌。",
    "your_turn": "輪到你喇，請打一隻牌。",
    "take_time": "慢慢諗，唔使急。",
    # —— 第一次打开：问城市 ——
    "ask_city": "想唔想入面嘅天氣，同你嗰度一樣呀？撳紅色嗰個掣，我就幫你搵。",
    "city_ok": "搵到喇，天氣跟返你嗰度。",
    "city_fail": "暫時搵唔到，你自己揀返個城市啦。",
    "wind_e": "東風圈。", "wind_s": "南風圈。", "wind_w": "西風圈。", "wind_n": "北風圈。",
    "can_chi": ("可以{soeng5}牌，要唔要呀？", "可以上牌，要唔要呀？"),
    "can_pong": ("可以{pung3}，要唔要呀？", "可以碰，要唔要呀？"),
    "can_kong": ("可以{gong3}，要唔要呀？", "可以槓，要唔要呀？"),
    "can_hu": ("有得{sik6 wu2}喇！", "有得食糊喇！"),
    "can_zimo": ("{zi6 mo1}喇！快啲撳食糊啦！", "自摸喇！快啲撳食糊啦！"),
    "tenpai": ("你{giu3 wu2}喇！等緊：", "你叫糊喇！等緊："),
    "hint": "可以考慮打：",
    "own_flower": "正花，加一番！",
    "undo": "好，返轉頭，再諗過。",
    "last_tiles": "就嚟摸完牌喇。",
    # —— 结果 ——
    "win_1": ("恭喜你，{sik6 wu2}喇！", "恭喜你，食糊喇！"),
    "win_2": "好嘢！呢鋪打得靚！",
    "win_zimo": ("好嘢！{zi6 mo1}！", "好嘢！自摸！"),
    "win_big": "嘩！大牌呀！真係好犀利！",
    "lose_1": "唔緊要，下鋪再嚟過。",
    "lose_2": "唔使灰心，手氣好快返嚟。",
    "lose_3": "差少少啫，下鋪贏返佢！",
    "draw": "流局，冇輸冇贏，再嚟一鋪。",
    "streak_2": "連贏兩鋪，手氣好旺呀！",
    "streak_3": "連贏三鋪，擋都擋唔住！",
    "gift": "財神到！送封利是畀你，繼續開心打牌！",
    # —— 关怀 ——
    "rest": "你已經玩咗成個鐘頭喇，起身行下，飲啖水先啦。",
    "bye": "多謝你嚟玩，得閒再嚟啦，拜拜！",
    "paused": "停一停先，休息一陣。",
    "resume": "返嚟喇，繼續打牌。",
    # —— 界面 ——
    "ui_start": "開始對局。",
    "ui_easy": "輕鬆場，慢慢打。",
    "ui_saved": "銀包入面嘅錢，幫你記好晒喇。",
    # —— 教学 ——
    "teach_1": "歡迎嚟學打麻雀！好簡單㗎，聽我慢慢講。",
    "teach_2": "每人手上有十三隻牌。輪到你嗰陣，摸一隻，再打一隻。",
    "teach_3": "三隻一樣嘅，叫做刻子。三隻連住嘅，叫做順子。",
    "teach_4": ("砌齊四組牌，再加一對，就可以{sik6 wu2}喇！", "砌齊四組牌，再加一對，就可以食糊喇！"),
    "teach_5": ("人哋打出嚟嘅牌，你有一對，就可以{pung3}。", "人哋打出嚟嘅牌，你有一對，就可以碰。"),
    "teach_6": ("上家打出嚟嘅牌，啱你砌順子，就可以{soeng5}。", "上家打出嚟嘅牌，啱你砌順子，就可以上。"),
    "teach_7": "想打邊隻牌，就點一下。隻牌會升高，再點多一下，就打出去。",
    "teach_8": "唔知打邊隻好？撳下提示，我會教你。",
    "teach_9": "番數越多，贏得越多錢。準備好未？開枱啦！",
}

FANS = {
    "jihu": "雞糊", "pinghu": "平糊", "menqing": "門前清", "zimo": ("{zi6 mo1}", "自摸"), "noFlower": "無花",
    "seatFlower": "正花", "oneSetFlower": "一台花", "eightFlowers": "八仙過海", "sanyuan": "番子",
    "roundWind": "圈風", "seatWind": "門風", "duiduihu": "對對糊", "hunyise": "混一色",
    "huayaojiu": ("花{jiu1}九", "花么九"), "xiaosanyuan": "小三元", "xiaosixi": "小四喜", "qingyise": "清一色",
    "dasanyuan": "大三元", "kankanhu": ("{ham2 ham2}糊", "坎坎糊"), "ziyise": "字一色", "qingyaojiu": ("清{jiu1}九", "清么九"),
    "jiulianbaodeng": "九子連環", "renhu": "人糊", "tianhu": "天糊", "dihu": "地糊", "dasixi": "大四喜",
    "shibaluohan": "十八羅漢", "shisanyao": ("十三{jiu1}", "十三么"), "gangshangkaihua": ("{gong3}上開花", "槓上開花"),
    "qianggang": ("搶{gong3}", "搶槓"), "haidi": "海底撈月",
}
NARR.update({"fan_" + k: ((v[0] + "。", v[1]) if isinstance(v, tuple) else (v + "。", v)) for k, v in FANS.items()})
for n in range(1, 14):
    NARR[f"f{n}"] = (cn(n) + "番！", cn(n) + "番！")
NARR["f_max"] = ("爆棚喇！", "爆棚喇！")
for a in AMOUNTS:
    s = cn(a)
    NARR[f"won_{a}"] = (f"贏咗{s}蚊！", f"贏咗{s}蚊！")

FUK = {
    # 这几句用通用写法录不清楚，单独换了写法
    "t25": ("八索！", "八索"),
    "greet": "嚟啦嚟啦，我等咗你好耐喇！今日打幾圈呀？",
    "win_1": ("哈哈，多謝晒！我{sik6 wu2}喇！", "哈哈，多謝晒！我食糊喇！"),
    "win_2": "薑都係老嘅辣呀！",
    "dealin": "哎呀，打錯咗添！",
    "praise_1": "嘩，你好犀利喎，老友！",
    "praise_2": "恭喜恭喜！等陣請飲茶呀！",
    "draw": "冇人食糊，再嚟再嚟！",
    "chat_1": "今日啲蝦餃好新鮮，食多兩粒。",
    "chat_2": "慢慢打，唔使急，我飲啖茶先。",
    "chat_3": "呢手牌，有啲意思喎。",
    "think": "等我諗下先……",
}
CHOI = {
    # 这几句用通用写法录不清楚，单独换了写法
    "kong": "開槓！",
    "greet": "哎呀，又見到你喇！今日我手風好順，你小心啲呀！",
    "win_1": ("{sik6 wu2}！哈哈，今晚加餸喇！", "食糊！哈哈，今晚加餸喇！"),
    "win_2": "好彩好彩，名都叫阿彩啦！",
    "dealin": "哎呀，真係激死我！",
    "praise_1": "你今日好好彩喎！",
    "praise_2": "嘩，咁大鋪，好勁呀你！",
    "draw": "哎呀，嘥晒我手好牌！",
    "chat_1": "我檔口今日啲花好靚㗎，陣間送枝畀你。",
    "chat_2": "快啲啦福伯，等到我頸都長。",
    "chat_3": "嗱，唔好偷睇我啲牌呀！",
    "think": "打邊隻好呢？",
}
MING = {
    # 这几句用通用写法录不清楚，单独换了写法
    "t18": ("一索！", "一索"), "t26": ("九朔。", "九索"), "chi": ("{soeng5} 呀！", "上呀！"), "kong": ("{gong3} 呀！", "槓呀！"), "t23": ("六索！", "六索"),
    "greet": "你好呀！今日我嚟陪你打麻雀，請多多指教！",
    "win_1": ("唔好意思呀，我{sik6 wu2}喇！", "唔好意思呀，我食糊喇！"),
    "win_2": "嘻嘻，我都識打㗎！",
    "dealin": "唉，我要再學下先得。",
    "praise_1": "嘩，好勁呀！教下我啦！",
    "praise_2": "恭喜你呀！真係寶刀未老！",
    "draw": "冇人糊，下鋪再努力！",
    "chat_1": "記得飲水呀，坐耐咗要郁下。",
    "chat_2": "福伯，你又偷食燒賣呀？",
    "chat_3": "我阿嫲話，打麻雀可以醒腦㗎。",
    "think": "嗯，等我睇下先。",
}

VOICES = {
    "narr": {**TILES, **CALLS, **NARR},
    "fuk": {**TILES, **CALLS, **FUK},
    "choi": {**TILES, **CALLS, **CHOI},
    "ming": {**TILES, **CALLS, **MING},
}

if __name__ == "__main__":
    print({v: len(d) for v, d in VOICES.items()}, sum(len(d) for d in VOICES.values()))
    print([(a, cn(a)) for a in AMOUNTS])
