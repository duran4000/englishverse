# EnglishVerse · WebGPU 角色扮演改造规划

## 总目标
让缺乏英语实战环境的国人，置身于 three.js 实时生成的仿真英语场景中，
以"角色扮演 + 任务"的方式开口练习，最终能流利地与英语母语者交流。

## 技术基座
- 渲染：three.js r187 `WebGPURenderer`（`three/webgpu`）+ TSL 节点材质 + `RenderPipeline` 后处理（AgX 调色 / 景深 / Bloom / 色差 / 锐化 / 暗角 / 颗粒）
- 素材：全部程序化生成（几何 + Canvas 纹理 + TSL 着色），零外部资源
- 语言：浏览器原生 SpeechSynthesis / SpeechRecognition（`js/speech.js`）+ 可选端侧 Whisper（`js/asr.js`）+ 可选 LLM 教练（`js/ai.js`）
- 库位置：`vendor/three.core.js`、`vendor/three.webgpu.js`、`vendor/three.tsl.js`、`vendor/jsm/`

## 目录结构
```
englishverse/
  index.html            3D 舞台 + 任务 HUD + 对话层 + 转场
  css/style.css         UI（含任务面板 / 交互提示 / 字幕 / 难度徽章）
  js/
    data.js             场景 / NPC / 剧本（新增 roleplay 元数据）
    speech.js           语音合成与识别（含词边界回调驱动口型）
    audio.js            程序化环境音 + 音效（按场景 theme）
    music.js            程序化配乐（14 套主题，可动态降强度）
    mic.js              麦克风采集（16k PCM + 电平）
    asr.js              端侧 Whisper 识别（transformers.js / WebGPU，可选）
    coach.js            本地实时教练（发音 / 流利 / 语法 / 逐词标注 / 跟读相似度）
    ai.js               可选 LLM 教练（评审 + 剧本外自由回应，失败自动降级）
    progress.js         学习文件（行动评级 + 25 成就 + 统计面板）
    game.js             UI 主逻辑、任务推进、难度分级、存档、菜单/设置
    world/
      engine.js         WebGPU 渲染管线（渲染器 / AgX + 景深后期链 / 时钟 / 拾取）
      marker.js         世界空间任务指引标记（菱形 + 光柱 + 光晕）
      materials.js      程序化纹理 + TSL 天空 / 水面 / 霓虹 / 粒子 / 文字牌
      avatar.js         程序化角色（呼吸 / 眨眼 / 口型 / 手势 / 情绪 / 朝向）
      player.js         玩家角色 + 过肩镜头控制（WASD + 拖拽视角 + 碰撞）
      hub.js            3D 传送门大厅
      scenes/           13 个主题场景生成器（index/cafe/street/...）
      world.js          对外 API（兼容旧接口 + 角色扮演新接口）
```

## 玩法设计（角色扮演核心）
1. **两大模式**：大厅（3D 传送门自由观览）→ 场景（RPG 任务模式）。
2. **场景内自由移动**：过肩第三人称，`WASD` 走动，拖拽转视角；靠近 NPC 出现 `E 交谈` 提示。
3. **任务链**：由 `data.js` 每幕剧本自动生成任务卡（目标 / 进度 / 当前步骤），
   完成一步触发场景变化（咖啡上桌、登机口打开、白板出现要点…）。
4. **对话舞台**：进入对话时镜头切近景反打，NPC 有口型、手势、情绪，3D 气泡 + 底部字幕。
5. **难度分级（5 级）**：
   - Lv1–2 生存/日常：中英字幕、语速 0.9x、关键词高亮、提示给整句
   - Lv3 社交：英文为主，中文可切换，NPC 会追问
   - Lv4–5 职场/高阶：全英文、无中文、俚语与口音、限时作答、评分更严
6. **成长反馈**：发音 / 流利 / 语法三档评分，XP、金币、连击、结算面板。
7. **氛围**：昼夜光照、体积光柱、Bloom、雾、浮尘、霓虹招牌、水面反射、天气（雨 / 雪 / 晴）。

