// AI 爬虫检测（ai-crawler-check）的核心逻辑：按 8 项检查一个网页，看 AI 爬虫进不进得来、读不读得到。
// GEO学习网出品，https://geoxuexi.net/tools/site-check/ 用的是同一套逻辑。
// 没有第三方依赖，需要 Node.js 18 或更高版本。
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

export const DOMESTIC_BOTS = [
  { ua: 'Baiduspider', owner: '百度' },
  { ua: 'Bytespider', owner: '字节跳动' },
  { ua: 'Sogou web spider', owner: '搜狗' },
  { ua: 'YisouSpider', owner: '神马搜索' },
  { ua: 'PetalBot', owner: '华为' },
];
export const OVERSEAS_BOTS = [
  { ua: 'GPTBot', owner: 'OpenAI' },
  { ua: 'ClaudeBot', owner: 'Anthropic' },
  { ua: 'PerplexityBot', owner: 'Perplexity' },
  { ua: 'Google-Extended', owner: 'Google' },
];

const TOOL_UA = 'Mozilla/5.0 (compatible; ai-crawler-check/1.0; +https://github.com/geoxuexi/geo-tools)';
const PROBE_UAS = [
  { name: 'Bytespider', ua: 'Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)' },
  { name: 'Baiduspider', ua: 'Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)' },
];
const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;

// ---------- 地址安全（不让工具被用来访问内网） ----------

export function isBlockedIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedIp(mapped[1]);
    // 只放行全球单播 2000::/3，其余（回环、本地、链路、组播、NAT64 等）一律拦
    const first = parseInt(low.split(':')[0] || '0', 16);
    if (!(first >= 0x2000 && first <= 0x3fff)) return true;
    if (low.startsWith('2001:db8')) return true;
    return false;
  }
  return true;
}

function publicOnlyLookup(hostname, options, cb) {
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    const ok = addrs.filter((a) => !isBlockedIp(a.address));
    if (!ok.length) return cb(Object.assign(new Error('blocked address'), { code: 'EBLOCKED' }));
    if (options && options.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}

export function normalizeUrl(input, { allowPrivate = false } = {}) {
  let s = String(input || '').trim();
  if (!s) throw userError('请填写网址');
  if (s.length > 500) throw userError('网址太长');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { throw userError('网址格式不对，例如：https://example.com'); }
  assertAllowed(u, allowPrivate);
  u.hash = '';
  return u;
}

function assertAllowed(u, allowPrivate = false) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw userError('只支持 http 和 https 网址');
  if (u.username || u.password) throw userError('网址里不能带用户名和密码');
  if (allowPrivate) return;
  if (u.port && !((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443'))) {
    throw userError('只支持默认端口的网址');
  }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw userError('这个地址不能检查');
  } else if (!host.includes('.') || /\.(local|internal|localhost|lan|home|corp)$/i.test(host) || host === 'localhost') {
    throw userError('请填写公开可访问的网址');
  }
}

function userError(message) {
  return Object.assign(new Error(message), { userFacing: true });
}

// ---------- 抓取 ----------

function requestOnce(u, ua, allowPrivate) {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, {
      method: 'GET',
      ...(allowPrivate ? {} : { lookup: publicOnlyLookup }),
      headers: {
        'User-Agent': ua,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
        'Accept-Encoding': 'identity',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.5',
      },
    }, (res) => {
      const chunks = [];
      let size = 0;
      let truncated = false;
      res.on('data', (c) => {
        if (truncated) return;
        size += c.length;
        if (size > MAX_BYTES) { truncated = true; chunks.push(c.subarray(0, c.length - (size - MAX_BYTES))); req.destroy(); done(); return; }
        chunks.push(c);
      });
      res.on('end', done);
      res.on('error', () => done());
      let finished = false;
      function done() {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve({ status: res.statusCode, headers: res.headers, buffer: Buffer.concat(chunks), truncated });
      }
    });
    const timer = setTimeout(() => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), TIMEOUT_MS);
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.end();
  });
}

