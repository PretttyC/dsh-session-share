/**
 * Single-file HTML renderer for the share document.
 *
 * The output is a complete page: inline styles only, no scripts, no external
 * fonts or images, so one file opens correctly anywhere.
 */
import { describeAttachmentLabel } from './share-model.js';
import { parseUiSpec, uiSpecToHtml } from './dsh-ui.js';

/**
 * @param {{ title: string, turns: object[], stats: object }} document
 * @param {{ generatedAt?: string, theme?: 'auto' | 'light' | 'dark' }} options
 *   `theme` fixes the palette; `auto` follows the reader's system setting.
 * @returns {string} a complete HTML document
 */
export function renderHtml(document, options = {}) {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const theme = options.theme === 'dark' || options.theme === 'light' ? options.theme : 'auto';
  const stats = document.stats ?? { turns: 0, toolCalls: 0 };
  const meta = [
    `${stats.turns} ${stats.turns === 1 ? 'turn' : 'turns'}`,
    stats.toolCalls > 0 ? `${stats.toolCalls} ${stats.toolCalls === 1 ? 'tool call' : 'tool calls'}` : '',
    `shared ${formatDate(generatedAt)}`,
  ].filter((part) => part !== '');

  const turns = document.turns.map(renderTurn).filter((html) => html !== '');

  return `<!doctype html>
<html lang="en"${theme === 'auto' ? '' : ` data-theme="${theme}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="generator" content="DeepSeek Harness session share">
<title>${escapeHtml(document.title)}</title>
<style>${STYLES}</style>
</head>
<body>
<main class="page">
<header class="head">
<p class="brand">DeepSeek Harness &middot; session transcript</p>
<h1>${escapeHtml(document.title)}</h1>
<p class="meta">${escapeHtml(meta.join(' · '))}</p>
</header>
${turns.join('\n')}
<footer class="foot">Shared from DeepSeek Harness &middot; ${escapeHtml(formatDate(generatedAt))}</footer>
</main>
</body>
</html>
`;
}

function renderTurn(turn) {
  const parts = [];
  if (turn.user.text !== '' || turn.user.attachments.length > 0) {
    const chips = turn.user.attachments.map((attachment) => `<span class="chip">${escapeHtml(describeAttachmentLabel(attachment))}</span>`);
    parts.push(`<div class="user"><div class="bubble">${renderRichText(turn.user.text)}${chips.join('')}</div></div>`);
  }

  for (const item of turn.items) {
    if (item.type === 'text') parts.push(`<div class="reply">${renderRichText(item.text)}</div>`);
    else if (item.type === 'reasoning') {
      parts.push(`<details class="reasoning"><summary>Reasoning</summary>${renderRichText(item.text)}</details>`);
    } else if (item.type === 'attachment') {
      parts.push(`<p class="chip">${escapeHtml(describeAttachmentLabel(item.attachment))}</p>`);
    } else if (item.type === 'tool') {
      parts.push(renderTool(item));
    }
  }

  return parts.length === 0 ? '' : `<section class="turn">\n${parts.join('\n')}\n</section>`;
}

function renderTool(item) {
  const rows = [];
  const argumentsText = jsonArguments(item.arguments);
  if (argumentsText !== '') rows.push(`<pre><code>${escapeHtml(argumentsText)}</code></pre>`);
  if (item.result !== undefined) {
    const label = item.result.isError ? 'error' : 'result';
    const text = item.result.text !== '' ? item.result.text : item.result.reason;
    rows.push(`<p class="row-label${item.result.isError ? ' is-error' : ''}">${label}</p>`);
    if (text !== '') rows.push(`<pre><code>${escapeHtml(text)}</code></pre>`);
  }
  const preview = toolPreview(item);
  return `<details class="tool"><summary><span class="tag">tool</span><span class="tool-name">${escapeHtml(item.name)}</span>${preview === '' ? '' : `<span class="tool-preview">${escapeHtml(preview)}</span>`}</summary>\n${rows.join('\n')}\n</details>`;
}

/** One line of the call or its result, so a closed tool still says something. */
function toolPreview(item) {
  const resultText = item.result === undefined
    ? ''
    : item.result.text !== '' ? item.result.text : item.result.reason;
  const source = resultText !== '' ? resultText : jsonArguments(item.arguments);
  const line = source.split('\n').map((part) => part.trim()).find((part) => part !== '') ?? '';
  return line.length > 96 ? `${line.slice(0, 96)}…` : line;
}

/**
 * Markdown subset: fences (including dsh-ui specs), headings, tables, lists,
 * quotes, rules and paragraphs. Best effort — the source is model output, not
 * a strict CommonMark document.
 */
function renderRichText(text) {
  const source = String(text ?? '').replace(/\r\n?/gu, '\n');
  if (source.trim() === '') return '';
  return renderBlocks(source.split('\n'));
}

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/u;
const FENCE_CLOSE = (marker) => new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`, 'u');
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/u;
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])(?:\s+(.*))?$/u;
const ALERT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/u;
const TABLE_RULE = /^ {0,3}\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/u;