## 实施步骤
| 步骤 | 内容 | 验收 |
|---|---|---|
| S1 | 迁移 r187 WebGPU 构建，探针页验证 | `backend=webgpu` 渲染通过 ✅ |
| S2 | 规划文档 | 本文件 ✅ |
| S3 | engine.js 渲染管线 | 探针：Bloom 画面正常 ✅ |
| S4 | materials.js 程序化材质库 | 天空 / 纹理 / 粒子正常 ✅ |
| S5 | avatar.js + player.js | NPC 动画、玩家可走动 ✅ |
| S6 | hub.js 传送门大厅 | 大厅可点击进入场景 ✅ |
| S7 | scenes/* 13 主题（14 场景） | 逐个生成无报错 ✅ |
| S8 | world.js API | 旧接口兼容 + 任务接口联通 ✅ |
| S9 | game.js / index.html / style.css | 任务推进、难度分级生效 ✅ |
| S10 | 浏览器联调 + 性能 + 清理 | 全流程走查通过 ✅ |
| S11 | 3D↔UI 联动修复 | 见下 ✅ |

## S11 联调修复记录
- `kit.js` 多处 `put(g, cyl(...))` 括号缺失导致整包模块语法错误 → 修复；删除重复的 `shelfPolicy`。
- `player.js` 未导出 `update`，主循环每帧报错 → 暴露 `update`。
- 行走方向与相机朝向相反（W 后退）→ 修正 `desired` 与 `placeCamera` 的符号约定。
- `.hidden` 通用规则缺失，任务面板 / 交互提示 / 退出按钮无法隐藏 → 补齐 CSS，并新增 `#objective`、`#nearHint`、`.icon-btn.wide` 样式。
- NPC 无碰撞体，玩家可穿模 → 进入场景时自动为 NPC 追加圆形障碍。
- 对话近景镜头卡在柜台 / 贴脸 → 改为玩家身后过肩位；玩家走动自动退出近景。
- 3D 气泡字幕未按 `maxChars` 折行导致超宽 → `makeText.setText` 复用词换行。
- `exteriors.js` street 场景 `K.put(p1, p1, …)` 自引用 → 修复。
- 难度分级未真正生效 → 中文译文（Lv1–2 显示 / Lv3+ 隐藏）、语速系数、重试上限、提示强度（整句 / 首字母 / 仅关键词）全部接入 `DIFF_TUNE`。
- 全息板过曝 → 降低 `holoMat` 输出强度。
- `game.js` 未接入 `onNear / onAct / advanceStep / focusDialogue` → 接通"靠近提示 · 按 E 交谈 · 道具随进度出现 · 近景反打"。

## S12 视觉与工程修复（WebGPU 专项）
| 问题 | 根因 | 修复 |
|---|---|---|
| 室外天空塌成一片灰白 | `skyDome` 用 `normalWorld.y` 做高度，而 `MeshBasicNodeMaterial` 不参与光照、法线被编译器裁掉，插值恒为 0 | 改用 `uv().y` 归一化高度，重设三段渐变区间（`materials.js`） |
| 招牌文字左右镜像 | 咖啡馆 / 酒吧吊牌 `K.put(..., Math.PI)` 使牌背朝向玩家 | 改为 `0`，牌面朝向玩家（`interiors.js`） |
| 过肩镜头把玩家顶在画面正中，看不到 NPC | 注视点与玩家共线 | 相机横移 + 注视点前移 2.7，玩家落到画面左下（`player.js`） |
| 对话无近景 / 只看到后脑勺 | 近景相机高度偏低、侧偏不足 | 擡高至 1.82、侧偏 1.35，成正面反打（`player.js`） |
| 酒吧过暗，家具不可辨 | 环境光与点光强度偏低、墙面过深 | 提亮 ambient / 半球光 / 三点光与墙面（`interiors.js`） |
| 气泡字幕压住招牌 | 气泡高度 2.24 与吊牌重叠 | 降到 2.02、收窄折行宽度（`world.js`） |
| WebGL 残留代码 | `core.js` / `props.js` 用 `ShaderMaterial`、`PointsMaterial` 等 WebGL-only 类且无人引用 | 删除这两个文件及 `vendor/three.module.min.js`、未用的 WebGL 后处理（`jsm/postprocessing`、`jsm/shaders`） |
| 改完源码刷新看不到效果 | `python -m http.server` 的启发式缓存 / 304 让 ES 模块留在浏览器缓存 | 新增 `dev-server.py`（`Cache-Control: no-store`），`start.bat` 改用它启动 |

## S13 鼠标锁定转向（CS:GO 式操作）
| 内容 | 实现 |
|---|---|
| 场景内点击画面锁定鼠标，移动鼠标直接转视角 | `player.js`：`requestPointerLock` + `pointerlockchange`，用 `movementX/Y` 驱动 `cam.yaw/pitch`（灵敏度 0.0022 rad/px），未锁定时仍可按住拖拽 |
| 锁定时屏幕中心出现准星，对准角色点击即可交谈 | `world.js`：锁定态用窗口中心 raycast 点选 NPC；未锁定点击空处先请求锁定，点中 NPC 仍直接交谈 |
| 状态提示自动同步 | `#lockHint`（点击画面锁定）与 `#crosshair`（准星）由 `world.js syncLockUi()` 随模式切换 |
| 对话 / 离开场景时自动解锁 | `player.lookAt / reset / disable` 内 `exitLock()`；`leaveScene` 关闭玩家输入 |
| Esc 释放鼠标后提示恢复 | 浏览器 `pointerlockchange` 触发 `syncLockUi()` 重新显示提示条 |
| 走走模式下按 E 回到对话特写 | `game.js` `onAct`：`G.dialogue` 且当前非 focus 时 `focusDialogue(true)` |

## S14 画面与性能大改造（参考 jimao / crimson-loong 的技术）
基调：**在 WebGPU/TSL 约束下重现两个参考项目的电影化技术**（解析天空、HDR 后处理调色、体积光、湿地面、动态水面、软阴影、自适应画质），并把性能瓶颈（材质实例爆炸、draw call 过多、CPU 每帧更新）一次性解决。

### 性能（核心收益）
| 措施 | 实现 | 效果（cafe 场景实测） |
|---|---|---|
| 材质按参数缓存共享 | `materials.js`：`mat/texMat/emissiveMat/glassMat/metalMat/holoMat/waterMat/wetMat` 全部按参数 key 缓存，`__sharedMat` 标记 | 材质实例 **273 → 72**（减少 74%），WebGPU 管线编译大幅减少 |
| 纹理视图缓存 | `texView()` 按 `纹理 uuid + repeat` 复用克隆纹理，地板不再各自新建 GPU 纹理 | 纹理上传次数下降 |
| 静态网格合并（两阶段） | `kit.js mergeStatic()`：① 相同材质的多份网格合并；② **不同颜色的纯色标准材质合并为一个「顶点色材质」大网格**（逐顶点写入各自颜色） | 场景直接子节点 **≈300 → 44**，draw call 大幅下降 |
| 光照预算 | 场景不再各自添加 ambient/hemi/dir 灯；由 `engine.applyEnv()` 统一管理一套光照 rig（环境 + 半球 + 主光），场景只留 ≤2 盏氛围点光 | cafe 灯光 **10 → 6**（点光 4 → 1） |
| 粒子全 GPU 驱动 | `dust/stars/weather` 的位移由 TSL 顶点节点计算（`weather` 用 `fract(t)` 循环下落），删除 JS 每帧改 buffer | 每帧 CPU 开销归零 |
| 画质三档 + 自适应 | `engine.setQuality(0/1/2)` 联动 pixelRatio / 阴影开关 / Bloom 强度 / 颗粒；fps<26 降档、>54 升档；URL `?q=high|medium|low` 可固定 | 档位收敛更稳，不再每 0.5s 抖动 |
| hub 遍历优化 | `hub.js` 预收集旋转对象数组，替换每帧 `root.traverse` | 每帧遍历次数下降 |

### 画面（参照两项目的技术）
| 技术 | 来源参考 | 实现 |
|---|---|---|
| 解析天空：三段渐变 + 太阳光晕/日轮 + 噪声流云 + 夜空星点 + 星云 | crimson-loong `20_sky.js`、jimao 程序化天空 | `materials.js skyDome()` 重写为 TSL 节点（`positionLocal` 方向归一化，太阳 `sd.pow(n)` 分层、云用两层 perlin 分形、星点用 hash、星云用分形噪声带） |
| 电影级 HDR 后处理链 | jimao 后处理（ACES + S 曲线 + 分离色调 + 颗粒）、crimson-loong `80_post.js` | `engine.js`：Bloom → 暗角 → saturation → `renderOutput` 手动 ACES → S 曲线 → 分离色调 → 动画胶片颗粒（`outputColorTransform=false` 自管输出） |
| 体积光柱 | jimao 体积散射、crimson-loong 光柱 | `M.beam()` 升级为 TSL：沿高度两端柔化 + 流动噪声扰动 + 加色混合，用于舞台/机场/派对/窗户 |
| 天气粒子（雨/雪） | jimao 雨幕 | `M.weather()` 全 GPU：雨用「雨丝」贴图 Points 循环下落，雪用加色点 + 正弦漂移 |
| 湿地面 / 水洼反射 | jimao 湿滑地面（水洼 + 涟漪 + 高光） | `M.wetMat()`：程序化水洼 mask 驱动 `roughnessNode/metalnessNode`（水洼处低粗糙度高金属 → 天空反射感），叠加涟漪与天空色偏 |
| 动态水面 | crimson-loong `68_water.js`（波 + 菲涅尔 + 泡沫） | `M.waterMat()`：三层方向行波求法线 + 噪声细节 → 菲涅尔混合天空色 + 太阳闪烁 + 岸边泡沫，纯 TSL、手写光照 |
| 软阴影 + 阴影范围随场景 | jimao PCSS 思路、crimson-loong 阴影相机 | `engine`：`PCFShadowMap` + 主光 `castShadow`，`env.sun.shadowR` 按场景收紧正交阴影相机；室内关阴影（避免天花板自遮挡），室外保留建筑/角色投影 |
| 程序化环境反射（IBL） | crimson-loong `scene.environment` 用法 | `engine.makeEnvMap()`：按场景 `hemiSky/hemiGround` 生成 64×32 等距渐变环境贴图 → `scene.environment` + `environmentIntensity`，金属/玻璃/大理石有基础反射 |
| 接触阴影 | jimao 接地感 | `M.contactShadow()` 贴片挂到角色脚下 |
| 场景氛围重制 | — | 咖啡馆加侧窗+斜射光柱+吊灯；酒吧加砖墙+台球桌光柱；派对加 4 道旋转彩色光束 + 频闪 + 镜球；酒店加水晶吊灯+大理石反光；机场加光柱幕墙+夜城玻璃；海滩加动态海面+海鸥；街头加湿路+雨丝+建筑亮窗；辩论厅加幕布+桁架聚光 |

### 验证（agent-browser 真机走查）
- 后端 `backend=webgpu`；14 个场景（cafe/street/shop/restaurant/apartment/clinic/hotel/party/pub/beach/interview/meeting/airport/debate）逐个构建**零报错**，构建耗时 4–65ms。
- 关键场景截图确认：解析天空出现云与渐变、湿路反光、动态海面波光、体积光柱、角色与建筑软阴影、金属/玻璃反射质感成立。
- 对话联动回归：`focusDialogue` 后镜头切过肩反打，NPC 正脸可见，3D 气泡字幕与表情联动正常。
- 临时验证截图已清理，未留在工程目录。

## S15 二次强化：画质档位重构 + 显存回收 + 环境贴图升级
借鉴 crimson-loong 的「像素预算 + 连续自适应分辨率」与帧率退避策略，以及 jimao 的阴影分级思路：
| 措施 | 实现 |
|---|---|
| 像素预算自适应分辨率 | `engine.js`：`PIXEL_BUDGET = 3.2e6` 上限（高分屏自动降采样），线性档位 `QL = [1,.86,.74,.64,.55,.5]`（6 档），按帧间隔迟滞升降：>21.5ms 降档、<18ms 累计 4s 才升档，降档后 `upWait` 指数退避，避免抖动 |
| 阴影 / 后处理分档 | 高画质（level 0-1）：2048 阴影 + radius 2.2 + 2048 软边、Bloom×1.0；中（2-3）：1024 阴影 + Bloom×0.7；低（4-5）：关阴影 + 关 Bloom + 低颗粒（对应 `tier 2/1/0`） |
| 窗口拖拽 resize 合并 | `engine.requestResize()` 置脏位，主循环最多 90ms 重建一次 render target，避免拖动窗口时每帧 resize |
| 环境贴图升级 | `engine.makeEnvMap()` 从 64×32 简单渐变升级为 256×128 等距柱状：天空渐变 + 地平线暖光带 + 太阳径向高光（按场景 sun 位置/颜色绘制），金属/玻璃/湿地面反射更有层次 |
| 阴影/贴图细节 | `sun.shadow.bias/normalBias/radius` 收敛，贴图各向异性 4 → 8（地板/墙面远处更清晰） |
| 显存回收 | `kit.mergeStatic()` 合并后 `dispose` 不再被引用的旧几何体，防止反复切场景累积显存 |
| 验证 | `?q=high` → level 0 / tier 2 / dpr 1；默认自动档在后端慢环境下能自动降到 level 5 / tier 0 / dpr 0.5 且画面无报错；`backend=webgpu`，进 cafe 零 JS 错误 |

## S16 角色建模精修 + 室内光影层次（对照 jimao / crimson-loong 的质感）
| 内容 | 实现 |
|---|---|
| 角色人体轮廓 | `avatar.js` 重写：Lathe 旋转体塑造骨盆 / 大腿 / 小腿 / 躯干（男 V 型、女收腰）替代胶囊；手臂分上臂 / 前臂 / 手掌 + 手指 + 拇指；圆头鞋 + 鞋底 |
| 五官与发型 | 头骨 + 下颌 + 鼻 + 耳；眼白 / 虹膜 / 瞳孔 / 高光四层（眨眼整组缩放）；双层嘴唇 + 口腔（说话时张口）；眉毛随情绪变化；5 种发型（short/side/bob/ponytail/bun/long）按性别与姓名 hash 分配 |
| 服装与职业配件 | 衣领、门襟纽扣、腰带带扣；咖啡师围裙小帽、主厨高帽双排扣、空乘制服帽丝巾、西装翻领 + 衬衫 V 区 + 领带、医生白大褂 + 听诊器、主持人手持麦；细框眼镜（金属圈 + 镜片 + 镜腿） |
| 对话 / 行走动画 | 说话：口型开合 + 右手擡起比划 + 眉毛上扬；倾听点头微笑；行走摆腿摆臂 + 身体起伏；面向玩家最短角插值 |
| 室内光影层次 | 室内主光恢复投影（之前强制 `shadow:false` 画面发平）：墙体/天花板/地板/护墙板标记 `noCastShadow`，只让家具与角色在地面投下软阴影；`mergeStatic` 合并时按来源网格聚合是否投影；`world.js` 遍历时尊重标记 |
| 墙面层次 | `roomShell` 增加下半墙护墙板 + 腰线 + 竖条分缝（合并后零额外 draw call），室内墙面不再是一块纯色平板 |

## S17 问题修复：返回大厅 / 国家筛选 / 单词本 / 角色区分 / 名牌清晰 / 提示中文
| 问题 | 根因与修复 |
|---|---|
| 场景内点顶部「← 大厅」无反应 | `game.js bind()` 只绑了对话层 `#btnLeave`，漏绑 HUD 的 `#btnExit`；补绑 `el.exit.onclick = leaveScene` |
| 看不到国家/口音选择 | 数据里其实有美国 7 个、英国 5 个、澳大利亚 2 个场景（en-US / en-GB / en-AU），但侧栏只按难度分组。侧栏新增国家筛选 chips（全部/美国/英国/澳大利亚），卡片显示国旗+国家 |
| 缺少单词本 | 新增 `#btnVocab`（顶部 📒）与生词本弹层：localStorage 持久化、按场景标注来源、🔊 听发音、单条删除/清空；对话没接住时漏掉的关键词自动收入，教练「Try saying this」新增「＋生词本」收藏整句 |
| 提示的中文显示成对方台词 | data.js 每轮新增 `sampleZh`（56 轮回复的参考中文），提示里改显示 `step.sampleZh` 而不是 NPC 台词翻译 `step.zh` |
| 对话双方长得/穿得一样，和场景无关 | 玩家换白 T 恤 + 深色裤 + 背包（过肩背影一眼区分）；NPC 按姓名 hash 调整身高体态；角色职业补齐：点餐员/服务员围裙小帽、酒保马甲领结、路人/冲浪外套短袖、前台/地勤/乘务名牌、导师/经理西装等 |
| 人物头顶/气泡字模糊，聊天窗口清晰 | `TEX.plate` 文字贴图改为 2× 超采样并关闭 mipmap（`generateMipmaps=false` + `LinearFilter`），3D 名牌与气泡字幕变清晰 |

## 本次改造的默认约定（后续开发遵循）
- 渲染一律走 `three/webgpu` + `*NodeMaterial` + TSL，不引入任何 WebGL 专用材质或后处理。
- 场景一切视觉由程序化几何 + Canvas 纹理 + TSL 节点生成，零外部素材。
- 局部开发：`python dev-server.py 8123`（无缓存）；改动后普通刷新即可生效。
- 3D 场景内的视角控制以"点击画面锁定鼠标"为主（CS:GO 式），拖拽为回退方案；对话特写时始终释放鼠标。
- 探针页 `_wgpu_probe.html` / `_mat_probe.html` 用于单独验证渲染后端与材质，不影响主流程。
- 材质：场景内一律用 `materials.js` 的工厂函数（`mat/texMat/emissiveMat/metalMat/glassMat/holoMat`），它们按参数缓存共享；不要在场景里逐个 `new MeshStandardNodeMaterial`（会各自编译一条 WebGPU 管线）。确需每实例可变（改 opacity 等）的材质传 `{ cache: false }`。
- 光照：场景光照写到返回对象的 `env`（`bg/fog/ambient/hemi/hemiSky/hemiGround/sun/post/envI`），由 `world.js` → `engine.applyEnv()` 统一应用；不要再往场景里加 ambient/hemi/directional 灯。局部氛围点光 ≤2 盏。
- 合并：静态物体无需处理，`mergeStatic()` 会在进入场景时自动合并；**每帧会移动/旋转/改材质的对象必须标 `userData.noMerge = true`**（其子树一并跳过），否则顶点会被烘焙成静态。
- 动态氛围（旋转光束、频闪、粒子联动等）：在场景构造器返回的对象里放 `update(dt, t)`，`world.js` 每帧调用。
- 画质：`?q=high|medium|low` 固定档位；默认自适应（fps<26 降档、>54 升档）。

## S18 玩法升级：任务链 + 多 NPC + 分支对话 + 程序化音频 + 口语闭环
| 方向 | 实现 |
|---|---|
| 场景任务化（咖啡店样板） | `data.js` 新增 `scene.quest` 步骤链（`talk` 指定 npc / `act` 指定交互 act）；咖啡馆改为双 NPC：Emma（吧台点单 4 轮）+ Sam（取餐 · 收银 3 轮）；`objective` 面板显示任务步骤与进度；`World.advanceStep` 跟随任务推进显示道具（取餐后杯子出现、结账后小票出现）；结算按任务进度给 +15/+35 XP 与额外金币，任务未完成时结算提供「继续任务 →」留在场景继续走动 |
| 多 NPC 与交互 | `world.js` 支持 `npcList` / `setActiveNpc(i)`（对话气泡跟随当前角色）、`onNpcTap(idx)`、`onAct(it)` 透传交互对象；E 键与准星/点击都按 NPC 索引进入对应对话；每个 NPC 自动注册为可交互点（builder 显式指定 `npc` 的沿用）；`player.moving` 驱动程序化脚步声 |
| 分支对话 | 每轮脚本可加 `alt: [{ expect, reply, replyZh }]`；玩家主动追问（如 "What do you recommend?" / "wifi"）命中后 NPC 给出额外台词并朗读，评分保底 88 且教练标注「追问」；咖啡馆 3 处分支示范 |
| 程序化音频系统 | 新增 `js/audio.js`（纯 WebAudio 合成，零外部音频资源）：按 theme 切换 13 套环境音（cafe 蒸汽/杯碟、street 车流/远车/鸟鸣、shop 冷柜嗡鸣、restaurant 人声/餐具、pub 低语/杯碰、party 鼓点/合成贝斯、beach 海浪/海鸥、hotel 大堂 pad/钢琴音、office 键盘、airport 广播提示音、room/clinic 挂钟、stage 讲厅、hub 空灵 pad/闪烁音）；SFX：点击/进入/答对/答错/任务推进/金币/弹入/脚步/跟读；HUD 新增 🔊 静音按钮，持久化 `englishverse.sound.v1`；首次手势后解锁 AudioContext，切场景淡出防爆音 |
| 逐词反馈 | `coach.js` 新增 `wordFeedback()`：把玩家原句拆成词块，绿色 = 命中关键词、红色删除线 = 被语法纠正、中性 = 其他词；教练面板以 chips 展示 |
| 跟读练习（shadowing） | 教练面板「🎧 跟读练习」：0.78× 慢速示范 → 自动进入识别（说完自动结束，超时保护）→ `Coach.shadowScore` 计算相似度百分比与分级建议；结果卡片支持「再跟读一次 / 下一句」；跟读会暂停自动跳下一步，避免抢话 |
| 生词本 SRS | 生词本字段升级 `box/due/right/wrong`（旧数据自动迁移）：答对 box+1，下次间隔 1→3→7→21→60 天；答错/看答案 box-1 且 10 分钟后重考，并排到本轮末尾再考一次；复习界面支持看中文拼写 / 听音+首字母遮罩拼写、🔊 重听、看答案、掌握度圆点、进度条、结算 XP 与待复习数；列表显示掌握度 pips 与到期状态 |
| 口音联动 | HUD 地点栏追加场景口音标识（美式/英式/澳式），语音合成按场景 `locale` 选音色（`Speech.setLocale`） |
| 场景细节 | 咖啡馆增加地毯、餐桌杯盘、收银机、小费罐、餐巾架、后墙两块菜单板、右墙小窗、四角绿植；双角色站位通过场景 `built.npcs` 精确定位 |
| 验证 | WebGPU 后端；14 场景逐一进入/退出零报错，13 套环境音随场景切换；咖啡馆完整任务链（Emma 点单 → Sam 取餐结账 → 任务完成 2/2、杯/小票道具按时出现、+35 XP 奖励）实测通过；分支追问、手动/自动下一句、逐词 token 配色、跟读流程（含麦克风被拒降级）、SRS 对/错/重排/结算全流程实测通过；静音按钮与持久化、脚步声、音频解锁实测通过；cafe 高画质 headless fps 73（与 S15 基线一致） |

### 新增默认约定
- 音频统一走 `js/audio.js`（`Sound.setTheme(theme)` / `Sound.sfx(name)` / `Sound.toggle()`），场景与交互不要直接 `new AudioContext()` 或引入外部音频文件；静音状态由 `Sound` 统一持久化。
- 多 NPC 场景在 builder 返回 `npcs: [{ x, z, ry }, ...]`（第 1 位仍可用 `npc`）；交互点写 `{ act: "talk", npc: i }` 即可绑定对应角色。
- 场景任务写在 `scene.quest`，每步 `{ id, type: "talk"|"act", npc?, act?, text, doneToast? }`；道具 `step` 与任务步序号对齐（`World.advanceStep` 由任务推进驱动）。

## S19 精品化：AI 教练 + 端侧语音 + 电影级画面 + 完整游戏外壳
> 对标 jimao（完整 HUD / 四态菜单 / 设置面板 / 行动评级 / 指引系统）与 crimson-loong（电影调色 / 镜头语言 / 程序化配乐），把 EnglishVerse 从"能玩"推到"作品"。

| 方向 | 实现 |
|---|---|
| AI 教练层（LLM 评审） | 新增 `js/ai.js`：OpenAI 兼容 / Ollama 可配置（`localStorage englishverse.ai.v1`）；`AI.review()` 返回与本地教练同结构的结果（score/level/verdict/fixes/tips/better/praise/passed），`AI.followup()` 让 NPC 对**剧本外**的话自由回应；超时用 `AbortController`，任何失败一律 `resolve(null)` 并回退本地规则引擎；400/422 时自动去掉 `response_format` 重试一次；设置面板可填地址/模型/Key 并「测试连接」 |
| AI 与本地双引擎协同 | 本地规则**先出即时反馈**（零延迟），AI 结果异步到达后覆盖评分/纠正/地道说法并打 `AI` 徽章；逐词 token 始终用本地引擎（词级对齐更稳）；本地判失败但 AI 判通过时自动解锁推进；AI 不可用/超时游戏完全不受影响 |
| 端侧语音识别（Whisper） | 新增 `js/mic.js`（getUserMedia + AnalyserNode 电平 + ScriptProcessor 采集 + OfflineAudioContext 重采样到 16k）与 `js/asr.js`（transformers.js 动态 import，whisper-base/tiny 可选，WebGPU→wasm 回退链，模型写入浏览器 Cache Storage 后**离线可用**，`load()` 永不 throw）；对话层新增 🎤 电平条与「🎙️ 本地识别 · Whisper / 云端识别 / 键盘输入」状态 chip（点击进设置）；设置面板可选识别引擎与模型、显示下载进度；本地失败自动回退浏览器识别 |
| 电影级后期 | 引擎切到 **AgX 色调映射**（曝光 ×1.18 补偿）+ 新后期链：**景深（对话时背景奶油虚化）→ Bloom → 暗角 → 镜头色差 → 锐化 → 饱和 → AgX → 胶片 S 曲线/分离色调/颗粒**；低画质档自动收敛色差/锐化/Bloom 强度；后期链**只在启动构建一次**（重建会反复分配全屏 RenderTarget 导致显存耗尽），景深开关只改 uniform |
| 程序化配乐 | 新增 `js/music.js`：14 套主题配乐（hub 太空 pad / cafe 爵士钢琴+行走贝斯+鼓刷 / pub 四踩鼓+锯齿贝斯 / beach 明亮长 pad+海鸥滑音 / stage 弦乐缓起 …），前瞻式排程避免漂移，切场景交叉淡入淡出 0.9s/1.4s，`setIntensity()` 在 NPC 说话时把音乐压低变闷（0.32） |
| 游戏外壳（jimao 四态菜单） | **标题页**（海报式排版 + 电影黑边 + 开始/继续/设置/玩法）、**暂停菜单**（Esc，继续/设置/返回大厅/回到标题）、**设置面板**（画质档位、电影景深、鼠标灵敏度、整体音量、配乐音量、语音引擎与模型、AI 教练全套配置、重置文件/清空生词本，全部即时生效并持久化 `englishverse.settings.v1`）、**任务简报卡**（进入场景前的场景名/口音/目标/步骤/角色名单 + 开始按钮） |
| 世界空间目标指引 | 新增 `js/world/marker.js`：目标 NPC 头顶悬浮旋转菱形 + 光晕 + 指引光柱；HUD 侧 `#targetPin` 把世界坐标投影到屏幕（跟随/边缘停靠 + 实时距离），顶部 `#compass` 罗盘条按相对方位滑动标记；无任务场景自动指向第一位角色；对话中/大厅/任务完成自动隐藏 |
| 行动评级 + 成就系统 | 新增 `js/progress.js`：综合分 = 平均分 60% + 任务完成 15% + 重试少 15% + 用时合理 10%（低分额外惩罚）→ **干净利落 / 精准果断 / 险象环生** 三档 + 中文依据；25 个成就（练习/准确/词汇/探索/跟读/连击六类，带进度）；结算页显示评级徽章与解锁成就并逐条 toast；HUD 📊 打开「学习文件」页（总览 + 成就墙 + 场景记录 + 评级历史） |
| 角色表演 | 语音合成词边界事件（`Speech.speak(opts.onWord)`）驱动 `World.viseme()` → 角色口型按词开合，替代原来的正弦假张合；对话时引擎景深聚焦到 NPC（focus 2.7 / bokeh 3.0），结束复位 |
| 验证 | AgX+景深+色差+锐化链路：14 场景进入/退出、标题→场景→暂停→设置→文件全流程零报错；咖啡馆完整任务链与评级（精准果断 73 / 干净利落 93）；本地 AI 接线用 mock OpenAI 服务实测（评分 94 覆盖、AI 徽章、纠正与建议渲染、剧本外追问 NPC 中文翻译回应）；AI 不可达时本地反馈不受影响；DOF 连续开关 3 次无显存异常；headless 高画质 **fps 79**（与 S18 基线一致）；截图像素统计：咖啡馆 mean RGB 137/120/101、海滩 137/141/139，无压黑、过曝像素 <0.1% |

### 新增默认约定（S19）
- AI 能力统一走 `js/ai.js`（`AI.review` / `AI.followup` / `AI.testConnection`），**必须保留本地规则降级**：任何 AI 调用都按"可失败"处理，禁止阻塞对话流程。
- 语音输入统一走 `Game.beginListen()/endListen()`，由 `effectiveVoice()` 决定 webspeech / local(Whisper) / keyboard；不要绕过它直接调 `Speech.startListen`。
- 配乐统一走 `js/music.js`（`Music.setTheme(theme)` / `setIntensity(v)`），与环境音 `Sound` 分总线；新场景 theme 若要在音乐层有专属曲子，需在 `music.js` 的主题表补一条。
- 后期链禁止运行时重建（显存安全）；需要开关的效果请只改 uniform。
- 学习数据统一走 `js/progress.js`，结算必须调 `Progress.recordSession(payload)`；payload 新增可选字段 `shadowBest / srsCorrect / keyboardOnly / aiUsed` 用于成就判定。



---

## S20 · 观感与手感修复（去「玻璃瓶」、提速、补碰撞）

针对反馈「画面像隔着玻璃瓶一样糊、走得太慢、人可以直接穿过物体」，逐条定位到具体成因并修复。

| 项目 | 实施 |
|---|---|
| 全屏毛玻璃遮罩（最直接成因） | `#briefCard` 原来是 `inset:0` + `backdrop-filter: blur(5px)` + 55% 暗罩，进入场景后整块盖在 3D 画面上（实测 computed style 确认）。改为**外层只做径向压暗、不做 blur**，毛玻璃下放到卡片本体；`#objective`/`.coach`/`.npc-head`/`.msg` 的 14~20px 模糊收敛到 8~10px |
| 渲染分辨率被压低 | `QL` 下限 0.5 → 0.75（0.5 档在 1080p 等于把画面糊成马赛克）；`PIXEL_BUDGET` 3.2MP → 4.4MP；像素比**下限锁定 1.0**（浏览器缩放到 90% 时 `devicePixelRatio=0.9`，照抄会渲染 0.9× 再拉伸，直接发虚）；`maxDpr` 1.5 → 2 |
| 自适应降档误判 | 30Hz 屏 / 垂直同步下帧间隔恒为 33ms，旧的固定 21.5ms 判据会一直误判「太慢」而反复降分辨率。改为以「实测最快帧间隔」为基准（`bestDt`，缓慢上浮自适应），慢屏不再误降档 |
| 边缘锯齿 | 场景 Pass 开 **MSAA 4x**（`pass(scene, camera, { samples: 4 })`），WebGPU 后期链默认 1x 采样 |
| 常驻景深的性能与糊感 | 官方 `dof()` 内部常驻 **7 个全屏 RenderTarget 且每帧无条件跑 7 个 pass**（bokeh=0 也照跑）。换成自写的 `cheapDof()`：单个 `Fn` 内 8 次固定圈采样，基于 `viewZNode` 的 CoC，bokeh=0 时零虚化；采样点用常量 `vec2` 展开（`uniformArray + Loop` 在本版 TSL 取值不可靠，实测会把画面压暗 30 点） |
| 镜头特效过量 | 色差 0.55 → 0.16、颗粒上限 0.02（场景里 0.03~0.045 的颗粒在 1080p 会糊成噪点）、Bloom 强度上限 0.42 且阈值不低于 0.86、暗角上限 0.7 且起点外移到 0.62（原来的 0.9~0.98 暗角 + 强色差正是「透过镜头/玻璃瓶看」的来源）、锐化 0.22 → 0.34 |
| 色调映射 | AgX → **ACESFilmic**（与参考项目 crimson-loong 一致），黑位更实、层次更硬朗；曝光按 0.9 系数回压避免过曝 |
| 移动太慢 | 步行 2.15 → **3.2 m/s**，奔跑 4.4 → **5.8 m/s**，加速系数 10 → 16（起步更跟手），相机跟随 lag 8 → 12；角色走路步频改为**与真实速度挂钩**（原先固定 6.5 rad/s，跑起来像滑步），摆臂/屈膝幅度随速度增大 |
| 人物穿模 | scenes/* 原先完全返回空碰撞体。新增 `K.buildColliders(root)`：在 `mergeStatic` **之前**提取静态碰撞代理——顶层子节点整体取世界 AABB（组合家具得到完整占位），超大块（房间壳体/天空穹顶/海面）拆到网格级再筛；过滤高度 <0.35（地毯/贴片/路面）、悬空 >1.8（吊灯/吊牌）、面积 >250㎡，并跳过 `noMerge`（光柱/光晕/贴片等特效，实测光柱曾生成 4.9×3.8 的假碰撞体）。`player.setBoxes()` 用圆-旋转盒最小穿透轴解算 + 两轮迭代，贴墙可顺势滑动 |
| 行走边界 | 室内从 `roomShell` 写入的 `roomBounds` 自动生成距墙 0.5m 的矩形边界；室外（street/beach/airport）与演讲场（stage）补显式 `bounds`，不再能走出场景 |
| 验证 | 咖啡馆/酒吧/街头/机场/演讲场逐场景进入：碰撞体 23 / 14 / 50 / 32 / 32，出生点无被推挤，控制台 0 报错；步行实测 3.2 m/s（1.2s 位移 3.55m 含加速段）、奔跑可撞停于吧台前；传送到墙内 (5.9,0) 被推回 (5.5,0)、椅子前停在 z=4.06；景深开/关画面平均亮度 70.7 / 70.6（不再压暗），DOF 只改 uniform 零重建 |

### 新增默认约定（S20）
- 场景几何**默认参与碰撞**：新增家具请用 `K.box/cyl/`group` 组合，特效（光柱、光晕、贴片、接触阴影）必须带 `userData.noMerge` 或 `userData.noCollide`，否则会被当成实体挡住玩家。
- 碰撞代理必须在 `K.mergeStatic(stageGroup)` **之前**提取（合并会把网格从父节点摘走）。
- 新增场景请返回 `bounds`；室内若用 `K.roomShell` 可省略（自动按房间尺寸生成）。
- 观感调整优先走 uniform（引擎侧已对 bloom/暗角/颗粒/色差设上限），不要在场景里把强度写回 0.8+。
- 后期链禁止运行时重建的约定**继续有效**，景深已改为零 RT 的自写实现。

---

## S21 · 第一人称射击式操作 + 第一人称视角

反馈：「往后的方向改成倒退，人物朝向还是不变，改变人物朝向的只有左、右方向；目前全部都是第三人称视角，增加第一人称视角的选项」。

| 项目 | 实施 |
|---|---|
| 前后 / 左右语义重定义 | `W/S`（或 ↑↓）改为沿**视线方向**前进 / 倒退：倒退是「倒着走」，人物朝向保持不变；`A/D`（或 ←→）不再横向平移，改为**转向**（2.7 rad/s），是唯一改变人物朝向的按键（鼠标转视角同样带动朝向） |
| 人物朝向解耦 | 删除「朝向 = 速度方向」的写法，改为 `avatar.rotation.y → cam.yaw + π`（朝向恒等于视线方向），进场景时 `setYaw` 直接对齐，避免进场转身 |
| 倒退步态 | `state.back` 传给角色，倒退时步频反向（脚往后蹬），手臂/膝盖摆动同步反向 |
| 第一人称视角 | `player.setView("first" / "third")`：`cam.view` 切换，相机放到眼高 1.62m，视线按 yaw/pitch 自由看，FOV 55 → 72，走路带轻微头部起伏与侧摆；第一人称隐藏自身模型（避免看到后脑勺），滚轮改为调视野（55~95，狙击镜式推近）；俯仰范围放宽到 -0.85~0.80（可擡头看天花板） |
| 对话兼容 | 第一人称下进入对话时相机原地看向 NPC 头部（不再切过肩机位），NPC 仍转向玩家 |
| 入口 | 设置面板「操作」新增**视角**下拉（第三人称 / 第一人称）；场景内按 **V** 键随时切换并弹提示；两者写入 `SET.view` 持久化；第一人称常驻淡准星（`body.fp`） |
| 顺带修正 | 自适应画质判据收紧为 `clamp(bestDt*1.5, 0.0215, 0.05)`：30Hz 屏不再误降档，但真卡到个位数帧的机器仍会降档（原先 `max(0.0215, bestDt*1.5)` 在 4fps 机器上永远不会降） |
| 验证 | 咖啡馆实测：按 S 3 秒 → z 由 0.00 增至 0.36（倒退）且 `rotation.y` 恒为 3.142（朝向未变）、`state.back=true`；按 A 2.5 秒 → yaw 0 → 0.27、人物朝向同步到 3.359 且无横向位移；按 V → `view=first`、自身模型隐藏、FOV=72、相机 y=1.62 且与人物同位、`body.fp` 生效；对话中相机眼高看向 NPC；再按 V 还原第三人称（模型恢复、FOV=55）；设置面板切换同样生效并写入存档；控制台 0 报错 |

## S22 · 场景写实化 + 第一人称 360° + 对话重影修复

反馈：「场景太单调了，都是规则几何形状，跟我要想要的模拟真实世界的效果相差太远；npc 太单调，每个场景都是一个对话者」。另修两个 bug：第一人称上下俯仰受限、面对面说话时人物和头顶文字重影。

### Bug 修复

| 项目 | 实施 |
|---|---|
| 第一人称立体视野 | 俯仰限位从 -0.85/0.80 放宽到 **±(π/2-0.05)**（±87°，`PITCH_LIMIT_FIRST`）；`placeFirst()` 改用 `applyFirstOrientation()` 显式 `YXZ` 欧拉 + 四元数（±90° 附近 `lookAt` 会因 up 共线翻转）；切换视角不再重置俯仰。实测鼠标拖拽 pitch 到 ±1.521、`getWorldDirection().y=±0.999` 无翻转 |
| 对话重影（4 根因） | ① 景深固定焦点 2.7m 而 NPC 仅 0.9m → CoC 0.9 把人物整体虚化出白边：新增 `engine.setFocusDistance(d)` 每帧缓动跟随主体真实距离，cheapDof 半径 0.0035、混合上限 0.62；② 色差 `uCA=0.16` 把字晕劈成双色副本 → 降到 0.05（档位 0/1/2 = 0/0.025/0.05）；③ 名牌 Sprite(1.86) 与气泡(2.02) 面板叠印 → 气泡升到 2.08 且**对话中 3D 名牌/气泡全部隐藏**，字幕交给 DOM 层（退出恢复）；④ `#targetPin.hidden` 被内联 opacity 覆盖 → `!important`；`TEX.plate` 字晕 24px→4px |

### 场景写实化（对标 jimao / crimson-loong 的可移植技术，全部 TSL/WebGPU 程序化）

| 项目 | 实施 |
|---|---|
| 软倒角盒体 `cboxGeo()` | 移植 jimao `p3()`：每角 3 个轴向顶点内缩 + 12 条棱倒角带 + 8 个三向角，绕序按法线自动校正。**`K.box()` 默认走倒角**，全项目数百个盒体一次性获得真实边缘高光（规则盒的硬直角高光是塑料感最大来源）。UV 保持 0..1 面归一化，贴图材质零改动 |
| 车削旋转体 `lathe()` | 轮廓 [[r,y],…] 旋转体：桌腿（上粗下细+收分）、凳面（外翻沿）、陶盆、灯座、灯罩等 |
| 平行传输扫掠管 `tube()` | 移植 crimson-loong `tubeGeo`（法向量逐点投影到新法平面，折线不翻转），radii 数组做锥度：椅背立柱/椅腿、树枝（根盘外扩+收分+弯干）、路灯弯臂、行人手臂腿 |
| 有机形变 `jitterGeo()` | CPU 3D value noise 沿法线抖动 + 重算法线：树冠 icosahedron 团块、可传参 `box({jitter})` |
| 叶片几何 | `plant()` 从锥体改为**弯曲条带面片**（抛物线下垂 + 宽度收尖 + 双面材质）；盆为车削轮廓 |
| 家具重制 | `table()`：厚台面+裙板+车削腿（可 pedestal 中柱）；`chair()`：软倒角坐垫+弧形排列背板条+管状腿；`sofa()`：底座+胶囊扶手+分体坐垫+16° 后仰靠枕+小木脚；`stool()`：车削凳面+斜撑 |
| 车辆重制 | 车身大倒角+楔形引擎盖/尾箱+斜面前后风挡+胶囊后视镜+保险杠+轮胎/轮毂/轴头+大灯尾灯灯片+车牌+排气管 |
| 建筑细节 | `buildingBlock()` 增加楼层腰线（随机间距）、屋顶女儿墙、水箱、空调机组 |
| 顶点脏化 | `mergeStatic` 阶段 2 顶点色写入时叠加 jimao `hv()` 式处理：贴地压暗（0~1.1m 渐亮）+ 大尺度污渍噪声 + 稀疏锈斑色相偏移（R↑G↓B↓）+ 每网格 ±3% 明度差，纯色家具/墙体摆脱「流水线复制品」感 |
| 路灯 | 铸铁底座（车削）+ 直杆 + 梯形灯罩 + 四面发光玻璃 |

### 关键 bug：`put()` 高度覆盖（历史遗留，本轮定位）

`put()` 直接 `position.set(x,y,z)` 覆盖 `box()/cyl()/wall()` 预设的 y —— 凡是 `put(g, K.box(...,h), x, 0, z)` 写法，物件**整体沉入地面**：柜台半埋（实测 y∈[-0.49,0.5]）、货架商品全在地里、桌上杯碟沉进地毯、**墙体只剩半截**（餐厅上半墙全黑）。修复：几何工厂写入 `userData.__yBase`（底面+半高），`put()` 在 y===0 且存在 `__yBase` 时沿用几何高度；显式 y≠0 仍以 put 为准。一处修复覆盖全部历史调用点，全场景家具/墙体一次性归位。

### NPC 多样化

每个场景在主线 NPC 之外追加 **1 位氛围角色**（`data.js` 尾部 `BYSTANDERS` 表统一挂载，追加在数组尾部、主线 quest 索引不受影响）：咖啡馆作家 Leo、街头花摊 Grace、便利店学生 Noah、快餐店食客 Ava、出租屋邻居陈先生、诊所护士 Kate、酒店行李员 Oscar、派对 DJ Zoe、酒吧老主顾 Doug、海滩冲浪教练 Kai、面试 HR Linda、会议室实习生 Ryan、机场安检员 Diaz、辩论计时员 Ella —— 均带独立 2 回合闲聊脚本（expect/keywords/alt 结构与主线一致）。`world.js` 未显式给位时在主角旁左右交替错位生成。

### 验证

咖啡馆 / 街头 / 酒吧 / 快餐店 / 派对 / 海滩 / 机场 / 诊所 / 辩论 9 场景实机走查：控制台 **0 error**；NPC 数量 2（咖啡馆 3）全部生成并注册交互点；截图确认桌面/杯碟/商品/糕点柜归位、墙体全高、家具倒角与顶点脏化生效、树木/路灯/车辆形态自然。

## S23 · 相机穿墙遮挡 + 全局灯光收敛（去光污染）

### 1. 第三人称相机被墙 / 物体挡住

- 根因：`player.placeCamera()` 只把相机放在角色身后固定偏移（`cam.dist*1.15 ≈ 3.45m`），完全不做遮挡检测；角色背靠墙时镜头直接落到墙外，画面被墙背面糊住。
- 修复：`buildColliders` 的碰撞盒补 `top`（max.y）；`player.js` 新增 `rayBoxEnterT()` 对**高于视线（top ≥ 1.9m）**的障碍做 2D 线段 vs 旋转矩形（按 `CAM_R=0.26` 扩张）求交，每帧从角色头部（y+1.55）向理想机位扫描，取最小命中比例；`allowed = max(0.45, fullDist*safeT - 0.16)`。被挡时**立即拉近**（不能穿墙），解除后以 `exp(-5dt)` 缓动恢复；距离 < 0.85m 时临时隐藏角色本体避免后脑勺穿模（`camHideSelf`，`setView` / `reset` 同步状态）。低矮家具（桌/椅/凳）不参与遮挡，镜头不会为它们乱拉近。
- 验证：咖啡馆 (0, 4.9) 贴南墙、yaw=0（镜头方向正对墙）→ 相机 z=5.33（墙面 z=5.38，未穿墙）、`avatarVisible=false`；正常站位移回后视角恢复全距。

### 2. 灯光炫目 / 光污染 → 柔和漫反射

| 项目 | 实施 |
|---|---|
| 点光源 | `interiors.js pointLight()` 统一 `intensity * 0.45` 并记 `userData.baseIntensity`；`party` 闪烁灯改用 baseIntensity（原先硬编码 46/30 绕过缩放）；机场主点光 52→22 |
| 主光 | 室内 `envOf` sun ×0.62、室外 ×0.72 |
| 环境漫反射 | 室内 ambient ×1.22、hemi ×1.08、envI ×1.15；室外 ambient ×1.05、hemi ×0.98、envI ×1.06 —— 亮度交给均匀环境光/半球光 |
| 灯具自发光 / 光晕 | `ceilingLamp` 1.6→0.85 + 光晕 3.2×/0.4→2.0×/0.14；`ceilingStrip` 强度 ×0.58 + 光晕 0.28→0.12；`pendantLamp` 灯罩 1.1→0.62、灯泡 3.2→1.5、光晕 2.1/0.55→1.5/0.22；`lampPost` 2.0→1.25 + 光晕 0.5→0.2；`hangingSign` 光晕 0.35→0.15；酒店吊灯 4.5/0.42→3.0/0.2；派对镜球 3.4/0.5→2.4/0.26；台灯 0.62/0.34→0.52/0.22 |
| Bloom | `uStrength` 0.62→0.34、`uThreshold` 0.8→0.9；`applyEnv` 夹取改为 `strength ≤ 0.26`、`threshold ≥ 0.9`；室内/室外默认 post 同步收敛 |
| 验证 | 咖啡馆 / 酒吧 / 街头 实机截图：灯具不再过曝成白团、顶面无大片光晕、墙面地面亮度均匀柔和；控制台 0 error |

## S24 · 设置下拉列表配色 + 第一人称俯仰到满 90°

- **下拉列表**：`css/style.css` 给 `html, body` 加 `color-scheme: dark`（原生弹层 / 滚动条跟随深色）；`.sp-row select` 改自绘深色底 + SVG 箭头（原原生箭头在深底上发黑看不清）；`.sp-row select option` 深底浅字、`:checked` 高亮色，Windows Chrome 的白色弹层不再与深色面板冲突。
- **俯仰角**：`PITCH_LIMIT_FIRST` 由 `π/2 - 0.05`（87.1°）改为 **`π/2`（正 90°）**；姿态用 `YXZ` 四元数写入，±90° 时不走 `lookAt`，无翻转。实测拖拽 pitch 到 ±1.5708、`getWorldDirection().y = ±1`（正上 / 正下）。
- **俯仰角仍然只有 ±45°？** 两个原因：① 默认视角是第三人称，其上限仍是 `0.85 rad`（≈48.7°），S24 只改了第一人称；② 第一人称指针锁定俯仰灵敏度 `PITCH_SENS = 0.0018 rad/px`，一次鼠标滑动（约 400px）物理上只能转 40~50°。修复：`PITCH_LIMIT_THIRD` 提到 `π/2 - 0.02`（两种视角都到 ±88.9°）；`PITCH_SENS` 0.0018→0.0038、拖拽纵轴 0.0032→0.0046（一次滑动即可到顶/底）；第三人称增加天花板/地板高度夹取（`roomShell.userData.roomBounds.h` → `player.setCeiling()`，相机 y 夹在 `[0.28, h-0.25]`），大俯仰不穿屋顶/地板。实测：第一人称 pitch ±1.571 → dirY ±1；第三人称 pitch ±1.551、相机 y=2.87 / 0.62。

## S25 · 移除「电影景深」（离焦区域虚化 + 文字重影）

- 反馈：不在焦点上的画面发虚、有重影（机场航班板 / 名牌文字出现多个错位副本）。
- 根因：对话时 `engine.setFocus(2.7, 1.2)` 打开 `cheapDof` —— 8 点固定圈采样 + 最高 62% 混合，离散采样把高对比度文字劈成 8 个错位副本（重影），且对话时背景告示牌/文字全被糊掉。
- 修复：整条移除景深（引擎 `cheapDof` / `uDof*` / `setDof` / `setFocus` / `setFocusDistance` / `viewZNode`；`world.js` 每帧焦点跟随；`game.js` 对话焦点与设置项；`index.html` 设置面板「电影景深」行）。后期链变为：场景 → Bloom → 暗角 → 色差 → 锐化 → 饱和 → ACES → 调色。
- 验证：机场（自由 + 对话两种状态）截图：航班板、名牌文字清晰无重影；控制台 0 error。

## S26 · 转向手感优化（更跟手）

- 反馈：「转动视野时，画面有点不跟手」。
- 排查：相机朝向直接由 `cam.yaw/cam.pitch` 驱动，无平滑/滞后代码（第三人称直接 set + lookAt，第一人称直接写四元数）。可疑点集中在输入链路与 GPU 帧时间。
- 修复（`player.js`）：
  - 指针锁定原始输入：`requestPointerLock({ unadjustedMovement: true })`（绕开系统鼠标加速/平滑），不支持时自动回退普通锁定；
  - 去掉「任意一帧 movement > 300px 就整帧丢弃」的过滤（快速甩鼠标会丢帧 → 画面跟不上手），改为只跳过锁定后首帧 + 单帧钳制 ±240px；
  - 水平/俯仰灵敏度统一为 `0.0032 rad/px`（原先水平 0.0022 / 俯仰 0.0038 不一致）；
  - 角色转身跟随 `dt*14` → `dt*22`，减少第三人称下人物转头慢半拍的观感。
- 性能减压（`engine.js`）：MSAA 4x → 2x；像素预算 4.4MP → 3.6MP，降低 GPU 帧时间与输入延迟。
- 验证：页面加载 / 进入咖啡馆正常，拖拽 150px → yaw 变化 0.63 rad（与 0.0042 拖拽灵敏度一致），控制台 0 error。

## S28 · A/D 改为左右平移（Strafe）

- 反馈：「把左右方向改为平移，不改方向」。
- 修复（`player.js` `update()`）：去掉 A/D 改 `cam.yaw` 的转向逻辑（`TURN_RATE` 常量一并删除）；新增 `fx` 轴 —— 右方 = `(cos yaw, -sin yaw)`，与前方 `(-sin yaw, -cos yaw)` 合成 `desired` 并归一化（斜走不加速）。人物朝向仍只跟随 `cam.yaw`（鼠标），A/D 平移不改变视线与人物朝向。
- 验证：咖啡馆 yaw=0 时按 D 0.6s → x 0→1.98、z 不变、yaw=0、角色 rotation.y=3.142 不变；按 A 回到 x≈0。

## S29 · 单词本复习无法输入空格

- 反馈：「复习单词不能输入空格」。
- 根因：全局 `keydown` 把空格截走开麦（`beginListen()` + `preventDefault()`），没有判断焦点是否在输入框；顺带在 `#rvInput` 里打 e 会触发场景交互、打 WASD 会让角色走动。
- 修复：`game.js` 新增 `isTyping(e)`（INPUT / TEXTAREA / contentEditable）——空格开麦、空格 keyup、V 切视角遇到输入框直接放行；`world.js` 的 E 交互键与 `player.js` 的 WASD 移动键同样在输入框聚焦时不响应。
- 验证：咖啡馆打开单词本 → 开始复习 → `#rvInput` 输入 `look for` 完整保留空格，控制台 0 error。

## S30 · NPC 头像写实化（脸不再是「双泡脸 + 碗盖头」）

- 反馈：「人物头像太不像人了」。
- 根因（`avatar.js`）：头部由「大气球颅骨 + 小下巴球」两个球体拼接，脸型是鸡蛋；五官（鼻球 / 盒状眉 / 胶囊唇）是手填的绝对坐标常数，跟脸面对不上 —— 眉毛埋进肉里、鼻子浮在脸外；头发是一颗更大的椭球扣在头上像碗盖；眼白发光过强像两颗灯泡。
- 修复（`avatar.js`，全部程序化，零外部模型）：
  - **头骨曲面单一来源**：新增 `skullPoint(ux,uy,uz)` 统一生成颅骨曲面，`HC = {hx:0.072, hy:0.113, hz:0.092}`（头宽 14.4cm / 头高 22.6cm，按人体测量比例缩放）。
  - **五官雕进同一张曲面**：眉弓隆起、眼窝凹陷、鼻梁隆起、鼻头、鼻翼、鼻孔、鼻底沟、唇缝、上下唇、人中沟、下巴前突 —— 全部作为颅骨曲面的 z 方向位移，五官与脸在几何上属于同一张脸，不可能再浮出或陷入。
  - **解析反查贴合点**：新增 `surfaceZ(x, y)`，利用 `x` 只由 `ux` 决定、`y` 只由 `uy` 决定的性质反解曲面前沿 z，五官（眼白/虹膜/睫毛线/眉/唇线/鼻孔/眼镜）全部贴面放置。
  - **眼睛改为杏仁眼裂**：眼白压扁成杏仁（`scale(1.0,0.5,0.5)`），上眼睑壳 + 弧形睫毛线 + 下眼线，虹膜 4.6mm / 瞳孔 2.2mm（原先 9.2mm/4.4mm 属卡通大眼）。
  - **眉毛**：弧形 Tube（`CatmullRomCurve3`）贴在眉弓上，每条眉用 Group 作枢轴，`rotation.z` 绕眉心倾斜（情绪动画可用），管径 1mm。
  - **头发贴合颅骨**：`makeHairCap()` 沿 `skullPoint` 铺一层带厚度的壳，发际线按方位角平滑函数定义（正面留额、两侧鬓角、后脑包到后颈），不再有「美人尖」尖角；short/side/bob/ponytail/bun/long 六种发型尺寸同步缩放。
  - **材质修正**：眼白发光 0.22→0.07、瞳孔/高光降亮、嘴唇降饱和（`shade(skin,-0.13,0.02)`）、鼻孔/内耳用深一档肤色。
- 验证：新增独立探针页 `_avatar_probe.html`（可调机位 / 发型）逐轮截图迭代；成品近景具备眉弓、眼窝、鼻梁、唇线、下巴的人脸结构，短发与 bob 发型均正常；游戏内咖啡馆第三人称近景渲染正确；6 个场景（cafe/interview/airport/clinic/restaurant/hotel）切换 + 触发 angry/happy 情绪 + 说话动画，控制台 0 error、93 fps。

## S31 · 头像头形修正（头太小 + 颅顶是尖的像鸡蛋）

- 反馈：「头太小了，并且头顶是尖的，像个鸡蛋」。
- 根因：`HC.hy`（纵向半径）比 `HC.hx`（横向）大 1.5 倍，普通椭球在纵向拉长后顶端必然收成锥形 —— 这就是「鸡蛋」的来源；同时头宽只有 14.4cm，比真实头宽（16.6cm）小了两成，视觉上头显得更小。
- 修复（`avatar.js`）：
  - **截面换成圆角超椭球**：新增 `skullRadius(uy) = (1-|uy|^2.5)^(1/2.5)`，同一高度下比普通椭球多保留 12% 宽度，颅顶成为圆穹顶而不是尖锥；
  - **尺寸按人体测量重设**：`HC = { hx: 0.084, hy: 0.114, hz: 0.097 }`（头宽 16.8cm / 头高 22.8cm / 头深 19.4cm）；
  - **下颌收放缓**：`xScaleAt()` 的收窄指数从 1.1 提到 1.9、系数 0.42→0.26 —— 之前收窄太快，下巴被收成尖；下巴前突系数也从 0.16 降到 0.14；
  - **五官随头骨整体下移**：`EYE/BROW/MOUTH` 与 `SL` 全部按新的 `HC.y` 重算，鼻梁宽度 12.5mm→7.5mm、鼻头凸起 7.5→5.0mm、眉弓 6.2→5.0mm（原先过宽过凸像猪鼻）、眉管径 1.0→0.8mm、虹膜 4.6→4.2mm；
  - **脖子改用 Lathe 放样**（上细下粗的圆锥过渡），长度 9.5cm→9.1cm 并缩短，避免圆柱硬边与「长颈」感；
  - `surfaceZ()` 同步改为超椭球反解（`uz = sqrt(radial² - ux²)`），五官贴面依然精确。
- 验证：探针页近景截图确认颅顶圆钝、下颌有颌角不再尖、脸长宽比正常；游戏内咖啡馆第三人称近景正确；7 个场景（cafe/interview/airport/clinic/restaurant/hotel/apartment）切换 + 情绪 + 说话动画，控制台 0 error、119 fps。

## S32 · 句型工坊：《12句英文解构法》方法融入

- 需求：「12句英文解构法｜句型替换与造句训练手册（加强版），从互联网上搜索这本书，把这本书的内容方法精髓融入到这个游戏当中。」
- 调研：该书未公开电子全文，但属 LiveABC「解构英文」系列（五大基本句型 + 句型替换 / 造句训练），公开样章的方法骨架很清晰：**① 先找主语、再找动词，剥掉修饰成分露出句子骨架 → ② 骨架落到 12 个核心句型 → ③ 同一语意换一种句型重说（替换） → ④ 用该句型自己造句**。本节即按此四步融入游戏。
- 新增文件：
  - `js/patterns.js`（数据层）：`PATTERN_BOOK` 四条口诀；`PATTERNS` 12 个句型（五大基本句型 1~5 + 七大扩张式 6~12：介词短语 / There be / 现在完成 / 现在进行 / 一般过去 / 被动 / 复合句），每个含公式、说明、注意点、常见动词、游戏场景例句、可换型的提示；`PATTERN_SCENES` 13 个场景词汇包；`PATTERN_TASKS` 10 道替换题；`PATTERN_BUILD` 10 道造句题。
  - `js/patternEngine.js`（解构引擎，纯规则、离线）：缩写拆分（I'd → I would）→ 疑问句语序还原（Can I get…）→ 找主语 / 主动词（助动词 + 通勤动词 + 不规则过去式反查）→ 切分主句 / 从句（because / so / and but or / 关系词）→ 逐段标出 S / V / O / IO / DO / SC / OC / prep / adv；`match()` 判定 12 句型之一；`transform()` 把句子换成另一句型（主动↔被动、进行式、完成式、过去式、There be；状态动词会拒绝变进行式）；`score()` 对造句 / 替换批改（句型 55 + 关键结构 25 + 参考句 20 + 完整度）。
  - `js/patternLab.js`（界面层）：「🧩 句型工坊」弹层，4 个分页 —— ① 解构（输入任何英文句子，骨架上色 + 图例 + 同句型例句 + 「同一句意思还能怎么说」一键换型）② 句型替换（10 题，前者原句 → 目标句型，批改 + 骨架回馈）③ 造句（10 题，给公式 + 场景词汇，自己写一句，批改 + 参考例句）④ 12 句型表（口诀 + 12 张句型卡 + 例句朗读）。进度存 `englishverse.patterns.v1`，答对即时给 XP / 金币。
- 接入游戏：
  - 顶部 HUD 新增 `#btnPattern`（🧩）；`index.html` 挂载三支新脚本。
  - 对话教练面板「Try saying it like this」新增「🔍 拆这句」：把地道范例直接送进句型工坊解构（`PatternLab.openWith`）。
  - 说明页补上第 9 条玩法说明。
- 验证：
  - 引擎自测 17/17 句正确归类（p1~p12 覆盖，含 "The room feels too quiet now." / "The form must be signed before you leave." / "It's a bit late, so let's keep it short." 等难句）；10 道替换题 + 10 道造句题参考答案全部通过批改（85~90 分）。
  - 浏览器实测（`http://127.0.0.1:8123/index.html`，Playwright，1280×800）：解构 "I have a question about tonight's reservation." → 正确拆出 S/V/O/prep 并判定 S+Vt+O+prep；一键换型得到进行式并重新解构；替换题 "I need a large latte." 答对得 85 分；造句题批改 85 分并给 XP（271→291）+ 金币（24→26）；12 句型表 12 张卡正常；`openWith` 直达解构。控制台 **0 error**。

## S33 · 物体建模质感升级（借鉴 oersted-lab）

- 需求：「参考借鉴下 oersted-lab 这个项目物体建模的质感，反思下当前项目，优化下，往死里优化」。
- 反思（对照 oersted-lab 的做法）：对方每个物件都有「程序化 canvas 贴图（木纹 / 刻度盘 / 标签）+ 带倒角的挤出几何 + 多层叠件（外框包边、黄铜柱头、接线柱）+ 拉高区分度的材质（黄铜 .85 金属度 / 紫铜自带暗发光 / 绝缘体 .2 / 红黑塑料）」。反观 englishverse：家具几乎全是纯色方块（吧台 = 2 个盒子、咖啡机 = 3 个盒子、酒瓶 = 圆柱、糕点 = 方块）；多个小道具用 `put(..., y)` 与 `box()` 内置 `yBase` 冲突导致半沉进台面；木器只有地板/墙面有纹理，桌面/柜台/衣柜是塑料纯色。
- 改动：
  - **materials.js**：新增可染色程序化贴图 `TEX.woodTint()`（年轮色带 + 180 条细木纹 + 高光丝 + 3 处木节，浅底可被材质 color 任意染色）、`TEX.leatherTint()`（毛孔 + 折痕）、`TEX.gauge()`（压力表刻度盘 + 红区弧）、`TEX.clockFace()`（挂钟表盘：60 刻度 + 1~12 数字 + 品牌字）；新增缓存材质工厂 `woodMat` / `leatherMat` / `marbleMat`。
  - **kit.js 升级**：`counter` 重做为「踢脚内缩 + 木纹柜体 + 双层圆角台面（可选大理石）+ 竖向拼板缝 + 黄铜装饰钉 + 酒吧黄铜脚踏杆」；`table` 台面换木纹材质；`sofa` 换皮革贴图；`shelfPolicy` 加金属立柱/顶檐/价签条，商品改为盒装 + 罐装（车削）+ 瓶装（细颈 + 瓶盖）混合排布。
  - **kit.js 新增 11 个精细道具**（全部程序化、可被 mergeStatic 合并）：`espressoMachine()`（冲煮头 / 手柄 / 蒸汽棒弯管 / 压力表 / 指示灯 / 温杯架 + 杯子）、`pastryCase()`（木底座 + 金属框 + 玻璃 + 牛角包/玛芬/曲奇 + 价签）、`cashRegister()`（按键矩阵 + 客显屏 + 钱箱缝）、`bottle()`（车削瓶身 + 标签环 + 黄铜瓶盖）、`mug()`（杯耳 + 碟）、`poolTable()`（桌腿 + 木框 + 绿呢 + 缓冲边 + 袋口 + 黄铜角饰 + 摆球 + 球杆）、`wallClock()`（金属圈 + 表盘 + 指示针 + 黄铜轴帽）、`wardrobe()`（双门 + 门缝 + 黄铜把手 + 顶檐 + 柜脚）、`bed()`（床头板车削顶饰 + 床架 + 倒角床垫 + 被子翻边 + 双枕）、`monitor()`（支架 + 发光屏）。
  - **interiors.js 落地**：咖啡馆换咖啡机 / 甜品柜 / 收银机 / 带碟马克杯 / 挂钟；酒吧换 3 层 27 瓶带标酒瓶 + 台球桌 + 吧台黄铜脚踏；派对换带喇叭盆/橡胶折环/LED 环的音箱；出租屋换床 / 衣柜；诊所换镀铬四脚检查床 + 枕头 + 卷纸；酒店前台换大理石台面 + 一体化主机 + 黄铜服务铃，方柱改「柱础 + 柱身 + 柱头 + 黄铜箍」；餐厅换饮料机（四色灯牌 + 出液嘴 + 滴水格栅 + 纸杯塔）；便利店冷柜改瓶装饮料 + 收银台换收银机与扫码枪；办公室侧桌换显示器与键盘。顺带修正旧代码里 `put` 显式 y 与 `yBase` 冲突造成的半沉问题。
- 验证：`node --check` 三个改动文件通过；Playwright（1280×800，`?q=high`）截咖啡馆/酒吧/酒店近景确认木纹、黄铜、玻璃糕点的层次；14 个场景逐一进入 + 关闭简报，**0 error**、合并静态节点 café 418 / street 455 / shop 568、自动画质下 53 fps。

## S34 · 程序冻结（离开页面自动冻结 + 主动冻结）

- 需求：「增加离开游戏页面后整个程序冻结功能，以及主动冻结功能。」
- 设计：冻结 = 整个程序停摆，而不只是「暂停一下」。分两条触发路径：
  - **自动**：`visibilitychange`（切标签页 / 最小化）+ `window.blur`（切到别的应用，400ms 宽限，避免麦克风权限弹窗误触发）→ 自动冻结，回到页面自动解冻。
  - **主动**：HUD 新增 `⏸` 按钮 + `P` 快捷键，随时手动冻结 / 解冻。
- 改动：
  - **新增 `js/freeze.js`**（冻结控制器）：状态机（`frozen` / `reason` = manual|hidden|blur）+ 钩子机制（`on("freeze"|"unfreeze", fn)`，注册时若已冻结会立即补触发一次，避免初始化竞态）+ 遮罩 UI（`#freezeVeil`，仅手动冻结时挡幕布，切走页面时人不在屏幕前不挡）。
  - **engine.js**：新增 `setPaused(v)`。停掉的是**整个 rAF 队列**（`renderer.setAnimationLoop(null)` 只摘回调，three.js 内部 `requestAnimationFrame` 仍会空转，因此额外调用 `renderer._animation.stop()`）；解冻时重置 `lastTime`，避免冻结期间累积的巨大 dt 一次性把动画快进。
  - **world.js**：新增 `setFrozen(v)`，转发动引擎 + 玩家。
  - **player.js**：新增 `frozen` 状态。冻结时清空按键、停掉拖拽、释放指针锁定；所有输入回调（keydown / pointerdown / pointermove / wheel）与 `update()` 均拦截——否则「按住 W 时切走页面」解冻后人物会自己跑起来。
  - **audio.js**：新增 `pause()` / `resume()`——停 / 起环境音配方（`AudioContext` 不关，解除后原地续播，不重建节点）。
  - **music.js**：`Music.pause()` / `Music.play()` 已有，直接复用（停调度器 + 音乐淡出，解冻续播）。
  - **game.js**：`onFreeze` / `onUnfreeze` 统一收口——
    - 冻结时：中止语音合成与识别（`Speech.abort`）、取消本地 Whisper 麦克风会话并释放设备、**对话推进计时器与跟读超时计时器停表**（记录到期时刻，解冻后按**剩余时间**续跑，而不是从头再来）。
    - 解冻时：恢复渲染、恢复音频、按剩余时间续跑计时器；并按对话状态恢复语音——跟读被打断则重放示范并回到跟读，NPC 朗读被打断则重念当前句，若本来就轮到玩家作答则不动（避免重复播报）。
  - **index.html**：挂载 `js/freeze.js`（在 `game.js` 之前，保证 `Freeze` 先于 `Game` 就绪）、HUD 新增 `#btnFreeze`。
  - **style.css**：`.icon-btn.on`（冻结中按钮高亮为品牌色）+ `#freezeVeil` 遮罩样式。
  - **game.js 帮助页**：补第 10 条玩法说明。
- 验证：
  - `node --check` 六个改动文件全部 exit 0。
  - Playwright（`?q=medium`）实测：
    - 手动冻结 1s 内 `pipeline.render()` 调用 **0 次**；解冻后 3s 内 **97 次 / 32 fps**，与冻结前（96 次 / 32 fps）持平——无性能损失。
    - 模拟 `document.hidden=true` → 触发 `visibilitychange`：冻结中 0 帧、恢复后 30 帧 / 正常渲染。
    - 模拟 `window.blur` / `focus`：400ms 后自动冻结（reason=blur），聚焦自动解冻。
    - 场景内（咖啡馆，含 3 个 NPC）冻结 / 解冻：NPC 存活、玩家 `active=true`、**解冻后 WASD 走动恢复**；冻结期间按住 W 不产生位移。
    - 对话中（Emma）冻结：环境音停止（`Sound.theme=null`）、配乐停止（`Music.playing=false`）、对话内容不丢；解冻后环境音恢复为 `cafe`、配乐恢复播放。
    - 冻结遮罩点击可解冻；句型工坊等 DOM 面板不受冻结影响。控制台 **0 error**。

## S35 · 句型工坊繁体转简体

- 需求：「12句英文解构法相关内容怎么是繁体，全部换成简体内容」。
- 排查：全项目扫描（OpenCC 逐字比对），繁体集中在 S32 的 7 个文件 —— `patterns.js`（663 处）/ `PLAN.md` S32 段（194 处）/ `patternEngine.js`（61 处）/ `patternLab.js`（34 处）/ `game.js` 帮助页（14 处）/ `index.html` 按钮标题（1 处）/ `style.css` 注释（1 处），其余文件本来就是简体。
- 做法：
  - **字符级**：OpenCC `tw2s`（台湾用字 → 大陆简体，能正确处理 `後→后`、`麼→么`、`留著→留着`；Windows 自带 `LCMapStringEx` 会漏掉这批字，故弃用）。转换只动 CJK 汉字，ASCII / 代码 / 标点不变。
  - **术语规范化**（台湾语法术语 → 大陆通用术语，与引擎既有的简体注释保持一致）：主词→主语、受词→宾语（双受词→双宾语、间接/直接受词→间接/直接宾语、受词补语→宾语补语、主词补语→主语补语）、介系词片语→介词短语、片语→短语、不定词片语→不定式短语、连缀动词→连系动词、资讯→信息、介面→界面、档案→文件、身分→身份、帐单/结帐→账单/结账。
  - 原文件已备份到 `X:\Temp\t2s\backup`（临时目录，验证后删除）。
- 验证：OpenCC 复扫全项目 **0 残留繁体**；术语旧写法 0 残留；`node --check` 四个 JS 全部通过；Node 沙箱引擎自测 **46/48**（2 个失败项用转换前备份对照确认是 S32 既有的边界行为，与转换无关）；Playwright 实测句型工坊 4 个分页：标题「12句英文解构法」、骨架标签（主语/动词/宾语/介词短语）、12 句型表、替换/造句题干全部简体，解构 "I need a large latte, please." 正常上色，控制台 **0 error**。

## S36 · 移动扩展（默认跑 / 走 / 蹲 / 跳 / 飞行 / 瞬移）

- 需求：「默认是跑，也可以走；可以蹲下或跳起来；可以切换飞行模式，在整个空间中到处飞；瞬移模式，指定目标，直接瞬移到目标前面，带过渡动画」。
- 改动：
  - **player.js**：默认速度改为「跑」（5.8），按住 Shift 切「走」（3.2）；`C` 蹲下（1.75 速，平滑降相机/眼高）；新增重力与跳跃（`jump()`，初速 5.2 / 重力 16）；`setFly()` 飞行模式——无碰撞、沿完整视线方向（含俯仰）可上下左右飞，空格上升 / Ctrl 下降 / Shift 慢飞，退出后自然落回地面；`warpTo(x, z, yaw)` 瞬移过渡（easeInOutCubic 位置插值 + 抛物线抬升 + 朝向旋转 + FOV 冲击，0.55s）。
  - **avatar.js**：state 新增 `crouch` / `flying`；蹲下时 root 纵向压扁 + 屈膝前倾；飞行时身体前倾滑翔、双腿后摆（rotation.order 改为 YXZ）。
  - **world.js**：NPC 记录 `npcName` / `npcRole`；新增 `teleportTargets()`（NPC / 交互点 / 场景入口）与 `teleportTo(t)`（NPC 站到其正前方 1.4m 面向它；交互点 1.3m）；底部提示条补上 Shift/空格/C/F/T。
  - **game.js**：空格在自由探索时改为跳跃（对话中仍是按住说话）；C / F / T 快捷键与 toast 提示；T 打开瞬移面板（右侧列表 + 数字键 1~9 / 点击，Esc 关闭），`#warpFx` 闪光过渡；帮助页补第 11 条；顺带修正 5 处既有「怎幺/什幺」错字。
  - **style.css**：新增 `.tp-panel` 瞬移面板与 `#warpFx` 闪光关键帧动画。
- 验证（`node --check` 5 文件全过；Playwright 咖啡馆 / 街道实测，控制台 0 error）：默认跑 5.42 m/s、Shift 走 2.98 m/s、蹲下 1.63 m/s 且身体压扁 scaleY 0.76；跳跃峰值 0.71m 后落回 0；飞行 0.7s 上升 4.53m、Ctrl 下降到 3.18m、退出后自然落回 0；瞬移面板在咖啡馆列出 Emma/Sam/Leo/场景入口，选 Emma 后 240ms 处于弧线中段（y=0.33、warping=true、闪光触发），落点 (-0.55, -0.65) 正是 Emma 正前方 1.4m 且面向她；街道场景列出 Tom/Grace/问路/路牌/场景入口，选 Grace 落点 (1.81, -2.02)。
