(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});

  function debounce(fn, ms) {
    let t = 0;
    const wrapped = function () {
      const args = arguments;
      const ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
    wrapped.cancel = function () { clearTimeout(t); };
    return wrapped;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') el.setAttribute('style', v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    if (children != null) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c == null || c === false) return;
        el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return el;
  }

  function toast(msg, kind, ms) {
    const layer = document.getElementById('toasts');
    if (!layer) return;
    const el = h('div', { class: 'toast' + (kind ? ' ' + kind : '') }, [
      h('span', { class: 'toast-dot' }),
      h('span', { text: String(msg) })
    ]);
    layer.appendChild(el);
    while (layer.children.length > 4) layer.removeChild(layer.firstChild);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 220);
    }, ms || 2200);
  }

  function countWords(text) {
    const cjkRe = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g;
    const cjk = (text.match(cjkRe) || []).length;
    const rest = text.replace(cjkRe, ' ');
    const words = (rest.match(/[A-Za-z0-9][A-Za-z0-9'’_-]*/g) || []).length;
    return { cjk: cjk, words: words, total: cjk + words, chars: text.replace(/\s/g, '').length };
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function stamp() {
    const d = new Date();
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
  }

  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      const fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error || new Error('读取文件失败')); };
      fr.readAsDataURL(file);
    });
  }

  function caretFromOffset(text, off) {
    let line = 1;
    let last = 0;
    for (let i = 0; i < off && i < text.length; i++) {
      if (text.charCodeAt(i) === 10) { line++; last = i + 1; }
    }
    return { line: line, col: off - last + 1 };
  }

  NM.util = {
    debounce: debounce,
    esc: esc,
    h: h,
    toast: toast,
    countWords: countWords,
    stamp: stamp,
    readFileAsDataURL: readFileAsDataURL,
    caretFromOffset: caretFromOffset
  };
})();
