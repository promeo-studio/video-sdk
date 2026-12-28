# Promeo 可移植工程 v2

本文描述保留的 v2 行为。新版题目、匿名与实名归档、答案揭晓和跨版本统计见 [Capture v3](CAPTURE.md)。

[打开示例工程](examples/scenes.promeo) · [示例生成脚本](examples/make-scenes.ts)

## 试用

使用 Node 24，在 SDK 目录运行以下命令。打开 Vite 输出的本机地址，加上 `/?scenes=1`。默认示例仍是原有的视频工程。

```sh
pnpm dev:player
```

播放器和编辑器的本机预览使用 Community 的 Clerk 登录页和账号接口。默认连接 `http://localhost:3303`，其他端口可用 `PROMEO_LOCAL_ACCOUNT_PORT` 指定。从 `127.0.0.1` 打开预览会自动转到同一端口的 `localhost`，以便使用 Community 的登录会话。点击课程面板中的「登录」，在独立窗口完成认证。没有登录服务时，普通内容仍可打开，含 Capture 的课程面板和同一场景的视频保持锁定。

示例包含四个 Scene。第一节是匿名导读。第二节有动画和两页的子工程，在第一步停顿后再按播放即可继续。选择“返回”保留主工程的现场，选择“完成并返回”才会标记子工程已完成。第三节需要登录并填写两项内容。第四节为纯视频。运行 `node --import tsx examples/make-scenes.ts` 可以重新生成样包。

## 编辑

使用 `pnpm dev:editor` 打开编辑器。选中场景后，在预览工具栏单击“页面 / Sheet”。可以添加、排序和移除正文、短答、长答、是非题、图片、音频和本地子工程。可设置页面标题、左右或上下的默认排列及完成要求。点击“预览整个工程”检查实际播放效果。保存为 `.promeo` 可保留 Sheet、交互配置和子工程源文件。

只有页面的 Scene 不占视频时长。含有局部 Segment 的 Scene 显示视频，有 Sheet 时同时显示页面。空 Layer 不占用额外的面板。窄屏默认上下排列。

双面板时，拖动课程面板右上角的六点抓手到播放区的左、右、上或下方。虚线框预览松手后的面板位置和尺寸。按 Esc 或拖出播放区可取消。也可点击抓手，或用 Tab 聚焦抓手后按 Enter，用左右方向键选位置，按 Enter 确认。拖动中间分隔线可调整比例，换位后保留该比例。

## 文档与工程包

视频工程仍可以使用 v1。给场景加入 Sheet 后，工程文档使用 `schemaVersion: 2`。可移植 ZIP 容器版本保持为 1，两种扩展名 `.prv`、`.promeo` 通用。读取器会把包内引用还原到 Scene Issue 的数据中，编辑、导出和重新打开使用同一份内容。

| 位置 | 内容 |
| --- | --- |
| `metadata.json` | 文档版本、摘要、媒体时间和素材统计。含 Sheet 时增加 `kandas`，记录协议版本、页数和 Prototype 版本列表 |
| `document.json` | Issue Graph。Scene 的 `sheetRef` 保存 sheetId 和 SHA-256，`layout` 与 `completionRequirements` 留在 Scene 上 |
| `sheets/<sheetId>.json` | Kandas v1 Sheet，包含有序的 Block Instance、Preset 和可选元数据 |
| `assets/<id>/<version>` | 视频素材、图片、音频和完整子工程的原始字节。通过 Block 的 `metadata.asset` 引用固定版本 |

每张 Sheet 归属于一个 Scene。读取时校验 Sheet ID、Block ID、引用的完整性、文件大小与摘要。工程 JSON 与 Sheet 共用 12 MiB 限额。子工程按需打开，拒绝祖先工程 ID 的循环引用，含主工程在内最多三层。编辑器在加入子工程前检查深度，播放器在打开时也会检查。子工程使用独立的 Scene 序列，父工程在进入时暂停。预览遇到跨场景重叠转场时只渲染当前 Scene，纯阅读页边界要求转场重叠为零。MP4 只渲染媒体时间轴，交互内容需要使用可移植工程。

一个 Scene 的内存结构示例如下。

```json
{
  "name": "观察记录",
  "order": 0,
  "body": "",
  "durationInFrames": 0,
  "transition": {"type": "none", "durationInFrames": 0},
  "sheet": {
    "sheetId": "notes",
    "revision": 1,
    "blocks": [
      {
        "blockId": "observation",
        "prototypeId": "long_text_input",
        "schemaVersion": 1,
        "preset": {"label": "你观察到了什么？", "required": true}
      }
    ]
  },
  "completionRequirements": ["all-required-captures"]
}
```

## 目录和进度

