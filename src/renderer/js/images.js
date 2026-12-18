(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const U = NM.util;
  let busy = false;

  const IMG_RE = /\.(png|jpe?g|gif|webp|bmp|svg|tiff?)$/i;
  const MD_RE = /\.(md|markdown|mdown|mkd|txt)$/i;

  function altOf(name) {
    const base = String(name || '').replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    if (!base || /^image$/i.test(base) || /^img-\d{8}-\d{6}(-\d+)?$/i.test(base)) return '';
    return base;
  }

  function insertMarkdown(md) {
    if (NM.app.mode() === 'live') {
      if (NM.live.insertText(md)) return true;
      const text = NM.app.getText();
      NM.live.startNew(text.trimEnd().length, md);
      NM.live.commit();
      return true;
    }
    NM.editor.insert(md);
    return true;
  }

  async function ensureSaved() {
    if (NM.app.path()) return true;
    U.toast('请先保存文档，图片会存到文档同目录的 imgs 文件夹', 'warn', 3200);
    return await NM.app.save({ saveAs: true, silent: true });
  }

  async function saveAndInsert(payload, alt) {
    if (busy) return;
    busy = true;
    try {
      const ok = await ensureSaved();
      if (!ok) return;
      const res = await window.neon.saveImage(Object.assign({ docPath: NM.app.path() }, payload));
      insertMarkdown('![' + (alt || '') + '](' + res.relPath + ')');
      U.toast('图片已保存到 ' + res.relPath);
    } catch (err) {
      U.toast('图片保存失败：' + ((err && err.message) || err), 'warn', 3600);
    } finally {
      busy = false;
    }
  }

  async function fileToPayload(file) {
    if (file.path) return { name: file.name, srcPath: file.path };
    const dataUrl = await U.readFileAsDataURL(file);
    return { name: file.name || 'img-' + U.stamp() + '.png', dataUrl: dataUrl };
  }

  function pickImageFile(dt) {
    const items = dt.items ? Array.from(dt.items) : [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'file' && /^image\//i.test(it.type)) {
        const f = it.getAsFile();
        if (f) return f;
      }
    }
    const files = dt.files ? Array.from(dt.files) : [];
    for (let i = 0; i < files.length; i++) {
      if (/^image\//i.test(files[i].type) || IMG_RE.test(files[i].name)) return files[i];
    }
    return null;
  }

  async function handlePaste(e) {
    const dt = e.clipboardData;
    if (!dt) return;
    const file = pickImageFile(dt);
    if (file) {
      e.preventDefault();
      e.stopPropagation();
      const payload = await fileToPayload(file);
      if (!payload.name || /^image\.(png|jpe?g|gif|webp)$/i.test(payload.name)) payload.name = 'img-' + U.stamp() + '.png';
      await saveAndInsert(payload, altOf(payload.name));
      return;
    }
    const types = dt.types ? Array.from(dt.types) : [];
    const items = dt.items ? Array.from(dt.items) : [];
    if (types.indexOf('text/plain') >= 0 || types.indexOf('text/html') >= 0 || types.indexOf('text/uri-list') >= 0) return;
    if (items.length) return;
    e.preventDefault();
    e.stopPropagation();
    const dataUrl = await window.neon.clipboardImage();
    if (!dataUrl) return;
    await saveAndInsert({ name: 'img-' + U.stamp() + '.png', dataUrl: dataUrl }, '');
  }

  async function handleDrop(e) {
    const dt = e.dataTransfer;
    if (!dt) return;
    const files = dt.files && dt.files.length ? Array.from(dt.files) : [];
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (MD_RE.test(f.name) && f.path) {
        await NM.app.openPath(f.path);
        return;
      }
    }
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (/^image\//i.test(f.type) || IMG_RE.test(f.name)) {
        const payload = await fileToPayload(f);
        await saveAndInsert(payload, altOf(payload.name));
      }
    }
  }

  async function pickAndInsert() {
    const r = await window.neon.pickImage();
    if (!r) return;
    await saveAndInsert({ name: r.name, srcPath: r.path }, altOf(r.name));
  }

  function init() {
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('dragover', function (e) {
      const dt = e.dataTransfer;
      if (dt && Array.from(dt.types || []).indexOf('Files') >= 0) e.preventDefault();
    });
    document.addEventListener('drop', handleDrop, true);
  }

  NM.images = {
    init: init,
    pickAndInsert: pickAndInsert,
    saveAndInsert: saveAndInsert,
    insertMarkdown: insertMarkdown
  };
})();
