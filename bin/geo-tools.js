#!/usr/bin/env node
// GEO 四项体检命令行：geo-tools <网址> [--format terminal|markdown|json] [--allow-private]
import { runAudit } from '../src/geo-audit.js';
import { formatResult } from '../src/format-audit.js';

const args = process.argv.slice(2);
const flags = new Set();
const kv = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--format') { kv.format = args[++i]; continue; }
  if (a.startsWith('--format=')) { kv.format = a.slice('--format='.length); continue; }
  if (a.startsWith('-')) flags.add(a);
  else positional.push(a);
}

const url = positional[0];
const HELP = `GEO 四项体检（geo-tools）：robots.txt、llms.txt / sitemap、JSON-LD、首屏可读性

用法：
  geo-tools <网址> [选项]
  npx github:geoxuexi/geo-tools <网址>

选项：
  --format terminal  终端彩色摘要（默认）
  --format markdown  Markdown 报告
  --format json      JSON，方便接到别的程序里
  --json             等同于 --format json
  --allow-private    允许检查本机或内网地址，只用于自己的测试环境
  -h, --help         显示这段说明

例子：
  geo-tools https://example.com
  geo-tools https://example.com --format markdown
  geo-tools https://example.com --format json

有一项不合格时，退出码是 1。
网页版：https://geoxuexi.net/tools/site-check/
原 8 项 AI 爬虫检查：ai-crawler-check <网址>`;

if (flags.has('-h') || flags.has('--help') || !url) {
  console.log(HELP);
  process.exit(url ? 0 : flags.size || kv.format ? 0 : 2);
}

let format = kv.format || (flags.has('--json') ? 'json' : 'terminal');
if (!['terminal', 'markdown', 'json'].includes(format)) {
  console.error(' --format 只支持 terminal、markdown、json');
  process.exit(2);
}

try {
  const result = await runAudit(url, { allowPrivate: flags.has('--allow-private') });
  const color = format === 'terminal' && process.stdout.isTTY && !process.env.NO_COLOR;
  const out = formatResult(result, format, { color });
  if (!result.ok && format !== 'json') console.error(out);
  else console.log(out);
  process.exit(result.ok && result.summary.fail === 0 ? 0 : 1);
} catch (e) {
  console.error(e && e.userFacing ? e.message : `检查时出错了：${e && e.message}`);
  process.exit(2);
}
