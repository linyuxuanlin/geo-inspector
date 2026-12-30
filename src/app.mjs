import './style.css';
import { htmlContent } from './input.mjs';
import { artifactKeys as keys, auditOffline, readOfflineFile, markdown, MAX_BYTES as max, validateSourceURL } from './offline.mjs';
import { importObservation } from './core.mjs';
import { icon } from './icons.mjs';
import { area, artifact, reviewOrder, htmlExcerpts } from './evidence.mjs';
const $ = (id) => document.getElementById(id),
  zh = document.documentElement.lang === 'zh-CN',
  t = (e, c) => (zh ? c : e);
const labels = {
  pass: t('Pass', '通过'),
  warning: t('Warning', '警告'),
  missing: t('Missing', '缺失'),
  unknown: t('Unknown', '未知')
};
const priority = {
  critical: t('Critical', '关键'),
  high: t('High', '高'),
  medium: t('Medium', '中'),
  info: t('Info', '提示')
};
const titles = {
  'http-status': '网页 HTTP 状态',
  title: '网页标题',
  description: 'Meta 描述',
  canonical: 'Canonical 地址',
  indexability: '索引指令',
  nofollow: '链接跟随指令',
  h1: '主标题',
  headings: '标题层级',
  schema: 'JSON-LD 语法',
  social: 'Open Graph 元信息',
  'crawl-links': '站内可抓取链接',
  language: 'HTML 语言',
  robots: 'robots.txt 可用性',
  'robots-format': 'robots.txt 格式',
  'search-crawlers': '搜索与 AI 搜索爬虫权限',
  sitemap: '站点地图可用性',
  'sitemap-xml': '站点地图结构',
  'sitemap-page': '网页是否列入站点地图',
  llms: 'llms.txt 可用性',
  'llms-content': 'llms.txt 内容'
};
const fixZh = {
  'http-status': '通过本地 CLI 查看实际请求状态和重定向。',
  title: '写一个独特且准确描述页面意图的标题。',
  description: '添加适用于该页面的摘要，搜索摘要由搜索引擎决定。',
  canonical: '使用一个绝对 canonical 地址，指向预期可索引页面。跨页 canonical 可能是预期行为。',
  indexability:
    '如果页面需要排除在搜索结果之外，请保留有意设置的 noindex。若希望被索引，请核对 robots 元标签和 X-Robots-Tag 响应头。',
  nofollow: '确认全局 nofollow 是否有意设置。',
  h1: '使用清晰且对应页面主题的主标题。',
  headings: '用清晰的内容标题组织章节，不仅依赖样式。',
  schema: '如有需要使用准确的结构化数据。JSON 可解析不代表符合 schema.org 或富媒体结果规范。',
  social: '使用真实且准确的分享标题、摘要和地址。',
  'crawl-links': '通过有描述的普通链接展示重要页面。本工具未检查链接目标可用性。',
  language: '在 html 元素声明内容语言。',
  robots: '提供适用于公开页面的爬取指令。',
  'robots-format': '返回纯文本爬取指令。无法由 HTML 推断爬虫权限。',
  'search-crawlers': '复核有意设置的爬虫限制。训练与用户触发助手不同。',
  sitemap: '提供包含 canonical 地址的站点地图。',
  'sitemap-xml': '使用格式正确的 XML 与绝对地址。不递归抓取地图索引。',
  'sitemap-page': '将希望展示的 canonical 页面列入相应地图。缺失不等于未被索引。',
  llms: '按需提供简洁的来源链接及工具文档说明。不是排名要求。',
  'llms-content': '使用标题与准确链接的 Markdown 文档。仅为建议，不是官方索引信号。'
};
for (const el of document.querySelectorAll('[data-icon]')) el.replaceWith(icon(el.dataset.icon));
const sourceLabel = {
  html: 'HTML',
  robots: 'robots.txt',
  llms: 'llms.txt',
  sitemap: 'sitemap.xml',
  http: 'HTTP'
};
const enc = new TextEncoder();
const names = {},
  pending = {},
  sampleKeys = new Set();
let report = null,
  observations = [],
  snippets,
  revision = 0,
  example = false;