点击顶部“目录”或底部页码可打开或收起目录，Esc 可关闭。宽屏上目录固定在内容右侧，窄屏上在内容上方单独滚动。进入子工程后，点击顶部的工程名、场景名或目录中的上层入口，可直接回到相应层级的原场景。返回保留播放位置、回答和布局。只有“完成并返回”会把子工程记为已完成。

每个视频、每个必填且启用了完成要求的 Capture、每个要求完成的子工程各占一份。视频按本次播放达到的最远位置计算，播完才记满。必填项清空后会重新计算进度，并锁住尚不能到达的页面。没有视频和必做项的阅读页在向前翻页或点完成时记为 100%。进度只在本次打开工程期间保留。可回看已经通过的场景，不能跨过未完成的场景。点击带锁的目录项，或聚焦后按 Enter 或空格，会在该项下方列出需要先完成的场景、视频、子工程或必填题目。提示随完成情况更新，再点一次可收起。登录前不会显示受保护的题目。旧版 v1 演讲工程仍可自由翻页，百分比只表示各页已到达的播放位置。

底部控制栏沿用演讲播放器的布局。进度条横跨整个播放器，左侧是播放、音量和时间，中间是翻页、页码目录和动画步进，右侧是停留时间、字幕和全屏。切换面板方向或展开目录时，控制栏位置保持不变。窄屏上的翻页和步进移到第二行，纯阅读页和登录页隐藏视频控件。最后一页用“完成”或“完成并返回”结束。

↑ / ↓ 或 Page Up / Page Down 翻页，← / → 在当前视频内按动画停顿点移动，空格播放或暂停，F 切换全屏。“上一段动画”和“下一段动画”在手动及定时模式下都有效。

## 播放和完成

- 动画沿用 Scene 的局部帧停顿点。手动模式停在每个动画步骤，定时模式播放到场景末尾再计时。最后一个动画停顿点之后的内容仍会播放。
- 带视频的 Scene 到达视频末尾后才允许前进。没有视频的 Scene 只检查页面任务。按钮、目录、键盘和自动推进共享同一个判断。满足全部条件后，“下一页”按钮亮起，标题旁显示“下一页已解锁”。最后一页仍使用“完成”或“完成并返回”。
- `all-required-captures` 要求填完必填的 Capture，空白字符串不算完成。`all-nested-projects` 要求完成每一个子工程，包括其必需的子场景。默认两项均关闭，勾选多项时全部满足才能前进。
- 倒计时到期时如果仍有未完成的项目，保持等待。文字输入期间保留焦点。最后一页需要主动选择完成。
- 内置便携渲染器覆盖标题、基础 Markdown、引用、提示、本地图片及音频、短答、长答、常用单选、多选、是非题以及 Promeo 入口。支持通过 `renderBlock` 接入宿主的 Kandas 渲染器。工程中的 HTML 不会作为可执行页面插入。

## 登录与 Capture

`ProjectViewer`、`VideoArchivePlayer`、`VideoPlayer`、`PresentationPlayer` 和 `PlaybackPage` 接受宿主提供的 `sceneHost`。默认适配器调用同源 `GET /api/community/account`，使用已验证的 `actorId`，通过 `/sign-in` 打开登录页。登录地址和账号由应用控制。其他宿主可实现以下接口。

```ts
interface SceneHost {
  currentActor(): Promise<string | null>
  login(): void | Promise<void>
  subscribe?(refresh: () => void): () => void
  saveCapture?(submission: {
    actorId: string
    projectId: string
    sceneId: string
    path: string[]
    capture: CaptureSnapshot
  }): Promise<void>
}
```

即便 Capture 为选填项，Player 也会先验证会话。未识别的 Prototype 默认要求登录。已知展示型 Block 可通过 `metadata.captureKey` 声明需要采集的字段。

打开包含受保护场景的工程时，Player 在后台预先验证账号。同一播放器的各页和子工程在内存中共用验证结果。首次验证完成前只显示加载状态，确认未登录后才在 Sheet 面板显示登录卡片，在视频面板显示锁。两种情况下均保留场景标题、面板布局、目录、上一页和全屏操作，不挂载题目、视频或播放控件。

窗口恢复焦点、页面恢复可见、宿主通知会话变化、每分钟以及提交答案时重新验证。后台验证期间保留当前画面。账号服务暂不可用时隐藏受保护内容，同一账号验证通过后恢复答案。确认退出或切换账号后清空本次观看的进度和回答。

回答按工程路径、Scene、Sheet 和 Block 隔离。默认只保存在本次播放的内存中，关闭工程后释放，不写回工程文件。接入长期存储时应由宿主提供 `saveCapture`，按会话校验真实身份、权限和数据。提交失败时停留在当前场景并保留输入。登录控制约束播放器内的展示与采集。获得明文源文件的人仍能解包读取题目，保密分发需使用现有的加密包或受控的下载权限。
