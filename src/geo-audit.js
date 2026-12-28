// GEO 四项体检（geo-tools）的核心逻辑：robots.txt、llms.txt / sitemap.xml、JSON-LD、首屏可读性。
// GEO学习网出品。没有第三方依赖，需要 Node.js 18 或更高版本。
// 抓取、robots 解析和 HTML 分析复用 src/crawler-check.js，原有 8 项检查保持不变。
import {
  analyzeHtml,
  analyzeSitemap,
  normalizeUrl,
  parseRobots,
  realFetcher,
  robotsAllows,
} from './crawler-check.js';

export {
  runChecks,
  parseRobots,
  robotsAllows,
  analyzeHtml,
  analyzeSitemap,
  normalizeUrl,
  realFetcher,
} from './crawler-check.js';

export const GUIDES = {
  siteCheck: 'https://geoxuexi.net/tools/site-check/',
  schema: 'https://geoxuexi.net/qa/schema/',
  day5: 'https://geoxuexi.net/start/day-5/',
  geoVsSeo: 'https://geoxuexi.net/learn/geo-vs-seo/',
  doubao: 'https://geoxuexi.net/ai/doubao/',
  deepseek: 'https://geoxuexi.net/ai/deepseek/',
};

export const AI_BOTS = [
  { ua: 'OAI-SearchBot', owner: 'OpenAI 搜索', region: 'global' },
  { ua: 'GPTBot', owner: 'OpenAI 训练', region: 'global' },
  { ua: 'ChatGPT-User', owner: 'ChatGPT 浏览', region: 'global' },
  { ua: 'PerplexityBot', owner: 'Perplexity', region: 'global' },
  { ua: 'ClaudeBot', owner: 'Anthropic', region: 'global' },
  { ua: 'Google-Extended', owner: 'Google Gemini', region: 'global' },
  { ua: 'Bytespider', owner: '字节跳动 / 豆包', region: 'cn' },
  { ua: 'Baiduspider', owner: '百度', region: 'cn' },
  { ua: 'Sogou web spider', owner: '搜狗', region: 'cn' },
  { ua: 'YisouSpider', owner: '神马搜索', region: 'cn' },
  { ua: 'PetalBot', owner: '华为', region: 'cn' },
];

export const SCHEMA_FOCUS = ['Article', 'FAQPage', 'BreadcrumbList', 'Organization', 'WebSite', 'LocalBusiness'];

const TOOL_UA = 'Mozilla/5.0 (compatible; geo-tools/0.2; +https://github.com/geoxuexi/geo-tools)';

const check = (id, name, status, summary, details = [], fix = '', guide = '') => ({
  id, name, status, summary, details, fix, guide,
});

function looksLikeHtml(text) {
  return /<html[\s>]/i.test(String(text || '').slice(0, 500));
}

function isPlainOk(res) {
  return res.ok && res.status === 200 && !looksLikeHtml(res.text);
}

/** 解析 llms.txt 的基本结构：标题、摘要、链接。 */
export function analyzeLlmsTxt(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);
  const heading = (lines.find((l) => /^#\s+\S/.test(l)) || '').replace(/^#\s+/, '').trim();
  const summary = (lines.find((l) => /^>\s+\S/.test(l)) || '').replace(/^>\s+/, '').trim();
  const links = [...raw.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ title: m[1], url: m[2] }));
  const sections = lines.filter((l) => /^##\s+\S/.test(l)).length;
  return {
    heading,
    summary,
    links: links.length,
    sections,
    valid: Boolean(heading) && (links.length > 0 || raw.trim().length >= 40),
  };
}

function decodeEntities(s) {
  return String(s)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      try { return String.fromCodePoint(Number(n)); } catch { return ''; }
    });
}

