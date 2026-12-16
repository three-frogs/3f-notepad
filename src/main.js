import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { confirm, open, save } from '@tauri-apps/plugin-dialog';
import { isMarkdownPath, markdownExtensions, renderMarkdown, resolveMarkdownTarget, sourceLanguageFromPath, highlightSource } from './markdown.js';
import './styles.css';

const appName = '3f-notepad';
const platform = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';
const desktop = isTauri();
const preferences = localStorage;
const filters = [{ name: '文本文件', extensions: ['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'html', 'js', 'rs'] }];
const markdownFilter = { name: 'Markdown', extensions: markdownExtensions };
const lineEndings = { LF: '\n', CRLF: '\r\n', CR: '\r' };
const tabs = [];
let active;
let fileBusy = false;
let confirmingClose = false;
let notice = '';
let errorNotice = false;
let searchResults = [];
let matchIndex = -1;

const menus = [
  ['文件', [
    ['new', '新建', 'N'], ['newMarkdown', '新建 Markdown'], ['open', '打开文件…', 'O'], ['save', '保存', 'S'],
    ['saveAs', '另存为…', 'Shift+S'], ['close', '关闭标签', 'W']
  ]],
  ['编辑', [
    ['undo', '撤销', 'Z'], ['redo', '重做', 'Shift+Z'], ['cut', '剪切', 'X'],
    ['copy', '复制', 'C'], ['paste', '粘贴', 'V'], ['selectAll', '全选', 'A'],
    ['find', '查找', 'F'], ['replace', '替换', 'H'], ['go', '转到行…', 'G'],
    ['timestamp', '插入日期时间', 'Enter']
  ]],
  ['视图', [
    ['sidebar', '最近打开'], ['wrap', '自动换行'], ['theme', '浅色／深色'],
    ['zoomIn', '放大字号', '+'], ['zoomOut', '缩小字号', '−'], ['zoomReset', '重置字号', '0']
  ]]
];

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="window-shell">
    <header class="topbar">
      <div class="brand"><span class="brand-mark" aria-hidden="true">3F</span>${appName}</div>
      <nav id="menus" class="menu-bar" aria-label="主菜单">
        ${menus.map(([name, items]) => `<details><summary>${name}</summary><div class="menu-panel">
          ${items.map(([action, label, key]) => `<button type="button" data-action="${action}">${label}${key ? `<kbd>${platform}+${key}</kbd>` : ''}</button>`).join('')}
        </div></details>`).join('')}
      </nav>
      <div class="top-actions">
        <button type="button" data-action="open">打开</button>
        <button type="button" data-action="save" class="primary">保存</button>
        <button type="button" data-action="theme" id="theme-button" aria-label="切换主题" title="切换主题">◐</button>
      </div>
    </header>
    <div class="workspace">
      <aside class="sidebar" aria-label="最近打开的文件">
        <h2>最近打开</h2>
        <div id="recent"></div>
        <section id="outline-section" hidden>
          <h2>文档大纲</h2>
          <nav id="outline" aria-label="Markdown 文档大纲"></nav>
        </section>
      </aside>
      <main class="main-panel">
        <div class="tab-strip">
          <div class="tabs" id="tabs" role="tablist" aria-label="打开的文档"></div>
          <button type="button" data-action="new" class="new-tab" aria-label="新建文档" title="新建文档">+</button>
        </div>
        <div class="editor-toolbar">
          <div id="document-path"></div>
          <div class="toolbar-actions">
            <div id="markdown-tools" class="markdown-tools" aria-label="Markdown 快捷工具" hidden>
              <button type="button" data-action="mdHeading" title="标题">H</button>
              <button type="button" data-action="mdBold" title="粗体">B</button>
              <button type="button" data-action="mdItalic" title="斜体"><em>I</em></button>
              <button type="button" data-action="mdCode" title="代码">&lt;/&gt;</button>
              <button type="button" data-action="mdLink" title="链接">链接</button>
              <button type="button" data-action="mdTask" title="任务列表">☑</button>
              <details class="markdown-more"><summary>插入</summary><div class="menu-panel">
                <button type="button" data-action="mdStrike">删除线</button>
                <button type="button" data-action="mdQuote">引用</button>
                <button type="button" data-action="mdList">列表</button>
                <button type="button" data-action="mdImage">图片</button>
                <button type="button" data-action="mdTable">表格</button>
                <button type="button" data-action="mdFence">代码块</button>
                <button type="button" data-action="mdMath">公式</button>
                <button type="button" data-action="mdFootnote">脚注</button>
              </div></details>
            </div>
            <button type="button" data-action="markdownMode" id="markdown-mode" aria-pressed="false">Markdown</button>
            <select id="markdown-view" aria-label="Markdown 视图" hidden>
              <option value="edit">编辑</option><option value="split">分栏</option><option value="preview">预览</option>
            </select>
            <button type="button" data-action="find" aria-controls="search-panel" aria-expanded="false">查找 <kbd>${platform}+F</kbd></button>
          </div>
        </div>
        <section id="search-panel" class="search-panel" aria-label="查找与替换" hidden>
          <div class="search-row">
            <input id="query" type="text" aria-label="查找文本" placeholder="查找文本" autocomplete="off">
            <label class="case-control"><input id="match-case" type="checkbox">区分大小写</label>
            <span id="match-count" role="status"></span>
            <button type="button" data-action="previous" aria-label="上一个匹配" title="上一个匹配">↑</button>
            <button type="button" data-action="next" aria-label="下一个匹配" title="下一个匹配">↓</button>
            <button type="button" data-action="toggleReplace">替换</button>
            <button type="button" data-action="hideSearch" aria-label="关闭查找" title="关闭查找">×</button>
          </div>
          <div id="replace-row" class="search-row" hidden>
            <input id="replacement" type="text" aria-label="替换为" placeholder="替换为" autocomplete="off">
            <button type="button" data-action="replaceOne">替换当前</button>
            <button type="button" data-action="replaceAll">全部替换</button>
          </div>
        </section>
        <div id="editors" class="editors"></div>
        <footer class="statusbar">
          <span id="notice" role="status"></span>
          <div class="status-right">
            <button type="button" id="wrap-button" data-action="wrap" title="切换自动换行">自动换行</button>
            <label class="sr-only" for="line-ending">换行符</label>
            <select id="line-ending"><option>LF</option><option>CRLF</option><option>CR</option></select>
            <span id="encoding"></span><span id="cursor"></span><span id="count"></span>
          </div>
        </footer>
      </main>
    </div>
    <dialog id="go-dialog">
      <form method="dialog">
        <label for="line-number">转到行</label>
        <input id="line-number" type="number" min="1" required>
        <div class="dialog-actions"><button type="submit" value="cancel" formnovalidate>取消</button><button type="submit" class="primary" value="go">跳转</button></div>
      </form>
    </dialog>
  </div>`;

const get = (id) => document.getElementById(id);
const tabList = get('tabs');
const editorList = get('editors');
const searchPanel = get('search-panel');
const replaceRow = get('replace-row');
const query = get('query');
const matchCase = get('match-case');
const replacement = get('replacement');
const lineEnding = get('line-ending');
const goDialog = get('go-dialog');
let wrap = preferences.getItem('3f-notepad-wrap') === 'true';
let fontSize = Number(preferences.getItem('3f-notepad-font-size')) || 15;
let sidebar = preferences.getItem('3f-notepad-sidebar') !== 'hidden';

function button(label, classes) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = classes;
  node.textContent = label;
  return node;
}

function basename(path) {
  return path.split(/[\\/]/).at(-1);
}

function normalizedFile(content) {
  const endings = content.match(/\r\n|\r|\n/g) || [];
  const counts = { LF: 0, CRLF: 0, CR: 0 };
  for (const ending of endings) {
    counts[ending === '\r\n' ? 'CRLF' : ending === '\r' ? 'CR' : 'LF']++;
  }
  const eol = Object.keys(counts).reduce((most, key) => counts[key] > counts[most] ? key : most, 'LF');
  const mixed = Object.values(counts).filter(Boolean).length > 1;
  return { text: content.replace(/\r\n?/g, '\n'), eol, mixed };
}

function newTab(file, markdownMode = isMarkdownPath(file?.path)) {
  const id = crypto.randomUUID();
  const label = document.createElement('span');
  const marker = document.createElement('span');
  marker.className = 'dirty-mark';
  marker.setAttribute('aria-hidden', 'true');
  const switcher = button('', 'tab-select');
  switcher.id = `tab-${id}`;
  switcher.setAttribute('role', 'tab');
  switcher.setAttribute('aria-controls', `panel-${id}`);
  switcher.append(label, marker);

  const close = button('×', 'tab-close');
  const header = document.createElement('div');
  header.className = 'tab';
  header.setAttribute('role', 'presentation');
  header.append(switcher, close);

  const panel = document.createElement('section');
  panel.id = `panel-${id}`;
  panel.className = 'editor-wrap';
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', switcher.id);
  const gutter = document.createElement('pre');
  gutter.className = 'line-numbers';
  gutter.setAttribute('aria-hidden', 'true');
  const editor = document.createElement('textarea');
  editor.className = 'editor';
  editor.spellcheck = false;
  editor.setAttribute('aria-label', '文本编辑区');
  editor.placeholder = '开始输入，或打开一个文件…';
  const stage = document.createElement('div');
  stage.className = 'editor-stage';
  const highlight = document.createElement('pre');
  highlight.className = 'editor-highlight';
  highlight.setAttribute('aria-hidden', 'true');
  const highlightCode = document.createElement('code');
  highlight.append(highlightCode);
  stage.append(highlight, editor);
  const gutterFrame = document.createElement('div');
  gutterFrame.className = 'gutter';
  gutterFrame.append(gutter);
  const preview = document.createElement('article');
  preview.className = 'markdown-preview';
  preview.setAttribute('aria-label', 'Markdown 预览');
  panel.append(gutterFrame, stage, preview);

  const fileText = file ? normalizedFile(file.content) : { text: '', eol: 'LF', mixed: false };
  editor.value = fileText.text;
  const tab = {
    id, markdownMode, headings: [], previewTimer: 0, images: new Map(),
    path: file?.path || null, encoding: file?.encoding || 'UTF-8', eol: fileText.eol,
    savedEol: fileText.eol, savedText: fileText.text, mixed: fileText.mixed,
    header, label, marker, switcher, close, panel, gutter, stage, highlight, highlightCode, editor, preview,
    lineCount: 0, firstLine: 0, visibleLines: 0, viewMode: 'split'
  };

  switcher.addEventListener('click', () => activate(tab));
  switcher.addEventListener('keydown', (event) => {
    const index = tabs.indexOf(tab);
    const target = { ArrowLeft: (index - 1 + tabs.length) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    activate(tabs[target], false);
    tabs[target].switcher.focus();
  });
  close.addEventListener('click', () => closeTab(tab));
  preview.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (link) {
      handleMarkdownLink(event, tab, link.dataset.target ?? link.getAttribute('href'));
      return;
    }
    const copyButton = event.target.closest('[data-code-copy]');
    if (copyButton) copyCodeBlock(copyButton);
  });
  editor.addEventListener('input', () => onEdit(tab));
  editor.addEventListener('scroll', () => { syncHighlight(tab); refreshGutter(tab); });
  editor.addEventListener('select', showCursor);
  editor.addEventListener('click', showCursor);
  editor.addEventListener('keyup', showCursor);
  refreshEditorHighlight(tab);

  tabs.push(tab);
  tabList.append(header);
  editorList.append(panel);
  refreshTab(tab);
  activate(tab);
  return tab;
}

function tabName(tab) {
  return tab.path ? basename(tab.path) : '未命名';
}

function showMarkdownView(tab) {
  const { markdownMode, viewMode } = tab;
  tab.preview.hidden = !markdownMode || viewMode === 'edit';
  tab.editor.hidden = markdownMode && viewMode === 'preview';
  tab.stage.hidden = tab.editor.hidden;
  tab.panel.querySelector('.gutter').hidden = tab.editor.hidden;
  get('markdown-mode').setAttribute('aria-pressed', String(markdownMode));
  get('markdown-tools').hidden = !markdownMode || tab.editor.hidden;
  get('markdown-view').hidden = !markdownMode;
  get('markdown-view').value = viewMode;
  refreshMarkdown(tab);
}

function refreshMarkdown(tab) {
  clearTimeout(tab.previewTimer);
  if (tab.markdownMode && (tab.renderedText !== tab.editor.value || tab.renderedPath !== tab.path)) {
    const rendered = renderMarkdown(tab.editor.value, tab.id);
    tab.headings = rendered.headings;
    tab.renderedText = tab.editor.value;
    if (tab.renderedPath !== tab.path) tab.images.clear();
    tab.renderedPath = tab.path;
    tab.preview.innerHTML = rendered.html || '<p class="preview-empty">Markdown 预览</p>';
    const sources = new Set([...tab.preview.querySelectorAll('img[data-source]')].map((image) => image.dataset.source));
    for (const source of tab.images.keys()) {
      if (!sources.has(source)) tab.images.delete(source);
    }
  }
  if (!tab.preview.hidden) {
    for (const image of tab.preview.querySelectorAll('img[data-source]')) loadMarkdownImage(tab, image);
  }
  if (active === tab) refreshOutline(tab);
}

async function loadMarkdownImage(tab, image) {
  const source = image.dataset.source;
  delete image.dataset.source;
  if (/^data:image\/(?:png|jpeg|gif|webp);base64,[\da-z+/=]+$/i.test(source)) {
    image.src = source;
    return;
  }
  const target = resolveMarkdownTarget(source);
  if (target?.path && desktop && tab.path) {
    try {
      if (!tab.images.has(source)) {
        tab.images.set(source, invoke('read_markdown_image', { document: tab.path, relative: target.path }));
      }
      image.src = await tab.images.get(source);
      return;
    } catch { /* Preserve the alternative text when the image cannot be read. */ }
  }
  if (target?.url && /^https?:/i.test(target.url)) {
    const load = button(image.alt || '加载外部图片', 'preview-image-link');
    load.addEventListener('click', () => {
      image.referrerPolicy = 'no-referrer';
      image.src = target.url;
      load.replaceWith(image);
    });
    image.replaceWith(load);
    return;
  }
  image.replaceWith(document.createTextNode(image.alt || '图片无法加载'));
}

function scrollToMarkdownAnchor(tab, anchor) {
  if (tab.viewMode === 'edit') {
    tab.viewMode = 'split';
    showMarkdownView(tab);
  }
  const heading = tab.headings.find((item) => item.anchor === anchor);
  const target = tab.preview.querySelector('#' + CSS.escape(heading?.id || anchor));
  target?.scrollIntoView({ block: 'start' });
}

async function copyCodeBlock(button) {
  const block = button.closest('.code-block');
  const code = block?.querySelector('code')?.textContent ?? '';
  let copied = false;
  try {
    await navigator.clipboard.writeText(code);
    copied = true;
  } catch {
    const fallback = document.createElement('textarea');
    fallback.value = code;
    fallback.style.position = 'fixed';
    fallback.style.opacity = '0';
    document.body.append(fallback);
    fallback.select();
    copied = document.execCommand('copy');
    fallback.remove();
  }
  if (copied) flashCopied(button);
  else setNotice('复制失败，请手动选择代码复制', true);
}

function flashCopied(button) {
  button.textContent = '已复制';
  button.classList.add('copied');
  clearTimeout(button._copyTimer);
  button._copyTimer = setTimeout(() => {
    button.textContent = '复制';
    button.classList.remove('copied');
  }, 1500);
}

async function handleMarkdownLink(event, tab, target) {
  event.preventDefault();
  const resolved = resolveMarkdownTarget(target || '');
  if (!resolved) {
    setNotice('无法打开此链接', true);
    return;
  }
  try {
    if (resolved.url) {
      if (desktop) await invoke('open_markdown_url', { target: resolved.url });
      else window.open(resolved.url, '_blank', 'noopener,noreferrer');
    } else if (resolved.path && tab.path) {
      const separator = tab.path.includes('\\') ? '\\' : '/';
      const filePath = tab.path.slice(0, tab.path.lastIndexOf(separator) + 1) + resolved.path;
      const opened = await openFiles([filePath]);
      if (opened?.markdownMode && resolved.anchor) scrollToMarkdownAnchor(opened, resolved.anchor);
    } else if (!resolved.path && resolved.anchor) {
      scrollToMarkdownAnchor(tab, resolved.anchor);
    }
  } catch (error) {
    setNotice('无法打开链接 · ' + error, true);
  }
}

function refreshOutline(tab) {
  const outline = get('outline');
  get('outline-section').hidden = !tab.markdownMode || tab.headings.length === 0;
  outline.replaceChildren();
  if (!tab.markdownMode) return;
  for (const heading of tab.headings) {
    const item = button(heading.title || '标题', 'outline-item outline-level-' + heading.level);
    item.addEventListener('click', () => {
      if (tab.viewMode !== 'edit') scrollToMarkdownAnchor(tab, heading.anchor);
      if (tab.viewMode !== 'preview') goToLine(heading.line + 1);
    });
    outline.append(item);
  }
}

function dirty(tab) {
  return tab.editor.value !== tab.savedText || tab.eol !== tab.savedEol;
}

function refreshTab(tab) {
  const name = tabName(tab);
  tab.label.textContent = name;
  tab.marker.hidden = !dirty(tab);
  tab.switcher.title = tab.path || name;
  tab.switcher.setAttribute('aria-label', dirty(tab) ? `${name}，未保存` : name);
  tab.close.setAttribute('aria-label', `关闭 ${name}`);
  tab.close.title = '关闭标签';
}

function activate(tab, focus = true) {
  active = tab;
  for (const item of tabs) {
    const selected = item === tab;
    item.panel.hidden = !selected;
    item.header.classList.toggle('active', selected);
    item.switcher.setAttribute('aria-selected', String(selected));
    item.switcher.tabIndex = selected ? 0 : -1;
  }
  tab.editor.wrap = wrap ? 'soft' : 'off';
  tab.header.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  setNotice(tab.mixed ? '混合换行符将在保存时统一' : '');
  showMarkdownView(tab);
  updateDocument();
  refreshSearch();
  if (focus && !tab.editor.hidden) tab.editor.focus();
}

function updateDocument() {
  const path = get('document-path');
  path.textContent = active.path || '未命名';
  path.title = active.path || '';
  lineEnding.value = active.eol;
  get('encoding').textContent = active.encoding;
  document.title = `${dirty(active) ? '● ' : ''}${tabName(active)} — ${appName}`;
  onEditorLayout();
  showCursor();
  let characters = 0;
  let lines = 1;
  for (const character of active.editor.value) {
    if (character === '\n') lines++;
    else characters++;
  }
  active.lineCount = lines;
  refreshGutter(active);
  get('count').textContent = `${characters} 字符`;
  showNotice();
}

function onEditorLayout() {
  if (!active) return;
  active.editor.wrap = wrap ? 'soft' : 'off';
  active.panel.classList.toggle('wrapped', wrap);
  active.stage.classList.toggle('wrapped', wrap);
  refreshGutter(active);
  refreshEditorHighlight(active);
}

function syncHighlight(tab) {
  if (!tab.highlight) return;
  tab.highlight.scrollTop = tab.editor.scrollTop;
  tab.highlight.scrollLeft = tab.editor.scrollLeft;
}

function refreshEditorHighlight(tab) {
  if (!tab.highlightCode) return;
  const language = sourceLanguageFromPath(tab.path);
  let html = highlightSource(tab.editor.value, language);
  if (tab.editor.value.endsWith('\n')) html += '<br>';
  tab.highlightCode.innerHTML = html;
  tab.stage.classList.toggle('wrapped', wrap);
  syncHighlight(tab);
}

function refreshGutter(tab) {
  if (tab.panel.hidden || wrap) return;
  const lineHeight = Number.parseFloat(getComputedStyle(tab.editor).lineHeight);
  const first = Math.floor(tab.editor.scrollTop / lineHeight);
  const visible = Math.max(1, Math.ceil(tab.editor.clientHeight / lineHeight) + 1);
  const rendered = Math.min(visible, Math.max(0, tab.lineCount - first));
  if (first !== tab.firstLine || rendered !== tab.visibleLines) {
    tab.gutter.textContent = Array.from({ length: rendered }, (_, index) => first + index + 1).join('\n');
    tab.firstLine = first;
    tab.visibleLines = rendered;
  }
  tab.gutter.scrollTop = 0;
  tab.gutter.style.transform = `translateY(${first * lineHeight - tab.editor.scrollTop}px)`;
}

function showCursor() {
  if (!active) return;
  const { value, selectionStart, selectionEnd, selectionDirection } = active.editor;
  const caret = selectionDirection === 'backward' ? selectionStart : selectionEnd;
  const before = value.slice(0, caret);
  const lastBreak = before.lastIndexOf('\n');
  let column = 1;
  for (const character of before.slice(lastBreak + 1)) column++;
  const line = before.split('\n').length;
  const selected = selectionEnd !== selectionStart ? `（选中 ${[...value.slice(selectionStart, selectionEnd)].length}）` : '';
  get('cursor').textContent = `第 ${line} 行，第 ${column} 列${selected}`;
}

function onEdit(tab) {
  notice = '';
  errorNotice = false;
  refreshTab(tab);
  clearTimeout(tab.previewTimer);
  if (tab.markdownMode) tab.previewTimer = setTimeout(() => refreshMarkdown(tab), 120);
  refreshEditorHighlight(tab);
  updateDocument();
  refreshSearch();
}

function setNotice(message, error = false) {
  notice = message;
  errorNotice = error;
  showNotice();
}

function showNotice() {
  const node = get('notice');
  node.textContent = notice || (dirty(active) ? '未保存' : '就绪');
  node.className = errorNotice ? 'error' : dirty(active) ? 'unsaved' : '';
  node.title = node.textContent;
}

function recentPaths() {
  try {
    const paths = JSON.parse(preferences.getItem('3f-notepad-recent') || '[]');
    return Array.isArray(paths) ? paths.filter((path) => typeof path === 'string') : [];
  } catch {
    return [];
  }
}

function remember(path) {
  preferences.setItem('3f-notepad-recent', JSON.stringify([path, ...recentPaths().filter((item) => item !== path)].slice(0, 12)));
  showRecent();
}

function showRecent() {
  const list = get('recent');
  list.replaceChildren();
  const paths = recentPaths();
  if (paths.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = '还没有打开过文件';
    list.append(empty);
  }
  for (const path of paths) {
    const item = button(basename(path), 'recent-item');
    item.title = path;
    item.addEventListener('click', () => openFiles([path]));
    list.append(item);
  }
}

function findOpenPath(path) {
  return tabs.find((tab) => tab.path === path);
}

async function openFiles(paths) {
  if (fileBusy || confirmingClose) return;
  if (!desktop) {
    setNotice('请在桌面应用中打开本地文件', true);
    return;
  }
  fileBusy = true;
  const failed = [];
  try {
    const selected = paths || await open({ multiple: true });
    let opened;
    for (const path of selected || []) {
      try {
        const existing = findOpenPath(path);
        if (existing) {
          activate(existing);
          opened = existing;
          remember(existing.path);
          continue;
        }
        const file = await invoke('read_file', { path });
        const canonical = findOpenPath(file.path);
        if (canonical) { activate(canonical); opened = canonical; }
        else {
          const initial = tabs.length === 1 && !active.path && !active.markdownMode && !active.editor.value && !dirty(active) ? active : null;
          opened = newTab(file);
          if (initial) removeTab(initial);
        }
        remember(file.path);
      } catch (error) {
        failed.push(`${basename(path)} · ${error}`);
      }
    }
    if (failed.length) setNotice(failed.join('；'), true);
    return opened;
  } catch (error) {
    setNotice(`打开失败 · ${error}`, true);
  } finally {
    fileBusy = false;
  }
}

async function saveTab(tab, saveAs = false) {
  if (fileBusy || confirmingClose) return;
  if (!desktop) {
    setNotice('请在桌面应用中保存文件', true);
    return;
  }
  fileBusy = true;
  try {
    const path = !tab.path || saveAs
      ? await save({
        defaultPath: tab.path || (tab.markdownMode ? '未命名.md' : '未命名.txt'),
        filters: tab.markdownMode ? [markdownFilter, ...filters] : [...filters, markdownFilter]
      })
      : tab.path;
    if (!path) return;

    const other = findOpenPath(path);
    if (other && other !== tab) {
      setNotice('该文件已在另一个标签中打开', true);
      return;
    }
    const text = tab.editor.value;
    const eol = tab.eol;
    if (!saveAs && path === tab.path && !dirty(tab)) {
      setNotice('已保存');
      return;
    }
    const content = text.replaceAll('\n', lineEndings[eol]);
    const otherPaths = tabs.filter((item) => item !== tab && item.path).map((item) => item.path);
    tab.path = await invoke('write_file', { path, content, encoding: tab.encoding, otherPaths });
    if (isMarkdownPath(tab.path)) tab.markdownMode = true;
    tab.savedText = text;
    tab.savedEol = eol;
    tab.mixed = false;
    remember(tab.path);
    refreshTab(tab);
    if (active === tab) { showMarkdownView(tab); updateDocument(); }
    setNotice(dirty(tab) ? '已保存快照，仍有未保存的更改' : `已保存 ${tabName(tab)}`);
  } catch (error) {
    setNotice(`保存失败 · ${error}`, true);
  } finally {
    fileBusy = false;
  }
}

async function confirmDiscard(message) {
  return desktop
    ? confirm(message, { title: '未保存的更改', kind: 'warning', okLabel: '放弃更改', cancelLabel: '取消' })
    : window.confirm(message);
}

function removeTab(tab) {
  clearTimeout(tab.previewTimer);
  const index = tabs.indexOf(tab);
  tabs.splice(index, 1);
  tab.header.remove();
  tab.panel.remove();
  if (active === tab) {
    if (tabs.length) activate(tabs[Math.min(index, tabs.length - 1)]);
    else newTab();
  }
}

async function closeTab(tab) {
  if (fileBusy || confirmingClose) return;
  confirmingClose = true;
  try {
    if (!dirty(tab) || await confirmDiscard(`放弃「${tabName(tab)}」中未保存的更改？`)) removeTab(tab);
  } catch (error) {
    setNotice(`无法确认关闭 · ${error}`, true);
  } finally {
    confirmingClose = false;
  }
}

function refreshSearch() {
  matchIndex = -1;
  searchResults = [];
  if (searchPanel.hidden || !query.value) {
    showMatches();
    return;
  }
  const escaped = query.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  searchResults = Array.from(active.editor.value.matchAll(new RegExp(escaped, matchCase.checked ? 'gu' : 'giu')), (match) => match.index);
  showMatches();
}

function showMatches() {
  const count = get('match-count');
  if (!query.value || searchPanel.hidden) count.textContent = '';
  else if (searchResults.length === 0) count.textContent = '无结果';
  else if (matchIndex === -1) count.textContent = `${searchResults.length} 项`;
  else count.textContent = `${matchIndex + 1} / ${searchResults.length}`;
}

function highlightMatch(backward = false) {
  if (!searchResults.length) return;
  const origin = backward ? active.editor.selectionStart : active.editor.selectionEnd;
  const index = backward ? searchResults.findLastIndex((start) => start < origin) : searchResults.findIndex((start) => start >= origin);
  const fallback = backward ? searchResults.length - 1 : 0;
  matchIndex = index < 0 ? fallback : index;
  const start = searchResults[matchIndex];
  selectInEditor(start, start + query.value.length, true);
  showMatches();
}

function selectInEditor(start, end = start, focus = false) {
  if (focus && active.editor.hidden) {
    active.viewMode = 'split';
    showMarkdownView(active);
  }
  const editor = active.editor;
  if (focus) editor.focus();
  editor.setSelectionRange(start, end);
  if (!wrap) {
    const before = editor.value.slice(0, start);
    const row = before.split('\n').length - 1;
    const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
    const y = row * lineHeight;
    if (y < editor.scrollTop || y + lineHeight > editor.scrollTop + editor.clientHeight - 24) {
      editor.scrollTop = Math.max(0, y - editor.clientHeight / 3);
    }
    const style = getComputedStyle(editor);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.font = `${style.fontSize} ${style.fontFamily}`;
    const lineStart = before.lastIndexOf('\n') + 1;
    const x = context.measureText(editor.value.slice(lineStart, start).replaceAll('\t', '    ')).width;
    if (x < editor.scrollLeft || x > editor.scrollLeft + editor.clientWidth - 48) {
      editor.scrollLeft = Math.max(0, x - editor.clientWidth / 3);
    }
  } else {
    const mirror = document.createElement('div');
    mirror.className = 'wrap-measure';
    mirror.style.width = editor.clientWidth + 'px';
    const caret = document.createElement('span');
    caret.textContent = '\u200b';
    mirror.append(editor.value.slice(0, start), caret, editor.value.slice(start));
    editor.parentElement.append(mirror);
    const row = caret.offsetTop;
    mirror.remove();
    if (row < editor.scrollTop || row > editor.scrollTop + editor.clientHeight - 48) {
      editor.scrollTop = Math.max(0, row - editor.clientHeight / 3);
    }
  }
  showCursor();
}

function changeSelection(text) {
  if (active.editor.hidden) setMarkdownView('split');
  const editor = active.editor;
  editor.focus();
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  const previous = editor.value;
  const command = text ? 'insertText' : 'delete';
  if (text || start !== end) document.execCommand(command, false, text);
  if (editor.value === previous && previous.slice(start, end) !== text) {
    editor.setRangeText(text, start, end, 'end');
    onEdit(active);
  }
}

function replaceMatches(all) {
  if (!searchResults.length) return;
  const current = active.editor.value;
  if (all) {
    const parts = [];
    let from = 0;
    for (const index of searchResults) {
      parts.push(current.slice(from, index), replacement.value);
      from = index + query.value.length;
    }
    parts.push(current.slice(from));
    const count = searchResults.length;
    active.editor.select();
    changeSelection(parts.join(''));
    setNotice(`已替换 ${count} 项`);
    return;
  }
  const selected = searchResults.includes(active.editor.selectionStart)
    && active.editor.selectionEnd - active.editor.selectionStart === query.value.length;
  if (!selected) highlightMatch();
  changeSelection(replacement.value);
  highlightMatch();
}

function showSearch(replace = false) {
  const selection = active.editor.value.slice(active.editor.selectionStart, active.editor.selectionEnd);
  if (selection && !selection.includes('\n')) query.value = selection;
  searchPanel.hidden = false;
  if (replace) replaceRow.hidden = false;
  document.querySelector('[data-action="find"][aria-expanded]').setAttribute('aria-expanded', 'true');
  refreshSearch();
  query.focus();
  query.select();
}

function hideSearch() {
  searchPanel.hidden = true;
  replaceRow.hidden = true;
  document.querySelector('[data-action="find"][aria-expanded]').setAttribute('aria-expanded', 'false');
  refreshSearch();
  active.editor.focus();
}

function changeTheme() {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  preferences.setItem('3f-notepad-theme', theme);
}

function showSidebar() {
  document.querySelector('.sidebar').hidden = !sidebar;
  preferences.setItem('3f-notepad-sidebar', sidebar ? 'visible' : 'hidden');
}

function setFontSize(size) {
  fontSize = Math.max(10, Math.min(32, size));
  document.documentElement.style.setProperty('--editor-font', `${fontSize}px`);
  preferences.setItem('3f-notepad-font-size', String(fontSize));
  onEditorLayout();
}

function setWrap() {
  preferences.setItem('3f-notepad-wrap', String(wrap));
  get('wrap-button').setAttribute('aria-pressed', String(wrap));
  onEditorLayout();
}

function markdownInsert(prefix, suffix = '', placeholder = '文本', block = false) {
  if (!active.markdownMode || active.editor.hidden) return;
  const editor = active.editor;
  const start = editor.selectionStart;
  const selected = editor.value.slice(editor.selectionStart, editor.selectionEnd) || placeholder;
  const before = block && start > 0 && editor.value[start - 1] !== '\n' ? '\n' : '';
  const after = block && editor.selectionEnd < editor.value.length && editor.value[editor.selectionEnd] !== '\n' ? '\n' : '';
  changeSelection(before + prefix + selected + suffix + after);
  editor.setSelectionRange(start + before.length + prefix.length, start + before.length + prefix.length + selected.length);
  showCursor();
}

function setMarkdownView(viewMode) {
  active.viewMode = viewMode;
  showMarkdownView(active);
  onEditorLayout();
}

function openGoDialog() {
  const field = get('line-number');
  field.max = active.lineCount;
  field.value = active.editor.value.slice(0, active.editor.selectionStart).split('\n').length;
  goDialog.returnValue = '';
  goDialog.showModal();
  field.select();
}

goDialog.addEventListener('close', () => {
  if (goDialog.returnValue !== 'go') {
    active.editor.focus();
    return;
  }
  goToLine(Number(get('line-number').value));
});

function goToLine(line) {
  const text = active.editor.value;
  let start = 0;
  for (let row = 1; row < line; row++) {
    const next = text.indexOf('\n', start);
    if (next === -1) break;
    start = next + 1;
  }
  selectInEditor(start, start, true);
}

async function pasteFromMenu() {
  const editor = active.editor;
  editor.focus();
  try {
    const text = await navigator.clipboard.readText();
    if (active.editor === editor && text) changeSelection(text.replace(/\r\n?/g, '\n'));
  } catch {
    setNotice(`可用 ${platform}+V 粘贴`, true);
  }
}

function nativeEdit(command) {
  if (active.editor.hidden) setMarkdownView('split');
  active.editor.focus();
  document.execCommand(command);
  showCursor();
}

const actions = {
  new: () => newTab(),
  newMarkdown: () => newTab(undefined, true),
  open: () => openFiles(),
  save: () => saveTab(active),
  saveAs: () => saveTab(active, true),
  close: () => closeTab(active),
  undo: () => nativeEdit('undo'),
  redo: () => nativeEdit('redo'),
  cut: () => nativeEdit('cut'),
  copy: () => nativeEdit('copy'),
  paste: pasteFromMenu,
  selectAll: () => selectInEditor(0, active.editor.value.length, true),
  find: () => showSearch(),
  replace: () => showSearch(true),
  hideSearch,
  toggleReplace: () => {
    replaceRow.hidden = !replaceRow.hidden;
    (replaceRow.hidden ? query : replacement).focus();
  },
  previous: () => highlightMatch(true),
  next: () => highlightMatch(),
  replaceOne: () => replaceMatches(false),
  replaceAll: () => replaceMatches(true),
  go: openGoDialog,
  timestamp: () => changeSelection(new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())),
  sidebar: () => { sidebar = !sidebar; showSidebar(); },
  theme: changeTheme,
  wrap: () => { wrap = !wrap; setWrap(); },
  markdownMode: () => {
    active.markdownMode = !active.markdownMode;
    setMarkdownView(active.markdownMode ? 'split' : 'edit');
  },
  mdHeading: () => markdownInsert('## ', '', '标题', true),
  mdBold: () => markdownInsert('**', '**'),
  mdItalic: () => markdownInsert('*', '*'),
  mdCode: () => markdownInsert('`', '`', '代码'),
  mdLink: () => markdownInsert('[', '](https://)', '链接文本'),
  mdTask: () => markdownInsert('- [ ] ', '', '任务', true),
  mdStrike: () => markdownInsert('~~', '~~'),
  mdQuote: () => markdownInsert('> ', '', '引用', true),
  mdList: () => markdownInsert('- ', '', '列表项', true),
  mdImage: () => markdownInsert('![', '](images/example.png)', '图片说明'),
  mdTable: () => markdownInsert('\n| ', ' | 列 2 |\n| --- | --- |\n| 内容 | 内容 |\n', '列 1', true),
  mdFence: () => markdownInsert('\x60\x60\x60\n', '\n\x60\x60\x60', '代码', true),
  mdMath: () => markdownInsert('$', '$', 'x^2'),
  mdFootnote: () => {
    if (!active.markdownMode || active.editor.hidden) return;
    const editor = active.editor;
    let label = 1;
    while (editor.value.includes('[^' + label + ']')) label++;
    const offset = editor.selectionEnd;
    const suffix = editor.value.slice(offset);
    editor.setSelectionRange(offset, editor.value.length);
    changeSelection('[^' + label + ']' + suffix + '\n\n[^' + label + ']: 脚注内容\n');
    editor.setSelectionRange(editor.value.length - 5, editor.value.length - 1);
    showCursor();
  },
  zoomIn: () => setFontSize(fontSize + 1),
  zoomOut: () => setFontSize(fontSize - 1),
  zoomReset: () => setFontSize(15)
};

const mainMenus = [...app.querySelectorAll('details')];
for (const menu of mainMenus) {
  menu.addEventListener('toggle', () => {
    if (menu.open) for (const other of mainMenus) if (other !== menu) other.open = false;
  });
}
app.addEventListener('click', (event) => {
  const clicked = event.target.closest('[data-action]');
  if (!event.target.closest('summary')) for (const menu of mainMenus) menu.open = false;
  if (clicked) actions[clicked.dataset.action]();
});
query.addEventListener('input', refreshSearch);
get('markdown-view').addEventListener('change', (event) => setMarkdownView(event.target.value));
matchCase.addEventListener('change', refreshSearch);
lineEnding.addEventListener('change', () => {
  active.eol = lineEnding.value;
  notice = '';
  errorNotice = false;
  refreshTab(active);
  updateDocument();
});
new ResizeObserver(() => onEditorLayout()).observe(editorList);

const shortcuts = {
  n: 'new', o: 'open', s: 'save', w: 'close', f: 'find', h: 'replace', g: 'go',
  enter: 'timestamp', '=': 'zoomIn', '+': 'zoomIn', '-': 'zoomOut', '0': 'zoomReset',
  'shift+s': 'saveAs'
};
document.addEventListener('keydown', (event) => {
  if (event.isComposing || goDialog.open) return;
  if (event.key === 'Escape') {
    const openMenu = mainMenus.find((menu) => menu.open);
    if (openMenu) {
      openMenu.open = false;
      openMenu.querySelector('summary').focus();
    } else if (!searchPanel.hidden) hideSearch();
    return;
  }
  if ((event.key === 'Enter' && event.target === query) || event.key === 'F3') {
    event.preventDefault();
    if (searchPanel.hidden) showSearch();
    else highlightMatch(event.shiftKey);
    return;
  }
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    const key = event.key.toLowerCase();
    if (event.target === active.editor && active.markdownMode && !event.shiftKey && (key === 'b' || key === 'i')) {
      event.preventDefault();
      actions[key === 'b' ? 'mdBold' : 'mdItalic']();
      return;
    }
    const action = shortcuts[event.shiftKey && key === 's' ? 'shift+s' : key];
    if (action) {
      event.preventDefault();
      actions[action]();
    }
  }
});

document.documentElement.dataset.theme = preferences.getItem('3f-notepad-theme')
  || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
setFontSize(fontSize);
showSidebar();
showRecent();
newTab();
setWrap();

if (desktop) {
  const windowHandle = getCurrentWindow();
  Promise.all([
    windowHandle.onDragDropEvent(({ payload }) => {
      if (payload.type === 'drop') openFiles(payload.paths);
    }),
    windowHandle.onCloseRequested(async (event) => {
      if (fileBusy || confirmingClose) {
        event.preventDefault();
        return;
      }
      const modified = tabs.filter(dirty);
      if (!modified.length) return;
      confirmingClose = true;
      try {
        if (!await confirmDiscard(`有 ${modified.length} 个文档尚未保存。退出并放弃更改？`)) event.preventDefault();
      } catch (error) {
        event.preventDefault();
        setNotice(`无法确认关闭 · ${error}`, true);
      } finally {
        confirmingClose = false;
      }
    })
  ]).catch((error) => setNotice(`无法注册窗口事件 · ${error}`, true));

  invoke('initial_file')
    .then((path) => { if (path) openFiles([path]); })
    .catch((error) => setNotice(`读取启动文件失败 · ${error}`, true));
}
