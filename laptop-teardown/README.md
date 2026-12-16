# 笔记本拆解台 · 交互式三维爆炸视图

单页 WebGL 应用：把一台虚构的 14″ 轻薄本（MODEL X14）拆成 **18 个部件 / 42 颗螺丝 / 13 道工序**，
可以在三维空间里旋转、爆炸、剖切、透视，也能跟着引导流程一步一步"拧螺丝 → 取零件"。

技术栈：**原生 HTML + CSS + JavaScript（ES Module）+ three.js**，没有任何打包步骤。

---

## 一、怎么打开（两种方式，都不需要外网）

| 方式 | 操作 | 说明 |
|---|---|---|
| ① 双击单文件版 | 打开 **`standalone.html`** | three.js 已内联在这一个文件里（约 1.4MB），**断网可用**，最适合发给别人看 |
| ② 本地 HTTP | 在**仓库根目录**执行 `node serve.mjs`，再访问 <http://127.0.0.1:5173/laptop-teardown/> | 走 `index.html` + `js/` 模块化源码，改代码刷新即生效 |

> 为什么不能直接双击 `index.html`：浏览器禁止 `file://` 页面加载**外部 ES 模块文件**（CORS）。
> 页面会自动检测到这一点并给出提示，直接点提示里的"standalone.html"链接即可。

`standalone.html` 是构建产物，**不要手工编辑**；改了 `index.html / styles.css / js/*.js` 之后重新生成：

```bash
node laptop-teardown/build-standalone.mjs          # 离线单文件版（默认，内联 vendor/three）
node laptop-teardown/build-standalone.mjs --cdn    # 轻量版（约 120KB，需要能访问 CDN）
```

## 二、three.js 依赖

- 默认解析顺序：`./vendor/three/`（仓库内置副本，three **r160**，MIT）→ jsdelivr → unpkg。
- 内置副本缺失时自动切到备用源并重载一次；全失败时显示错误卡片而不是白屏。
- 单个 `three.module.js` 约 1.24MB，addons 四个（OrbitControls / CSS2DRenderer / RoomEnvironment / RoundedBoxGeometry）约 40KB，
  来源与授权记录见 `vendor/THREE-LICENSE.txt`。
- 也就是说：**你遇到的 CDN 打不开不影响使用**，`vendor/` 和 `standalone.html` 都是本地副本。

## 三、能做什么

**自由浏览**

- 轨道旋转 / 平移 / 滚轮缩放（移动端单指旋转、双指缩放）。
- 爆炸滑杆 0–100%，或"拆解动画 / 装配动画"一键演示，相机会自动适应画面。
- 上盖开合 4°–140°（真实屏轴枢轴，屏幕内容用 canvas 贴图绘制）。
- 点任意零件 → 右侧显示规格、紧固件清单、工具、耗时、风险等级与操作要点；支持聚焦、隔离、单独隐藏。
- 左侧零件清单按 12 个分类分组，可搜索（中/英文名、工具、材质），行内 👁 控制显隐。
- 标注（CSS2D）：装配状态只显示选中/悬停的那一个，避免 18 条标注堆成一团；爆炸到 12% 以上自动全部铺开。
- 透视（X 光）、深度剖切面（滑杆调位置，翻面后跟随机身坐标）、自动旋转、视角预设、翻面工位、当前视图导出 PNG。

**引导拆解**

1. 顶栏或按 `2` 切到引导拆解，左侧变成工序列表，底栏出现 13 个工序节点。
2. 每一步：机身内部件（STEP 01–08）会自动把机器**翻面到底部朝上**的工位，外部件自动翻回正面。
3. 视口中闪烁的<span>琥珀色圆环</span>就是螺丝孔，**逐个点击拧下**（带旋转 + 抬起 + 归位到孔位的动画），
   卸完后点击高亮零件本体把它取下，随后自动进入下一步。
4. 非本步零件自动淡化到 7% 不透明度，不再遮挡视线，也不可点击。
5. 进度条统计"已卸螺丝 / 已拆零件"；支持上一步 / 下一步 / 跳步（跳步会把之前的工序按顺序补齐状态）、
   一键拆完、一键复装、自动连拆开关。

