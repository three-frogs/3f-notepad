import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';
import { katex } from '@mdit/plugin-katex';
import highlight from 'highlight.js/lib/common';

export const markdownExtensions = ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdwn', 'rmd'];

export function isMarkdownPath(path) {
  const filename = path?.split(/[\\/]/).at(-1) ?? '';
  const dot = filename.lastIndexOf('.');
  return dot >= 0 && markdownExtensions.includes(filename.slice(dot + 1).toLowerCase());
}

const parser = new MarkdownIt({
  html: false,
  linkify: true,
  highlight(code, language) {
    return language && highlight.getLanguage(language)
      ? highlight.highlight(code, { language, ignoreIllegals: true }).value
      : '';
  }
}).use(footnote).use(taskLists).use(katex, {
  trust: false,
  throwOnError: false,
  maxExpand: 500,
  maxSize: 20,
  output: 'mathml'
});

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
