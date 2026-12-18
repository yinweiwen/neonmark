'use strict';
/* NeonMark 冒烟自测：用真实的 Electron 主进程 + 渲染进程跑一遍核心功能，并截图。
 * 运行：npm run smoke   （产物在 tests/out/） */
process.env.NEONMARK_SMOKE = '1';

const { app, Menu, clipboard, ClipboardItem } = require('electron');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'tests', 'out');
const DOCS = path.join(os.tmpdir(), 'neonmark-smoke-docs-' + process.pid);
const DOC = path.join(DOCS, 'demo.md');

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(DOCS, 'imgs'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'sample', 'demo.md'), DOC);
fs.copyFileSync(path.join(ROOT, 'sample', 'imgs', 'demo.svg'), path.join(DOCS, 'imgs', 'demo.svg'));
process.env.NEONMARK_SMOKE_FILE = DOC;

const main = require('../src/main.js');

const results = [];
const logs = [];

function check(name, ok, detail) {
  results.push({ name: name, ok: !!ok, detail: detail || '' });
  console.log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -- ' + detail : ''));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout, step) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    let v = null;
    try { v = await fn(); } catch (e) { v = null; }
    if (v) return v;
    await sleep(step || 100);
  }
  return null;
}

function clickMenu(id) {
  const item = Menu.getApplicationMenu().getMenuItemById(id);
  if (!item) throw new Error('菜单项不存在：' + id);
  item.click();
}

