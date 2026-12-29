# 素材与开源鸣谢

粤韵雀局用到了下面这些开源代码和素材。它们都允许免费使用、修改和商用；按各自的要求，在这里保留署名和许可证。

## 代码

### peterkuo/hongkong-mahjong —— 规则引擎与电脑对手（本游戏在它的基础上搭建）
https://github.com/peterkuo/hongkong-mahjong （commit 2a7fa6b） · MIT License · Copyright (c) 2026 TaiOne
用在 `game/src/engine/`，改动写在各文件开头。

### three.js r188 —— 3D 渲染
https://threejs.org · MIT License · Copyright © 2010-2026 three.js authors

### MIT License 全文（适用于以上两项）

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## 画面

- 牌面图案：Ce_lEst1al HK Mahjong Face v2.1，署名 **Ce/Est1al**，M+ 授权条款（可自由使用、复制、分发、修改，包括商用；按现状提供，不作保证）。https://github.com/CelEst1al534522/Ce_lEst1al_HK_Mahjong_Face
- 3D 模型与木材、地砖、瓦片、绒布贴图：Poly Haven（https://polyhaven.com），CC0。模型有 Chinese Armchair、Chinese Chandelier、Chinese Tea Table、Chinese Screen Panels、Antique Ceramic Vase 01、Potted Plant 01、Fern 02、Rock Moss Set 02。
- 标题字体：霞鹜文楷 TC Bold（LXGW WenKai，https://github.com/lxgw/LxgwWenKaiTC），SIL Open Font License 1.1。只取了游戏用到的字，并按许可要求改名为「Yueyun Title」；许可证全文在 `fonts/OFL.txt`。
- 牌友的 3D 公仔、动作和头像：本项目用程序生成（`game/tools/people/`），没有用别人的模型或扫描数据。眨眼、视线、表情和弹性骨骼的做法参考了 three-vrm（https://github.com/pixiv/three-vrm），程序生成人物的思路参考了 Nobody（https://github.com/EddizEge/nobody）；只参考设计，没有复制它们的代码或素材。
- 天气图标、金币、匾额、花园、水面、天空：本项目自绘或由程序生成。

## 声音

- 粤语配音：由电脑合成，不是真人录音；福伯、彩姐、阿明和旁白都是虚构人物。其他牌友借用这几把嗓子，只调了音调高低，不是他们本人的声音。合成模型 Koelony Pica Preview（https://github.com/koelony/koel-tts-pica），Apache License 2.0；音色由 Qwen3-TTS VoiceDesign（Apache License 2.0）凭文字描述生成，没有模仿任何真人。
- 背景音乐：《茶楼朝早》《檐前细雨》《荷塘月上》为本项目原创曲，用 FluidR3 GM 音色库演奏（Copyright © 2000-2002, 2008 Frank Wen，MIT License）。
- 牌声、锣鼓、爆竹、钱币、雨声、雷声、鸟叫、蛙虫：Freesound（https://freesound.org）上的 CC0 录音，经剪辑混音。虽然不要求署名，仍然多谢这些录音的作者：
  al.barbosa 149041 · poenia 745028 · UnycodeAdmin 705352 · Nick-Nac 108248 · airtaxi 76886 · Yin_Yang_Jake007 406109 · Jor92 792545 · CAT-FOX_ALEX 867807 · kyles 452400 · NoisyRedFox 742356 · Flem0527 629982 · Qvantor 878238 · kinglseyzissou 435780 · lucaslara 154410 · HoseNoseSounds 510735 · mycompasstv 474604 · mrrap4food 619052 · Cinetony 672695 · colorsCrimsonTears 532681 · uberhuberman 21190 · vdr3 393699 · 2887679652 167304

## 天气资料

- Weather data by Open-Meteo.com（https://open-meteo.com），CC BY 4.0。它的免费接口只供非商业用途、每天少于一万次请求；上架收费或大量用户使用前，请改用它的商业方案或别的天气服务。
- 备用来源：挪威气象局 MET Norway（https://api.met.no），CC BY 4.0。
