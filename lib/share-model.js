/**
 * Transcript model shared by the Markdown, HTML and image renderers.
 *
 * Input is one committed Session event snapshot in seq order; output is a plain
 * serialisable document. Nothing here touches storage, and the Session itself is
 * never mutated.
 */

const UNTITLED = 'Untitled Session';
const TEXT_JOIN = '\n\n';

/** Events the transcript ignores on purpose: internal prompts and team chatter. */
const HIDDEN_MESSAGE_TYPES = new Set(['system/message', 'developer/message', 'team/message/queued', 'tool/ptc-dispatch']);

/**
 * @param {readonly object[]} events - committed Session events.
 * @param {{ includeTools?: boolean, includeReasoning?: boolean, turnIndexes?: number[] }} [options]
 *   `turnIndexes` narrows the export to the turns the reader ticked; empty or
 *   missing means every turn.
 * @returns {{ title: string, turns: object[], stats: object }}
 */
export function buildShareDocument(events, options = {}) {
  const includeTools = options.includeTools !== false;
  const includeReasoning = options.includeReasoning === true;
  const keepTurns = Array.isArray(options.turnIndexes) && options.turnIndexes.length > 0
    ? new Set(options.turnIndexes)
    : null;

  const turns = [];
  const calls = new Map();
  let title = '';
  let current = null;

  const beginTurn = () => {
    current = { index: turns.length + 1, user: { text: '', attachments: [] }, items: [], counts: { user: 0, assistant: 0, tools: 0 } };
    turns.push(current);
    return current;
  };
  const activeTurn = () => current ?? beginTurn();

  for (const event of Array.isArray(events) ? events : []) {
    if (event === null || typeof event !== 'object') continue;
    const data = event.data ?? {};

    if (event.type === 'session/title') {
      const next = typeof data.title === 'string' ? data.title : typeof event.title === 'string' ? event.title : '';
      if (next.trim() !== '') title = next;
      continue;
    }

    if (event.type === 'turn/start') {
      current = null;
      beginTurn();
      continue;
    }

    if (event.type === 'turn/end') {
      current = null;
      continue;
    }

    if (event.type === 'user/message') {
      if (event.surfaceOp !== 'append') continue;
      if (data.source?.kind !== 'user') continue;
      const content = describeBlocks(data.content);
      const turn = activeTurn();
      if (content.text !== '') turn.user.text = turn.user.text === '' ? content.text : `${turn.user.text}${TEXT_JOIN}${content.text}`;
      turn.user.attachments.push(...content.attachments);
      turn.counts.user += 1;
      continue;
    }

    if (event.type === 'assistant/message') {
      if (event.surfaceOp !== 'append') continue;
      const blocks = Array.isArray(data.message?.content) ? data.message.content : [];
      const turn = activeTurn();
      for (const block of blocks) {
        if (block === null || typeof block !== 'object') continue;
        if (block.type === 'text') {
          const text = typeof block.text === 'string' ? block.text.trim() : '';
          if (text !== '') turn.items.push({ type: 'text', text });
          continue;
        }
        if (block.type === 'reasoning') {
          if (includeReasoning === false) continue;
          const text = typeof block.text === 'string' ? block.text.trim() : '';
          if (text !== '') turn.items.push({ type: 'reasoning', text });
          continue;
        }
        if (block.type === 'image' || block.type === 'file') {
          const attachment = describeAttachment(block);
          if (attachment !== null) turn.items.push({ type: 'attachment', attachment });
        }
      }
      turn.counts.assistant += 1;
      continue;
    }

    if (event.type === 'tool/call') {
      if (includeTools === false) continue;
      const callId = String(data.callId ?? '');
      const item = {
        type: 'tool',
        name: typeof data.name === 'string' && data.name !== '' ? data.name : 'tool',
        arguments: typeof data.arguments === 'string' ? data.arguments : data.arguments === undefined ? '' : JSON.stringify(data.arguments),
        result: undefined,
      };
      const owner = activeTurn();
      owner.items.push(item);
      owner.counts.tools += 1;
      if (callId !== '') calls.set(callId, item);
      continue;
    }

    if (event.type === 'tool/result') {
      if (includeTools === false) continue;
      if (event.surfaceOp !== 'append') continue;
      const message = data.message ?? {};
      const callId = String(message.toolCallId ?? '');
      let item = calls.get(callId);
      if (item === undefined) {
        item = { type: 'tool', name: 'tool', arguments: '', result: undefined };
        const owner = activeTurn();
        owner.items.push(item);
        owner.counts.tools += 1;
        if (callId !== '') calls.set(callId, item);
      }
      item.result = {
        text: describeBlocks(message.content).text,
        isError: message.isError === true || data.error !== undefined,
        reason: typeof data.error?.reason === 'string' ? data.error.reason : '',
      };
      continue;
    }

    if (HIDDEN_MESSAGE_TYPES.has(event.type)) continue;
  }

  const selected = keepTurns === null ? turns : turns.filter((turn) => keepTurns.has(turn.index));
  const sum = (key) => selected.reduce((total, turn) => total + turn.counts[key], 0);
  const statistics = {
    turns: selected.length,
    userMessages: sum('user'),
    assistantMessages: sum('assistant'),
    toolCalls: sum('tools'),
    attachments: selected.reduce(
      (total, turn) => total + turn.user.attachments.length + turn.items.filter((item) => item.type === 'attachment').length,
      0,
    ),
  };
  return { title: normalizeTitle(title), turns: selected, stats: statistics };
}