function decode(buffer, contentType) {
  let charset = (/charset=["']?([\w-]+)/i.exec(contentType || '') || [])[1];
  if (!charset) {
    const head = buffer.subarray(0, 4096).toString('latin1');
    charset = (/<meta[^>]+charset=["']?\s*([\w-]+)/i.exec(head) || [])[1];
  }
  try { return new TextDecoder((charset || 'utf-8').toLowerCase()).decode(buffer); }
  catch { return buffer.toString('utf8'); }
}

/**
 * 真实抓取：跟随跳转，每一跳都重新检查地址。返回 {ok,status,url,text,headers,redirects,error}.
 * allowPrivate 为 true 时不拦内网和非默认端口，只应在检查自己的本地或测试环境时使用。
 */
export async function realFetcher(url, { ua = TOOL_UA, allowPrivate = false } = {}) {
  let u = new URL(url);
  const redirects = [];
  try {
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      assertAllowed(u, allowPrivate);
      const r = await requestOnce(u, ua, allowPrivate);
      if (r.status >= 300 && r.status < 400 && r.headers.location) {
        const next = new URL(r.headers.location, u);
        redirects.push(next.href);
        u = next;
        continue;
      }
      return {
        ok: true, status: r.status, url: u.href, headers: r.headers, redirects, truncated: r.truncated,
        text: decode(r.buffer, r.headers['content-type']),
      };
    }
    return { ok: false, url: u.href, redirects, error: '跳转次数太多' };
  } catch (e) {
    const map = { ETIMEDOUT: '超时（8 秒内没有响应）', ENOTFOUND: '域名解析不到', ECONNREFUSED: '连接被拒绝', ECONNRESET: '连接被重置', EBLOCKED: '这个地址不能检查' };
    const msg = e.userFacing ? e.message : map[e.code] || (String(e.code || '').startsWith('CERT') || /certificate/i.test(e.message) ? 'HTTPS 证书有问题' : '连接失败');
    return { ok: false, url: u.href, redirects, error: msg };
  }
}

// ---------- 各项分析（纯函数） ----------

/** 解析 robots.txt，返回分组和 Sitemap 列表。 */
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text).slice(0, 500_000).split(/\r?\n/).slice(0, 5000)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      if (current) current.rules.push({ type: key, path: value });
      lastWasAgent = false;
    } else if (key === 'sitemap') {
      if (value) sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

// robots 规则匹配：* 匹配任意字符，结尾的 $ 表示到此为止，其余按前缀匹配。
// 用线性的双指针算法，不用正则，避免对方网站用一串 * 让匹配卡死。
export function ruleMatches(rulePath, path) {
  if (!rulePath) return false;
  if (rulePath.length > 2000) return false;
  const anchored = rulePath.endsWith('$');
  const pat = (anchored ? rulePath.slice(0, -1) : rulePath).replace(/\*+/g, '*');
  const str = path.length > 2000 ? path.slice(0, 2000) : path;
  let pi = 0, si = 0, star = -1, mark = 0;
  while (si < str.length) {
    if (pi < pat.length && pat[pi] === '*') { star = pi++; mark = si; }
    else if (pi < pat.length && pat[pi] === str[si]) { pi++; si++; }
    else if (pi === pat.length && !anchored) return true; // 规则用完了：前缀匹配成立
    else if (star !== -1) { pi = star + 1; si = ++mark; }
    else return false;
  }
  while (pi < pat.length && pat[pi] === '*') pi++;
  return pi === pat.length;
}

/** 某个爬虫能不能抓某个路径。返回 {allowed, group: 'specific'|'wildcard'|'none'}. */
export function robotsAllows(parsed, botName, path = '/') {
  const name = botName.toLowerCase();
  const specific = parsed.groups.filter((g) => g.agents.some((a) => a !== '*' && (name === a || name.startsWith(a) || a.startsWith(name))));
  const wildcard = parsed.groups.filter((g) => g.agents.includes('*'));
  const used = specific.length ? specific : wildcard;
  const group = specific.length ? 'specific' : wildcard.length ? 'wildcard' : 'none';
  let best = null;
  for (const g of used) {
    for (const r of g.rules) {
      if (!ruleMatches(r.path, path)) continue;
      const len = r.path.length;
      if (!best || len > best.len || (len === best.len && r.type === 'allow')) best = { len, type: r.type };
    }
  }
  return { allowed: !best || best.type === 'allow', group };
}

function attr(tag, name) {
  const m = new RegExp(name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null;
}

function decodeEntities(s) {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } });
}

