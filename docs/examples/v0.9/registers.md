# 寄存器示例

控制寄存器和状态寄存器的地址之间保留三个字节。详见 [@timing; @map]。

<a id="om-fig-1"></a> **图 2**

~~~wavedrom
{name:"CTRL",base:"0x1000",offset:0,config:{bits:8},
 reg:[{name:"MODE",bits:2,access:"rw",reset:0,enum:{idle:0,run:1}},
      {name:"reserved",bits:6}]}
~~~

<a id="om-fig-2"></a> **图 3**

~~~wavedrom
{name:"STATUS",base:"0x1000",offset:4,config:{bits:8},
 reg:[{name:"STATE",bits:8,access:"ro",reset:0}]}
~~~
