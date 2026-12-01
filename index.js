/**
 * Host half of the Session Share bundle.
 *
 * Turns a committed Session into a transcript document: a JSON model, Markdown,
 * or a single-file HTML page. The Client half only presents and saves what this
 * route produces, so the transcript format lives in exactly one place.
 *
 * Saving has two channels. When the Client learns a target directory (its own
 * save panel, or the Host's directory picker on a desktop shell that has no
 * save dialog), it posts here and the Host writes the file itself: the Client
 * then knows the real path. Otherwise the response carries
 * `content-disposition: attachment`, which reaches the shell's download
 * handler. A `blob:` download never gets there at all.
 *
 * Images are generated in the Client (Canvas), so they are posted here once and
 * either written to a chosen directory or handed back as an attachment.
 */
import { constants } from 'node:fs';
import { access, stat, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';

import { buildShareDocument, buildShareOutline } from './lib/share-model.js';
import { renderHtml } from './lib/share-html.js';
import { renderMarkdown } from './lib/share-markdown.js';

const SHARE_PATH = '/api/session.share';
const IMAGE_PATH = '/api/session.share/image';
const SAVE_PATH = '/api/session.share/save';
const IMAGE_SAVE_PATH = '/api/session.share/image/save';
const FORMATS = new Set(['json', 'markdown', 'html', 'outline']);
const CONTENT_TYPES = {
  json: 'application/json; charset=utf-8',
  markdown: 'text/markdown; charset=utf-8',
  html: 'text/html; charset=utf-8',
};
const EXTENSIONS = { json: '.json', markdown: '.md', html: '.html' };

/** Generated images only need to survive the trip to the download handler. */
const IMAGE_TTL_MS = 10 * 60 * 1000;
const IMAGE_MAX_BYTES = 24 * 1024 * 1024;
const IMAGE_MAX_ENTRIES = 8;

// Renderer revision: rich text, tables, dsh-ui blocks, canvas tables.
export const inject = ['connection'];

export function apply(ctx) {
  const connection = Reflect.get(ctx, 'connection');
  if (connection === undefined || typeof connection.fetch?.register !== 'function') return;

  const images = new Map();

  connection.fetch.register({
    path: SHARE_PATH,
    methods: ['GET', 'HEAD'],
    requestBody: 'buffered',
    fetch: async (request) => withoutBody(request, await shareResponse(ctx, request)),
  });

  connection.fetch.register({
    path: IMAGE_PATH,
    methods: ['GET', 'HEAD', 'POST'],
    requestBody: 'buffered',
    fetch: async (request) => withoutBody(request, await imageResponse(request, images)),
  });

  // A desktop shell without a save dialog asks the Host for a directory first
  // (uiWorkspace.pickDirectory), then lets the Host write the file directly.
  connection.fetch.register({
    path: SAVE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => saveResponse(ctx, request),
  });

  connection.fetch.register({
    path: IMAGE_SAVE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => imageSaveResponse(request),
  });
}

async function withoutBody(request, response) {
  if (request.method !== 'HEAD') return response;
  await response.body?.cancel();
  return new Response(null, { status: response.status, headers: response.headers });
}

/** A small JSON reply, used by the outline the picker reads. */
function jsonResponse(payload) {
  return new Response(`${JSON.stringify(payload)}\n`, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * `turns=2,5` narrows the export; an absent or empty value means every turn.
 * @param {string | null} value
 * @returns {number[] | undefined}
 */
function parseTurnIndexes(value) {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const indexes = value
    .split(',')
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((index) => Number.isInteger(index) && index > 0);
  return indexes.length === 0 ? undefined : indexes;
}

/**
 * Read the committed events of one session.
 * @param {object} ctx
 * @param {Request} request
 * @param {string} sessionId
 * @returns {Promise<{events: object[]} | {problem: string, status: number}>}
 */
async function readEvents(ctx, request, sessionId) {
  const sessionQuery = ctx.get('sessionQuery');
  if (sessionQuery === undefined) {
    return { problem: 'session share is unavailable: missing session-query service', status: 500 };
  }

  try {
    request.signal?.throwIfAborted();
    const snapshot = await sessionQuery.readSession(sessionId);
    request.signal?.throwIfAborted();
    return { events: Array.isArray(snapshot.events) ? snapshot.events : [] };
  } catch (error) {
    if (error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') return { problem: 'session not found', status: 404 };
    if (request.signal?.aborted === true) return { problem: 'request aborted', status: 499 };
    return { problem: 'session could not be read', status: 500 };
  }
}

/**
 * Build the response for one share request.
 * @param {object} ctx - Host context carrying session-query.
 * @param {Request} request - Authenticated Fetch request.
 * @returns {Promise<Response>}
 */
async function shareResponse(ctx, request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('sessionId');
  if (sessionId === null || sessionId.length === 0) return plain(400, 'missing sessionId query parameter');

  const format = url.searchParams.get('format') ?? 'json';
  if (!FORMATS.has(format)) return plain(400, `unsupported format: ${format}`);

  if (format === 'outline') {
    const { events, problem, status } = await readEvents(ctx, request, sessionId);
    if (events === undefined) return plain(status ?? 500, problem ?? 'session could not be read');
    return jsonResponse(buildShareOutline(events));
  }

  const { document, problem, status } = await readDocument(ctx, request, sessionId, {
    includeTools: url.searchParams.get('tools') !== '0',
    includeReasoning: url.searchParams.get('reasoning') === '1',
    turnIndexes: parseTurnIndexes(url.searchParams.get('turns')),
  });
  if (document === undefined) return plain(status ?? 500, problem ?? 'session could not be read');

  const theme = url.searchParams.get('theme');
  const body =
    format === 'json'
      ? `${JSON.stringify(document)}\n`
      : format === 'markdown'
        ? renderMarkdown(document)
        : renderHtml(document, { generatedAt: new Date().toISOString(), theme: theme ?? 'auto' });

  const headers = {
    'content-type': CONTENT_TYPES[format],
    'cache-control': 'no-store',
    // Lets the Client name a downloaded file without a second round trip.
    'x-share-title': encodeURIComponent(document.title),
  };
  if (format !== 'json' && url.searchParams.get('download') === '1') {
    headers['content-disposition'] = attachment(shareFileName(document.title, EXTENSIONS[format]));
  }

  return new Response(body, { headers });
}

/**
 * Read one session and turn it into a share document.
 * @param {object} ctx - Host context carrying session-query.
 * @param {Request} request - Used for cancellation only.
 * @param {string} sessionId - Session to read.
 * @param {{includeTools: boolean, includeReasoning: boolean, turnIndexes?: number[]}} options - Content switches.
 * @returns {Promise<{document: object} | {problem: string, status: number}>}
 */
async function readDocument(ctx, request, sessionId, options) {
  const { events, problem, status } = await readEvents(ctx, request, sessionId);
  if (events === undefined) return { problem, status };

  try {
    return { document: buildShareDocument(events, options) };
  } catch {
    return { problem: 'session could not be formatted', status: 500 };
  }
}

/**
 * POST writes Markdown or HTML into a directory the Client picked. Writing in
 * the Host is what makes "save where I chose" possible on a shell that has no
 * save dialog of its own.
 * @param {object} ctx - Host context carrying session-query.
 * @param {Request} request - Buffered JSON request.
 * @returns {Promise<Response>}
 */
async function saveResponse(ctx, request) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return plain(400, 'expected a JSON body');
  }

  const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : '';
  if (sessionId === '') return plain(400, 'missing sessionId');

  const format = payload?.format === 'html' ? 'html' : payload?.format === 'markdown' ? 'markdown' : null;
  if (format === null) return plain(400, 'unsupported format: expected markdown or html');

  const directory = await writableDirectory(payload?.directory);
  if (directory.problem !== undefined) return plain(400, directory.problem);

  const { document, problem, status } = await readDocument(ctx, request, sessionId, {
    includeTools: payload?.tools === true,
    includeReasoning: payload?.reasoning === true,
    turnIndexes: Array.isArray(payload?.turns)
      ? payload.turns.filter((index) => Number.isInteger(index) && index > 0)
      : undefined,
  });
  if (document === undefined) return plain(status ?? 500, problem ?? 'session could not be read');

  const theme = payload?.theme === 'dark' || payload?.theme === 'light' ? payload.theme : 'auto';
  const body =
    format === 'markdown'
      ? renderMarkdown(document)
      : renderHtml(document, { generatedAt: new Date().toISOString(), theme });

  try {
    return saved(await writeUnique(directory.path, document.title, EXTENSIONS[format], body));
  } catch {
    return plain(500, 'file could not be written');
  }
}

/**
 * POST writes a Client-rendered PNG into a directory the Client picked.
 * @param {Request} request - Buffered image request; directory and title ride in headers.
 * @returns {Promise<Response>}
 */
async function imageSaveResponse(request) {
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!type.startsWith('image/png')) return plain(415, 'expected an image/png body');

  const directory = await writableDirectory(decodeTitle(request.headers.get('x-share-directory')));
  if (directory.problem !== undefined) return plain(400, directory.problem);

  let bytes;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return plain(400, 'image body could not be read');
  }
  if (bytes.byteLength === 0) return plain(400, 'empty image body');
  if (bytes.byteLength > IMAGE_MAX_BYTES) return plain(413, 'image is too large');

  try {
    return saved(await writeUnique(directory.path, decodeTitle(request.headers.get('x-share-title')), '.png', bytes));
  } catch {
    return plain(500, 'file could not be written');
  }
}