**快捷键**：`1`/`2` 模式 · `E` 爆炸/装配动画 · `L` 标注 · `X` 透视 · `C` 剖切 · `F` 聚焦 · `Space` 自动旋转 · `R` 重置 · `←`/`→` 步骤 · `?` 帮助 · `Esc` 取消选择。

## 四、目录结构

```
laptop-teardown/
├── index.html              页面骨架 + 依赖解析引导（本地内置副本优先）
├── styles.css              全部样式（深色工作台主题，含移动端抽屉）
├── js/
│   ├── parts.js            18 个零件的建模函数 + 拆解数据 + 13 道工序表（数据都在这里）
│   └── app.js              场景/光照/材质状态、爆炸与翻面姿态、拾取、引导流程、UI 渲染
├── vendor/three/           three r160 内置副本（build/three.module.js + examples/jsm 四个 addon）
├── standalone.html         构建产物：单文件离线版，双击即用
├── build-standalone.mjs    生成 standalone.html（含语法与"零外部请求"自检）
├── test-model.mjs          无浏览器校验：零件定义完整性、工序引用、几何 NaN、螺丝落点
├── test-browser.mjs        无头 Chrome/Edge 真机校验：渲染 + 交互全流程 + PNG 预览
└── preview/                test-browser.mjs 输出的验证截图
```

## 五、自检命令

```bash
node laptop-teardown/test-model.mjs      # 纯 node，零依赖；改数据后先跑这个
node laptop-teardown/build-standalone.mjs
node laptop-teardown/test-browser.mjs    # 需要本机 Chrome 或 Edge；自动起临时静态服务
```

`test-browser.mjs` 会实际断言：无控制台错误、WebGL 已绘制像素、18 件 42 钉装配正确、
标注收拢/铺开、剖切改变了帧缓冲内容、STEP01 的 11 个孔位可点、拆完 18 件、一键复装回到初始状态、
以及 **index.html、standalone.html 与 `node serve.mjs` 三种打开方式都不发起任何外部请求**，
并把 10 张截图写到 `preview/`。

## 六、改数据只要动 `js/parts.js`

每个零件是一个对象：`id / name / en / cat / color / step / tool / screwLabel / time / risk / weight / mat / note / tips / explode / screwN / screws / build(ctx)`。

- `build(ctx)` 用 `ctx.add(几何, 材质, 位置, 旋转)` 直接按**装配坐标**摆零件（1 单位 = 1cm，屏轴在 z 负方向）；
  上盖类零件加 `parent: 'lid'`，坐标改用屏轴局部坐标系（原点在转轴，+Y 为竖起方向）。
- `explode` 是爆炸位移向量，`screws` 是孔位数组，`screwN` 是螺丝朝向（决定螺丝头和点击法线）。
- 工序表 `STEPS` 里每步写 `parts`（本步要取的零件）、`pose`（A=底部朝上 / B=正面朝上）与提示文案；
  零件的 `step` 字段决定"跳到第 N 步时哪些零件应当已经是拆掉状态"，所以进度条可以任意来回跳。
- 计数（零件数、螺丝数、总工时、顶栏文案、末道工序小结）都由 `TOTALS` 自动推导，加零件不用改文案。

## 七、已知限制

- 机型、螺丝数量、扭矩、工序均为**教学演示用虚构数据**，不能作为真实维修依据；真实机器请以厂商服务手册为准。
- 键盘/掌托是热熔铆柱件、上盖是胶粘件，页面按"可无损拆卸"简化表现，只为讲清顺序与受力点。
- 剖切是单一深度平面（沿机身前后方向），不支持任意角度剖切；剖切不会切开工作台。
- 透视模式下半透明零件不排序，密集区域会有穿插感（为了看清内部刻意如此）。
- 没有做真实螺丝的螺纹进给与刀头咬合动画，只有"旋转—抬起—归位到孔位"的示意动画。
- `test-browser.mjs` 依赖本机 Chrome/Edge；两者都没有时会以退出码 2 结束，此时以 `test-model.mjs` 的结果为准。
