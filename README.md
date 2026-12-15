<div align="center">

<a href="https://geoxuexi.net"><img src="assets/logo.svg" width="88" height="88" alt="GEO学习网"></a>

<h1>GEO学习网 · 开源工具</h1>

<p><b>AI 爬虫进得来、读得到你的网站吗？</b></p>

<p>AI 爬虫检测和 GEO 提示词生成器：配合 7 天 GEO 课程使用的两个免费工具</p>

<p>
  <a href="https://github.com/geoxuexi/geo-tools/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/geoxuexi/geo-tools?style=flat&logo=github&color=yellow"></a>
  <a href="https://github.com/geoxuexi/geo-tools/commits/main"><img alt="最近更新" src="https://img.shields.io/github/last-commit/geoxuexi/geo-tools?label=%E6%9C%80%E8%BF%91%E6%9B%B4%E6%96%B0&color=brightgreen"></a>
  <a href="LICENSE"><img alt="MIT 协议" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="Node.js 18 及以上" src="https://img.shields.io/badge/node-%E2%89%A518-339933?logo=nodedotjs&logoColor=white">
  <img alt="零依赖" src="https://img.shields.io/badge/dependencies-0-success">
  <img alt="欢迎提 PR" src="https://img.shields.io/badge/PRs-welcome-ff69b4">
  <a href="https://geoxuexi.net"><img alt="官网 geoxuexi.net" src="https://img.shields.io/badge/%E5%AE%98%E7%BD%91-geoxuexi.net-0f6b5c"></a>
</p>

<p>
  <a href="https://geoxuexi.net/tools/site-check/">在线使用</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#8-项分别查什么">8 项检查</a> ·
  <a href="https://geoxuexi.net/start/">7 天免费课程</a> ·
  <a href="https://geoxuexi.net/data/">AI 引用榜</a>
</p>

</div>

---

