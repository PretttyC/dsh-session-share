/**
 * Markdown renderer for the share document.
 *
 * The layout follows the convention the built-in Session log export uses, so a
 * shared transcript looks the same whichever entry point produced it: the title
 * as the only heading, each user message as a blockquote, tool steps as a bold
 * label plus fenced arguments and result.
 */
import { describeAttachmentLabel } from './share-model.js';
import { parseUiSpec, uiSpecToMarkdown } from './dsh-ui.js';

/**
 * @param {{ title: string, turns: object[] }} document
 * @returns {string} Markdown ending with exactly one newline.
 */
export function renderMarkdown(document) {
  const sections = [`# ${document.title}`];

  for (const turn of document.turns) {
    const body = [];
    if (turn.user.text !== '') body.push(quote(expandUiFences(turn.user.text)));
    for (const attachment of turn.user.attachments) body.push(`_${describeAttachmentLabel(attachment)}_`);

    for (const item of turn.items) {
      if (item.type === 'text') body.push(expandUiFences(item.text).replace(/\n+$/u, ''));
      else if (item.type === 'reasoning') body.push(collapsible('Reasoning', expandUiFences(item.text)));
      else if (item.type === 'attachment') body.push(`_${describeAttachmentLabel(item.attachment)}_`);
      else if (item.type === 'tool') body.push(toolSection(item));
    }

    if (body.length > 0) sections.push(body.join('\n\n'));
  }

  return `${sections.join('\n\n').trimEnd()}\n`;
}

/**
 * A reply can embed a ```dsh-ui component spec. In Markdown the app's table or
 * note becomes a real GFM table or alert; unknown components keep their fence.
 */
function expandUiFences(text) {
  return String(text).replace(
    /^ {0,3}(`{3,}|~{3,})dsh-ui[^\n]*\n([\s\S]*?)\n {0,3}\1\s*$/gmu,
    (fenceText, marker, body) => {
      const spec = parseUiSpec(body);
      const markdown = spec === null ? null : uiSpecToMarkdown(spec);
      return markdown === null ? fenceText : `${markdown}\n`;
    },
  );
}

function toolSection(item) {
  const lines = [`**Tool: \`${item.name}\`**`];
  const argumentsText = jsonArguments(item.arguments);
  if (argumentsText !== '') lines.push(fence(argumentsText, 'json'));
  if (item.result !== undefined) {
    const heading = item.result.isError ? '**Result (error)**' : '**Result**';
    const text = item.result.text !== '' ? item.result.text : item.result.reason;
    lines.push(heading);
    if (text !== '') lines.push(fence(text));
  }
  return lines.join('\n\n');
}

function collapsible(summary, text) {
  return `<details>\n<summary>${summary}</summary>\n\n${text.trim()}\n\n</details>`;
}

function quote(text) {
  const lines = String(text)
    .replace(/\r\n?/gu, '\n')
    .split('\n');
  return lines.map((line) => (line === '' ? '>' : `> ${line}`)).join('\n');
}

function jsonArguments(text) {
  if (typeof text !== 'string' || text.trim() === '') return '';
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function fence(text, language = '') {
  const content = String(text).replace(/\n+$/u, '');
  let longest = 0;
  for (const match of content.matchAll(/`+/gu)) longest = Math.max(longest, match[0].length);
  const marker = '`'.repeat(Math.max(3, longest + 1));
  return `${marker}${language}\n${content}\n${marker}`;
}