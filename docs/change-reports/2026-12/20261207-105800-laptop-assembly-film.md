# 修改审计报告 · 笔记本组装指引视频（laptop-teardown/film）

报告编号：20261207-105800；时间：2026-12-07 10:58（Asia/Shanghai）；
范围：本轮任务=按人工要求用 HyperFrames 技能录制"笔记本从 0 开始组装"的 MP4（镜头跟随安装部件、每步介绍部件与安装步骤、片尾整机拉远提示组装完毕）；整体模块=laptop-teardown 演示子项目的视频延伸，不触碰原型基线。
修改前依据：`laptop-teardown/film/` 本轮开始前不存在；`laptop-teardown/` 其余文件为上一轮（20261206-01）产物，本轮仅**读取复用**其 `js/parts.js`（以 `lib/parts.js` 副本形式进入 film 工程）与 `vendor/three`（副本进入 `film/lib/three/`），未修改原文件。用户已有改动：无。
需求/决定/任务：人工原话"好，帮我用当前技能录制一个笔记本从0开始组装的视频mp4，镜头要跟随安装部件，每个步骤有介绍安装步骤和部件，最后整机后逐步拉远，提示组装完毕。"后续"继续"两次，未对默认选项提出异议（声音取"字幕卡为主无口播"、自动化执行、不分镜审核，回执见 BRIEF.md）。
人工审计：未进行。

## 1. 本轮范围与修改摘要

- 新建 `laptop-teardown/film/` HyperFrames 工程（`npx hyperframes init --resolution landscape --non-interactive --skip-skills` 骨架 + 自写合成）。
- 合成 `index.html`：根 `data-composition-id="main"`、1280×720、`data-duration="60.5"`、`data-fps="24"`；17 个定时元素（片头卡、12 步骤字幕卡、片尾卡、水印、进度条、淡出层）+ 全屏 three.js canvas。
- `js/film.js`：three r160（**仓库内置副本**，importmap 指向 `lib/three/`，零 CDN）场景复用 `lib/parts.js` 的 18 个零件建模；`renderAt(t)` 为 t 的纯函数（零件飞入进度、螺丝旋入、相机分段关键帧 + 确定性漂移、片尾拉远抬升与机身微旋）；`hf-seek` 与 GSAP 代理时钟双通道驱动；`window.__hf.buildReady["film-laptop"]` 等待 `compileAsync`。
- 时间结构：片头 0–3s；12 个安装工序 3–54.5s（主板→内存×2→SSD→无线网卡→散热→扬声器+IO→电池→底盖→键盘+触控板→掌托→屏线+转轴→显示模组+上盖+摄像头）；片尾 54.5–60.5s 拉远 + "组装完毕" + 淡出。
- 依赖本地化：`lib/three/`（three.module.js + RoundedBoxGeometry + RoomEnvironment + 授权记录）、`lib/gsap.min.js`（npm pack 解包，非 CDN）、`lib/parts.js`。全片渲染与预览零外部请求。
- 产物：`film/assembly.mp4`（H.264 1280×720 24fps 1452 帧 60.5s，20.3MB）。
- 留痕：changelog/records/2026-12/20261207-01.json、本报告、latest.json 指针。未提交 git（本轮无提交授权）。

## 2. 修改前后差异

| 对比项 | 修改前 | 修改后 | 证据/位置 |
|---|---|---|---|
| 组装视频 | 不存在 | 60.5s MP4：片头→12 工序→拉远收尾 | laptop-teardown/film/assembly.mp4；ffprobe 1452 帧/60.500s |
| 镜头语言 | — | 每步相机飞向该部件作业区并跟随飞入；片尾拉远抬升+机身微旋 | film.js CAM_K 关键帧表；verify-35/51.png |
| 每步介绍 | — | 字幕卡：STEP n/12 + 中英文名 + 工具/紧固件/扭矩 + 一句要点 | index.html 12 个 `section[data-cap]` |
| three 依赖 | 上一轮已内置 vendor/ | film 工程内再置副本 lib/three/，importmap 本地解析 | film/index.html importmap；渲染日志 hardware gpu 且零外网 |
| GSAP | — | 本地 lib/gsap.min.js（3.14.2） | film/lib/gsap.min.js |
| 字幕可读性 | — | 微缩 mono 文本统一 ≥19px、暗灰提亮、卡片/水印/居中卡加暗底 | check 对比度 0 错误 |
| 底盖飞入方向 | 按拆解爆炸向量自正下方（被工作台圆盘遮挡，步骤空镜） | 覆盖为前方滑入 `FLY_OVERRIDE.bottom_cover=[0,3,28]` | snapshot 34/35.6s 目验 |
| 原型基线 index.html | 4.1MB 单文件原型 | **无改动** | 本轮未写入该文件 |

## 3. 原型对齐与未完成项

