#!/usr/bin/env node
// AI 爬虫检测的命令行入口：ai-crawler-check <网址> [--json] [--allow-private]
import { runChecks } from '../src/crawler-check.js';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('-')));
const url = args.find((a) => !a.startsWith('-'));

const HELP = `AI 爬虫检测（ai-crawler-check）：看 AI 爬虫进不进得来、读不读得到你的网站

用法：
  ai-crawler-check <网址> [选项]

选项：
  --json            输出 JSON，方便接到别的程序里
  --allow-private   允许检查本机或内网地址（例如 http://localhost:4321），只用于自己的测试环境
  -h, --help        显示这段说明

例子：
  ai-crawler-check https://example.com
  ai-crawler-check https://example.com/about/ --json

有一项不合格时，退出码是 1。
课程和网页版：https://geoxuexi.net/tools/site-check/`;

if (flags.has('-h') || flags.has('--help') || !url) {
  console.log(HELP);
  process.exit(url ? 0 : flags.size ? 0 : 2);
}

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const MARK = {
  pass: paint('32', '✓ 合格  '),
  warn: paint('33', '! 建议改'),
  fail: paint('31', '✗ 不合格'),
  manual: paint('90', '? 需自查'),
};

try {
  const result = await runChecks(url, { allowPrivate: flags.has('--allow-private') });
  if (flags.has('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else if (!result.ok) {
    console.error(result.error);
  } else {
    const s = result.summary;
    console.log(`\n检查的网址：${result.url}`);
    if (result.redirected) console.log(paint('90', `（从 ${result.redirected} 跳转而来）`));
    if (!result.https) console.log(paint('33', '这个网址没有用 HTTPS，建议开启。'));
    console.log(`合格 ${s.pass} 项，建议改 ${s.warn} 项，不合格 ${s.fail} 项，需要你自己查 ${s.manual} 项。\n`);
    for (const it of result.items) {
      console.log(`${MARK[it.status]}  ${it.id}. ${it.name}：${it.summary}`);
      for (const d of it.details) console.log(paint('90', `            ${d}`));
      if (it.fix) console.log(`            怎么办：${it.fix}`);
    }
    console.log(paint('90', '\n每一项的讲解和改法：https://geoxuexi.net/start/day-5/'));
  }
  process.exit(result.ok && result.summary.fail === 0 ? 0 : 1);
} catch (e) {
  console.error(e && e.userFacing ? e.message : `检查时出错了：${e && e.message}`);
  process.exit(2);
}