/** A directory the Host is actually allowed to write into. */
async function writableDirectory(value) {
  if (typeof value !== 'string' || value.trim() === '') return { problem: 'missing directory' };
  if (!isAbsolute(value)) return { problem: 'directory must be absolute' };

  let info;
  try {
    info = await stat(value);
  } catch {
    return { problem: 'directory does not exist' };
  }
  if (!info.isDirectory()) return { problem: 'target is not a directory' };

  try {
    await access(value, constants.W_OK);
  } catch {
    return { problem: 'directory is not writable' };
  }
  return { path: value };
}

/** Never overwrite a previous share: append " (2)" and so on until a name is free. */
async function writeUnique(directory, title, extension, body) {
  const base = sanitizeBase(title);
  for (let index = 1; index < 100; index += 1) {
    const candidate = join(directory, index === 1 ? `${base}${extension}` : `${base} (${index})${extension}`);
    try {
      await access(candidate);
    } catch {
      await writeFile(candidate, body);
      return candidate;
    }
  }
  throw new Error('no free file name');
}

function saved(path) {
  return new Response(JSON.stringify({ path, name: basename(path) }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * POST stores a Client-rendered PNG, GET (with `download=1`) hands it back as
 * an attachment so the download runs through the same native channel.
 * @param {Request} request - Buffered request.
 * @param {Map<string, {bytes: Uint8Array, title: string, createdAt: number}>} images - Ephemeral store.
 * @returns {Promise<Response>}
 */
async function imageResponse(request, images) {
  pruneImages(images);

  if (request.method === 'POST') {
    const type = (request.headers.get('content-type') ?? '').toLowerCase();
    if (!type.startsWith('image/png')) return plain(415, 'expected an image/png body');

    let bytes;
    try {
      bytes = new Uint8Array(await request.arrayBuffer());
    } catch {
      return plain(400, 'image body could not be read');
    }
    if (bytes.byteLength === 0) return plain(400, 'empty image body');
    if (bytes.byteLength > IMAGE_MAX_BYTES) return plain(413, 'image is too large');

    const id = globalThis.crypto.randomUUID();
    images.set(id, { bytes, title: decodeTitle(request.headers.get('x-share-title')), createdAt: Date.now() });
    while (images.size > IMAGE_MAX_ENTRIES) images.delete(images.keys().next().value);

    return new Response(JSON.stringify({ id }), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const entry = images.get(new URL(request.url).searchParams.get('id') ?? '');
  if (entry === undefined) return plain(404, 'image not found or expired');

  return new Response(entry.bytes, {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'no-store',
      'content-disposition': attachment(shareFileName(entry.title, '.png')),
    },
  });
}

function pruneImages(images) {
  const cutoff = Date.now() - IMAGE_TTL_MS;
  for (const [id, entry] of images) {
    if (entry.createdAt < cutoff) images.delete(id);
  }
}

function decodeTitle(value) {
  if (typeof value !== 'string' || value === '') return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** A file name that survives every desktop file system. */
function sanitizeBase(title) {
  const base = String(title ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 60);
  return base === '' ? 'session' : base;
}

function shareFileName(title, extension) {
  return `${sanitizeBase(title)}${extension}`;
}

function attachment(fileName) {
  const tail = /(\.[A-Za-z0-9]+)$/u.exec(fileName)?.[1] ?? '';
  const cleaned = fileName.replace(/[^\x20-\x7e]+/gu, '_').replace(/["\\]/gu, '_');
  // A title written entirely outside Latin-1 collapses to "_ _ _"; keep the
  // extension and let the RFC 5987 parameter carry the real name.
  const stem = tail === '' ? cleaned : cleaned.slice(0, cleaned.length - tail.length);
  const ascii = /[A-Za-z0-9]/u.test(stem) ? cleaned : `session${tail}`;
  const encoded = encodeURIComponent(fileName).replace(/['()*]/gu, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function plain(status, message) {
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}