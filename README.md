# PixFrame · 相片边框

在浏览器里给照片加上胶片边字、品牌标志和拍摄参数。支持 135、120 两种画幅，既可以给一张扫描底片补录器材，也可以为整组照片套用同一套边框、批量导出。

**[在线使用](https://ohsobrkn.github.io/pixframe/)** · [下载离线版 ZIP](https://ohsobrkn.github.io/pixframe/PixFrame-offline.zip) · [管理 Logo](#管理-logo) · [发布状态](https://github.com/ohsobrkn/pixframe/actions/workflows/pages.yml)

![PixFrame 暗房主题：京都街景、Kodak Vision3 250D 边字与 1:1 画布](docs/images/editor.png)

**照片留在本机。** 无需登录，导入、EXIF 解析、预览和导出均在浏览器内完成。离线版完整解压后打开 `index.html` 即可使用。桌面和手机共用一套模板，支持明暗主题。

## 从照片到成片

1. **导入照片**：选择或拖入 JPEG、PNG、WebP 或浏览器支持的 AVIF。首次导入会替换两张示例，之后可继续追加。
2. **选择样式**：胶片档案、裸片、拍立得、参数栏、取色卡或留白。默认画布是 **1:1**，默认保留完整照片。切换模板不改变画布比例。
3. **设置边字与器材**：选中缩略图后，逐张设置 135 / 120、胶卷型号和片基方向。可分别控制顶部标志、型号和底部相机、镜头、曝光、日期。缺少 EXIF 时可手动填写。启用镜头型号时，底部示例为 `X-700 | MD ROKKOR | 50MM F2.8`，空字段自动跳过。
4. **导出**：选当前、全部或自选照片。单张直接下载，多张打包为 ZIP。常用边框可以保存到「我的预设」。

| 横片 · Kodak Vision3 250D | 竖片 · Fujichrome Velvia 50 |
| --- | --- |
| ![横片，白色画布与粉色电影卷边字](docs/images/landscape.jpg) | ![竖片，富士边字与美能达镜头信息](docs/images/portrait.jpg) |

要得到更宽的上下留白，在「画布与留白」中选择 **档案原版 · 4096 : 6000**，留白 100%，导出长边 6000 px。选择 135、Kodak Vision3 250D / 5207 和自动方向，3:2 或 2:3 的照片会得到每排八孔和粉色 `EN 07 8423 4742`。其他比例按片长调整齿孔数，也可以选「裁切至 3:2」。

内置 25 款胶卷。边字为仿真绘制，不推断原片真实批号，也不对照片套用胶片滤镜。电影卷支持按照片递增，交替显示数字、条码和印记。120 无齿孔，缺少专用字形时使用通用边字。

## 更新记录

### 2026-12-17 · 工程恢复与画幅优化

- **照片画幅**：六种边框都减少了不必要的留白，方形画布中照片窗口约占成片面积 59%–62%；胶片档案的边字和齿孔区域会随实际内容调整。
- **字号默认值**：胶片档案的默认说明文字相当于旧版 130%；参数栏、拍立得和取色卡相当于旧版 150%；其他模板维持旧版 60% 的大小。取色卡也支持相机 Logo。
- **逐项显示**：相机型号、镜头型号、焦距、光圈、快门、ISO、日期和相机 Logo 均可单独开关；相机型号与镜头型号之间保留竖线分隔。
- **本机工程**：自动保存照片、边框设置和当前选片，重开页面后可恢复；增加撤销与重做，最多保留 40 步编辑历史。
- **多张照片**：导入时并行生成小型缩略图，选片时延迟读取原图，并限制同时驻留内存的解码原图数量。缩略图显示文件名、胶卷和器材信息。
- **Logo 拖拽**：Logo 图片不再被浏览器作为本地照片拖入画布。
- **逐张边框**：135 / 120、胶卷型号和边框朝向沿用逐张设置；顶部与底部文字参数开关也按照片保存。

### 2026-12-16 · 逐张设置胶卷

- **每张独立**：胶片画幅（135 / 120）、胶卷型号、片基方向（自动 / 横向 / 纵向）、自定义型号文字和顶部胶片 Logo。切换、旋转或移除照片不会把其他照片的设置带过来。追加照片使用初始胶卷设置。
- **整批共用**：边框模板、画面适配、画布比例、留白、背景、信息开关、大小和位置等。边字参数仍按胶卷型号共用。保存预设会记录当前照片的胶卷；应用预设或重置时，逐张设置只改当前照片，共用设置仍对整批生效。
- **混合导出**：当前、全部和自选照片分别按每张的胶卷设置计算尺寸、绘制边框。同一 ZIP 可以同时包含 135 横向和 120 纵向边框。
- **型号简化**：下拉菜单显示 `Lucky C200`、`Lucky C400`，顶部默认文字为 `C200`、`C400`，不再追加“乐凯”。品牌 Logo、仿真边字和手动输入的文字不变。

## 管理 Logo

**只在当前浏览器使用**：展开「顶部胶片信息」或「相机与镜头」，选厂商，点击右侧上传按钮。选中自定义标志后可点「删除自定义标志」。这些内容存于浏览器本地，不会上传到 GitHub，本地文件和在线站点也不共享。

**让所有人都能使用**：在源码的 [assets/logos](assets/logos) 下，每个品牌一个文件夹。文件夹名就是厂商名，新增文件只需用版本名命名，无需修改 JavaScript。离线使用包不含维护工具，请在 Git 克隆的仓库操作。

| 操作 | 示例 |
| --- | --- |
| 给已有品牌加版本 | 在 [Kodak](assets/logos/Kodak) 文件夹中放入 `复古红.png`，或在 [Minolta](assets/logos/Minolta) 中放入 `经典.svg` |
| 加新品牌 | 新建 `Contax` 文件夹，放入 `黑色.svg`，更新后上下两个厂商列表都会出现 Contax |
| 删除文件版标志 | 移出对应文件，例如 `Minolta/Minolta.lowercase.png` |
| 仅隐藏一个版本 | 悬停缩略图查看括号里的 ID，把 [hidden.json](assets/logos/hidden.json) 改为 `["Kodak:print", "Pentax:black"]`；恢复为 `[]` 即全部显示 |

支持 PNG、SVG、WebP、JPG 和 JPEG。品牌和版本可用中英文、数字、空格、连字符或下划线。只扫描一层品牌目录。`Kodak/复古红.png` 和 `Kodak/Kodak.复古红.png` 对应同一个版本，请勿重复添加。旧版直接放在 `assets/logos` 下的 `品牌.版本.扩展名` 也能读取。

**新 Logo 无需单独校准。** 通过品牌文件夹新增、同名替换或在网页里上传，顶部和底部的 100% 都以旧版 Kodak 红色字标 80% 的可见外框面积为准，保持原比例。透明留白会自动排除；不透明的白边或色块会计入面积，建议先裁掉不需要的边缘。特别细长的图形会受版面宽高限制。

`Kodak/kodak.svg` 等源文件会生成多个颜色版本。Harman 和 LUCKY 的标志只读取 [Harman](assets/logos/Harman) 和 [LUCKY](assets/logos/LUCKY) 中的图片。凤凰和乐凯胶卷的仿真边字独立绘制，不会作为 Logo 选项出现。

**Windows 快捷操作**：双击根目录的 [Update-Logos.cmd](Update-Logos.cmd)，刷新本地页面预览。按回车只保留本地修改；确认文件清单后输入 `y` 并回车，脚本才会提交并推送 Logo 文件和 `assets/packed.js`。需要 Node.js 22+；发布还需要已登录的 Git、有写入权限的 `origin/main` 以及干净的暂存区。脚本不会替你推送已有的其他提交。

**命令行方式**：仅更新本地时执行第一行即可，不需要安装 npm 依赖。

```sh
node tools/sync-logos.cjs
git add -- assets/logos assets/packed.js
git commit -m "Update built-in logos"
git push origin main
```

推送到 `main` 后，GitHub Actions 会重新打包 Logo，并同时更新在线编辑器和离线下载包。已下载的旧 ZIP 需重新下载。请只提交有权公开使用的标志，隐藏只影响界面，不会移除仓库内的文件。

## 预览

<p>
  <img src="docs/images/equipment.png" width="75%" alt="浅色界面：手动填写相机与镜头信息，选择 Minolta 标志">
  <img src="docs/images/mobile.png" width="23%" alt="手机界面：上方实时预览，下方选择画幅和模板">
</p>

## 编辑与导出

- 「留白」在 0% 至 220% 之间线性调整，100% 为默认构图。0% 时仍保留 Logo、文字和边框所需的空间；固定画布比例与照片不同时，完整显示照片也会留下空白。
- 「顶部胶片信息」和「相机与镜头」分别提供「标志大小」和「文字大小」，范围 50% 至 150%。胶片档案保留两组独立的垂直位置。载入原先只有「信息大小」的预设时，标志和文字继承原比例。
- 标志的 100% 以旧版顶部 Kodak 红色字标的 80% 为基准。忽略透明留白后按可见外框面积等比缩放，超长或超高的标志会限制在可用空间内。文字默认值按模板分别校准：胶片档案相当于旧版 130%，参数栏、拍立得和取色卡相当于旧版 150%，其他模板相当于旧版 60%；胶片边字不变。
- 工程会自动保存到当前浏览器的 IndexedDB，包括照片原文件和每张照片的设置。清理浏览器数据会一并清除工程；撤销与重做历史只在当前页面会话中保留。
- 照片的旋转、器材和曝光数据独立。编辑字段会切换为手动模式；可切回 EXIF。应用器材到全部会同步品牌、机身、镜头、焦距、光圈及相机标志，不同步胶卷、快门、ISO 和日期。
- 字段格式示例：`35MM`、`F2.8`、`1/250s`、`ISO 400`、`2026.08.15`。JPEG 导出可另选写入这些 EXIF 字段，与画面显示开关独立，不写 GPS。器材字段需为 ASCII，日期只有年月日时用零点。PNG、WebP 只绘制信息。不会覆盖源文件。
- 透明背景使用 PNG。「原图级」按照片窗口保留原图分辨率，边框另计。例如 6000 × 4000 的横片选择胶片档案和「档案原版」比例、默认留白，会得到约 6366 × 9325 的成片；实际尺寸会随胶卷、方向和信息内容变化。
- 大尺寸 JPEG 和 PNG 分块绘制、逐行编码，导出时显示进度，不会自动缩小。WebP 仍由浏览器整图编码，内存有限时建议选 JPEG 或 PNG。若所选照片中有成片单边超过 WebP 的 16383 px 或 JPEG 的 65535 px，对应选项不可用，已选格式不可用时改为 PNG。超大批次仍需为原照片和 ZIP 预留内存。
- 自定义标志和边框预设存于当前浏览器。预设不含照片及逐张 EXIF。清理浏览器数据或改变本地文件路径可能使预设不可见。

## 标志与来源

- 23 个品牌，56 个内置选项，包括同一标志的颜色变体。部分图形来自 [Copicseal](https://github.com/copicseal/copicseal/tree/next/src/assets/logos) 的相机 SVG、[Simple Icons](https://github.com/simple-icons/simple-icons/blob/13.21.0/icons/kodak.svg) 的 Kodak 路径，以及下述片边字形。标志与商标归各自权利人所有，项目与相应品牌无隶属关系。
- 用户提供的标志包括 Minolta 大写、小写和 1981 版，Fujifilm 1934–1960 版，Kodak 2016、Kodak Film、红色字标和 Shot on Kodak Film 的彩色、黑白、白色版。白色版适合深色背景。厂商右侧的外链可查找对应品牌，下载后可用上传按钮添加自定义标志。
- 源码版 `tools/seeklogo.cjs` 列出八条候选 PNG 地址。安装开发依赖后可用 `npm run logos` 尝试下载到对应品牌文件夹，遇到 403 或 429 即停止，只将通过 PNG 签名检查的文件作为新增选项，不替换现有图形。
- `film.js`、`modules/film-edge-art.js`、`modules/film-edges.js` 的片边与齿孔源自本机 [film-index-generator](https://github.com/ohsobrkn/film-index-generator) 的仿真版，保留 `modules/LICENSE`。界面参考同项目的暗房主题。
- 本地依赖 exifr、piexifjs、fflate、Lucide、Tailwind CSS；授权文件见 `vendor`。Space Grotesk、Montserrat 的授权文件见 `fonts`。公开版本中的明朝体使用系统衬线字体，不分发商业字体。
- JPEG 分块编码使用 `jpeg-encoder-wasm` 0.1.2（MIT、IJG），通过 esbuild 将原版 WebAssembly 和浏览器绑定打包为本地脚本。This software is based in part on the work of the Independent JPEG Group.
- 示例照片：[横片](https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e)、[竖片](https://images.unsplash.com/photo-1545569341-9eb8b30979d9)，来自 Unsplash。示例中的胶卷型号和器材仅用于展示排版。

## 开发验证

源码可直接打开，`assets/packed.js` 内嵌示例和标志，避免本地图片跨域导致画布不能导出。工程自动保存到当前浏览器，不会上传照片。完整开发环境使用 Node.js 22+：

```sh
npm install
npm run build
npx playwright install chromium
npm test
```

也可设置 `TEST_BROWSER=msedge` 使用已安装的 Edge。测试覆盖工程恢复、撤销与重做、逐项显示、Logo 拖拽、逐张胶卷切换、混合批次与单张导出一致性、画布比例、横竖片像素、镜头分隔、EXIF 往返、Logo 增删、原图级分块导出、ZIP 和移动布局，临时输出位于 `.verification/`。

- `npm run screenshots`：使用内置照片更新 `docs/images/` 中的界面截图和成片。
- `npm run offline`：在根目录生成本地使用的 `PixFrame-offline.zip`。
- `npm run pages`：生成 `dist/` 站点和公开版 ZIP。发布流程见 [pages.yml](.github/workflows/pages.yml)，使用 GitHub Pages 的 GitHub Actions 来源，无需后端服务。