function visibleText(html) {
  const bodyMatch = /<body[^>]*>([\s\S]*)/i.exec(html);
  const body = (bodyMatch ? bodyMatch[1] : html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<dialog\b[\s\S]*?<\/dialog>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(body).replace(/\s+/g, ' ').trim();
}

/** 中英混合的“词”计数：连续拉丁词算 1，每个汉字算 1。 */
export function countUnits(text) {
  const s = String(text || '');
  const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
  const latin = (s.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?/g) || []).length;
  return cjk + latin;
}

export function takeLead(text, limit = 150) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return { lead: '', units: 0 };
  const chars = [...s];
  let units = 0;
  let i = 0;
  let buf = '';
  while (i < chars.length && units < limit) {
    const ch = chars[i];
    if (/[\u3400-\u9fff]/.test(ch)) {
      buf += ch;
      units++;
      i++;
      continue;
    }
    if (/[A-Za-z0-9]/.test(ch)) {
      let word = '';
      while (i < chars.length && /[A-Za-z0-9']/.test(chars[i])) { word += chars[i]; i++; }
      buf += word;
      units++;
      continue;
    }
    buf += ch;
    i++;
  }
  return { lead: buf.trim(), units: countUnits(s) };
}

export function extractH1(html) {
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (!m) return '';
  return decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function collectJsonLd(html) {
  const types = [];
  const blocks = [];
  let broken = 0;
  const ldRe = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(html))) {
    const raw = m[1].trim();
    try {
      const data = JSON.parse(raw);
      const found = [];
      collectTypes(data, found);
      types.push(...found);
      blocks.push({ ok: true, types: [...new Set(found)] });
    } catch {
      broken++;
      blocks.push({ ok: false, types: [] });
    }
  }
  return { types: [...new Set(types)], broken, blocks: blocks.length };
}

function collectTypes(node, acc) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n) => collectTypes(n, acc)); return; }
  const t = node['@type'];
  if (typeof t === 'string') acc.push(t);
  else if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && acc.push(x));
  if (node['@graph']) collectTypes(node['@graph'], acc);
}

async function fetchSitemap(fetcher, origin, parsed) {
  const candidates = [...new Set([...(parsed.sitemaps || []), origin + '/sitemap.xml'])].slice(0, 3);
  let lastErr = '';
  for (const c of candidates) {
    let href;
    try { href = new URL(c, origin).href; } catch { continue; }
    const r = await fetcher(href);
    if (r.ok && r.status === 200) {
      const s = analyzeSitemap(r.text);
      if (s.valid) return { found: { url: href, ...s, truncated: r.truncated }, lastErr, candidates };
      lastErr = '打开了，但内容不是网站地图格式';
    } else {
      lastErr = r.ok ? `返回 ${r.status}` : r.error;
    }
  }
  return { found: null, lastErr, candidates };
}