function renderBlocks(lines) {
  const out = [];
  let paragraph = [];
  let i = 0;

  const flush = () => {
    if (paragraph.length === 0) return;
    out.push(`<p>${paragraph.map((line) => inline(line)).join('<br>')}</p>`);
    paragraph = [];
  };

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      flush();
      i += 1;
      continue;
    }

    const fence = FENCE_OPEN.exec(line);
    if (fence !== null) {
      flush();
      const marker = fence[1];
      const info = fence[2].trim();
      const body = [];
      i += 1;
      while (i < lines.length) {
        if (FENCE_CLOSE(marker).test(lines[i])) {
          i += 1;
          break;
        }
        body.push(lines[i]);
        i += 1;
      }
      out.push(renderFence(body.join('\n'), info));
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading !== null) {
      flush();
      const level = Math.min(6, heading[1].length + 2);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }

    if (RULE.test(line)) {
      flush();
      out.push('<hr>');
      i += 1;
      continue;
    }

    if (isTableStart(lines, i)) {
      flush();
      const table = renderTable(lines, i);
      out.push(table.html);
      i = table.next;
      continue;
    }

    if (/^ {0,3}>/u.test(line)) {
      flush();
      const quote = renderQuote(lines, i);
      out.push(quote.html);
      i = quote.next;
      continue;
    }

    if (isListItem(line)) {
      flush();
      const list = renderList(lines, i);
      out.push(list.html);
      i = list.next;
      continue;
    }

    paragraph.push(line);
    i += 1;
  }

  flush();
  return out.join('\n');
}

function renderFence(body, info) {
  if (info === 'dsh-ui') {
    const spec = parseUiSpec(body);
    if (spec !== null) {
      const rendered = uiSpecToHtml(spec, { inline, blocks: renderRichText, escapeHtml });
      if (rendered !== null) return rendered;
    }
    return `<pre class="ui-raw"><code>${escapeHtml(prettyJson(body))}</code></pre>`;
  }
  const language = /^[A-Za-z0-9_+#.-]+/u.exec(info)?.[0] ?? '';
  return `<pre${language === '' ? '' : ` data-lang="${escapeHtml(language)}"`}><code>${escapeHtml(body)}</code></pre>`;
}

function isTableStart(lines, index) {
  if (index + 1 >= lines.length) return false;
  if (!lines[index].includes('|')) return false;
  return TABLE_RULE.test(lines[index + 1]);
}

function splitRow(line) {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
  const cells = [];
  let current = '';
  let inCode = false;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === '\\' && text[index + 1] === '|') {
      current += '|';
      index += 1;
      continue;
    }
    if (ch === '`') inCode = !inCode;
    if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function renderTable(lines, start) {
  const head = splitRow(lines[start]);
  const aligns = splitRow(lines[start + 1]).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    return left && right ? 'center' : right ? 'right' : left ? 'left' : '';
  });
  let i = start + 2;
  const rows = [];
  while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
    rows.push(splitRow(lines[i]));
    i += 1;
  }
  const cell = (tag, value, index) => {
    const align = aligns[index];
    return `<${tag}${align === '' ? '' : ` style="text-align:${align}"`}>${inline(value)}</${tag}>`;
  };
  const headHtml = head.map((value, index) => cell('th', value, index)).join('');
  const bodyHtml = rows.map((row) => `<tr>${row.map((value, index) => cell('td', value, index)).join('')}</tr>`).join('');
  return {
    html: `<div class="table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`,
    next: i,
  };
}