/**
 * Compact per-turn list for the picker in the share dialog: no message bodies,
 * so a long session still answers with a few kilobytes.
 * @param {readonly object[]} events
 * @returns {{ title: string, turns: { index: number, label: string, userMessages: number, assistantMessages: number, toolCalls: number }[] }}
 */
export function buildShareOutline(events) {
  const document = buildShareDocument(events, { includeTools: true, includeReasoning: false });
  return {
    title: document.title,
    turns: document.turns.map((turn) => ({
      index: turn.index,
      label: summarize(turn.user.text, 140),
      userMessages: turn.counts.user,
      assistantMessages: turn.counts.assistant,
      toolCalls: turn.counts.tools,
    })),
  };
}

/** First non-empty line, shortened to fit one picker row. */
function summarize(text, limit) {
  const first = String(text ?? '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => line !== '');
  if (first === undefined) return '';
  return first.length > limit ? `${first.slice(0, limit - 1)}…` : first;
}

/**
 * Split message blocks into visible text and attachment descriptions.
 * @param {unknown} blocks
 * @returns {{ text: string, attachments: object[] }}
 */
function describeBlocks(blocks) {
  const texts = [];
  const attachments = [];
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block === null || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
      texts.push(block.text);
      continue;
    }
    if (block.type === 'image' || block.type === 'file') {
      const attachment = describeAttachment(block);
      if (attachment !== null) attachments.push(attachment);
    }
  }
  return { text: texts.join(TEXT_JOIN).trim(), attachments };
}

function describeAttachment(block) {
  const attachment = block?.attachment;
  if (attachment === null || typeof attachment !== 'object') return null;
  const kind = block.type === 'image' ? 'image' : 'file';
  return {
    kind,
    name: typeof attachment.name === 'string' && attachment.name !== '' ? attachment.name : kind,
    width: Number.isFinite(attachment.width) ? attachment.width : undefined,
    height: Number.isFinite(attachment.height) ? attachment.height : undefined,
    bytes: Number.isFinite(attachment.bytes) ? attachment.bytes : undefined,
  };
}

function normalizeTitle(title) {
  const line = String(title ?? '')
    .replace(/\r\n?|\n/gu, ' ')
    .trim();
  return line === '' ? UNTITLED : line;
}

/** Human line for one attachment, for renderers that show a text label. */
export function describeAttachmentLabel(attachment) {
  const size = [];
  if (Number.isFinite(attachment.width) && Number.isFinite(attachment.height)) size.push(`${attachment.width}×${attachment.height}`);
  if (Number.isFinite(attachment.bytes)) size.push(`${formatBytes(attachment.bytes)}`);
  const suffix = size.length === 0 ? '' : ` (${size.join(', ')})`;
  return `${attachment.kind === 'image' ? 'Image' : 'File'}: ${attachment.name}${suffix}`;
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}