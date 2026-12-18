(function () {
  'use strict';
  const NM = (window.NM = window.NM || {});
  const U = NM.util;
  const marked = window.marked;
  const DOMPurify = window.DOMPurify;
  const hljs = window.hljs;
  const katex = window.katex;
  const esc = U.esc;

  let saltCounter = 0;

  /* ---------------- 数学公式抽取（保护公式不被 Markdown 破坏） ---------------- */

  function findRun(src, from, ch, len) {
    let i = from;
    while (i < src.length) {
      if (src[i] === ch) {
        let r = 0;
        while (src[i + r] === ch) r++;
        if (r === len) return i;
        i += r;
      } else {
        i++;
      }
    }
    return -1;
  }

  function findMathClose(src, from, display) {
    if (display) return src.indexOf('$$', from);
    for (let i = from; i < src.length; i++) {
      const c = src[i];
      if (c === '\\') { i++; continue; }
      if (c === '\n' && src[i + 1] === '\n') return -1;
      if (c === '$' && src[i - 1] !== ' ' && src[i - 1] !== '\n' && src[i + 1] !== '$' && !(src[i + 1] >= '0' && src[i + 1] <= '9')) return i;
    }
    return -1;
  }

  function extractMath(src) {
    const marks = [];
    const store = [];
    const salt = (++saltCounter).toString(36);
    let out = '';
    let i = 0;
    let atLineStart = true;
    const n = src.length;
    while (i < n) {
      const ch = src[i];
      if (ch === '`' || ch === '~') {
        let run = 0;
        while (i + run < n && src[i + run] === ch) run++;
        if (atLineStart && run >= 3 && ch === '`') {
          let j = i + run;
          let end = n;
          while (j < n) {
            const nl = src.indexOf('\n', j);
            const lineEnd = nl < 0 ? n : nl;
            const m = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(src.slice(j, lineEnd));
            if (m && m[1][0] === ch && m[1].length >= run) { end = nl < 0 ? n : nl + 1; break; }
            if (nl < 0) { end = n; break; }
            j = nl + 1;
          }
          out += src.slice(i, end);
          i = end;
          atLineStart = i > 0 && src[i - 1] === '\n';
          continue;
        }
        const close = findRun(src, i + run, ch, run);
        if (close >= 0) { out += src.slice(i, close + run); i = close + run; }
        else { out += src.slice(i, i + run); i += run; }
        atLineStart = false;
        continue;
      }
      if (ch === '\\' && i + 1 < n) {
        out += src.slice(i, i + 2);
        i += 2;
        atLineStart = src[i - 1] === '\n';
        continue;
      }
      if (ch === '$') {
        const display = src[i + 1] === '$';
        const delim = display ? 2 : 1;
        const next = src[i + delim];
        if (display || (next !== undefined && next !== ' ' && next !== '\n' && next !== '$')) {
          const close = findMathClose(src, i + delim, display);
          if (close >= 0) {
            const ph = '@@NMATH' + salt + '_' + store.length + '@@';
            marks.push({ p0: out.length, p1: out.length + ph.length, o0: i, o1: close + delim });
            store.push({ tex: src.slice(i + delim, close), display: display });
            out += ph;
            i = close + delim;
            atLineStart = false;
            continue;
          }
        }
      }
      out += ch;
      atLineStart = ch === '\n';
      i++;
    }
    return { prepared: out, marks: marks, store: store, salt: salt };
  }

  function toOrig(marks, p) {
    let shift = 0;
    for (let k = 0; k < marks.length; k++) {
      const m = marks[k];
      if (p >= m.p1) shift += (m.o1 - m.o0) - (m.p1 - m.p0);
      else if (p > m.p0) return m.o0 + (p - m.p0);
      else break;
    }
    return p + shift;
  }

  function restoreMath(html, ex) {
    if (!ex.store.length) return html;
    const re = new RegExp('@@NMATH' + ex.salt + '_(\\d+)@@', 'g');
    return html.replace(re, function (m, idx) {
      const item = ex.store[+idx];
      if (!item) return m;
      try {
        return katex.renderToString(item.tex, {
          displayMode: item.display,
          throwOnError: false,
          output: 'htmlAndMathml',
          strict: 'ignore',
          trust: false
        });
      } catch (e) {
        return '<code class="math-error">' + esc(item.tex) + '</code>';
      }
    });
  }

  /* ---------------- 路径解析 ---------------- */

  function joinPath(dir, rel) {
    const parts = (dir + '/' + rel).split('/');
    const out = [];
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k];
      if (p === '' || p === '.') continue;
      if (p === '..') { out.pop(); continue; }
      out.push(p);
    }
    return '/' + out.join('/');
  }

  function pathToFileUrl(p) {
    return 'file://' + p.split('/').map(encodeURIComponent).join('/');
  }

  function resolveUrl(href, docDir) {
    const h = String(href || '').trim();
    if (!h) return '';
    if (/^(https?:|data:|blob:|file:|mailto:|#)/i.test(h)) return h;
    let decoded = h;
    try { decoded = decodeURI(h); } catch (e) { /* 保留原样 */ }
    if (decoded.charAt(0) === '/') return pathToFileUrl(decoded);
    if (!docDir) return h;
    return pathToFileUrl(joinPath(docDir, decoded));
  }

  /* ---------------- 渲染器 ---------------- */

  function makeRenderer(ctx) {
    const r = new marked.Renderer();
    let taskCount = 0;

    r.code = function (token) {
      const text = token.text || '';
      const lang = String(token.lang || '').trim().split(/\s+/)[0].toLowerCase();
      let body;
      if (lang && hljs && hljs.getLanguage(lang)) {
        try { body = hljs.highlight(text, { language: lang, ignoreIllegals: true }).value; }
        catch (e) { body = esc(text); }
      } else if (!lang && hljs && text.trim()) {
        try { body = hljs.highlightAuto(text).value; }
        catch (e) { body = esc(text); }
      } else {
        body = esc(text);
      }
      return '<div class="code-block"><div class="code-head"><span class="code-dots"><i></i><i></i><i></i></span>' +
        '<span class="code-lang">' + esc(lang || 'text') + '</span>' +
        '<button class="code-copy" type="button" data-copy>复制</button></div>' +
        '<pre><code class="hljs">' + body + '</code></pre></div>';
    };

    r.heading = function (token) {
      const inner = this.parser.parseInline(token.tokens || []);
      const d = token.depth;
      return '<h' + d + ' class="md-h md-h' + d + '">' + inner + '</h' + d + '>';
    };

    r.image = function (token) {
      const src = resolveUrl(token.href, ctx.docDir);
      const title = token.title ? ' title="' + esc(token.title) + '"' : '';
      const cap = token.title ? '<figcaption>' + esc(token.title) + '</figcaption>' : '';
      return '<figure class="md-figure"><img src="' + esc(src) + '" data-raw="' + esc(token.href || '') + '" alt="' + esc(token.text || '') + '"' + title + ' loading="lazy" data-zoom>' + cap + '</figure>';
    };

    r.link = function (token) {
      const inner = this.parser.parseInline(token.tokens || []);
      const href = String(token.href || '');
      const ext = /^(https?:|mailto:)/i.test(href);
      const title = token.title ? ' title="' + esc(token.title) + '"' : '';
      return '<a href="' + esc(href) + '" data-raw="' + esc(href) + '"' + title + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + inner + '</a>';
    };

    const origListitem = r.listitem;
    r.listitem = function (token) {
      let html = origListitem.call(this, token);
      if (token.task) {
        const idx = taskCount++;
        html = html.replace(/<input[^>]*>/, function (m) {
          const checked = /checked/.test(m);
          return '<input type="checkbox" class="task-cb" data-task-idx="' + idx + '"' + (checked ? ' checked' : '') + '>';
        });
        html = html.replace('<li>', '<li class="task-item' + (token.checked ? ' is-done' : '') + '">');
      }
      return html;
    };

    r.table = function (token) {
      const self = this;
      const cell = function (c, tag) {
        const align = c.align ? ' style="text-align:' + esc(c.align) + '"' : '';
        return '<' + tag + align + '>' + self.parser.parseInline(c.tokens || []) + '</' + tag + '>';
      };
      let head = '';
      (token.header || []).forEach(function (c) { head += cell(c, 'th'); });
      let body = '';
      (token.rows || []).forEach(function (row) {
        let tds = '';
        row.forEach(function (c) { tds += cell(c, 'td'); });
        body += '<tr>' + tds + '</tr>';
      });
      return '<div class="table-wrap"><table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
    };

    r.__taskCount = function () { return taskCount; };
    return r;
  }

  /* ---------------- 净化 ---------------- */

  const PURIFY_CFG = {
    ADD_TAGS: ['input', 'semantics'],
    ADD_ATTR: ['target', 'rel', 'data-i', 'data-type', 'data-line', 'data-end-line', 'data-task-idx', 'data-copy', 'data-zoom', 'loading', 'checked', 'disabled', 'type', 'align', 'style', 'class'],
    ALLOW_DATA_ATTR: true,
    ALLOW_ARIA_ATTR: true,
    // 默认规则不含 file:，会把本地图片的 src 整条剥掉；这里显式放行（javascript: 等仍然禁止）
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|file|mailto|tel|callto|sms|cid|xmpp):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i
  };

  function sanitize(html) {
    try { return DOMPurify.sanitize(html, PURIFY_CFG); }
    catch (e) { return esc(html); }
  }

  /* ---------------- 行号索引 ---------------- */

  function makeLineIndex(s) {
    const starts = [0];
    for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) starts.push(i + 1);
    return function (p) {
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= p) lo = mid; else hi = mid - 1;
      }
      return lo;
    };
  }

  /* ---------------- 主渲染 ---------------- */

  function render(src, opts) {
    opts = opts || {};
    const docDir = opts.docDir || '';
    const ex = extractMath(String(src || ''));
    const prepared = ex.prepared;
    const tokens = marked.lexer(prepared, { gfm: true, breaks: false });
    const links = tokens.links || {};
    const lineOf = makeLineIndex(prepared);
    const blocks = [];
    let cursor = 0;

    for (let k = 0; k < tokens.length; k++) {
      const tok = tokens[k];
      const raw = tok.raw || '';
      if (!raw) continue;
      let idx = prepared.indexOf(raw, cursor);
      if (idx < 0) idx = cursor;
      const p0 = idx;
      const p1 = idx + raw.length;
      cursor = p1;
      const o0 = toOrig(ex.marks, p0);
      const o1 = toOrig(ex.marks, p1);
      blocks.push({
        type: tok.type,
        start: o0,
        end: o1,
        raw: String(src || '').slice(o0, o1),
        line: lineOf(p0),
        endLine: lineOf(Math.max(p0, p1 - 1)),
        token: tok,
        hidden: tok.type === 'space' || tok.type === 'def',
        html: ''
      });
    }

    let html = '';
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.hidden) continue;
      const renderer = makeRenderer({ docDir: docDir, blockIndex: i });
      const arr = [b.token];
      arr.links = links;
      let inner;
      try { inner = marked.parser(arr, { gfm: true, renderer: renderer }); }
      catch (e) { inner = '<pre class="math-error">' + esc(String((e && e.message) || e)) + '</pre>'; }
      b.html = inner;
      html += '<div class="blk blk-' + b.type + '" data-i="' + i + '" data-type="' + b.type + '" data-line="' + b.line + '" data-end-line="' + b.endLine + '">' + inner + '</div>';
    }

    return { html: restoreMath(sanitize(html), ex), blocks: blocks };
  }

  function renderFragment(text, opts) {
    opts = opts || {};
    const ex = extractMath(String(text || ''));
    const tokens = marked.lexer(ex.prepared, { gfm: true });
    const renderer = makeRenderer({ docDir: opts.docDir || '', blockIndex: -1 });
    let html;
    try { html = marked.parser(tokens, { gfm: true, renderer: renderer }); }
    catch (e) { html = '<pre class="math-error">' + esc(String((e && e.message) || e)) + '</pre>'; }
    return restoreMath(sanitize(html), ex);
  }

  function blockAt(blocks, offset) {
    let best = -1;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.hidden) continue;
      if (offset >= b.start && offset <= b.end) return i;
      if (b.start <= offset) best = i;
    }
    return best;
  }

  NM.md = {
    render: render,
    renderFragment: renderFragment,
    blockAt: blockAt,
    extractMath: extractMath,
    resolveUrl: resolveUrl
  };
})();
