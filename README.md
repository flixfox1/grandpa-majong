# 粤韵雀局

给长辈玩的 3D 广东麻将，HarmonyOS 平板单机版。大字大按钮，全程粤语配音，窗外的天色和天气跟着本地走，输赢都记在一个永久的银包里。

![对局](docs/images/play-day.jpg)

| 主菜单 | 换人 | 下雨 | 晚上 | 赢了 |
| --- | --- | --- | --- | --- |
| ![主菜单](docs/images/menu.jpg) | ![换人](docs/images/cast.jpg) | ![下雨](docs/images/play-rain.jpg) | ![晚上](docs/images/play-night.jpg) | ![赢了](docs/images/win.jpg) |

## 怎么玩到它

- **装到平板**：看 [docs/安装到平板.md](docs/安装到平板.md)。
- **在电脑浏览器里试玩**：装好 Node.js 22 或更新，然后在 `game` 文件夹里依次运行 `npm install` 和 `npm run preview`，打开屏幕上给出的网址。

## 游戏里有什么

- **对局**：一人对三个电脑，三档难度。碰、杠、上（吃）、胡齐全，默认 0 番起胡、8 番封顶，设置里可改。
- **牌友和换人**：十位 3D 公仔轮流陪你打，坐在桌边会眨眼、呼吸、望着你点的地方，说话时嘴会动，胡了牌会举 V 字手。主页或牌局的菜单里，点「换对战人」随时换对手，点「换人」选自己扮谁；打到一半也能换，新来的人接手原来的牌和钱。每个人有自己的打法：有的稳，有的手快，有的爱碰牌，有的等大牌。
- **照顾长辈**：不限时；点一下拿起、再点一下打出；「提示」告诉你打哪张；听牌时显示等哪几张、还剩几张；每局可以悔棋 3 次；临时走开可以请人代打；玩满一小时提醒休息；随时退出，下次接着打。
- **银包**：开局 $10,000。每局结束用大字显示加了或扣了多少，并写进账簿。低于 $1,000 时财神会派利是。这里的钱只是积分，不能兑换真钱。
- **天气**：晴、多云、阴、雾、毛毛雨、雨、大雨、雷雨、雪，加上清晨到深夜的光线变化。断网时按平板的时间显示白天或晚上，也可以手动选。
- **声音**：四把嗓子的粤语配音（牌友共用其中三把，音调各有高低），三首原创背景音乐，碰、杠、上、胡、自摸各有音效。

## 文件夹

| 位置 | 内容 |
| --- | --- |
| `harmony/` | 鸿蒙工程，用 DevEco Studio 打开这个文件夹。负责全屏、横屏、定位、存档和震动 |
| `game/` | 游戏本体（TypeScript + three.js）。打包后放进鸿蒙工程的 `rawfile/game/` |
| `docs/` | 安装说明、选型报告、截图 |

`game/src/` 里：`engine` 规则和电脑对手，`three` 3D 画面，`weather` 天气，`game` 对局流程和银包，`audio` 声音，`ui` 界面。

## 常改的地方

| 想改什么 | 改哪里 |
| --- | --- |
| 开局的钱、每张台的底、利是、悔棋次数 | `game/src/game/config.ts` |
| 牌友的名字、嗓子、打法，开局时谁坐哪里 | `game/src/game/cast.ts` |
| 牌友的样子 | `game/tools/people/cast.py`，改完按 `build.py` 开头的说明重新生成模型，再用 `node tools/people/view.mjs faces` 重做头像 |
| 粤语台词 | `game/tools/voice/lines.py`，重新合成的方法写在 `synth.py` 开头 |
| 城市列表 | `game/src/weather/cities.ts` |
| 应用名称、图标、包名 | `harmony/AppScope/` |

改完游戏后，在 `game` 文件夹运行 `npm run harmony`，它会打包并更新鸿蒙工程里的那一份，然后到 DevEco Studio 重新运行。

## 检查

在 `game` 文件夹里：`npm run check` 检查类型；`npm test` 跑计番、对打、换人、人物动画、存档和天气测试。

## 许可证

代码是 [MIT](LICENSE)。规则引擎来自 [peterkuo/hongkong-mahjong](https://github.com/peterkuo/hongkong-mahjong)；牌面、模型、字体、音色等素材的来源和许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
