import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMarkdownPath, renderMarkdown, resolveMarkdownTarget } from './markdown.js';

test('renders Markdown extensions with stable heading destinations', () => {
  const source = [
    '# 中文 **标题**', '', '# 中文 标题', '', 'Setext', '------', '',
    '| A | B |', '| :---: | ---: |', '| ~~删~~ | 内容 |', '',
    '- [x] 完成', '- [ ] 待办', '', '脚注[^one]', '', '[^one]: 说明', '',
    '$x^2$', '', '$$', 'y = x^2', '$$', '',
    '\x60\x60\x60javascript', 'const message = "<tag>";', '\x60\x60\x60', '',
    'https://example.com'
  ].join('\n');
  const { html, headings } = renderMarkdown(source, 'doc');
  assert.deepEqual(headings.map(({ anchor, line }) => [anchor, line]), [
    ['中文-标题', 0], ['中文-标题-1', 2], ['setext', 4]
  ]);
  for (const feature of ['<table>', 'align-center', 'align-right', '<s>', 'task-list-item',
    'checked=', 'footnote-ref', 'fn-doc-', '<math', 'katex-block', 'hljs-keyword', '&lt;tag&gt;',
    'data-target="https://example.com"']) {
    assert.ok(html.includes(feature), feature);
  }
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
