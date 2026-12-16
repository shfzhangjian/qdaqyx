// 仅检查审计结构；不能认定业务事实、批准或验收结果。
export const auditHeadings = [
  '## 1. 本轮范围与修改摘要', '## 2. 修改前后差异',
  '## 3. 原型对齐与未完成项', '## 4. 验证证据',
  '## 5. 安装、授权与运行状态', '## 6. 审计结论与下一步',
];
export function validateAuditReport(text) {
  const errors=[];
  for (const heading of auditHeadings) {
    const start=text.indexOf(heading);
    if(start<0){errors.push(`缺少${heading}`);continue;}
    const body=text.slice(start+heading.length).split(/\n## /)[0].trim();
    if(!body)errors.push(`${heading}内容为空`);
  }
  if(!/^\|\s*对比项\s*\|\s*修改前\s*\|\s*修改后\s*\|\s*证据\/位置\s*\|/m.test(text))errors.push('缺少规范的修改前后差异表');
  const table=text.split('## 2. 修改前后差异')[1]?.split(/\n## /)[0]||'';
  if(table.split('\n').filter(l=>/^\|/.test(l)).length<3)errors.push('修改前后差异表没有实际条目');
  if(/<(?:本轮|编号|填写|实际|定位|页面|范围|状态|依据|版本|改了|可重现)[^>]*>/.test(text))errors.push('正式报告残留模板占位符');
  if(!text.includes('报告编号：')||!text.includes('修改前依据：'))errors.push('缺报告编号或修改前依据');
  return errors;
}
