export function starters(zh:boolean) {
  const register = '~~~wavedrom\n{name:"CTRL", base:"0x1000", offset:0, config:{bits:8},\n reg:[{name:"MODE", bits:8, access:"rw", reset:"0x01"}]}\n~~~';
  const timing = '~~~wavedrom\n{signal:[{name:"clk",wave:"p...."},{name:"valid",wave:"0.1.0"}]}\n~~~';
  const cases = zh ? "| 用例 | 预期 | 实测 |\n|---|---|---|\n| 复位 | 0x01 | |" :
    "| Case | Expected | Observed |\n|---|---|---|\n| Reset | 0x01 | |";
  return [
    {label:zh?"接口规范":"Interface specification",body:[zh?"## 时序":"## Timing",timing,zh?"## 寄存器":"## Registers",register]},
    {label:zh?"寄存器手册":"Register reference",body:[register,register.replace("CTRL","STATUS").replace("offset:0","offset:1").replace("MODE","STATE")]},
    {label:zh?"验证报告":"Verification report",body:[cases,zh?"## 结论":"## Conclusions",zh?"- [ ] 复核结果":"- [ ] Review results"]}
  ].map(({label,body})=>({label,content:["# "+label,...body].join("\n\n")+"\n"}));
}
