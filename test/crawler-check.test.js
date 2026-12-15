import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { runChecks, parseRobots, robotsAllows, ruleMatches, isBlockedIp, normalizeUrl, analyzeHtml, analyzeSitemap, realFetcher } from '../src/crawler-check.js';

const page = (text, status = 200) => ({ ok: true, status, headers: {}, redirects: [], text });

test('内网和保留地址一律拒绝', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.5.4', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1']) assert.equal(isBlockedIp(ip), true, ip);
  for (const ip of ['1.1.1.1', '8.8.8.8', '2606:4700::1111']) assert.equal(isBlockedIp(ip), false, ip);
  for (const bad of ['http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'ftp://a.com/', 'https://a.com:8443/', 'https://u:p@a.com/', 'http://intranet/', 'http://x.internal/', 'file:///etc/passwd', '']) assert.throws(() => normalizeUrl(bad), bad);
  assert.equal(normalizeUrl('example.com').href, 'https://example.com/');
  assert.equal((await realFetcher('http://169.254.169.254/latest/meta-data/')).ok, false);
});

test('robots.txt：分组、最长匹配、通配符', () => {
  const r1 = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: Baiduspider\nAllow: /\n');
  assert.equal(robotsAllows(r1, 'Baiduspider').allowed, true);
  assert.equal(robotsAllows(r1, 'Bytespider').allowed, false);
  const r2 = parseRobots('User-agent: GPTBot\nUser-agent: Bytespider\nDisallow: /\n\nUser-agent: *\nDisallow: /admin/\nSitemap: https://a.com/s.xml');
  assert.equal(robotsAllows(r2, 'Bytespider').allowed, false);
  assert.equal(robotsAllows(r2, 'PetalBot').allowed, true);
  assert.equal(robotsAllows(r2, 'PetalBot', '/admin/x').allowed, false);
  assert.deepEqual(r2.sitemaps, ['https://a.com/s.xml']);
  const r3 = parseRobots('User-agent: *\nDisallow: /\nAllow: /$\nAllow: /blog/');
  assert.equal(robotsAllows(r3, 'YisouSpider', '/').allowed, true);
  assert.equal(robotsAllows(r3, 'YisouSpider', '/x').allowed, false);
  assert.equal(robotsAllows(r3, 'YisouSpider', '/blog/a').allowed, true);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow:'), 'Bytespider').allowed, true);
});

test('通配符匹配是线性的，不会被一串 * 卡死', () => {
  const t0 = Date.now();
  assert.equal(ruleMatches('/' + '*a'.repeat(25) + 'b', '/' + 'a'.repeat(100)), false);
  assert.ok(Date.now() - t0 < 200);
  assert.equal(ruleMatches('/a*c', '/abbbc/d'), true);
  assert.equal(ruleMatches('/a*c$', '/abbbc/d'), false);
  assert.equal(ruleMatches('/*.pdf$', '/x/y.pdf'), true);
  assert.equal(ruleMatches('/*?private=1', '/page?private=1'), true);
  assert.equal(ruleMatches('/', '/anything'), true);
  assert.equal(ruleMatches('/a', '/'), false);
});

test('HTML 和网站地图分析', () => {
  const spa = analyzeHtml('<html><head><title>App</title></head><body><div id="root"></div><script src="/a.js"></script></body></html>');
  assert.equal(spa.textLength, 0);
  assert.equal(spa.spaShell, true);
  assert.equal(analyzeHtml('<meta name="robots" content="noindex, nofollow">').noindex, true);
  assert.deepEqual(analyzeHtml('<script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":["Article","FAQPage"]}]}</script>').jsonLdTypes, ['Organization', 'Article', 'FAQPage']);
  assert.equal(analyzeHtml('<script type="application/ld+json">{oops</script>').jsonLdBroken, 1);
  const sm = analyzeSitemap('<urlset><url><loc>https://a.com/</loc></url><url><loc>https://a.com/b</loc></url></urlset>');
  assert.equal(sm.count, 2);
  assert.equal(analyzeSitemap('<html>404</html>').valid, false);
});

