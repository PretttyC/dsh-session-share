/**
 * Renders the ```dsh-ui fences a DSH reply can carry.
 *
 * A reply may embed a small component spec (tables, callouts, steps, options)
 * that the app draws as UI. A shared transcript has no component runtime, so
 * each known component is turned into its closest static equivalent — a real
 * table, a tinted note, a numbered list. Anything the vocabulary does not cover
 * yet falls back to the original fence, so no content is ever lost.
 */

/**
 * @param {string} body - the fence body.
 * @returns {object | null} the spec when it has an `items` array.
 */
export function parseUiSpec(body) {
  try {
    const spec = JSON.parse(body);
    if (spec === null || typeof spec !== 'object' || !Array.isArray(spec.items)) return null;
    return spec;
  } catch {
    return null;
  }
}

const TONES = new Set(['info', 'success', 'warning', 'error', 'neutral']);

function str(value) {
  return typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value);
}

function toneOf(item) {
  const tone = str(item.tone).toLowerCase();
  return TONES.has(tone) ? tone : 'neutral';
}

function asItems(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Static HTML for one spec.
 * @param {object} spec
 * @param {{ inline: (text: string) => string, blocks: (text: string) => string, escapeHtml: (text: string) => string }} render
 * @returns {string | null} null when no component could be drawn.
 */
export function uiSpecToHtml(spec, render) {
  const parts = asItems(spec.items)
    .map((item) => itemToHtml(item, render))
    .filter((part) => typeof part === 'string' && part !== '');
  if (parts.length === 0) return null;
  return `<div class="ui-block">${parts.join('\n')}</div>`;
}

function itemToHtml(item, render) {
  if (item === null || typeof item !== 'object') return '';
  const type = str(item.type);

  if (type === 'callout') {
    const title = str(item.title);
    const body = render.blocks(str(item.content));
    if (title === '' && body === '') return '';
    return `<aside class="ui-callout ui-tone-${toneOf(item)}">`
      + `${title === '' ? '' : `<p class="ui-callout-title">${render.inline(title)}</p>`}`
      + `${body}</aside>`;
  }

  if (type === 'table') {
    const columns = asItems(item.columns).map((column) => (typeof column === 'object' && column !== null ? str(column.label ?? column.title ?? column.key) : str(column)));
    const rows = asItems(item.rows);
    if (columns.length === 0 && rows.length === 0) return '';
    const head = columns.length === 0
      ? ''
      : `<thead><tr>${columns.map((column) => `<th>${render.inline(column)}</th>`).join('')}</tr></thead>`;
    const body = rows.map((row) => {
      const cells = Array.isArray(row) ? row : columns.map((_, index) => (row && typeof row === 'object' ? row[index] ?? Object.values(row)[index] : ''));
      return `<tr>${cells.map((cell) => `<td>${render.inline(str(cell))}</td>`).join('')}</tr>`;
    }).join('');
    return `<div class="ui-table-wrap"><table class="ui-table">${head}<tbody>${body}</tbody></table></div>`;
  }

  if (type === 'steps') {
    const steps = asItems(item.steps ?? item.items ?? item.content);
    if (steps.length === 0) return '';
    const list = steps.map((step) => {
      const title = typeof step === 'object' && step !== null ? str(step.title ?? step.label) : str(step);
      const detail = typeof step === 'object' && step !== null ? str(step.content ?? step.description ?? step.text) : '';
      return `<li>${title === '' ? '' : `<p class="ui-step-title">${render.inline(title)}</p>`}${detail === '' ? '' : render.blocks(detail)}</li>`;
    }).join('');
    return `<ol class="ui-steps">${list}</ol>`;
  }

  if (type === 'choices' || type === 'options') {
    const choices = asItems(item.choices ?? item.options ?? item.items);
    if (choices.length === 0) return '';
    const list = choices.map((choice) => {
      const label = typeof choice === 'object' && choice !== null ? str(choice.label ?? choice.title) : str(choice);
      const detail = typeof choice === 'object' && choice !== null ? str(choice.description ?? choice.detail) : '';
      return `<li><p class="ui-choice-label">${render.inline(label)}</p>${detail === '' ? '' : `<p class="ui-choice-detail">${render.inline(detail)}</p>`}</li>`;
    }).join('');
    return `<ul class="ui-choices">${list}</ul>`;
  }

  if (type === 'list') {
    const items = asItems(item.items);
    if (items.length === 0) return '';
    const list = items.map((entry) => `<li>${render.inline(str(entry))}</li>`).join('');
    return item.ordered === true ? `<ol class="ui-list">${list}</ol>` : `<ul class="ui-list">${list}</ul>`;
  }

  if (type === 'card') {
    const children = asItems(item.items ?? item.children).map((child) => itemToHtml(child, render)).filter(Boolean);
    if (children.length === 0) return '';
    const title = str(item.title);
    return `<section class="ui-card">${title === '' ? '' : `<p class="ui-card-title">${render.inline(title)}</p>`}${children.join('\n')}</section>`;
  }

  return '';
}

/**
 * Static Markdown for one spec.
 * @param {object} spec
 * @returns {string | null} null when nothing could be rendered.
 */
export function uiSpecToMarkdown(spec) {
  const parts = asItems(spec.items)
    .map((item) => itemToMarkdown(item))
    .filter((part) => typeof part === 'string' && part !== '');
  if (parts.length === 0) return null;
  return parts.join('\n\n');
}

function cell(value) {
  return str(value).replace(/\r?\n/gu, '<br>').replace(/\|/gu, '\\|');
}

function itemToMarkdown(item) {
  if (item === null || typeof item !== 'object') return '';
  const type = str(item.type);

  if (type === 'callout') {
    const tone = toneOf(item);
    const badge = { info: 'NOTE', success: 'TIP', warning: 'WARNING', error: 'CAUTION', neutral: 'NOTE' }[tone];
    const title = str(item.title);
    const lines = [`> [!${badge}]${title === '' ? '' : ` ${title}`}`];
    for (const line of str(item.content).split('\n')) lines.push(line === '' ? '>' : `> ${line}`);
    return lines.join('\n');
  }

  if (type === 'table') {
    const columns = asItems(item.columns).map((column) => (typeof column === 'object' && column !== null ? str(column.label ?? column.title ?? column.key) : str(column)));
    const rows = asItems(item.rows);
    if (columns.length === 0 && rows.length === 0) return '';
    const width = Math.max(columns.length, ...rows.map((row) => (Array.isArray(row) ? row.length : 0)));
    const header = columns.length === 0 ? Array.from({ length: width }, () => '') : columns;
    const lines = [
      `| ${header.map(cell).join(' | ')} |`,
      `| ${header.map(() => '---').join(' | ')} |`,
    ];
    for (const row of rows) {
      const cells = Array.isArray(row) ? row : [];
      lines.push(`| ${Array.from({ length: Math.max(header.length, cells.length) }, (_, index) => cell(cells[index] ?? '')).join(' | ')} |`);
    }
    return lines.join('\n');
  }

  if (type === 'steps') {
    const steps = asItems(item.steps ?? item.items ?? item.content);
    if (steps.length === 0) return '';
    return steps.map((step, index) => {
      const title = typeof step === 'object' && step !== null ? str(step.title ?? step.label) : str(step);
      const detail = typeof step === 'object' && step !== null ? str(step.content ?? step.description ?? step.text) : '';
      return `${index + 1}. ${title === '' ? '' : `**${title}**`}${detail === '' ? '' : ` — ${detail.replace(/\n/gu, ' ')}`}`;
    }).join('\n');
  }

  if (type === 'choices' || type === 'options') {
    const choices = asItems(item.choices ?? item.options ?? item.items);
    if (choices.length === 0) return '';
    return choices.map((choice) => {
      const label = typeof choice === 'object' && choice !== null ? str(choice.label ?? choice.title) : str(choice);
      const detail = typeof choice === 'object' && choice !== null ? str(choice.description ?? choice.detail) : '';
      return `- **${label}**${detail === '' ? '' : ` — ${detail.replace(/\n/gu, ' ')}`}`;
    }).join('\n');
  }

  if (type === 'list') {
    const items = asItems(item.items);
    if (items.length === 0) return '';
    return items.map((entry, index) => `${item.ordered === true ? `${index + 1}.` : '-'} ${str(entry)}`).join('\n');
  }

  if (type === 'card') {
    const children = asItems(item.items ?? item.children).map((child) => itemToMarkdown(child)).filter(Boolean);
    if (children.length === 0) return '';
    const title = str(item.title);
    return `${title === '' ? '' : `**${title}**\n\n`}${children.join('\n\n')}`;
  }

  return '';
}