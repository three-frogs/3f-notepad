import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import { katex } from '@mdit/plugin-katex';
import hljs from 'highlight.js/lib/core';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import ini from 'highlight.js/lib/languages/ini';
import markdownLang from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import yaml from 'highlight.js/lib/languages/yaml';

hljs.registerLanguage('xml', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('markdown', markdownLang);
hljs.registerLanguage('python', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('yaml', yaml);

export const markdownExtensions = ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdwn', 'rmd'];

// 常见缩写与高亮语言之间的映射，便于在代码块信息串中直接使用 js、html、yml 等写法。
const languageAliases = {
  html: 'xml', xhtml: 'xml', svg: 'xml', xsl: 'xml', rss: 'xml', atom: 'xml', plist: 'xml',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', node: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  sh: 'bash', shell: 'bash', zsh: 'bash',
  yml: 'yaml',
  conf: 'ini', cfg: 'ini',
  md: 'markdown'
};

function resolveLanguage(requested) {
  const normalized = (requested || '').toLowerCase();
  if (!normalized) return null;
  const canonical = languageAliases[normalized] || normalized;
  return hljs.getLanguage(canonical) ? canonical : null;
}

// 源码文件扩展名到高亮语言的映射，用于编辑器直接打开 .html/.js/.css 等文件时着色。
const extensionToLanguage = {
  html: 'xml', htm: 'xml', xhtml: 'xml', svg: 'xml', xml: 'xml', xsl: 'xml',
  rss: 'xml', atom: 'xml', plist: 'xml',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  esm: 'javascript', node: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  css: 'css', json: 'json', jsonc: 'json',
  sh: 'bash', bash: 'bash', zsh: 'bash',
  ini: 'ini', conf: 'ini', cfg: 'ini',
  py: 'python', python: 'python', rs: 'rust', sql: 'sql',
  yaml: 'yaml', yml: 'yaml', md: 'markdown', markdown: 'markdown'
};

export function sourceLanguageFromPath(path) {
  if (!path) return null;
  const ext = path.split(/[\\/]/).at(-1)?.split('.').pop()?.toLowerCase();
  if (!ext) return null;
  const canonical = extensionToLanguage[ext];
  return canonical && hljs.getLanguage(canonical) ? canonical : null;
}

export function highlightSource(code, language) {
  if (!language) return escapeHtml(code);
  try {
    return hljs.highlight(code, { language, ignoreIllegals: true }).value;
  } catch {
    return escapeHtml(code);
  }
}

const escapeHtml = (value) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export function isMarkdownPath(path) {
  const filename = path?.split(/[\\/]/).at(-1) ?? '';
  const dot = filename.lastIndexOf('.');
  return dot >= 0 && markdownExtensions.includes(filename.slice(dot + 1).toLowerCase());
}

const parser = new MarkdownIt({
  html: false,
  linkify: true
}).use(footnote).use(taskLists).use(katex, {
  trust: false,
  throwOnError: false,
  maxExpand: 500,
  maxSize: 20,
  output: 'mathml'
});

// 自定义围栏代码块：标注语言名称，附复制按钮；未知语言按纯文本转义展示。
parser.renderer.rules.fence = (tokens, index) => {
  const token = tokens[index];
  const requested = (token.info.trim().split(/\s+/)[0] || '').toLowerCase();
  const raw = token.content.replace(/\n$/, '');
  const canonical = resolveLanguage(requested);

  let codeHtml;
  let langClass;
  if (canonical) {
    const result = hljs.highlight(raw, { language: canonical, ignoreIllegals: true });
    codeHtml = result.value;
    langClass = result.language;
  } else {
    codeHtml = escapeHtml(raw);
    langClass = 'plaintext';
  }

  const label = requested || 'text';
  return [
    '<div class="code-block">',
    '<div class="code-block-header">',
    `<span class="code-block-lang">${escapeHtml(label)}</span>`,
    '<button type="button" class="code-block-copy" data-code-copy aria-label="复制代码块">复制</button>',
    '</div>',
    `<pre class="code-block-pre"><code class="hljs language-${langClass}">${codeHtml}</code></pre>`,
    '</div>'
  ].join('');
};

const image = parser.renderer.rules.image;
for (const tag of ['th_open', 'td_open']) {
  parser.renderer.rules[tag] = (tokens, index, options, env, renderer) => {
    const token = tokens[index];
    const align = token.attrGet('style')?.split(':')[1];
    if (align) {
      token.attrs = token.attrs.filter(([name]) => name !== 'style');
      token.attrSet('class', 'align-' + align);
    }
    return renderer.renderToken(tokens, index, options);
  };
}
parser.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const target = token.attrGet('href');
  if (target === null) return renderer.renderToken(tokens, index, options);
  if (!target.startsWith('#')) {
    token.attrSet('data-target', target);
    token.attrSet('href', '#');
  }
  return renderer.renderToken(tokens, index, options);
};
parser.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const source = token.attrGet('src');
  token.attrs = token.attrs.filter(([name]) => name !== 'src');
  token.attrSet('data-source', source);
  return image(tokens, index, options, env, renderer);
};

export function renderMarkdown(source, docId) {
  const env = { docId };
  const tokens = parser.parse(source, env);
  const headings = [];
  const ids = new Set();

  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'heading_open') continue;
    const title = tokens[index + 1].children
      .map((child) => child.content || '')
      .join('').trim();
    const slug = title.toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replace(/ /g, '-') || 'heading';
    let anchor = slug;
    for (let suffix = 1; ids.has(anchor); suffix++) anchor = slug + '-' + suffix;
    ids.add(anchor);
    const id = docId + '-heading-' + anchor;
    token.attrSet('id', id);
    headings.push({ id, anchor, title, line: token.map[0], level: Number(token.tag[1]) });
  }

  return { html: parser.renderer.render(tokens, parser.options, env), headings };
}

export function resolveMarkdownTarget(source) {
  let target;
  try { target = decodeURIComponent(source); } catch { return null; }
  if (/[\u0000-\u001f\u007f]/.test(target)) return null;
  if (source.startsWith('#')) return { anchor: target.slice(1) };
  if (/^https?:\/\//i.test(source) || /^mailto:/i.test(source)) return { url: source };
  if (/^[/\\]|^[a-z][a-z\d+.-]*:/i.test(target)) return null;
  const [path, anchor] = source.split('#', 2);
  try {
    if (!path || path.includes('?')) return null;
    const decodedPath = decodeURIComponent(path);
    if (decodedPath.split(/[\\/]/).some((part) => part.includes(':'))) return null;
    return { path: decodedPath, anchor: anchor && decodeURIComponent(anchor) };
  } catch { return null; }
}
