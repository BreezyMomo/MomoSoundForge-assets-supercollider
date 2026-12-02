# 2026 年 12 月审听选出的八件乐器

这套制作输入用于从固定版校准音库重新生成八件可演奏的乐器。输出为标准音库目录、包内图、完整 PCM 依赖以及两份来源清单。它与其余已保留或替换的乐器在最终音库中按条目合并。

## 重新构建

准备当前发布所用的编辑器源码和依赖（包括 scsynth WASM），上一版校准资源目录，以及本次音库 Release 的 `special-authoring-inputs.zip`。制作脚本使用 Python 3、NumPy、SciPy、SoundFile 和 Node.js。输入附件的 SHA-256 为 `985ffa1842cd6eac89b6c4cd561ba32a949954c14ddaba6857fabca7beb8bc7a`。附件包含还原所需单音和鼓件。还原中的哈希检查覆盖整份附件、古筝每一份原始 WAV 和其 MSA1 PCM、竹笛音频身份以及 RWC 原录音。

以下命令从资源仓库根目录执行。四个环境变量指向编辑器、上一版校准目录、下载的固定附件和新的工作目录。

```powershell
python authoring/final-special/restore-production.py $env:SPECIAL_INPUTS "$env:SPECIAL_WORK/restored"
node authoring/final-special/build.mjs $env:EDITOR_SOURCE $env:CALIBRATED_SITE "$env:SPECIAL_WORK/restored/material" "$env:SPECIAL_WORK/restored/dizi" "$env:SPECIAL_WORK/overlay" "$env:SPECIAL_WORK/restored/guzheng"
```

上一版校准目录可用 `2026.12.01-1` 已展开的音库提供。仅从中读取这八个稳定条目；被替换的家族仍读取原标签和原鼓件的完整定义。生成时使用当前版本的协议与播放手势支持。建议先运行固定版本发行包和校验工具的通用验证，再比较本目录的结论文件。

`verify.mjs` 使用制作机已有的审听档案（同谱、旧竹笛与古筝工程）运行原选项复核。其他环境可从 `verified-instruments.json` 核对保存重开与逐音 WAV 哈希。竹笛和古筝的哈希记录以 48 kHz 渲染；六件节奏与合成候选的乐句响度验收见 `verified-phrases.json`。要重新运行同谱响度测量，在保有审听材料的环境执行以下命令。

```powershell
node authoring/final-special/verify.mjs $env:EDITOR_SOURCE "$env:SPECIAL_WORK/overlay" "$env:SPECIAL_WORK/qa" $env:GUZHENG_QA
python authoring/final-special/compare.py $env:EDITOR_SOURCE "$env:SPECIAL_WORK/qa" --ffmpeg $env:FFMPEG
```

## 鼓件和合成音色

| 条目 | 制作方法和实际审听范围 |
| --- | --- |
| 太鼓组 | PEARL 长胴太鼓原件 `401NDNO3.wav` 的三个实录击打。MIDI 37 的中太鼓面用三档力度；其余七个鼓件沿用原有映射和声音。RWC Instruments Database，署名并限非商业。 [数据集](https://doi.org/10.5281/zenodo.17170844) |
| 管弦打击组 | MIDI 37 为 VCSL OldSnare 的六份完整录音。弱、中、强各两份轮换；其余七个鼓件沿用原有映射和声音。VCSL 此处使用 CC0。 [VCSL OldSnare](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Legacy%20Snares/OldSnare) |
| 芯片鼓组 | MIDI 40 的闭镲用 15 位移位寄存器和 16 档衰减生成，四个初始状态轮换，其余七个鼓件保留原有合成器。 [NES 噪声声道](https://www.nesdev.org/wiki/APU_Noise) |
| 芯片三角琴 | 以同一套 32 步、16 级算法逐键生成波形，在四倍采样率生成后滤波降采样；61 个音各有独立的同相续音循环。 [NES 三角波声道](https://www.nesdev.org/wiki/APU_Triangle) |
| 滑音哨笛 | `whistle.scd` 保留正弦波、35 ms 音程收敛、延迟渐入的 5.7 Hz 颤音。同声部相隔不足 0.2 秒的音从前音滑入；单独按键和长休止后的新音按目标音高起奏。 [设计方法](https://patchpad.uk/patch/g-funk-whistle-lead/) |
| 节奏脉冲琴 | `wide-saw.scd` 以 −10、0、+9 音分的三层锯齿波及立体声声像形成和弦，650 ms 打开滤波，短音随松键收束。 |

六件依照审听页实际候选播放增益校准。按相同片长测量，六个乐句的 EBU R128 综合响度逐一相等（报告精度为 0.1 LU），每段保存重开后的 WAV 逐字节一致。10 ms 包络测量在同谱上检出相同起音；四件的收尾测量完全一致，哨笛和节奏脉冲琴相差 10 ms。响度、波形和频谱指标用于区别转录、时序与声部算法带来的差异；已归档例曲详见 `verified-phrases.json`。

## 竹笛

获选的旧 B 用 Xavier Serra 在中央音乐学院录下的同一支竹笛。低、中、高三个区域使用 G4、A4、E5 三段原录音。高区 C♯5 到 C6 均沿用获准循环 `{ start:14945, end:52608, crossfade:1588 }`。12 段五秒长音与完整独奏按原谱渲染所得 WAV 逐字节等于获选工程。原录音采用 CC BY 4.0；提取单音、校音、映射与循环由本项目制作。 [Xavier Serra · dizi.wav](https://freesound.org/people/xserra/sounds/162092/)

## 古筝

Dichucheng Li 等人的 GZ_IsoTech 数据集有琴行软件音源以及专业演奏者实录两个来源。本资源使用 45 份真人演奏单音，逐份核对属于固定的 `default/test` 真人分区，Arrow 完整 SHA-256 为 `064e3946c45f0c662ec88c6cb063a7847a67e3a6340df57986c4eeab58c45bee`。每份文件完整保留全部声道、采样率、帧数和样本值。目录和分享包使用可逆的 PCM 编码转换。每个原文件的名字和 WAV/PCM 校验值见 `guzheng-mapping.json.gz`。 [数据集与作者](https://huggingface.co/datasets/ccmusic-database/GZ_IsoTech/tree/6b364638d3ce53e34b14c397df18d020859b2c23)

GZ_IsoTech 的许可为 CC BY-NC-ND 4.0。公开分发仅携带完整原音及独立演奏参数。生成的变奏保留在使用者本机，原录音要求署名、非商业使用，传播改编录音需另行取得授权。 [许可全文](../../licenses/CC-BY-NC-ND-4.0.txt) · [Creative Commons 原文](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.en)

17 下已审听的拨弦、颤音、上滑演奏对应十组读点与动态手势。经离线重建，十组用于核验的中间 PCM 与旧 B 完全相同；编辑器用完整原录音即时演奏同一句。2026.12.02-2 将琴内播放增益提高 8.08 dB，使默认新建乐器轨上的同谱乐句与审听页 B 均为 −18.3 LUFS。此前使用的原始干声工程为 −26.4 LUFS。校准后原波形等比例放大，手势、节奏、起音和松键曲线保持原样。原始录音和规则可以随着工程移到另一台电脑继续编辑与演奏。