test('一个到处是问题的网站：8 项各自的状态', async () => {
  const fetcher = async (url, { ua = '' } = {}) => {
    const u = new URL(url);
    if (/spider/i.test(ua)) return { ...page('Forbidden', 403), url };
    if (u.pathname === '/robots.txt') return { ...page('User-agent: Bytespider\nDisallow: /\n'), url };
    if (u.pathname === '/sitemap.xml') return { ...page('', 404), url };
    return { ...page('<html><head><title>安心</title></head><body><div id="app"></div></body></html>'), url };
  };
  const r = await runChecks('https://bad.example.com/', { fetcher });
  assert.deepEqual(Object.fromEntries(r.items.map((i) => [i.id, i.status])), { 1: 'fail', 2: 'warn', 3: 'fail', 4: 'fail', 5: 'manual', 6: 'warn', 7: 'manual', 8: 'warn' });
});

test('查询参数也参与 robots 判断', async () => {
  const fetcher = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/robots.txt') return { ...page('User-agent: *\nDisallow: /*?private=1\n'), url };
    return { ...page('<title>t</title>'), url };
  };
  assert.equal((await runChecks('https://q.example.com/page?private=1', { fetcher })).items[0].status, 'fail');
  assert.equal((await runChecks('https://q.example.com/page', { fetcher })).items[0].status, 'pass');
});

test('真实联网路径：对着本机起的网站跑一遍（跳转、按名字拦截、GBK 编码、超大响应）', async () => {
  const body = '<html><head><meta charset="utf-8"><title>安心宠物医院｜杭州 24 小时急诊</title><meta name="description" content="杭州西湖区的 24 小时宠物医院，提供夜间急诊、绝育和疫苗，地址和电话见本页。"><script type="application/ld+json">{"@type":"VeterinaryCare"}</script></head><body><a href="/about/">关于我们</a><p>' + '我们是一家 24 小时营业的宠物医院。'.repeat(40) + '</p></body></html>';
  const server = http.createServer((req, res) => {
    const ua = req.headers['user-agent'] || '';
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/old') { res.writeHead(301, { Location: '/' }); return res.end(); }
    if (u.pathname === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(`User-agent: *\nAllow: /\nSitemap: http://127.0.0.1:${server.address().port}/sitemap.xml\n`); }
    if (u.pathname === '/sitemap.xml') { res.writeHead(200, { 'Content-Type': 'application/xml' }); return res.end(`<urlset><url><loc>http://127.0.0.1:${server.address().port}/</loc></url></urlset>`); }
    if (u.pathname === '/gbk') { res.writeHead(200, { 'Content-Type': 'text/html; charset=gbk' }); return res.end(Buffer.from([0x3c, 0x74, 0x69, 0x74, 0x6c, 0x65, 0x3e, 0xd6, 0xd0, 0xce, 0xc4, 0x3c, 0x2f, 0x74, 0x69, 0x74, 0x6c, 0x65, 0x3e])); }
    if (u.pathname === '/huge') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<title>big</title>' + 'x'.repeat(3_000_000)); }
    if (/Bytespider/.test(ua)) { res.writeHead(403); return res.end('blocked'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // 不加 allowPrivate 时，本机地址必须被拒绝
    await assert.rejects(() => runChecks(base + '/'), /不能检查|公开|默认端口/);

    const r = await runChecks(base + '/old', { allowPrivate: true });
    assert.equal(r.ok, true);
    assert.equal(r.url, base + '/');
    assert.equal(r.redirected, base + '/old');
    const st = Object.fromEntries(r.items.map((i) => [i.id, i.status]));
    assert.deepEqual(st, { 1: 'pass', 2: 'warn', 3: 'pass', 4: 'pass', 5: 'manual', 6: 'pass', 7: 'manual', 8: 'pass' });
    assert.match(r.items[1].details[0], /Bytespider.*403/);
    assert.match(r.items[7].summary, /VeterinaryCare/);

    const gbk = await realFetcher(base + '/gbk', { allowPrivate: true });
    assert.match(gbk.text, /中文/);
    const huge = await realFetcher(base + '/huge', { allowPrivate: true });
    assert.equal(huge.truncated, true);
    assert.ok(huge.text.length <= 1_500_000);
  } finally {
    server.close();
  }
});
