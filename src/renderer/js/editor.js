(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  let cm = null;

  /* ---------------- CodeMirror 实例 ---------------- */

  function handleEnter(c) {
    const pos = c.getCursor();
    const line = c.getLine(pos.line) || '';
    const m = /^(\s*)([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?(.*)$/.exec(line);
    if (m && pos.ch >= m[1].length + m[2].length + 1) {
      if (!m[4].trim()) {
        c.replaceRange(m[1], { line: pos.line, ch: 0 }, { line: pos.line, ch: line.length });
        c.setCursor({ line: pos.line, ch: m[1].length });
        return;
      }
      let marker = m[2];
      if (/^\d/.test(marker)) marker = (parseInt(marker, 10) + 1) + marker.charAt(marker.length - 1);
      c.replaceSelection(m[3] ? '\n' + m[1] + '- [ ] ' : '\n' + m[1] + marker + ' ');
      return;
    }
    const q = /^(\s*(?:>\s*)+)/.exec(line);
    if (q && line.slice(q[1].length).trim()) {
      c.replaceSelection('\n' + q[1]);
      return;
    }
    c.execCommand('newlineAndIndent');
  }

  function create(host, value, handlers) {
    handlers = handlers || {};
    cm = window.CodeMirror(host, {
      value: value || '',
      mode: { name: 'gfm', highlightFormatting: true, taskLists: true, strikethrough: true, fencedCodeBlockHighlighting: true },
      theme: 'neonmark',
      lineNumbers: true,
      lineWrapping: true,
      styleActiveLine: true,
      matchBrackets: true,
      indentUnit: 2,
      tabSize: 2,
      indentWithTabs: false,
      placeholder: '在此输入 Markdown…',
      extraKeys: {
        Enter: handleEnter,
        Tab: function (c) {
          if (c.somethingSelected()) c.indentSelection('add');
          else c.replaceSelection('  ', 'end');
        },
        'Shift-Tab': function (c) { c.indentSelection('subtract'); }
      }
    });
    cm.on('change', function () { if (handlers.onChange) handlers.onChange(cm.getValue()); });
    cm.on('cursorActivity', function () { if (handlers.onCursor) handlers.onCursor(); });
    return cm;
  }

  /* ---------------- 编辑目标适配（CodeMirror） ---------------- */

  function target() {
    if (!cm) return null;
    return {
      kind: 'cm',
      op: function (fn) { cm.operation(fn); },
      getText: function () { return cm.getValue(); },
      getSel: function () {
        return [cm.indexFromPos(cm.getCursor('from')), cm.indexFromPos(cm.getCursor('to'))];
      },
      replaceRange: function (s, e, t) {
        cm.replaceRange(t, cm.posFromIndex(s), cm.posFromIndex(e));
        return s + t.length;
      },
      setSel: function (s, e) {
        cm.setSelection(cm.posFromIndex(s), cm.posFromIndex(e));
      },
      focus: function () { cm.focus(); }
    };
  }

  /* ---------------- 通用格式命令（基于偏移量，源码与实时模式共用） ---------------- */

  function lineStart(text, pos) {
    const i = text.lastIndexOf('\n', pos - 1);
    return i < 0 ? 0 : i + 1;
  }

  function lineEnd(text, pos) {
    const i = text.indexOf('\n', pos);
    return i < 0 ? text.length : i;
  }

  function toggleWrap(T, open, close, ph) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const s = sel[0];
      const e = sel[1];
      const body = text.slice(s, e);
      const before = text.slice(Math.max(0, s - open.length), s);
      const after = text.slice(e, e + close.length);
      if (before === open && after === close) {
        T.replaceRange(e, e + close.length, '');
        T.replaceRange(s - open.length, s, '');
        T.setSel(s - open.length, e - open.length);
      } else if (body.length >= open.length + close.length &&
        body.slice(0, open.length) === open &&
        body.slice(body.length - close.length) === close) {
        const inner = body.slice(open.length, body.length - close.length);
        T.replaceRange(s, e, inner);
        T.setSel(s, s + inner.length);
      } else {
        const inner = body || ph;
        T.replaceRange(s, e, open + inner + close);
        if (body) T.setSel(s + open.length, s + open.length + body.length);
        else T.setSel(s + open.length, s + open.length + ph.length);
      }
    });
  }

  function setHeading(T, level) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const ls = lineStart(text, sel[0]);
      const le = lineEnd(text, sel[1]);
      const lines = text.slice(ls, le).split('\n');
      const re = /^#{1,6}\s+/;
      const same = new RegExp('^#{' + level + '}\\s+');
      const allSame = level > 0 && lines.every(function (l) { return same.test(l); });
      const out = lines.map(function (l) {
        const body = l.replace(re, '');
        return (level > 0 && !allSame) ? '#'.repeat(level) + ' ' + body : body;
      });
      T.replaceRange(ls, le, out.join('\n'));
      T.setSel(ls + out[0].length, ls + out[0].length);
    });
  }

  const PREFIX_TEST = {
    ul: /^\s*[-*+]\s+(?!\[[ xX]\])/,
    ol: /^\s*\d+[.)]\s+/,
    task: /^\s*[-*+]\s+\[[ xX]\]\s+/,
    quote: /^\s*>\s?/
  };

  function togglePrefix(T, kind) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const ls = lineStart(text, sel[0]);
      const le = lineEnd(text, sel[1]);
      const lines = text.slice(ls, le).split('\n');
      const test = PREFIX_TEST[kind];
      const all = lines.every(function (l) { return test.test(l); });
      let num = 1;
      const out = lines.map(function (l) {
        const indent = (/^\s*/.exec(l) || [''])[0];
        const rest = l.slice(indent.length);
        if (kind === 'quote') {
          const body = rest.replace(/^>\s?/, '');
          return all ? indent + body : indent + '> ' + body;
        }
        const body = rest.replace(/^(?:[-*+]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, '');
        if (all) return indent + body;
        const marker = kind === 'ol' ? (num++) + '. ' : kind === 'task' ? '- [ ] ' : '- ';
        return indent + marker + body;
      });
      T.replaceRange(ls, le, out.join('\n'));
      T.setSel(ls, ls + out.join('\n').length);
    });
  }

  function blankAround(text, s, e) {
    const before = text.slice(0, s);
    const after = text.slice(e);
    const lead = before.length === 0 ? '' : (/\n[ \t]*\n$/.test(before) ? '' : (/\n$/.test(before) ? '\n' : '\n\n'));
    const trail = after.length === 0 ? '' : (/^\n[ \t]*\n/.test(after) ? '' : (/^\n/.test(after) ? '\n' : '\n\n'));
    return { lead: lead, trail: trail };
  }

  function insertCodeBlock(T) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const s = sel[0];
      const e = sel[1];
      const body = text.slice(s, e);
      const b = blankAround(text, s, e);
      if (body) {
        T.replaceRange(s, e, b.lead + '```\n' + body + '\n```' + b.trail);
      } else {
        T.replaceRange(s, e, b.lead + '```\n\n```' + b.trail);
        const p = s + b.lead.length + 3;
        T.setSel(p, p);
      }
    });
  }

  function insertLink(T) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const s = sel[0];
      const e = sel[1];
      const body = text.slice(s, e).trim();
      if (/^(https?:|mailto:)/i.test(body)) {
        T.replaceRange(s, e, '[](' + body + ')');
        T.setSel(s + 1, s + 1);
      } else {
        const label = body || '链接文字';
        T.replaceRange(s, e, '[' + label + '](url)');
        const us = s + label.length + 3;
        T.setSel(us, us + 3);
      }
    });
  }

  function insertHr(T) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const s = sel[0];
      const e = sel[1];
      const b = blankAround(text, s, e);
      const ins = b.lead + '---' + b.trail;
      T.replaceRange(s, e, ins);
      const p = s + ins.length;
      T.setSel(p, p);
    });
  }

  function insertTable(T, rows, cols) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const s = sel[0];
      const e = sel[1];
      const b = blankAround(text, s, e);
      const head = [];
      for (let c = 0; c < cols; c++) head.push('列 ' + (c + 1));
      const lines = ['| ' + head.join(' | ') + ' |', '| ' + head.map(function () { return '---'; }).join(' | ') + ' |'];
      for (let r = 0; r < rows; r++) {
        lines.push('| ' + head.map(function () { return '   '; }).join(' | ') + ' |');
      }
      const ins = b.lead + lines.join('\n') + b.trail;
      T.replaceRange(s, e, ins);
      const p = s + b.lead.length + 2;
      T.setSel(p, p + 4);
    });
  }

  function indent(T, dir) {
    T.op(function () {
      const text = T.getText();
      const sel = T.getSel();
      const ls = lineStart(text, sel[0]);
      const le = lineEnd(text, sel[1]);
      const lines = text.slice(ls, le).split('\n');
      const out = lines.map(function (l) {
        if (dir > 0) return '  ' + l;
        if (l.slice(0, 2) === '  ') return l.slice(2);
        if (l.charAt(0) === '\t' || l.charAt(0) === ' ') return l.slice(1);
        return l;
      });
      const joined = out.join('\n');
      T.replaceRange(ls, le, joined);
      T.setSel(ls, ls + joined.length);
    });
  }

  /* ---------------- 对外接口 ---------------- */

  function getValue() { return cm ? cm.getValue() : ''; }

  function setValue(v) {
    if (!cm || cm.getValue() === v) return;
    const top = cm.getScrollInfo().top;
    cm.setValue(v);
    cm.scrollTo(null, top);
  }

  function loadValue(v) {
    if (!cm) return;
    cm.setValue(v);
    cm.clearHistory();
    cm.scrollTo(0, 0);
    cm.setCursor({ line: 0, ch: 0 });
  }

  function insert(text) {
    if (!cm) return;
    cm.replaceSelection(text);
    cm.focus();
  }

  function topLine() {
    if (!cm) return 0;
    const info = cm.getScrollInfo();
    const line = cm.lineAtHeight(info.top, 'local');
    const top = cm.heightAtLine(line, 'local');
    const h = cm.heightAtLine(line + 1, 'local') - top;
    return line + (h > 0 ? Math.min(1, Math.max(0, (info.top - top) / h)) : 0);
  }

  function scrollToLine(lf) {
    if (!cm) return;
    const line = Math.max(0, Math.floor(lf));
    const top = cm.heightAtLine(line, 'local');
    const h = cm.heightAtLine(line + 1, 'local') - top;
    cm.scrollTo(null, top + (lf - line) * h);
  }

  function cursorPos() {
    if (!cm) return { line: 1, col: 1 };
    const p = cm.getCursor();
    return { line: p.line + 1, col: p.ch + 1 };
  }

  function setCursorLine(line) {
    if (!cm) return;
    cm.setCursor({ line: Math.max(0, line), ch: 0 });
    cm.scrollIntoView({ line: Math.max(0, line), ch: 0 }, 120);
    cm.focus();
  }

  function openSearch() {
    if (!cm) return;
    cm.focus();
    cm.execCommand('find');
  }

  NM.editor = {
    create: create,
    target: target,
    getCm: function () { return cm; },
    getValue: getValue,
    setValue: setValue,
    loadValue: loadValue,
    insert: insert,
    refresh: function () { if (cm) cm.refresh(); },
    focus: function () { if (cm) cm.focus(); },
    topLine: topLine,
    scrollToLine: scrollToLine,
    cursorPos: cursorPos,
    setCursorLine: setCursorLine,
    openSearch: openSearch,
    commands: {
      toggleWrap: toggleWrap,
      setHeading: setHeading,
      togglePrefix: togglePrefix,
      insertCodeBlock: insertCodeBlock,
      insertLink: insertLink,
      insertHr: insertHr,
      insertTable: insertTable,
      indent: indent
    }
  };
})();
