# PDF 数学公式验收

公式均使用标准 LaTeX 数学语法。每个编号应同时出现在源码、预览和 PDF 中，错误公式另测，不混入此成功样本。

## M01 行内混排

中文前文 $E=mc^2$，下标 $x_i^2$，分式 $\frac{a+b}{c+d}$，以及积分 $\int_0^1 x^2\,dx$，中文后文。M01_END

## M02 根式与分式

$$
\frac{1}{2}+\frac{1}{3}=\frac{5}{6},\qquad \sqrt{x^2+y^2},\qquad \sqrt[3]{8}=2
$$

## M03 求和与极限

$$
\sum_{k=1}^{n}k=\frac{n(n+1)}{2},\qquad \lim_{n\to\infty}\left(1+\frac{1}{n}\right)^n=e
$$

## M04 积分与希腊字母

$$
\int_0^{\infty} e^{-x}\,dx=1,\qquad \alpha+\beta=\gamma,\qquad \nabla\cdot\mathbf{E}=\frac{\rho}{\varepsilon_0}
$$

## M05 矩阵

$$
A=\begin{pmatrix}1&2\\3&4\end{pmatrix},\qquad I=\begin{bmatrix}1&0\\0&1\end{bmatrix},\qquad \det(A)=-2
$$

## M06 分段函数

$$
f(x)=\begin{cases}x^2,&x\ge0\\-x,&x<0\end{cases}
$$

## M07 多行对齐

$$
\begin{aligned}(a+b)^2&=a^2+2ab+b^2\\(a-b)^2&=a^2-2ab+b^2\end{aligned}
$$

## M08 数学中的文本

$$
P(A\mid B)=\frac{P(A\cap B)}{P(B)},\qquad \text{when }P(B)>0
$$

## M09 中文条件

$$
g(x)=\begin{cases}x,&\text{当 }x\ge0\\-x,&\text{当 }x<0\end{cases}
$$

## M10 排版边界

公式前后段落完整，公式不能遮挡后文。`$not_math_in_code$` 保持代码。

$$
\frac{(x+1)(x+2)(x+3)}{(y+1)(y+2)(y+3)}+\frac{(a+1)(a+2)(a+3)}{(b+1)(b+2)(b+3)}=z
$$

PDF_MATH_FINAL_MARKER，文档结束。
