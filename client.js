window.__ModuleLoader__.load({
  id: '@local/dsh-session-share',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { createPortal } = require('react-dom');

    const MODAL_Z = 2147483000;
    const SHARE_ENDPOINT = '/api/session.share';

    // Set by apply(): the Host's directory picker, when this shell has one.
    let workspaceLocator = null;
    // Set by apply(): the Client theme service, used to preselect the export theme.
    let themeLocator = null;
    const PREVIEW_LIMIT = 40000;
    const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    const MONO_STACK = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace';
    const TILE = {
      bg: '#ffffff',
      text: '#171a1f',
      muted: '#6b7280',
      border: '#e5e7eb',
      accent: '#2f6fed',
      userBg: '#eef3ff',
      card: '#f6f7f9',
      code: '#eef0f4',
      error: '#b42318',
      warning: '#9a6700',
      success: '#1a7f37',
    };
    const DARK_TILE = {
      bg: '#0f1115',
      text: '#e8edf3',
      muted: '#9aa4b2',
      border: '#2c3037',
      accent: '#7aa2ff',
      userBg: '#182338',
      card: '#191c22',
      code: '#14161b',
      error: '#ff8a7a',
      warning: '#e3b341',
      success: '#5dd39e',
    };

    // ---------------------------------------------------------------- copy ---

    const COPY = {
      en: {
        button: 'Share session',
        title: 'Share this session',
        subtitle: 'Export the transcript as Markdown, a single-file web page, or an image.',
        tabMarkdown: 'Markdown',
        tabHtml: 'Web page',
        tabImage: 'Image',
        tools: 'Tool calls',
        reasoning: 'Reasoning',
        loading: 'Building the transcript…',
        failed: 'Could not build the transcript.',
        copy: 'Copy Markdown',
        copied: 'Copied',
        saveMd: 'Save .md',
        saveHtml: 'Save .html',
        savePng: 'Save .png',
        openHtml: 'Open in new tab',
        saved: 'Saved.',
        saveStarted: 'Save started — confirm the location if your system asks.',
        saveFailed: 'This file could not be saved.',
        savedTo: 'Saved to {path}',
        size: 'size',
        turns: 'turns',
        toolCalls: 'tool calls',
        empty: 'This session has no messages to share yet.',
        truncated: 'Preview truncated. The saved file contains the whole transcript.',
        imageHint: 'A PNG image of the transcript, ready to send in a chat.',
        htmlHint: 'One self-contained file: no scripts, no external resources.',
        viewSource: 'View HTML source',
        scope: 'Turns',
        allTurns: 'all {count} turns',
        someTurns: '{count} of {total} turns',
        selectAll: 'Select all',
        selectNone: 'Select none',
        noQuestion: '(no question text)',
        messages: 'messages',
        themeLight: 'Light',
        themeDark: 'Dark',
        nothingSelected: 'No turns are selected. Pick at least one to share.',
        close: 'Close',
        footer: 'Shared from DeepSeek Harness',
        unsupported: 'This browser could not render the image.',
        tooLong: 'The transcript is very long, so the image keeps the newest turns that fit and notes how many were left out.',
        omittedTurns: '… {count} earlier turns not shown',
      },
      zh: {
        button: '分享会话',
        title: '分享当前会话',
        subtitle: '把会话导出为 Markdown、单文件网页或图片。',
        tabMarkdown: 'Markdown',
        tabHtml: '网页',
        tabImage: '图片',
        tools: '工具调用',
        reasoning: '思考过程',
        loading: '正在生成分享内容…',
        failed: '生成失败。',
        copy: '复制 Markdown',
        copied: '已复制',
        saveMd: '保存 .md',
        saveHtml: '保存 .html',
        savePng: '保存 .png',
        openHtml: '在新标签页打开',
        saved: '已保存。',
        saveStarted: '已开始保存，系统若询问位置请确认。',
        saveFailed: '保存失败，未能生成文件。',
        savedTo: '已保存到 {path}',
        size: '大小',
        turns: '轮对话',
        toolCalls: '次工具调用',
        empty: '这个会话还没有可以分享的消息。',
        truncated: '预览已截断，保存的文件包含完整内容。',
        imageHint: '生成一张适合聊天发送的会话长图。',
        htmlHint: '单个自包含文件：无脚本、无外部资源。',
        viewSource: '查看 HTML 源码',
        scope: '对话范围',
        allTurns: '全部 {count} 轮',
        someTurns: '已选 {count} / {total} 轮',
        selectAll: '全选',
        selectNone: '全不选',
        noQuestion: '（无提问文本）',
        messages: '条消息',
        themeLight: '浅色',
        themeDark: '深色',
        nothingSelected: '没有选择任何对话，至少勾选一轮再分享。',
        close: '关闭',
        footer: '由 DeepSeek Harness 分享',
        unsupported: '当前浏览器无法渲染图片。',
        tooLong: '会话内容很长，图片保留最近能容纳的轮次，并标注省略了多少。',
        omittedTurns: '……前面 {count} 轮未显示',
      },
    };

    function preferredLanguage() {
      const lang = (document.documentElement.getAttribute('lang') || navigator.language || 'en').toLowerCase();
      return lang.startsWith('zh') ? 'zh' : 'en';
    }

    function translate() {
      const dict = COPY[preferredLanguage()] ?? COPY.en;
      return (key) => dict[key] ?? COPY.en[key] ?? key;
    }

    // ------------------------------------------------------------- helpers ---

    /**
     * Ask the Host for a share document. The absolute path is the normal case;
     * a mounted deployment answers 404 there, so fall back to the session's own base.
     */
    async function requestShare(query, signal) {
      const search = query.toString();
      const headers = { accept: 'application/json, text/html;q=0.9, text/markdown;q=0.8' };
      const absolute = `${new URL(SHARE_ENDPOINT, location.origin).toString()}?${search}`;
      const response = await fetch(absolute, { signal, headers });
      if (response.status !== 404) return response;
      await response.body?.cancel();
      const base = document.baseURI ?? '';
      if (!new URL(base, location.origin).pathname.endsWith('/')) return response;
      const relative = new URL(`api/session.share?${search}`, base).toString();
      if (relative === absolute) return response;
      return fetch(relative, { signal, headers });
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
      return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
    }

    function formatDate(iso) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return String(iso);
      const pad = (value) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function fileNameFor(title, extension) {
      const base = String(title ?? '')
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 60);
      return `${base === '' ? 'session' : base}${extension}`;
    }

    function triggerDownload(url, fileName) {
      const link = document.createElement('a');
      link.href = url;
      link.rel = 'noopener';
      if (typeof fileName === 'string' && fileName !== '') link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }

    /**
     * Chromium offers a real "save as" dialog. WebKit (the desktop shell) does
     * not implement this API, so the caller falls back to handing the bytes back
     * through a `content-disposition: attachment` response, which the shell
     * turns into its own save dialog.
     * @returns {Promise<'saved'|'cancel'|'error'|'unsupported'>}
     */
    async function saveWithPicker(blob, fileName, mimeType) {
      if (typeof window.showSaveFilePicker !== 'function') return 'unsupported';
      const dot = fileName.lastIndexOf('.');
      const extension = dot === -1 ? '' : fileName.slice(dot);
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: extension === '' ? undefined : [{ description: mimeType, accept: { [mimeType]: [extension] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return 'saved';
      } catch (error) {
        return error?.name === 'AbortError' ? 'cancel' : 'error';
      }
    }

    /**
     * Painted images are uploaded as soon as they exist: the desktop shell only
     * saves through a plain navigation to an attachment URL, and that has to
     * happen inside the click's user activation, without an await in between.
     * @returns {Promise<string>} upload id, or '' when it could not be stored.
     */
    async function uploadImage(blob, title, signal) {
      try {
        const response = await fetch(new URL(`${SHARE_ENDPOINT}/image`, location.origin).toString(), {
          method: 'POST',
          headers: { 'content-type': 'image/png', 'x-share-title': encodeURIComponent(String(title ?? '')) },
          body: blob,
          signal,
        });
        if (!response.ok) return '';
        const payload = await response.json();
        return typeof payload?.id === 'string' ? payload.id : '';
      } catch {
        return '';
      }
    }

    /**
     * Ask the Host for a directory. The desktop shell ships a folder picker but
     * no save dialog, so this is how "choose where to save" is honored there.
     * @returns {Promise<string | 'cancel' | undefined>} chosen directory,
     *   'cancel' when the user dismissed the picker, or undefined when this
     *   runtime has no picker at all.
     */
    async function pickDirectory() {
      let service;
      try {
        service = workspaceLocator === null ? undefined : workspaceLocator();
      } catch {
        return undefined;
      }
      if (service === undefined || service === null || typeof service.pickDirectory !== 'function') return undefined;
      try {
        const directory = await service.pickDirectory();
        if (directory === null || directory === '') return 'cancel';
        return typeof directory === 'string' ? directory : undefined;
      } catch {
        return undefined;
      }
    }

    /**
     * Hand the finished file to the Host, which writes it into `directory`.
     * A 404 means this Host predates the write routes, so the caller falls back
     * to the download channel; any other refusal is reported to the user.
     * @returns {Promise<{ path: string, error: string }>}
     */
    async function saveIntoDirectory(directory, { sessionId, tab, tools, reasoning, turns, theme, state, blob }) {
      const endpoint = new URL(SHARE_ENDPOINT, location.origin).toString();
      const image = state.kind === 'image';
      const response = image
        ? await fetch(`${endpoint}/image/save`, {
          method: 'POST',
          headers: {
            'content-type': 'image/png',
            'x-share-directory': encodeURIComponent(directory),
            'x-share-title': encodeURIComponent(String(state.title ?? '')),
          },
          body: blob,
        })
        : await fetch(`${endpoint}/save`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            format: tab === 'html' ? 'html' : 'markdown',
            tools,
            reasoning,
            turns,
            theme,
            directory,
          }),
        });
      if (!response.ok) {
        const message = await response.text().catch(() => '');
        return { path: '', error: response.status === 404 ? '' : message.trim() };
      }
      const payload = await response.json();
      return { path: typeof payload?.path === 'string' ? payload.path : '', error: '' };
    }

    async function writeClipboard(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
      }
    }

    // ----------------------------------------------------------- the button ---

    function ShareIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M12 15V4' }),
        h('path', { d: 'm8 8 4-4 4 4' }),
        h('path', { d: 'M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4' }),
      );
    }

    function ShareButton(props) {
      const t = translate();
      const [open, setOpen] = React.useState(false);
      const [hover, setHover] = React.useState(false);
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : String(props.sessionId ?? '');

      const button = h('button', {
        type: 'button',
        title: t('button'),
        'aria-label': t('button'),
        disabled: sessionId === '',
        onClick: () => setOpen(true),
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 28, height: 28, padding: 0, borderRadius: 8, cursor: 'pointer',
          border: 'none', background: hover ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
          color: hover ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
          transition: 'background 120ms ease, color 120ms ease',
        },
      }, h(ShareIcon));

      return h(React.Fragment, null,
        button,
        open ? h(ShareDialog, { sessionId, onClose: () => setOpen(false) }) : null,
      );
    }

    // ----------------------------------------------------------- the dialog ---

    function ShareDialog({ sessionId, onClose }) {
      const t = translate();
      const [tab, setTab] = React.useState('markdown');
      // Off by default: a share should read like the conversation, not the log.
      const [tools, setTools] = React.useState(false);
      const [reasoning, setReasoning] = React.useState(false);
      const [state, setState] = React.useState({ status: 'loading' });
      const [copied, setCopied] = React.useState(false);
      const [saved, setSaved] = React.useState('');
      const [outline, setOutline] = React.useState(null);
      // null means "every turn"; an object pins individual indices.
      const [selected, setSelected] = React.useState(null);
      const [scopeOpen, setScopeOpen] = React.useState(false);
      const [theme, setTheme] = React.useState(() => initialTheme());
      const uploaded = React.useRef({ blob: null, id: '' });

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
          window.removeEventListener('keydown', onKey);
          document.body.style.overflow = previous;
        };
      }, [onClose]);

      React.useEffect(() => {
        let alive = true;
        const controller = new AbortController();
        requestShare(new URLSearchParams({ sessionId, format: 'outline' }), controller.signal)
          .then((response) => (response.ok ? response.json() : null))
          .then((payload) => {
            if (!alive || payload === null || !Array.isArray(payload.turns)) return;
            setOutline(payload);
          })
          .catch(() => {});
        return () => {
          alive = false;
          controller.abort();
        };
      }, [sessionId]);

      const allTurns = outline === null ? [] : outline.turns.map((turn) => turn.index);
      const chosenTurns = React.useMemo(() => {
        if (selected === null) return allTurns;
        return allTurns.filter((index) => selected[index] === true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [outline, selected]);
      const everyTurn = outline === null || chosenTurns.length === outline.turns.length;
      const noTurn = outline !== null && chosenTurns.length === 0;
      const selectionKey = chosenTurns.join(',');

      React.useEffect(() => {
        let alive = true;
        const controller = new AbortController();
        if (outline !== null && noTurn) {
          setState({ status: 'empty' });
          return () => { alive = false; controller.abort(); };
        }
        let objectUrl = '';
        setState({ status: 'loading' });
        setCopied(false);

        const query = new URLSearchParams({ sessionId, tools: tools ? '1' : '0', reasoning: reasoning ? '1' : '0' });
        query.set('format', tab === 'image' ? 'json' : tab);
        if (!everyTurn && outline !== null) query.set('turns', selectionKey);
        if (tab === 'html') query.set('theme', theme);
        if (tab === 'image') query.set('theme', theme);
        const started = Date.now();

        (async () => {
          try {
            const response = await requestShare(query, controller.signal);
            if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
            const headerTitle = response.headers.get('x-share-title');
            const title = headerTitle === null ? '' : safeDecode(headerTitle);

            if (tab === 'image') {
              const model = await response.json();
              const painted = await paintShareImage(model, t, theme);
              objectUrl = painted.url;
              if (!alive) return;
              setState({ status: 'ready', kind: 'image', ...painted, title: model.title || title, stats: model.stats, elapsed: Date.now() - started });
              uploadImage(painted.blob, model.title || title, controller.signal).then((id) => {
                if (alive && id !== '') uploaded.current = { blob: painted.blob, id };
              });
              return;
            }

            const text = await response.text();
            if (!alive) return;
            setState({ status: 'ready', kind: 'text', text, title: title || modelTitle(text) || 'session', bytes: new Blob([text]).size, elapsed: Date.now() - started });
          } catch (error) {
            if (alive && error?.name !== 'AbortError') setState({ status: 'error', message: String(error?.message ?? error) });
          }
        })();

        return () => {
          alive = false;
          controller.abort();
          if (objectUrl !== '') setTimeout(() => URL.revokeObjectURL(objectUrl), 100);
        };
      }, [sessionId, tab, tools, reasoning, theme, selectionKey, noTurn]);

      const handleCopy = () => {
        if (state.status !== 'ready' || state.kind !== 'text') return;
        writeClipboard(state.text).then((ok) => {
          if (!ok) return;
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      };

      const flashSaved = (label, ms = 2600) => {
        setSaved(label);
        setTimeout(() => setSaved(''), ms);
      };

      const handleSave = async () => {
        if (state.status !== 'ready') return;
        const image = state.kind === 'image';
        const markdown = tab === 'markdown';
        const extension = image ? '.png' : markdown ? '.md' : '.html';
        const fileName = fileNameFor(state.title, extension);
        const mimeType = image ? 'image/png' : markdown ? 'text/markdown' : 'text/html';
        const blob = image
          ? state.blob
          : new Blob([state.text], { type: `${mimeType};charset=utf-8` });

        // Only Chromium has a file-system API; asking costs nothing elsewhere.
        if (typeof window.showSaveFilePicker === 'function') {
          const picked = await saveWithPicker(blob, fileName, mimeType);
          if (picked === 'saved') {
            flashSaved(t('saved'));
            return;
          }
          if (picked === 'cancel') return;
        }

        // A desktop shell has no file-system API but does have a folder picker:
        // let the user choose the location, then let the Host write the file so
        // the dialog shows the real path afterwards.
        const directory = await pickDirectory();
        if (directory === 'cancel') return;
        if (typeof directory === 'string') {
          try {
            const outcome = await saveIntoDirectory(directory, { sessionId, tab, tools, reasoning, turns: everyTurn ? undefined : chosenTurns, theme, state, blob });
            if (outcome.path !== '') {
              flashSaved(t('savedTo').replace('{path}', outcome.path), 6000);
              return;
            }
            if (outcome.error !== '') {
              flashSaved(outcome.error, 6000);
              return;
            }
          } catch {
            // Fall through to the download channel below.
          }
        }

        // No file-system API: hand the bytes back through a download response,
        // which is what the desktop shell turns into its save dialog. The text
        // path stays synchronous so the click keeps its user activation.
        const endpoint = new URL(SHARE_ENDPOINT, location.origin).toString();
        try {
          if (image) {
            let id = uploaded.current.blob === blob ? uploaded.current.id : '';
            if (id === '') id = await uploadImage(blob, state.title);
            if (id === '') throw new Error('image upload failed');
            triggerDownload(`${endpoint}/image?id=${encodeURIComponent(id)}&download=1`, fileName);
          } else {
            const query = new URLSearchParams({
              sessionId, format: tab === 'html' ? 'html' : 'markdown',
              tools: tools ? '1' : '0', reasoning: reasoning ? '1' : '0', download: '1',
            });
            if (!everyTurn && outline !== null) query.set('turns', selectionKey);
            if (tab === 'html') query.set('theme', theme);
            triggerDownload(`${endpoint}?${query.toString()}`, fileName);
          }
          flashSaved(t('saveStarted'));
        } catch {
          flashSaved(t('saveFailed'));
        }
      };

      const toggleTurn = (index) => {
        const base = {};
        for (const turn of outline?.turns ?? []) base[turn.index] = selected === null ? true : selected[turn.index] === true;
        base[index] = !(base[index] === true);
        setSelected(base);
      };

      const handleOpen = () => {
        if (state.status !== 'ready' || state.kind !== 'text') return;
        const url = URL.createObjectURL(new Blob([state.text], { type: 'text/html;charset=utf-8' }));
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      };

      const scopePanel = outline === null || outline.turns.length <= 1
        ? null
        : h('div', { style: { padding: '0 20px 10px' } },
            h('button', {
              type: 'button',
              onClick: () => setScopeOpen((value) => !value),
              'aria-expanded': scopeOpen,
              style: {
                display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 8,
                border: '1px solid var(--dsw-alias-border-l1)', background: 'transparent', cursor: 'pointer',
                fontSize: 12, color: 'var(--dsw-alias-label-secondary)',
              },
            }, `${scopeOpen ? '▾' : '▸'} ${t('scope')} · ${everyTurn
              ? t('allTurns').replace('{count}', String(outline.turns.length))
              : t('someTurns').replace('{count}', String(chosenTurns.length)).replace('{total}', String(outline.turns.length))}`),
            scopeOpen
              ? h('div', {
                  style: {
                    marginTop: 8, maxHeight: 190, overflow: 'auto', padding: 8, borderRadius: 10,
                    border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-base)',
                    display: 'grid', gap: 2,
                  },
                },
                  h('div', { style: { display: 'flex', gap: 12, padding: '2px 4px 6px', fontSize: 11.5 } },
                    h('button', { type: 'button', onClick: () => setSelected(null), style: LINK_BUTTON }, t('selectAll')),
                    h('button', { type: 'button', onClick: () => setSelected({}), style: LINK_BUTTON }, t('selectNone'))),
                  outline.turns.map((turn) => h('label', {
                    key: turn.index,
                    style: {
                      display: 'flex', alignItems: 'flex-start', gap: 8, padding: '5px 4px', borderRadius: 6,
                      cursor: 'pointer',
                    },
                  },
                    h(Check, { checked: chosenTurns.includes(turn.index), onChange: () => toggleTurn(turn.index), label: '' }),
                    h('span', { style: { flex: 1, minWidth: 0 } },
                      h('span', { style: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5 } },
                        `#${turn.index} ${turn.label === '' ? t('noQuestion') : turn.label}`),
                      h('span', { style: { display: 'block', fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
                        `${turn.userMessages + turn.assistantMessages} ${t('messages')}${turn.toolCalls > 0 ? ` · ${turn.toolCalls} ${t('toolCalls')}` : ''}`)))))
              : null);

      const card = h('div', {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('title'),
        onClick: (event) => event.stopPropagation(),
        style: {
          width: 'min(760px, 100%)', maxHeight: 'min(86vh, 920px)', display: 'flex', flexDirection: 'column',
          background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
          border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 18, overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(9, 12, 20, .32)',
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, padding: '18px 20px 10px' } },
          h('div', null,
            h('div', { style: { fontSize: 16.5, fontWeight: 650 } }, t('title')),
            h('div', { style: { marginTop: 4, fontSize: 12.5, color: 'var(--dsw-alias-label-secondary)' } }, t('subtitle')),
          ),
          h('button', {
            type: 'button', onClick: onClose, title: t('close'), 'aria-label': t('close'),
            style: { width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', fontSize: 17, lineHeight: 1 },
          }, '×'),
        ),

        h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 20px 12px' } },
          h('div', { style: { display: 'inline-flex', padding: 3, borderRadius: 11, background: 'var(--dsw-alias-interactive-bg-hover)', border: '1px solid var(--dsw-alias-border-l1)' } },
            TAB_ITEMS.map(([key, label]) => h('button', {
              key,
              type: 'button',
              onClick: () => setTab(key),
              style: {
                padding: '5px 13px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12.5,
                fontWeight: tab === key ? 600 : 400,
                background: tab === key ? 'var(--dsw-alias-bg-layer-3)' : 'transparent',
                color: tab === key ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
                boxShadow: tab === key ? '0 1px 2px rgba(9, 12, 20, .14)' : 'none',
              },
            }, t(label))),
          ),
          h(Check, { checked: tools, onChange: (event) => setTools(event.target.checked), label: t('tools') }),
          h(Check, { checked: reasoning, onChange: (event) => setReasoning(event.target.checked), label: t('reasoning') }),
          tab === 'markdown' ? null : h('div', {
            style: {
              display: 'inline-flex', marginLeft: 'auto', padding: 2, borderRadius: 9,
              border: '1px solid var(--dsw-alias-border-l1)',
            },
          }, THEME_ITEMS.map(([value, key]) => h('button', {
            key: value,
            type: 'button',
            onClick: () => setTheme(value),
            style: {
              padding: '3px 10px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 12,
              fontWeight: theme === value ? 600 : 400,
              background: theme === value ? 'var(--dsw-alias-bg-layer-3)' : 'transparent',
              color: theme === value ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
            },
          }, t(key)))),
        ),

        scopePanel,

        h('div', { style: { flex: 1, minHeight: 260, overflow: 'auto', padding: '0 20px 4px' } }, renderPreview({ state, tab, t })),

        h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '13px 20px 16px', borderTop: '1px solid var(--dsw-alias-border-l1)' } },
          h('div', { style: { flex: '1 1 220px', minWidth: 0, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: saved === '' ? undefined : saved }, saved === '' ? statusLine({ state, tab, t }) : saved),
          h('div', { style: { display: 'flex', gap: 8 } },
            tab === 'markdown' ? h(Button, { onClick: handleCopy, disabled: state.status !== 'ready' }, copied ? t('copied') : t('copy')) : null,
            tab === 'html' && state.status === 'ready' ? h(Button, { onClick: handleOpen }, t('openHtml')) : null,
            h(Button, { variant: 'primary', onClick: handleSave, disabled: state.status !== 'ready' }, tab === 'markdown' ? t('saveMd') : tab === 'html' ? t('saveHtml') : t('savePng')),
          ),
        ),
      );

      const overlay = h('div', {
        onClick: onClose,
        style: {
          position: 'fixed', inset: 0, zIndex: MODAL_Z, display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 16, background: 'var(--dsw-alias-bg-mask-3)', backdropFilter: 'blur(2px)',
        },
      }, card);

      return typeof createPortal === 'function' ? createPortal(overlay, document.body) : overlay;
    }

    const TAB_ITEMS = [['markdown', 'tabMarkdown'], ['html', 'tabHtml'], ['image', 'tabImage']];
    const THEME_ITEMS = [['light', 'themeLight'], ['dark', 'themeDark']];
    const LINK_BUTTON = {
      border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: 'var(--dsw-alias-brand-primary)',
      fontSize: 11.5,
    };

    /** The export theme starts on whatever the app is showing right now. */
    function initialTheme() {
      try {
        const value = themeLocator?.()?.getTheme?.();
        return value === 'dark' ? 'dark' : 'light';
      } catch {
        return 'light';
      }
    }

    // A checkbox the theme controls end to end: the native control keeps its
    // light appearance in dark mode unless the page sets color-scheme, which
    // this plugin cannot rely on, so the box is drawn from tokens instead.
    function Check({ checked, onChange, label }) {
      const [hover, setHover] = React.useState(false);
      return h('label', {
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer',
          color: 'var(--dsw-alias-label-secondary)', userSelect: 'none',
        },
      },
        h('span', {
          style: {
            position: 'relative', width: 15, height: 15, boxSizing: 'border-box', flex: '0 0 15px',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            borderRadius: 5, transition: 'background 120ms ease, border-color 120ms ease',
            border: checked ? '1px solid transparent' : '1px solid var(--dsw-alias-border-l2)',
            background: checked
              ? 'var(--dsw-alias-brand-primary)'
              : hover ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
          },
        },
          h('input', {
            type: 'checkbox', checked, onChange,
            style: { position: 'absolute', inset: 0, margin: 0, opacity: 0, cursor: 'pointer' },
          }),
          checked
            ? h('svg', {
                viewBox: '0 0 24 24', width: 11, height: 11, fill: 'none',
                stroke: 'var(--dsw-alias-bg-base)', strokeWidth: 3.2,
                strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
              }, h('path', { d: 'm5 13 4 4 10-10' }))
            : null,
        ),
        h('span', null, label),
      );
    }

    function Button({ children, onClick, disabled, variant }) {
      const [hover, setHover] = React.useState(false);
      const primary = variant === 'primary';
      return h('button', {
        type: 'button',
        onClick,
        disabled,
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        style: {
          padding: '7px 14px', borderRadius: 9, fontSize: 12.5, fontWeight: primary ? 600 : 500,
          cursor: disabled ? 'default' : 'pointer',
          border: primary ? '1px solid transparent' : '1px solid var(--dsw-alias-border-l1)',
          background: primary
            ? 'var(--dsw-alias-brand-primary)'
            : hover ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
          // The brand accent is the inverse surface in this design system (near
          // black on light, near white on dark), so the label on it is the base
          // background token - a literal white would vanish in dark mode.
          color: primary ? 'var(--dsw-alias-bg-base)' : 'var(--dsw-alias-label-primary)',
          opacity: disabled ? 0.5 : primary && hover ? 0.88 : 1,
          transition: 'background 120ms ease, opacity 120ms ease',
        },
      }, children);
    }

    function statusLine({ state, tab, t }) {
      if (state.status === 'empty') return t('nothingSelected');
      if (state.status === 'loading') return t('loading');
      if (state.status === 'error') return state.message;
      if (state.kind === 'image') {
        const stats = state.stats ?? {};
        const parts = [`${stats.turns ?? 0} ${t('turns')}`];
        if (stats.toolCalls > 0) parts.push(`${stats.toolCalls} ${t('toolCalls')}`);
        parts.push(`${t('size')} ${formatBytes(state.blob.size)}`);
        return parts.join(' · ');
      }
      return `${t('size')} ${formatBytes(state.bytes)}`;
    }

    function renderPreview({ state, tab, t }) {
      const boxBase = {
        background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 12, padding: 14,
      };

      if (state.status === 'empty') {
        return h('div', {
          style: {
            ...boxBase, minHeight: 220, display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--dsw-alias-label-secondary)', fontSize: 13, textAlign: 'center', padding: 24,
          },
        }, t('nothingSelected'));
      }

      if (state.status === 'loading') {
        return h('div', { style: { ...boxBase, minHeight: 240, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, t('loading'));
      }

      if (state.status === 'error') {
        return h('div', { style: { ...boxBase, minHeight: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-state-error-primary)', fontSize: 13, textAlign: 'center', lineHeight: 1.6 } },
          `${t('failed')}\n${state.message}`.split('\n').map((line, index) => h('div', { key: index }, line)),
        );
      }

      if (state.kind === 'image') {
        return h('div', null,
          h('div', { style: { ...boxBase, padding: 10, background: 'var(--dsw-alias-bg-base)', display: 'flex', justifyContent: 'center' } },
            h('img', { src: state.url, alt: t('title'), style: { maxWidth: '100%', display: 'block', borderRadius: 8 } }),
          ),
          h('div', { style: { marginTop: 8, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, state.truncated ? t('tooLong') : t('imageHint')),
        );
      }

      const text = state.text.length > PREVIEW_LIMIT ? state.text.slice(0, PREVIEW_LIMIT) : state.text;
      const truncatedNote = state.text.length > PREVIEW_LIMIT
        ? h('div', { style: { marginTop: 8, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, t('truncated'))
        : null;

      if (tab === 'html') {
        return h('div', null,
          h('div', { style: { marginBottom: 8, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, t('htmlHint')),
          h('details', {
            style: { ...boxBase, padding: '10px 14px' },
          },
            h('summary', { style: { cursor: 'pointer', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('viewSource')),
            h('pre', {
              style: {
                margin: '10px 0 0', maxHeight: '40vh', overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                fontFamily: MONO_STACK, fontSize: 11.5, lineHeight: 1.55, color: 'var(--dsw-alias-label-secondary)',
              },
            }, text === '' ? t('empty') : text),
          ),
          truncatedNote,
        );
      }

      return h('div', null,
        h('div', {
          style: {
            ...boxBase, maxHeight: '46vh', overflow: 'auto', fontSize: 13, lineHeight: 1.65,
            color: 'var(--dsw-alias-label-primary)',
          },
        }, text === '' ? t('empty') : previewBlocks(text)),
        truncatedNote,
      );
    }

    /** Formatted preview of the Markdown transcript (tables, notes, code). */
    function previewBlocks(text) {
      return layoutBlocks(text).map((block, index) => {
        if (block.type === 'heading') {
          return h('div', { key: index, style: { fontSize: 14.5, fontWeight: 650, margin: '12px 0 4px' } }, block.text);
        }
        if (block.type === 'bullet') {
          return h('div', { key: index, style: { display: 'flex', gap: 6, margin: '2px 0' } },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '•'),
            h('span', { style: { minWidth: 0 } }, block.text));
        }
        if (block.type === 'code') {
          return h('pre', {
            key: index,
            style: {
              margin: '6px 0', padding: '10px 12px', borderRadius: 8, overflow: 'auto',
              background: 'var(--dsw-alias-bg-layer-2)', fontFamily: MONO_STACK, fontSize: 11.5, lineHeight: 1.55,
            },
          }, block.text);
        }
        if (block.type === 'alert') {
          return h('div', {
            key: index,
            style: {
              margin: '8px 0', padding: '9px 12px', borderRadius: 8,
              borderLeft: '3px solid var(--dsw-alias-brand-primary)',
              background: 'var(--dsw-alias-bg-layer-2)',
            },
          },
            block.title === '' ? null : h('div', { style: { fontWeight: 600, marginBottom: 2 } }, plainText(block.title)),
            block.text === '' ? null : h('div', { style: { fontSize: 12.5, color: 'var(--dsw-alias-label-secondary)' } }, plainText(block.text)));
        }
        if (block.type === 'table') {
          const columns = Math.max(1, ...block.rows.map((row) => row.length));
          return h('div', {
            key: index,
            style: {
              margin: '8px 0', display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap: 1, background: 'var(--dsw-alias-border-l1)', borderRadius: 8, overflow: 'hidden', fontSize: 12,
            },
          }, block.rows.flatMap((row, rowIndex) => Array.from({ length: columns }, (_, column) => h('div', {
            key: `${rowIndex}-${column}`,
            style: {
              padding: '7px 9px', minWidth: 0, wordBreak: 'break-word',
              background: rowIndex === 0 ? 'var(--dsw-alias-bg-layer-2)' : 'var(--dsw-alias-bg-base)',
              fontWeight: rowIndex === 0 ? 600 : 400,
            },
          }, plainText(row[column] ?? '')))));
        }
        return h('p', { key: index, style: { margin: '6px 0', whiteSpace: 'pre-wrap' } }, block.text);
      });
    }

    function safeDecode(value) {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }

    function modelTitle(html) {
      const match = /<title>([\s\S]*?)<\/title>/u.exec(html ?? '');
      return match === null ? '' : match[1];
    }

    // ------------------------------------------------------- image painter ---

    /**
     * Paint the transcript model onto a canvas and return a PNG.
     * @returns {Promise<{ url: string, blob: Blob, width: number, height: number, truncated: boolean }>}
     */
    async function paintShareImage(model, t, theme = 'light') {
      const SCALE = 2;
      const WIDTH = 680;
      const PAD = 44;
      const INNER = WIDTH - PAD * 2;
      // Browsers refuse oversized canvases: WKWebView allows about 16M pixels
      // in total and 16384 on a side, so the image degrades in resolution first
      // and only drops the oldest turns once even a 1x canvas would not fit.
      const MAX_AREA = 16000000;
      const MAX_SIDE = 16384;
      const MAX_LOGICAL_HEIGHT = Math.min(MAX_AREA / WIDTH, MAX_SIDE);

      const probe = document.createElement('canvas').getContext('2d');
      if (probe === null) throw new Error(t('unsupported'));

      const fonts = {
        brand: `600 11px ${FONT_STACK}`,
        title: `600 25px ${FONT_STACK}`,
        meta: `13px ${FONT_STACK}`,
        body: `15px ${FONT_STACK}`,
        heading: `600 16.5px ${FONT_STACK}`,
        mono: `12.5px ${MONO_STACK}`,
        label: `700 10px ${FONT_STACK}`,
        small: `12.5px ${FONT_STACK}`,
        tableHead: `600 12.5px ${FONT_STACK}`,
        alertTitle: `600 13px ${FONT_STACK}`,
      };

      const ops = [];
      const measureAfter = (op, height) => { op.height = height; ops.push(op); return op; };

      measureAfter({ kind: 'brand', text: 'DEEPSEEK HARNESS' }, 18);
      const titleLines = wrapLines(probe, model.title, fonts.title, INNER);
      measureAfter({ kind: 'title', lines: titleLines }, titleLines.length * 32 + 4);

      const stats = model.stats ?? {};
      const metaParts = [`${stats.turns ?? 0} ${t('turns')}`];
      if (stats.toolCalls > 0) metaParts.push(`${stats.toolCalls} ${t('toolCalls')}`);
      metaParts.push(formatDate(new Date().toISOString()));
      measureAfter({ kind: 'meta', lines: wrapLines(probe, metaParts.join(' · '), fonts.meta, INNER) }, 24);
      measureAfter({ kind: 'gap' }, 14);

      // Measure every turn first, then fill the canvas from the newest turn
      // backwards so a long session keeps its most recent exchange.
      const groups = [];
      for (const turn of model.turns) {
        const turnOps = [];
        if (turn.user.text !== '' || turn.user.attachments.length > 0) {
          const lines = turn.user.text === '' ? [] : wrapLines(probe, turn.user.text, fonts.body, INNER - 34);
          turnOps.push({ kind: 'user', lines, chips: turn.user.attachments.map(describeAttachment), height: 26 + lines.length * 24 + turn.user.attachments.length * 24 });
        }
        for (const item of turn.items) {
          if (item.type === 'text') {
            for (const block of layoutBlocks(item.text)) turnOps.push(measureTextBlock(probe, block, fonts, INNER));
          } else if (item.type === 'reasoning') {
            const lines = wrapLines(probe, item.text, fonts.body, INNER - 20);
            turnOps.push({ kind: 'reasoning', lines, height: 30 + lines.length * 22 });
          } else if (item.type === 'attachment') {
            turnOps.push({ kind: 'chip', text: describeAttachment(item.attachment), height: 30 });
          } else if (item.type === 'tool') {
            turnOps.push(measureTool(probe, item, fonts, INNER));
          }
        }
        if (turnOps.length === 0) continue;
        const gap = { kind: 'gap', height: 18 };
        groups.push({ ops: [...turnOps, gap], height: turnOps.reduce((sum, op) => sum + op.height, 0) + gap.height });
      }

      const prefixHeight = ops.reduce((sum, op) => sum + op.height, 0);
      const room = MAX_LOGICAL_HEIGHT - PAD * 2 - prefixHeight - 40;
      const kept = [];
      let used = 0;
      for (let index = groups.length - 1; index >= 0; index -= 1) {
        if (used + groups[index].height > room) break;
        kept.unshift(groups[index]);
        used += groups[index].height;
      }
      const omitted = groups.length - kept.length;
      const truncated = omitted > 0;
      if (truncated) ops.push({ kind: 'omitted', text: t('omittedTurns').replace('{count}', String(omitted)), height: 34 });
      for (const group of kept) {
        for (const op of group.ops) ops.push(op);
      }

      measureAfter({ kind: 'footer', text: t('footer') }, 40);

      const logicalHeight = ops.reduce((sum, op) => sum + op.height, 0) + PAD * 2;
      const scale = Math.max(1, Math.min(SCALE, Math.sqrt(MAX_AREA / (WIDTH * logicalHeight)), MAX_SIDE / logicalHeight));

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(WIDTH * scale);
      canvas.height = Math.round(logicalHeight * scale);
      const ctx = canvas.getContext('2d');
      if (ctx === null) throw new Error(t('unsupported'));

      // Painting is synchronous, so the palette can be swapped for the duration
      // of this draw and restored before the only await (blob encoding).
      const savedTile = { ...TILE };
      Object.assign(TILE, theme === 'dark' ? DARK_TILE : { ...savedTile });
      ctx.fillStyle = TILE.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.textBaseline = 'top';

      let y = PAD;
      try {
        for (const op of ops) {
          drawOp(ctx, op, { x: PAD, y, width: INNER, fonts });
          y += op.height;
        }
      } finally {
        Object.assign(TILE, savedTile);
      }

      const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => (value === null ? reject(new Error(t('unsupported'))) : resolve(value)), 'image/png'));
      return { url: URL.createObjectURL(blob), blob, width: canvas.width, height: canvas.height, truncated };
    }

    function describeAttachment(attachment) {
      const size = [];
      if (Number.isFinite(attachment.width) && Number.isFinite(attachment.height)) size.push(`${attachment.width}×${attachment.height}`);
      if (Number.isFinite(attachment.bytes)) size.push(formatBytes(attachment.bytes));
      const suffix = size.length === 0 ? '' : ` (${size.join(', ')})`;
      return `${attachment.kind === 'image' ? 'Image' : 'File'}: ${attachment.name}${suffix}`;
    }

    function measureTextBlock(probe, block, fonts, width) {
      if (block.type === 'table') {
        const columns = Math.max(1, ...block.rows.map((row) => row.length));
        const colWidth = Math.floor((width - 2) / columns);
        const rows = block.rows.map((row, rowIndex) => {
          const cells = Array.from({ length: columns }, (_, column) => wrapLines(probe, plainText(row[column] ?? ''), rowIndex === 0 ? fonts.tableHead : fonts.small, colWidth - 14));
          return { cells, header: rowIndex === 0, height: Math.max(1, ...cells.map((lines) => lines.length)) * 17 + 12 };
        });
        return { kind: 'table', rows, colWidth, totalWidth: colWidth * columns, height: rows.reduce((sum, row) => sum + row.height, 0) + 2 };
      }
      if (block.type === 'alert') {
        const title = plainText(block.title ?? '');
        const lines = block.text === '' ? [] : wrapLines(probe, plainText(block.text), fonts.body, width - 26);
        return { kind: 'alert', tone: block.tone, title, lines, height: 14 + (title === '' ? 0 : 20) + lines.length * 22 + 10 };
      }
      if (block.type === 'code') {
        const lines = wrapLines(probe, block.text, fonts.mono, width - 28).slice(0, 40);
        return { kind: 'code', lines, height: 24 + lines.length * 19 };
      }
      if (block.type === 'heading') {
        const lines = wrapLines(probe, block.text, fonts.heading, width);
        return { kind: 'heading', lines, height: 16 + lines.length * 24 };
      }
      if (block.type === 'bullet') {
        const lines = wrapLines(probe, block.text, fonts.body, width - 18);
        return { kind: 'bullet', lines, height: 8 + lines.length * 24 };
      }
      const lines = wrapLines(probe, block.text, fonts.body, width);
      return { kind: 'text', lines, height: 8 + lines.length * 24 };
    }

    function measureTool(probe, item, fonts, width) {
      const args = jsonArguments(item.arguments);
      const argLines = args === '' ? [] : wrapLines(probe, args, fonts.mono, width - 30).slice(0, 8);
      const resultText = item.result === undefined ? '' : item.result.text !== '' ? item.result.text : item.result.reason;
      const resultLines = resultText === '' ? [] : wrapLines(probe, resultText, fonts.mono, width - 30).slice(0, 12);
      const hasResult = item.result !== undefined && (resultLines.length > 0 || item.result.isError === true);
      const height = 34 + (argLines.length === 0 ? 0 : 16 + argLines.length * 18) + (hasResult ? 20 + resultLines.length * 18 : 0) + 14;
      return { kind: 'tool', name: item.name, argLines, resultLines, isError: item.result?.isError === true, height };
    }

    function jsonArguments(text) {
      if (typeof text !== 'string' || text.trim() === '') return '';
      try {
        return JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        return text;
      }
    }

    /** Strip inline Markdown so the image shows words, not punctuation. */
    function plainText(value) {
      return String(value ?? '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/gu, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
        .replace(/`([^`]+)`/gu, '$1')
        .replace(/\*\*([^*]+)\*\*/gu, '$1')
        .replace(/__([^_]+)__/gu, '$1')
        .replace(/~~([^~]+)~~/gu, '$1')
        .replace(/(^|[^*])\*([^*\n]+)\*/gu, '$1$2')
        .replace(/_([^_\n]+)_/gu, '$1');
    }

    function splitRow(line) {
      let text = line.trim();
      if (text.startsWith('|')) text = text.slice(1);
      if (text.endsWith('|')) text = text.slice(0, -1);
      const cells = [];
      let current = '';
      let code = false;
      for (let index = 0; index < text.length; index += 1) {
        if (code === false && text[index] === '\\' && text[index + 1] === '|') { current += '|'; index += 1; continue; }
        if (text[index] === '`') code = !code;
        if (text[index] === '|' && code === false) { cells.push(current.trim()); current = ''; continue; }
        current += text[index];
      }
      cells.push(current.trim());
      return cells;
    }

    function isTableStart(lines, index) {
      if (index + 1 >= lines.length) return false;
      if (lines[index].includes('|') === false) return false;
      return /^ {0,3}\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/u.test(lines[index + 1]);
    }

    /**
     * Split the Markdown the Host produces into drawable blocks. Tables become
     * real rows and GFM alerts become notes, so the image matches the page.
     */
    function layoutBlocks(text) {
      const blocks = [];
      const lines = String(text ?? '').replace(/\r\n?/gu, '\n').split('\n');
      let fence = null;
      let code = [];
      let paragraph = [];
      let index = 0;

      const flushParagraph = () => {
        if (paragraph.length === 0) return;
        blocks.push({ type: 'text', text: paragraph.join('\n') });
        paragraph = [];
      };
      const flushCode = () => {
        if (code.length === 0) return;
        blocks.push({ type: 'code', text: code.join('\n') });
        code = [];
      };

      while (index < lines.length) {
        const line = lines[index];
        if (fence !== null) {
          if (line.trimStart().startsWith(fence)) { flushCode(); fence = null; } else code.push(line);
          index += 1;
          continue;
        }
        const opening = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
        if (opening !== null) { flushParagraph(); fence = opening[1]; index += 1; continue; }
        if (line.trim() === '') { flushParagraph(); flushCode(); index += 1; continue; }

        const alert = /^>\s?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/u.exec(line);
        if (alert !== null) {
          flushParagraph();
          flushCode();
          const body = [];
          index += 1;
          while (index < lines.length && /^>/u.test(lines[index])) {
            body.push(lines[index].replace(/^>\s?/u, ''));
            index += 1;
          }
          blocks.push({
            type: 'alert',
            tone: { NOTE: 'info', TIP: 'success', IMPORTANT: 'info', WARNING: 'warning', CAUTION: 'error' }[alert[1]],
            title: alert[2],
            text: body.join('\n'),
          });
          continue;
        }

        if (isTableStart(lines, index)) {
          flushParagraph();
          flushCode();
          const rows = [splitRow(line)];
          index += 2;
          while (index < lines.length && lines[index].trim() !== '' && lines[index].includes('|')) {
            rows.push(splitRow(lines[index]));
            index += 1;
          }
          blocks.push({ type: 'table', rows });
          continue;
        }

        const heading = /^#{1,6}\s+(.*)$/u.exec(line);
        if (heading !== null) { flushParagraph(); flushCode(); blocks.push({ type: 'heading', text: plainText(heading[1]) }); index += 1; continue; }
        const bullet = /^\s*[-*+]\s+(.*)$/u.exec(line);
        if (bullet !== null) { flushParagraph(); flushCode(); blocks.push({ type: 'bullet', text: plainText(bullet[1]) }); index += 1; continue; }
        paragraph.push(plainText(line));
        index += 1;
      }

      flushParagraph();
      flushCode();
      return blocks;
    }

    function wrapLines(ctx, text, font, maxWidth) {
      ctx.font = font;
      const out = [];
      const source = String(text ?? '').replace(/\r\n?/gu, '\n');
      for (const paragraph of source.split('\n')) {
        if (paragraph === '') { out.push(''); continue; }
        const tokens = paragraph.match(/[\u3000-\u9fff\uff00-\uffef]|[^\s\u3000-\u9fff\uff00-\uffef]+|\s+/gu) ?? [paragraph];
        let line = '';
        for (const token of tokens) {
          const candidate = line + token;
          if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
          if (line.trim() !== '') { out.push(line.replace(/\s+$/u, '')); line = /^\s+$/u.test(token) ? '' : token; }
          else line = token;
          while (line !== '' && ctx.measureText(line).width > maxWidth) {
            let take = 1;
            while (take < line.length && ctx.measureText(line.slice(0, take + 1)).width <= maxWidth) take += 1;
            out.push(line.slice(0, take));
            line = line.slice(take);
          }
        }
        out.push(line.replace(/\s+$/u, ''));
      }
      while (out.length > 0 && out[out.length - 1] === '') out.pop();
      return out.length === 0 ? [''] : out;
    }

    function roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width / 2, height / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + width, y, x + width, y + height, r);
      ctx.arcTo(x + width, y + height, x, y + height, r);
      ctx.arcTo(x, y + height, x, y, r);
      ctx.arcTo(x, y, x + width, y, r);
      ctx.closePath();
    }

    function drawLines(ctx, lines, x, y, lineHeight, font, color) {
      ctx.font = font;
      ctx.fillStyle = color;
      for (let index = 0; index < lines.length; index += 1) {
        ctx.fillText(lines[index], x, y + index * lineHeight + (lineHeight - fontSizeOf(font)) / 2);
      }
    }

    function fontSizeOf(font) {
      const match = /(\d+(?:\.\d+)?)px/u.exec(font);
      return match === null ? 14 : Number(match[1]);
    }

    function drawOp(ctx, op, box) {
      const { x, y, width, fonts } = box;
      switch (op.kind) {
        case 'brand':
          ctx.font = fonts.brand;
          ctx.fillStyle = TILE.muted;
          drawTracked(ctx, op.text, x, y + 2, 1.1);
          return;
        case 'title':
          drawLines(ctx, op.lines, x, y + 2, 32, fonts.title, TILE.text);
          return;
        case 'meta':
          drawLines(ctx, op.lines, x, y + 4, 20, fonts.meta, TILE.muted);
          return;
        case 'gap':
          return;
        case 'omitted':
          ctx.font = fonts.small;
          ctx.fillStyle = TILE.muted;
          ctx.fillText(op.text, x, y + 8);
          return;
        case 'user': {
          const padding = 17;
          const height = op.height - 8;
          ctx.fillStyle = TILE.userBg;
          roundRect(ctx, x, y, width, height, 15);
          ctx.fill();
          ctx.fillStyle = TILE.accent;
          roundRect(ctx, x, y + 12, 3, height - 24, 2);
          ctx.fill();
          drawLines(ctx, op.lines, x + padding, y + padding - 4, 24, fonts.body, TILE.text);
          let chipY = y + padding + op.lines.length * 24 - 2;
          ctx.font = fonts.small;
          ctx.fillStyle = TILE.muted;
          for (const chip of op.chips) {
            ctx.fillText(chip, x + padding, chipY);
            chipY += 24;
          }
          return;
        }
        case 'text':
          drawLines(ctx, op.lines, x, y + 2, 24, fonts.body, TILE.text);
          return;
        case 'heading':
          drawLines(ctx, op.lines, x, y + 6, 24, fonts.heading, TILE.text);
          return;
        case 'bullet': {
          ctx.fillStyle = TILE.muted;
          ctx.beginPath();
          ctx.arc(x + 5, y + 14, 2.6, 0, Math.PI * 2);
          ctx.fill();
          drawLines(ctx, op.lines, x + 18, y + 2, 24, fonts.body, TILE.text);
          return;
        }
        case 'code': {
          const height = op.height - 6;
          ctx.fillStyle = TILE.card;
          roundRect(ctx, x, y, width, height, 11);
          ctx.fill();
          drawLines(ctx, op.lines, x + 14, y + 10, 19, fonts.mono, TILE.text);
          return;
        }
        case 'reasoning': {
          ctx.fillStyle = TILE.muted;
          roundRect(ctx, x, y + 6, 2, op.height - 12, 1);
          ctx.fill();
          ctx.font = fonts.label;
          ctx.fillStyle = TILE.muted;
          drawTracked(ctx, 'REASONING', x + 14, y + 6, 0.9);
          drawLines(ctx, op.lines, x + 14, y + 24, 22, fonts.body, TILE.muted);
          return;
        }
        case 'chip': {
          ctx.font = fonts.small;
          const textWidth = ctx.measureText(op.text).width;
          ctx.strokeStyle = TILE.border;
          ctx.setLineDash([4, 3]);
          roundRect(ctx, x, y + 4, Math.min(width, textWidth + 20), 24, 8);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = TILE.muted;
          ctx.fillText(op.text, x + 10, y + 9);
          return;
        }
        case 'tool': {
          const height = op.height - 8;
          ctx.fillStyle = TILE.card;
          roundRect(ctx, x, y, width, height, 12);
          ctx.fill();
          ctx.strokeStyle = TILE.border;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.font = fonts.label;
          ctx.fillStyle = TILE.muted;
          drawTracked(ctx, 'TOOL', x + 15, y + 13, 0.9);
          ctx.font = `600 13px ${MONO_STACK}`;
          ctx.fillStyle = TILE.text;
          ctx.fillText(op.name, x + 60, y + 12);

          let cursor = y + 36;
          if (op.argLines.length > 0) {
            ctx.font = fonts.label;
            ctx.fillStyle = TILE.muted;
            drawTracked(ctx, 'INPUT', x + 15, cursor, 0.9);
            cursor += 16;
            drawLines(ctx, op.argLines, x + 15, cursor, 18, fonts.mono, TILE.text);
            cursor += op.argLines.length * 18;
          }
          if (op.resultLines.length > 0 || op.isError) {
            cursor += 6;
            ctx.font = fonts.label;
            ctx.fillStyle = op.isError ? TILE.error : TILE.muted;
            drawTracked(ctx, op.isError ? 'RESULT · ERROR' : 'RESULT', x + 15, cursor, 0.9);
            cursor += 16;
            if (op.resultLines.length > 0) drawLines(ctx, op.resultLines, x + 15, cursor, 18, fonts.mono, op.isError ? TILE.error : TILE.text);
          }
          return;
        }
        case 'table': {
          const boxHeight = op.height - 2;
          ctx.fillStyle = TILE.card;
          roundRect(ctx, x, y, Math.min(width, op.totalWidth), boxHeight, 10);
          ctx.fill();
          let top = y;
          for (let rowIndex = 0; rowIndex < op.rows.length; rowIndex += 1) {
            const row = op.rows[rowIndex];
            if (row.header) {
              ctx.fillStyle = TILE.code;
              ctx.fillRect(x, top, Math.min(width, op.totalWidth), row.height);
            } else if (rowIndex > 0) {
              ctx.strokeStyle = TILE.border;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(x + 8, top + 0.5);
              ctx.lineTo(x + Math.min(width, op.totalWidth) - 8, top + 0.5);
              ctx.stroke();
            }
            let cellX = x + 8;
            for (const cellLines of row.cells) {
              drawLines(ctx, cellLines, cellX, top + 6, 17, row.header ? fonts.tableHead : fonts.small, row.header ? TILE.text : TILE.muted);
              cellX += op.colWidth;
            }
            top += row.height;
          }
          return;
        }
        case 'alert': {
          const boxHeight = op.height - 4;
          const tone = op.tone === 'error' ? TILE.error : op.tone === 'warning' ? TILE.warning : TILE.accent;
          ctx.fillStyle = TILE.card;
          roundRect(ctx, x, y, width, boxHeight, 10);
          ctx.fill();
          ctx.fillStyle = tone;
          ctx.fillRect(x, y, 3.5, boxHeight);
          let top = y + 8;
          if (op.title !== '') {
            ctx.font = fonts.alertTitle;
            ctx.fillStyle = TILE.text;
            ctx.fillText(op.title, x + 18, top);
            top += 20;
          }
          if (op.lines.length > 0) drawLines(ctx, op.lines, x + 18, top, 22, fonts.body, TILE.muted);
          return;
        }
        case 'footer': {
          ctx.font = fonts.small;
          ctx.fillStyle = TILE.muted;
          const textWidth = ctx.measureText(op.text).width;
          ctx.fillText(op.text, x + (width - textWidth) / 2, y + 10);
          return;
        }
        default:
          return;
      }
    }

    function drawTracked(ctx, text, x, y, tracking) {
      let cursor = x;
      for (const char of String(text)) {
        ctx.fillText(char, cursor, y);
        cursor += ctx.measureText(char).width + tracking;
      }
    }

    // ------------------------------------------------------------- install ---

    return {
      inject: ['slots'],
      apply(ctx) {
        workspaceLocator = () => {
          try {
            return ctx.get('uiWorkspace');
          } catch {
            return undefined;
          }
        };
        themeLocator = () => {
          try {
            return ctx.get('theme');
          } catch {
            return undefined;
          }
        };
        // The header cluster is where the other session-level tools live.
        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'session-share',
          order: 30,
          label: translate()('button'),
        }, ShareButton)), 'session-share: header entry');
      },
    };
  },
});