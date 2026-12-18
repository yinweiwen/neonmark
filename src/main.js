/* NeonMark 主进程：窗口、菜单、文件读写、图片落盘。 */
'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell, clipboard } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const OPTIONS = require('./shared/options.js');

const APP_NAME = 'NeonMark';
const SMOKE = process.env.NEONMARK_SMOKE === '1';

if (SMOKE) {
  const tmp = path.join(os.tmpdir(), 'neonmark-smoke-' + process.pid);
  app.setPath('userData', tmp);
  app.setPath('sessionData', tmp);
}
app.setName(APP_NAME);

let win = null;
let forceClose = false;
let pendingOpen = null;
let zoomLevel = 0;
const doc = { path: null, dirty: false };

/* ------------------------------ 最近使用 ------------------------------ */

function recentFile() {
  return path.join(app.getPath('userData'), 'recent.json');
}

function loadRecent() {
  try {
    const arr = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    if (!Array.isArray(arr)) return [];
    return arr.filter((p) => typeof p === 'string' && fs.existsSync(p)).slice(0, 12);
  } catch (e) {
    return [];
  }
}

function addRecent(p) {
  const arr = loadRecent().filter((x) => x !== p);
  arr.unshift(p);
  try {
    fs.writeFileSync(recentFile(), JSON.stringify(arr.slice(0, 12)), 'utf8');
  } catch (e) {
    /* 忽略 */
  }
  rebuildMenu();
}

/* ------------------------------ 窗口 ------------------------------ */

function send(cmd, arg) {
  if (win && !win.isDestroyed()) win.webContents.send('menu', cmd, arg);
}

function updateTitle() {
  if (!win || win.isDestroyed()) return;
  const name = doc.path ? path.basename(doc.path) : '未命名';
  win.setTitle((doc.dirty ? '● ' : '') + name + ' — ' + APP_NAME);
  if (typeof win.setDocumentEdited === 'function') win.setDocumentEdited(!!doc.dirty);
  if (doc.path && typeof win.setRepresentedFilename === 'function') win.setRepresentedFilename(doc.path);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 880,
    minHeight: 560,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 17 },
    backgroundColor: '#060a16',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
    if (pendingOpen) {
      send('open-path', pendingOpen);
      pendingOpen = null;
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (e, url) => {
    const ok = url.startsWith('file://') && url.includes('/renderer/index.html');
    if (!ok) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  win.on('close', async (e) => {
    if (forceClose || !doc.dirty) return;
    e.preventDefault();
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      message: '文档有未保存的修改',
      detail: doc.path ? path.basename(doc.path) : '未命名文档',
      buttons: ['保存', '不保存', '取消'],
      cancelId: 2,
      defaultId: 0,
      noLink: true
    });
    if (response === 0) send('save-then-close');
    else if (response === 1) {
      forceClose = true;
      win.close();
    }
  });

  win.on('closed', () => {
    win = null;
  });
}

/* ------------------------------ 菜单 ------------------------------ */

