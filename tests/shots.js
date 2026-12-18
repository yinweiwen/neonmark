'use strict';
/* 生成 README 用的干净截图：打开 sample/demo.md，不做任何编辑，只切换模式 / 主题 / 字体后截图。
 * 运行：npm run shots   （产物在 docs/screenshots/，宽度统一缩到 1600） */
process.env.NEONMARK_SMOKE = '1';

const { app } = require('electron');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const DOCS = path.join('/tmp', 'neonmark-shots-' + process.pid);
const DOC = path.join(DOCS, 'demo.md');
const WIDTH = 1600;

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(DOCS, 'imgs'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'sample', 'demo.md'), DOC);
fs.copyFileSync(path.join(ROOT, 'sample', 'imgs', 'demo.svg'), path.join(DOCS, 'imgs', 'demo.svg'));
process.env.NEONMARK_SMOKE_FILE = DOC;

const main = require('../src/main.js');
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

async function run() {
  const win = await waitFor(() => main.getWindow(), 15000, 100);
  if (!win) { console.error('窗口未创建'); app.exit(1); return; }
  win.setSize(1440, 920);
  win.webContents.setBackgroundThrottling(false);
  win.show();

  const js = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => {
    await js('new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { r(true); }); }); })');
    await sleep(300);
    const img = await win.webContents.capturePage();
    const size = img.getSize();
    const small = img.resize({ width: WIDTH, height: Math.round(WIDTH * size.height / size.width), quality: 'best' });
    fs.writeFileSync(path.join(OUT, name), small.toPNG());
    console.log('  ' + name);
  };

  const ready = await waitFor(() => js('window.NM && NM.app && NM.app.ready === true && NM.app.path() !== null'), 25000, 150);
  if (!ready) { console.error('应用未就绪'); app.exit(1); return; }

  await sleep(500);
  await shot('live.png');

  /* 直接编辑状态：进入表格块编辑，光标落在单元格里 → 浮动工具条 */
  await js('(function () {' +
    'var bs = NM.app.blocks();' +
    'var i = bs.findIndex(function (b) { return b.type === "table"; });' +
    'NM.live.start(i, {});' +
    'var blk = Array.prototype.filter.call(document.querySelectorAll(".blk"), function (e) { return +e.dataset.i === i; })[0];' +
    'blk.scrollIntoView({ block: "center" });' +
    'var cell = blk.querySelector("tbody tr td");' +
    'var r = document.createRange(); r.selectNodeContents(cell); r.collapse(false);' +
    'var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);' +
    'document.dispatchEvent(new Event("selectionchange"));' +
    'return true;' +
    '})()');
  await sleep(500);
  await shot('editing.png');
  await js('NM.live.commit()');
  await js('document.getElementById("pane-preview").scrollTo(0, 0)');
  await sleep(300);

  await js('NM.app.setMode("split")');
  await sleep(600);
  await shot('split.png');

  await js('NM.app.setMode("source")');
  await sleep(500);
  await shot('source.png');

  await js('NM.app.setMode("live")');
  await sleep(400);
  await js('NM.ui.toggleHelp(true)');
  await sleep(400);
  await shot('shortcuts.png');
  await js('NM.ui.toggleHelp(false)');

  for (const t of ['aurora', 'paper', 'midnight']) {
    await js('NM.app.setTheme("' + t + '")');
    await sleep(400);
    await shot('theme-' + t + '.png');
  }
  await js('NM.app.setTheme("neon")');

  for (const f of ['kaiti', 'wawati']) {
    await js('NM.app.setFont("' + f + '")');
    await sleep(350);
    await shot('font-' + f + '.png');
  }
  await js('NM.app.setFont("pingfang")');

  console.log('截图已生成：' + OUT);
  win.destroy();
  app.exit(0);
}

app.whenReady().then(() => {
  run().catch((err) => {
    console.error('截图失败：', err);
    try { main.getWindow() && main.getWindow().destroy(); } catch (e) { /* 忽略 */ }
    app.exit(1);
  });
});
