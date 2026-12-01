// Minimal smoke test: build a transcript, render every format, and assert the
// pieces that used to break (tables, notes, tool folding, turn filtering).
import { buildShareDocument, buildShareOutline } from '../lib/share-model.js';
import { renderMarkdown } from '../lib/share-markdown.js';
import { renderHtml } from '../lib/share-html.js';

const events = [
  { type: 'session/title', data: { title: '冒烟测试' } },
  { type: 'turn/start', turn: 1 },
  {
    type: 'user/message',
    surfaceOp: 'append',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '第一轮问题' }] },
  },
  {
    type: 'assistant/message',
    surfaceOp: 'append',
    data: {
      message: {
        content: [{
          type: 'text',
          text: '看这张表：\n\n| 格式 | 产物 |\n| --- | --- |\n| 网页 | `.html` |\n\n> [!NOTE] 提示\n> 表格要渲染。',
        }],
      },
    },
  },
  { type: 'tool/call', data: { name: 'bash', arguments: '{"command":"ls"}', callId: 'c1' } },
  { type: 'tool/result', surfaceOp: 'append', data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: 'client.js' }] } } },
  { type: 'turn/end', turn: 1 },
  { type: 'turn/start', turn: 2 },
  {
    type: 'user/message',
    surfaceOp: 'append',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: '第二轮问题' }] },
  },
  { type: 'assistant/message', surfaceOp: 'append', data: { message: { content: [{ type: 'text', text: '第二轮回答' }] } } },
  { type: 'turn/end', turn: 2 },
];

const assert = (condition, message) => {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  }
};

const outline = buildShareOutline(events);
assert(outline.turns.length === 2, 'outline should list two turns');
assert(outline.turns[0].toolCalls === 1, 'outline should count tool calls');

const all = buildShareDocument(events, { includeTools: true });
const withoutTools = buildShareDocument(events, { includeTools: false });
assert(all.turns.length === 2, 'both turns are published by default');

const subset = buildShareDocument(events, { turnIndexes: [2] });
assert(subset.turns.length === 1, 'turn filter keeps one turn');
assert(subset.turns[0].index === 2, 'turn filter keeps the requested turn');

const markdown = renderMarkdown(withoutTools);
assert(markdown.includes('| 格式 | 产物 |'), 'markdown keeps a GFM table');
assert(markdown.includes('> [!NOTE] 提示'), 'markdown turns a note into a GFM alert');
assert(!markdown.includes('**Tool:'), 'the tools switch stays off when asked');

const html = renderHtml(all, { theme: 'dark' });
assert(html.includes('data-theme="dark"'), 'html carries the requested theme');
assert(html.includes('<table>'), 'html renders the table');
assert(html.includes('class="ui-callout'), 'html renders the note as a card');
assert(html.includes('client.js'), 'html includes the tool result when tools are on');

console.log('smoke ok');