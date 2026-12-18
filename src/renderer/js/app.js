(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const U = NM.util;
  const O = window.NM_OPTIONS;
  const neon = window.neon;

  const LS_KEY = 'neonmark.prefs.v1';
  const prefs = loadPrefs();
  const state = { text: '', path: null, dirty: false, blocks: [], zoom: 0, renderMs: 0 };
  let syncing = false;
  let syncLock = 0;

  const appEl = document.getElementById('app');
  const previewEl = document.getElementById('preview');
  const previewPane = document.getElementById('pane-preview');

  const ASSETS_DIR = (function () {
    const p = decodeURIComponent(window.location.pathname);
    return p.slice(0, p.lastIndexOf('/')) + '/assets';
  })();

  /* ---------------- 偏好 ---------------- */

  function loadPrefs() {
    const def = Object.assign({}, O.defaults, { outline: true, focus: false, split: 0.5, sidebar: 252, contentWidth: 900 });
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) Object.assign(def, JSON.parse(raw));
    } catch (e) { /* 用默认值 */ }
    if (!O.themes.some(function (t) { return t.id === def.theme; })) def.theme = O.defaults.theme;
    if (!O.fonts.some(function (f) { return f.id === def.font; })) def.font = O.defaults.font;
    if (!O.monoFonts.some(function (f) { return f.id === def.mono; })) def.mono = O.defaults.mono;
    if (['live', 'split', 'source'].indexOf(def.mode) < 0) def.mode = O.defaults.mode;
    return def;
  }

  function savePrefs() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(prefs)); } catch (e) { /* 忽略 */ }
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', prefs.theme);
  }

  function applyFonts() {
    const f = O.fonts.find(function (x) { return x.id === prefs.font; }) || O.fonts[0];
    const m = O.monoFonts.find(function (x) { return x.id === prefs.mono; }) || O.monoFonts[0];
    const root = document.documentElement.style;
    root.setProperty('--font-body', f.family);
    root.setProperty('--font-mono', m.family);
    root.setProperty('--font-size', prefs.fontSize + 'px');
  }

  function applyLayout() {
    document.documentElement.style.setProperty('--editor-w', (prefs.split * 100).toFixed(2) + '%');
    document.documentElement.style.setProperty('--sidebar-w', prefs.sidebar + 'px');
    document.documentElement.style.setProperty('--content-width', prefs.contentWidth + 'px');
    appEl.classList.toggle('sidebar-off', !prefs.outline);
    appEl.classList.toggle('focus', !!prefs.focus);
    appEl.dataset.mode = prefs.mode;
  }

  /* ---------------- 文档状态 ---------------- */

  function docDir() {
    if (state.path) return state.path.slice(0, state.path.lastIndexOf('/'));
    return ASSETS_DIR;
  }

  function updateTitle() {
    const name = state.path ? state.path.split('/').pop() : '未命名';
    document.getElementById('doc-name').textContent = name;
    const dir = state.path ? state.path.slice(0, state.path.lastIndexOf('/')).replace(/^\/Users\/[^/]+/, '~') : '';
    document.getElementById('doc-path').textContent = dir;
    document.getElementById('doc-dirty').hidden = !state.dirty;
    neon.setMeta({ dirty: state.dirty, path: state.path });
  }

  function markDirty(v) {
    const d = v === undefined ? true : !!v;
    if (state.dirty === d) return;
    state.dirty = d;
    document.getElementById('doc-dirty').hidden = !d;
    neon.setMeta({ dirty: d, path: state.path });
  }

  function setText(t) { state.text = t; }

  /* ---------------- 渲染 ---------------- */

  function render() {
    const t0 = performance.now();
    const res = NM.md.render(state.text, { docDir: docDir() });
    state.blocks = res.blocks;
    previewEl.innerHTML = res.html;
    state.renderMs = performance.now() - t0;
    NM.ui.buildOutline();
    NM.ui.updateInfo();
    NM.ui.updateOutlineActive();
    const sb = document.getElementById('sb-render');
    if (sb) sb.textContent = state.renderMs > 60 ? '渲染 ' + Math.round(state.renderMs) + 'ms' : '';
  }

  const scheduleRender = U.debounce(render, 90);

  function syncEditorFromText() {
    if (NM.editor.getValue() === state.text) return;
    syncing = true;
    try { NM.editor.setValue(state.text); } finally { syncing = false; }
  }

  function onEditorChange(value) {
    if (syncing) return;
    state.text = value;
    markDirty(true);
    scheduleRender();
  }

  /* ---------------- 模式 ---------------- */

  function setMode(m) {
    if (['live', 'split', 'source'].indexOf(m) < 0) return;
    NM.live.commit();
    prefs.mode = m;
    savePrefs();
    appEl.dataset.mode = m;
    NM.ui.updateMode();
    if (m !== 'live') {
      syncEditorFromText();
      requestAnimationFrame(function () { NM.editor.refresh(); });
    }
    if (m === 'split') requestAnimationFrame(function () { NM.editor.refresh(); render(); });
    if (m !== 'source') requestAnimationFrame(function () { NM.ui.updateOutlineActive(); });
    updateCaret();
  }

  /* ---------------- 命令分发 ---------------- */

  function currentTarget() {
    return prefs.mode === 'live' ? NM.live.target() : NM.editor.target();
  }

  function exec(cmd, arg) {
    if (cmd === 'image') { NM.images.pickAndInsert(); return; }
    if (cmd === 'table') { NM.ui.openTablePopover(); return; }
    const T = currentTarget();
    if (!T) {
      U.toast('先点一下要编辑的段落，再用格式命令', 'warn');
      return;
    }
    const E = NM.editor.commands;
    switch (cmd) {
      case 'heading': E.setHeading(T, arg); break;
      case 'bold': E.toggleWrap(T, '**', '**', '加粗文字'); break;
      case 'italic': E.toggleWrap(T, '*', '*', '斜体文字'); break;
      case 'underline': E.toggleWrap(T, '<u>', '</u>', '下划线文字'); break;
      case 'strike': E.toggleWrap(T, '~~', '~~', '删除线文字'); break;
      case 'inline-code': E.toggleWrap(T, '`', '`', '代码'); break;
      case 'code-block': E.insertCodeBlock(T); break;
      case 'link': E.insertLink(T); break;
      case 'hr': E.insertHr(T); break;
      case 'quote': E.togglePrefix(T, 'quote'); break;
      case 'ul': E.togglePrefix(T, 'ul'); break;
      case 'ol': E.togglePrefix(T, 'ol'); break;
      case 'task': E.togglePrefix(T, 'task'); break;
      case 'indent': E.indent(T, 1); break;
      case 'outdent': E.indent(T, -1); break;
      case 'table-insert': E.insertTable(T, arg.rows, arg.cols); break;
      default: return;
    }
    if (T.kind === 'live') NM.live.afterCommand();
    else NM.editor.focus();
  }

  /* ---------------- 文件 ---------------- */

  async function save(opts) {
    opts = opts || {};
    NM.live.commit();
    const res = await neon.save({ path: state.path, content: state.text, saveAs: !!opts.saveAs });
    if (!res || !res.ok) return false;
    state.path = res.path;
    markDirty(false);
    updateTitle();
    if (!opts.silent) U.toast('已保存 · ' + res.path.split('/').pop());
    if (opts.thenClose) neon.closeWindow();
    return true;
  }

  async function confirmDiscard() {
    NM.live.commit();
    if (!state.dirty) return true;
    const r = await neon.confirm({
      message: '当前文档有未保存的修改',
      detail: state.path ? state.path.split('/').pop() : '未命名文档',
      buttons: ['保存', '不保存', '取消']
    });
    if (r === 0) return await save({ silent: true });
    return r === 1;
  }

  function loadDoc(doc) {
    NM.live.reset();
    state.text = doc.content;
    state.path = doc.path || null;
    syncing = true;
    try { NM.editor.loadValue(doc.content); } finally { syncing = false; }
    markDirty(false);
    updateTitle();
    previewPane.scrollTop = 0;
    render();
    updateCaret();
  }

  async function doNew() {
    if (!(await confirmDiscard())) return;
    loadDoc({ path: null, content: '' });
    if (prefs.mode === 'live') {
      const text = NM.app.getText();
      NM.live.startNew(text.length);
    } else {
      NM.editor.focus();
    }
  }

  async function doOpen() {
    if (!(await confirmDiscard())) return;
    const r = await neon.openDialog();
    if (r) loadDoc(r);
  }

  async function openPath(p) {
    if (!p) return;
    if (!(await confirmDiscard())) return;
    try {
      const r = await neon.openPath(p);
      if (r) loadDoc(r);
    } catch (e) {
      U.toast('无法打开：' + p, 'warn', 3200);
    }
  }

  /* ---------------- 外观 ---------------- */

  function setTheme(id) {
    if (!O.themes.some(function (t) { return t.id === id; })) return;
    prefs.theme = id;
    applyTheme();
    savePrefs();
    NM.ui.updateStatus();
    U.toast('主题 · ' + O.themes.find(function (t) { return t.id === id; }).name);
  }

  function cycleTheme() {
    const i = O.themes.findIndex(function (t) { return t.id === prefs.theme; });
    setTheme(O.themes[(i + 1) % O.themes.length].id);
  }

  function setFont(id) {
    if (!O.fonts.some(function (f) { return f.id === id; })) return;
    prefs.font = id;
    applyFonts();
    savePrefs();
    NM.ui.updateStatus();
  }

  function cycleFont() {
    const i = O.fonts.findIndex(function (f) { return f.id === prefs.font; });
    const next = O.fonts[(i + 1) % O.fonts.length];
    setFont(next.id);
    U.toast('字体 · ' + next.name);
  }

  function setMono(id) {
    if (!O.monoFonts.some(function (f) { return f.id === id; })) return;
    prefs.mono = id;
    applyFonts();
    savePrefs();
  }

  function changeFontSize(d) {
    const sizes = O.fontSizes;
    if (d === 0) prefs.fontSize = O.defaults.fontSize;
    else {
      const i = sizes.indexOf(prefs.fontSize);
      prefs.fontSize = sizes[Math.min(sizes.length - 1, Math.max(0, (i < 0 ? 3 : i) + d))];
    }
    applyFonts();
    savePrefs();
    NM.ui.updateStatus();
  }

  function changeWidth(d) {
    prefs.contentWidth = Math.max(640, Math.min(1200, (prefs.contentWidth || 900) + d * 60));
    document.documentElement.style.setProperty('--content-width', prefs.contentWidth + 'px');
    savePrefs();
  }

  function toggleOutline() {
    prefs.outline = !prefs.outline;
    applyLayout();
    savePrefs();
    NM.ui.updateStatus();
    if (prefs.mode !== 'live') requestAnimationFrame(function () { NM.editor.refresh(); });
  }

  function toggleFocus() {
    prefs.focus = !prefs.focus;
    applyLayout();
    savePrefs();
    NM.ui.updateStatus();
    U.toast(prefs.focus ? '专注模式 · 开' : '专注模式 · 关');
  }

  function changeZoom(d) {
    neon.zoom(d).then(function (z) {
      state.zoom = z;
      NM.ui.updateStatus();
    });
  }

  /* ---------------- 预览交互 ---------------- */

  function toggleTask(cb) {
    NM.live.commit();
    const blk = cb.closest('.blk');
    if (!blk) return;
    const b = state.blocks[+blk.dataset.i];
    if (!b) return;
    const k = +cb.dataset.taskIdx || 0;
    const re = /^([ \t]*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])(\])/gm;
    let n = 0;
    let done = false;
    const raw = b.raw.replace(re, function (m, a, mark, c) {
      if (n++ === k) { done = true; return a + (mark === ' ' ? 'x' : ' ') + c; }
      return m;
    });
    if (!done) return;
    state.text = state.text.slice(0, b.start) + raw + state.text.slice(b.end);
    markDirty(true);
    if (prefs.mode !== 'live') syncEditorFromText();
    render();
  }

  function gotoBlock(i, line) {
    const el = previewEl.querySelector('.blk[data-i="' + i + '"]');
    if (prefs.mode !== 'source' && el) {
      const paneRect = previewPane.getBoundingClientRect();
      const top = el.getBoundingClientRect().top - paneRect.top + previewPane.scrollTop - 28;
      previewPane.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
    if (prefs.mode !== 'live') NM.editor.setCursorLine(line);
  }

  function openLink(href) {
    if (!href) return;
    if (/^(https?:|mailto:)/i.test(href)) { window.open(href, '_blank', 'noopener'); return; }
    if (href.charAt(0) === '#') return;
    let p = href;
    try { p = decodeURI(href); } catch (e) { /* 保留原样 */ }
    const abs = p.charAt(0) === '/' ? p : docDir() + '/' + p;
    if (/\.(md|markdown|mdown|mkd|txt)$/i.test(abs)) { openPath(abs); return; }
    U.toast('只支持打开 Markdown 链接', 'warn');
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* 忽略 */ }
    ta.remove();
  }

  function copyText(text) {
    const s = String(text == null ? '' : text);
    if (window.neon && window.neon.copyText) {
      window.neon.copyText(s).then(function (ok) { if (!ok) fallbackCopy(s); }, function () { fallbackCopy(s); });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).catch(function () { fallbackCopy(s); });
    } else {
      fallbackCopy(s);
    }
  }

  /* ---------------- 分栏同步滚动 ---------------- */

  function blockForLine(line) {
    let best = null;
    for (let i = 0; i < state.blocks.length; i++) {
      const b = state.blocks[i];
      if (b.hidden) continue;
      if (b.line <= line + 0.001) best = { i: i, line: b.line, endLine: b.endLine };
    }
    return best;
  }

  function syncEditorToPreview() {
    if (prefs.mode !== 'split' || Date.now() < syncLock) return;
    syncLock = Date.now() + 140;
    const line = NM.editor.topLine();
    const b = blockForLine(line);
    if (!b) return;
    const el = previewEl.querySelector('.blk[data-i="' + b.i + '"]');
    if (!el) return;
    const span = Math.max(1, b.endLine - b.line);
    const frac = Math.min(1, Math.max(0, (line - b.line) / span));
    const paneRect = previewPane.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const top = elRect.top - paneRect.top + previewPane.scrollTop + frac * elRect.height - 24;
    previewPane.scrollTop = Math.max(0, top);
  }

  function syncPreviewToEditor() {
    if (prefs.mode !== 'split' || Date.now() < syncLock) return;
    syncLock = Date.now() + 140;
    const paneRect = previewPane.getBoundingClientRect();
    let best = null;
    for (let i = 0; i < state.blocks.length; i++) {
      const b = state.blocks[i];
      if (b.hidden) continue;
      const el = previewEl.querySelector('.blk[data-i="' + i + '"]');
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom >= paneRect.top + 24) { best = { b: b, r: r }; break; }
    }
    if (!best) return;
    const frac = Math.min(1, Math.max(0, (paneRect.top + 24 - best.r.top) / Math.max(1, best.r.height)));
    NM.editor.scrollToLine(best.b.line + frac * Math.max(1, best.b.endLine - best.b.line));
  }

  /* ---------------- 光标位置 ---------------- */

  function updateCaret() {
    let pos;
    if (prefs.mode === 'live') {
      const t = NM.live.target();
      pos = t ? U.caretFromOffset(t.getText(), t.getSel()[0]) : { line: 1, col: 1 };
    } else {
      pos = NM.editor.cursorPos();
    }
    NM.ui.setStatusPos(pos.line, pos.col);
  }

  /* ---------------- 拖动分隔条 ---------------- */

  function initDivider() {
    const div = document.getElementById('pane-divider');
    const panes = document.getElementById('panes');
    let dragging = false;
    div.addEventListener('mousedown', function (e) {
      dragging = true;
      div.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      e.preventDefault();
    });
    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      const r = panes.getBoundingClientRect();
      const ratio = Math.min(0.8, Math.max(0.2, (e.clientX - r.left) / r.width));
      prefs.split = ratio;
      document.documentElement.style.setProperty('--editor-w', (ratio * 100).toFixed(2) + '%');
    });
    window.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      div.classList.remove('dragging');
      document.body.style.cursor = '';
      savePrefs();
      NM.editor.refresh();
    });
  }

  function initSidebarResizer() {
    const rs = document.getElementById('sidebar-resizer');
    let dragging = false;
    rs.addEventListener('mousedown', function (e) {
      dragging = true;
      rs.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      e.preventDefault();
    });
    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      prefs.sidebar = Math.max(180, Math.min(460, e.clientX));
      document.documentElement.style.setProperty('--sidebar-w', prefs.sidebar + 'px');
    });
    window.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      rs.classList.remove('dragging');
      document.body.style.cursor = '';
      savePrefs();
      NM.editor.refresh();
    });
  }

  /* ---------------- 菜单命令 ---------------- */

  function doFind() {
    if (prefs.mode === 'live') {
      setMode('split');
      setTimeout(function () { NM.editor.openSearch(); }, 80);
    } else {
      NM.editor.openSearch();
    }
  }

  function onMenu(cmd, arg) {
    switch (cmd) {
      case 'new': doNew(); break;
      case 'open': doOpen(); break;
      case 'open-path':
      case 'open-recent': openPath(arg); break;
      case 'save': save({}); break;
      case 'save-as': save({ saveAs: true }); break;
      case 'save-then-close': save({ thenClose: true }); break;
      case 'reveal': neon.reveal(state.path); break;
      case 'find': doFind(); break;
      case 'mode': setMode(arg); break;
      case 'toggle-source': setMode(prefs.mode === 'source' ? 'live' : 'source'); break;
      case 'theme': setTheme(arg); break;
      case 'theme-next': cycleTheme(); break;
      case 'font': setFont(arg); break;
      case 'font-next': cycleFont(); break;
      case 'font-size': changeFontSize(arg); break;
      case 'toggle-outline': toggleOutline(); break;
      case 'toggle-focus': toggleFocus(); break;
      case 'zoom': changeZoom(arg); break;
      case 'help': NM.ui.toggleHelp(); break;
      default: exec(cmd, arg);
    }
  }

  /* ---------------- 启动 ---------------- */

  function init() {
    applyTheme();
    applyFonts();
    applyLayout();

    NM.ui.init();
    NM.live.init({
      previewEl: previewEl,
      getText: function () { return state.text; },
      setText: setText,
      render: render,
      getBlocks: function () { return state.blocks; },
      docDir: docDir,
      onDirty: function () { markDirty(true); },
      onCaret: updateCaret
    });
    NM.images.init();

    NM.editor.create(document.getElementById('cm-host'), '', { onChange: onEditorChange, onCursor: updateCaret });
    NM.editor.getCm().on('scroll', syncEditorToPreview);
    previewPane.addEventListener('scroll', function () {
      NM.ui.updateOutlineActive();
      syncPreviewToEditor();
    }, { passive: true });

    state.text = NM.WELCOME || '';
    syncing = true;
    try { NM.editor.loadValue(state.text); } finally { syncing = false; }

    render();
    updateTitle();
    NM.ui.updateStatus();
    updateCaret();

    initDivider();
    initSidebarResizer();

    neon.onMenu(onMenu);
    neon.onOpenFile(openPath);

    NM.app.ready = true;
  }

  NM.app = {
    ready: false,
    assetsDir: ASSETS_DIR,
    mode: function () { return prefs.mode; },
    setMode: setMode,
    prefs: function () { return prefs; },
    path: function () { return state.path; },
    isDirty: function () { return state.dirty; },
    getText: function () { return state.text; },
    setText: setText,
    blocks: function () { return state.blocks; },
    render: render,
    save: save,
    openPath: openPath,
    loadDoc: loadDoc,
    exec: exec,
    setTheme: setTheme,
    cycleTheme: cycleTheme,
    setFont: setFont,
    cycleFont: cycleFont,
    setMono: setMono,
    changeFontSize: changeFontSize,
    changeWidth: changeWidth,
    toggleOutline: toggleOutline,
    toggleFocus: toggleFocus,
    toggleTask: toggleTask,
    gotoBlock: gotoBlock,
    openLink: openLink,
    copyText: copyText,
    docDir: docDir,
    zoomLevel: function () { return state.zoom; },
    previewEl: function () { return previewEl; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
