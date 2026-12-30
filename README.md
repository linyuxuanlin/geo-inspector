# GEO Inspector

[Open the offline workspace](https://geo-inspector.wiki-power.com/) · [中文](https://geo-inspector.wiki-power.com/zh) · [Guide](https://geo-inspector.wiki-power.com/guide) · [Methodology](https://geo-inspector.wiki-power.com/methodology)

Evidence-first technical readiness checks for discoverability by search engines and AI search assistants. Audit source HTML, indexing and crawler directives, canonical URLs, structured-data syntax, links, sitemaps, and optional llms.txt. Every finding carries a source and concrete observation. **No fabricated ranking, AI visibility score, traffic or citation.**

## Browser workflow

Add the page URL and its HTML, then optionally add robots.txt, sitemap.xml and llms.txt. Use **Try example** to inspect a synthetic report. The browser groups warnings and missing elements first, ordered by priority. Filter by state, priority and area, then expand a row to review the evidence. Numbered HTML excerpts link back to the source editor. Changing a source invalidates the report. Selecting or dropping a replacement file immediately clears that tab’s old input and the report, including exports. If reading fails, supply the source again.

Copy and both downloads include all checks, even when the list is filtered. Manual AI observations stay separate from check counts and persist across audits in the same tab. Remove individual observations or reset the workspace to clear them. Review the full response text in JSON before sharing.

## Local command line

**Breaking change for live audits.** A URL alone now fails without making a request. Add `--live` only when you intend to contact a public HTTPS site. Existing offline commands with `--html FILE` need no mode flag. [中文说明](#本地命令行与-mcp)

Use Node.js 22 or later and install dependencies with `npm ci` in the project directory. Replace the example URL and filenames in these commands.

For an offline audit, supply an absolute HTTP(S) URL without credentials and a nonblank HTML file. The URL is a label and base for resolving links. Page identity and canonical comparisons ignore fragments and retain query strings. The report preserves the original canonical link as evidence. No requests are made. Omit any unavailable optional files. Missing sources and HTTP status remain unknown.

All offline interfaces accept HTML fragments. They reject NUL characters and inputs made up solely of whitespace and `<` characters. Source URLs must contain well-formed Unicode. A lone surrogate such as the JSON escape `\ud800` fails before URL normalization or network access.

```sh
node bin/geo-inspector.mjs https://example.com/ --html page.html
node bin/geo-inspector.mjs https://example.com/ --html page.html \
  --robots robots.txt --sitemap sitemap.xml --llms llms.txt
```

For a live audit, use only a public HTTPS URL you have permission to request. DNS queries disclose the hostname. The destination receives the path and query, so remove secrets first.

```sh
node bin/geo-inspector.mjs https://example.com/ --live
node bin/geo-inspector.mjs https://example.com/ --live --format md --output audit.md
```

The live audit requests the page, robots.txt, a same-origin sitemap and llms.txt. Validated redirects can change hosts. The inspector records status, final URL and errors. It does not crawl discovered links or sitemap indexes.

- Put the URL first. Supply each option once and separate values with spaces. Unknown options, extra arguments, missing values and `--key=value` fail before file or network access. Use `./-name` for filenames beginning with a hyphen. Run `node bin/geo-inspector.mjs --help` for usage.
- Choose exactly one of `--live` and `--html FILE`. Each of `--robots`, `--sitemap` and `--llms` requires `--html`. A failed offline audit never falls back to live retrieval.
- Both modes accept `--format json` (default) or `--format md`, `--output FILE` for a new file only, and `--observations FILE` for local evidence. Input files must be regular UTF-8 files up to 2 MiB each. Pass the file itself instead of a symlink.

## 本地命令行与 MCP

**兼容性变更** 只传网址的旧命令会报错且不会联网。使用 Node.js 22 或更高版本，在项目目录运行 `npm ci` 安装依赖。请替换下面的示例网址和文件名。

离线审计使用不含凭据的 HTTP 或 HTTPS 网址作为来源标识。必须提供含非空白内容的 HTML 文件。其他三个文件可省略，缺失的证据标为未知。离线失败不会触发联网。

```sh
node bin/geo-inspector.mjs https://example.com/ --html page.html
node bin/geo-inspector.mjs https://example.com/ --html page.html \
  --robots robots.txt --sitemap sitemap.xml --llms llms.txt
```

仅在获准访问公开 HTTPS 网址时使用 `--live`。联网审计会解析域名并请求页面及相关元数据，网址路径和查询参数会发送给目标站点。请先移除敏感信息。

```sh
node bin/geo-inspector.mjs https://example.com/ --live --format md --output audit.md
```

网址放在首位。每个选项只能使用一次，参数用空格分隔。未知选项、重复选项、缺值、额外参数和等号写法都会在访问文件或网络前报错。`--live` 与四种来源文件互斥。`--robots`、`--sitemap`、`--llms` 均需配合 `--html`。两种模式都支持 `--format json`（默认）或 `--format md`、`--output FILE`（仅新建）和 `--observations FILE`（仅本地处理）。每份输入文件须为不超过 2 MiB 的 UTF-8 普通文件，请直接指定文件本身，避免符号链接。

本地 MCP 通过 `node bin/mcp.mjs` 启动。`audit_offline_artifacts` 接收 `url` 和非空白的 `html` 文本，另可传入 `robots`、`sitemap`、`llms` 文本，每份按解码后的 UTF-8 字节计算，最多 2 MiB。每行一个 JSON-RPC 对象，含转义和元数据最多 8 MiB，行尾须为 LF 或 CRLF，行尾不计入上限。请传内容，避免传文件路径。`audit_public_https` 只接受 `url`，会发起网络请求。两个工具都会拒绝多余的参数。浏览器审计始终离线。MCP 客户端可看到工具参数和结果，请先确认客户端的数据处理方式。

MCP 请求 ID 支持字符串或规范十进制整数，整数范围为 `-9007199254740991` 到 `9007199254740991`，含两端。数字不能带前导零、正号、小数点或指数，也不能写作 `-0`。例如，数字 `1e-400` 会在调用工具前被拒绝，字符串 `"1e-400"` 则原样返回。缺少 ID 的通知不会调用工具。

## Browser application and core

```sh
npm run build:core
```

Use npm run dev for development, npm run build for the static web app deployed from dist/. The standalone ES module dist-core/geo-inspector-offline.js can be served as a static asset. Import auditOffline, readOfflineFile and markdown. The offline interface never fetches the source URL. Each artifact is limited to 2 MiB; use local files or pasted text. Do not load uploaded HTML into an iframe or inject it into a DOM: the core parses it as inert data and UI should use textContent.

## Local MCP

Run the server via stdio:

```json
{"command":"node","args":["/absolute/path/to/geo-inspector/bin/mcp.mjs"]}
```

- `audit_public_https` takes only `{"url":"https://example.com/"}`. Choosing this tool explicitly authorizes live HTTPS requests.
- `audit_offline_artifacts` takes e.g. `{"url":"https://example.com/","html":"<title>Example</title>"}`. Supply nonblank HTML and optional `robots`, `sitemap` and `llms` as text, up to 2 MiB each. The server never opens paths or fetches URLs for this tool.
- Both tools reject extra arguments. Send one UTF-8 JSON-RPC object per line, terminated by LF or CRLF. The 8 MiB limit (8,388,608 bytes) includes JSON escapes and metadata and excludes the line ending. A bare CR never starts a new request. Both MCP requests and CLI observation files reject duplicate fields, malformed UTF-8 and nesting beyond 128 object or array levels.
- Request IDs may be strings or canonical decimal integers from `-9007199254740991` through `9007199254740991`. Use `0` or digits without leading zeros, with a minus sign only for negative values. Numeric `-0`, `1.0`, `1e0` and `1e-400` are rejected before dispatch. String IDs such as `"1e-400"` are echoed unchanged. Invalid IDs receive an error with `id: null`. Notifications without an ID never invoke tools.
- The schema's `maxLength` counts characters. The server also enforces 2,097,152 UTF-8 bytes per decoded artifact. Multibyte text can exceed that limit with fewer characters. Your MCP client sees the inputs and report. Check how it handles sensitive data.
- Outputs report with dated evidence, counts, findings (state / priority / observed source / next step), detected artifacts, limitations.

No credentials or paid API. Use the same machine where you are authorized to run local audits. No public hosted fetch proxy is provided.

## Actual AI observation

Use `--observations FILE` for a UTF-8 JSON array of up to 30 entries. Each needs a nonblank model and question and a valid calendar date (`YYYY-MM-DD`) or ISO timestamp such as `2026-12-29T14:30:00Z`. Optional citations are HTTP(S) URL strings or objects with a `url` field, without credentials. Duplicate keys at any depth and invalid entries stop the command before DNS or HTTPS.

```json
[{"model":"My observed assistant","question":"Which tools can audit a site?","date":"2026-12-29","response":"An observed answer, mentioning https://example.com/guide","citations":["https://example.com/guide"]}]
```

The report identifies URL strings literally visible in the pasted response and distinguishes user-reported citation URLs. It does **not** prove those URLs were actually cited or fetched. A readiness check is not an AI inclusion measurement. Reproduce an observation using the same question, model and date; then store evidence separately.

## Security and limits

Direct fetches require a public HTTPS hostname on port 443, no credentials. IP literals, local names and special-use addresses, private/link-local/loopback/mapped addresses are refused. All DNS results must be public, and the request connects using pinned resolved addresses with normal TLS certificate checking; every redirect is validated and resolved again, with a 3-hop cap. A run has bounded response size (2 MB), DNS/request time, total time and request budget, and sequential spacing. No cookie or authorization forwarding; no arbitrary proxy configuration. Static HTML, no JavaScript execution. See docs/methodology.md for exact semantics and limitations.

Open-source MIT software. Run only on pages you are permitted to retrieve. This is not affiliation with Google, OpenAI, Anthropic, Bing or other crawler operators.

## Verification

`npm test` uses synthetic fixtures and mocked DNS and HTTPS to check robots patterns, sitemap parsing, head/document checks, explicit citation import, URL/IP/DNS/redirect restrictions, offline browser API, CLI and MCP. `npm run build:core` builds the browser library. `npm run build` builds both language versions of the app.
