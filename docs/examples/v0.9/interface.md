# 接口示例

本示例用 [2.图 2](registers.md#om-fig-1) 表示控制寄存器。时序约定见 [@timing]。

<a id="om-fig-1"></a> **图 1**

~~~wavedrom
{signal:[{name:"clk",wave:"p...."},{name:"valid",wave:"01..0"},{name:"ready",wave:"0..10"}]}
~~~

<!-- columns: 2 -->

当 valid 和 ready 同时为高时，记录一次传输。

<!-- columns: 1 -->