function renderQuote(lines, start) {
  const inner = [];
  let i = start;
  while (i < lines.length && /^ {0,3}>/u.test(lines[i])) {
    inner.push(lines[i].replace(/^ {0,3}> ?/u, ''));
    i += 1;
  }
  const alert = ALERT.exec(inner[0] ?? '');
  if (alert !== null) {
    inner.shift();
    const tone = { NOTE: 'info', TIP: 'success', IMPORTANT: 'info', WARNING: 'warning', CAUTION: 'error' }[alert[1]];
    const title = alert[2];
    return {
      html: `<div class="ui-callout ui-tone-${tone}">${title === '' ? '' : `<p class="ui-callout-title">${inline(title)}</p>`}${renderRichText(inner.join('\n'))}</div>`,
      next: i,
    };
  }
  return { html: `<blockquote>${renderRichText(inner.join('\n'))}</blockquote>`, next: i };
}

function isListItem(line) {
  return LIST_ITEM.test(line) && !/^ {0,3}\|/u.test(line);
}

function renderList(lines, start) {
  const root = { ordered: false, items: [], indent: -1 };
  const stack = [{ indent: -1, list: root }];
  let i = start;
  let last = null;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      let lookahead = i + 1;
      while (lookahead < lines.length && lines[lookahead].trim() === '') lookahead += 1;
      if (lookahead < lines.length && isListItem(lines[lookahead])) {
        i = lookahead;
        continue;
      }
      break;
    }

    const match = LIST_ITEM.exec(line);
    if (match !== null) {
      const indent = match[1].replace(/\t/gu, '    ').length;
      const ordered = /\d/u.test(match[2]);
      while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
      let top = stack[stack.length - 1];
      if (indent > top.indent + 1 && last !== null) {
        const child = { ordered, items: [], indent };
        last.children.push(child);
        stack.push({ indent, list: child });
        top = stack[stack.length - 1];
      }
      if (top.list.items.length === 0) {
        top.list.ordered = ordered;
        top.indent = indent;
      }
      const item = { text: match[3] ?? '', children: [], task: null };
      const task = /^\[( |x|X)\]\s+(.*)$/u.exec(item.text);
      if (task !== null) {
        item.task = task[1].toLowerCase() === 'x';
        item.text = task[2];
      }
      top.list.items.push(item);
      last = item;
      i += 1;
      continue;
    }

    if (last === null) break;
    if (/^\s/u.test(line) === false) break;
    last.text += `\n${line.trim()}`;
    i += 1;
  }

  return { html: listHtml(root), next: i };
}

function listHtml(list) {
  const tag = list.ordered ? 'ol' : 'ul';
  const items = list.items.map((item) => {
    const box = item.task === null ? '' : `<span class="task-box${item.task ? ' is-done' : ''}" aria-hidden="true">${item.task ? '&#10003;' : ''}</span>`;
    const text = item.text === '' ? '' : `${box}${inline(item.text).replace(/\n/gu, '<br>')}`;
    const children = item.children.map((child) => listHtml(child)).join('');
    return `<li${item.task === null ? '' : ' class="task"'}>${text}${children}</li>`;
  }).join('');
  return `<${tag}>${items}</${tag}>`;
}

/**
 * Inline Markdown: code spans, images, links, autolinks, emphasis.
 * Every bare character is HTML escaped; only known syntax produces markup.
 */
function inline(text) {
  const source = String(text ?? '');
  let out = '';
  let i = 0;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '`') {
      let run = 1;
      while (source[i + run] === '`') run += 1;
      const marker = '`'.repeat(run);
      const end = source.indexOf(marker, i + run);
      if (end !== -1) {
        const code = source.slice(i + run, end).replace(/^ | $/gu, '');
        out += `<code>${escapeHtml(code)}</code>`;
        i = end + run;
        continue;
      }
      out += '`';
      i += 1;
      continue;
    }

    if (ch === '!') {
      const image = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/u.exec(source.slice(i));
      if (image !== null) {
        out += `<span class="chip">${escapeHtml(image[1] === '' ? image[2] : image[1])}</span>`;
        i += image[0].length;
        continue;
      }
    }

    if (ch === '[') {
      const link = /^\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/u.exec(source.slice(i));
      if (link !== null) {
        out += renderLink(link[1], link[2]);
        i += link[0].length;
        continue;
      }
    }

    if (ch === '<') {
      const auto = /^<((?:https?|mailto):[^>\s]+)>/u.exec(source.slice(i));
      if (auto !== null) {
        out += renderLink(auto[1], auto[1]);
        i += auto[0].length;
        continue;
      }
    }

    const emphasis = emphasisAt(source, i);
    if (emphasis !== null) {
      out += emphasis.html;
      i = emphasis.next;
      continue;
    }

    out += escapeHtml(ch);
    i += 1;
  }

  return out;
}

