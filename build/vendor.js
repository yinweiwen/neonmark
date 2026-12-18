/* 把渲染层需要的第三方库从 node_modules 拷到 src/renderer/vendor（打包时不依赖 node_modules）。 */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const nm = path.join(root, 'node_modules');
const out = path.join(root, 'src', 'renderer', 'vendor');

function copy(rel, dest) {
  const src = path.join(nm, rel);
  if (!fs.existsSync(src)) throw new Error('缺少依赖文件：' + rel);
  const target = path.join(out, dest);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(src, target);
}

function copyDir(rel, dest, filter) {
  const src = path.join(nm, rel);
  if (!fs.existsSync(src)) throw new Error('缺少依赖目录：' + rel);
  const target = path.join(out, dest);
  fs.mkdirSync(target, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    if (filter && !filter(f)) continue;
    const s = path.join(src, f);
    if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(target, f));
  }
}

const FILES = [
  ['marked/lib/marked.umd.js', 'marked/marked.umd.js'],
  ['dompurify/dist/purify.min.js', 'dompurify/purify.min.js'],
  ['katex/dist/katex.min.js', 'katex/katex.min.js'],
  ['katex/dist/katex.min.css', 'katex/katex.min.css'],
  ['@highlightjs/cdn-assets/highlight.min.js', 'hljs/highlight.min.js'],
  ['codemirror/lib/codemirror.js', 'codemirror/codemirror.js'],
  ['codemirror/lib/codemirror.css', 'codemirror/codemirror.css'],
  ['codemirror/addon/dialog/dialog.css', 'codemirror/dialog.css'],
  ['codemirror/mode/xml/xml.js', 'codemirror/mode-xml.js'],
  ['codemirror/mode/meta.js', 'codemirror/mode-meta.js'],
  ['codemirror/mode/markdown/markdown.js', 'codemirror/mode-markdown.js'],
  ['codemirror/addon/mode/overlay.js', 'codemirror/addon-overlay.js'],
  ['codemirror/mode/gfm/gfm.js', 'codemirror/mode-gfm.js'],
  ['codemirror/addon/search/searchcursor.js', 'codemirror/addon-searchcursor.js'],
  ['codemirror/addon/dialog/dialog.js', 'codemirror/addon-dialog.js'],
  ['codemirror/addon/search/search.js', 'codemirror/addon-search.js'],
  ['codemirror/addon/selection/active-line.js', 'codemirror/addon-activeline.js'],
  ['codemirror/addon/edit/matchbrackets.js', 'codemirror/addon-matchbrackets.js'],
  ['marked/LICENSE.md', 'LICENSES/marked-LICENSE.md'],
  ['dompurify/LICENSE', 'LICENSES/dompurify-LICENSE'],
  ['katex/LICENSE', 'LICENSES/katex-LICENSE'],
  ['@highlightjs/cdn-assets/LICENSE', 'LICENSES/highlightjs-LICENSE'],
  ['codemirror/LICENSE', 'LICENSES/codemirror-LICENSE']
];

fs.rmSync(out, { recursive: true, force: true });
for (const [src, dest] of FILES) {
  try { copy(src, dest); }
  catch (err) { if (/LICENSE/.test(dest)) console.warn('跳过：' + src); else throw err; }
}
copyDir('katex/dist/fonts', 'katex/fonts', (f) => /\.(woff2?|ttf)$/i.test(f));

const ver = (p) => JSON.parse(fs.readFileSync(path.join(nm, p, 'package.json'), 'utf8')).version;
const note = [
  '# 第三方库',
  '',
  '本目录由 build/vendor.js 生成，来源与版本：',
  '',
  '- marked ' + ver('marked') + '（MIT）',
  '- DOMPurify ' + ver('dompurify') + '（Apache-2.0 / MPL-2.0）',
  '- KaTeX ' + ver('katex') + '（MIT）',
  '- highlight.js ' + ver('@highlightjs/cdn-assets') + '（BSD-3-Clause）',
  '- CodeMirror 5 ' + ver('codemirror') + '（MIT）',
  ''
].join('\n');
fs.writeFileSync(path.join(out, 'THIRD-PARTY.md'), note, 'utf8');

console.log('vendor 就绪：' + path.relative(root, out));
