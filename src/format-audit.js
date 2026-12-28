// 把 4 项体检结果格式化成 terminal / markdown / json。
const MARK = { pass: 'PASS', warn: 'WARN', fail: 'FAIL' };
const MARK_ZH = { pass: '合格', warn: '建议改', fail: '不合格' };

function paint(enabled, code, s) {
  return enabled ? `\x1b[${code}m${s}\x1b[0m` : s;
}

function statusPaint(enabled, status) {
  const code = status === 'pass' ? '32' : status === 'warn' ? '33' : '31';
  const label = status === 'pass' ? '✓ 合格  ' : status === 'warn' ? '! 建议改' : '✗ 不合格';
  return paint(enabled, code, label);
}

export function formatJson(result) {
  return JSON.stringify(result, null, 2);
}

export function formatMarkdown(result) {
  if (!result.ok) return `# GEO 体检失败\n\n${result.error}\n`;
  const s = result.summary;
  const lines = [
    `# GEO 体检报告`,
    ``,
    `- 网址：${result.url}`,
    result.redirected ? `- 跳转自：${result.redirected}` : null,
    `- 时间：${result.checkedAt}`,
    `- 合格 ${s.pass} · 建议改 ${s.warn} · 不合格 ${s.fail}`,
    ``,
  ].filter((x) => x !== null);

  for (const c of result.checks) {
    lines.push(`## ${MARK[c.status]} · ${c.name}`);
    lines.push(``);
    lines.push(c.summary);
    lines.push(``);
    for (const d of c.details) lines.push(`- ${d}`);
    if (c.status !== 'pass' && (c.fix || c.guide)) {
      lines.push(``);
      if (c.fix) lines.push(`**怎么改：** ${c.fix}`);
      if (c.guide) lines.push(`**教程：** ${c.guide}`);
    }
    lines.push(``);
  }
  lines.push(`网页版：https://geoxuexi.net/tools/site-check/`);
  lines.push(``);
  return lines.join('\n');
}

export function formatTerminal(result, { color = false } = {}) {
  if (!result.ok) return result.error;
  const s = result.summary;
  const lines = [];
  lines.push('');
  lines.push(paint(color, '1', 'GEO 四项体检') + paint(color, '90', '  ·  geo-tools'));
  lines.push(`检查的网址：${result.url}`);
  if (result.redirected) lines.push(paint(color, '90', `（从 ${result.redirected} 跳转而来）`));
  if (!result.https) lines.push(paint(color, '33', '这个网址没有用 HTTPS，建议开启。'));
  lines.push(`合格 ${s.pass} 项，建议改 ${s.warn} 项，不合格 ${s.fail} 项。`);
  lines.push('');
  result.checks.forEach((c, i) => {
    lines.push(`${statusPaint(color, c.status)}  ${i + 1}. ${c.name}：${c.summary}`);
    for (const d of c.details) lines.push(paint(color, '90', `            ${d}`));
    if (c.status !== 'pass' && c.fix) lines.push(`            怎么办：${c.fix}`);
    if (c.status !== 'pass' && c.guide) lines.push(paint(color, '36', `            教程：${c.guide}`));
  });
  lines.push('');
  lines.push(paint(color, '90', '网页免安装版：https://geoxuexi.net/tools/site-check/'));
  lines.push(paint(color, '90', '原 8 项爬虫检查仍可用：ai-crawler-check <网址>'));
  return lines.join('\n');
}

export function formatResult(result, format = 'terminal', options = {}) {
  if (format === 'json') return formatJson(result);
  if (format === 'markdown') return formatMarkdown(result);
  return formatTerminal(result, options);
}

export { MARK_ZH };