function robotsCheck(robotsRes, parsed, robotsPath) {
  const rows = AI_BOTS.map((b) => ({ ...b, ...robotsAllows(parsed, b.ua, robotsPath) }));
  const blocked = rows.filter((r) => !r.allowed);
  const blockedCn = blocked.filter((r) => r.region === 'cn');
  const details = rows.map((r) => `${r.ua}（${r.owner}）：${r.allowed ? '放行' : '禁止抓取这个页面'}`);
  const guide = GUIDES.day5;

  if (!robotsRes.ok) {
    return check('robots', 'robots.txt AI 爬虫放行', 'warn', `robots.txt 打不开（${robotsRes.error}）`, details,
      '确认 /robots.txt 能打开。打不开时各家处理不同，最稳妥是放一份明确 Allow 主流 AI 爬虫的文件。', guide);
  }
  const robotsIsText = robotsRes.status === 200 && !looksLikeHtml(robotsRes.text);
  if (!robotsIsText) {
    return check('robots', 'robots.txt AI 爬虫放行', 'warn',
      robotsRes.status === 404 ? '没有 robots.txt，爬虫默认可以抓取' : `robots.txt 返回了 ${robotsRes.status}，或内容是一张网页`,
      ['没有这份文件时不算不合格，但建议写明对 GPTBot、Bytespider、Baiduspider 等的态度。', ...details],
      '新建 robots.txt，对国内外主流 AI 爬虫写 Allow，并加上 Sitemap 行。国内抓取还要单独核对豆包相关爬虫。',
      GUIDES.doubao);
  }
  if (blockedCn.length) {
    return check('robots', 'robots.txt AI 爬虫放行', 'fail',
      `robots.txt 禁止了国内爬虫：${blockedCn.map((r) => r.ua).join('、')}`, details,
      '找到对应 Disallow，改成 Allow 或删掉。国内 AI 搜索依赖这些爬虫进站。', GUIDES.doubao);
  }
  if (blocked.length) {
    return check('robots', 'robots.txt AI 爬虫放行', 'warn',
      `国内爬虫都放行；仍禁止了 ${blocked.map((r) => r.ua).join('、')}`, details,
      '只做国内市场可以评估是否放行海外 AI 爬虫；要被 ChatGPT、Perplexity、Claude 引用，需要放行对应 UA。',
      GUIDES.deepseek);
  }
  return check('robots', 'robots.txt AI 爬虫放行', 'pass',
    `已检查的 ${rows.length} 个国内外 AI 爬虫都放行`, details, '', guide);
}

function discoveryCheck(llmsRes, sitemap) {
  const details = [];
  let llms = null;
  const llmsOk = isPlainOk(llmsRes);
  if (llmsOk) {
    llms = analyzeLlmsTxt(llmsRes.text);
    details.push(`llms.txt：${llmsRes.url || '/llms.txt'}，标题「${llms.heading || '无'}」，${llms.links} 个链接`);
    if (llms.summary) details.push(`摘要：${llms.summary.slice(0, 120)}`);
  } else {
    details.push(`llms.txt：${llmsRes.ok ? `返回 ${llmsRes.status}` : llmsRes.error || '打不开'}`);
  }

  if (sitemap.found) {
    details.push(`sitemap：${sitemap.found.url}，${sitemap.found.isIndex ? sitemap.found.count + ' 份子地图' : sitemap.found.count + (sitemap.found.truncated ? '+' : '') + ' 个网址'}`);
  } else {
    details.push(`sitemap：没有找到（${sitemap.lastErr || '打不开'}）`);
    details.push(...sitemap.candidates.map((c) => '试过：' + c));
  }

  if (!sitemap.found && !llmsOk) {
    return check('discovery', 'llms.txt 与 sitemap.xml', 'fail', '既没有可用的网站地图，也没有 llms.txt', details,
      '先生成 sitemap.xml 并写进 robots.txt；再按 llms.txt 约定放一份站点说明，方便模型找到关键页面。', GUIDES.siteCheck);
  }
  if (!sitemap.found) {
    return check('discovery', 'llms.txt 与 sitemap.xml', 'fail', '没有找到网站地图', details,
      '大部分建站工具能自动生成 sitemap.xml。生成后在 robots.txt 加一行 Sitemap。', GUIDES.day5);
  }
  if (!llmsOk) {
    return check('discovery', 'llms.txt 与 sitemap.xml', 'warn', '有网站地图，但没有可用的 llms.txt', details,
      '在站点根目录放 llms.txt：第一行用 # 写站点名，随后用列表链到最重要的页面。这是给模型看的目录，不是替代 sitemap。',
      GUIDES.siteCheck);
  }
  if (!llms.valid) {
    return check('discovery', 'llms.txt 与 sitemap.xml', 'warn', 'llms.txt 能打开，但缺少标题或链接', details,
      'llms.txt 建议以 # 标题开头，并用 Markdown 链接列出核心页面。', GUIDES.siteCheck);
  }
  if (sitemap.found.count === 0) {
    return check('discovery', 'llms.txt 与 sitemap.xml', 'warn', '网站地图是空的', details,
      '确认 sitemap 里至少包含首页和你希望被引用的页面。', GUIDES.day5);
  }
  return check('discovery', 'llms.txt 与 sitemap.xml', 'pass',
    `llms.txt 结构可用，网站地图含 ${sitemap.found.isIndex ? sitemap.found.count + ' 份子地图' : sitemap.found.count + ' 个网址'}`,
    details, '', GUIDES.siteCheck);
}