async function run() {
  console.log('NeonMark 冒烟自测');
  const win = await waitFor(() => main.getWindow(), 15000, 100);
  if (!win) { console.error('窗口未创建'); app.exit(1); return; }

  win.webContents.on('console-message', function (a, b, c) {
    let level = b;
    let message = c;
    if (b && typeof b === 'object') { level = b.level; message = b.message; }
    const lv = String(level);
    logs.push({ error: lv === 'error' || lv === '3' || lv === 'warning' || lv === '2', message: String(message) });
  });

  win.setSize(1440, 920);
  win.webContents.setBackgroundThrottling(false);
  win.show();

  const js = async (code) => {
    try { return await win.webContents.executeJavaScript(code, true); }
    catch (err) { console.log('  [js 失败] ' + String(code).slice(0, 160)); throw err; }
  };
  const shot = async (name) => {
    await js('new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { r(true); }); }); })');
    await sleep(300);
    const img = await win.webContents.capturePage();
    const file = path.join(OUT, name);
    fs.writeFileSync(file, img.toPNG());
    return file;
  };

  const ready = await waitFor(() => js('window.NM && NM.app && NM.app.ready === true && NM.app.path() !== null'), 25000, 150);
  check('启动并打开命令行指定的文档', !!ready, ready ? DOC : '超时');

  /* 1. 渲染 */
  const info = await js('(function () {' +
    'var pv = document.getElementById("preview");' +
    'var imgs = Array.prototype.slice.call(pv.querySelectorAll("img"));' +
    'return {' +
    ' blocks: pv.querySelectorAll(".blk").length,' +
    ' h1: pv.querySelectorAll("h1").length,' +
    ' h2: pv.querySelectorAll("h2").length,' +
    ' h3: pv.querySelectorAll("h3").length,' +
    ' tables: pv.querySelectorAll("table").length,' +
    ' th: pv.querySelectorAll("thead th").length,' +
    ' align: pv.querySelectorAll("th[style*=\'text-align\']").length,' +
    ' code: pv.querySelectorAll(".code-block").length,' +
    ' hljs: pv.querySelectorAll(".code-block .hljs-keyword, .code-block .hljs-string").length,' +
    ' katex: pv.querySelectorAll(".katex").length,' +
    ' tasks: pv.querySelectorAll(".task-cb").length,' +
    ' quote: pv.querySelectorAll("blockquote").length,' +
    ' hr: pv.querySelectorAll("hr").length,' +
    ' imgCount: imgs.length,' +
    ' imgLoaded: imgs.every(function (i) { return i.complete && i.naturalWidth > 0; }),' +
    ' outline: document.querySelectorAll("#outline .ol-item").length,' +
    ' title: document.getElementById("doc-name").textContent' +
    '};' +
    '})()');
  check('分块渲染', info.blocks >= 15, info.blocks + ' 块');
  check('多级标题', info.h1 >= 1 && info.h2 >= 1 && info.h3 >= 1, 'h1=' + info.h1 + ' h2=' + info.h2 + ' h3=' + info.h3);
  check('表格与对齐', info.tables === 2 && info.th === 7 && info.align >= 7, 'tables=' + info.tables + ' th=' + info.th + ' align=' + info.align);
  check('代码块高亮', info.code === 3 && info.hljs > 0, 'code=' + info.code + ' tokens=' + info.hljs);
  check('KaTeX 公式', info.katex >= 2, 'katex=' + info.katex);
  check('任务清单 / 引用 / 分割线', info.tasks === 3 && info.quote >= 1 && info.hr === 1, JSON.stringify([info.tasks, info.quote, info.hr]));
  const imgOk = await waitFor(() => js('(function () { var imgs = Array.prototype.slice.call(document.querySelectorAll("#preview img")); return imgs.length === 1 && imgs.every(function (i) { return i.complete && i.naturalWidth > 0; }) ? true : false; })()'), 5000, 150);
  const imgSrc = imgOk ? '' : await js('((document.querySelector("#preview img") || {}).src) || ""');
  check('图片加载', !!imgOk, 'img=' + info.imgCount + (imgSrc ? ' src=' + imgSrc : ''));
  check('大纲生成', info.outline >= 5, info.outline + ' 项');
  check('标题栏显示文件名', info.title === 'demo.md', info.title);
  await sleep(300);
  await shot('01-live-neon.png');

  /* 2. 分块映射 */
  const map = await js('(function () {' +
    'var text = NM.app.getText(); var bs = NM.app.blocks(); var contiguous = true; var rawOk = true;' +
    'for (var i = 0; i < bs.length; i++) {' +
    ' if (bs[i].raw !== text.slice(bs[i].start, bs[i].end)) rawOk = false;' +
    ' if (i && bs[i].start !== bs[i - 1].end) contiguous = false;' +
    '}' +
    'return { n: bs.length, contiguous: contiguous, rawOk: rawOk, joined: bs.map(function (b) { return b.raw; }).join("") === text };' +
    '})()');
  check('分块区间连续且覆盖全文', map.contiguous && map.rawOk && map.joined, JSON.stringify(map));

  /* 3. 直接编辑：点段落即改，不弹源码框 */
  const live = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("正文可选") >= 0; });' +
    'var started = NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var p = blk.querySelector("p");' +
    'var before = NM.app.getText();' +
    'p.appendChild(document.createTextNode(" 【直接编辑】"));' +
    'blk.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var mid = NM.app.getText();' +
    'var noCard = !document.querySelector(".live-card");' +
    'var editable = blk.getAttribute("contenteditable") === "true";' +
    'var stillEditing = NM.live.isActive() && NM.live.activeBlockIndex() === i;' +
    'NM.live.commit();' +
    'return { started: started, i: i, srcChanged: mid !== before && mid.indexOf("【直接编辑】") > 0,' +
    ' noCard: noCard, editable: editable, stillEditing: stillEditing,' +
    ' notEditable: !blk.hasAttribute("contenteditable"),' +
    ' domHas: document.getElementById("preview").textContent.indexOf("【直接编辑】") > 0,' +
    ' dirty: NM.app.isDirty() };' +
    '})()');
  check('实时模式：直接在渲染内容上编辑并写回源码', live.started && live.srcChanged && live.noCard && live.editable && live.stillEditing && live.notEditable && live.domHas, JSON.stringify(live));
  check('实时模式：编辑后文档标记为已修改', live.dirty);

  /* 4. 回车拆段 / 块首退格并段 */
  const split = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("正文可选") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var tn = blk.querySelector("p").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 2); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'var n0 = NM.app.blocks().filter(function (b) { return !b.hidden; }).length;' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));' +
    'var n1 = NM.app.blocks().filter(function (b) { return !b.hidden; }).length;' +
    'var idx = NM.live.activeBlockIndex();' +
    'var caretBlk = idx >= 0 ? findBlk(idx) : null;' +
    'return { n0: n0, n1: n1, idx: idx, stillActive: NM.live.isActive(),' +
    ' caretText: caretBlk ? caretBlk.textContent.slice(0, 10) : "",' +
    ' src: NM.app.getText().indexOf("正文\\n\\n可选") >= 0 };' +
    '})()');
  check('实时模式：回车把段落拆成两块，光标落在新块', split.n1 === split.n0 + 1 && split.stillActive && split.caretText.indexOf('可选') === 0 && split.src, JSON.stringify(split));

  const merge = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var idx = NM.live.activeBlockIndex();' +
    'var blk = findBlk(idx);' +
    'var tn = blk.querySelector("p").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 0); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'var n0 = NM.app.blocks().filter(function (b) { return !b.hidden; }).length;' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));' +
    'var n1 = NM.app.blocks().filter(function (b) { return !b.hidden; }).length;' +
    'var idx2 = NM.live.activeBlockIndex();' +
    'var caretBlk = idx2 >= 0 ? findBlk(idx2) : null;' +
    'return { n0: n0, n1: n1, idx2: idx2, stillActive: NM.live.isActive(),' +
    ' joined: NM.app.getText().indexOf("正文可选") >= 0,' +
    ' caretText: caretBlk ? caretBlk.textContent.slice(0, 8) : "" };' +
    '})()');
  check('实时模式：块首退格并回上一段', merge.n1 === merge.n0 - 1 && merge.stillActive && merge.joined && merge.caretText.indexOf('正文可选') === 0, JSON.stringify(merge));

  /* 5. 菜单快捷键（真实菜单项） */
  await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("正文可选") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var tn = blk.querySelector("p").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, 4);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'return true;' +
    '})()');
  clickMenu('bold');
  await sleep(250);
  const boldSrc = await js('(function () { var b = NM.app.blocks()[NM.live.activeBlockIndex()]; return b ? b.raw.slice(0, 16) : ""; })()');
  check('菜单 ⌘B 加粗（实时模式）', boldSrc.indexOf('**正文可选**') === 0, boldSrc);
  clickMenu('h2');
  await sleep(250);
  const h2Src = await js('(function () { var b = NM.app.blocks()[NM.live.activeBlockIndex()]; return b ? b.raw.slice(0, 18) : ""; })()');
  check('菜单 ⌘2 标题（实时模式）', h2Src.indexOf('## **正文可选**') === 0, h2Src);
  await js('NM.live.commit()');

  /* 5b. 表格：单元格内直接编辑 + 行列增减 + 删除表格 */
  const tbl = await js('(async function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.type === "table"; });' +
    'var started = NM.live.start(i, {});' +
    'var blk = findBlk(i);' +
    'var table = blk.querySelector("table");' +
    'var cell = table.querySelector("tbody tr td");' +
    'var r = document.createRange(); r.selectNodeContents(cell); r.collapse(false);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'document.dispatchEvent(new Event("selectionchange"));' +
    'await new Promise(function (res) { setTimeout(res, 150); });' +
    'var tools = document.querySelector(".table-tools");' +
    'var toolsShown = !!tools && tools.hidden === false;' +
    'var rows0 = table.querySelectorAll("tbody tr").length;' +
    'var cols0 = table.querySelectorAll("thead th").length;' +
    'NM.live.tableOp("row-below");' +
    'var rows1 = table.querySelectorAll("tbody tr").length;' +
    'NM.live.tableOp("col-right");' +
    'var cols1 = table.querySelectorAll("thead th").length;' +
    'var raw = NM.app.blocks()[i].raw;' +
    'var pipeLines = raw.split("\\n").filter(function (l) { return l.trim().charAt(0) === "|"; });' +
    'var srcRows = pipeLines.length;' +
    'var srcCols = pipeLines[0].split("|").length - 2;' +
    'return { started: started, toolsShown: toolsShown, rows0: rows0, rows1: rows1, cols0: cols0, cols1: cols1, srcRows: srcRows, srcCols: srcCols };' +
    '})()');
  check('实时模式：光标在单元格时出现表格工具条', tbl.started && tbl.toolsShown, JSON.stringify(tbl));
  check('实时模式：表格下方插行 / 右侧插列并写回源码', tbl.rows1 === tbl.rows0 + 1 && tbl.cols1 === tbl.cols0 + 1 && tbl.srcRows === tbl.rows0 + 3 && tbl.srcCols === tbl.cols0 + 1, JSON.stringify(tbl));

  const tblDel = await js('(function () {' +
    'var before = document.querySelectorAll("#preview table").length;' +
    'NM.live.tableOp("table-del");' +
    'var after = document.querySelectorAll("#preview table").length;' +
    'NM.live.commit();' +
    'return { before: before, after: after, idle: !NM.live.isActive() };' +
    '})()');
  check('实时模式：删除表格', tblDel.before === 2 && tblDel.after === 1 && tblDel.idle, JSON.stringify(tblDel));

  /* 5c. Esc 撤销本次编辑 */
  const esc = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("imgs/demo.svg") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var host = blk.querySelector("p") || blk;' +
    'host.appendChild(document.createTextNode(" 临时"));' +
    'blk.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var dirty = NM.app.getText().indexOf("临时") >= 0;' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));' +
    'return { i: i, dirty: dirty, undone: NM.app.getText().indexOf("临时") < 0,' +
    ' inactive: !NM.live.isActive(), imgKept: NM.app.getText().indexOf("imgs/demo.svg") >= 0 };' +
    '})()');
  check('实时模式：Esc 撤销本次编辑', esc.dirty && esc.undone && esc.inactive && esc.imgKept, JSON.stringify(esc));

  /* 5d. 公式块：⌥+点击仍然走源码卡片兜底 */
  const card = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("\\\\frac") >= 0; });' +
    'var blk = findBlk(i);' +
    'blk.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, altKey: true }));' +
    'var ta = document.querySelector(".live-card .live-input");' +
    'var hasCard = !!ta;' +
    'var hasTex = !!ta && ta.value.indexOf("frac") >= 0;' +
    'var katexKept = !!document.querySelector(".live-out .katex");' +
    'NM.live.cancel();' +
    'return { i: i, hasCard: hasCard, hasTex: hasTex, katexKept: katexKept,' +
    ' gone: !document.querySelector(".live-card"), restored: !!findBlk(i) };' +
    '})()');
  check('公式块：⌥+点击打开源码卡片兜底', card.hasCard && card.hasTex && card.katexKept && card.gone && card.restored, JSON.stringify(card));

  /* 5e. 块尾/块首回车、列表、引用、Delete 并块、表格键盘操作、鼠标点块 */
  const tail = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("正文可选") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var kind0 = NM.live.activeKind();' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));' +
    'var kind = NM.live.activeKind();' +
    'var temp = document.querySelector("#preview .blk.is-editing:not([data-i])");' +
    'return { kind0: kind0, kind: kind, temp: !!temp, tempText: temp ? temp.textContent : "x" };' +
    '})()');
  check('实时模式：块尾回车开出一个空段落', tail.kind0 === 'block' && tail.kind === 'new' && tail.temp && tail.tempText === '', JSON.stringify(tail));

  const tailType = await js('(function () {' +
    'var temp = document.querySelector("#preview .blk.is-editing:not([data-i])");' +
    'var p = temp.querySelector("p") || temp;' +
    'p.textContent = "";' +
    'p.appendChild(document.createTextNode("新段落内容"));' +
    'temp.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var src = NM.app.getText();' +
    'var kind = NM.live.activeKind();' +
    'var idx = NM.live.activeBlockIndex();' +
    'var blk = idx >= 0 ? document.querySelector("#preview .blk.is-editing[data-i]") : null;' +
    'return { inSrc: src.indexOf("新段落内容") >= 0, clean: src.indexOf("  \\n新段落内容") < 0, kind: kind, idx: idx,' +
    ' editing: !!blk, tempGone: !document.querySelector("#preview .blk.is-editing:not([data-i])") };' +
    '})()');
  check('实时模式：在空段落里输入会写回源码', tailType.inSrc && tailType.clean && tailType.kind === 'block' && tailType.editing && tailType.tempGone, JSON.stringify(tailType));
  await js('NM.live.commit()');

  const head = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +'var count = function () { return NM.app.blocks().filter(function (b) { return !b.hidden; }).length; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("行内：") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var tn = blk.querySelector("p").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 0); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'var n0 = count();' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));' +
    'var n1 = count();' +
    'var kind = NM.live.activeKind();' +
    'var src = NM.app.getText();' +
    'var kept = src.indexOf("行内：") >= 0 && src.indexOf("a^2 + b^2 = c^2") >= 0;' +
    'NM.live.cancel();' +
    'return { kind: kind, n0: n0, n1: n1, kept: kept, idle: !NM.live.isActive() };' +
    '})()');
  check('实时模式：块首回车在前面开空段落且不动源码', head.kind === 'new' && head.n1 === head.n0 && head.kept && head.idle, JSON.stringify(head));

  const listSplit = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("有序列表第一项") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var tn = blk.querySelector("li").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 2); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));' +
    'var src = NM.app.getText();' +
    'return { i: i, active: NM.live.isActive(), split: src.indexOf("1. 有序\\n1. 列表第一项") >= 0 };' +
    '})()');
  check('实时模式：列表项内回车拆成两项', listSplit.active && listSplit.split, JSON.stringify(listSplit));

  const unlist = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("第二项") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var tn = blk.querySelector("li").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 0); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));' +
    'var idx = NM.live.activeBlockIndex();' +
    'var b = idx >= 0 ? NM.app.blocks()[idx] : null;' +
    'return { idx: idx, type: b ? b.type : "", raw: b ? b.raw.slice(0, 20) : "", active: NM.live.isActive() };' +
    '})()');
  check('实时模式：列表项行首退格取消列表标记', unlist.type === 'paragraph' && unlist.raw.indexOf('有序') === 0 && unlist.active, JSON.stringify(unlist));
  await js('NM.live.commit()');

  const quote = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("引用块") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var tn = blk.querySelector("blockquote p").firstChild;' +
    'var r = document.createRange(); r.setStart(tn, 3); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));' +
    'var src = NM.app.getText();' +
    'return { i: i, active: NM.live.isActive(), split: src.indexOf("> 引用块\\n> ：左边") >= 0 };' +
    '})()');
  check('实时模式：引用行内回车拆成两行引用', quote.active && quote.split, JSON.stringify(quote));
  await js('NM.live.commit()');

  const del = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +'var count = function () { return NM.app.blocks().filter(function (b) { return !b.hidden; }).length; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("三、公式") >= 0; });' +
    'NM.live.start(i, { caret: "end" });' +
    'var blk = findBlk(i);' +
    'var h = blk.querySelector("h1,h2,h3,h4,h5,h6");' +
    'var tn = h.lastChild;' +
    'var len = tn && tn.nodeValue ? tn.nodeValue.length : 0;' +
    'var r = document.createRange(); r.setStart(tn, len); r.collapse(true);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'var n0 = count();' +
    'blk.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));' +
    'var n1 = count();' +
    'var src = NM.app.getText();' +
    'return { n0: n0, n1: n1, merged: src.indexOf("三、公式行内：") >= 0, active: NM.live.isActive() };' +
    '})()');
  check('实时模式：块尾 Delete 把下一段并进来', del.n1 === del.n0 - 1 && del.merged && del.active, JSON.stringify(del));
  await js('NM.live.commit()');

  const cellKeys = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.type === "table"; });' +
    'NM.live.start(i, {});' +
    'var blk = findBlk(i);' +
    'var table = blk.querySelector("table");' +
    'var cell = table.querySelector("tbody tr td");' +
    'cell.appendChild(document.createTextNode("★"));' +
    'blk.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var starInSrc = NM.app.getText().indexOf("★") >= 0;' +
    'var r = document.createRange(); r.selectNodeContents(cell); r.collapse(false);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));' +
    'var an = window.getSelection().anchorNode;' +
    'var el = an && an.nodeType === 1 ? an : (an && an.parentElement);' +
    'var nextCell = el && el.closest ? el.closest("td,th") : null;' +
    'var moved = !!nextCell && nextCell !== cell;' +
    'var rows0 = table.querySelectorAll("tbody tr").length;' +
    'var last = table.querySelector("tbody tr:last-child td:last-child");' +
    'var r2 = document.createRange(); r2.selectNodeContents(last); r2.collapse(false);' +
    'sel.removeAllRanges(); sel.addRange(r2);' +
    'last.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));' +
    'var rows1 = table.querySelectorAll("tbody tr").length;' +
    'return { starInSrc: starInSrc, moved: moved, rows0: rows0, rows1: rows1 };' +
    '})()');
  check('实时模式：单元格内直接改 + Tab 移动 + 末格 Tab 加行', cellKeys.starInSrc && cellKeys.moved && cellKeys.rows1 === cellKeys.rows0 + 1, JSON.stringify(cellKeys));
  await js('NM.live.commit()');

  const click = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("引用块") >= 0; });' +
    'var blk = findBlk(i);' +
    'blk.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));' +
    'var editing = blk.getAttribute("contenteditable") === "true";' +
    'var idx = NM.live.activeBlockIndex();' +
    'NM.live.commit();' +
    'return { editing: editing, idx: idx, i: i, idle: !NM.live.isActive() };' +
    '})()');
  check('实时模式：鼠标点块直接进入编辑', click.editing && click.idx === click.i && click.idle, JSON.stringify(click));

  /* 5f. 只点不改不应改动源码（点进去再点走，文档不能变成已修改） */
  const drift = await js('(function () {' +
    'var before = NM.app.getText();' +
    'var dirtyBefore = NM.app.isDirty();' +
    'var n = NM.app.blocks().length;' +
    'var started = 0;' +
    'for (var i = 0; i < n; i++) {' +
    ' var b = NM.app.blocks()[i];' +
    ' if (!b || b.hidden) continue;' +
    ' if (!NM.live.start(i, {})) continue;' +
    ' started++;' +
    ' NM.live.commit();' +
    '}' +
    'var after = NM.app.getText();' +
    'var changed = [];' +
    'if (before !== after) {' +
    ' var a = before.split("\\n"), c = after.split("\\n");' +
    ' for (var k = 0; k < Math.max(a.length, c.length); k++) if (a[k] !== c[k]) changed.push({ line: k, before: a[k], after: c[k] });' +
    '}' +
    'return { same: before === after, started: started, changed: changed.slice(0, 6) };' +
    '})()');
  check('实时模式：逐块点进去再退出不改动源码', drift.same && drift.started >= 15, JSON.stringify(drift));

  /* 5g. 任务清单：改文字写回源码（复选框后的空格不能多出来） */
  const taskEdit = await js('(function () {' +
    'var findBlk = function (i) { return Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0]; };' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.raw.indexOf("主题切换") >= 0; });' +
    'NM.live.start(i, {});' +
    'var blk = findBlk(i);' +
    'var li = blk.querySelectorAll("li")[0];' +
    'var tn = li.lastChild;' +
    'tn.nodeValue = tn.nodeValue + "！";' +
    'blk.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var raw = NM.app.blocks()[i].raw;' +
    'NM.live.commit();' +
    'return { raw: raw.slice(0, 48), ok: raw.indexOf("- [x] 主题切换！") >= 0, dbl: raw.indexOf("- [x]  主题切换") >= 0 };' +
    '})()');
  check('实时模式：任务清单改文字写回源码', taskEdit.ok && !taskEdit.dbl, taskEdit.raw);

  /* 6. 模式切换 */
  await js('NM.app.setMode("split")');
  await sleep(400);
  const splitState = await js('({ mode: NM.app.mode(), synced: NM.editor.getValue() === NM.app.getText(), editorW: document.getElementById("pane-editor").offsetWidth, previewW: document.getElementById("pane-preview").offsetWidth })');
  check('分栏模式：源码与预览一致', splitState.mode === 'split' && splitState.synced && splitState.editorW > 200 && splitState.previewW > 200, JSON.stringify(splitState));
  await shot('02-split-neon.png');

  await js('NM.app.setMode("source")');
  await sleep(300);
  const srcState = await js('({ mode: NM.app.mode(), previewHidden: document.getElementById("pane-preview").offsetWidth === 0 })');
  check('源码模式', srcState.mode === 'source' && srcState.previewHidden, JSON.stringify(srcState));
  await shot('03-source-neon.png');

  /* 7. 源码模式命令 */
  const demoText = '# 标题\n\n第一段文字\n';
  await js('(function () { var cm = NM.editor.getCm(); cm.setValue(' + JSON.stringify(demoText) + '); cm.setSelection({ line: 2, ch: 0 }, { line: 2, ch: 2 }); return true; })()');
  clickMenu('bold');
  await sleep(200);
  clickMenu('h3');
  await sleep(200);
  clickMenu('ul');
  await sleep(250);
  const srcText = await js('NM.editor.getValue()');
  check('源码模式：⌘B / ⌘3 / ⌘⇧U', srcText === '# 标题\n\n- ### **第一**段文字\n', JSON.stringify(srcText));
  await js('(function () { var cm = NM.editor.getCm(); cm.setCursor({ line: 0, ch: 0 }); return true; })()');
  clickMenu('h2');
  await sleep(220);
  const t1 = await js('NM.editor.getValue()');
  clickMenu('h2');
  await sleep(220);
  const t2 = await js('NM.editor.getValue()');
  check('源码模式：⌘2 设标题、再按取消', t1.split('\n')[0] === '## 标题' && t2.split('\n')[0] === '标题', JSON.stringify([t1, t2]));

  /* 还原演示文档：第 7 步把全文覆盖成了 3 行短文档，后面的贴图 / 勾选 / 复制代码都依赖完整文档 */
  const demoSrc = fs.readFileSync(path.join(ROOT, 'sample', 'demo.md'), 'utf8');
  await js('NM.app.loadDoc(' + JSON.stringify({ path: DOC, content: demoSrc }) + ')');
  await sleep(300);

  await js('NM.app.setMode("live")');
  await sleep(250);

  /* 8. 主题 */
  for (const t of ['neon', 'aurora', 'paper', 'midnight']) {
    await js('NM.app.setTheme("' + t + '")');
    await sleep(350);
    await shot('theme-' + t + '.png');
  }
  const themeAttr = await js('document.documentElement.getAttribute("data-theme")');
  check('主题切换', themeAttr === 'midnight', themeAttr);
  await js('NM.app.setTheme("neon")');

  /* 9. 字体 */
  const fontOk = [];
  for (const f of ['songti', 'kaiti', 'yuanti', 'wawati']) {
    await js('NM.app.setFont("' + f + '")');
    await sleep(300);
    const fam = await js('getComputedStyle(document.getElementById("preview")).fontFamily');
    fontOk.push(f + ':' + fam.split(',')[0].replace(/"/g, ''));
    await shot('font-' + f + '.png');
  }
  check('字体切换', fontOk.length === 4 && fontOk.every((s) => s.split(':')[1].length > 0), fontOk.join(' | '));
  await js('NM.app.setFont("pingfang")');

  /* 10. 贴图：真实剪贴板 + 真实粘贴命令 */
  const pngDataUrl = await js('(function () {' +
    'var c = document.createElement("canvas"); c.width = 240; c.height = 120; var g = c.getContext("2d");' +
    'var grd = g.createLinearGradient(0, 0, 240, 120); grd.addColorStop(0, "#00e5ff"); grd.addColorStop(1, "#ff3df0");' +
    'g.fillStyle = grd; g.fillRect(0, 0, 240, 120); g.fillStyle = "#060a16"; g.font = "bold 30px sans-serif"; g.fillText("PASTE", 62, 72);' +
    'return c.toDataURL("image/png");' +
    '})()');
  const pngBuf = Buffer.from(pngDataUrl.split(',')[1], 'base64');
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([pngBuf], { type: 'image/png' }) })]);
  const clipImg = await js('window.neon.clipboardImage()');
  check('主进程读取剪贴板图片（兜底通道）', typeof clipImg === 'string' && clipImg.indexOf('data:image/') === 0, clipImg ? clipImg.slice(0, 28) : String(clipImg));
  await js('(function () { NM.app.setMode("source"); var cm = NM.editor.getCm(); var l = cm.lastLine(); cm.setCursor({ line: l, ch: cm.getLine(l).length }); NM.editor.focus(); return true; })()');
  await sleep(200);
  win.webContents.paste();
  const pasted = await waitFor(() => {
    const files = fs.readdirSync(path.join(DOCS, 'imgs')).filter((f) => /^img-.*\.png$/.test(f));
    return files.length ? files : null;
  }, 5000, 100);
  const srcHasImg = await js('NM.app.getText()');
  check('贴图：⌘V 写入 imgs/ 并插入相对路径', !!pasted && /!\[[^\]]*\]\(imgs\/img-[^)]+\.png\)/.test(srcHasImg), pasted ? pasted.join(',') : '未落盘');

  /* 11. 拖放图片 */
  await js('NM.app.setMode("live")');
  await sleep(250);
  await js('(async function () {' +
    'var c = document.createElement("canvas"); c.width = 120; c.height = 80; var g = c.getContext("2d"); g.fillStyle = "#b6ff3c"; g.fillRect(0, 0, 120, 80);' +
    'var blob = await new Promise(function (r) { c.toBlob(r, "image/png"); });' +
    'var file = new File([blob], "dropped.png", { type: "image/png" });' +
    'var dt = new DataTransfer(); dt.items.add(file);' +
    'document.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));' +
    'return true;' +
    '})()');
  const dropped = await waitFor(() => fs.existsSync(path.join(DOCS, 'imgs', 'dropped.png')), 5000, 100);
  check('拖放图片落盘', !!dropped);
  const imgRendered = await waitFor(() => js('(function () { var imgs = Array.prototype.slice.call(document.querySelectorAll("#preview img")).filter(function (i) { return i.src.indexOf("imgs/") >= 0; }); return imgs.length >= 2 && imgs.every(function (i) { return i.complete && i.naturalWidth > 0; }) ? imgs.length : false; })()'), 5000, 150);
  check('贴图后预览能显示', !!imgRendered, imgRendered ? imgRendered + ' 张' : '未加载');
  await sleep(300);
  await shot('04-pasted-images.png');

  /* 12. 任务勾选 */
  const task = await js('(function () {' +
    'var cb = document.querySelector("#preview .task-cb:not(:checked)"); if (!cb) return { ok: false };' +
    'var before = NM.app.getText(); cb.click();' +
    'return { ok: true, changed: NM.app.getText() !== before, checked: document.querySelectorAll("#preview .task-cb:checked").length };' +
    '})()');
  check('点击复选框写回源码', task.ok && task.changed && task.checked === 3, JSON.stringify(task));

  /* 13. 复制代码 */
  await js('document.querySelector("#preview .code-copy").click()');
  await sleep(400);
  const clipText = await clipboard.readText();
  check('代码块复制按钮', clipText.indexOf('themes') >= 0, clipText.slice(0, 40).replace(/\n/g, ' '));

  /* 14. 大纲跳转 */
  await js('document.getElementById("pane-preview").scrollTo(0, 0)');
  await sleep(200);
  const before = await js('document.getElementById("pane-preview").scrollTop');
  await js('(function () { var items = document.querySelectorAll("#outline .ol-item"); items[items.length - 1].click(); return true; })()');
  await sleep(700);
  const after = await js('document.getElementById("pane-preview").scrollTop');
  check('大纲跳转滚动', after > before, before + ' -> ' + after);
  await js('document.getElementById("pane-preview").scrollTo(0, 0)');

  /* 15. 快捷键速查 */
  await js('NM.ui.toggleHelp(true)');
  await sleep(300);
  await shot('05-help.png');
  await js('NM.ui.toggleHelp(false)');

  /* 16. 保存 */
  const saved = await js('NM.app.save({})');
  await sleep(300);
  const onDisk = fs.readFileSync(DOC, 'utf8');
  const mem = await js('NM.app.getText()');
  check('保存到磁盘', !!saved && !fs.existsSync(DOC) === false && onDisk === mem && !(await js('NM.app.isDirty()')), '磁盘 ' + onDisk.length + ' 字节');

  /* 17. 控制台 */
  const errors = logs.filter((l) => l.error);
  check('无控制台报错', errors.length === 0, errors.slice(0, 6).map((e) => e.message).join(' | '));

  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ results: results, console: logs }, null, 2), 'utf8');
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' 通过，截图在 ' + OUT);
  win.destroy();
  app.exit(failed.length ? 1 : 0);
}

app.whenReady().then(() => {
  run().catch((err) => {
    console.error('自测异常：', err);
    console.error('控制台记录：', JSON.stringify(logs.slice(-20)));
    try { main.getWindow() && main.getWindow().destroy(); } catch (e) { /* 忽略 */ }
    app.exit(1);
  });
});
