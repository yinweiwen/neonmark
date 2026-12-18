# 霓虹演示文档

> 这是一份展示 **NeonMark** 排版效果的演示文档：多级标题、彩色表格、代码高亮、公式、任务清单、引用与图片。

![NeonMark](imgs/demo.svg)

## 一、表格

| 功能 | 快捷键 | 模式 | 备注 |
| :-- | :--: | :--: | --: |
| 实时编辑 | ⌘⌥1 | 全部 | 点段落即改 |
| 分栏 | ⌘⌥2 | 全部 | 同步滚动 |
| 源码 | ⌘⌥3 | 全部 | 语法高亮 |
| 贴图 | ⌘V | 全部 | 存入 imgs/ |

### 对齐方式

| 左对齐 | 居中 | 右对齐 |
| :-- | :-: | --: |
| 霓虹 | 电玩 | 风格 |
| 12 | 345 | 6789 |

## 二、代码

```javascript
const themes = ['neon', 'aurora', 'paper', 'midnight'];
function pick(name) {
  return themes.includes(name) ? name : themes[0];
}
console.log(pick('neon'));
```

```python
from dataclasses import dataclass

@dataclass
class Note:
    title: str
    tags: list

    def render(self) -> str:
        return f"# {self.title}\n\n" + "\n".join(f"- {t}" for t in self.tags)
```

```bash
# 打包成 .app
node build/vendor.js
bash build/package.sh
```

## 三、公式

行内：$a^2 + b^2 = c^2$，以及块级：

$$
\frac{\partial L}{\partial w} = \frac{1}{N}\sum_{i=1}^{N} (w^\top x_i - y_i)\, x_i
$$

## 四、任务清单

- [x] 主题切换
- [x] 字体切换
- [ ] 导出 PDF（暂未实现）

## 五、列表与引用

1. 有序列表第一项
2. 第二项
   - 嵌套无序
   - 另一条

> 引用块：左边是渐变霓虹条。
>
> —— NeonMark

---

## 六、字体

正文可选：苹方、冬青黑体、宋体、楷体、圆体、手札体、翩翩体、魏碑、行楷、报隶、兰亭黑、娃娃体。
