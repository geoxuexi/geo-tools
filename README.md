<div align="center">

<a href="https://geoxuexi.net/"><img src="assets/logo.svg" width="88" height="88" alt="GEO学习网"></a>

<h1>geo-tools</h1>

<p><b>一条 npx 命令，检查网站能不能被 AI 爬虫读到、读懂、引用。</b></p>

<p>
  <a href="https://github.com/geoxuexi/geo-tools/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/geoxuexi/geo-tools?style=flat&logo=github&color=yellow"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="Node.js 18+" src="https://img.shields.io/badge/node-%E2%89%A518-339933?logo=nodedotjs&logoColor=white">
  <img alt="0 dependencies" src="https://img.shields.io/badge/dependencies-0-success">
</p>

<p>
  <img src="assets/demo.svg" width="860" alt="geo-tools 对 geoxuexi.net 跑出 4 项合格的终端演示">
</p>

<p>
  <code>npx github:geoxuexi/geo-tools https://example.com</code>
</p>

<p>
  不想装 Node？用<a href="https://geoxuexi.net/tools/site-check/">网页免安装版</a>
</p>

</div>

---

`geo-tools` 是 GEO学习网的零依赖命令行。对任意公开网址做 4 项体检：`robots.txt` 是否放行国内外 AI 爬虫、有没有 `llms.txt` 和 `sitemap.xml`、页面里的 JSON-LD 能不能解析、初始 HTML 里有没有标题和首屏答案。不运行 JavaScript，看到的就是多数 AI 爬虫能读到的内容。

## 快速开始

需要 Node.js 18 或更高版本：

```bash
npx github:geoxuexi/geo-tools https://example.com
npx github:geoxuexi/geo-tools https://example.com --format markdown
npx github:geoxuexi/geo-tools https://example.com --format json
```

有不合格项时退出码是 1，方便接进 CI。`--format` 默认是 `terminal`。

## 4 项查什么

| # | 检查 | 看什么 |
|---|---|---|
| 1 | robots.txt | `OAI-SearchBot`、`GPTBot`、`ChatGPT-User`、`PerplexityBot`、`ClaudeBot`、`Google-Extended`、`Bytespider`、`Baiduspider` 等是否放行 |
| 2 | llms.txt / sitemap.xml | 文件在不在、标题和链接是否像样、网站地图是不是 urlset / sitemapindex |
| 3 | JSON-LD / Schema | 解析 `Article`、`FAQPage`、`BreadcrumbList`、`Organization` 等类型，标出坏掉的 JSON |
| 4 | 首屏可读性 | 是不是客户端空壳；title / description / H1；初始 HTML 前约 150 词/字 |

每一项不合格或建议改时，终端和 Markdown 都会给出改法和对应教程链接。

## 原来的工具还在

- **AI 爬虫检测**（8 项，含防火墙试探）：`npx --package github:geoxuexi/geo-tools ai-crawler-check https://example.com`
- **GEO 提示词生成器**：[`prompt-generator/index.html`](prompt-generator/index.html)，单文件离线可用

```js
import { runChecks } from 'geo-tools';
import { runAudit } from 'geo-tools/audit';
```

包从 GitHub 安装后，默认导出仍是原来的 `runChecks`。

## 开发

```bash
git clone https://github.com/geoxuexi/geo-tools.git
cd geo-tools
npm test
node ./bin/geo-tools.js https://example.com
```

默认拒绝内网地址。检查自己的本地站点时加 `--allow-private`。

## 相关教程与工具

- [7 天免费课程](https://geoxuexi.net/start/)：从零走完一遍 GEO
- [第 2 天：品牌 AI 体检](https://geoxuexi.net/start/day-2/)：先列出客户会问 AI 的问题
- [第 4 天：答案写在开头](https://geoxuexi.net/start/day-4/)：首屏就要能被摘走
- [第 5 天：8 项技术检查](https://geoxuexi.net/start/day-5/)：robots.txt、正文、网站地图
- [第 7 天：复测有没有效果](https://geoxuexi.net/start/day-7/)
- [GEO 和 SEO 的区别](https://geoxuexi.net/learn/geo-vs-seo/)：先让爬虫找得到，再谈引用
- [怎么衡量 GEO](https://geoxuexi.net/learn/measure-geo/)
- [结构化数据有用吗](https://geoxuexi.net/qa/schema/)
- [怎么让豆包推荐你](https://geoxuexi.net/ai/doubao/)
- [怎么让 DeepSeek 推荐你](https://geoxuexi.net/ai/deepseek/)
- [AI 引用榜](https://geoxuexi.net/data/)：每周公开实测
- [GEO 术语百科](https://geoxuexi.net/glossary/)
- [提示词生成器网页版](https://geoxuexi.net/tools/checkup/)
- [GEO 监测工具怎么选](https://geoxuexi.net/tools/monitoring/)
- [课程目录](https://geoxuexi.net/courses/)

## 协议

[MIT](LICENSE)