function schemaCheck(html) {
  const ld = collectJsonLd(html);
  const hit = SCHEMA_FOCUS.filter((t) => ld.types.includes(t));
  const details = [];
  if (ld.types.length) details.push('类型：' + ld.types.join('、'));
  details.push(`JSON-LD 块：${ld.blocks}，其中格式错误 ${ld.broken}`);
  if (hit.length) details.push('GEO 常用类型：' + hit.join('、'));
  else if (ld.types.length) details.push('未看到 Article / FAQPage / BreadcrumbList / Organization 等常用类型');

  if (ld.broken && !ld.types.length) {
    return check('schema', 'JSON-LD / Schema', 'fail', '有结构化数据代码，但格式有错，机器读不了', details,
      '把出错的 JSON-LD 贴到校验工具里修。结构化数据要和页面可见内容一致。', GUIDES.schema);
  }
  if (!ld.types.length) {
    return check('schema', 'JSON-LD / Schema', 'warn', '这个页面没有 JSON-LD 结构化数据', details,
      '首页可加 Organization 或 WebSite，文章页加 Article，有问答再加 FAQPage。它是加分项，排在爬虫和正文之后。',
      GUIDES.schema);
  }
  if (ld.broken) {
    return check('schema', 'JSON-LD / Schema', 'warn', `有结构化数据（${ld.types.slice(0, 4).join('、')}），另有 ${ld.broken} 段格式错误`, details,
      '修好无法解析的那段 JSON-LD，避免机器整段丢弃。', GUIDES.schema);
  }
  if (!hit.length) {
    return check('schema', 'JSON-LD / Schema', 'warn', `有结构化数据（${ld.types.slice(0, 4).join('、')}），但缺少常用 GEO 类型`, details,
      '按页面类型补 Article、FAQPage、BreadcrumbList 或 Organization。', GUIDES.schema);
  }
  return check('schema', 'JSON-LD / Schema', 'pass', `解析到 ${ld.types.slice(0, 5).join('、')}`, details, '', GUIDES.schema);
}