const EMPHASIS = [
  ['***', 'strong-em'],
  ['**', 'strong'],
  ['~~', 'strike'],
  ['__', 'strong'],
  ['*', 'em'],
  ['_', 'em'],
];

function emphasisAt(source, index) {
  const ch = source[index];
  if (ch !== '*' && ch !== '_' && ch !== '~') return null;
  for (const [marker, kind] of EMPHASIS) {
    if (source.startsWith(marker, index) === false) continue;
    if (marker[0] === '_' && /[A-Za-z0-9]/u.test(source[index - 1] ?? '')) continue;
    const end = source.indexOf(marker, index + marker.length);
    if (end === -1) continue;
    const content = source.slice(index + marker.length, end);
    if (content.trim() === '' || content.includes('\n')) continue;
    if (/\s$/u.test(content)) continue;
    if (marker[0] === '_' && /[A-Za-z0-9]/u.test(source[end + marker.length] ?? '')) continue;
    const inner = inline(content);
    const html = kind === 'strong-em'
      ? `<strong><em>${inner}</em></strong>`
      : kind === 'strong' ? `<strong>${inner}</strong>`
        : kind === 'em' ? `<em>${inner}</em>`
          : `<del>${inner}</del>`;
    return { html, next: end + marker.length };
  }
  return null;
}

function renderLink(label, href) {
  const target = href.trim();
  if (/^https?:/iu.test(target) || /^mailto:/iu.test(target) || /^#/u.test(target)) {
    return `<a href="${escapeHtml(target)}" rel="noreferrer noopener">${inline(label)}</a>`;
  }
  return escapeHtml(label);
}