function make(tag, className, text) {
  const x = document.createElement(tag);
  if (className) x.className = className;
  if (text != null) x.textContent = text;
  return x;
}
function status(message = '', error = false, id = 'input-status') {
  const el = $(id);
  el.textContent = message;
  el.classList.toggle('error', error);
}
function updateSizes() {
  let count = 0;
  for (const k of keys) {
    const size = enc.encode($(k).value).length;
    if (size) count++;
    $('size-' + k).textContent = (size < 1024 ? size + ' B' : Math.ceil(size / 1024) + ' KB') + ' / 2 MB';
    $('size-' + k).classList.toggle('error', size > max);
    $('name-' + k).hidden = !names[k];
    $('name-' + k).textContent = names[k] || '';
    $('tab-' + k).classList.toggle('filled', !!size);
    $('tab-' + k).classList.toggle('error', size > max);
  }
  $('art-count').textContent = t(count + ' of 4 added', '已添加 ' + count + ' / 4');
}
function clearReturn() {
  $('return-check').hidden = true;
  $('return-check').onclick = null;
}
function clearReport() {
  clearReturn();
  report = null;
  snippets = null;
  $('report').hidden = $('report-actions').hidden = true;
  $('empty').hidden = false;
  for (const id of ['findings', 'report-context', 'counts', 'limitations']) $(id).replaceChildren();
  for (const id of ['priority', 'filter', 'group']) $(id).value = 'all';
  $('search').value = '';
  $('limitation').open = false;
  status('', false, 'copy-status');
}
function syncRunButton() {
  $('run').disabled = Object.keys(pending).length > 0;
}
function changed(key, name = '') {
  const hadReport = !!report;
  revision++;
  delete pending[key];
  syncRunButton();
  example = false;
  if (!$(key).value.trim() || name) sampleKeys.delete(key);
  names[key] = name;
  if (hadReport) clearReport();
  updateSizes();
  const oversized = keys.find((k) => $('size-' + k).classList.contains('error'));
  if (oversized)
    status(sourceLabel[oversized] + t(' exceeds 2 MB. Shorten the input.', ' 超过 2 MB，请缩短输入。'), true);
  else
    status(
      hadReport ? t('Source changed. Run again to refresh the report.', '来源已变动，请重新审计。') : ''
    );
}
function selectTab(key, focus = false) {
  for (const k of keys) {
    const tab = $('tab-' + k),
      active = k === key;
    tab.setAttribute('aria-selected', active);
    tab.tabIndex = active ? 0 : -1;
    $('artifact-' + k).hidden = !active;
  }
  if (focus) $('tab-' + key).focus();
}
document.querySelectorAll('[data-tab]').forEach((x) => {
  x.onclick = () => selectTab(x.dataset.tab);
  x.onkeydown = (e) => {
    const i = keys.indexOf(x.dataset.tab);
    const j = {
      ArrowRight: (i + 1) % keys.length,
      ArrowLeft: (i + keys.length - 1) % keys.length,
      Home: 0,
      End: keys.length - 1
    }[e.key];
    if (Number.isInteger(j)) {
      e.preventDefault();
      selectTab(keys[j], true);
    }
  };
});
const htmlError = t(
  'Supply HTML without NUL characters and with content beyond whitespace and "<".',
  'HTML 不能含有 NUL 字符，也不能只包含空白或小于号。'
);
async function loadFiles(k, files) {
  if (!files.length) return;
  // Retire the previous source and exports before validation or any async read.
  $(k).value = '';
  changed(k);
  if (files.length !== 1)
    return status(t('Choose one file per tab.', '每个标签页请选择一个文件。'), true);
  const file = files[0];
  const token = (pending[k] = Symbol());
  syncRunButton();
  try {
    const text = await readOfflineFile(file);
    if (pending[k] !== token) return;
    if (!text.trim()) return status(t('This file is empty. Choose another file.', '文件为空，请重新选择。'), true);
    if (k === 'html' && !htmlContent.test(text)) return status(htmlError, true);
    $(k).value = text;
    changed(k, file.name);
  } catch (e) {
    if (pending[k] === token)
      status(
        file.size > max
          ? t('File too large. Choose a file up to 2 MB.', '请选择不超过 2 MB 的文件。')
          : t('Cannot read this file. Choose a UTF-8 file.', '读取失败，请选择 UTF-8 文件。'),
        true
      );
  } finally {
    if (pending[k] === token) delete pending[k];
    syncRunButton();
  }
}
for (const k of keys) {
  $(k).addEventListener('input', () => changed(k));
  $('file-' + k).onchange = (e) => {
    loadFiles(k, e.target.files);
    e.target.value = '';
  };
  const box = $('artifact-' + k);
  box.ondragover = (e) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      box.classList.add('drag');
    }
  };
  box.ondragleave = () => box.classList.remove('drag');
  box.ondrop = (e) => {
    box.classList.remove('drag');
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    loadFiles(k, e.dataTransfer.files);
  };
}
$('url').oninput = () => changed('url');
document.querySelectorAll('[data-clear]').forEach(
  (b) =>
    (b.onclick = () => {
      const k = b.dataset.clear;
      $(k).value = '';
      changed(k);
      $(k).focus();
    })
);
function today() {
  const d = new Date();
  $('date').value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
$('reset').onclick = () => {
  revision++;
  for (const k of keys) {
    $(k).value = '';
    delete pending[k];
    delete names[k];
  }
  $('url').value = '';
  observations = [];
  example = false;
  syncRunButton();
  sampleKeys.clear();
  clearReport();
  renderObservations();
  updateSizes();
  selectTab('html');
  for (const id of ['model', 'question', 'answer', 'citations']) $(id).value = '';
  today();
  status(t('Workspace reset.', '已重置工作台。'));
  status('', false, 'obs-status');
  $('url').focus();
};
function safeURL(raw) {
  try {
    return validateSourceURL(raw);
  } catch {}
}
function provenance() {
  if (example) return t('Synthetic example', '合成示例');
  if (sampleKeys.size) return t('Edited example', '基于合成示例');
  return t('Local input', '本地来源');
}
function run() {
  clearReport();
  if (Object.keys(pending).length)
    return status(t('Wait for files to finish loading.', '请等待文件载入完成。'), true);
  const url = $('url').value.trim();
  if (!safeURL(url)) {
    $('url').focus();
    return status(
      t('Enter an HTTP or HTTPS URL without credentials.', '请输入不含凭据的 HTTP 或 HTTPS 网址。'),
      true
    );
  }
  const invalid = keys.find((k) => enc.encode($(k).value).length > max);
  if (invalid || !htmlContent.test($('html').value)) {
    const k = invalid || 'html';
    selectTab(k);
    $(k).focus();
    return status(
      invalid
        ? sourceLabel[k] + t(' exceeds 2 MB.', ' 超过 2 MB。')
        : $('html').value.trim() ? htmlError : t('Paste or import HTML to run an audit.', '请粘贴或导入 HTML。'),
      true
    );
  }
  try {
    const values = { url, html: $('html').value, observations: observations.map((x) => x.raw) };
    for (const k of keys.slice(1)) if ($(k).value.trim()) values[k] = $(k).value;
    report = auditOffline(values);
    if (sampleKeys.size)
      report.method += ' · ' + (example ? 'Synthetic example' : 'Edited synthetic example');
    renderReport();
    status(t('Audit complete', '审计完成') + ' · ' + provenance());
    $('report-title').focus({ preventScroll: true });
    if (innerWidth <= 900 || $('results').getBoundingClientRect().top < 0)
      $('results').scrollIntoView({ block: 'start' });
  } catch (e) {
    clearReport();
    status(e.message, true);
  }
}
$('audit-form').onsubmit = (e) => {
  e.preventDefault();
  run();
};
$('preview').onclick = $('sample').onclick = async () => {
  if (
    !example &&
    ['url', ...keys].some((k) => $(k).value) &&
    !confirm(
      t(
        'Replace the current sources with the synthetic example? Your manual observations will stay in this session.',
        '用合成示例替换现有来源？手动观察记录会保留在本次会话中。'
      )
    )
  )
    return;
  const start = ++revision;
  $('preview').disabled = $('sample').disabled = true;
  status(t('Loading synthetic example…', '正在载入合成示例…'));
  try {
    const res = await fetch('/demonstration.json', { mode: 'same-origin', redirect: 'error' });
    if (!res.ok) throw Error();
    const f = await res.json();
    if (start !== revision) return;
    for (const k of ['url', ...keys]) {
      $(k).value = f[k] || '';
      delete pending[k];
      delete names[k];
      sampleKeys.add(k);
    }
    syncRunButton();
    example = true;
    updateSizes();
    selectTab('html');
    run();
  } catch {
    if (start === revision) status(t('Could not load example. Try again.', '示例加载失败，请重试。'), true);
  } finally {
    $('preview').disabled = $('sample').disabled = false;
  }
};
const limitsZh = [
  '结果仅基于提供的内容，无法确认收录、流量、排名或模型引用。',
  'robots.txt 规则无法反映防火墙或机器人管理系统的实际行为。',
  '解析 HTML 时不执行脚本。客户端渲染的内容需要手动提供渲染后的 HTML。',
  'JSON-LD 仅检查语法与类型，不验证全部 schema.org 属性或富媒体搜索结果资格。',
  '不会请求链接目标、站点地图索引中的子文件或外部 API。'
];
function renderReport() {
  $('empty').hidden = true;
  $('report').hidden = $('report-actions').hidden = false;
  const time = make(
    'time',
    '',
    new Date(report.auditedAt).toLocaleString(zh ? 'zh-CN' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'medium'
    })
  );
  time.dateTime = report.auditedAt;
  $('report-context').replaceChildren(
    make('strong', 'context-url', report.url),
    make('span', 'provenance', provenance()),
    time
  );
  $('counts').replaceChildren(
    ...['warning', 'missing', 'unknown', 'pass'].map((state) => {
      const b = make('button', 'count ' + state);
      b.append(icon(state), make('span', '', labels[state]), make('strong', '', report.counts[state]));
      b.onclick = () => {
        $('filter').value = $('filter').value === state ? 'all' : state;
        renderFindings();
      };
      b.dataset.state = state;
      return b;
    })
  );
  $('limitations').replaceChildren(...(zh ? limitsZh : report.limitations).map((x) => make('li', '', x)));
  renderFindings(true);
}
function crawlerTable() {
  const box = make('div', 'agents');
  for (const r of report.artifacts.robotsRules) {
    const row = make('div');
    const use = ['GPTBot', 'ClaudeBot'].includes(r.agent)
      ? t('Training', '训练')
      : r.agent === 'ChatGPT-User'
        ? t('User request', '用户请求')
        : ['Googlebot', 'bingbot'].includes(r.agent)
          ? t('Search', '搜索')
          : t('AI search', 'AI 搜索');
    const rule = r.rule ? r.rule.type + ' ' + r.rule.path : t('No matching rule', '无匹配规则');
    row.append(
      make('span', '', use),
      make('strong', '', r.agent),
      make('code', r.allowed ? 'pass' : 'warning', rule)
    );
    box.append(row);
  }
  return box;
}
function locateSource(summary, item) {
  const input = $('html');
  const back = $('return-check');
  back.hidden = false;
  back.textContent = t('Return to check', '返回检查项') + ' ↩';
  back.onclick = () => {
    clearReturn();
    summary.focus({ preventScroll: true });
    summary.scrollIntoView({ block: 'start' });
  };
  selectTab('html');
  input.focus({ preventScroll: true });
  input.setSelectionRange(item.offset, item.offset + item.text.length);
  input.scrollIntoView({ block: 'center' });
}
function observedText(id, detail) {
  // Structured evidence is serialized by the core. Keep literal page text as supplied.
  if (!['social', 'schema', 'h1', 'headings'].includes(id)) return detail;
  const records = JSON.parse(detail);
  if (!records.length)
    return id === 'schema'
      ? t('No JSON-LD blocks', '未找到 JSON-LD')
      : t('No matching headings', '未找到对应标题');
  return records
    .map((record) => {
      if (id === 'social') return record.name + '  ' + (record.values.join(' | ') || t('(empty)', '（空）'));
      if (id === 'schema')
        return (
          '#' +
          (record.index + 1) +
          '  ' +
          (record.error ||
            record.types.join(', ') ||
            t('Valid JSON, no type found', 'JSON 可解析，未找到类型'))
        );
      return 'H' + record.level + '  ' + (record.text || t('(empty)', '（空）'));
    })
    .join('\n');
}
function evidenceBody(f, summary) {
  const body = make('div', 'finding-body');
  const k = artifact(f.id);
  for (const e of f.evidence) {
    const head = make('div', 'evidence-head');
    head.append(make('strong', '', t('Evidence', '证据')), make('span', 'kind', e.kind));
    const url = safeURL(e.url);
    if (url) {
      const a = make('a', '', url.href);
      a.append(icon('outside'));
      a.href = url.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      head.append(a);
    }
    body.append(head);
    if (f.id === 'search-crawlers') body.append(crawlerTable());
    else body.append(make('code', 'observed', observedText(f.id, e.detail)));
  }
  if (k === 'html') {
    snippets ??= htmlExcerpts($('html').value);
    const matches = snippets.get(f.id) || [];
    if (matches.length) {
      const source = make('div', 'excerpt');
      const heading = make('div', 'excerpt-heading');
      heading.append(make('span', '', names.html || t('HTML excerpt', 'HTML 片段')), make('span', 'view-html-label', t('View in HTML ↓', '在 HTML 中查看 ↓')));
      source.append(heading);
      for (const item of matches) {
        const { line, text, truncated } = item;
        const row = make('button');
        row.type = 'button';
        row.title = t('Show line ' + line + ' in the HTML editor', '在 HTML 中查看第 ' + line + ' 行');
        row.onclick = () => locateSource(summary, item);
        row.append(make('span', 'line', line), make('code', '', text + (truncated ? '…' : '')));
        source.append(row);
      }
      body.append(source);
    }
  } else if (k !== 'http' && $(k).value.trim()) {
    const panel = make('details', 'raw');
    panel.append(
      make('summary', '', t('Source preview', '来源预览') + ' · ' + (names[k] || sourceLabel[k])),
      make('code', 'excerpt', $(k).value.slice(0, 1600) + ($(k).value.length > 1600 ? '…' : ''))
    );
    body.append(panel);
  }
  const next = make('div', 'next');
  let fix = zh ? fixZh[f.id] || f.fix : f.fix;
  if (f.evidence[0].kind === 'resource' && f.state === 'pass')
    fix = t(
      'This local file was supplied. Use the CLI to verify the live HTTP response.',
      '已提供本地文件。请使用 CLI 核对在线 HTTP 响应。'
    );
  if (f.state === 'unknown') {
    if (k === 'html')
      fix = t(
        'The HTML has no explicit noindex. Check X-Robots-Tag with a live CLI audit before drawing conclusions.',
        'HTML 中未发现明确的 noindex。请使用本地 CLI 检查 X-Robots-Tag 响应头。'
      );
    if (f.evidence[0].kind === 'input')
      fix = t(
        'Add ' +
          sourceLabel[k] +
          ' if available and run again. Omitted files tell us nothing about live availability.',
        '如有 ' + sourceLabel[k] + '，请添加后重新审计。未提供文件无法说明在线可用性。'
      );
    if (f.id === 'sitemap-page')
      fix = t(
        'Provide a valid URL set for the page. Child sitemaps are not fetched.',
        '请提供包含本页的有效网址集。工具不会请求子站点地图。'
      );
  } else if (f.id === 'indexability') {
    fix = t(
      'Keep noindex if exclusion is intentional. For a public search result, review the robots meta tag and X-Robots-Tag header before removing it.',
      '若有意排除本页，请保留 noindex。若希望被索引，请先复核 robots 元标签和 X-Robots-Tag 响应头，再决定是否移除。'
    );
  }
  next.append(
    make('strong', '', f.state === 'pass' ? t('Context', '说明') : t('Next step', '下一步')),
    make('p', '', fix)
  );
  body.append(next);
  return body;
}
function findingRow(f, open) {
  const details = make('details', 'finding');
  const summary = make('summary');
  const state = make('span', 'state ' + f.state);
  state.append(icon(f.state), labels[f.state]);
  const badge = make('span', 'priority ' + f.priority);
  badge.append(make('i'), priority[f.priority], make('span', 'priority-context', t('priority', '优先级')));
  summary.append(
    make('h3', '', zh ? titles[f.id] || f.title : f.title),
    make('span', 'source-label', sourceLabel[artifact(f.id)]),
    badge,
    state
  );
  details.append(summary);
  function expand() {
    if (details.open && details.children.length === 1 && report) details.append(evidenceBody(f, summary));
  }
  details.ontoggle = expand;
  if (open) {
    details.open = true;
    expand();
  }
  return details;
}
function renderFindings(initial = false) {
  clearReturn();
  if (!report) return;
  const state = $('filter').value,
    q = $('search').value.trim().toLowerCase();
  const level = $('priority').value,
    group = $('group').value;
  document
    .querySelectorAll('.count')
    .forEach((x) => x.setAttribute('aria-pressed', x.dataset.state === state));
  const findings = report.findings
    .filter(
      (f) =>
        (state === 'all' || state === f.state) &&
        (level === 'all' || level === f.priority) &&
        (group === 'all' || group === area(f.id)) &&
        (!q ||
          [
            f.title,
            titles[f.id],
            f.fix,
            fixZh[f.id],
            sourceLabel[artifact(f.id)],
            ...(f.id === 'search-crawlers' ? report.artifacts.robotsRules.map((r) => r.agent) : []),
            ...f.evidence.flatMap((e) => [e.detail, e.url, e.kind])
          ].some((x) =>
            String(x || '')
              .toLowerCase()
              .includes(q)
          ))
    )
    .sort(reviewOrder);
  $('finding-count').textContent = findings.length + ' / ' + report.findings.length;
  $('findings').replaceChildren(...findings.map((f, i) => findingRow(f, initial && i === 0)));
  if (!findings.length) {
    const empty = make('div', 'no-results', t('No matching checks.', '没有匹配的检查项。'));
    const reset = make('button', 'plain', t('Clear filters', '清除筛选'));
    reset.onclick = () => {
      for (const id of ['filter', 'priority', 'group']) $(id).value = 'all';
      $('search').value = '';
      renderFindings();
      $('search').focus();
    };
    empty.append(reset);
    $('findings').append(empty);
  }
}
for (const id of ['filter', 'priority', 'group']) $(id).onchange = () => renderFindings();
$('search').oninput = () => renderFindings();
function save(content, name, type) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
$('export-json').onclick = () => {
  if (report) save(JSON.stringify(report, null, 2), 'geo-audit.json', 'application/json');
};
$('export-md').onclick = () => {
  if (report) save(markdown(report), 'geo-audit.md', 'text/markdown');
};
async function copy(text, id) {
  try {
    await navigator.clipboard.writeText(text);
    status(t('Copied to clipboard.', '已复制到剪贴板。'), false, id);
  } catch {
    status(
      id === 'copy-status'
        ? t('Clipboard unavailable. Download MD instead.', '无法使用剪贴板，请下载 MD。')
        : t('Select and copy the command manually.', '请选中并手动复制命令。'),
      true,
      id
    );
  }
}
$('copy-report').onclick = () => {
  if (report) copy(markdown(report), 'copy-status');
};
$('copy-command').onclick = () => copy($('command').textContent, 'cli-status');
$('observation-form').onsubmit = (e) => {
  e.preventDefault();
  try {
    const raw = {
      model: $('model').value,
      question: $('question').value,
      date: $('date').value,
      response: $('answer').value,
      citations: $('citations')
        .value.split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean)
    };
    if (Object.values(raw).map(String).join('').length > 100000 || observations.length >= 30)
      throw Error(
        t(
          'Limit of 30 observations and 100,000 characters per entry.',
          '最多记录 30 条，每条最多 10 万字符。'
        )
      );
    if (!raw.model.trim() || !raw.question.trim())
      throw Error(t('Enter a model and a question.', '请填写模型和问题。'));
    if (!raw.response.trim()) throw Error(t('Paste an observed answer.', '请粘贴实际回答。'));
    if (raw.citations.some((x) => !safeURL(x)))
      throw Error(
        t(
          'Use one HTTP(S) citation URL per line without credentials.',
          '每行填写一个不含凭据的 HTTP(S) 引用网址。'
        )
      );
    const parsed = importObservation(raw);
    observations.push({ raw, parsed });
    if (report) report.observations = observations.map((x) => x.parsed);
    renderObservations();
    status(
      t('Observation saved locally for this session.', '观察已保存在当前本地会话。'),
      false,
      'obs-status'
    );
    $('answer').value = $('citations').value = '';
  } catch (e) {
    status(e.message, true, 'obs-status');
  }
};
function renderObservations() {
  $('obs-count').textContent = observations.length;
  $('observations').replaceChildren(
    ...observations.map((o, i) => {
      const card = make('article', 'obs-card'),
        head = make('header');
      head.append(make('strong', '', o.parsed.model + ' · ' + o.parsed.date));
      const b = make('button', 'small-action', t('Remove', '移除'));
      b.onclick = () => {
        observations.splice(i, 1);
        if (report) report.observations = observations.map((x) => x.parsed);
        renderObservations();
        status('', false, 'obs-status');
      };
      head.append(b);
      card.append(
        head,
        make('p', '', o.parsed.question),
        make(
          'p',
          '',
          t(
            'User-supplied evidence; citation URLs not independently verified.',
            '用户提供的证据，引用网址未经独立验证。'
          )
        )
      );
      const answer = make('details');
      answer.append(
        make('summary', '', t('View answer', '查看回答')),
        make('p', 'answer', o.parsed.response)
      );
      card.append(answer);
      for (const [label, list] of [
        [t('Literal URLs in answer', '回答中的文字网址'), o.parsed.literalResponseURLs],
        [t('User-reported citations', '用户报告的引用'), o.parsed.userReportedCitations]
      ]) {
        card.append(make('p', '', label + ' (' + list.length + ')'));
        const ul = make('ul');
        ul.append(...list.map((x) => make('li', '', x)));
        card.append(ul);
      }
      return card;
    })
  );
}
today();
selectTab('html');
updateSizes();