function readabilityCheck(page, html) {
  const h = analyzeHtml(html);
  const h1 = extractH1(html);
  const text = visibleText(html);
  const lead = takeLead(text, 150);
  const xRobots = String(page.headers?.['x-robots-tag'] || '').toLowerCase();
  const noindex = h.noindex || /noindex/.test(xRobots);
  const details = [
    `页面返回 ${page.status}`,
    `标题：${h.title || '没有'}`,
    `描述：${h.description ? h.description.slice(0, 120) : '没有'}`,
    `H1：${h1 || '没有'}`,
    `不运行 JavaScript 时约 ${h.textLength} 字，全文约 ${lead.units} 个词/字`,
  ];
  if (lead.lead) details.push(`首屏约 150 词/字：${lead.lead.slice(0, 180)}${lead.lead.length > 180 ? '…' : ''}`);
  if (h.spaShell) details.push('检测到空的 app/root/__next/__nuxt 容器，像客户端渲染空壳');

  const guide = GUIDES.geoVsSeo;
  if (page.status !== 200) {
    return check('readability', '首屏答案与 SSR 可读性', 'fail', `页面返回 ${page.status}，爬虫读不到内容`, details,
      '先让这个网址返回 200。多数 AI 爬虫不运行 JavaScript，只读初始 HTML。', GUIDES.day5);
  }
  if (noindex) {
    return check('readability', '首屏答案与 SSR 可读性', 'fail', '页面写了 noindex，等于告诉检索系统不要收录', details,
      '去掉 meta robots 或 X-Robots-Tag 里的 noindex。', GUIDES.day5);
  }
  if (h.spaShell && h.textLength < 200) {
    return check('readability', '首屏答案与 SSR 可读性', 'fail', '初始 HTML 几乎是空壳，正文很可能靠 JavaScript 加载', details,
      '改成服务端渲染或静态生成，让标题、H1 和开头答案直接出现在源代码里。', guide);
  }
  if (h.textLength < 200) {
    return check('readability', '首屏答案与 SSR 可读性', 'fail', '源代码里几乎没有正文', details,
      '打开“查看网页源代码”，确认首屏答案不依赖脚本注入。', guide);
  }

  const missing = [];
  if (!h.title) missing.push('标题');
  if (!h.description) missing.push('描述');
  if (!h1) missing.push('H1');
  if (lead.units < 40) missing.push('首屏正文');

  if (missing.length) {
    return check('readability', '首屏答案与 SSR 可读性', 'warn', `初始 HTML 可读，但缺少${missing.join('、')}`, details,
      '每页写清 title、meta description 和唯一 H1，并在开头直接回答这一页的问题。', GUIDES.day5);
  }
  if (h.title.length < 5 || h.description.length < 20) {
    return check('readability', '首屏答案与 SSR 可读性', 'warn', '标题或描述太短，说不清这一页讲什么', details,
      '标题写清这一页回答什么问题，描述用一两句话给出答案。', GUIDES.day5);
  }
  return check('readability', '首屏答案与 SSR 可读性', 'pass', '初始 HTML 含标题、描述、H1 和可读的首屏正文', details, '', guide);
}

/**
 * 对一个网址做 4 项 GEO 体检。
 * @param {string} inputUrl
 * @param {{fetcher?: Function, allowPrivate?: boolean}} [options]
 */
export async function runAudit(inputUrl, options = {}) {
  const allowPrivate = options.allowPrivate === true;
  const baseFetcher = options.fetcher || ((url, o = {}) => realFetcher(url, { ...o, ua: o.ua || TOOL_UA }));
  const fetcher = (url, o = {}) => baseFetcher(url, { ...o, allowPrivate, ua: o.ua || TOOL_UA });
  const pageUrl = normalizeUrl(inputUrl, { allowPrivate });
  const first = await fetcher(pageUrl.href);
  if (!first.ok) {
    return { ok: false, url: pageUrl.href, error: `打不开这个网址：${first.error}。请确认网址能在浏览器里正常打开。` };
  }

  const finalUrl = new URL(first.url);
  const origin = finalUrl.origin;
  const robotsPath = (finalUrl.pathname || '/') + finalUrl.search;

  const [robotsRes, llmsRes] = await Promise.all([
    fetcher(origin + '/robots.txt'),
    fetcher(origin + '/llms.txt'),
  ]);

  let parsed = { groups: [], sitemaps: [] };
  if (isPlainOk(robotsRes)) parsed = parseRobots(robotsRes.text);
  const sitemap = await fetchSitemap(fetcher, origin, parsed);

  const checks = [
    robotsCheck(robotsRes, parsed, robotsPath),
    discoveryCheck({ ...llmsRes, url: origin + '/llms.txt' }, sitemap),
    schemaCheck(first.text || ''),
    readabilityCheck(first, first.text || ''),
  ];

  const count = (s) => checks.filter((c) => c.status === s).length;
  return {
    ok: true,
    tool: 'geo-tools',
    version: '0.2.0',
    url: finalUrl.href,
    redirected: first.redirects?.length ? pageUrl.href : null,
    https: finalUrl.protocol === 'https:',
    checkedAt: new Date().toISOString(),
    summary: { pass: count('pass'), warn: count('warn'), fail: count('fail') },
    checks,
  };
}
