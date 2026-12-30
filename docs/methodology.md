# Methodology

The core distinguishes observed pass, warning, missing, and unknown. There is deliberately no numerical SEO/GEO visibility score. Counts are counts of this tool's own checks, not success percentages or ranking probabilities. Some findings are advisory (such as llms.txt and social metadata), not indexing requirements. A page with all passes can still be unknown to all crawlers, not indexed, or never cited.

## Sources and priorities

- HTML: title, meta description, canonical link, meta robots, page language, headings, ordinary links, Open Graph, JSON-LD syntax and stated types.
- HTTP: final status; X-Robots-Tag header if present. Offline HTML cannot prove HTTP status or absent response headers.
- Robots: exact named user-agent groups or wildcard fallback, most-specific path and Allow tie-break; interprets simple path patterns at the audited URL. Does not model CDN firewalls, private login, bot verification, search engine caching, percent-encoding edge cases or every implementation. Search, user-triggered assistants and training are shown separately; blocking training is not necessarily a discoverability issue.
- Sitemap: retrieves first valid same-origin declared map or conventional /sitemap.xml; XML syntax and URL observations. Sitemap index descendants and links are not fetched. Presence in a sitemap is not indexing proof.
- llms.txt: optional plain text/Markdown-style discovery document. Its presence does not imply any AI system uses it. It is not an official indexing requirement.
- User observation: supplied model, question, date, response and explicitly reported URLs. Literal URL extraction vs user-specified citation list, no independent attribution verification.

Priority critical/high/medium/info reflects likely technical consequence in a discovery-oriented audit only. Warnings need context; a deliberate noindex or cross-page canonical can be correct. Human users should verify intended visibility before changes. No write actions, no automatic site modification.

## Network behavior

The CLI requires an explicit choice. A bare URL fails. Only `--live` and the MCP tool `audit_public_https` initiate retrieval. CLI `--html FILE`, MCP `audit_offline_artifacts` and the browser use the same offline checks. They require nonblank HTML and an absolute HTTP(S) URL without credentials. No missing input triggers a network fallback. Keep secrets out of live paths and queries, which the destination receives.

For live CLI/MCP, only public HTTPS URLs are supported. URL validated before resolution; all DNS A/AAAA results must be public. Request uses pinned addresses through a scoped lookup callback and checks the connected peer; TLS certificate verification remains enabled. Every redirect URL and DNS answer is validated again. No auth, cookies, external proxy or secrets are sent. Default ports only. No IP literals. Remote response limited to 2 MB, timeout 10s per request, 3s DNS timeout, 45s total, 12 requests max including redirects, 250ms spacing, max 3 redirects/resource. Responses compressed despite identity request are rejected rather than unbounded decompression. Network errors are explicit. Offline UI never implements a fetch proxy.

## Interpreting evidence

Do not convert “unknown” to “pass.” Do not assume title/meta/structured data is factually correct just because syntax passes. HTML is retrieved without running scripts; rendered source can be manually supplied as local text. This tool cannot measure Google Search Console, log traffic, paid campaigns, real AI responses or citations, brand presence, search result rank, or competitor visibility.

The tool is intended for ordinary public website metadata checks. Reassess network/security controls when adapting it or deploying any network-facing proxy.