function buildMenu() {
  const recent = loadRecent();
  const recentSubmenu = recent.length
    ? recent.map((p) => ({ label: p, click: () => send('open-recent', p) })).concat([
        { type: 'separator' },
        {
          label: '清除最近使用',
          click: () => {
            try {
              fs.writeFileSync(recentFile(), '[]', 'utf8');
            } catch (e) {
              /* 忽略 */
            }
            rebuildMenu();
          }
        }
      ])
    : [{ label: '（无）', enabled: false }];

  const cmd = (id, label, accelerator, name, arg) => ({
    id,
    label,
    accelerator,
    click: () => send(name, arg)
  });

  const template = [
    {
      label: APP_NAME,
      submenu: [
        { role: 'about', label: '关于 ' + APP_NAME },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 ' + APP_NAME },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '显示全部' },
        { type: 'separator' },
        { role: 'quit', label: '退出 ' + APP_NAME }
      ]
    },
    {
      label: '文件',
      submenu: [
        cmd('new', '新建', 'CommandOrControl+N', 'new'),
        cmd('open', '打开…', 'CommandOrControl+O', 'open'),
        { label: '打开最近使用', submenu: recentSubmenu },
        { type: 'separator' },
        cmd('save', '保存', 'CommandOrControl+S', 'save'),
        cmd('save-as', '另存为…', 'CommandOrControl+Shift+S', 'save-as'),
        { type: 'separator' },
        cmd('reveal', '在访达中显示', undefined, 'reveal'),
        { type: 'separator' },
        { role: 'close', label: '关闭窗口' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'pasteAndMatchStyle', label: '粘贴为纯文本' },
        { role: 'selectAll', label: '全选' },
        { type: 'separator' },
        cmd('find', '查找…', 'CommandOrControl+F', 'find')
      ]
    },
    {
      label: '格式',
      submenu: [
        {
          label: '标题',
          submenu: [1, 2, 3, 4, 5, 6]
            .map((n) => cmd('h' + n, '标题 ' + n, 'CommandOrControl+' + n, 'heading', n))
            .concat([{ type: 'separator' }, cmd('p', '正文', 'CommandOrControl+0', 'heading', 0)])
        },
        { type: 'separator' },
        cmd('bold', '加粗', 'CommandOrControl+B', 'bold'),
        cmd('italic', '斜体', 'CommandOrControl+I', 'italic'),
        cmd('underline', '下划线', 'CommandOrControl+U', 'underline'),
        cmd('strike', '删除线', 'CommandOrControl+Shift+X', 'strike'),
        cmd('code', '行内代码', 'CommandOrControl+E', 'inline-code'),
        cmd('codeblock', '代码块', 'CommandOrControl+Shift+K', 'code-block'),
        { type: 'separator' },
        cmd('link', '链接', 'CommandOrControl+K', 'link'),
        cmd('image', '图片…', 'CommandOrControl+Shift+I', 'image'),
        cmd('table', '表格', 'CommandOrControl+Shift+T', 'table'),
        cmd('hr', '水平分割线', 'CommandOrControl+Shift+H', 'hr'),
        { type: 'separator' },
        cmd('quote', '引用', 'CommandOrControl+Shift+Q', 'quote'),
        cmd('ul', '无序列表', 'CommandOrControl+Shift+U', 'ul'),
        cmd('ol', '有序列表', 'CommandOrControl+Shift+O', 'ol'),
        cmd('task', '任务列表', 'CommandOrControl+Shift+L', 'task'),
        { type: 'separator' },
        cmd('indent', '增加缩进', 'CommandOrControl+]', 'indent'),
        cmd('outdent', '减少缩进', 'CommandOrControl+[', 'outdent')
      ]
    },
    {
      label: '视图',
      submenu: [
        cmd('mode-live', '实时编辑模式', 'CommandOrControl+Alt+1', 'mode', 'live'),
        cmd('mode-split', '分栏模式', 'CommandOrControl+Alt+2', 'mode', 'split'),
        cmd('mode-source', '源码模式', 'CommandOrControl+Alt+3', 'mode', 'source'),
        cmd('toggle-source', '切换源码 / 实时', 'CommandOrControl+/', 'toggle-source'),
        { type: 'separator' },
        {
          label: '主题',
          submenu: OPTIONS.themes
            .map((t) => cmd('theme-' + t.id, t.name, undefined, 'theme', t.id))
            .concat([{ type: 'separator' }, cmd('theme-next', '下一个主题', 'CommandOrControl+Alt+T', 'theme-next')])
        },
        {
          label: '字体',
          submenu: OPTIONS.fonts
            .map((f) => cmd('font-' + f.id, f.name, undefined, 'font', f.id))
            .concat([{ type: 'separator' }, cmd('font-next', '下一个字体', 'CommandOrControl+Alt+F', 'font-next')])
        },
        cmd('font-up', '增大字号', 'CommandOrControl+=', 'font-size', 1),
        cmd('font-down', '减小字号', 'CommandOrControl+-', 'font-size', -1),
        cmd('font-reset', '默认字号', 'CommandOrControl+Alt+0', 'font-size', 0),
        { type: 'separator' },
        cmd('outline', '显示 / 隐藏大纲', 'CommandOrControl+Alt+O', 'toggle-outline'),
        cmd('focus', '专注模式', 'CommandOrControl+Shift+F', 'toggle-focus'),
        { type: 'separator' },
        cmd('zoom-in', '放大界面', 'CommandOrControl+Shift+=', 'zoom', 1),
        cmd('zoom-out', '缩小界面', 'CommandOrControl+Shift+-', 'zoom', -1),
        cmd('zoom-reset', '实际大小', 'CommandOrControl+Shift+0', 'zoom', 0),
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { role: 'front', label: '前置全部窗口' }
      ]
    },
    {
      label: '帮助',
      submenu: [cmd('help', '快捷键速查', 'CommandOrControl+Shift+/', 'help')]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function rebuildMenu() {
  if (app.isReady()) buildMenu();
}

/* ------------------------------ 文件 ------------------------------ */

function readDoc(p) {
  const content = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  addRecent(p);
  return { path: p, content };
}

function sanitizeImageName(name) {
  let base = path.basename(String(name || '')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  if (!base || base === '.' || base === '..') base = 'image.png';
  if (!/\.[A-Za-z0-9]{2,5}$/.test(base)) base += '.png';
  return base.slice(0, 80);
}

/* ------------------------------ IPC ------------------------------ */

ipcMain.handle('neon:open-dialog', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '打开 Markdown',
    properties: ['openFile'],
    filters: [
      { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return readDoc(r.filePaths[0]);
});

ipcMain.handle('neon:open-path', async (_e, p) => readDoc(p));

ipcMain.handle('neon:save', async (_e, { path: p, content, saveAs }) => {
  let target = p;
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win, {
      title: '保存',
      defaultPath: target || path.join(app.getPath('documents'), '未命名.md'),
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false };
    target = r.filePath;
    if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(target)) target += '.md';
  }
  fs.writeFileSync(target, content, 'utf8');
  addRecent(target);
  return { ok: true, path: target };
});

ipcMain.handle('neon:save-image', async (_e, { docPath, name, dataUrl, srcPath }) => {
  if (!docPath) throw new Error('文档尚未保存');
  const dir = path.join(path.dirname(docPath), 'imgs');
  await fsp.mkdir(dir, { recursive: true });
  const base = sanitizeImageName(name);
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  let target = path.join(dir, base);
  let n = 1;
  while (fs.existsSync(target)) target = path.join(dir, stem + '-' + ++n + ext);
  if (srcPath) {
    await fsp.copyFile(srcPath, target);
  } else {
    const m = /^data:([^;]+);base64,([\s\S]*)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('图片数据无效');
    await fsp.writeFile(target, Buffer.from(m[2], 'base64'));
  }
  return { relPath: 'imgs/' + path.basename(target), absPath: target };
});

ipcMain.handle('neon:pick-image', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择图片',
    properties: ['openFile'],
    filters: [
      { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'tiff'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return { path: r.filePaths[0], name: path.basename(r.filePaths[0]) };
});

ipcMain.handle('neon:clipboard-image', async () => {
  // Electron 45 起剪贴板为异步 API：read() 返回 ClipboardItem[]，按 MIME 取 Blob
  try {
    const items = await clipboard.read();
    for (const item of items) {
      const type = (item.types || []).find((t) => /^image\//i.test(t));
      if (!type) continue;
      const blob = await item.getType(type);
      const buf = Buffer.from(await blob.arrayBuffer());
      return 'data:' + type + ';base64,' + buf.toString('base64');
    }
  } catch (e) {
    /* 剪贴板里没有图片 */
  }
  return null;
});

ipcMain.handle('neon:copy-text', async (_e, text) => {
  // 复制走主进程：渲染层 navigator.clipboard 在窗口失焦 / 无焦点时会被拒绝
  try {
    const r = clipboard.writeText(String(text == null ? '' : text));
    if (r && typeof r.then === 'function') await r;
    return true;
  } catch (e) {
    return false;
  }
});

ipcMain.handle('neon:confirm', async (_e, { message, detail, buttons, cancelId }) => {
  const list = Array.isArray(buttons) && buttons.length ? buttons : ['确定', '取消'];
  const r = await dialog.showMessageBox(win, {
    type: 'question',
    message: String(message || ''),
    detail: detail ? String(detail) : undefined,
    buttons: list,
    cancelId: typeof cancelId === 'number' ? cancelId : list.length - 1,
    defaultId: 0,
    noLink: true
  });
  return r.response;
});

ipcMain.on('neon:set-meta', (_e, meta) => {
  if (!meta) return;
  if (typeof meta.dirty === 'boolean') doc.dirty = meta.dirty;
  if (meta.path !== undefined) doc.path = meta.path;
  updateTitle();
});

ipcMain.on('neon:close-window', () => {
  forceClose = true;
  if (win && !win.isDestroyed()) win.close();
});

ipcMain.handle('neon:zoom', (_e, delta) => {
  if (!win || win.isDestroyed()) return zoomLevel;
  if (delta === 0) zoomLevel = 0;
  else zoomLevel = Math.max(-4, Math.min(5, zoomLevel + (delta > 0 ? 0.5 : -0.5)));
  win.webContents.setZoomLevel(zoomLevel);
  return zoomLevel;
});

ipcMain.on('neon:reveal', (_e, p) => {
  const target = p || doc.path;
  if (target) shell.showItemInFolder(target);
});

ipcMain.handle('neon:recent', () => loadRecent());
ipcMain.handle('neon:app-info', () => ({ name: APP_NAME, version: app.getVersion(), electron: process.versions.electron }));

/* ------------------------------ 生命周期 ------------------------------ */

app.on('open-file', (e, p) => {
  e.preventDefault();
  if (win && !win.isDestroyed()) send('open-path', p);
  else pendingOpen = p;
});

function cliFile() {
  if (SMOKE) return process.env.NEONMARK_SMOKE_FILE || null;
  const args = process.argv.slice(1);
  for (let i = args.length - 1; i >= 0; i--) {
    const a = args[i];
    if (a.startsWith('-')) continue;
    if (/\.(md|markdown|mdown|mkd|txt)$/i.test(a)) return path.resolve(a);
  }
  return null;
}

app.whenReady().then(() => {
  buildMenu();
  pendingOpen = cliFile();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

module.exports = {
  getWindow: () => win,
  send,
  rebuildMenu,
  doc
};
