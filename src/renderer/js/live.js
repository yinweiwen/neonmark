(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const U = NM.util;

  let previewEl = null;
  let cfg = null;
  let active = null;
  let suppressUntil = 0;
  let lastTarget = null;
  let tools = null;
  let toolsRaf = 0;

  const MARK_S = '\u0001';
  const MARK_E = '\u0002';
  const TICK = String.fromCharCode(96);
  const FENCE = TICK + TICK + TICK;
  const MARK_ALL = new RegExp('[' + MARK_S + MARK_E + ']', 'g');
  const MARK_TEST = new RegExp('[' + MARK_S + MARK_E + ']');
  const INLINE_SPECIAL = new RegExp('[\\\\' + TICK + '*_~\\[\\]<>]', 'g');
  const FENCE_RUN = new RegExp('(' + TICK + '{3,})');

  const TYPE_LABEL = {
    paragraph: '段落',
    heading: '标题',
    code: '代码块',
    list: '列表',
    table: '表格',
    blockquote: '引用',
    html: 'HTML',
    hr: '分割线',
    text: '文本'
  };

  function init(options) {
    cfg = options;
    previewEl = options.previewEl;
    previewEl.addEventListener('mousedown', onPreviewMouseDown, true);
    previewEl.addEventListener('input', onInput);
    previewEl.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onDocumentMouseDown, true);
    document.addEventListener('selectionchange', function () {
      if (toolsRaf) return;
      toolsRaf = requestAnimationFrame(function () {
        toolsRaf = 0;
        updateTools();
        if (cfg.onCaret) cfg.onCaret();
      });
    });
  }

  /* ---------------- 小工具 ---------------- */

  function isLive() { return !!(NM.app && NM.app.mode() === 'live'); }

  function countNL(s) {
    let n = 0;
    for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
    return n;
  }

  function lineOfText(text, off) { return countNL(text.slice(0, Math.max(0, off))); }

  function closest(node, sel) {
    let n = node && node.nodeType === 1 ? node : (node && node.parentElement);
    return n && n.closest ? n.closest(sel) : null;
  }

  function isCardType(b) { return !b || b.type === 'html' || b.type === 'hr'; }

  function withBlankLines(text, pos, value) {
    const before = text.slice(0, pos);
    const after = text.slice(pos);
    const lead = before.length === 0 ? '' : (/\n[ \t]*\n$/.test(before) ? '' : (/\n$/.test(before) ? '\n' : '\n\n'));
    const trail = after.length === 0 ? '' : (/^\n[ \t]*\n/.test(after) ? '' : (/^\n/.test(after) ? '\n' : '\n\n'));
    return lead + value + trail;
  }

  /* ---------------- 序列化：DOM → Markdown ---------------- */

  function B() { return { s: '', lineStart: true }; }

  function emit(b, str) {
    if (!str) return;
    b.s += str;
    b.lineStart = b.s.length === 0 || b.s.charCodeAt(b.s.length - 1) === 10;
  }

  function escInline(t, ctx) {
    let out = t.replace(INLINE_SPECIAL, function (c) { return '\\' + c; });
    if (ctx && ctx.inTable) out = out.replace(/\|/g, '\\|');
    return out;
  }

  function emitText(b, t, ctx) {
    if (!t) return;
    let s = t;
    if (b.lineStart) {
      s = s.replace(/^(\s*)([#\-+]|\d+[.)])(?=\s|$)/, function (m, sp, ch) { return sp + '\\' + ch; });
      if (/^\s*(-{3,}|={3,})\s*$/.test(s)) s = s.replace(/^(\s*)([-=])/, '$1\\$2');
    }
    emit(b, escInline(s, ctx));
  }

  function kids(b, node, ctx) {
    Array.prototype.forEach.call(node.childNodes, function (c) { inline(b, c, ctx); });
  }

  function emitCode(b, node) {
    const t = node.textContent.replace(MARK_ALL, '');
    const fence = t.indexOf(TICK) >= 0 ? TICK + TICK : TICK;
    const pad = (t.charAt(0) === TICK || t.charAt(t.length - 1) === TICK) ? ' ' : '';
    emit(b, fence + pad + t + pad + fence);
  }

  function emitImage(b, img) {
    const raw = img.getAttribute('data-raw') || img.getAttribute('src') || '';
    const alt = img.getAttribute('alt') || '';
    const title = img.getAttribute('title');
    emit(b, '![' + alt + '](' + raw + (title ? ' "' + title.replace(/"/g, '\\"') + '"' : '') + ')');
  }

  function emitMath(b, node) {
    const ann = node.querySelector('annotation[encoding="application/x-tex"]');
    const tex = ann ? ann.textContent : '';
    const display = node.classList.contains('katex-display') ||
      !!(node.parentElement && node.parentElement.classList && node.parentElement.classList.contains('katex-display'));
    if (display) emit(b, '$$\n' + tex + '\n$$');
    else emit(b, '$' + tex + '$');
  }

  function inline(b, node, ctx) {
    if (!node) return;
    if (node.nodeType === 3) { emitText(b, node.nodeValue, ctx); return; }
    if (node.nodeType !== 1) return;
    switch (node.tagName) {
      case 'BR': {
        if (!node.previousSibling) return;   // 块首的 <br> 是浏览器占位符，Markdown 表达不了，直接丢掉
        emit(b, '  \n');
        return;
      }
      case 'STRONG': case 'B': emit(b, '**'); kids(b, node, ctx); emit(b, '**'); return;
      case 'EM': case 'I': emit(b, '*'); kids(b, node, ctx); emit(b, '*'); return;
      case 'U': emit(b, '<u>'); kids(b, node, ctx); emit(b, '</u>'); return;
      case 'S': case 'DEL': case 'STRIKE': emit(b, '~~'); kids(b, node, ctx); emit(b, '~~'); return;
      case 'CODE': emitCode(b, node); return;
      case 'A': {
        const href = node.getAttribute('data-raw') || node.getAttribute('href') || '';
        const title = node.getAttribute('title');
        emit(b, '[');
        kids(b, node, ctx);
        emit(b, '](' + href + (title ? ' "' + title.replace(/"/g, '\\"') + '"' : '') + ')');
        return;
      }
      case 'IMG': emitImage(b, node); return;
      case 'FIGURE': {
        const img = node.querySelector('img');
        if (img) emitImage(b, img);
        return;
      }
      case 'INPUT': case 'HR': return;
      default: break;
    }
    const cl = node.classList;
    if (cl && (cl.contains('katex') || cl.contains('katex-display'))) { emitMath(b, node); return; }
    if (cl && cl.contains('math-error')) { emit(b, '$' + node.textContent + '$'); return; }
    kids(b, node, ctx);
  }

  const BLOCK_TAGS = /^(P|DIV|BLOCKQUOTE|UL|OL|PRE|TABLE|H[1-6]|HR|FIGURE|SECTION)$/;

  function isBlockEl(node) {
    return !!node && node.nodeType === 1 && BLOCK_TAGS.test(node.tagName);
  }

  /* 标签之间的换行、缩进不是内容：只要这段纯空白文本紧挨着块级元素，就不写回源码 */
  function isLayoutText(node) {
    if (!node || node.nodeType !== 3) return false;
    if (node.nodeValue.trim()) return false;
    return isBlockEl(node.previousSibling) || isBlockEl(node.nextSibling);
  }

  function isEmptyNode(n) {
    return n.textContent === '' && !n.querySelector('img,input,table');
  }

  function quoteLines(s) {
    return s.split('\n').map(function (l) { return l.trim() ? '> ' + l : '>'; }).join('\n');
  }

  function blockNode(b, n) {
    switch (n.tagName) {
      case 'P':
        if (isEmptyNode(n)) return;
        kids(b, n, {});
        return;
      case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6':
        emit(b, '#'.repeat(+n.tagName.slice(1)) + ' ');
        kids(b, n, {});
        return;
      case 'BLOCKQUOTE':
        emit(b, quoteLines(serializeFlow(n)));
        return;
      case 'UL': case 'OL':
        serializeList(b, n, 0);
        return;
      case 'PRE': {
        const c = n.querySelector('code');
        emit(b, FENCE + '\n' + (c ? c.textContent : n.textContent).replace(MARK_ALL, '') + '\n' + FENCE);
        return;
      }
      case 'TABLE':
        emit(b, serializeTableEl(n));
        return;
      case 'HR':
        emit(b, '---');
        return;
      case 'FIGURE':
        inline(b, n, {});
        return;
      default:
        emit(b, serializeFlow(n));
    }
  }

  function serializeFlow(container) {
    const parts = [];
    let cur = B();
    let has = false;
    const flush = function () {
      if (has && cur.s) parts.push(cur.s);
      cur = B();
      has = false;
    };
    Array.prototype.forEach.call(container.childNodes, function (n) {
      if (isBlockEl(n)) {
        flush();
        const sub = B();
        blockNode(sub, n);
        if (sub.s) parts.push(sub.s);
        return;
      }
      if (isLayoutText(n)) return;
      inline(cur, n, {});
      has = true;
    });
    flush();
    return parts.join('\n\n');
  }

  function serializeList(b, list, depth) {
    const ordered = list.tagName === 'OL';
    let num = parseInt(list.getAttribute('start') || '1', 10);
    if (!isFinite(num)) num = 1;
    const indent = '  '.repeat(depth);
    Array.prototype.forEach.call(list.children, function (li) {
      if (li.tagName !== 'LI') return;
      const cb = li.querySelector(':scope > input.task-cb');
      let marker = ordered ? (num++) + '. ' : '- ';
      if (cb) marker = cb.checked ? '- [x] ' : '- [ ] ';
      emit(b, indent + marker);
      const cur = B();
      const subs = [];
      Array.prototype.forEach.call(li.childNodes, function (n) {
        if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) { subs.push(n); return; }
        if (n.nodeType === 1 && n.tagName === 'INPUT') return;
        if (n.nodeType === 1 && n.tagName === 'P') { kids(cur, n, {}); return; }
        if (isLayoutText(n)) return;
        inline(cur, n, {});
      });
      if (cb) cur.s = cur.s.replace(/^([\u0001\u0002]*) /, '$1');
      emit(b, cur.s);
      emit(b, '\n');
      subs.forEach(function (s) { serializeList(b, s, depth + 1); });
    });
  }

  function serializeCode(el) {
    const box = el.querySelector('.code-block') || el;
    const langEl = box.querySelector('.code-lang');
    let lang = langEl ? langEl.textContent.trim() : '';
    if (lang === 'text') lang = '';
    const code = box.querySelector('pre code');
    const text = (code ? code.textContent : '').replace(MARK_ALL, '').replace(/\n+$/, '');
    let fence = FENCE;
    const m = FENCE_RUN.exec(text);
    if (m) fence = TICK.repeat(m[1].length + 1);
    return fence + lang + '\n' + text + '\n' + fence;
  }

  function serializeTableEl(table) {
    const cellMd = function (cell) {
      const b = B();
      kids(b, cell, { inTable: true });
      return b.s.replace(/\n+/g, ' ').trim();
    };
    const headRow = table.querySelector('thead tr');
    const headCells = headRow ? Array.prototype.slice.call(headRow.children) : [];
    const aligns = headCells.map(function (c) {
      return (c.style && c.style.textAlign) || c.getAttribute('align') || '';
    });
    const delim = aligns.map(function (a) {
      return a === 'center' ? ':-:' : a === 'right' ? '--:' : a === 'left' ? ':--' : '---';
    });
    const lines = [];
    lines.push('| ' + headCells.map(cellMd).join(' | ') + ' |');
    lines.push('| ' + delim.join(' | ') + ' |');
    Array.prototype.forEach.call(table.querySelectorAll('tbody tr'), function (r) {
      const cells = Array.prototype.slice.call(r.children);
      const vals = [];
      for (let c = 0; c < headCells.length; c++) vals.push(cells[c] ? cellMd(cells[c]) : '');
      lines.push('| ' + vals.join(' | ') + ' |');
    });
    return lines.join('\n');
  }

  function serializeBlockEl(el, type) {
    if (type === 'code') return serializeCode(el);
    if (type === 'table') {
      const t = el.querySelector('table');
      return t ? serializeTableEl(t) : '';
    }
    if (type === 'hr') return '---';
    const b = B();
    if (type === 'heading') {
      const h = el.querySelector('h1,h2,h3,h4,h5,h6');
      if (h) {
        emit(b, '#'.repeat(+h.tagName.slice(1)) + ' ');
        kids(b, h, {});
      }
      return b.s.replace(/\s+$/, '');
    }
    if (type === 'blockquote') {
      const q = el.querySelector('blockquote') || el;
      return quoteLines(serializeFlow(q)).replace(/\s+$/, '');
    }
    if (type === 'list') {
      const l = el.querySelector('ul,ol');
      if (l) serializeList(b, l, 0);
      return b.s.replace(/\s+$/, '');
    }
    return serializeFlow(el).replace(/\s+$/, '');
  }

  /* ---------------- 光标标记 ---------------- */

  function nodePath(root, node) {
    const path = [];
    let n = node;
    while (n && n !== root) {
      const p = n.parentNode;
      if (!p) return null;
      path.unshift(Array.prototype.indexOf.call(p.childNodes, n));
      n = p;
    }
    return n === root ? path : null;
  }

  function resolvePath(root, path) {
    let n = root;
    for (let k = 0; k < path.length; k++) {
      n = n.childNodes[path[k]];
      if (!n) return null;
    }
    return n;
  }

  function maxOffset(node) {
    return node.nodeType === 3 ? node.nodeValue.length : node.childNodes.length;
  }

  /* 把选区换算成克隆里的两个标记文本节点：只动克隆，不碰正在编辑的 DOM，光标与输入法都不受影响 */
  function cloneWithMarks(el) {
    const clone = el.cloneNode(true);
    const liveBoxes = el.querySelectorAll('input');
    const cloneBoxes = clone.querySelectorAll('input');
    for (let k = 0; k < liveBoxes.length && k < cloneBoxes.length; k++) {
      cloneBoxes[k].checked = liveBoxes[k].checked;
      cloneBoxes[k].disabled = liveBoxes[k].disabled;
    }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return clone;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return clone;
    const ps = nodePath(el, r.startContainer);
    const pe = nodePath(el, r.endContainer);
    if (!ps || !pe) return clone;
    const sN = resolvePath(clone, ps);
    const eN = resolvePath(clone, pe);
    if (!sN || !eN) return clone;
    try {
      const rE = document.createRange();
      rE.setStart(eN, Math.min(r.endOffset, maxOffset(eN)));
      rE.collapse(true);
      rE.insertNode(document.createTextNode(MARK_E));
      const rS = document.createRange();
      rS.setStart(sN, Math.min(r.startOffset, maxOffset(sN)));
      rS.collapse(true);
      rS.insertNode(document.createTextNode(MARK_S));
    } catch (err) { /* 标记插入失败：按无选区处理 */ }
    return clone;
  }

  function serializeSession(s, marks) {
    const el = marks ? cloneWithMarks(s.el) : s.el;
    const raw = serializeBlockEl(el, s.type);
    const i1 = raw.indexOf(MARK_S);
    const i2 = raw.indexOf(MARK_E);
    const text = raw.replace(MARK_ALL, '');
    let sel = null;
    if (i1 >= 0) {
      const end = i2 >= 0 ? Math.max(i1, i2 - 1) : i1;
      sel = [i1, Math.min(text.length, end)];
    }
    return { text: text, sel: sel, raw: raw };
  }

  function withMarks(text, sel) {
    if (!sel) return text;
    const a = Math.max(0, Math.min(text.length, sel[0]));
    const b = Math.max(a, Math.min(text.length, sel[1]));
    return text.slice(0, a) + MARK_S + text.slice(a, b) + MARK_E + text.slice(b);
  }

  function extractMarkers(root) {
    const nodes = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) nodes.push(w.currentNode);
    let sNode = null;
    let sOff = -1;
    let eNode = null;
    let eOff = -1;
    for (let k = 0; k < nodes.length; k++) {
      const i = nodes[k].nodeValue.indexOf(MARK_S);
      if (i >= 0) { sNode = nodes[k]; sOff = i; break; }
    }
    for (let k = 0; k < nodes.length; k++) {
      const i = nodes[k].nodeValue.indexOf(MARK_E);
      if (i >= 0) { eNode = nodes[k]; eOff = i; break; }
    }
    if (!sNode && !eNode) return null;
    if (!sNode) { sNode = eNode; sOff = eOff; }
    if (!eNode) { eNode = sNode; eOff = sOff; }
    if (sNode === eNode) {
      const v = sNode.nodeValue;
      sNode.nodeValue = v.slice(0, eOff) + v.slice(eOff + 1);
      const v2 = sNode.nodeValue;
      sNode.nodeValue = v2.slice(0, sOff) + v2.slice(sOff + 1);
      eOff = Math.max(sOff, eOff - 1);
    } else {
      sNode.nodeValue = sNode.nodeValue.slice(0, sOff) + sNode.nodeValue.slice(sOff + 1);
      eNode.nodeValue = eNode.nodeValue.slice(0, eOff) + eNode.nodeValue.slice(eOff + 1);
    }
    const blockEl = closest(sNode, '.blk');
    if (!blockEl) return null;
    return { blockEl: blockEl, sNode: sNode, sOff: sOff, eNode: eNode, eOff: eOff };
  }

  /* ---------------- 源码写回 ---------------- */

  function spliceBlock(s, newRaw) {
    const text = cfg.getText();
    const old = text.slice(s.start, s.end);
    const next = text.slice(0, s.start) + newRaw + text.slice(s.end);
    cfg.setText(next);
    const delta = newRaw.length - old.length;
    const dLines = countNL(newRaw) - countNL(old);
    const blocks = cfg.getBlocks();
    const b = blocks[s.i];
    if (b) {
      b.raw = newRaw;
      b.start = s.start;
      b.end = s.start + newRaw.length;
      b.line = lineOfText(next, s.start);
      b.endLine = lineOfText(next, Math.max(s.start, s.start + newRaw.length - 1));
    }
    for (let k = s.i + 1; k < blocks.length; k++) {
      blocks[k].start += delta;
      blocks[k].end += delta;
      blocks[k].line += dLines;
      blocks[k].endLine += dLines;
    }
    s.end = s.start + newRaw.length;
  }

  function spliceRange(i0, i1, newRaw) {
    const blocks = cfg.getBlocks();
    const a = blocks[i0];
    const z = blocks[i1];
    if (!a || !z) return;
    const text = cfg.getText();
    const start = a.start;
    const end = z.end;
    const old = text.slice(start, end);
    const next = text.slice(0, start) + newRaw + text.slice(end);
    cfg.setText(next);
    const delta = newRaw.length - old.length;
    const dLines = countNL(newRaw) - countNL(old);
    a.raw = newRaw;
    a.start = start;
    a.end = start + newRaw.length;
    a.line = lineOfText(next, start);
    a.endLine = lineOfText(next, Math.max(start, start + newRaw.length - 1));
    blocks.splice(i0 + 1, i1 - i0);
    for (let k = i0 + 1; k < blocks.length; k++) {
      blocks[k].start += delta;
      blocks[k].end += delta;
      blocks[k].line += dLines;
      blocks[k].endLine += dLines;
    }
  }

  function syncFromDom(s) {
    const r = serializeSession(s, false);
    if (r.text === s.curRaw) return false;
    s.curRaw = r.text;
    s.touched = true;
    spliceBlock(s, r.text + s.tail);
    cfg.onDirty();
    return true;
  }

  function applyInner(s, inner) {
    spliceBlock(s, inner + s.tail);
    cfg.onDirty();
    const el = s.el;
    active = null;
    lastTarget = null;
    if (el && el.isConnected) unmakeEditable(el);
    hideTools();
    cfg.render();
    resumeAtMarker();
  }

  function resumeAtMarker() {
    const found = extractMarkers(previewEl);
    const text = cfg.getText();
    if (MARK_TEST.test(text)) {
      const cleaned = text.replace(MARK_ALL, '');
      const delta = cleaned.length - text.length;
      cfg.setText(cleaned);
      const blocks = cfg.getBlocks();
      let idx = -1;
      for (let k = 0; k < blocks.length; k++) {
        if (MARK_TEST.test(blocks[k].raw)) { idx = k; break; }
      }
      if (idx >= 0) {
        blocks[idx].raw = blocks[idx].raw.replace(MARK_ALL, '');
        blocks[idx].end += delta;
        for (let k = idx + 1; k < blocks.length; k++) {
          blocks[k].start += delta;
          blocks[k].end += delta;
        }
      }
    }
    if (!found) return false;
    const blk = found.blockEl;
    const i = +blk.dataset.i;
    const b = cfg.getBlocks()[i];
    if (!b) return false;
    const tail = b.raw.slice(b.raw.trimEnd().length);
    active = {
      kind: 'block',
      i: i,
      el: blk,
      type: b.type,
      start: b.start,
      end: b.end,
      tail: tail,
      origRaw: b.raw,
      curRaw: b.raw.slice(0, b.raw.length - tail.length),
      touched: true
    };
    makeEditable(blk);
    blk.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.setStart(found.sNode, found.sOff);
    range.setEnd(found.eNode, found.eOff);
    sel.removeAllRanges();
    sel.addRange(range);
    updateTools();
    if (cfg.onCaret) cfg.onCaret();
    return true;
  }

  /* ---------------- 会话 ---------------- */

  function makeEditable(el) {
    el.setAttribute('contenteditable', 'true');
    el.classList.add('is-editing');
    el.querySelectorAll('.katex, .katex-display, figure, .code-head, .task-cb, hr, .math-error').forEach(function (n) {
      n.setAttribute('contenteditable', 'false');
    });
  }

  function unmakeEditable(el) {
    el.removeAttribute('contenteditable');
    el.classList.remove('is-editing');
    el.querySelectorAll('[contenteditable="false"]').forEach(function (n) { n.removeAttribute('contenteditable'); });
  }

  /* 找块里第一个/最后一个能编辑的文本节点：跳过公式、图片、代码块头部等不可编辑子树 */
  function edgeText(el, atStart) {
    const skip = 'figure, .code-head, .task-cb, hr, .math-error, .katex, .katex-display, [contenteditable="false"]';
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue || !n.nodeValue.length) return NodeFilter.FILTER_REJECT;
        const p = n.parentElement;
        if (p && p.closest && p.closest(skip)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let found = null;
    while (w.nextNode()) {
      if (atStart) return w.currentNode;
      found = w.currentNode;
    }
    return found;
  }

  /* 光标必须落在内容元素内部：标题/列表/代码块/表格的序列化器只读内容子树，落在外层的标记会被丢掉 */
  function placeCaret(el, atStart) {
    el.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    const node = edgeText(el, atStart);
    if (node) {
      if (atStart) range.setStart(node, 0);
      else range.setStart(node, node.nodeValue.length);
      range.collapse(true);
    } else {
      range.selectNodeContents(el);
      range.collapse(!!atStart);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function beginBlock(i, opts) {
    opts = opts || {};
    if (active) commit();
    const blocks = cfg.getBlocks();
    const b = blocks[i];
    if (!b || b.hidden) return false;
    if (isCardType(b)) return startCard(i, opts);
    const el = previewEl.querySelector('.blk[data-i="' + i + '"]');
    if (!el) return false;
    const tail = b.raw.slice(b.raw.trimEnd().length);
    active = {
      kind: 'block',
      i: i,
      el: el,
      type: b.type,
      start: b.start,
      end: b.end,
      tail: tail,
      origRaw: b.raw,
      curRaw: b.raw.slice(0, b.raw.length - tail.length),
      touched: false
    };
    makeEditable(el);
    if (opts.caret === 'start') placeCaret(el, true);
    else if (opts.caret === 'end') placeCaret(el, false);
    updateTools();
    if (cfg.onCaret) cfg.onCaret();
    return true;
  }

  function beginNew(pos, initial) {
    if (active) commit();
    if (initial) {
      const text = cfg.getText();
      const ins = withBlankLines(text, pos, initial);
      cfg.setText(text.slice(0, pos) + ins + text.slice(pos));
      cfg.onDirty();
      cfg.render();
      return true;
    }
    const el = U.h('div', { class: 'blk blk-paragraph is-editing', contenteditable: 'true' }, [U.h('p', null, [U.h('br')])]);
    const blocks = cfg.getBlocks();
    let anchor = null;
    for (let k = 0; k < blocks.length; k++) {
      const b = blocks[k];
      if (b.hidden) continue;
      if (b.start >= pos) { anchor = previewEl.querySelector('.blk[data-i="' + k + '"]'); break; }
    }
    if (anchor) anchor.before(el);
    else previewEl.appendChild(el);
    active = { kind: 'new', pos: pos, el: el, type: 'paragraph', touched: false };
    placeCaret(el, false);
    if (cfg.onCaret) cfg.onCaret();
    return true;
  }

  function promoteNew(s, inner) {
    const text = cfg.getText();
    const ins = withBlankLines(text, s.pos, inner);
    cfg.setText(text.slice(0, s.pos) + ins + text.slice(s.pos));
    cfg.onDirty();
    const endPos = s.pos + ins.length;
    if (s.el && s.el.isConnected) s.el.remove();
    active = null;
    cfg.render();
    resumeAtMarker();
    return endPos;
  }

  function endSessionQuiet() {
    const s = active;
    active = null;
    lastTarget = null;
    hideTools();
    if (s && s.el && s.el.isConnected && s.kind !== 'card') unmakeEditable(s.el);
  }

  function commit() {
    const s = active;
    if (!s) return false;
    if (s.kind === 'card') return commitCard(s);
    if (s.kind === 'new') {
      const md = serializeBlockEl(s.el, 'paragraph');
      active = null;
      if (s.el && s.el.isConnected) s.el.remove();
      if (md.trim()) {
        const text = cfg.getText();
        const ins = withBlankLines(text, s.pos, md);
        cfg.setText(text.slice(0, s.pos) + ins + text.slice(s.pos));
        cfg.onDirty();
        cfg.render();
      }
      return true;
    }
    if (s.touched) syncFromDom(s);
    endSessionQuiet();
    if (cfg.onCaret) cfg.onCaret();
    return true;
  }

  function cancel() {
    const s = active;
    if (!s) return;
    if (s.kind === 'card') { cancelCard(s); return; }
    if (s.kind === 'new') {
      active = null;
      if (s.el && s.el.isConnected) s.el.remove();
      return;
    }
    const touched = s.touched;
    const orig = s.origRaw;
    active = null;
    lastTarget = null;
    hideTools();
    if (s.el && s.el.isConnected) unmakeEditable(s.el);
    if (touched) {
      const text = cfg.getText();
      cfg.setText(text.slice(0, s.start) + orig + text.slice(s.end));
      cfg.render();
    }
  }

  function reset() {
    const s = active;
    active = null;
    lastTarget = null;
    hideTools();
    if (!s) return;
    if (s.kind === 'card') {
      if (s.card && s.card.isConnected) s.card.remove();
      return;
    }
    if (s.el && s.el.isConnected) {
      if (s.kind === 'new') s.el.remove();
      else unmakeEditable(s.el);
    }
  }

  /* ---------------- 输入 ---------------- */

  function onInput() {
    const s = active;
    if (!s || s.kind === 'card') return;
    if (s.kind === 'new') {
      const r = serializeSession(s, true);
      s.touched = true;
      promoteNew(s, r.raw);
      return;
    }
    syncFromDom(s);
    updateTools();
    if (cfg.onCaret) cfg.onCaret();
  }

  function caretRect() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0).cloneRange();
    r.collapse(true);
    const rects = r.getClientRects();
    if (rects.length) return rects[0];
    const host = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    return host ? host.getBoundingClientRect() : null;
  }

  function textBefore(el, node, off) {
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.setEnd(node, off);
      return r.toString();
    } catch (e) { return null; }
  }

  function textAfter(el, node, off) {
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.setStart(node, off);
      return r.toString();
    } catch (e) { return null; }
  }

  function caretAtStart(el) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer)) return false;
    const t = textBefore(el, r.startContainer, r.startOffset);
    return t !== null && t.trim().length === 0;
  }

  function caretAtEnd(el) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.endContainer)) return false;
    const t = textAfter(el, r.endContainer, r.endOffset);
    return t !== null && t.trim().length === 0;
  }

  function onFirstLine(s) {
    const cr = caretRect();
    if (!cr) return true;
    const first = s.el.firstElementChild || s.el;
    return cr.top <= first.getBoundingClientRect().top + 6;
  }

  function onLastLine(s) {
    const cr = caretRect();
    if (!cr) return true;
    const last = s.el.lastElementChild || s.el;
    return cr.bottom >= last.getBoundingClientRect().bottom - 6;
  }

  function currentCell() {
    const s = active;
    if (!s || s.kind !== 'block') return null;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const c = closest(sel.anchorNode, 'td,th');
    return c && s.el.contains(c) ? c : null;
  }

  function moveToBlock(i, caret) {
    const blocks = cfg.getBlocks();
    let k = i;
    const step = caret === 'end' ? -1 : 1;
    while (k >= 0 && k < blocks.length && blocks[k].hidden) k += step;
    if (k < 0 || k >= blocks.length) return;
    beginBlock(k, { caret: caret });
  }

  function onKeyDown(e) {
    const s = active;
    if (!s || s.kind === 'card') return;
    if (e.isComposing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    if (e.key === 'Enter' && mod) { e.preventDefault(); commit(); return; }
    if (s.kind === 'new') {
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !mod) {
        e.preventDefault();
        const r = serializeSession(s, true);
        const i = r.raw.indexOf(MARK_S);
        if (i < 0) return;
        const left = r.raw.slice(0, i).replace(MARK_ALL, '').replace(/\s+$/, '');
        const right = r.raw.slice(i).replace(MARK_ALL, '');
        if (!left.trim() && !right.trim()) return;
        if (!right.trim()) {
          const end = promoteNew(s, left);
          beginNew(end);
          return;
        }
        promoteNew(s, left + '\n\n' + r.raw.slice(i));
      }
      if (e.key === 'Backspace' && !s.el.textContent.trim()) {
        e.preventDefault();
        cancel();
      }
      return;
    }
    const sel = window.getSelection();
    const node = sel && sel.rangeCount ? sel.anchorNode : null;
    const cell = closest(node, 'td,th');
    if (cell && s.el.contains(cell)) { cellKey(e, s, cell); return; }
    if (node && closest(node, 'pre')) {
      if (e.key === 'Enter' && !mod && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        document.execCommand('insertText', false, '\n');
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        document.execCommand('insertText', false, '  ');
        return;
      }
      return;
    }
    if (e.key === 'Enter' && !mod && !e.shiftKey && !e.altKey) {
      if (splitBlock(s)) e.preventDefault();
      return;
    }
    if (e.key === 'Backspace' && caretAtStart(s.el)) { if (mergePrev(s)) e.preventDefault(); return; }
    if (e.key === 'Delete' && caretAtEnd(s.el)) { if (mergeNext(s)) e.preventDefault(); return; }
    if (e.key === 'ArrowUp' && onFirstLine(s)) { e.preventDefault(); moveToBlock(s.i - 1, 'end'); return; }
    if (e.key === 'ArrowDown' && onLastLine(s)) { e.preventDefault(); moveToBlock(s.i + 1, 'start'); }
  }

  function openNewBetween(s, before, after) {
    spliceBlock(s, before + after + s.tail);
    cfg.onDirty();
    const el = s.el;
    active = null;
    lastTarget = null;
    if (el && el.isConnected) unmakeEditable(el);
    hideTools();
    cfg.render();
    beginNew(s.start + before.length);
    return true;
  }

  /* 列表块首退格：缩进两级以上先退一级，顶格则把这一行变成段落 */
  function unlistAtCaret(s) {
    const r = serializeSession(s, true);
    const lines = r.raw.split('\n');
    let mi = -1;
    for (let k = 0; k < lines.length; k++) if (lines[k].indexOf(MARK_S) >= 0) { mi = k; break; }
    if (mi < 0) return false;
    const line = lines[mi];
    const m = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/.exec(line);
    if (!m) return false;
    const bodyStart = m[0].length;
    if (line.indexOf(MARK_S) !== bodyStart) return false;
    if (m[1].length >= 2) {
      const out = lines.slice();
      out[mi] = m[1].slice(2) + line.slice(m[1].length);
      applyInner(s, out.join('\n'));
      return true;
    }
    const body = line.slice(bodyStart);
    const left = lines.slice(0, mi).join('\n').replace(MARK_ALL, '');
    const right = lines.slice(mi + 1).join('\n').replace(MARK_ALL, '');
    if (!body.replace(MARK_ALL, '').trim()) {
      openNewBetween(s, left ? left + '\n\n' : '', right ? '\n\n' + right : '');
      return true;
    }
    applyInner(s, (left ? left + '\n\n' : '') + body + (right ? '\n\n' + right : ''));
    return true;
  }

  function splitBlock(s) {
    const r = serializeSession(s, true);
    if (!r.sel) return false;
    const md = r.raw;
    const i = md.indexOf(MARK_S);
    if (i < 0) return false;
    if (s.type === 'blockquote') {
      const lines = md.split('\n');
      let mi = -1;
      for (let k = 0; k < lines.length; k++) if (lines[k].indexOf(MARK_S) >= 0) { mi = k; break; }
      if (mi < 0) return false;
      const line = lines[mi];
      const pm = /^\s*>\s?/.exec(line);
      const prefix = pm ? pm[0] : '';
      const body = line.slice(prefix.length).replace(MARK_ALL, '');
      if (body.trim()) {
        const bi = line.indexOf(MARK_S);
        const out = lines.slice();
        out.splice(mi, 1, line.slice(0, bi).replace(MARK_ALL, ''), prefix + line.slice(bi));
        applyInner(s, out.join('\n'));
        return true;
      }
      const left = lines.slice(0, mi).join('\n').replace(MARK_ALL, '');
      const right = lines.slice(mi + 1).join('\n').replace(MARK_ALL, '');
      openNewBetween(s, left ? left + '\n\n' : '', right ? '\n\n' + right : '');
      return true;
    }
    if (s.type === 'list') {
      const lines = md.split('\n');
      let mi = -1;
      for (let k = 0; k < lines.length; k++) if (lines[k].indexOf(MARK_S) >= 0) { mi = k; break; }
      if (mi < 0) return false;
      const line = lines[mi];
      const m = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?/.exec(line);
      if (!m) return false;
      const indent = m[1];
      const head = line.slice(0, m[0].length - (m[4] ? m[4].length : 0));
      const body = line.slice(m[0].length);
      const bi = body.indexOf(MARK_S);
      if (bi < 0) return false;
      const before = body.slice(0, bi).replace(MARK_ALL, '');
      const after = body.slice(bi);
      const ordered = m[2].charAt(0) >= '0' && m[2].charAt(0) <= '9';
      const marker = m[4] ? '- [ ] ' : (ordered ? m[2] + m[3] : '- ');
      if (!before.trim() && !after.replace(MARK_ALL, '').trim()) {
        const left = lines.slice(0, mi).join('\n').replace(MARK_ALL, '');
        const right = lines.slice(mi + 1).join('\n').replace(MARK_ALL, '');
        openNewBetween(s, left ? left + '\n\n' : '', right ? '\n\n' + right : '');
        return true;
      }
      const out = lines.slice();
      out.splice(mi, 1, head + before, indent + marker + after);
      applyInner(s, out.join('\n'));
      return true;
    }
    const left = md.slice(0, i).replace(MARK_ALL, '');
    const right = md.slice(i);
    if (!left.replace(/^#{1,6}\s+/, '').trim()) {
      beginNew(s.start);
      return true;
    }
    if (!right.replace(MARK_ALL, '').trim()) {
      openNewBetween(s, left.replace(/\s+$/, ''), '');
      return true;
    }
    applyInner(s, left.replace(/\s+$/, '') + '\n\n' + right);
    return true;
  }

  function mergePrev(s) {
    const blocks = cfg.getBlocks();
    let k = s.i - 1;
    while (k >= 0 && blocks[k].hidden) k--;
    if (k < 0) return false;
    if (s.type === 'heading') {
      const r = serializeSession(s, true);
      applyInner(s, r.raw.replace(/^#{1,6}\s+/, ''));
      return true;
    }
    if (s.type === 'list') return unlistAtCaret(s);
    if (s.type !== 'paragraph') return false;
    const prev = blocks[k];
    if (prev.type !== 'paragraph' && prev.type !== 'heading') return false;
    const r = serializeSession(s, true);
    const prevRaw = prev.raw.replace(/\s+$/, '');
    const merged = prevRaw + r.raw + s.tail;
    spliceRange(k, s.i, merged);
    cfg.onDirty();
    const el = s.el;
    active = null;
    lastTarget = null;
    if (el && el.isConnected) unmakeEditable(el);
    hideTools();
    cfg.render();
    resumeAtMarker();
    return true;
  }

  function mergeNext(s) {
    const blocks = cfg.getBlocks();
    let k = s.i + 1;
    while (k < blocks.length && blocks[k].hidden) k++;
    if (k >= blocks.length) return false;
    const next = blocks[k];
    if (next.type !== 'paragraph' && next.type !== 'heading') return false;
    if (s.type !== 'paragraph' && s.type !== 'heading' && s.type !== 'list') return false;
    const r = serializeSession(s, true);
    const nextRaw = next.raw.replace(/\s+$/, '');
    const merged = r.raw.replace(/\s+$/, '') + nextRaw + next.raw.slice(nextRaw.length);
    spliceRange(s.i, k, merged);
    cfg.onDirty();
    const el = s.el;
    active = null;
    lastTarget = null;
    if (el && el.isConnected) unmakeEditable(el);
    hideTools();
    cfg.render();
    resumeAtMarker();
    return true;
  }

  /* ---------------- 表格 ---------------- */

  function ensureTools() {
    if (tools) return tools;
    tools = U.h('div', { class: 'table-tools', hidden: true });
    const defs = [
      ['row-above', '上方插行'],
      ['row-below', '下方插行'],
      ['col-left', '左侧插列'],
      ['col-right', '右侧插列'],
      ['row-del', '删行'],
      ['col-del', '删列'],
      ['align-left', '左对齐'],
      ['align-center', '居中'],
      ['align-right', '右对齐'],
      ['table-del', '删除表格']
    ];
    defs.forEach(function (d) {
      const b = U.h('button', { class: 'tt-btn', type: 'button', 'data-act': d[0], text: d[1] });
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        tableOp(d[0]);
      });
      tools.appendChild(b);
    });
    document.body.appendChild(tools);
    return tools;
  }

  function hideTools() {
    if (tools) tools.hidden = true;
  }

  function updateTools() {
    const cell = currentCell();
    const t = ensureTools();
    if (!cell || !isLive()) { t.hidden = true; return; }
    const r = cell.getBoundingClientRect();
    t.hidden = false;
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    let top = r.top - h - 8;
    const table = cell.closest('table');
    const head = table && table.querySelector('thead');
    if (head) {
      const hr = head.getBoundingClientRect();
      // 工具条会压住表头时，改到整张表的上方
      if (top < hr.bottom && r.top >= hr.top) top = table.getBoundingClientRect().top - h - 8;
    }
    t.style.top = Math.max(6, top) + 'px';
    t.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left)) + 'px';
  }

  function placeCaretIn(node) {
    if (!node) return;
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function cellKey(e, s, cell) {
    const table = cell.closest('table');
    if (!table) return;
    const row = cell.parentElement;
    const idx = Array.prototype.indexOf.call(row.children, cell);
    const body = table.querySelector('tbody');
    if (e.key === 'Tab') {
      e.preventDefault();
      const next = e.shiftKey ? cell.previousElementSibling : cell.nextElementSibling;
      if (next) { placeCaretIn(next); return; }
      if (e.shiftKey) {
        const pr = row.previousElementSibling;
        if (pr) placeCaretIn(pr.lastElementChild);
        return;
      }
      let nr = row.nextElementSibling;
      if (!nr && body) {
        nr = document.createElement('tr');
        for (let c = 0; c < row.children.length; c++) nr.appendChild(document.createElement('td'));
        body.appendChild(nr);
        syncFromDom(s);
        cfg.onDirty();
      }
      if (nr) placeCaretIn(nr.children[idx] || nr.firstElementChild);
      updateTools();
      return;
    }
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      let nr = row.nextElementSibling;
      if (!nr && body) {
        nr = document.createElement('tr');
        for (let c = 0; c < row.children.length; c++) nr.appendChild(document.createElement('td'));
        body.appendChild(nr);
        syncFromDom(s);
        cfg.onDirty();
      }
      if (nr) placeCaretIn(nr.children[idx] || nr.firstElementChild);
      updateTools();
    }
  }

  function tableOp(act) {
    const s = active;
    const cell = currentCell();
    if (!s || s.kind !== 'block' || !cell) return;
    const table = cell.closest('table');
    if (!table) return;
    const row = cell.parentElement;
    const isHead = !!row.closest('thead');
    const colIdx = Array.prototype.indexOf.call(row.children, cell);
    const body = table.querySelector('tbody');
    const rows = Array.prototype.slice.call(table.querySelectorAll('tr'));

    if (act === 'row-above' || act === 'row-below') {
      if (isHead) {
        if (act === 'row-above' || !body) return;
        const nr = document.createElement('tr');
        for (let c = 0; c < row.children.length; c++) nr.appendChild(document.createElement('td'));
        body.insertBefore(nr, body.firstElementChild);
        placeCaretIn(nr.children[colIdx] || nr.firstElementChild);
      } else {
        const nr = document.createElement('tr');
        for (let c = 0; c < row.children.length; c++) nr.appendChild(document.createElement('td'));
        if (act === 'row-above') row.parentNode.insertBefore(nr, row);
        else row.parentNode.insertBefore(nr, row.nextSibling);
        placeCaretIn(nr.children[colIdx] || nr.firstElementChild);
      }
    } else if (act === 'col-left' || act === 'col-right') {
      const at = act === 'col-left' ? colIdx : colIdx + 1;
      rows.forEach(function (r) {
        const head = !!r.closest('thead');
        const c = document.createElement(head ? 'th' : 'td');
        r.insertBefore(c, r.children[at] || null);
      });
      placeCaretIn(row.children[at]);
    } else if (act === 'row-del') {
      if (isHead) return;
      const pr = row.previousElementSibling || row.nextElementSibling;
      row.remove();
      if (pr) placeCaretIn(pr.children[Math.min(colIdx, pr.children.length - 1)] || pr.firstElementChild);
    } else if (act === 'col-del') {
      if (row.children.length <= 1) { deleteTable(s); return; }
      rows.forEach(function (r) { const c = r.children[colIdx]; if (c) c.remove(); });
      placeCaretIn(row.children[Math.min(colIdx, row.children.length - 1)] || row.firstElementChild);
    } else if (act === 'align-left' || act === 'align-center' || act === 'align-right') {
      const v = act.split('-')[1];
      rows.forEach(function (r) { const c = r.children[colIdx]; if (c) c.style.textAlign = v; });
    } else if (act === 'table-del') {
      deleteTable(s);
      return;
    } else {
      return;
    }
    syncFromDom(s);
    updateTools();
  }

  function deleteTable(s) {
    const text = cfg.getText();
    const blocks = cfg.getBlocks();
    const removed = blocks[s.i];
    const delta = -(s.end - s.start);
    const dLines = removed ? -countNL(removed.raw) : 0;
    cfg.setText(text.slice(0, s.start) + text.slice(s.end));
    blocks.splice(s.i, 1);
    for (let k = s.i; k < blocks.length; k++) {
      blocks[k].start += delta;
      blocks[k].end += delta;
      blocks[k].line += dLines;
      blocks[k].endLine += dLines;
    }
    cfg.onDirty();
    endSessionQuiet();
    cfg.render();
    const now = cfg.getBlocks();
    if (now.length) beginBlock(Math.min(s.i, now.length - 1), { caret: 'start' });
  }

  /* ---------------- 鼠标 ---------------- */

  function onPreviewMouseDown(e) {
    if (!isLive()) return;
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.task-cb, [data-copy], [data-zoom], a[href], .code-head, .table-tools, .live-card')) return;
    const blk = t.closest('.blk');
    if (!blk) return;
    if (active && active.kind === 'block' && active.el === blk) return;
    const i = +blk.dataset.i;
    if (e.altKey) {
      e.preventDefault();
      if (active) commit();
      startCard(i, { caret: 'end' });
      return;
    }
    const b = cfg.getBlocks()[i];
    if (isCardType(b)) return;
    beginBlock(i, {});
  }

  function onDocumentMouseDown(e) {
    const s = active;
    if (!s) return;
    const t = e.target;
    if (s.kind === 'card') {
      if (s.card.contains(t)) return;
      if (!previewEl.contains(t)) { commit(); return; }
      e.preventDefault();
      commit();
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const nblk = el && el.closest ? el.closest('.blk') : null;
      if (!nblk) return;
      if (el.closest('a,button,input,[data-zoom]')) {
        suppressUntil = Date.now() + 500;
        NM.ui.previewAction(el);
      } else {
        beginBlock(+nblk.dataset.i, { caret: 'end' });
      }
      return;
    }
    if (s.el && s.el.contains(t)) return;
    if (t.closest && t.closest('#toolbar, #popover-layer, .table-tools, #help, .live-card')) return;
    commit();
  }

  /* ---------------- 格式命令适配 ---------------- */

  function target() {
    const s = active;
    if (!s || s.kind !== 'block') return null;
    const r = serializeSession(s, true);
    const buf = { text: r.text, sel: r.sel || [r.text.length, r.text.length] };
    const T = {
      kind: 'live',
      _buf: buf,
      op: function (fn) { fn(); },
      getText: function () { return buf.text; },
      getSel: function () { return buf.sel; },
      replaceRange: function (a, b, t) {
        buf.text = buf.text.slice(0, a) + t + buf.text.slice(b);
        return a + t.length;
      },
      setSel: function (a, b) { buf.sel = [a, b]; },
      focus: function () {}
    };
    lastTarget = T;
    return T;
  }

  function afterCommand() {
    const s = active;
    if (!s || s.kind !== 'block' || !lastTarget) return;
    const buf = lastTarget._buf;
    lastTarget = null;
    applyInner(s, withMarks(buf.text, buf.sel));
  }

  function insertText(text) {
    const s = active;
    if (!s || s.kind !== 'block') return false;
    const T = target();
    if (!T) return false;
    const sel = T.getSel();
    T.replaceRange(sel[0], sel[1], text);
    T.setSel(sel[0] + text.length, sel[0] + text.length);
    afterCommand();
    return true;
  }

  /* ---------------- 源码卡片（公式 / HTML / 分割线 / ⌥+点击） ---------------- */

  function makeSession(kind, info) {
    const card = U.h('div', { class: 'live-card' });
    const head = U.h('div', { class: 'live-card-head' }, [
      U.h('span', { class: 'live-tag', text: kind === 'new' ? '新段落' : (TYPE_LABEL[info.type] || '块') }),
      U.h('span', { class: 'live-hint', html: '<kbd>⌘</kbd><kbd>↵</kbd> 完成 · <kbd>Esc</kbd> 取消' })
    ]);
    const ta = U.h('textarea', { class: 'live-input', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
    const out = U.h('div', { class: 'live-out markdown-body' });
    card.appendChild(head);
    card.appendChild(ta);
    card.appendChild(out);
    const s = { kind: kind, card: card, ta: ta, out: out, dirty: false, outTimer: 0 };
    Object.keys(info || {}).forEach(function (k) { s[k] = info[k]; });
    return s;
  }

  function autosize(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.max(46, ta.scrollHeight + 2) + 'px';
  }

  function renderOut(s) {
    const v = s.ta.value;
    s.out.innerHTML = v.trim() ? NM.md.renderFragment(v, { docDir: cfg.docDir() }) : '';
  }

  function ensureVisible(el) {
    const pane = previewEl.parentElement;
    const r = el.getBoundingClientRect();
    const p = pane.getBoundingClientRect();
    if (r.top < p.top + 16 || r.bottom > p.bottom - 16) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function bindCard(s) {
    s.ta.addEventListener('input', function () { onCardInput(s); });
    s.ta.addEventListener('keydown', function (e) { onCardKey(s, e); });
    s.ta.addEventListener('blur', function () {
      setTimeout(function () {
        if (active === s && document.activeElement !== s.ta) commit();
      }, 0);
    });
    s.out.addEventListener('mousedown', function (e) { e.preventDefault(); });
    s.card.addEventListener('click', function (e) {
      const img = e.target.closest('[data-zoom]');
      if (img) { NM.ui.lightbox(img.currentSrc || img.src, img.alt); return; }
      if (e.target !== s.ta) { e.preventDefault(); s.ta.focus(); }
    });
  }

  function onCardInput(s) {
    s.dirty = true;
    autosize(s.ta);
    const text = cfg.getText();
    const raw = s.ta.value.trimEnd() + s.tail;
    const next = text.slice(0, s.start) + raw + text.slice(s.end);
    s.end = s.start + raw.length;
    cfg.setText(next);
    clearTimeout(s.outTimer);
    s.outTimer = setTimeout(function () { renderOut(s); }, 60);
    cfg.onDirty();
    if (cfg.onCaret) cfg.onCaret();
  }

  function startCard(i, opts) {
    opts = opts || {};
    if (active) commit();
    const blocks = cfg.getBlocks();
    const b = blocks[i];
    if (!b || b.hidden) return false;
    const el = previewEl.querySelector('.blk[data-i="' + i + '"]');
    if (!el) return false;
    const tail = b.raw.slice(b.raw.trimEnd().length);
    const value = b.raw.slice(0, b.raw.length - tail.length);
    const s = makeSession('card', { i: i, start: b.start, end: b.end, tail: tail, type: b.type, origRaw: b.raw });
    s.ta.value = value;
    el.replaceWith(s.card);
    active = s;
    bindCard(s);
    autosize(s.ta);
    renderOut(s);
    s.ta.focus();
    const n = s.ta.value.length;
    if (opts.caret === 'start') s.ta.setSelectionRange(0, 0);
    else s.ta.setSelectionRange(n, n);
    ensureVisible(s.card);
    if (cfg.onCaret) cfg.onCaret();
    return true;
  }

  function commitCard(s) {
    active = null;
    clearTimeout(s.outTimer);
    const text = cfg.getText();
    const raw = s.ta.value.trimEnd() + s.tail;
    let changed = false;
    if (raw !== s.origRaw) {
      cfg.setText(text.slice(0, s.start) + raw + text.slice(s.end));
      changed = true;
    }
    if (s.card.isConnected) s.card.remove();
    if (changed) cfg.onDirty();
    cfg.render();
    return true;
  }

  function cancelCard(s) {
    active = null;
    clearTimeout(s.outTimer);
    const text = cfg.getText();
    cfg.setText(text.slice(0, s.start) + s.origRaw + text.slice(s.end));
    if (s.card.isConnected) s.card.remove();
    cfg.render();
  }

  function onCardKey(s, e) {
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    if (e.key === 'Enter' && mod) { e.preventDefault(); commit(); }
  }

  /* ---------------- 对外接口 ---------------- */

  NM.live = {
    init: init,
    start: beginBlock,
    startNew: beginNew,
    commit: commit,
    cancel: cancel,
    reset: reset,
    insertText: insertText,
    afterCommand: afterCommand,
    target: target,
    needsCard: function (i) { return isCardType(cfg.getBlocks()[i]); },
    isActive: function () { return !!active; },
    activeBlockIndex: function () { return active && active.kind !== 'new' ? active.i : -1; },
    activeKind: function () { return active ? active.kind : null; },
    tableOp: tableOp,
    suppressClickUntil: function () { return suppressUntil; }
  };
})();
