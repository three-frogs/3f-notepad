# 3f-notepad

使用 Rust、Tauri 2 和 Vite 构建的本地纯文本编辑器。

## 在 Windows 上运行

需要 Node.js 22.12+、稳定版 Rust、Microsoft C++ Build Tools 和 WebView2 Runtime。

```powershell
npm ci
npm run tauri dev
```

生成 Windows 调试版可执行文件 `src-tauri/target/debug/3f-notepad.exe`。

```powershell
npm run tauri build -- --debug --no-bundle
```

## 编辑功能

### Markdown

在「文件 → 新建 Markdown」新建文档，或直接打开 .md、.markdown 等文件。工具栏中的 Markdown 按钮也可以为当前标签启用预览，视图下拉框可切换编辑、分栏和预览。

- 支持 CommonMark 基础语法、GFM 风格的表格与对齐、任务列表、删除线和自动链接，以及脚注、带语种的代码高亮、行内和块级数学公式。
- 代码块支持 XML/HTML、JavaScript/TypeScript、CSS、JSON、Bash、INI、Python、Rust、SQL、YAML、Markdown 等语种高亮；块首显示语种标识，可一键复制代码。
- 可从大纲跳转标题，使用工具栏插入表格、链接、图片、引用、公式等。Ctrl+B 和 Ctrl+I 用于插入粗体、斜体。
- 相对图片路径以已保存的文档为基准，可预览文档目录及子目录中的 PNG、JPEG、GIF 和 WebP，单张上限为 8 MiB。外部图片可点击加载。
- 原始 HTML 作为文本显示。点击 HTTP、HTTPS 和邮件链接时由系统默认程序打开。

### 通用编辑

- 多标签、拖拽打开多个文件、最近文件、保存与另存为。关闭有未保存修改的标签或窗口时会提示确认。
- 撤销与重做、剪切与粘贴、查找与替换、跳转指定行、行号和字符统计。
- 浅色与深色主题、字号缩放、自动换行。
- 直接打开 HTML/XML、JavaScript/TypeScript、CSS、JSON、Bash、INI、Python、Rust、SQL、YAML 等源码文件时，编辑器按扩展名做语法着色；纯文本文件按原样显示。

常用快捷键包括 `Ctrl+N` 新建、`Ctrl+O` 打开、`Ctrl+S` 保存、`Ctrl+Shift+S` 另存为、`Ctrl+F` 查找、`Ctrl+H` 替换和 `Ctrl+G` 转到行。`F3` 和 `Shift+F3` 在匹配项之间跳转。

文件大小上限为 32 MiB。编辑器支持 UTF-8（含 BOM）和带 BOM 的 UTF-16 LE/BE，保存时保留编码。可以在状态栏选择 LF、CRLF 或 CR。编辑混合换行符的文件后，保存会统一为所选的换行符。
