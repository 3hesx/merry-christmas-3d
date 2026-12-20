# Merry Christmas 项目长期备注

- 技术栈：原生 HTML/CSS/JS ES Modules + 本地 Three.js r160（`vendor/`），import map 指向本地文件；无构建步骤，直接静态托管。
- 所有纹理在 `js/utils.js` 用 Canvas 程序化生成；音乐在 `js/audio.js` 用 Web Audio 原创合成，无版权素材风险。若要替换素材，只改这两处。
- 性能分级参数集中在 `js/config.js` 的 `QUALITY`，设备检测在同文件。移动端自动降低粒子/针叶/装饰数量与 DPR。
- 渲染兼容性硬约束：后处理渲染目标必须用 `UnsignedByteType`；默认的 HalfFloatType 在本机软件 WebGL 和部分旧移动 GPU 上会黑屏。
- 时间推进：动画使用真实时钟 `timeDt`（上限 0.6s），粒子物理用 `dt`（上限 0.05s）。不要只对 dt 做小值钳制，否则低帧率设备上开场动画会异常缓慢。
- 视点：桌面 target y=2.28、相机 y=2.25、z=8.5；竖屏 target y=2.05、相机 y=2.15、z=10.6。标题需要避开树顶星星。
- 调试入口 `window.__XMAS__` 暴露 scene/camera/renderer/tree/controls 等，便于浏览器自动化验收。
- 部署仓库：`3hesx/merry-christmas-3d`（public），Pages 分支 main 根目录，网址 https://3hesx.github.io/merry-christmas-3d/ 。
- 推送命令：`git -c http.version=HTTP/1.1 push -u origin main`（走会话代理；直连 github.com:443 在本环境失败）。gh CLI 路径 `C:/Program Files/GitHub CLI/gh.exe`，已登录 3hesx。
- 礼物互动：9 条固定祝福在 `js/blessings.js`，顺序对应 `tree.js` 的 `giftDefs`；礼物有不可见命中盒、悬停浮动发光、点击弹跳+金蓝粒子。重叠命中盒用 `pickGift()` 按屏幕中心距离挑选，不能只取 3D 最近交点。
- 祝福卡片在 `#blessing`；触屏打开后同一次手势的 click 会落到遮罩上，因此 `showBlessing()` 记录时间戳，400ms 内忽略遮罩点击。
- 验收脚本临时放在 `%TEMP%/xmas-qa/`（非项目文件），使用本机 Edge + puppeteer-core：`qa.js`（原有 18 项）+ `gifts.js`（礼物 12 项）+ `rotation-after.js`（360° 30 项）+ `rotation-public.js`（公网冒烟）+ `v2-visual.js`（第二轮九角度截图）+ `v2-perf1.js`（帧率）。
- **场景结构已变更（第二轮）**：方位角仍不设限（±Infinity），但不再按相机角度切换任何物体 `visible`。`room.js`/`fireplace.js`/`snow.js` 的 `updateCutaway()` 均为空函数，只为兼容旧验收脚本。墙体改为朝内单面墙板（`PlaneGeometry` + 背面剔除）+ 夜空穹顶，壁炉后移至 (3.4, 0, -5.6)，雪景后移，礼物环形分布在树底。不要再给壁炉或墙体加按角度隐藏的逻辑，那正是第二轮修复的缺陷。
- 树冠建模在 `js/tree.js`：`tierRadius()`/`tierY()` 控制收窄轮廓，`makeBranchGeometry(droop)` 做弯曲锥度枝条，`makeTuftGeometry()` 做多方向针叶簇；枝条与针叶用 `InstancedMesh`。改动密度要同步 `config.js` 的 `needleCount` 等，手机端约为桌面 47%。
- 浏览器验收注意：SwiftShader 帧率极低（桌面约 2.4 fps、手机约 9.16 fps），**这不是真机表现**，不要据此判断手机卡顿；截图之间留足等待时间。当前场景不切换可见性，无需在 `page.evaluate()` 内显式调用 `updateCutaway()`。
- 验收证据：`qa-360/`（第一轮 360° 对比）、`qa-v2/`（第二轮枝条树对比）、`qa-v3/`（第三轮粒子树对比：开场五阶段、心形、正面/侧面/背面、九角度、手机端）。`.gitignore` 排除 `qa-*/profile/` 浏览器临时数据。
- **当前树冠是粒子树（第三轮）**：核心在 `js/particleTree.js`（单 Points + ShaderMaterial，桌面 8000 / 手机 3600 粒子，螺旋臂+纵深，光环、汇聚生长、心形变形全在着色器）。`js/tree.js` 只做装配并保留彩灯/星星/礼物命中盒。改粒子数改 `config.js` 的 `particleCount`/`heartParticleCount`/`ambientSnowCount`，改轮廓/配色改 `particleTree.js` 的 `TREE_SHAPE`/`makeGradient()`。彩灯贴附位置复用 `TREE_SHAPE`，无需同步改两处。旧枝条建模函数已不在 `tree.js`，不要按第二轮笔记去找 `makeBranchGeometry`。
- `__XMAS__.setIntro(v)` 可冻结指定开场进度（0~1）便于逐帧截图，传 null 恢复自动推进；默认不冻结，不影响正常加载。软件渲染下截图耗时数秒，靠 sleep 抓开场帧不可靠，改用此接口确定性捕获。
