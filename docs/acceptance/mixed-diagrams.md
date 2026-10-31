# MDE 验收文档

普通段落：中文、English、emoji 😀；保存后这些字符应保持原样。

## 列表与表格

- 第一项
  - 嵌套项目
- [ ] 未完成
- [x] 已完成

| 信号 | 说明 | 默认值 |
| --- | --- | ---: |
| clk | 时钟 | 0 |
| data | `a\|b` | 42 |

公式：$E = mc^2$。

$$
\frac{1}{2} + \frac{1}{3} = \frac{5}{6}
$$

## Mermaid 流程图

```mermaid
flowchart LR
  A[读取 Markdown] --> B{语法正确?}
  B -->|是| C[本地渲染]
  B -->|否| D[显示错误]
```

## Mermaid 时序图

```mermaid
sequenceDiagram
  participant Human
  participant File
  participant AI
  Human->>File: 保存修改
  AI->>File: 更新源码
  File-->>Human: 刷新显示
```

## WaveDrom 第一张图

```wavedrom
{ signal: [
  { name: 'clk', wave: 'p.......' },
  { name: 'data', wave: 'x.345.x.', data: ['A', 'B', 'C'] },
  { name: 'valid', wave: '0.1...0.' }
] }
```

## WaveDrom 第二张图

```wavedrom
{ signal: [
  { name: 'clk', wave: 'p.......' },
  ['Control',
    { name: 'req', wave: '01...0..', node: '.a......' },
    { name: 'ack', wave: '0..1..0.', node: '...b....' }
  ]
], edge: ['a~>b handshake'] }
```

## WaveDrom 寄存器图

```wavedrom
{ reg: [
  { bits: 8, name: 'DATA' },
  { bits: 4, name: 'MODE' },
  { bits: 3, name: 'RESERVED' },
  { bits: 1, name: 'ENABLE' }
], config: { bits: 16 } }
```

## 普通代码保持普通代码

```javascript
const wavedrom = 'This is not a waveform';
const mermaid = '<script>alert("not executable")</script>';
```

## Typst 片段

```typst
$ sum_(k=1)^n k = (n(n+1))/2 $
```

```typst
#table(columns: 2, [Signal], [Meaning], [clk], [Clock], [data], [Payload])
```

文档结束。预览和 PDF 都应保留本段内容。
