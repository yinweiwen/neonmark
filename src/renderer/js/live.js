(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const U = NM.util;

  let previewEl = null;
  let cfg = null;
  let active = null;
  let suppressUntil = 0;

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
    document.addEventListener('mousedown', onDocumentMouseDown, true);
  }

  /* ---------------- 卡片 ---------------- */

  function makeSession(kind, info) {
    const card = U.h('div', { class: 'live-card' });
    const head = U.h('div', { class: 'live-card-head' }, [
      U.h('span', { class: 'live-tag', text: kind === 'new' ? '新段落' : (TYPE_LABEL[info.type] || '块') }),
      U.h('span', { class: 'live-hint', html: '<kbd>⌘</kbd><kbd>↵</kbd> 完成 · <kbd>Esc</kbd> 取消 · <kbd>↵</kbd> 换段' })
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
    if (r.top < p.top + 16 || r.bottom > p.bottom - 16) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function bind(s) {
    s.ta.addEventListener('input', function () { onInput(s); });
    s.ta.addEventListener('keydown', function (e) { onKey(s, e); });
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

  /* ---------------- 输入 ---------------- */

  function onInput(s) {
    s.dirty = true;
    autosize(s.ta);
    if (s.kind === 'existing') {
      const text = cfg.getText();
      const raw = s.ta.value.trimEnd() + s.tail;
      const next = text.slice(0, s.start) + raw + text.slice(s.end);
      s.end = s.start + raw.length;
      cfg.setText(next);
    }
    clearTimeout(s.outTimer);
    s.outTimer = setTimeout(function () { renderOut(s); }, 60);
    cfg.onDirty();
    if (cfg.onCaret) cfg.onCaret();
  }

  function afterCommand() {
    if (active) onInput(active);
  }

  function insertText(text) {
    const s = active;
    if (!s) return false;
    s.ta.focus();
    s.ta.setRangeText(text, s.ta.selectionStart, s.ta.selectionEnd, 'end');
    onInput(s);
    return true;
  }

  /* ---------------- 打开 / 提交 ---------------- */

  function start(i, opts) {
    opts = opts || {};
    commit();
    const blocks = cfg.getBlocks();
    const b = blocks[i];
    if (!b || b.hidden) return false;
    const el = previewEl.querySelector('.blk[data-i="' + i + '"]');
    if (!el) return false;
    const tail = b.raw.slice(b.raw.trimEnd().length);
    const value = b.raw.slice(0, b.raw.length - tail.length);
    const s = makeSession('existing', { i: i, start: b.start, end: b.end, tail: tail, type: b.type, origRaw: b.raw });
    s.ta.value = value;
    el.replaceWith(s.card);
    active = s;
    bind(s);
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

  function startNew(pos, initial) {
    commit();
    const blocks = cfg.getBlocks();
    const s = makeSession('new', { pos: pos, type: 'paragraph' });
    s.ta.value = initial || '';
    let anchor = null;
    for (let k = 0; k < blocks.length; k++) {
      const b = blocks[k];
      if (b.hidden) continue;
      if (b.start >= pos) { anchor = previewEl.querySelector('.blk[data-i="' + k + '"]'); break; }
    }
    if (anchor) anchor.before(s.card);
    else previewEl.appendChild(s.card);
    active = s;
    bind(s);
    autosize(s.ta);
    renderOut(s);
    s.ta.focus();
    const n = s.ta.value.length;
    s.ta.setSelectionRange(n, n);
    ensureVisible(s.card);
    if (cfg.onCaret) cfg.onCaret();
    return s;
  }

  function withBlankLines(text, pos, value) {
    const before = text.slice(0, pos);
    const after = text.slice(pos);
    const lead = before.length === 0 ? '' : (/\n[ \t]*\n$/.test(before) ? '' : (/\n$/.test(before) ? '\n' : '\n\n'));
    const trail = after.length === 0 ? '' : (/^\n[ \t]*\n/.test(after) ? '' : (/^\n/.test(after) ? '\n' : '\n\n'));
    return lead + value + trail;
  }

  function commit() {
    const s = active;
    if (!s) return false;
    active = null;
    clearTimeout(s.outTimer);
    const text = cfg.getText();
    const value = s.ta.value;
    let changed = false;
    if (s.kind === 'existing') {
      const raw = value.trimEnd() + s.tail;
      if (raw !== s.origRaw) {
        cfg.setText(text.slice(0, s.start) + raw + text.slice(s.end));
        changed = true;
      }
    } else {
      const v = value.trimEnd();
      if (v) {
        const ins = withBlankLines(text, s.pos, v);
        cfg.setText(text.slice(0, s.pos) + ins + text.slice(s.pos));
        changed = true;
      }
    }
    s.card.remove();
    if (changed) cfg.onDirty();
    if (changed || s.kind === 'existing') cfg.render();
    return true;
  }

  function cancel() {
    const s = active;
    if (!s) return;
    active = null;
    clearTimeout(s.outTimer);
    if (s.kind === 'existing') {
      const text = cfg.getText();
      cfg.setText(text.slice(0, s.start) + s.origRaw + text.slice(s.end));
    }
    s.card.remove();
    cfg.render();
  }

  /* ---------------- 键盘 ---------------- */

  function atLineEdge(ta, which) {
    if (ta.selectionStart !== ta.selectionEnd) return false;
    const v = ta.value;
    const pos = ta.selectionStart;
    if (which === 'first') return v.lastIndexOf('\n', pos - 1) < 0;
    return v.indexOf('\n', pos) < 0;
  }

  function split(s, right) {
    const ta = s.ta;
    const left = ta.value.slice(0, ta.selectionStart);
    const text = cfg.getText();
    let afterPos;
    if (s.kind === 'new') {
      const ins = withBlankLines(text, s.pos, left.trimEnd());
      cfg.setText(text.slice(0, s.pos) + ins + text.slice(s.pos));
      afterPos = s.pos + ins.length;
    } else {
      const leftRaw = left.trimEnd();
      const ins = leftRaw + '\n\n' + right + (s.tail || '\n\n');
      cfg.setText(text.slice(0, s.start) + ins + text.slice(s.end));
      afterPos = s.start + leftRaw.length + 2;
    }
    s.card.remove();
    active = null;
    clearTimeout(s.outTimer);
    cfg.onDirty();
    cfg.render();
    startNew(afterPos, right);
  }

  function move(dir) {
    const s = active;
    if (!s) return;
    const pos = s.kind === 'existing' ? s.start : s.pos;
    commit();
    const blocks = cfg.getBlocks();
    let k = NM.md.blockAt(blocks, pos);
    if (k < 0) return;
    if (s.kind === 'new') { if (dir > 0) k += 1; }
    else k += dir;
    while (k >= 0 && k < blocks.length && blocks[k].hidden) k += dir;
    if (k < 0 || k >= blocks.length) return;
    start(k, { caret: dir > 0 ? 'start' : 'end' });
  }

  function removeEmpty(s) {
    const text = cfg.getText();
    const pos = s.kind === 'existing' ? s.start : s.pos;
    if (s.kind === 'existing') cfg.setText(text.slice(0, s.start) + text.slice(s.end));
    s.card.remove();
    active = null;
    clearTimeout(s.outTimer);
    cfg.onDirty();
    cfg.render();
    const blocks = cfg.getBlocks();
    const k = NM.md.blockAt(blocks, pos);
    if (k >= 0) start(k, { caret: 'end' });
  }

  function onKey(s, e) {
    const mod = e.metaKey || e.ctrlKey;
    const ta = s.ta;
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    if (e.key === 'Enter' && mod) { e.preventDefault(); commit(); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !mod) {
      const v = ta.value;
      const pos = ta.selectionStart;
      const splittable = s.kind === 'new' || s.type === 'paragraph' || s.type === 'heading';
      if (splittable) {
        if (pos === v.length) { e.preventDefault(); split(s, ''); return; }
        if (s.type === 'paragraph' || s.type === 'heading') { e.preventDefault(); split(s, v.slice(pos)); return; }
      }
      return;
    }
    if (e.key === 'ArrowDown' && atLineEdge(ta, 'last')) { e.preventDefault(); move(1); return; }
    if (e.key === 'ArrowUp' && atLineEdge(ta, 'first')) { e.preventDefault(); move(-1); return; }
    if (e.key === 'Backspace' && ta.value === '' && ta.selectionStart === 0 && ta.selectionEnd === 0) {
      e.preventDefault();
      removeEmpty(s);
    }
  }

  /* ---------------- 点击外部：提交并接管这次点击 ---------------- */

  function onDocumentMouseDown(e) {
    const s = active;
    if (!s) return;
    if (s.card.contains(e.target)) return;
    if (!previewEl.contains(e.target)) return;
    e.preventDefault();
    commit();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || !el.closest) return;
    const nblk = el.closest('.blk');
    if (!nblk) return;
    if (el.closest('a,button,input,[data-zoom]')) {
      suppressUntil = Date.now() + 500;
      NM.ui.previewAction(el);
    } else {
      start(+nblk.dataset.i, { caret: 'end' });
    }
  }

  /* ---------------- 适配器 ---------------- */

  function target() {
    const s = active;
    if (!s) return null;
    return {
      kind: 'live',
      op: function (fn) { fn(); },
      getText: function () { return s.ta.value; },
      getSel: function () { return [s.ta.selectionStart, s.ta.selectionEnd]; },
      replaceRange: function (a, b, t) { s.ta.setRangeText(t, a, b, 'end'); return a + t.length; },
      setSel: function (a, b) { s.ta.setSelectionRange(a, b); },
      focus: function () { s.ta.focus(); }
    };
  }

  NM.live = {
    init: init,
    start: start,
    startNew: startNew,
    commit: commit,
    cancel: cancel,
    insertText: insertText,
    afterCommand: afterCommand,
    target: target,
    isActive: function () { return !!active; },
    activeBlockIndex: function () { return active && active.kind === 'existing' ? active.i : -1; },
    suppressClickUntil: function () { return suppressUntil; }
  };
})();
