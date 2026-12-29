# GEO Inspector

[Open the offline workspace](https://geo-inspector.wiki-power.com/) · [中文](https://geo-inspector.wiki-power.com/zh) · [Guide](https://geo-inspector.wiki-power.com/guide) · [Methodology](https://geo-inspector.wiki-power.com/methodology)

Evidence-first technical readiness checks for discoverability by search engines and AI search assistants. Audit source HTML, indexing and crawler directives, canonical URLs, structured-data syntax, links, sitemaps, and optional llms.txt. Every finding carries a source and concrete observation. **No fabricated ranking, AI visibility score, traffic or citation.**

## Browser workflow

Add the page URL and its HTML, then optionally add robots.txt, sitemap.xml and llms.txt. Use **Try example** to inspect a synthetic report. The browser groups warnings and missing elements first, ordered by priority. Filter by state, priority and area, then expand a row to review the evidence. Numbered HTML excerpts link back to the source editor. Changing a source invalidates the report.

Copy and both downloads include all checks, even when the list is filtered. Manual AI observations stay separate from check counts and persist across audits in the same tab. Remove individual observations or reset the workspace to clear them. Review the full response text in JSON before sharing.

## Local command line

Node.js 22 and npm. In the project directory:

```sh
npm ci
node bin/geo-inspector.mjs https://your-public-host.com/
node bin/geo-inspector.mjs https://your-public-host.com/ --format md --output audit.md
```

A public URL audit retrieves the requested HTML and three same-origin resources (robots.txt, sitemap and llms.txt); it does not fetch discovered links or recursively crawl sitemap indexes. HTTP response status, final redirect URL and errors are recorded. It uses direct validated HTTPS, not an external scraping or AI API. It does not read accounts, analytics, Search Console or private sites.

For a local, no-network audit:

```sh
node bin/geo-inspector.mjs https://your-public-host.com/ \
  --html saved-page.html --robots robots.txt --sitemap sitemap.xml --llms llms.txt
```

Only the HTML is required. Missing artifacts are unknown rather than fabricated. HTTP status and response headers cannot be verified from offline HTML; noindex in provided HTML can still be observed. JSON or Markdown output can be saved to a new file (no overwrite).

## Browser application and core

```sh
npm run build:core
```

Use npm run dev for development, npm run build for the static web app deployed from dist/. The standalone ES module dist-core/geo-inspector-offline.js can be served as a static asset. Import auditOffline, readOfflineFile and markdown. The offline interface never fetches the source URL. Each artifact is limited to 2 MB; use local files or pasted text. Do not load uploaded HTML into an iframe or inject it into a DOM: the core parses it as inert data and UI should use textContent.

## Local MCP

Run the server via stdio:

```json
{"command":"node","args":["/absolute/path/to/geo-inspector/bin/mcp.mjs"]}
```

- audit_public_https: input {url}; safe read-only retrieval of public HTTPS data.
- audit_offline_artifacts: input {url,html,robots?,sitemap?,llms?}; no network.
- Outputs report with dated evidence, counts, findings (state / priority / observed source / next step), detected artifacts, limitations.

No credentials or paid API. Use the same machine where you are authorized to run local audits. No public hosted fetch proxy is provided.

## Actual AI observation

A separate optional JSON array of user-reported observations can be provided with --observations FILE. Example:

```json
[{"model":"My observed assistant","question":"Which tools can audit a site?","date":"2026-12-29","response":"An observed answer, mentioning https://your-public-host.com/guide","citations":["https://your-public-host.com/guide"]}]
```

The report identifies URL strings literally visible in the pasted response and distinguishes user-reported citation URLs. It does **not** prove those URLs were actually cited or fetched. A readiness check is not an AI inclusion measurement. Reproduce an observation using the same question, model and date; then store evidence separately.

## Security and limits

Direct fetches require a public HTTPS hostname on port 443, no credentials. IP literals, local names and special-use addresses, private/link-local/loopback/mapped addresses are refused. All DNS results must be public, and the request connects using pinned resolved addresses with normal TLS certificate checking; every redirect is validated and resolved again, with a 3-hop cap. A run has bounded response size (2 MB), DNS/request time, total time and request budget, and sequential spacing. No cookie or authorization forwarding; no arbitrary proxy configuration. Static HTML, no JavaScript execution. See docs/methodology.md for exact semantics and limitations.

Open-source MIT software. Run only on pages you are permitted to retrieve. This is not affiliation with Google, OpenAI, Anthropic, Bing or other crawler operators.

## Verification

npm test runs synthetic original fixtures, robots patterns, sitemap parsing, head/document checks, explicit citation import, URL/IP/DNS/redirect restrictions, offline browser API, CLI and MCP. npm run build:core builds the browser library.
