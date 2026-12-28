import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  AI_BOTS,
  analyzeLlmsTxt,
  collectJsonLd,
  countUnits,
  extractH1,
  runAudit,
  takeLead,
} from '../src/geo-audit.js';
import { formatJson, formatMarkdown, formatTerminal } from '../src/format-audit.js';
import { runChecks } from '../src/crawler-check.js';

const page = (text, status = 200) => ({ ok: true, status, headers: {}, redirects: [], text });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'bin/geo-tools.js');

function runCli(args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: root, env: { ...process.env, NO_COLOR: '1' } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    if (opts.timeout) setTimeout(() => child.kill('SIGKILL'), opts.timeout);
  });
}

test('llms.txt 与 JSON-LD、H1、首屏词数解析', () => {
  const llms = analyzeLlmsTxt('# Example\n\n> A site for crawlers.\n\n- [Home](https://example.com/)\n');
  assert.equal(llms.heading, 'Example');
  assert.equal(llms.links, 1);
  assert.equal(llms.valid, true);
  assert.equal(analyzeLlmsTxt('not a llms file').valid, false);

  const html = '<html><head><title>杭州宠物医院夜间急诊怎么选</title><meta name="description" content="西湖区 24 小时宠物医院，提供夜间急诊、地址和电话。"><script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":["Article","FAQPage"]},{"@type":"BreadcrumbList"}]}</script></head><body><h1>夜间急诊怎么选</h1><p>' + '先看是否营业、能不能接诊猫犬急症。'.repeat(20) + '</p></body></html>';
  assert.deepEqual(collectJsonLd(html).types, ['Organization', 'Article', 'FAQPage', 'BreadcrumbList']);
  assert.equal(collectJsonLd('<script type="application/ld+json">{oops</script>').broken, 1);
  assert.equal(extractH1(html), '夜间急诊怎么选');
  assert.ok(countUnits('GEO audit 工具') >= 4);
  assert.ok(takeLead('one two three four five', 3).lead.startsWith('one two three'));
  assert.equal(AI_BOTS.some((b) => b.ua === 'OAI-SearchBot'), true);
  assert.equal(AI_BOTS.some((b) => b.ua === 'Bytespider'), true);
});

test('问题站点：4 项给出 fail/warn，并带教程链接', async () => {
  const fetcher = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/robots.txt') return { ...page('User-agent: Bytespider\nDisallow: /\n'), url };
    if (u.pathname === '/llms.txt') return { ...page('', 404), url };
    if (u.pathname === '/sitemap.xml') return { ...page('', 404), url };
    return { ...page('<html><head><title>App</title></head><body><div id="root"></div></body></html>'), url };
  };
  const r = await runAudit('https://bad.example.com/', { fetcher });
  assert.equal(r.ok, true);
  const st = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
  assert.deepEqual(st, { robots: 'fail', discovery: 'fail', schema: 'warn', readability: 'fail' });
  for (const c of r.checks.filter((x) => x.status !== 'pass')) {
    assert.ok(c.fix, c.id);
    assert.match(c.guide, /^https:\/\/geoxuexi\.net\/.+\/$/);
  }
});

test('健康站点：4 项合格', async () => {
  const html = `<html><head><title>GEO学习网：生成式引擎优化教程</title><meta name="description" content="7 天免费课程，讲清怎样让豆包和 DeepSeek 引用你的内容。"><script type="application/ld+json">{"@type":"WebSite","name":"GEO学习网"}</script></head><body><h1>GEO 怎么学</h1><p>${'生成式引擎优化帮助内容被 AI 引用。'.repeat(30)}</p></body></html>`;
  const fetcher = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/robots.txt') {
      return { ...page('User-agent: *\nAllow: /\nSitemap: https://good.example.com/sitemap.xml\n'), url };
    }
    if (u.pathname === '/llms.txt') {
      return { ...page('# GEO学习网\n\n> 教程站点\n\n- [首页](https://good.example.com/)\n'), url };
    }
    if (u.pathname === '/sitemap.xml') {
      return { ...page('<urlset><url><loc>https://good.example.com/</loc></url></urlset>'), url };
    }
    return { ...page(html), url };
  };
  const r = await runAudit('https://good.example.com/', { fetcher });
  assert.deepEqual(r.summary, { pass: 4, warn: 0, fail: 0 });
});

