import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMarkdownPath, renderMarkdown, resolveMarkdownTarget, sourceLanguageFromPath, highlightSource } from './markdown.js';

test('renders Markdown extensions with stable heading destinations', () => {
  const source = [
    '# 中文 **标题**', '', '# 中文 标题', '', 'Setext', '------', '',
    '| A | B |', '| :---: | ---: |', '| ~~删~~ | 内容 |', '',
    '- [x] 完成', '- [ ] 待办', '', '脚注[^one]', '', '[^one]: 说明', '',
    '$x^2$', '', '$$', 'y = x^2', '$$', '',
    '```javascript', 'const message = "<tag>";', '```', '',
    '```xml', '<note id="n1">你好</note>', '```', '',
    '```html', '<div class="card">hi</div>', '```', '',
    '```css', 'div.card { color: #255fcb; }', '```', '',
    'https://example.com'
  ].join('\n');
  const { html, headings } = renderMarkdown(source, 'doc');
  assert.deepEqual(headings.map(({ anchor, line }) => [anchor, line]), [
    ['中文-标题', 0], ['中文-标题-1', 2], ['setext', 4]
  ]);
  for (const feature of ['<table>', 'align-center', 'align-right', '<s>', 'task-list-item',
    'checked=', 'footnote-ref', 'fn-doc-', '<math', 'katex-block', 'hljs-keyword', '&lt;tag&gt;',
    'data-target="https://example.com"', 'code-block', 'code-block-lang', 'data-code-copy',
    'language-xml', 'language-javascript', 'language-css', 'hljs-tag', 'hljs-attr',
    'hljs-selector-tag', 'hljs-number']) {
    assert.ok(html.includes(feature), feature);
  }
});

test('renders unknown fenced language as escaped plaintext', () => {
  const source = [
    '```unknown', '<div class="x">a & b</div>', '```'
  ].join('\n');
  const { html } = renderMarkdown(source, 'doc');
  assert.ok(html.includes('language-plaintext'));
  assert.ok(html.includes('&lt;div class=&quot;x&quot;&gt;a &amp; b&lt;/div&gt;'));
});

test('escapes source HTML and suppresses automatic external navigation and image loads', () => {
  const { html } = renderMarkdown(
    '<img src=x onerror=evil()>\n\n[bad](javascript:evil())\n\n![描述](img/a%20b.png)\n\n[link](../guide.md#intro)', 'doc'
  );
  assert.ok(html.includes('&lt;img'));
  assert.ok(!html.includes('href="javascript:'));
  assert.doesNotMatch(html, /<img\b[^>]*\ssrc=/);
  assert.ok(html.includes('data-source="img/a%20b.png"'));
  assert.ok(html.includes('href="#"'));
});

test('recognizes supported extensions and resolves encoded relative paths and anchors', () => {
  assert.equal(isMarkdownPath('C:\\docs\\Guide.MARKDOWN'), true);
  assert.equal(isMarkdownPath(undefined), false);
  assert.equal(isMarkdownPath('md'), false);
  assert.deepEqual(resolveMarkdownTarget('docs/a%20b.md#%E6%91%98%E8%A6%81'), { path: 'docs/a b.md', anchor: '摘要' });
  assert.deepEqual(resolveMarkdownTarget('#intro'), { anchor: 'intro' });
  assert.deepEqual(resolveMarkdownTarget('https://example.com'), { url: 'https://example.com' });
  for (const target of ['//example.com', '%2Froot', 'javascript:evil()', 'file:///a', 'x/a%3Ab', 'x%00.md']) {
    assert.equal(resolveMarkdownTarget(target), null, target);
  }
});

test('maps source file extensions to registered highlight languages', () => {
  assert.equal(sourceLanguageFromPath('C:\\web\\index.html'), 'xml');
  assert.equal(sourceLanguageFromPath('index.htm'), 'xml');
  assert.equal(sourceLanguageFromPath('app.svg'), 'xml');
  assert.equal(sourceLanguageFromPath('note.xml'), 'xml');
  assert.equal(sourceLanguageFromPath('main.js'), 'javascript');
  assert.equal(sourceLanguageFromPath('module.mjs'), 'javascript');
  assert.equal(sourceLanguageFromPath('view.tsx'), 'typescript');
  assert.equal(sourceLanguageFromPath('styles.css'), 'css');
  assert.equal(sourceLanguageFromPath('data.json'), 'json');
  assert.equal(sourceLanguageFromPath('build.sh'), 'bash');
  assert.equal(sourceLanguageFromPath('config.ini'), 'ini');
  assert.equal(sourceLanguageFromPath('main.rs'), 'rust');
  assert.equal(sourceLanguageFromPath('query.sql'), 'sql');
  assert.equal(sourceLanguageFromPath('app.yml'), 'yaml');
  assert.equal(sourceLanguageFromPath('README.md'), 'markdown');
  assert.equal(sourceLanguageFromPath('plain.txt'), null);
  assert.equal(sourceLanguageFromPath(undefined), null);
});

test('highlights source files and escapes unknown language content', () => {
  const html = highlightSource('<div class="x">a & b</div>', sourceLanguageFromPath('index.html'));
  assert.ok(html.includes('hljs-tag'));
  assert.ok(html.includes('hljs-attr'));
  const plain = highlightSource('<b>x</b>', null);
  assert.equal(plain, '&lt;b&gt;x&lt;/b&gt;');
});