- 原型对齐：**不适用**。视频为人工直接下达的新增交付物，index.html 原型中无对应页面/菜单域，无模板字段可对照；未生成开发工单（agent.md §8 要求工单仅在人工显式指令时产出）。
- 保留的旧能力：无删除或改写；`js/parts.js`、`vendor/three/` 仅被复制复用，原文件哈希未变。
- 获批偏离/默认决定（含回执）：无口播与背景音乐（人工未答复声音选项，取零网络依赖默认，BRIEF.md 记录）；1280×720@24fps（与拆解页观感一致 + 集显渲染成本实测）；不分镜审核（人工未答复，按推荐默认）。
- 未实现/仅占位：无占位假功能；螺丝为"旋转落入"示意动画，非真实螺纹进给；片尾无音乐床（film_silent 警告已审读接受）。
- 已审读接受的检查警告（15 条 lint + 1 条 audio）：14×`nested_structure_needs_subcomposition`（Studio 时间轴可读性建议；单体合成为 composition-patterns.md 许可结构，交付物为 MP4 而非 Studio 工程）、1×`timeline_track_too_dense`、1×`film_silent`。逐项理由：本轮无人工 Studio 编辑需求与声音需求。

## 4. 验证证据

| 验证项 | 实际命令或操作 | 日期/时间 | 预期 | 实际结果 | 证据位置 |
|---|---|---|---|---|---|
| 合成结构校验 | `npx hyperframes lint` / `npx hyperframes check` | 2026-12-07 10:4x | 0 错误 | check 通过：lint 0 错误 15 警告；Runtime/Layout/Motion/Contrast 0 错误 | .hyperframes/artifacts/checks/*.json |
| 关键帧目验 | `npx hyperframes snapshot --at …`（8+3+3 帧） | 2026-12-07 10:4x | 机位/字幕/进度正确 | 首轮发现主板与显示模组机位过近、底盖被遮挡；修正后 35.6s/51.5s 目验通过 | .hyperframes/artifacts/snapshots/* |
| 渲染 | `npx hyperframes render -f 24 -o assembly.mp4 --browser-gpu` | 2026-12-07 10:5x | 成功出片 | ✓ 1m51s，hardware gpu，1452 帧，20.3MB | 渲染日志 @hf-result |
| 成片校验 | ffprobe + ffmpeg 抽帧 5.5/21.5/35.6/51.5/57.5s | 2026-12-07 10:5x | 规格与画面正确 | h264 1280×720 24/1 1452 帧 60.500s；5 帧目验通过 | film/.hyperframes/verify-*.png |
| CLI 版本探针 | `npx hyperframes@latest upgrade --project laptop-teardown/film --check` | 2026-12-07 10:5x | 只读探针 | "Project pins already on hyperframes@0.10.17"，无需升级 | 命令输出 |
| 留痕一致性 | `node scripts/changelog.mjs build`；`node scripts/check-docs.mjs` | 2026-12-07 10:5x | 通过 | 见最终回复 | changelog/manifest.json |
| 人工验收 | 未执行 | — | — | **未验证**：需人工播放 assembly.mp4 点验观感、字幕可读性与节奏 | 本报告 |

## 5. 安装、授权与运行状态

| 维度 | 当前状态 | 证据或未验证原因 |
|---|---|---|
| 代码或文档 | 完成（限本轮范围：film 工程 + 日志 + 本报告） | 新增文件清单见 §1 |
| 菜单/数据库脚本 | 不适用 | 视频交付物，不接入原型菜单、路由与数据库 |
| 角色授权 | 不适用 | 无登录/权限概念 |
| 运行验证 | 已自动化验证（check + snapshot + render + ffprobe/抽帧） | 见 §4 |
| 人工验收 | 未验收 | 不代签 |
| git 提交 | 未提交 | 本轮无提交授权；`git status` 可见新增文件 |

## 6. 审计结论与下一步

- 本轮任务：**完成**（范围＝60.5s 组装指引 MP4 + 工程 + 留痕）。人工三条要求（镜头跟随、每步介绍、片尾拉远提示完毕）均在成片中落地并抽帧验证。
- 整体模块：laptop-teardown 交互页 + 视频自洽；若要求"真实机型维修教学"，仍为虚构数据演示，需工单与人工授权后才能替换数据源。
- 未完成项与下一步：①人工播放点验（观感/节奏/字幕可读性）；②如需口播或音乐床，需联网语音/素材服务或本地生成，另起一轮；③改动 film/js 或 index.html 后须重跑 `npx hyperframes check` 与 `render`；④如需 Studio 协作编辑，可 `npx hyperframes preview --background`（工程已就绪）。
- 授权边界：本报告是事实记录，不构成批准；未把自动检查当作人工验收，未扩大对原型基线的修改范围。
