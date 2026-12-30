# GEO Inspector

[Open the offline workspace](https://geo-inspector.wiki-power.com/) · [中文](https://geo-inspector.wiki-power.com/zh) · [Guide](https://geo-inspector.wiki-power.com/guide) · [Methodology](https://geo-inspector.wiki-power.com/methodology)

Evidence-first technical readiness checks for discoverability by search engines and AI search assistants. Audit source HTML, indexing and crawler directives, canonical URLs, structured-data syntax, links, sitemaps, and optional llms.txt. Every finding carries a source and concrete observation. **No fabricated ranking, AI visibility score, traffic or citation.**

## Browser workflow

Add the page URL and its HTML, then optionally add robots.txt, sitemap.xml and llms.txt. Use **Try example** to inspect a synthetic report. The browser groups warnings and missing elements first, ordered by priority. Filter by state, priority and area, then expand a row to review the evidence. Numbered HTML excerpts link back to the source editor. Changing a source invalidates the report. Selecting or dropping a replacement file immediately clears that tab’s old input and the report, including exports. If reading fails, supply the source again.

Copy and both downloads include all checks, even when the list is filtered. Manual AI observations stay separate from check counts and persist across audits in the same tab. Remove individual observations or reset the workspace to clear them. Review the full response text in JSON before sharing.

## Local command line

[中文说明](#本地命令行与-mcp)

### Offline package (v0.1.1)

Use Node.js 22+ with npm. Place the trusted geo-inspector-0.1.1.tgz and its verified .tgz.sha256 sidecar in a fresh directory. From there, check the digest and install into a new geo-local directory. This works with an empty npm cache. Stop on any error.

```sh
shasum -a 256 -c geo-inspector-0.1.1.tgz.sha256 &&
npm install --prefix ./geo-local --offline --ignore-scripts --no-audit --no-fund ./geo-inspector-0.1.1.tgz &&
GEO="$(pwd -P)/geo-local/node_modules/geo-inspector"
```

Use a checksum from a trusted source. A matching file alone cannot authenticate its publisher. The installed commands are `./geo-local/node_modules/.bin/geo-inspector` and `./geo-local/node_modules/.bin/geo-inspector-mcp` in the installation directory. Run the former with `--version` to check for `0.1.1`. The latter starts the stdio server.

### Source checkout

For a source checkout only, run npm ci in its trusted root (may need network access), then set GEO as shown below. Skip this step for the installed package.

```sh
GEO="$(pwd -P)"
```

### Offline example

With GEO set by either method, run the examples from any directory in that shell. Keep the resolved path private.

```sh
node "$GEO/bin/geo-inspector.mjs" https://fixture.example.com/ --html "$GEO/examples/fixture.html" \
  --robots "$GEO/examples/robots.txt" --sitemap "$GEO/examples/sitemap.xml" --llms "$GEO/examples/llms.txt"
node "$GEO/examples/offline-mcp.mjs"
```

The CLI reads local copies of the four text fields from [public/demonstration.json](public/demonstration.json). The [MCP example](examples/offline-mcp.mjs) starts the server under `GEO` and verifies it before sending the same synthetic inputs. Both print a JSON report for **Fixture Workshop** with 19 findings (11 pass, 6 warning, 1 missing, 1 unknown). Look for the intentional `noindex` warning and `unknown` HTTP status. The counts describe checks and cannot establish rankings, traffic or AI citations. Neither example fetches the URL or retries live.

For an offline audit, supply an absolute HTTP(S) URL without credentials and a nonblank HTML file. The URL is a label and base for resolving links. Page identity and canonical comparisons ignore fragments and retain query strings. The report preserves the original canonical link as evidence. No requests are made. Omit any unavailable optional files. Missing sources and HTTP status remain unknown.

All offline interfaces accept HTML fragments. They reject NUL characters and inputs made up solely of whitespace and `<` characters. Source URLs must contain well-formed Unicode. A lone surrogate such as the JSON escape `\ud800` fails before URL normalization or network access.

**Live access requires separate authorization.** A URL alone fails. For a permitted public HTTPS audit, use `--live` after the URL with no source files. DNS queries disclose the hostname. The destination receives the path and query, so remove secrets first.

The live audit requests the page, robots.txt, a same-origin sitemap and llms.txt. Validated redirects can change hosts. The inspector records status, final URL and errors. It does not crawl discovered links or sitemap indexes.

- Put the URL first. Supply each option once and separate values with spaces. Unknown options, extra arguments, missing values and `--key=value` fail before file or network access. Use `./-name` for filenames beginning with a hyphen. Run `node "$GEO/bin/geo-inspector.mjs" --help` for usage.
- Choose exactly one of `--live` and `--html FILE`. Each of `--robots`, `--sitemap` and `--llms` requires `--html`. A failed offline audit never falls back to live retrieval.
- Both modes accept `--format json` (default) or `--format md`, `--output FILE` for a new file only, and `--observations FILE` for local evidence. Input files must be regular UTF-8 files up to 2 MiB each. Pass the file itself instead of a symlink.

## 本地命令行与 MCP

### 离线安装包（v0.1.1）

请先备好 Node.js 22 或更高版本和 npm。将可信的 geo-inspector-0.1.1.tgz 和已核实来源的 .tgz.sha256 校验文件放入空目录。在该目录核对摘要并安装到新的 geo-local 目录，npm 缓存可为空。任一步失败请停止。

```sh
shasum -a 256 -c geo-inspector-0.1.1.tgz.sha256 &&
npm install --prefix ./geo-local --offline --ignore-scripts --no-audit --no-fund ./geo-inspector-0.1.1.tgz &&
GEO="$(pwd -P)/geo-local/node_modules/geo-inspector"
```

校验文件需要来自可信渠道，摘要一致本身无法证明发布者身份。安装目录下的 `./geo-local/node_modules/.bin/geo-inspector --version` 应显示 `0.1.1`，`./geo-local/node_modules/.bin/geo-inspector-mcp` 可启动 stdio 服务。

### 源码安装

仅源码方式需要在可信项目根目录执行 npm ci（可能联网），再按下方命令设置 GEO。使用离线包请跳过这一步。

```sh
GEO="$(pwd -P)"
```

### 离线样例

任选一种方式设置 GEO 后，可在同一终端的任意目录运行以下示例。请勿公开本机路径。

```sh
node "$GEO/bin/geo-inspector.mjs" https://fixture.example.com/ --html "$GEO/examples/fixture.html" \
  --robots "$GEO/examples/robots.txt" --sitemap "$GEO/examples/sitemap.xml" --llms "$GEO/examples/llms.txt"
node "$GEO/examples/offline-mcp.mjs"
```

两条命令都使用 `public/demonstration.json` 的合成样例。CLI 读取四份同内容文件，MCP 示例先核对服务身份和工具，再传入原始文本。两份 JSON 报告都应包含 19 项检查（11 项通过、6 项警告、1 项缺失、1 项未知），并显示 Fixture Workshop 和 `noindex` 警告。离线 HTTP 状态为未知，检查计数无法证明排名、流量或 AI 引用。

离线审计使用不含凭据的 HTTP 或 HTTPS 网址作为来源标识，必须提供非空白 HTML。其他三个文件可省略，缺失的证据标为未知。只传网址会报错。离线失败时应停止，禁止自动联网重试。

仅在获准访问公开 HTTPS 网址时使用 `--live`。联网审计会解析域名并请求页面及相关元数据，网址路径和查询参数会发送给目标站点。请先移除敏感信息。

网址放在首位。每个选项只能使用一次，参数用空格分隔。未知选项、重复选项、缺值、额外参数和等号写法都会在访问文件或网络前报错。`--live` 与四种来源文件互斥。`--robots`、`--sitemap`、`--llms` 均需配合 `--html`。两种模式都支持 `--format json`（默认）或 `--format md`、`--output FILE`（仅新建）和 `--observations FILE`（仅本地处理）。每份输入文件须为不超过 2 MiB 的 UTF-8 普通文件，请直接指定文件本身，避免符号链接。

本地 MCP 使用 stdio。仅在客户端私有配置中，将下方占位符 `/absolute/path/to/geo-inspector` 换成已核实的 GEO 绝对路径（安装包或源码根目录）。请勿填写相对路径或把终端变量写入 JSON，客户端的工作目录可能属于其他项目。

```json
{"command":"node","args":["/absolute/path/to/geo-inspector/bin/mcp.mjs"]}
```

逐条核对 JSON-RPC 2.0 响应、请求 ID 和结果。确认 `initialize` 返回的 `serverInfo.name` 为 `geo-inspector`，版本与本地 `package.json` 一致。发送 `notifications/initialized` 后用 `tools/list` 核对下述两个工具及参数。任一错误或不匹配都应立即停止。离线示例仅通过 `tools/call` 调用 `audit_offline_artifacts`。

`audit_offline_artifacts` 接收 `url` 和非空白的 `html` 文本，另可传入 `robots`、`sitemap`、`llms` 文本，每份按解码后的 UTF-8 字节计算，最多 2 MiB。每行一个 JSON-RPC 对象，含转义和元数据最多 8 MiB，行尾须为 LF 或 CRLF，行尾不计入上限。请传内容，避免传文件路径。`audit_public_https` 只接受 `url`，会发起网络请求。两个工具都会拒绝多余的参数。浏览器审计始终离线。MCP 客户端可看到工具参数和结果，请先确认客户端的数据处理方式。

MCP 请求 ID 支持字符串或规范十进制整数，整数范围为 `-9007199254740991` 到 `9007199254740991`，含两端。数字不能带前导零、正号、小数点或指数，也不能写作 `-0`。例如，数字 `1e-400` 会在调用工具前被拒绝，字符串 `"1e-400"` 则原样返回。缺少 ID 的通知不会调用工具。

## Browser application and core (source checkout)

```sh
npm run build:core
```

Use npm run dev for development, npm run build for the static web app deployed from dist/. The standalone ES module dist-core/geo-inspector-offline.js can be served as a static asset. Import auditOffline, readOfflineFile and markdown. The offline interface never fetches the source URL. Each artifact is limited to 2 MiB; use local files or pasted text. Do not load uploaded HTML into an iframe or inject it into a DOM: the core parses it as inert data and UI should use textContent.

## Local MCP

For stdio, replace `/absolute/path/to/geo-inspector` with the verified absolute value of `GEO` (installed package or checkout root) **only in your private client config**. Use a literal path in JSON. A relative path can launch another project’s server from the client’s working directory.

```json
{"command":"node","args":["/absolute/path/to/geo-inspector/bin/mcp.mjs"]}
```

Check each JSON-RPC 2.0 response for a matching ID and a successful result. Verify `initialize` returns `serverInfo.name` equal to `geo-inspector` and the version from the local `package.json`. Send `notifications/initialized`, then verify both tool names and argument schemas with `tools/list` before sending any source text. Stop on mismatch or error. The demo issues a single `tools/call` for `audit_offline_artifacts`.

- `audit_public_https` takes only `url`. It sends live HTTPS requests and requires explicit authorization.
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

## Verification (source checkout)

`npm test` uses synthetic fixtures and mocked DNS and HTTPS to check robots patterns, sitemap parsing, head/document checks, explicit citation import, URL/IP/DNS/redirect restrictions, offline browser API, CLI and MCP. `npm run build:core` builds the browser library. `npm run build` builds both language versions of the app.

### Building the offline package

Run `npm run pack:offline` from a trusted checkout with the locked runtime archives already in the npm cache. This is the release build command. A plain `npm pack` uses the working dependency tree and skips provenance generation and verification. A missing builder cache entry stops the offline build. Installing the resulting tarball only needs Node.js and npm. The checksum examples use `shasum` or you can use `sha256sum -c geo-inspector-0.1.1.tgz.sha256` on Linux.

The build runs `npm ci --offline --omit=dev --ignore-scripts` in two fresh directories, checks the allowlist and compares tarball bytes. It installs with a separate empty cache, tests both commands from another directory and checks the full synthetic report apart from its date and version. DNS and HTTP calls are intercepted. Reproducibility was checked on macOS arm64 with Node.js 22.22.1 and npm 10.9.4. Other toolchains may produce different archive bytes.

The verified outputs are `release/geo-inspector-0.1.1.tgz` and its `.sha256` file. The tarball includes [third-party notices](THIRD_PARTY_NOTICES.md) and a generated `runtime-lock.json` with SHA-256 hashes of packaged source inputs and the checkout lockfile, plus upstream dependency versions, archive locations and integrity values. Keep the digest available through a trusted channel.

### 构建离线包

在可信的源码目录执行 `npm run pack:offline`。构建需要 npm 缓存中已有锁文件指定的运行时依赖，缺少缓存会停止。普通 `npm pack` 会使用工作目录里的依赖，并跳过来源记录和安装验证。离线包的使用者只需预装 Node.js 和 npm，校验命令使用 `shasum`，Linux 也可使用 `sha256sum -c geo-inspector-0.1.1.tgz.sha256`。

脚本在两个新目录独立打包，逐字节比对后使用空缓存安装，在其他目录运行两个命令并核对完整样例报告。验证环境为 macOS arm64、Node.js 22.22.1 和 npm 10.9.4。通过后可在 `release/` 中找到安装包和校验文件。包内的 `runtime-lock.json` 记录源码摘要及依赖来源，`THIRD_PARTY_NOTICES.md` 列出直接和传递依赖的版本与许可。
