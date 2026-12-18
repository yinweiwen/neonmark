(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const U = NM.util;
  const O = window.NM_OPTIONS;

  let previewEl = null;
  let previewPane = null;
  let outlineItems = [];
  let currentPop = null;

  const ICONS = {
    bold: '<path d="M7 5h6.5a3.5 3.5 0 0 1 0 7H7z"/><path d="M7 12h7.5a3.5 3.5 0 0 1 0 7H7z"/>',
    italic: '<path d="M10 5h8"/><path d="M6 19h8"/><path d="M14.5 5l-5 14"/>',
    underline: '<path d="M7 5v6a5 5 0 0 0 10 0V5"/><path d="M5 20h14"/>',
    strike: '<path d="M4 12h16"/><path d="M16.5 8.2A3.6 3.6 0 0 0 13 5.5c-2.2 0-4 1.1-4 3 0 1.2.7 2 1.8 2.6"/><path d="M7.5 15.8A3.8 3.8 0 0 0 11 18.5c2.4 0 4.2-1.2 4.2-3.1"/>',
    code: '<path d="M9 7l-5 5 5 5"/><path d="M15 7l5 5-5 5"/>',
    codeblock: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9.5 10l-2.5 2.5 2.5 2.5"/><path d="M14.5 10l2.5 2.5-2.5 2.5"/>',
    link: '<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.5" cy="10.5" r="1.6"/><path d="M21 15.5l-4.5-4.5L8 19.5"/>',
    table: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18"/><path d="M3 15h18"/><path d="M9.5 5v14"/><path d="M15 5v14"/>',
    hr: '<path d="M3 12h18"/><path d="M7 7.5h10"/><path d="M7 16.5h10"/>',
    quote: '<path d="M5 17h3.2l1.8-4.5V7H4.5v5.5H7"/><path d="M14 17h3.2L19 12.5V7h-5.5v5.5H16"/>',
    ul: '<path d="M9 6.5h11"/><path d="M9 12h11"/><path d="M9 17.5h11"/><circle cx="4.6" cy="6.5" r="1.1"/><circle cx="4.6" cy="12" r="1.1"/><circle cx="4.6" cy="17.5" r="1.1"/>',
    ol: '<path d="M10 6.5h10"/><path d="M10 12h10"/><path d="M10 17.5h10"/><path d="M4 5.2h1.2v4"/><path d="M3.8 12h2.4l-2.4 2.8h2.4"/><path d="M3.9 16.4h2.2v2.8H3.9z"/>',
    task: '<rect x="3" y="4.5" width="7" height="7" rx="1.8"/><path d="M4.8 8l1.5 1.5L8.4 7"/><path d="M13 8h8"/><rect x="3" y="13.5" width="7" height="7" rx="1.8"/><path d="M13 17h8"/>',
    outline: '<path d="M4 6h16"/><path d="M8 12h12"/><path d="M8 18h12"/><circle cx="4.6" cy="12" r="1"/><circle cx="4.6" cy="18" r="1"/>',
    focus: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v4"/><path d="M12 17.5v4"/><path d="M2.5 12h4"/><path d="M17.5 12h4"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.6 0 2.2-1.1 2.2-2 0-1.4-1-2-1-3.4 0-1.4 1.1-2.6 2.6-2.6H17a4 4 0 0 0 4-4c0-3.9-4-6-9-6z"/><circle cx="7.6" cy="11.6" r="1.1"/><circle cx="10.4" cy="7.6" r="1.1"/><circle cx="15" cy="7.8" r="1.1"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.2 1-1.2 1.9"/><circle cx="12" cy="17" r=".6"/>'
  };

  const TOOLBAR = [
    { items: [
      { id: 'h1', text: 'H1', tip: '标题 1  ⌘1', cmd: 'heading', arg: 1 },
      { id: 'h2', text: 'H2', tip: '标题 2  ⌘2', cmd: 'heading', arg: 2 },
      { id: 'h3', text: 'H3', tip: '标题 3  ⌘3', cmd: 'heading', arg: 3 },
      { id: 'h4', text: 'H4', tip: '标题 4  ⌘4', cmd: 'heading', arg: 4 }
    ] },
    { items: [
      { id: 'bold', icon: 'bold', tip: '加粗  ⌘B', cmd: 'bold' },
      { id: 'italic', icon: 'italic', tip: '斜体  ⌘I', cmd: 'italic' },
      { id: 'underline', icon: 'underline', tip: '下划线  ⌘U', cmd: 'underline' },
      { id: 'strike', icon: 'strike', tip: '删除线  ⌘⇧X', cmd: 'strike' },
      { id: 'code', icon: 'code', tip: '行内代码  ⌘E', cmd: 'inline-code' }
    ] },
    { items: [
      { id: 'link', icon: 'link', tip: '链接  ⌘K', cmd: 'link' },
      { id: 'image', icon: 'image', tip: '插入图片  ⌘⇧I', cmd: 'image' },
      { id: 'table', icon: 'table', tip: '插入表格  ⌘⇧T', popover: 'table' },
      { id: 'hr', icon: 'hr', tip: '水平分割线  ⌘⇧H', cmd: 'hr' }
    ] },
    { items: [
      { id: 'quote', icon: 'quote', tip: '引用  ⌘⇧Q', cmd: 'quote' },
      { id: 'ul', icon: 'ul', tip: '无序列表  ⌘⇧U', cmd: 'ul' },
      { id: 'ol', icon: 'ol', tip: '有序列表  ⌘⇧O', cmd: 'ol' },
      { id: 'task', icon: 'task', tip: '任务列表  ⌘⇧L', cmd: 'task' },
      { id: 'codeblock', icon: 'codeblock', tip: '代码块  ⌘⇧K', cmd: 'code-block' }
    ] }
  ];

  const TOOLBAR_RIGHT = [
    { id: 'outline', icon: 'outline', tip: '大纲  ⌘⌥O', cmd: 'toggle-outline', toggle: 'outline' },
    { id: 'focus', icon: 'focus', tip: '专注模式  ⌘⇧F', cmd: 'toggle-focus', toggle: 'focus' },
    { id: 'theme', icon: 'palette', tip: '主题  ⌘⌥T', popover: 'theme' },
    { id: 'font', text: 'Aa', tip: '字体与字号  ⌘⌥F', popover: 'font' },
    { id: 'help', icon: 'help', tip: '快捷键速查  ⌘⇧/', cmd: 'help' }
  ];

  const HELP = [
    { title: '文件', rows: [['新建', '⌘N'], ['打开', '⌘O'], ['保存', '⌘S'], ['另存为', '⌘⇧S'], ['在访达中显示', '菜单']] },
    { title: '视图', rows: [['实时编辑', '⌘⌥1'], ['分栏', '⌘⌥2'], ['源码', '⌘⌥3'], ['源码 / 实时切换', '⌘/'], ['大纲', '⌘⌥O'], ['专注模式', '⌘⇧F'], ['下一个主题', '⌘⌥T'], ['下一个字体', '⌘⌥F'], ['增大 / 减小字号', '⌘= / ⌘-'], ['放大 / 缩小界面', '⌘⇧= / ⌘⇧-']] },
    { title: '格式', rows: [['标题 1–6', '⌘1 – ⌘6'], ['正文', '⌘0'], ['加粗', '⌘B'], ['斜体', '⌘I'], ['下划线', '⌘U'], ['删除线', '⌘⇧X'], ['行内代码', '⌘E'], ['代码块', '⌘⇧K'], ['链接', '⌘K'], ['图片', '⌘⇧I'], ['表格', '⌘⇧T'], ['水平分割线', '⌘⇧H']] },
    { title: '段落与其它', rows: [['引用', '⌘⇧Q'], ['无序列表', '⌘⇧U'], ['有序列表', '⌘⇧O'], ['任务列表', '⌘⇧L'], ['增加缩进', '⌘]'], ['减少缩进', '⌘['], ['查找', '⌘F'], ['快捷键速查', '⌘⇧/']] }
  ];

  /* ---------------- 初始化 ---------------- */

  function init() {
    previewEl = document.getElementById('preview');
    previewPane = document.getElementById('pane-preview');
    buildToolbar();

    document.getElementById('mode-seg').addEventListener('click', function (e) {
      const btn = e.target.closest('.seg-btn');
      if (btn) NM.app.setMode(btn.dataset.mode);
    });

    previewEl.addEventListener('click', onPreviewClick);
    previewPane.addEventListener('click', function (e) {
      if (e.target !== previewPane) return;
      if (NM.app.mode() !== 'live' || NM.live.isActive()) return;
      const text = NM.app.getText();
      NM.live.startNew(text.trimEnd().length);
    });

    const lb = document.getElementById('lightbox');
    lb.addEventListener('click', function () { lb.hidden = true; });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      closePopover();
      const help = document.getElementById('help');
      if (!help.hidden) toggleHelp(false);
      if (!lb.hidden) lb.hidden = true;
    });

    document.addEventListener('mousedown', function (e) {
      if (currentPop && !currentPop.pop.contains(e.target) && !currentPop.anchor.contains(e.target)) closePopover();
    }, true);

    document.getElementById('help').addEventListener('click', function (e) {
      if (e.target.id === 'help' || e.target.closest('.help-close')) toggleHelp(false);
    });
  }

  function makeButton(spec) {
    const btn = U.h('button', { class: 'tb-btn', type: 'button', 'data-tip': spec.tip, 'aria-label': spec.tip });
    if (spec.icon) btn.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[spec.icon] + '</svg>';
    else btn.appendChild(U.h('span', { class: 'tb-text', text: spec.text }));
    if (spec.id) btn.id = 'tb-' + spec.id;
    if (spec.toggle) btn.dataset.toggle = spec.toggle;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (spec.popover) openPopover(spec.popover, btn);
      else NM.app.exec(spec.cmd, spec.arg);
    });
    return btn;
  }

  function buildToolbar() {
    const bar = document.getElementById('toolbar');
    bar.textContent = '';
    TOOLBAR.forEach(function (group) {
      const g = U.h('div', { class: 'tb-group' });
      group.items.forEach(function (spec) { g.appendChild(makeButton(spec)); });
      bar.appendChild(g);
    });
    bar.appendChild(U.h('div', { class: 'tb-spacer' }));
    const g = U.h('div', { class: 'tb-group' });
    TOOLBAR_RIGHT.forEach(function (spec) { g.appendChild(makeButton(spec)); });
    bar.appendChild(g);
  }

  /* ---------------- 预览区交互 ---------------- */

  function previewAction(el) {
    if (!el || !el.closest) return false;
    const cb = el.closest('.task-cb');
    if (cb) { NM.app.toggleTask(cb); return true; }
    const copy = el.closest('[data-copy]');
    if (copy) { copyCode(copy); return true; }
    const img = el.closest('[data-zoom]');
    if (img) { lightbox(img.currentSrc || img.src, img.alt); return true; }
    const a = el.closest('a[href]');
    if (a) { NM.app.openLink(a.getAttribute('href')); return true; }
    return false;
  }

  function onPreviewClick(e) {
    if (Date.now() < NM.live.suppressClickUntil()) { e.preventDefault(); e.stopPropagation(); return; }
    const t = e.target;
    if (previewAction(t)) { e.preventDefault(); e.stopPropagation(); return; }
    if (NM.app.mode() !== 'live') return;
    if (NM.live.isActive()) return;
    const blk = t.closest('.blk');
    if (blk) { NM.live.start(+blk.dataset.i, { caret: 'end' }); e.preventDefault(); return; }
    if (t.closest('.live-card')) return;
    const text = NM.app.getText();
    NM.live.startNew(text.trimEnd().length);
    e.preventDefault();
  }

  function copyCode(btn) {
    const box = btn.closest('.code-block');
    const code = box ? box.querySelector('pre code') : null;
    NM.app.copyText(code ? code.textContent : '');
    btn.textContent = '已复制';
    btn.classList.add('is-done');
    setTimeout(function () { btn.textContent = '复制'; btn.classList.remove('is-done'); }, 1200);
  }

  function lightbox(src, caption) {
    const lb = document.getElementById('lightbox');
    lb.querySelector('img').src = src;
    lb.querySelector('.lb-cap').textContent = caption || '';
    lb.hidden = false;
  }

  /* ---------------- 大纲 / 信息 / 状态栏 ---------------- */

  function headingColor(d) {
    return d === 1 ? 'var(--h1-a)' : d === 2 ? 'var(--h2-a)' : 'var(--h' + d + ')';
  }

  function buildOutline() {
    const el = document.getElementById('outline');
    const items = [];
    previewEl.querySelectorAll('.blk').forEach(function (blk) {
      const hd = blk.querySelector('h1,h2,h3,h4,h5,h6');
      if (!hd) return;
      items.push({ depth: +hd.tagName.slice(1), text: hd.textContent.trim(), i: +blk.dataset.i, line: +blk.dataset.line });
    });
    outlineItems = items;
    el.textContent = '';
    if (!items.length) {
      el.appendChild(U.h('div', { class: 'ol-empty', text: '文档里还没有标题。\n用 ⌘1–⌘6 添加标题后，这里会自动生成大纲。' }));
    }
    items.forEach(function (it) {
      const row = U.h('div', { class: 'ol-item', 'data-depth': it.depth, 'data-i': it.i }, [
        U.h('span', { class: 'ol-bar', style: 'background:' + headingColor(it.depth) + ';box-shadow:0 0 8px ' + headingColor(it.depth) }),
        U.h('span', { class: 'ol-text', text: it.text || '（空标题）' })
      ]);
      row.addEventListener('click', function () { NM.app.gotoBlock(it.i, it.line); });
      el.appendChild(row);
    });
    document.getElementById('outline-count').textContent = items.length ? items.length + ' 项' : '';
  }

  function updateOutlineActive() {
    if (!outlineItems.length) return;
    // 预览区不可见（源码模式）时所有块的坐标都是 0，会误判成最后一项：保持原高亮不动
    if (!previewPane.clientHeight) return;
    const paneRect = previewPane.getBoundingClientRect();
    let activeIdx = -1;
    for (let k = 0; k < outlineItems.length; k++) {
      const el = previewEl.querySelector('.blk[data-i="' + outlineItems[k].i + '"]');
      if (!el) continue;
      if (el.getBoundingClientRect().top - paneRect.top <= 90) activeIdx = k;
    }
    const rows = document.querySelectorAll('#outline .ol-item');
    rows.forEach(function (r, k) { r.classList.toggle('is-active', k === activeIdx); });
  }

  function updateInfo() {
    const text = NM.app.getText();
    const w = U.countWords(text);
    const blocks = NM.app.blocks().filter(function (b) { return !b.hidden; });
    document.getElementById('info-words').textContent = w.total.toLocaleString();
    document.getElementById('info-chars').textContent = w.chars.toLocaleString();
    document.getElementById('info-blocks').textContent = blocks.length.toLocaleString();
    document.getElementById('info-read').textContent = Math.max(1, Math.round(w.total / 350)) + ' 分钟';
    document.getElementById('sb-words').textContent = w.total.toLocaleString() + ' 字';
  }

  function updateMode() {
    const m = NM.app.mode();
    document.querySelectorAll('#mode-seg .seg-btn').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.mode === m);
    });
    document.getElementById('sb-mode').textContent = m === 'live' ? '实时' : m === 'split' ? '分栏' : '源码';
  }

  function updateToggles() {
    const p = NM.app.prefs();
    document.querySelectorAll('.tb-btn[data-toggle]').forEach(function (b) {
      b.classList.toggle('is-on', !!p[b.dataset.toggle]);
    });
  }

  function updateStatus() {
    const p = NM.app.prefs();
    const t = O.themes.find(function (x) { return x.id === p.theme; });
    const f = O.fonts.find(function (x) { return x.id === p.font; });
    document.getElementById('sb-theme').textContent = t ? t.name : p.theme;
    document.getElementById('sb-font').textContent = f ? f.name.split(' · ')[0] : p.font;
    document.getElementById('sb-size').textContent = p.fontSize + 'px';
    document.getElementById('sb-zoom').textContent = Math.round(Math.pow(1.2, NM.app.zoomLevel()) * 100) + '%';
    updateMode();
    updateToggles();
  }

  function setStatusPos(line, col) {
    document.getElementById('sb-pos').textContent = '行 ' + line + '，列 ' + col;
  }

  /* ---------------- 浮层 ---------------- */

  function openPopover(kind, anchor) {
    closePopover();
    const pop = kind === 'theme' ? buildThemePopover() : kind === 'font' ? buildFontPopover() : kind === 'table' ? buildTablePopover() : null;
    if (!pop) return;
    document.getElementById('popover-layer').appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    let left = r.left + r.width / 2 - pw / 2;
    left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
    let top = r.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 8);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    currentPop = { pop: pop, anchor: anchor, kind: kind };
  }

  function closePopover() {
    if (!currentPop) return;
    currentPop.pop.remove();
    currentPop = null;
  }

  function openTablePopover() {
    const anchor = document.getElementById('tb-table') || document.getElementById('toolbar');
    openPopover('table', anchor);
  }

  function buildThemePopover() {
    const cur = NM.app.prefs().theme;
    const pop = U.h('div', { class: 'popover' }, [U.h('div', { class: 'pop-title', text: '主题' })]);
    O.themes.forEach(function (t) {
      const sw = U.h('span', { class: 'pop-swatches' }, t.swatches.map(function (c) {
        return U.h('i', { style: 'background:' + c });
      }));
      const item = U.h('button', { class: 'pop-item' + (t.id === cur ? ' is-active' : ''), type: 'button' }, [
        sw,
        U.h('span', { class: 'pop-body' }, [
          U.h('span', { class: 'pop-name', text: t.name }),
          U.h('span', { class: 'pop-desc', text: t.desc })
        ]),
        U.h('span', { class: 'pop-check', text: '●' })
      ]);
      item.addEventListener('click', function () { NM.app.setTheme(t.id); closePopover(); });
      pop.appendChild(item);
    });
    return pop;
  }

  function buildFontPopover() {
    const p = NM.app.prefs();
    const pop = U.h('div', { class: 'popover' });

    pop.appendChild(U.h('div', { class: 'pop-title', text: '正文字体' }));
    const fontItems = [];
    O.fonts.forEach(function (f) {
      const item = U.h('button', { class: 'pop-item pop-font' + (f.id === p.font ? ' is-active' : ''), type: 'button' }, [
        U.h('span', { class: 'pop-body' }, [U.h('span', { class: 'pop-name', text: f.name, style: 'font-family:' + f.family })]),
        U.h('span', { class: 'pop-check', text: '●' })
      ]);
      item.addEventListener('click', function () {
        NM.app.setFont(f.id);
        fontItems.forEach(function (el) { el.classList.remove('is-active'); });
        item.classList.add('is-active');
      });
      fontItems.push(item);
      pop.appendChild(item);
    });

    pop.appendChild(U.h('div', { class: 'pop-sep' }));
    pop.appendChild(U.h('div', { class: 'pop-title', text: '代码字体' }));
    const monoItems = [];
    O.monoFonts.forEach(function (f) {
      const item = U.h('button', { class: 'pop-item pop-mono' + (f.id === p.mono ? ' is-active' : ''), type: 'button' }, [
        U.h('span', { class: 'pop-body' }, [U.h('span', { class: 'pop-name', text: f.name, style: 'font-family:' + f.family })]),
        U.h('span', { class: 'pop-check', text: '●' })
      ]);
      item.addEventListener('click', function () {
        NM.app.setMono(f.id);
        monoItems.forEach(function (el) { el.classList.remove('is-active'); });
        item.classList.add('is-active');
      });
      monoItems.push(item);
      pop.appendChild(item);
    });

    pop.appendChild(U.h('div', { class: 'pop-sep' }));
    const sizeLabel = U.h('b', { text: p.fontSize + 'px' });
    pop.appendChild(U.h('div', { class: 'pop-row' }, [
      U.h('span', { text: '字号' }),
      U.h('span', { class: 'pop-stepper' }, [
        U.h('button', { type: 'button', text: '−', onclick: function () { NM.app.changeFontSize(-1); sizeLabel.textContent = NM.app.prefs().fontSize + 'px'; } }),
        sizeLabel,
        U.h('button', { type: 'button', text: '+', onclick: function () { NM.app.changeFontSize(1); sizeLabel.textContent = NM.app.prefs().fontSize + 'px'; } })
      ])
    ]));
    const widthLabel = U.h('b', { text: p.contentWidth + 'px' });
    pop.appendChild(U.h('div', { class: 'pop-row' }, [
      U.h('span', { text: '页宽' }),
      U.h('span', { class: 'pop-stepper' }, [
        U.h('button', { type: 'button', text: '−', onclick: function () { NM.app.changeWidth(-1); widthLabel.textContent = NM.app.prefs().contentWidth + 'px'; } }),
        widthLabel,
        U.h('button', { type: 'button', text: '+', onclick: function () { NM.app.changeWidth(1); widthLabel.textContent = NM.app.prefs().contentWidth + 'px'; } })
      ])
    ]));
    return pop;
  }

  function buildTablePopover() {
    const pop = U.h('div', { class: 'popover' }, [U.h('div', { class: 'pop-title', text: '插入表格' })]);
    const grid = U.h('div', { class: 'tbl-grid' });
    const label = U.h('div', { class: 'tbl-label', text: '3 × 3' });
    const cells = [];
    function paint(rows, cols) {
      cells.forEach(function (el) {
        el.classList.toggle('on', +el.dataset.r <= rows && +el.dataset.c <= cols);
      });
      label.textContent = rows + ' × ' + cols;
    }
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = U.h('div', { class: 'tbl-cell' });
        cell.dataset.r = r + 1;
        cell.dataset.c = c + 1;
        cell.addEventListener('mouseenter', function () { paint(r + 1, c + 1); });
        cell.addEventListener('click', function () {
          NM.app.exec('table-insert', { rows: r + 1, cols: c + 1 });
          closePopover();
        });
        cells.push(cell);
        grid.appendChild(cell);
      }
    }
    grid.addEventListener('mouseleave', function () { paint(3, 3); });
    paint(3, 3);
    pop.appendChild(grid);
    pop.appendChild(label);
    return pop;
  }

  /* ---------------- 快捷键速查 ---------------- */

  function keysHtml(s) {
    return s.split(' / ').map(function (g) { return '<kbd>' + U.esc(g) + '</kbd>'; }).join(' ');
  }

  function helpHtml() {
    let html = '<div class="help-panel"><div class="help-title"><span>快捷键速查</span><button class="help-close" type="button" aria-label="关闭">✕</button></div><div class="help-grid">';
    HELP.forEach(function (col) {
      html += '<div class="help-col"><h4>' + U.esc(col.title) + '</h4>';
      col.rows.forEach(function (r) {
        html += '<div class="help-row"><span>' + U.esc(r[0]) + '</span><span class="keys">' + keysHtml(r[1]) + '</span></div>';
      });
      html += '</div>';
    });
    html += '</div><div class="help-foot">实时模式下：点任意段落进入编辑，<kbd>↵</kbd> 换段，<kbd>⌘</kbd><kbd>↵</kbd> 或点击别处完成，<kbd>Esc</kbd> 取消。<br>截图后直接 <kbd>⌘</kbd><kbd>V</kbd> 贴图，图片会存到文档同目录的 <b>imgs/</b> 文件夹。</div></div>';
    return html;
  }

  function toggleHelp(force) {
    const el = document.getElementById('help');
    const next = typeof force === 'boolean' ? force : el.hidden;
    if (next) {
      el.innerHTML = helpHtml();
      el.hidden = false;
    } else {
      el.hidden = true;
      el.innerHTML = '';
    }
  }

  NM.ui = {
    init: init,
    buildOutline: buildOutline,
    updateOutlineActive: updateOutlineActive,
    updateInfo: updateInfo,
    updateMode: updateMode,
    updateStatus: updateStatus,
    setStatusPos: setStatusPos,
    previewAction: previewAction,
    lightbox: lightbox,
    toggleHelp: toggleHelp,
    openPopover: openPopover,
    openTablePopover: openTablePopover,
    closePopover: closePopover
  };
})();