function prettyJson(body) {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

function jsonArguments(text) {
  if (typeof text !== 'string' || text.trim() === '') return '';
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const STYLES = `
:root {
  color-scheme: light dark;
  --bg: #f5f6f8;
  --card: #ffffff;
  --text: #171a1f;
  --muted: #6b7280;
  --border: #e5e7eb;
  --accent: #2f6fed;
  --accent-soft: #eef3ff;
  --code: #f5f6f8;
  --error: #b42318;
  --success: #1a7f37;
  --warning: #9a6700;
}
/* The reader's system setting only applies when the file has no explicit theme. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    --bg: #16181c;
    --card: #1e2126;
    --text: #e8eaed;
    --muted: #9aa2ad;
    --border: #2c3037;
    --accent: #7aa2ff;
    --accent-soft: #1f2a44;
    --code: #16181c;
    --error: #ff8a7a;
    --success: #5dd39e;
    --warning: #e3b341;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #16181c;
  --card: #1e2126;
  --text: #e8eaed;
  --muted: #9aa2ad;
  --border: #2c3037;
  --accent: #7aa2ff;
  --accent-soft: #1f2a44;
  --code: #16181c;
  --error: #ff8a7a;
  --success: #5dd39e;
  --warning: #e3b341;
}
:root[data-theme="light"] { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 32px 16px 64px;
  background: var(--bg);
  color: var(--text);
  font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
}
.page { max-width: 800px; margin: 0 auto; }
.head { padding: 8px 8px 20px; }
.brand {
  margin: 0 0 10px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: .09em;
  text-transform: uppercase;
  color: var(--muted);
}
h1 { margin: 0 0 10px; font-size: 27px; line-height: 1.25; font-weight: 650; letter-spacing: -.01em; }
.meta { margin: 0; font-size: 13px; color: var(--muted); }
.turn {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 18px;
  padding: 22px 24px;
  margin: 0 0 18px;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .04);
}
.user { display: flex; justify-content: flex-end; margin: 0 0 16px; }
.bubble {
  max-width: 88%;
  background: var(--accent-soft);
  border-radius: 16px 16px 4px 16px;
  padding: 12px 16px;
  font-size: 15.5px;
}
.bubble p { margin: 0 0 8px; }
.bubble p:last-child { margin-bottom: 0; }
.reply { margin: 0 0 14px; font-size: 15.5px; }
.reply:last-child { margin-bottom: 0; }
.reply p { margin: 0 0 12px; }
.reply p:last-child { margin-bottom: 0; }
.reply h3, .reply h4, .reply h5, .reply h6 { margin: 18px 0 8px; font-size: 17px; font-weight: 650; line-height: 1.4; }
.reply h3:first-child, .reply h4:first-child, .reply h5:first-child { margin-top: 0; }
.reply ul, .reply ol { margin: 0 0 12px; padding-left: 22px; }
.reply li { margin: 3px 0; }
.reply li > ul, .reply li > ol { margin: 3px 0 0; }
.reply blockquote {
  margin: 0 0 12px;
  padding: 2px 0 2px 14px;
  border-left: 3px solid var(--border);
  color: var(--muted);
}
.reply blockquote p:last-child { margin-bottom: 0; }
.reply hr { margin: 18px 0; border: none; border-top: 1px solid var(--border); }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.table-wrap { margin: 0 0 12px; overflow-x: auto; border: 1px solid var(--border); border-radius: 12px; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { padding: 8px 12px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--border); }
th { background: var(--code); font-weight: 650; white-space: nowrap; }
tbody tr:last-child td { border-bottom: none; }
.task { list-style: none; }
.task-box {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin: 0 7px 0 -19px;
  border: 1px solid var(--border);
  border-radius: 4px;
  font-size: 10px;
  line-height: 13px;
  text-align: center;
  color: var(--card);
  vertical-align: 1px;
}
.task-box.is-done { background: var(--accent); border-color: var(--accent); }
code {
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  font-size: .9em;
  background: var(--code);
  border-radius: 5px;
  padding: 1px 5px;
}
pre {
  margin: 0 0 12px;
  padding: 13px 15px;
  background: var(--code);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow-x: auto;
}
pre code { background: none; padding: 0; font-size: 12.8px; line-height: 1.6; }
details { margin: 0 0 12px; }
details.tool, details.reasoning {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 10px 14px;
  background: var(--code);
}
details.tool > summary, details.reasoning > summary { cursor: pointer; font-size: 13px; color: var(--muted); }
details.tool[open] > summary, details.reasoning[open] > summary { margin-bottom: 6px; }
.tag {
  display: inline-block;
  margin-right: 8px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--card);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .06em;
  text-transform: uppercase;
  color: var(--muted);
}
.tool-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--text); font-size: 13px; }
.tool-preview {
  margin-left: 10px;
  color: var(--muted);
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 70%;
  display: inline-block;
  vertical-align: bottom;
}
details.tool pre, details.reasoning p { margin: 10px 0 2px; }
.row-label { margin: 12px 0 0; font-size: 11px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--muted); }
.row-label.is-error { color: var(--error); }
.chip {
  display: inline-block;
  margin: 8px 8px 0 0;
  padding: 3px 9px;
  border: 1px dashed var(--border);
  border-radius: 8px;
  font-size: 12px;
  color: var(--muted);
}
.ui-block { margin: 0 0 12px; }
.ui-block > *:last-child { margin-bottom: 0; }
.ui-callout {
  margin: 0 0 12px;
  padding: 12px 16px;
  border: 1px solid var(--border);
  border-left: 3px solid var(--accent);
  border-radius: 10px;
  background: var(--code);
}
.ui-tone-success { border-left-color: var(--success); }
.ui-tone-warning { border-left-color: var(--warning); }
.ui-tone-error { border-left-color: var(--error); }
.ui-callout-title { margin: 0 0 6px; font-size: 14px; font-weight: 650; }
.ui-callout p:last-child { margin-bottom: 0; }
.ui-card {
  margin: 0 0 12px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
}
.ui-card-title { margin: 0 0 8px; font-weight: 650; }
.ui-table-wrap { margin: 0 0 12px; overflow-x: auto; border: 1px solid var(--border); border-radius: 12px; }
.ui-steps, .ui-choices, .ui-list { margin: 0 0 12px; padding-left: 22px; }
.ui-steps li, .ui-choices li, .ui-list li { margin: 4px 0; }
.ui-steps > li::marker { font-weight: 650; }
.ui-step-title { margin: 0 0 2px; font-weight: 600; }
.ui-choice-label { margin: 0; font-weight: 600; }
.ui-choice-detail { margin: 0 0 4px; font-size: 14px; color: var(--muted); }
.ui-raw code { white-space: pre-wrap; }
.foot { margin: 24px 0 0; text-align: center; font-size: 12px; color: var(--muted); }
@media print {
  :root, :root[data-theme] {
    color-scheme: light;
    --bg: #fff;
    --card: #fff;
    --text: #171a1f;
    --muted: #4b5563;
    --border: #dfe3e8;
    --code: #f5f6f8;
  }
  body { background: #fff; padding: 0; }
  .turn { box-shadow: none; break-inside: avoid; }
  details { break-inside: avoid; }
}
`;