/* NeonMark 共享配置：主题 / 字体 / 字号。主进程与渲染进程共用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NM_OPTIONS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    themes: [
      { id: 'neon', name: '霓虹电玩', desc: '深色底 · 霓虹描边 · 渐变标题', swatches: ['#060a16', '#00e5ff', '#ff3df0', '#b6ff3c'] },
      { id: 'aurora', name: '极光玻璃', desc: '明亮 · 毛玻璃 · 柔和渐变', swatches: ['#f3f6ff', '#5b6cff', '#ff5fa2', '#18c7a8'] },
      { id: 'paper', name: '纸感杂志', desc: '暖纸色 · 衬线 · 精致排版', swatches: ['#f7f3ea', '#b4541e', '#1f6f6b', '#7a4fa3'] },
      { id: 'midnight', name: '深空夜航', desc: '低饱和深蓝 · 适合长读', swatches: ['#0d1424', '#6ea8ff', '#c792ea', '#7dd3a8'] }
    ],
    fonts: [
      { id: 'pingfang', name: '苹方 · 现代黑体', family: '"PingFang SC", "Hiragino Sans GB", sans-serif' },
      { id: 'hiragino', name: '冬青黑体', family: '"Hiragino Sans GB", "PingFang SC", sans-serif' },
      { id: 'songti', name: '宋体 · 书卷气', family: '"Songti SC", "STSong", serif' },
      { id: 'kaiti', name: '楷体 · 手写感', family: '"Kaiti SC", "STKaiti", serif' },
      { id: 'yuanti', name: '圆体 · 圆润', family: '"Yuanti SC", "PingFang SC", sans-serif' },
      { id: 'hannotate', name: '手札体', family: '"Hannotate SC", "Kaiti SC", cursive' },
      { id: 'hanzipen', name: '翩翩体', family: '"HanziPen SC", "Kaiti SC", cursive' },
      { id: 'weibei', name: '魏碑 · 苍劲', family: '"Weibei SC", "Kaiti SC", serif' },
      { id: 'xingkai', name: '行楷 · 飘逸', family: '"Xingkai SC", "Kaiti SC", cursive' },
      { id: 'baoli', name: '报隶 · 古风', family: '"Baoli SC", "Kaiti SC", serif' },
      { id: 'lantinghei', name: '兰亭黑', family: '"Lantinghei SC", "PingFang SC", sans-serif' },
      { id: 'wawati', name: '娃娃体 · 卡通', family: '"Wawati SC", "Yuanti SC", cursive' },
      { id: 'avenir', name: 'Avenir Next · 西文优先', family: '"Avenir Next", "PingFang SC", sans-serif' },
      { id: 'futura', name: 'Futura · 几何', family: '"Futura", "PingFang SC", sans-serif' },
      { id: 'georgia', name: 'Georgia · 经典衬线', family: 'Georgia, "Songti SC", serif' },
      { id: 'palatino', name: 'Palatino · 优雅', family: 'Palatino, "Songti SC", serif' }
    ],
    monoFonts: [
      { id: 'menlo', name: 'Menlo', family: '"Menlo", monospace' },
      { id: 'monaco', name: 'Monaco', family: '"Monaco", monospace' },
      { id: 'courier', name: 'Courier New', family: '"Courier New", monospace' },
      { id: 'andale', name: 'Andale Mono', family: '"Andale Mono", monospace' },
      { id: 'ptmono', name: 'PT Mono', family: '"PT Mono", monospace' }
    ],
    fontSizes: [14, 15, 16, 17, 18, 19, 20, 22, 24],
    defaults: { theme: 'neon', font: 'pingfang', mono: 'menlo', fontSize: 17, mode: 'live' }
  };
});