test('三种输出格式都能渲染，markdown/json 含修复链接', async () => {
  const fetcher = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/robots.txt') return { ...page('User-agent: *\nAllow: /\n'), url };
    if (u.pathname === '/llms.txt') return { ...page('', 404), url };
    if (u.pathname === '/sitemap.xml') return { ...page('<urlset><url><loc>https://fmt.example.com/</loc></url></urlset>'), url };
    return { ...page('<html><head><title>格式测试页面标题足够长</title><meta name="description" content="这是一段足够长的描述，用来通过首屏可读性检查。"></head><body><h1>格式测试</h1><p>' + '正文内容。'.repeat(80) + '</p></body></html>'), url };
  };
  const r = await runAudit('https://fmt.example.com/', { fetcher });
  const term = formatTerminal(r);
  const md = formatMarkdown(r);
  const json = JSON.parse(formatJson(r));
  assert.match(term, /GEO 四项体检/);
  assert.match(md, /## WARN · llms\.txt/);
  assert.match(md, /https:\/\/geoxuexi\.net\/tools\/site-check\//);
  assert.equal(json.checks.length, 4);
  assert.equal(json.tool, 'geo-tools');
});

test('原 8 项 runChecks 仍然可用', async () => {
  const fetcher = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/robots.txt') return { ...page('User-agent: *\nAllow: /\n'), url };
    if (u.pathname === '/sitemap.xml') return { ...page('<urlset><url><loc>https://legacy.example.com/</loc></url></urlset>'), url };
    return { ...page('<html><head><title>旧接口页面标题</title><meta name="description" content="这是一段足够长的描述，用来保持旧检查通过。"></head><body><a href="/about/">关于我们</a><p>' + '正文。'.repeat(80) + '</p></body></html>'), url };
  };
  const r = await runChecks('https://legacy.example.com/', { fetcher });
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 8);
});

test('CLI：帮助、非法 format、本机站点三种输出', async () => {
  const help = await runCli(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /geo-tools <网址>/);

  const bad = await runCli(['https://example.com', '--format', 'xml']);
  assert.equal(bad.code, 2);

  const html = `<html><head><title>本机 GEO 体检演示页标题</title><meta name="description" content="这是一段足够长的描述，用来演示 CLI 输出格式是否完整。"><script type="application/ld+json">{"@type":"Organization","name":"Demo"}</script></head><body><h1>演示页</h1><p>${'服务端渲染的正文，爬虫不运行脚本也能读到。'.repeat(20)}</p></body></html>`;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const port = server.address().port;
    if (u.pathname === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(`User-agent: *\nAllow: /\nSitemap: http://127.0.0.1:${port}/sitemap.xml\n`); }
    if (u.pathname === '/llms.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(`# Demo\n\n> local\n\n- [Home](http://127.0.0.1:${port}/)\n`); }
    if (u.pathname === '/sitemap.xml') { res.writeHead(200, { 'Content-Type': 'application/xml' }); return res.end('<urlset><url><loc>http://127.0.0.1/</loc></url></urlset>'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const denied = await runCli([base + '/']);
    assert.equal(denied.code, 2);

    const term = await runCli([base + '/', '--allow-private', '--format', 'terminal']);
    assert.equal(term.code, 0, term.stderr + term.stdout);
    assert.match(term.stdout, /合格 4 项/);

    const md = await runCli([base + '/', '--allow-private', '--format', 'markdown']);
    assert.equal(md.code, 0, md.stderr + md.stdout);
    assert.match(md.stdout, /# GEO 体检报告/);

    const json = await runCli([base + '/', '--allow-private', '--format', 'json']);
    assert.equal(json.code, 0, json.stderr + json.stdout);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.summary.pass, 4);
  } finally {
    server.close();
  }
});
