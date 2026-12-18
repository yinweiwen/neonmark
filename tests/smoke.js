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

  /* 3. 实时编辑 */
  const live = await js('(async function () {' +
    'var bs = NM.app.blocks(); var i = bs.findIndex(function (b) { return b.type === "paragraph"; });' +
    'NM.live.start(i);' +
    'var ta = document.querySelector(".live-card .live-input");' +
    'if (!ta) return { ok: false };' +
    'var before = NM.app.getText();' +
    'ta.value = ta.value + " 【实时编辑】";' +
    'ta.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var mid = NM.app.getText();' +
    'await new Promise(function (r) { setTimeout(r, 220); });' +
    'var outHas = document.querySelector(".live-out").textContent.indexOf("【实时编辑】") >= 0;' +
    'NM.live.commit();' +
    'return { ok: true, srcChanged: mid !== before && mid.indexOf("【实时编辑】") > 0, livePreview: outHas,' +
    ' cardGone: !document.querySelector(".live-card"),' +
    ' domHas: document.getElementById("preview").textContent.indexOf("【实时编辑】") > 0,' +
    ' dirty: NM.app.isDirty() };' +
    '})()');
  check('实时模式：点段落进入编辑并写回源码', live.ok && live.srcChanged && live.cardGone && live.domHas, JSON.stringify(live));
  check('实时模式：编辑时下方即时预览', live.livePreview);

  /* 4. 回车换段 */
  const split = await js('(function () {' +
    'var bs = NM.app.blocks(); var i = bs.findIndex(function (b) { return b.type === "paragraph"; });' +
    'NM.live.start(i);' +
    'var ta = document.querySelector(".live-card .live-input");' +
    'ta.setSelectionRange(ta.value.length, ta.value.length);' +
    'ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));' +
    'var ta2 = document.querySelector(".live-card .live-input");' +
    'var newCard = !!ta2 && ta2.value === "";' +
    'ta2.value = "新段落内容";' +
    'ta2.dispatchEvent(new Event("input", { bubbles: true }));' +
    'var beforeCommit = NM.app.getText().indexOf("新段落内容") < 0;' +
    'NM.live.commit();' +
    'return { newCard: newCard, beforeCommit: beforeCommit, after: NM.app.getText().indexOf("新段落内容") > 0, noCard: !document.querySelector(".live-card") };' +
    '})()');
  check('实时模式：回车新建段落', split.newCard && split.beforeCommit && split.after && split.noCard, JSON.stringify(split));

  /* 5. 菜单快捷键（真实菜单项） */
  await js('(function () {' +
    'var bs = NM.app.blocks(); var i = bs.findIndex(function (b) { return b.type === "paragraph"; });' +
    'NM.live.start(i); var ta = document.querySelector(".live-card .live-input"); ta.setSelectionRange(0, 4); return true;' +
    '})()');
  clickMenu('bold');
  await sleep(250);
  const boldVal = await js('document.querySelector(".live-card .live-input").value.slice(0, 10)');
  check('菜单 ⌘B 加粗（实时模式）', boldVal.indexOf('**') === 0, boldVal);
  clickMenu('h2');
  await sleep(250);
  const h2Val = await js('document.querySelector(".live-card .live-input").value.slice(0, 14)');
  check('菜单 ⌘2 标题（实时模式）', h2Val.indexOf('## ') === 0, h2Val);
  await js('NM.live.commit()');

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