[GEO学习网](https://geoxuexi.net) 的免费工具，配合 7 天 GEO（生成式引擎优化）课程使用。GEO 研究的是怎样让豆包、DeepSeek、通义千问、腾讯元宝这类 AI 在回答问题时引用你的内容。

| 工具 | 做什么 | 对应课程 | 怎么用 |
|---|---|---|---|
| **AI 爬虫检测** `ai-crawler-check` | 输入一个网址，按 8 项检查 AI 爬虫进不进得来、读不读得到 | [第 5 天](https://geoxuexi.net/start/day-5/) | [网页版](https://geoxuexi.net/tools/site-check/)、命令行、Node.js 库 |
| **GEO 提示词生成器** | 输入品牌和行业，生成 20 个左右客户会问 AI 的问题（提示词）和一张记录表 | [第 2 天](https://geoxuexi.net/start/day-2/) | [网页版](https://geoxuexi.net/tools/checkup/)、[单文件离线版](prompt-generator/index.html) |

## 特性

- **对着国内 AI 来**：逐个检查百度、字节跳动、搜狗、神马、华为的爬虫，附带 4 个海外 AI 爬虫
- **8 项检查对应一节课**：每一项为什么查、不合格怎么改，[第 5 天的课](https://geoxuexi.net/start/day-5/)里都有讲解
- **查不了的就说查不了**：防火墙、搜索引擎提交、基础信息这 3 项只给自查方法，不给假结论
- **零依赖**：一个文件的核心逻辑，Node.js 18 以上直接跑，网页、命令行、代码里都能用
- **默认安全**：拒绝内网地址，限制响应大小和超时，可以放心接进自己的服务

## AI 爬虫检测

文章写好了，AI 还是不提你。在怀疑内容之前，先确认一件更基础的事：AI 的爬虫能不能进入你的网站，进来以后读不读得到正文。

### 快速开始

**不想装任何东西**：打开 [geoxuexi.net/tools/site-check/](https://geoxuexi.net/tools/site-check/)，填网址。

**命令行**（需要 Node.js 18 或更高版本）：

```bash
npx github:geoxuexi/geo-tools https://example.com
```

**在自己的程序里调用**：

```bash
npm install github:geoxuexi/geo-tools
```

```js
import { runChecks } from 'ai-crawler-check';

const result = await runChecks('https://example.com/about/');
console.log(result.summary); // { pass: 5, warn: 0, fail: 0, manual: 3 }
for (const item of result.items) console.log(item.id, item.status, item.summary);
```

### 输出长什么样

```text
检查的网址：https://example.com/
合格 4 项，建议改 1 项，不合格 0 项，需要你自己查 3 项。

✓ 合格    1. robots.txt：国内 5 个主要爬虫和 4 个海外 AI 爬虫都放行
? 需自查  2. 防火墙：没有发现按爬虫名字拦截的规则，但这一项要你自己看日志确认
✓ 合格    3. 正文：正文直接写在网页源代码里
✓ 合格    4. 网站地图：有网站地图，98 个网址
? 需自查  5. 提交搜索引擎：这一项工具查不了，要你登录站长平台确认
✓ 合格    6. 标题和描述：标题和描述都有
? 需自查  7. 基础信息页：页面上有“关于”或“联系”的链接，内容对不对要你自己看
! 建议改  8. 结构化数据：这个页面没有结构化数据
```

每一项下面还会列出细节和改法。加 `--json` 输出 JSON；有不合格项时退出码是 1，可以接进持续集成。

### 8 项分别查什么

| # | 检查项 | 工具怎么查 | 自动出结论 |
|---|---|---|:---:|
| 1 | robots.txt | 逐个判断 Baiduspider（百度）、Bytespider（字节跳动）、Sogou web spider（搜狗）、YisouSpider（神马搜索）、PetalBot（华为）能不能抓这个页面，附带 GPTBot、ClaudeBot、PerplexityBot、Google-Extended | 是 |
| 2 | 防火墙 | 把名字换成 Bytespider 和 Baiduspider 各请求一次，看是否按名字拦截 | 一半 |
| 3 | 正文 | 不运行 JavaScript 时源代码里有多少字；页面状态码；有没有 noindex | 是 |
| 4 | 网站地图 | 找 robots.txt 里的 Sitemap 或 /sitemap.xml，数网址，看被查页面在不在里面 | 是 |
| 5 | 提交搜索引擎 | 查不了，给出自查方法 | 否 |
| 6 | 标题和描述 | 有没有、是不是太短 | 是 |
| 7 | 基础信息页 | 只看有没有“关于”“联系”的链接，内容要人核对 | 否 |
| 8 | 结构化数据 | 找 JSON-LD，列出类型，指出格式错误 | 是 |

### 它查不了什么

- **看不到你的后台**。服务器日志、CDN 设置、站长平台都要你自己登录去看，所以第 2、5、7 项最好的结果也只是“需自查”。
- **第 2 项没被拦，不等于真的爬虫进得来**。按 IP 和访问频率拦截的规则，换个名字试不出来。反过来，被拦也可能是防火墙只拦冒充的爬虫。以访问日志里的真实请求为准。
- **不运行 JavaScript**。它判断的是“爬虫不运行脚本时能读到什么”，和你在浏览器里看到的页面可能不一样。
- **全部合格只说明门是开的**。AI 用不用你的内容，取决于内容本身和别的网站怎么写你。
- 国内 5 个爬虫的名单来自社区整理，各家没有逐一公开它们分别对应哪个 AI 产品。

### 它会向被查的网站发什么请求

一次检查发出 5 到 6 次请求：用自己的名字 `ai-crawler-check` 读页面、robots.txt 和网站地图，再把名字换成 Bytespider 和 Baiduspider 各请求一次页面。请只检查你自己的网站，或者你有权检查的网站。

### 安全

这个库会替调用者抓取任意网址，所以默认只允许 http 和 https 的默认端口，并且拒绝内网、回环、链路本地和云元数据地址；域名解析结果在连接时检查，每一次跳转重新检查。单个响应最多读 1.5 MB，8 秒超时。检查自己的本地或测试环境时，可以显式打开：

```bash
npx github:geoxuexi/geo-tools http://localhost:4321/ --allow-private
```

不要在对外提供的服务里打开这个选项。

## GEO 提示词生成器

这里说的提示词，就是客户会拿去问 AI 的问题。

给品牌做一次 AI 体检，最花时间的是第一步：想出一份覆盖全面的问题清单。很多人只想到“XX 公司怎么样”，而真正决定生意的是“杭州哪家宠物医院好”这类不带名字的问题。

[prompt-generator/index.html](prompt-generator/index.html) 是一个单独的 HTML 文件，下载后双击就能用，不联网。填品牌名、品类、城市，它按五类生成问题（品牌直问、品类推荐、对比、场景与需求、口碑与风险），并导出一张可以用 Excel 或 WPS 打开的记录表。

怎么问、怎么记、怎么算提及率，见[第 2 天的课](https://geoxuexi.net/start/day-2/)。

## 开发

```bash
git clone https://github.com/geoxuexi/geo-tools.git
cd geo-tools
npm test
```

没有第三方依赖。测试会在本机起一个临时网站，把真实的联网路径跑一遍，不访问外网。

欢迎提 issue：某个网站的检查结果不对、国内爬虫名单有更新、想加新的检查项，都可以。

## 相关

- [GEO学习网](https://geoxuexi.net)：7 天免费课程，每一步都有出处
- [geo-course](https://github.com/geoxuexi/geo-course)：课程大纲、每天的要点和动手清单、可以直接用的模板
- [AI 引用榜](https://geoxuexi.net/data/)：每周用固定问题实测国内 AI 引用了哪些网站，数据公开

## 协议

代码采用 [MIT 协议](LICENSE)。