/** 从 HTML 里取标题、描述、robots 元标签、结构化数据、正文字数等。 */
export function analyzeHtml(html) {
  const out = {};
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  out.title = title ? decodeEntities(title[1]).replace(/\s+/g, ' ').trim() : '';
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  out.description = '';
  out.metaRobots = '';
  for (const tag of metas) {
    const name = (attr(tag, 'name') || '').toLowerCase();
    if (name === 'description' && !out.description) out.description = decodeEntities(attr(tag, 'content') || '').trim();
    if (name === 'robots' || name === 'baiduspider' || name === 'bytespider') out.metaRobots += ' ' + (attr(tag, 'content') || '').toLowerCase();
  }
  out.noindex = /noindex/.test(out.metaRobots);

  out.jsonLdTypes = [];
  out.jsonLdBroken = 0;
  const ldRe = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(html))) {
    try { collectTypes(JSON.parse(m[1].trim()), out.jsonLdTypes); } catch { out.jsonLdBroken++; }
  }
  out.jsonLdTypes = [...new Set(out.jsonLdTypes)].slice(0, 12);
  out.jsonLdCount = out.jsonLdTypes.length + out.jsonLdBroken;

  const scriptCount = (html.match(/<script\b/gi) || []).length;
  const bodyMatch = /<body[^>]*>([\s\S]*)/i.exec(html);
  const body = (bodyMatch ? bodyMatch[1] : html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  const text = decodeEntities(body).replace(/\s+/g, ' ').trim();
  out.textLength = text.replace(/\s/g, '').length;
  out.textSample = text.slice(0, 80);
  out.scriptCount = scriptCount;
  out.spaShell = /<div[^>]+id\s*=\s*["']?(app|root|__next|__nuxt)["']?[^>]*>\s*<\/div>/i.test(html);

  const links = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
  out.aboutLink = links.some((a) => /关于|联系|about|contact/i.test(a.replace(/<[^>]+>/g, ' ') + ' ' + (attr(a, 'href') || '')));
  return out;
}

function collectTypes(node, acc) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n) => collectTypes(n, acc)); return; }
  const t = node['@type'];
  if (typeof t === 'string') acc.push(t); else if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && acc.push(x));
  if (node['@graph']) collectTypes(node['@graph'], acc);
}

export function analyzeSitemap(xml) {
  const isIndex = /<sitemapindex\b/i.test(xml);
  const isUrlset = /<urlset\b/i.test(xml);
  const locs = [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]));
  return { valid: isIndex || isUrlset, isIndex, count: locs.length, locs };
}

// ---------- 组合成 8 项检查 ----------

const item = (id, name, status, summary, details = [], fix = '') => ({ id, name, status, summary, details, fix });

/**
 * 检查一个网址，返回 8 项结果。
 * @param {string} inputUrl 要检查的网址
 * @param {{fetcher?: Function, allowPrivate?: boolean}} [options]
 */
