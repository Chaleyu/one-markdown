# 图表错误验收

下列块故意含错。每块应显示局部错误，普通段落仍能阅读，输入不能作为 HTML 或 JavaScript 执行。

## Mermaid 未完成输入

```mermaid
flowchart LR
  A[未完成
```

## WaveDrom 非 JSON5

```wavedrom
<img src=x onerror="alert('must-not-execute')">
```

## WaveDrom 合法 JSON5、无有效图表

```wavedrom
{ unexpected: true }
```

## 字符转义与多图隔离

```wavedrom
{ signal: [{name: '<script> & "quoted"', wave: '0101'}] }
```

```wavedrom
{ signal: [{name: 'another diagram', wave: '1010'}] }
```

## 未知代码块仍保留源码

```unknown-diagram
This block must remain a code block.
```

所有错误之后的正文必须正常显示。
