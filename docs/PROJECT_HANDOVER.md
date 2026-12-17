# Life Atlas｜项目开发交接记录 V1.5

- 日期：2026-12-17（日本时间）
- 项目：Life Atlas（我的生活图鉴，暂定）
- 用途：跨对话、跨设备开发接续；本文件是公开版交接记录，不是正式需求规格书或最终架构设计书。
- 当前验收基线：PoC-01E-R2，源码提交 [d0126b75](https://github.com/ElmMeteor/Life-Atlas/commit/d0126b75a5b1294c28e20751a16b52c6df369dea)；[构建和部署记录](https://github.com/ElmMeteor/Life-Atlas/actions/runs/49950662183) 的 build、deploy 均 success。
- **当前开发断点：PoC-01 单照片系列已结束，五个已验收阶段累计 43/43 项检查通过（用户实测报告，含回归及重复检查）。下一阶段是 PoC-02 多照片及图层管理，尚未开始。**
- 源码唯一基准：[main](https://github.com/ElmMeteor/Life-Atlas/tree/main)，不是聊天中历史 ZIP；接手时先读取最新 main 和 Actions 状态。文档提交可晚于验收源码提交。
- 本公开文档不包含私人照片、个人认证凭据、其他项目资料或本机专有环境记录。原需求规格书 V1.1 与产品愿景概念册 V1.1 仍由项目所有者单独维护。

## 0. 接续规则（先阅读）

1. 不重新讨论已确定的产品目标，不重装已正常运行的环境，不重复 PoC-01 的开发或全部验收。
2. 当前是技术可行性验证（PoC），不是正式 APP 开发。只验证核心能力、风险及替代路径；临时 UI 的配色、布局、字体、动画、精细交互留给正式设计。保留发现的问题，不将建议误当作已实现规格。
3. 后续优先由 AI 通过已授权 GitHub Connector 读取、修改、检查差分、提交到指定仓库 main；使用中文提交说明、开发文档、源码注释，技术专名保留原文。GitHub Actions 负责 lint/build/deploy；用户负责电脑及手机实测。实际写入已恢复并验证，不必再反复发 ZIP。仅在接口确实不可用时采用替代方式。
4. 只使用本项目单一公开仓库，不新建私有仓库或 gh-pages 分支，不改其他仓库、不强制推送、不清除其他 Git 凭据，不修改全局开发环境。
5. 每次改动先核对最新源码、保留已验收逻辑、限定变更范围，提交后检查构建与部署。未验证项目明确写待测；部署成功不等于手机功能通过。
6. PoC-02 首先验证多元素模型、选择、图层顺序、独立变换和完整导出，不先制作正式 UI。单指只移动、双指只缩放、旋转用控件，统一元素中心为变换基点。

## 1. 产品需求与范围

Life Atlas 是离线优先的个人生活图文创作工具，不是社交平台或普通日记。以 iPhone 为主要设备，Windows 浏览器为辅助设备；先 Web/PWA 免费使用，未来希望支持亲友通过 App Store 正常公开下载。暂不商业化、不开账号系统、不购买后端数据库，不依赖服务器保存用户作品。

| 默认板块 | 内容示例 |
|---|---|
| 旅行 | 游记、风景、建筑历史、旅行路线 |
| 美食 | 食谱、食材用量、制作步骤、探店 |
| 游戏 | 攻略、评测、通关纪念、图鉴收藏 |
| 阅读 | 书籍、漫画、摘录、阅读感想 |
| 日常 | 生活随记、摄影、值得纪念的瞬间 |
| 影视 | 电影、电视剧、动画及观后感 |

板块可扩展，内容分类与创作表现形式分离；每个板块都能使用以下四种表现形式：

| 创作形式 | 能力 |
|---|---|
| 单照片纪念卡 | 照片、相框、日期、地点、天气、说明、感想、可选拍摄信息 |
| 多照片图文手账 | 多图自由排版、不同背景、装饰、图注、路线及时间顺序 |
| 杂志式图文排版 | 标题、正文、章节、照片及相关知识 |
| 科普式一图流 | 食谱步骤、知识说明、攻略等纵向长图 |

核心要求：导入本地素材、实时编辑、自由排版、断网核心创作、本地保存、作品可脱离 APP 查看、高清图片导出、分享至外部 APP、完整备份恢复。首次联网安装、获取网络素材及对外发送消息不属于离线承诺。建议的撤销重做、模板/素材库、非破坏性编辑等在正式需求与设计阶段细化。公开发行需要审核、隐私政策以及可合法再分发的内置素材；私人作品和照片不进入源码仓库。

文档基线：需求规格书 V1.1（原文件 LifeAtlas_requirements_v1.1.md，功能/验收，F01–F35、N01–N11、R01–R23、A01–A12、T01–T09 等 ID 不擅自重编号）；产品愿景 V1.1（LifeAtlas_product_vision_v1.1.pdf，视觉方向，不是最终 UI）。公开发行、环境隔离等需求变更待整理到需求 V1.2；不要将本交接记录替代正式需求书。若需精确需求 ID/条文，向所有者取得原文，不从摘要猜测。

## 2. 技术路线与环境

| 技术 | 版本/方案 | 状态 |
|---|---|---|
| Windows + 便携 Node.js | 26.15.0 | 项目独立环境构筑完成 |
| npm | 11.21.3 | 已配置，依赖锁定 |
| Git | 2.54.0.windows.1 | 本地仓库与远端已配置 |
| create-vite | 9.4.1（初始化时） | 已完成，不重复初始化 |
| React / React DOM | 19.3.1 | 通过初步验证 |
| Vite | 8.4.3 | 构建通过 |
| TypeScript | package.json 声明 ~6.0.3 | 编译通过 |
| ESLint | package.json 声明 ^10.17.0 | 静态检查通过 |
| Konva | 10.14.0 | 单照片渲染及导出通过 |
| React-Konva | 19.3.2 | 单照片编辑通过 |
| Pointer Events | 浏览器内置 | 01D 真机验证通过 |
| Web Share API | 浏览器内置 | 01E 真机验证通过；兼容性因浏览器而异 |
| IndexedDB | 浏览器本地存储 | 未验证，未选定封装 |
| PWA / Manifest / Service Worker | 离线优先 | 未实现 |
| JSON + 素材文件 + ZIP | 备份及迁移 | 候选，未验证 |
| Capacitor / SQLite 或原生文件 | iOS 封装及原生存储候选 | 未选定或验证 |
| GitHub Actions / Pages | 自动构建与测试发布 | 已成功运行 |

版本以实际 package.json、package-lock.json 为准，不自动升级。架构意图是共用 UI/作品模型/渲染逻辑，Web 与原生各自实现存储、保存和分享等平台接口；不是已实现的架构。PWA 和原生版的数据独立，未来靠备份迁移，不承诺云同步。原生 iOS 编译签名需要合规的 macOS/Xcode 或云端构建环境；不等于把网址直接提交 App Store。

本地项目根目录名 LifeAtlas，结构如下（真实磁盘未独立检查）：

```text
LifeAtlas/
├── .gitignore
├── .github/workflows/deploy.yml
├── docs/PROJECT_HANDOVER.md
├── environment/                  # 只在本地，不提交
│   ├── node/
│   ├── npm-cache/
│   ├── npm-global/
│   └── temp/
├── poc/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── App.css
│   │   ├── photoGesture.ts
│   │   ├── ExportPreview.tsx
│   │   ├── exportPreview.css
│   │   ├── index.css
│   │   └── main.tsx
│   ├── public/
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.ts
│   ├── node_modules/             # 本地生成，不提交
│   └── dist/                     # 构建输出，不提交
└── start-dev.cmd
```

环境隔离：通过根目录 [start-dev.cmd](../start-dev.cmd) 启动专用 CMD，使用 setlocal、项目 PATH 优先、独立 npm cache/prefix/npmrc 与 temp；脚本已有系统可信 CA 配置 NODE_OPTIONS=--use-system-ca。此前 npm 证书错误已解决，npm ping 成功。禁止全局安装/升级、修改系统 PATH、禁用 TLS 证书验证、开放不必要的防火墙端口。此为进程及项目级隔离，不是完整安全沙箱。便携 Node、依赖、缓存、构建输出、私有素材和密钥不得提交。

仅在换机或重建时才使用官方匹配版本的 Node ZIP、克隆项目并在专用 CMD 的 poc 目录运行 npm ci；不要重新 npm create vite。平时本地同步先 git status --short，工作树干净再 git pull --ff-only origin main。不要覆盖未提交的修改。正常运行命令：

```cmd
cd poc
npm run lint
npm run build
npm run dev
```

本地开发地址 http://localhost:5173/；真机测试使用 Pages，不开放本地 LAN 服务。

## 3. 版本管理与自动发布

- 仓库：https://github.com/ElmMeteor/Life-Atlas （Public）
- 分支：main 管理源码和 docs；不需要 gh-pages。
- 手机测试：https://elmmeteor.github.io/Life-Atlas/
- 工作流：[deploy.yml](../.github/workflows/deploy.yml)；Push main 或手动触发，Ubuntu 云端 Node 26.15.0、npm ci（poc/package-lock.json）、npm run lint、npm run build -- --base=/Life-Atlas/、Pages artifact 上传、deploy。发布路径仅在云端构建时指定，本地 Vite 配置无需改变。
- GitHub Connector 之前未授权本仓库，读取公开源码可行但写入返回 403；追加本仓库授权后已成功直接创建提交并更新 main（R2）。无需重新授权或改变本地 Git 认证。个人项目本地认证已做仓库级隔离，首次 Push 已成功；其他环境的认证状态未独立验证。
- 已知源码里程碑：
  - [4fab1ba](https://github.com/ElmMeteor/Life-Atlas/commit/4fab1ba1474129213bd6a2b0a6f9881d8766e264)：首次提交 01C。
  - [9a77cc8](https://github.com/ElmMeteor/Life-Atlas/commit/9a77cc8628d567fcf9d1b679e3d1f0c2aff732e3)：GitHub Pages 自动构建及发布。
  - [c725231f](https://github.com/ElmMeteor/Life-Atlas/commit/c725231f018fd5662f0ab9f5010804db2442b098)：01D 手势独立控制，Actions run 49939173696 success。
  - 01E：导出成品预览及系统文件分享；初版 Build 通过，ESLint react-refresh/only-export-components 错误已通过取消内部辅助函数 canShareImage 的 export 修正；后续构建与实测通过。
  - [ba024019](https://github.com/ElmMeteor/Life-Atlas/commit/ba024019d657e55bd282ae6d33b7022e87860b93)：01E-R1，电脑直接下载、手机预览、合并保存/分享入口，Actions run 49949013270 success。
  - [d0126b75](https://github.com/ElmMeteor/Life-Atlas/commit/d0126b75a5b1294c28e20751a16b52c6df369dea)：01E-R2，移除手机文件下载入口，Actions run 49950662183 build/deploy success，用户回归 4/4。
- 远端代码与自动发布结果已核实；用户 Windows 是否同步最新 main 未确认。

## 4. PoC-01 系列验收记录

| 阶段 | 结果 | 证据及范围 |
|---|---|---|
| PoC-01 单照片编辑 | 12/12 | 用户报告：Build、lint、初始界面、导入、文字、四种风格、相框、移动/缩放/旋转、PNG/JPG、高清导出、独立浏览 |
| PoC-01B 手机布局 | 10/10 | 用户报告：Build、lint、PC 回归、手机布局、照片、文字、风格、导出、尺寸、不同屏幕；以模拟器为主 |
| PoC-01C 初版复合手势 | 被取代 | 真机发现单指操作混合/缩放锚点异常；原始成因未完全定位 |
| PoC-01D 手势修正 | 9/9 | 用户 iPhone 真机报告，见下 |
| PoC-01E 保存及分享 | 8/8 | 用户真机报告，见下 |
| PoC-01E-R1 导出简化 | 已实测 | 用户确认测试后提出删除手机下载按钮；无独立逐项计数 |
| PoC-01E-R2 最终回归 | 4/4 | 用户手机及电脑测试报告，见下 |
| 合计 | 43/43 | 12+10+9+8+4，包含回归，不代表 43 个独立功能 |

01D 九项均 OK：单指只移动；双指张开只放大；捏合只缩小；双指转动照片角度不变；双指同向等间距移动照片不变；缩放中心不变；旋转滑块绕照片中心；抬手后重新单指拖动；编辑后正常导出。

01E 八项均 OK：PNG、JPG、相册保存、下载文件、分享图片、取消分享、返回编辑、兼容性备用操作。用户反馈专用保存界面不如长按保存方便。

R2 四项均 OK：手机不显示下载图片文件按钮；长按图片可保存到相册；保存／分享图片功能正常；电脑仍直接下载图片。

以上功能通过为用户报告，非独立复验。R2 云端构建及部署成功已由接口确认。未提供全部原始测试文件、浏览器型号和版本，不能宣称所有设备兼容。

## 5. 已确认交互规格与代码基线

手势：鼠标/单指只改变位置，双指只根据距离缩放（不根据中点移动或角度旋转），滑块控制旋转；统一元素自身中心。双指操作结束须全部抬手才能重新拖动，防误操作。今后照片、文字、装饰等元素原则上复用该规则。

导出：电脑直接下载 PNG/JPG；手机先展示普通 img 成品预览，优先长按保存到相册，支持时提供单一「保存／分享图片」系统入口。手机不设置单独文件下载按钮；不支持分享时长按保存，必要时使用 Safari。Web/PWA 不能绕过系统直接写相册，系统菜单成功返回也不等于实际保存，验收应核对相册或目标 APP。最终界面布局留基本设计。

当前代码：
- App.tsx：临时单照片编辑器，560×760 逻辑画布、464×330 照片框、四种配色、相框、标题/日期/地点/说明。ResizeObserver 适配预览；手机分类工具栏、PC 双栏。当前照片中心坐标用于 Konva Group 的 offsetX/offsetY；35%–140% 缩放，-35° 至 35° 旋转均为 PoC 参数，非正式上限。
- photoGesture.ts：逻辑坐标、命中检测、移动、双指间距缩放，已通过 01D。
- ExportPreview.tsx / exportPreview.css：普通图片预览、canShare 检测、用户点击触发 navigator.share({files:[file]})、取消/失败及长按保存提示；R2 移除手机下载入口。
- Konva stage.toBlob 合成输出 PNG/JPEG；当前三档 560×760、1120×1520、1680×2280，以实际文件尺寸为准，预览缩放不应影响输出；不导出编辑工具。
- 仍是实验性代码：没有多元素模型、持久化、撤销重做、长图、PWA。刷新丢失作品；不上传个人照片。

## 6. 问题台账

| 问题 | 状态及处理 |
|---|---|
| npm HTTPS 证书错误 | 已解决，使用系统信任 CA，不禁用证书检查 |
| 手机预览/工具不同时可见 | 01B 已验证改善 |
| Git 本地多账号认证冲突 | 本项目上传已解决，其他账号连接未实测 |
| Connector 写入 403 | 本仓库授权追加后实际写入成功 |
| 01C 手势混合、锚点不统一 | 01D 修正并通过 9/9 |
| 微信内置预览没有相册入口 | 01E 预览、长按及系统分享验证通过；不同浏览器仍可能有差异 |
| 保存与分享入口重复、PC 不必要预览 | 01E-R1 调整 |
| 手机文件下载按钮多余 | 01E-R2 删除，4/4 回归通过 |
| ESLint 普通辅助函数 export | 已修正，不关闭 ESLint 规则 |
| JS chunk > 500 kB | 历史 01 Build 556.44 kB、01E 562.53 kB；构建警告非失败，正式性能优化，不单纯提高阈值 |
| 照片与文字重叠、长文字截断 | 临时原型限制；区分自由排版和模板约束，后续设计处理 |
| 临时布局、键盘、细字、品牌装饰 | 基本设计与综合实机验证处理，不提前打磨 |
| 刷新丢失作品、无撤销 | 本地存储/备份 PoC 与正式开发处理 |
| 长图性能、离线、持久化、原生封装 | 待后续技术验证 |

## 7. 下一阶段：PoC-02 多照片及图层管理（尚未开始）

目标：验证多个独立元素的状态、操作与合成渲染，为手账、杂志、科普长图提供基础。先阅读当前 main；在不新增不必要依赖的前提下设计最小多元素模型（稳定 ID、类型、内容或素材引用、位置、尺寸/缩放、旋转、顺序）；React 数据顺序作为图层顺序候选；是否拆分模块以实际代码复杂度决定。不得为了增加多图功能破坏已经通过的手势或导出路径。

| No. | 最小测试 |
|---|---|
| 01 | 同时导入多张照片 |
| 02 | 独立选择目标照片，重叠时可选择目标 |
| 03 | 独立移动、双指缩放、控件旋转，其他元素不变 |
| 04 | 多照片重叠显示正确 |
| 05 | 图层上移/下移/置顶/置底 |
| 06 | 复制、删除照片，目标明确 |
| 07 | 新增多个独立文字元素并编辑 |
| 08 | 文字与照片混合排版、顺序控制 |
| 09 | 多张高清照片在手机上的基本流畅度与内存观察 |
| 10 | 多图层完整导出，选择框/工具不进入成品，保存分享保持正常 |

上述是下一阶段计划，未执行。建议以少量代表性照片开始，再测试更多高清素材，记录设备、数量、尺寸与失败现象，不将建议数量当产品上限。只提供最小图层工具，不进行最终界面设计。验收后更新本记录，再进入下一阶段。

## 8. 后续路线及阶段出口

| 阶段 | 最小验证 | 状态 |
|---|---|---|
| 需求定义 | V1.1 评审，后续更新 V1.2 | 初版完成 |
| 环境构筑 / GitHub 自动发布 | 可重复构建与真机网址 | 完成 |
| PoC-01 系列 | 单照片、手机手势、保存分享 | 43/43 |
| PoC-02 | 多照片/文字、图层、完整导出 | 下一步 |
| PoC-03 | 杂志/模块自动重排，切换样式保留内容 | 未开始 |
| PoC-04 | 科普长图、食谱示例、输出尺寸与内存/分页风险 | 未开始 |
| PoC-05 | IndexedDB 作品及素材保存、关闭重开恢复 | 未开始 |
| PoC-06 | 独立备份、干净环境恢复、损坏包保护 | 未开始 |
| PoC-07 | 安装缓存后断网冷启动、编辑、保存、导出 | 未开始 |
| PoC-08 | iPhone 综合实机、键盘、存储、性能、外部分享 | 未开始 |
| PoC-09 | Capacitor 原生构建、相册/分享/存储接口、迁移 | 未开始 |
| 技术选型最终确认 | 关键风险有实测或认可替代方案 | 未开始 |
| 基本设计 → 详细设计 → 正式开发 → 正式测试 → 发布及维护 | 正式产品工程及 UI、规格和验收 | 未开始 |

全部关键 PoC 完成才冻结技术路线。现阶段没有正式 APP 上架，没有实现离线启动或数据持久化，不声称具备生产级功能。

## 9. 给下一段对话的接续指令

> 请读取 ElmMeteor/Life-Atlas 的 main 分支中 docs/PROJECT_HANDOVER.md，核对最新源码及 GitHub Actions。继承已有需求、环境、交互规则、测试结果和问题台账。PoC-01 系列已验收 43/43；验收源码基线 01E-R2（d0126b75）。下一步直接进入 PoC-02 多照片及图层管理，不重复单照片验证或环境构筑。优先直接修改已授权 GitHub 仓库，中文注释/提交，检查自动发布，用户负责实测。不要修改全局工作环境，不打磨尚未确定的 UI。每完成一个阶段更新本交接记录。

## 10. 参考资料与维护

- Vite 部署：https://vite.dev/guide/static-deploy.html
- GitHub Pages 自定义工作流：https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- Konva：https://konvajs.org/docs/react/
- Pointer Events：https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- Web Share API：https://developer.mozilla.org/en-US/docs/Web/API/Web_Share_API
- IndexedDB：https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API
- Capacitor：https://capacitorjs.com/docs/getting-started/environment-setup

维护本文件固定路径，每次更新版本、日期、代码基线、用户测试证据、问题、后续断点；以 Git 历史保存旧版本。不上传私人原始资料。V1.5 取代历史交接中的 01E 待测状态，公开版与本地私有详细记录职责不同；下一段对话可直接从此文件开始。
