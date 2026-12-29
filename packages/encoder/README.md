# Promeo 工程格式与编码方案

单工程支持短扩展名 `.prv` 和完整扩展名 `.promeo`，两者使用同一二进制容器及元数据，均要求 metadata.json。SDK 使用项目约定的 MIME `application/vnd.promeo+zip`。旧 `.prompthon.zip` 和兼容的工程 ZIP 可以直接打开。单工程重新保存时生成带版本的 `.promeo`。多序列集合沿用 `.prompthon-workspace.zip`。

## 文件类型与品牌资源

跨平台文件类型标识和图标在 [wrapper/file-type.json](../../wrapper/file-type.json) 和 [wrapper/brand](../../wrapper/brand/) 中维护。`.prv` 和 `.promeo` 共用折角文档图标，macOS 使用 `PromeoDocument.icns`，Windows 使用 `PromeoDocument.ico`。播放器应用保留 `Promeo.icns` 和 `Promeo.ico`。图标随播放器注册，工程包无需额外存放图标，已有文件也无需重新编码。

## 三种编码方案

| 方案 | 状态 | 体积与编辑能力 | 起播与拖动 |
| --- | --- | --- | --- |
| Portable 无损工程 | v1 已实现，默认 | 压缩工程数据，保留全部被引用的原始媒体、字体和源码。适合编辑、交接和小型演示 | 打开时完整校验，首次使用素材时创建 Blob URL。拖动时复用 URL，由浏览器定位媒体帧 |
| Compact 分发副本 | 提案 | 相同 SHA-256 的素材共用一份内容。按需生成降分辨率 H.264/AAC、WebP 代理。只装入代理才能节省空间，原片另存于母工程 | 将 MP4 索引前置，优先载入首场景。短关键帧间隔可以减少拖动后的解码量，会增加码率。需要逐片比较体积、文字清晰度和音画同步 |
| Indexed 按需播放 | 提案 | 按场景和时间段索引媒体分片，跨场景复用相同片段。索引本身增加开销，主要节省首次传输和内存 | 先读目录、工程和首屏，按播放头预取。远端用 HTTP Range，本地用 Blob.slice。拖动后取消过期请求，从最近关键帧开始读，按分片校验 |

推荐把 Portable 作为母工程。已有压缩视频占主体时用 Compact 做单独的聊天分发副本。远端长片优先验证 Indexed，服务端不支持局部读取时回退整包下载。v1 的整包加密需要先解密，Indexed 若支持加密，需要独立版本、逐片认证和受认证的索引。[HTTP Range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests)

## v1 结构

```text
metadata.json           首条，STORE，UTF-8
document.json           DEFLATE，工程协议 v1，包含场景、时间轴、字幕及素材引用
assets/<id>/<version>   每个引用只写一次，原始字节由引用的 SHA-256 与长度校验
```

`metadata.json` 示例中哈希和轨道 ID 用占位符表示。容器版本、编码版本、工程协议版本、加密版本分别演进。

```json
{
  "format": "promeo",
  "version": 1,
  "encoding": { "version": 1, "container": "zip", "profile": "portable" },
  "encryption": { "version": 0, "algorithm": "none" },
  "document": { "path": "document.json", "schemaVersion": 1, "sha256": "<64 lowercase hex>" },
  "timeline": { "fps": 24, "durationInFrames": 5040 },
  "assets": { "count": 29, "bytes": 2817847 },
  "subtitles": { "segmentId": "<global caption id>", "timebase": "frames" }
}
```

- `assets.bytes` 统计未打包的素材字节。文本、JSON、SVG、WAV 使用 DEFLATE 6，MP4、AAC、JPEG、PNG 等按原样存放。编码器保留素材引用和媒体编码。
- `subtitles` 指向播放器导入的全局字幕段，缺省值为 `null`。原生字幕保留在工程内。SRT 使用 UTF-8，以项目帧率四舍五入，区间左闭右开。截断超出片尾的部分，全部超出则报错。再次导入替换该轨。切换原字幕或关闭字幕仅影响当前播放。
- 旧 ZIP 有原生字幕时优先使用。缺少原生字幕时，可读取根目录的 `captions.srt`。失效的可选 SRT 不影响旧工程打开。普通文字保持原样，旧版字幕文字和底条通过成对的命名及同场景同帧区间识别。
- 读取器拒绝未知版本、重复和越界路径、错误哈希、超限展开、无效工程及不支持的 Lottie。上限为包体 600 MiB、展开 650 MiB、单素材 550 MiB、工程 JSON 12 MiB、元数据 64 KiB、外部 SRT 2 MiB。自定义 renderer 由宿主按 ID 和版本提供。包内源文件只作为数据。
- v1 打开时会读取完整包，并在展示前检查全部引用。此后才为播放用到的素材分配 Blob URL。HTML 预览另含播放器和 Base64 工程，传递可编辑工程时使用 `.promeo` 更省空间。

## 加密

默认 v0 为明文。SHA-256 用于检验内容一致性。传入宿主持有的 AES-256-GCM CryptoKey 则写入 v1。外层 ZIP 只包含两个 STORE 条目。

- `metadata.json` 仅保留 `format`、`version`、`encoding` 和 `encryption`。加密描述为 `{"version":1,"algorithm":"AES-256-GCM","iv":"<24 lowercase hex>"}`。
- `payload.bin` 是完整 Portable 包的密文及 128 位认证标签。每次写入使用新生成的 96 位随机 IV。外层元数据原始 UTF-8 字节作为附加认证数据。先认证再读内包，只允许一层。密钥由宿主另行提供。加密包重新保存时必须传入密钥。[Web Crypto AES-GCM 参数](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)

```ts
import { importArchiveKey, readVideoArchive, repackVideoArchive } from "@prompthon/promeo-encoder";
import { importSubtitles } from "@prompthon/promeo-contracts";

const key = await importArchiveKey(hostKeyBytes); // 32 random bytes
const archive = await readVideoArchive(file, key);
const project = importSubtitles(archive.document, srtText, "English.srt");
const protectedCopy = await repackVideoArchive(archive, project, key);
```

浏览器使用安全上下文的 Web Crypto。示例播放器支持本地选择二进制密钥文件。编辑器界面默认读写明文，宿主可通过 `projectArchive` 和 `importArchive` 的第三个参数传入密钥。MP4 是可直接播放的明文成片。

## 本地样包对比

同一工程和相同素材，未加外部 SRT。旧包用新读取器打开后重新编码，逐项对比工程和素材。时间为本机 Node 24 从内存字节开始解包、校验到返回的中位数，每组预热两次、测量 11 次，浏览器首帧和下载时间另计。

| 样包 | 旧包字节 | Portable 字节 | 加密 v1 字节 | 旧包 / Portable / 加密读取毫秒 |
| --- | ---: | ---: | ---: | ---: |
| Actions Team Demo | 3,705,485 | 2,856,645 | 2,857,063 | 7.2 / 10.6 / 10.9 |
| FDE 演示 | 3,246,021 | 3,220,116 | 3,220,534 | 19.1 / 11.4 / 12.1 |
| Interactive Sections | 4,940 | 5,462 | 5,880 | 0.7 / 0.8 / 0.9 |
| Signal Study | 2,570 | 3,036 | 3,454 | 0.3 / 0.3 / 0.4 |

Actions 节省 22.9%，FDE 节省 0.8%。已经压缩过的极小工程会因元数据增加约 0.5 KB。加密封装在这些样包上增加 418 字节。