export async function runChecks(inputUrl, options = {}) {
  const allowPrivate = options.allowPrivate === true;
  const baseFetcher = options.fetcher || realFetcher;
  const fetcher = (url, o = {}) => baseFetcher(url, { ...o, allowPrivate });
  const page = normalizeUrl(inputUrl, { allowPrivate });
  const first = await fetcher(page.href);
  if (!first.ok) {
    return { ok: false, url: page.href, error: `打不开这个网址：${first.error}。请确认网址能在浏览器里正常打开。` };
  }
  const finalUrl = new URL(first.url);
  const origin = finalUrl.origin;
  const path = finalUrl.pathname || '/';
  const robotsPath = path + finalUrl.search; // robots 规则可以匹配查询参数

  const [robotsRes, ...probeRes] = await Promise.all([
    fetcher(origin + '/robots.txt'),
    ...PROBE_UAS.map((p) => fetcher(finalUrl.href, { ua: p.ua })),
  ]);

  const items = [];

  // 1 robots.txt
  let parsed = { groups: [], sitemaps: [] };
  const robotsIsText = robotsRes.ok && robotsRes.status === 200 && !/<html[\s>]/i.test(robotsRes.text.slice(0, 500));
  if (robotsIsText) parsed = parseRobots(robotsRes.text);
  {
    const rows = [...DOMESTIC_BOTS, ...OVERSEAS_BOTS].map((b) => ({ ...b, ...robotsAllows(parsed, b.ua, robotsPath) }));
    const blockedDomestic = rows.filter((r) => DOMESTIC_BOTS.some((d) => d.ua === r.ua) && !r.allowed);
    const blockedOverseas = rows.filter((r) => OVERSEAS_BOTS.some((d) => d.ua === r.ua) && !r.allowed);
    const details = rows.map((r) => `${r.ua}（${r.owner}）：${r.allowed ? '放行' : '禁止抓取这个页面'}`);
    if (!robotsRes.ok) {
      items.push(item(1, 'robots.txt', 'warn', `robots.txt 打不开（${robotsRes.error}）`, [], '确认 /robots.txt 能在浏览器里打开。打不开时各家爬虫的处理方式不同，最稳妥的是放一份明确的文件。'));
    } else if (!robotsIsText) {
      items.push(item(1, 'robots.txt', 'warn', robotsRes.status === 404 ? '没有 robots.txt' : `robots.txt 返回了 ${robotsRes.status}，或者内容是一张网页`,
        ['没有这份文件时，爬虫默认可以抓取，所以这一项不算不合格。'], '建议新建一份，对主要爬虫写明 Allow，并写上网站地图的地址。GEO学习网第 5 天的课里有可以直接用的配置：https://geoxuexi.net/start/day-5/'));
    } else if (blockedDomestic.length) {
      items.push(item(1, 'robots.txt', 'fail', `robots.txt 禁止了 ${blockedDomestic.map((r) => r.ua).join('、')}`, details, '找到对应的 Disallow 规则，改成 Allow，或者删掉这条规则。'));
    } else if (blockedOverseas.length) {
      items.push(item(1, 'robots.txt', 'pass', `国内 5 个主要爬虫都放行；海外的 ${blockedOverseas.map((r) => r.ua).join('、')} 被禁止`, details, '只做国内市场可以不管；做海外市场就要放行。'));
    } else {
      items.push(item(1, 'robots.txt', 'pass', '国内 5 个主要爬虫和 4 个海外 AI 爬虫都放行', details));
    }
  }

  // 2 防火墙（只能试探按名字拦截的规则）
  {
    const details = probeRes.map((r, i) => `用 ${PROBE_UAS[i].name} 的名字请求：${r.ok ? '返回 ' + r.status : r.error}`);
    const blocked = probeRes.filter((r) => !r.ok || r.status === 403 || r.status === 401 || r.status === 429 || r.status === 503 || r.status === 406);
    if (first.status === 200 && blocked.length) {
      items.push(item(2, '防火墙', 'warn', '普通访问正常，换成爬虫的名字就被拦了', details,
        '去 CDN 或安全设置里找“爬虫拦截”“Bot 防护”一类的规则。也有一种可能：防火墙只拦冒充的爬虫、放行真的。请到访问日志里搜 Bytespider，看真实请求返回的是不是 200。'));
    } else {
      items.push(item(2, '防火墙', 'manual', '没有发现按爬虫名字拦截的规则，但这一项要你自己看日志确认', details,
        '本工具只能换个名字试一次，看不到你的服务器日志。按 IP 或访问频率拦截的规则测不出来。请在访问日志里搜 Bytespider、Baiduspider，确认返回 200。'));
    }
  }

  // 3 正文、6 标题和描述、8 结构化数据 都来自页面 HTML
  const h = analyzeHtml(first.text);
  const xRobots = String(first.headers?.['x-robots-tag'] || '').toLowerCase();
  const noindex = h.noindex || /noindex/.test(xRobots);
  {
    const details = [`页面返回 ${first.status}`, `不运行 JavaScript 时能读到约 ${h.textLength} 个字`];
    if (h.textSample) details.push(`开头是：“${h.textSample}…”`);
    if (first.status !== 200) {
      items.push(item(3, '正文', 'fail', `页面返回 ${first.status}，爬虫读不到内容`, details, '先让这个网址能正常打开。'));
    } else if (noindex) {
      items.push(item(3, '正文', 'fail', '页面写了 noindex，等于告诉搜索引擎不要收录', details, '去掉页面里的 noindex（meta robots 标签或 X-Robots-Tag 响应头）。'));
    } else if (h.textLength < 200) {
      items.push(item(3, '正文', 'fail', '源代码里几乎没有正文，内容很可能靠 JavaScript 加载', details, '多数 AI 爬虫不运行 JavaScript。请改成服务端渲染或静态生成，让正文直接出现在网页源代码里。'));
    } else if (h.textLength < 600 && h.spaShell) {
      items.push(item(3, '正文', 'warn', '源代码里的正文偏少，部分内容可能靠 JavaScript 加载', details, '查看网页源代码，搜正文里的一句话。搜不到就说明那部分内容爬虫读不到。'));
    } else {
      items.push(item(3, '正文', 'pass', '正文直接写在网页源代码里', details));
    }
  }

  // 4 网站地图
  {
    const candidates = [...new Set([...parsed.sitemaps, origin + '/sitemap.xml'])].slice(0, 2);
    let found = null;
    let lastErr = '';
    for (const c of candidates) {
      let cu;
      try { cu = new URL(c, origin).href; } catch { continue; }
      const r = await fetcher(cu);
      if (r.ok && r.status === 200) {
        const s = analyzeSitemap(r.text);
        if (s.valid) { found = { url: cu, ...s, truncated: r.truncated }; break; }
        lastErr = '打开了，但内容不是网站地图的格式';
      } else {
        lastErr = r.ok ? `返回 ${r.status}` : r.error;
      }
    }
    if (!found) {
      items.push(item(4, '网站地图', 'fail', `没有找到网站地图（${lastErr || '打不开'}）`, candidates.map((c) => '试过：' + c),
        '大部分建站工具能自动生成网站地图。生成后在 robots.txt 里加一行 Sitemap: 加上它的网址。'));
    } else {
      const details = ['地址：' + found.url, found.isIndex ? `这是一份索引，里面有 ${found.count} 份子地图` : `里面有 ${found.count}${found.truncated ? '+' : ''} 个网址`];
      if (!parsed.sitemaps.length) details.push('robots.txt 里没有写 Sitemap 这一行，建议补上');
      if (!found.isIndex && !found.truncated && path !== '/') {
        const norm = (x) => x.replace(/\/+$/, '');
        details.push(found.locs.some((l) => norm(l) === norm(finalUrl.origin + path)) ? '你检查的这个页面在地图里' : '你检查的这个页面不在地图里，请确认是不是漏了');
      }
      items.push(item(4, '网站地图', 'pass', found.isIndex ? `有网站地图（索引，${found.count} 份子地图）` : `有网站地图，${found.count}${found.truncated ? '+' : ''} 个网址`, details,
        '再人工看一眼：首页、服务介绍和你最重要的文章是不是都在里面。'));
    }
  }

  // 5 提交搜索引擎（查不了）
  items.push(item(5, '提交搜索引擎', 'manual', '这一项工具查不了，要你登录站长平台确认', [],
    '到百度搜索资源平台、搜狗站长平台、必应站长工具，验证网站并提交网站地图。'));

  // 6 标题和描述
  {
    const details = [`标题（${h.title.length} 字）：${h.title || '没有'}`, `描述（${h.description.length} 字）：${h.description ? h.description.slice(0, 120) : '没有'}`];
    const fix = '标题写清这一页讲什么，每页不同；描述用一两句话直接回答这一页的问题。';
    if (!h.title) items.push(item(6, '标题和描述', 'fail', '页面没有标题', details, fix));
    else if (!h.description) items.push(item(6, '标题和描述', 'warn', '有标题，没有描述', details, fix));
    else if (h.title.length < 5 || h.description.length < 20) items.push(item(6, '标题和描述', 'warn', '标题或描述太短，说不清这一页讲什么', details, fix));
    else items.push(item(6, '标题和描述', 'pass', '标题和描述都有', [...details, '工具一次只看一个页面。“每页是否不同”请换几个页面再查。']));
  }

  // 7 基础信息页（查不了）
  items.push(item(7, '基础信息页', 'manual', h.aboutLink ? '页面上有“关于”或“联系”的链接，内容对不对要你自己看' : '页面上没找到“关于”或“联系”的链接',
    [], '打开“关于我们”或“联系我们”，核对名称、地址、电话、营业时间、主营业务，再和点评平台、地图上的信息逐项对一遍。'));

  // 8 结构化数据
  {
    if (h.jsonLdTypes.length) {
      const details = ['类型：' + h.jsonLdTypes.join('、')];
      if (h.jsonLdBroken) details.push(`另有 ${h.jsonLdBroken} 段格式有错，机器读不了`);
      items.push(item(8, '结构化数据', h.jsonLdBroken ? 'warn' : 'pass', `有结构化数据（${h.jsonLdTypes.slice(0, 4).join('、')}）`, details, h.jsonLdBroken ? '把出错的那段代码贴到 validator.schema.org 里检查。' : ''));
    } else if (h.jsonLdBroken) {
      items.push(item(8, '结构化数据', 'fail', '有结构化数据的代码，但格式有错，机器读不了', [], '把代码贴到 validator.schema.org 里检查。'));
    } else {
      items.push(item(8, '结构化数据', 'warn', '这个页面没有结构化数据', [], '首页建议加 Organization 或 LocalBusiness，文章页加 Article。它是加分项，优先级排在前面几项之后。'));
    }
  }

  const count = (s) => items.filter((i) => i.status === s).length;
  return {
    ok: true,
    url: finalUrl.href,
    redirected: first.redirects.length > 0 ? page.href : null,
    https: finalUrl.protocol === 'https:',
    checkedAt: new Date().toISOString(),
    summary: { pass: count('pass'), warn: count('warn'), fail: count('fail'), manual: count('manual') },
    items,
  };
}
